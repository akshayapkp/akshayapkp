import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import {
  MAX_STATUS_LINKS,
  isDuplicateUrl,
  linksFromPayload,
  validateStatusLinkFields,
  type StatusCustomLink,
} from "@/lib/status-custom-links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Custom Status Links (2026-12-30). Staff-managed official-site link
   cards in Status Center — Irfan chose staff-add (not admin-only), so
   any signed-in staff role may read/add/edit/delete; never public.
   One shared row for all centre computers, same pattern as
   homepage-settings/admin-settings. `previous` keeps one-step rollback.
   No customer data is involved; audit is who added/edited each link. */

const STORAGE_KEY = "status-center";
const RECORD_ID = "custom-links";
const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

function fail(error: string, status: number) {
  return NextResponse.json({ success: false, error }, { status, headers: NO_STORE });
}

async function staffContext() {
  let session;
  try {
    session = await getResumeSession();
  } catch (error) {
    console.error("[status-links] Session check failed:", error);
    return { response: fail("Login session verify ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും sign in ചെയ്യൂ.", 503) };
  }
  if (!session) return { response: fail("വീണ്ടും sign in ചെയ്യൂ.", 401) };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { response: fail("Database configure ചെയ്തിട്ടില്ല.", 503) };
  return {
    db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }),
    session,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;

async function readLinks(db: Db): Promise<{ links: StatusCustomLink[]; saved: boolean }> {
  const { data, error } = await db
    .from("akshaya_shared_records")
    .select("payload")
    .eq("storage_key", STORAGE_KEY)
    .eq("record_id", RECORD_ID)
    .maybeSingle();
  if (error) throw error;
  return { links: linksFromPayload(data?.payload ?? null), saved: Boolean(data) };
}

async function saveLinks(
  db: Db,
  username: string,
  previous: StatusCustomLink[],
  links: StatusCustomLink[]
) {
  const ordered = links.map((link, index) => ({ ...link, order: index }));
  const { error } = await db.from("akshaya_shared_records").upsert(
    {
      storage_key: STORAGE_KEY,
      record_id: RECORD_ID,
      payload: { links: ordered, previous },
      updated_at: new Date().toISOString(),
      updated_by: username,
    },
    { onConflict: "storage_key,record_id" }
  );
  if (error) throw error;
  return ordered;
}

export async function GET() {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  try {
    const { links, saved } = await readLinks(auth.db);
    return NextResponse.json({ success: true, links, saved }, { headers: NO_STORE });
  } catch (error) {
    console.error("[status-links] GET failed:", error);
    return fail("Custom links എടുക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ.", 500);
  }
}

export async function POST(request: Request) {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json().catch(() => null);
    const fields = validateStatusLinkFields(body ?? {});
    if (!fields.ok) return fail(fields.error, 400);
    const { links } = await readLinks(auth.db);
    if (links.length >= MAX_STATUS_LINKS) {
      return fail(`പരമാവധി ${MAX_STATUS_LINKS} link മാത്രമേ ഇടാൻ പറ്റൂ. പഴയത് delete ചെയ്യൂ.`, 400);
    }
    if (isDuplicateUrl(links, fields.url)) {
      return fail("ഈ link ഇതിനകം ഉണ്ട്.", 400);
    }
    const now = new Date().toISOString();
    const link: StatusCustomLink = {
      id: `link-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      ...fields,
      on: true,
      order: links.length,
      createdBy: auth.session.username,
      createdAt: now,
      updatedBy: auth.session.username,
      updatedAt: now,
    };
    const saved = await saveLinks(auth.db, auth.session.username, links, [...links, link]);
    return NextResponse.json({ success: true, links: saved }, { headers: NO_STORE });
  } catch (error) {
    console.error("[status-links] POST failed:", error);
    return fail("Link save ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ.", 500);
  }
}

export async function PUT(request: Request) {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json().catch(() => null);
    const id = String(body?.id ?? "").trim();
    if (!id) return fail("Link തിരഞ്ഞെടുക്കൂ.", 400);
    const { links } = await readLinks(auth.db);
    const index = links.findIndex((link) => link.id === id);
    if (index < 0) return fail("ഈ link കണ്ടെത്തിയില്ല. Page refresh ചെയ്യൂ.", 404);
    const next = [...links];
    const move = String(body?.move ?? "");
    if (move === "up" || move === "down") {
      const swap = move === "up" ? index - 1 : index + 1;
      if (swap < 0 || swap >= next.length) {
        return NextResponse.json({ success: true, links }, { headers: NO_STORE });
      }
      [next[index], next[swap]] = [next[swap], next[index]];
    } else {
      const fields = validateStatusLinkFields(body ?? {});
      if (!fields.ok) return fail(fields.error, 400);
      if (isDuplicateUrl(links, fields.url, id)) {
        return fail("ഈ link ഇതിനകം ഉണ്ട്.", 400);
      }
      next[index] = {
        ...next[index],
        ...fields,
        on: typeof body?.on === "boolean" ? body.on : next[index].on,
        updatedBy: auth.session.username,
        updatedAt: new Date().toISOString(),
      };
    }
    const saved = await saveLinks(auth.db, auth.session.username, links, next);
    return NextResponse.json({ success: true, links: saved }, { headers: NO_STORE });
  } catch (error) {
    console.error("[status-links] PUT failed:", error);
    return fail("Link save ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ.", 500);
  }
}

export async function DELETE(request: Request) {
  const auth = await staffContext();
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json().catch(() => null);
    const id = String(body?.id ?? new URL(request.url).searchParams.get("id") ?? "").trim();
    if (!id) return fail("Link തിരഞ്ഞെടുക്കൂ.", 400);
    const { links } = await readLinks(auth.db);
    if (!links.some((link) => link.id === id)) {
      return fail("ഈ link കണ്ടെത്തിയില്ല. Page refresh ചെയ്യൂ.", 404);
    }
    const saved = await saveLinks(
      auth.db,
      auth.session.username,
      links,
      links.filter((link) => link.id !== id)
    );
    return NextResponse.json({ success: true, links: saved }, { headers: NO_STORE });
  } catch (error) {
    console.error("[status-links] DELETE failed:", error);
    return fail("Link delete ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ.", 500);
  }
}
