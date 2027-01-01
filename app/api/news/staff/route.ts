import { NextResponse } from "next/server";
import { mergeNews, validateNews } from "@/lib/news-core";
import { getRssItems, readNewsRecord, setNewsHidden } from "@/lib/news-store";
import { getResumeSession } from "@/lib/resume-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Staff control for ഇന്നത്തെ വാർത്തകൾ (in /dashboard/notices): full merged
// list with origin + hidden flags, RSS status, hide/unhide, RSS refresh.
// Same signed session cookie as /api/notices/staff; no session = 401.

const HEADERS = { "Cache-Control": "private, no-store" };

async function requireStaff() {
  try {
    return await getResumeSession();
  } catch {
    return null;
  }
}

async function staffPayload(forceRss = false) {
  const record = await readNewsRecord();
  const validated = record.items.length ? validateNews({ items: record.items }) : null;
  const instinct = validated && "items" in validated ? validated.items : [];
  const rss = await getRssItems(record, { force: forceRss });
  const merged = mergeNews({
    instinct, rss: rss.items, hiddenIds: [],
    instinctUpdatedAt: record.updated_at,
  });
  const hidden = new Set(record.hidden_ids);
  return {
    ok: true,
    items: merged.items.map((i) => ({ ...i, hidden: hidden.has(i.id) })),
    instinct_count: instinct.length,
    updated_at: record.updated_at,
    stale: merged.stale,
    rss_used: merged.rssUsed,
    rss_fetched_at: rss.cache?.fetched_at ?? null,
    rss_feeds: rss.cache?.feeds ?? [],
  };
}

export async function GET() {
  if (!(await requireStaff()))
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401, headers: HEADERS });
  try {
    return NextResponse.json(await staffPayload(), { headers: HEADERS });
  } catch {
    return NextResponse.json(
      { ok: true, items: [], instinct_count: 0, updated_at: null, stale: true, rss_used: false, rss_fetched_at: null, rss_feeds: [] },
      { headers: HEADERS },
    );
  }
}

export async function POST(request: Request) {
  if (!(await requireStaff()))
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401, headers: HEADERS });
  let body: { action?: string; id?: string; hidden?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Body must be valid JSON" }, { status: 400, headers: HEADERS });
  }
  try {
    if (body.action === "refresh-rss") {
      return NextResponse.json(await staffPayload(true), { headers: HEADERS });
    }
    if (body.action === "set-hidden" && typeof body.id === "string" && body.id && typeof body.hidden === "boolean") {
      await setNewsHidden(body.id.slice(0, 120), body.hidden);
      return NextResponse.json(await staffPayload(), { headers: HEADERS });
    }
    return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400, headers: HEADERS });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Storage unavailable (has the home_news migration been run?)" },
      { status: 503, headers: HEADERS },
    );
  }
}
