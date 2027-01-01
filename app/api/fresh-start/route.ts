import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import {
  ACCOUNTS_CLEAR_KEYS,
  FRESH_START_CONFIRMATION,
  LEGACY_SHARED_RECORD_KEYS,
  buildFreshStartStore,
  epochOfStore,
  makeFreshStartMarker,
  type SharedStoreLike,
} from "@/app/dashboard/lib/freshStart";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Admin Fresh Start (2027-01-01, Irfan directed): clear ALL accounts
   and start empty. Admin session only, and the caller must type the
   exact confirmation "FRESH START" — there is no backup and no undo.
   Clears, in order:
     1. central shared blob (feature_permissions row 999999): account
        arrays emptied, wallet + customer money zeroed (lists kept),
        old bill ids tombstoned, freshStartEpoch marker written so a
        stale PC's union sync discards its pre-epoch rows instead of
        resurrecting them (app/dashboard/lib/freshStart.ts);
     2. legacy akshaya_shared_records billing rows (settings rows in
        that table are NOT touched);
     3. staff_attendance rows (attendance settings / QR / device lock
        stay).
   Customer list, services, staff, settings, resumes, forms, contacts
   and other tools' data are preserved. Local-only account keys on
   each PC (expenses, salary history, pending bills, attendance logs)
   are gated by the epoch when that PC next syncs. */

const CENTRAL_STORAGE_ROW_ID = 999999;
const CENTRAL_STORAGE_KEY = "__smart_akshaya_shared_storage__";
const CENTRAL_STORAGE_VERSION = 1;

async function adminContext() {
  let session;
  try {
    session = await getResumeSession();
  } catch (error) {
    console.error("[fresh-start] Session check failed:", error);
    return {
      response: NextResponse.json(
        { error: "Login session could not be verified. Please sign in again." },
        { status: 503 },
      ),
    };
  }
  if (!session) {
    return { response: NextResponse.json({ error: "Please sign in again." }, { status: 401 }) };
  }
  if (String(session.role).toLowerCase() !== "admin") {
    return {
      response: NextResponse.json(
        { error: "Fresh Start is admin-only." },
        { status: 403 },
      ),
    };
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    return {
      response: NextResponse.json(
        { error: "Accounts database is not configured on the server." },
        { status: 503 },
      ),
    };
  }
  return {
    db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }),
    session,
  };
}

async function loadCentralStore(db: any): Promise<{ store: SharedStoreLike; exists: boolean }> {
  const { data, error } = await db
    .from("feature_permissions")
    .select("id, permissions")
    .eq("id", CENTRAL_STORAGE_ROW_ID)
    .limit(1);
  if (error) throw error;
  const row = Array.isArray(data) && data.length > 0 ? data[0] : null;
  if (!row) return { store: {}, exists: false };
  const payload = row.permissions as any;
  if (!payload || typeof payload !== "object") return { store: {}, exists: true };
  if (payload.storageKey && payload.storageKey !== CENTRAL_STORAGE_KEY) {
    // Unexpected shape: refuse rather than guess and wipe the wrong row.
    throw new Error("Central accounts store has an unexpected shape; Fresh Start stopped.");
  }
  const store = payload.data;
  return {
    store: store && typeof store === "object" ? (store as SharedStoreLike) : {},
    exists: true,
  };
}

async function countRows(db: any, table: string, apply?: (q: any) => any): Promise<number> {
  let query = db.from(table).select("*", { count: "exact", head: true });
  if (apply) query = apply(query);
  const { count, error } = await query;
  if (error) throw error;
  return Number(count || 0);
}

/** Current account counts + last Fresh Start, for the Settings page. */
export async function GET() {
  const ctx = await adminContext();
  if ("response" in ctx) return ctx.response;
  try {
    const { store } = await loadCentralStore(ctx.db);
    const counts: Record<string, number> = {};
    for (const key of ACCOUNTS_CLEAR_KEYS) {
      counts[key] = Array.isArray(store[key]) ? store[key].length : 0;
    }
    counts.managedWallets = Array.isArray(store.managedWallets) ? store.managedWallets.length : 0;
    counts.managedCustomers = Array.isArray(store.managedCustomers) ? store.managedCustomers.length : 0;
    const [attendance, legacy] = await Promise.all([
      countRows(ctx.db, "staff_attendance").catch(() => -1),
      countRows(ctx.db, "akshaya_shared_records", (q) =>
        q.in("storage_key", [...LEGACY_SHARED_RECORD_KEYS]),
      ).catch(() => -1),
    ]);
    const epoch = epochOfStore(store);
    return NextResponse.json(
      {
        counts,
        attendanceRecords: attendance,
        legacySharedRecords: legacy,
        lastFreshStartAt: epoch ? new Date(epoch).toISOString() : null,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("[fresh-start] GET failed:", error);
    return NextResponse.json(
      { error: "Could not read current account counts. Please try again." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const ctx = await adminContext();
  if ("response" in ctx) return ctx.response;

  let body: any = {};
  try {
    body = await request.json();
  } catch { /* handled below */ }
  if (String(body?.confirmation ?? "").trim() !== FRESH_START_CONFIRMATION) {
    return NextResponse.json(
      { error: `Type ${FRESH_START_CONFIRMATION} exactly to confirm.` },
      { status: 400 },
    );
  }

  const warnings: string[] = [];
  try {
    const { store: current, exists } = await loadCentralStore(ctx.db);
    const epoch = Date.now();
    const marker = makeFreshStartMarker(epoch, ctx.session.username);
    const result = buildFreshStartStore(current, marker);

    // 1) Central blob first: the epoch marker + tombstones protect
    //    against stale PCs even if a later step needs a retry.
    const permissions = {
      storageKey: CENTRAL_STORAGE_KEY,
      version: CENTRAL_STORAGE_VERSION,
      data: result.store,
    };
    if (exists) {
      const { error } = await ctx.db
        .from("feature_permissions")
        .update({ permissions, updated_at: new Date(epoch).toISOString() })
        .eq("id", CENTRAL_STORAGE_ROW_ID);
      if (error) throw error;
    } else {
      const { error } = await ctx.db.from("feature_permissions").insert({
        id: CENTRAL_STORAGE_ROW_ID,
        permissions,
        updated_at: new Date(epoch).toISOString(),
      });
      if (error) throw error;
    }

    // 2) Legacy shared-records billing rows only.
    let legacySharedRecordsDeleted = 0;
    try {
      legacySharedRecordsDeleted = await countRows(ctx.db, "akshaya_shared_records", (q) =>
        q.in("storage_key", [...LEGACY_SHARED_RECORD_KEYS]),
      );
      if (legacySharedRecordsDeleted > 0) {
        const { error } = await ctx.db
          .from("akshaya_shared_records")
          .delete()
          .in("storage_key", [...LEGACY_SHARED_RECORD_KEYS]);
        if (error) throw error;
      }
    } catch (error) {
      console.error("[fresh-start] legacy shared records clear failed:", error);
      legacySharedRecordsDeleted = 0;
      warnings.push(
        "Old shared billing records could not be cleared. Run Fresh Start once more, or tell Muse.",
      );
    }

    // 3) Attendance records (settings/QR/device lock stay).
    let attendanceDeleted = 0;
    try {
      attendanceDeleted = await countRows(ctx.db, "staff_attendance");
      if (attendanceDeleted > 0) {
        const { error } = await ctx.db
          .from("staff_attendance")
          .delete()
          .not("id", "is", null);
        if (error) throw error;
      }
    } catch (error) {
      console.error("[fresh-start] attendance clear failed:", error);
      attendanceDeleted = 0;
      warnings.push(
        "Attendance records could not be cleared. Run Fresh Start once more, or tell Muse.",
      );
    }

    return NextResponse.json({
      ok: true,
      epoch,
      at: marker.at,
      counts: result.counts,
      tombstonedBillIds: result.tombstonedBillIds,
      walletsZeroed: result.walletsZeroed,
      customersZeroed: result.customersZeroed,
      legacySharedRecordsDeleted,
      attendanceDeleted,
      warnings,
      // Cleared store so this PC can mirror it into localStorage at once.
      store: result.store,
    });
  } catch (error) {
    console.error("[fresh-start] POST failed:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error && error.message.includes("unexpected shape")
            ? error.message
            : "Fresh Start could not be completed. Nothing was confirmed cleared — check counts and try again.",
      },
      { status: 503 },
    );
  }
}
