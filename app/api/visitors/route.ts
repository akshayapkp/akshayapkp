import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getResumeSession } from "@/lib/resume-auth";
import { hasFeatureAccess, mergePermissions } from "@/lib/feature-permissions";
import {
  deviceType,
  isBotUserAgent,
  istDateKey,
  pageGroupForPath,
  sanitizeVisitorsSettings,
  shouldShowOnHomepage,
} from "@/lib/visitors-core";
import {
  VISITOR_COOKIE,
  getVisitorsStats,
  newVisitorCookieId,
  readVisitorsSettings,
  recordVisit,
  saveVisitorsSettings,
  visitorHash,
  visitorsDb,
} from "@/lib/visitors-server";

/* Visitors Count API (2026-12-31).
 * POST  public: record this visit (once/person/day/page-group) or
 *       heartbeat; returns the homepage summary. Bots and staff
 *       paths are ignored. Never fails the page — errors return an
 *       empty summary with 200.
 * GET   public summary for the homepage footer. Numbers are only
 *       included when the counter is allowed to show (enabled +
 *       threshold crossed) or the caller is signed-in staff, so a
 *       small early count stays staff-only as approved.
 * GET ?stats=1  staff-only full stats (Feature Permissions checked).
 * PUT   admin-only settings save. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

async function staffSession() {
  try {
    return await getResumeSession();
  } catch {
    return null;
  }
}

async function summaryPayload(includeNumbers: boolean) {
  const [settings, stats] = await Promise.all([
    readVisitorsSettings(),
    getVisitorsStats(),
  ]);
  const show = shouldShowOnHomepage(settings, stats.total);
  const reveal = includeNumbers || show;
  return {
    settings,
    show,
    today: reveal ? stats.today : null,
    total: reveal ? stats.total : null,
    online: reveal ? stats.online : null,
  };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const session = await staffSession();

  if (url.searchParams.get("stats") === "1") {
    if (!session) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401, headers: NO_STORE });
    }
    if (String(session.role).toLowerCase() !== "admin") {
      // Respect the Feature Permissions toggle for non-admin staff.
      let allowed = false;
      const db = visitorsDb();
      if (db) {
        try {
          const { data } = await db
            .from("feature_permissions")
            .select("permissions")
            .eq("id", 1)
            .maybeSingle();
          allowed = hasFeatureAccess(
            mergePermissions(data?.permissions),
            "Visitors Count",
            session.role
          );
        } catch {
          allowed = false;
        }
      }
      if (!allowed) {
        return NextResponse.json(
          { error: "Visitors Count access is OFF for your login. Ask admin to enable it in Feature Permissions." },
          { status: 403, headers: NO_STORE }
        );
      }
    }
    const [settings, stats] = await Promise.all([
      readVisitorsSettings(),
      getVisitorsStats(),
    ]);
    return NextResponse.json(
      { settings, stats, show: shouldShowOnHomepage(settings, stats.total) },
      { headers: NO_STORE }
    );
  }

  const payload = await summaryPayload(Boolean(session));
  return NextResponse.json(payload, { headers: NO_STORE });
}

export async function POST(request: Request) {
  try {
    const ua = request.headers.get("user-agent");
    const body = await request.json().catch(() => ({}));
    const group = pageGroupForPath(String(body?.path || "/"));
    if (group && !isBotUserAgent(ua)) {
      const jar = await cookies();
      let cookieId = jar.get(VISITOR_COOKIE)?.value || "";
      if (!/^[0-9a-f-]{36}$/i.test(cookieId)) {
        cookieId = newVisitorCookieId();
        jar.set(VISITOR_COOKIE, cookieId, {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          maxAge: 60 * 60 * 24 * 365,
        });
      }
      const dateKey = istDateKey();
      await recordVisit(visitorHash(cookieId, dateKey), dateKey, group, deviceType(ua))
        .catch((error) => console.error("[visitors] record failed:", error));
      // Re-read so the just-recorded visit is included in the reply.
      return NextResponse.json(await summaryPayload(false), { headers: NO_STORE });
    }
  } catch (error) {
    console.error("[visitors] POST failed:", error);
  }
  // Counting must never break a customer page.
  const payload = await summaryPayload(false).catch(() => ({
    settings: sanitizeVisitorsSettings(null), show: false,
    today: null, total: null, online: null,
  }));
  return NextResponse.json(payload, { headers: NO_STORE });
}

export async function PUT(request: Request) {
  const session = await staffSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401, headers: NO_STORE });
  }
  if (String(session.role).toLowerCase() !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403, headers: NO_STORE });
  }
  try {
    const body = await request.json();
    const settings = sanitizeVisitorsSettings(body?.settings);
    await saveVisitorsSettings(settings, session.username);
    const stats = await getVisitorsStats();
    return NextResponse.json(
      { success: true, settings, show: shouldShowOnHomepage(settings, stats.total), total: stats.total },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[visitors] PUT failed:", error);
    return NextResponse.json(
      { error: "Visitors settings save failed. Please try again." },
      { status: 500, headers: NO_STORE }
    );
  }
}
