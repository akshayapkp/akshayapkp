import { NextResponse } from "next/server";
import { isNewsStale, mergeNews, nextNewsSlotLabel, validateNews } from "@/lib/news-core";
import { getRssItems, readNewsRecord } from "@/lib/news-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public read for ഇന്നത്തെ വാർത്തകൾ. Instinct items are primary; RSS
// backup joins only when Instinct is stale (>6h) or thin (<5 items).
// Staff-hidden items never leave the server. Before migration/first
// update: RSS-only if reachable, else an honest empty list.
export async function GET() {
  try {
    const record = await readNewsRecord();
    const validated = record.items.length ? validateNews({ items: record.items }) : null;
    const instinct = validated && "items" in validated ? validated.items : [];
    const needRss = isNewsStale(record.updated_at) || instinct.length < 5;
    const rss = needRss ? await getRssItems(record) : { items: [], cache: record.rss_cache };
    const merged = mergeNews({
      instinct, rss: rss.items, hiddenIds: record.hidden_ids,
      instinctUpdatedAt: record.updated_at,
    });
    return NextResponse.json(
      {
        ok: true,
        items: merged.items,
        updated_at: record.updated_at,
        stale: merged.stale,
        rss_used: merged.rssUsed,
        next_update: nextNewsSlotLabel(),
      },
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } },
    );
  } catch {
    return NextResponse.json(
      { ok: true, items: [], updated_at: null, stale: true, rss_used: false, next_update: nextNewsSlotLabel() },
      { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } },
    );
  }
}
