import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { generateTextAi } from "@/lib/ai-text-server";
import { getIstDayKey, getResumeSession } from "@/lib/resume-auth";
import { loadReportContext } from "@/lib/staff-assistant/report-server";
import {
  aiPhrasingAccepted,
  eveningSmartLines,
  loginSmartLines,
  notificationLine,
  smartCommentNumbers,
} from "@/lib/mascot-smart-comments";
import {
  activeBellNotices,
  bellBadgeCount,
  toBellNotices,
  todayInKerala,
} from "@/lib/notices-bell";
import { readNotices } from "@/lib/notices-store";
import { validateNotices } from "@/lib/notices-validate";
import { notices as staticNotices } from "@/data/notices";
import {
  QUICK_HUB_ROW_ID,
  parseHubPayload,
  visibleAnnouncements,
} from "@/lib/quick-hub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* Mascot smart comments (staff only, 2026-12-31).
 * Deterministic numbers from the chatbot report engine stores
 * (loadReportContext): staff hear ONLY their own login's numbers,
 * admin hears the all-staff summary. Identity from the verified
 * session only — the client never supplies username/role, and this
 * route is never called from the customer homepage.
 *
 * ?kind=login|evening|notification → { numbers, lines }
 * ?kind=count → { numbers } only (notification polling, no AI cost)
 * AI phrasing via Connections → Mascot Buddy ("mascot-buddy" tool)
 * is optional: no key / error / altered numbers = Malayalam
 * template spoken exactly as built here. */

const rateBuckets = new Map<string, number[]>();
function rateLimited(username: string) {
  const now = Date.now();
  const hits = (rateBuckets.get(username) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (hits.length >= 120) return true;
  hits.push(now);
  rateBuckets.set(username, hits);
  return false;
}

/** Dashboard bell total for this staff member (notices + announcements). */
async function unreadNotificationCount(
  username: string,
  hiddenIds: number[],
): Promise<number> {
  const today = todayInKerala();
  let noticeCount = 0;
  try {
    const record = await readNotices();
    const raw =
      record?.notices?.length &&
      "notices" in validateNotices({ notices: record.notices })
        ? record.notices
        : staticNotices;
    noticeCount = activeBellNotices(toBellNotices(raw), today).length;
  } catch {
    noticeCount = activeBellNotices(toBellNotices(staticNotices), today).length;
  }

  let announcementCount = 0;
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && key) {
      const client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: row } = await client
        .from("feature_permissions")
        .select("permissions")
        .eq("id", QUICK_HUB_ROW_ID)
        .maybeSingle();
      const hub = parseHubPayload(row?.permissions);
      if (hub) {
        announcementCount = visibleAnnouncements(
          hub.announcements,
          [username],
          hiddenIds,
          today,
        ).length;
      }
    }
  } catch {
    announcementCount = 0;
  }
  return bellBadgeCount(noticeCount, announcementCount);
}

/** Optional AI rephrase; template wins unless numbers survive exactly. */
async function phraseLine(template: string): Promise<string> {
  try {
    const result = await generateTextAi(
      "mascot-buddy",
      `Rephrase this one short Malayalam mascot comment in Malayalam, friendly and playful, one line only. ` +
        `Keep EVERY number and amount exactly as written — do not add, remove or change any number. ` +
        `Reply with the rephrased comment only.\n\n${template}`,
      { temperature: 0.4, maxOutputTokens: 200, timeoutMs: 15000 },
    );
    if (result.ok && aiPhrasingAccepted(template, result.text)) {
      return result.text.trim();
    }
  } catch {
    /* template fallback */
  }
  return template;
}

export async function GET(req: NextRequest) {
  let session = null;
  try {
    session = await getResumeSession();
  } catch {
    return NextResponse.json({ error: "Login check failed." }, { status: 503 });
  }
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const username =
    (session as { username?: string; name?: string }).username ||
    (session as { name?: string }).name ||
    "staff";
  if (rateLimited(username)) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const kindParam = req.nextUrl.searchParams.get("kind") || "login";
  const kind = ["login", "evening", "notification", "count"].includes(kindParam)
    ? kindParam
    : "login";
  const hiddenIds = (req.nextUrl.searchParams.get("hidden") || "")
    .split(",")
    .map((x) => Number(x))
    .filter((x) => Number.isFinite(x))
    .slice(0, 200);

  const ctx = await loadReportContext(session);
  if (!ctx.dataAvailable) {
    // Fail closed: no numbers, no comment — never invent.
    return NextResponse.json(
      { ok: false, error: "data-unavailable" },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const unread = await unreadNotificationCount(username, hiddenIds);
  const numbers = smartCommentNumbers(ctx.actor, ctx.data, getIstDayKey(), unread);

  if (kind === "count") {
    return NextResponse.json(
      { ok: true, numbers },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const templates =
    kind === "evening"
      ? eveningSmartLines(numbers)
      : kind === "notification"
        ? [notificationLine(numbers)].filter((x): x is string => Boolean(x))
        : loginSmartLines(numbers);
  const lines = await Promise.all(templates.map(phraseLine));
  return NextResponse.json(
    { ok: true, numbers, lines },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
