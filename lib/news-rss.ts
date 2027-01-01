// RSS backup for ഇന്നത്തെ വാർത്തകൾ. Headline + very short excerpt +
// source attribution + link to the source only — never full article text.
// Default feeds verified returning RSS on 2027-01-01 (curl):
//  - Mathrubhumi (Malayalam, Kerala) https://www.mathrubhumi.com/rss 200
//  - Oneindia Malayalam https://malayalam.oneindia.com/rss/feeds/malayalam-news-fb.xml 200
//  - PIB (Govt of India, English) https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3 200
// Not used: Onmanorama RSS (terms: personal use only), Asianet (1.2 MB feed),
// DD News / Kerala govt / Samayam guessed URLs (404). Admin can edit this
// list in code; each feed fails in isolation.
import type { NewsCategory, NewsItem } from "@/lib/news-core";

export interface NewsFeed {
  name: string;
  source: string;
  url: string;
  category: NewsCategory;
}

export const NEWS_FEEDS: NewsFeed[] = [
  { name: "Mathrubhumi", source: "മാതൃഭൂമി", url: "https://www.mathrubhumi.com/rss", category: "കേരളം" },
  { name: "Oneindia Malayalam", source: "വൺഇന്ത്യ മലയാളം", url: "https://malayalam.oneindia.com/rss/feeds/malayalam-news-fb.xml", category: "കേരളം" },
  { name: "PIB", source: "PIB (കേന്ദ്ര സർക്കാർ)", url: "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3", category: "സർക്കാർ അറിയിപ്പുകൾ" },
];

function decodeEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ").trim();
}

function tag(block: string, names: string[]): string {
  for (const name of names) {
    const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
    if (m) return decodeEntities(m[1]);
    const self = block.match(new RegExp(`<${name}[^>]*href="([^"]+)"`, "i"));
    if (self) return self[1].trim();
  }
  return "";
}

/** Minimal RSS 2.0 / Atom parser (no deps). Exported for fixture tests. */
export function parseFeedXml(xml: string, feed: NewsFeed, maxItems = 12): NewsItem[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi)
    || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  const items: NewsItem[] = [];
  for (const block of blocks.slice(0, maxItems)) {
    const headline = tag(block, ["title"]).slice(0, 220);
    const link = tag(block, ["link", "guid"]);
    const excerpt = tag(block, ["description", "summary"]).slice(0, 240);
    const dateRaw = tag(block, ["pubDate", "published", "updated", "dc:date"]);
    const when = dateRaw ? new Date(dateRaw) : null;
    if (!headline || !link.startsWith("https://")) continue;
    const publishedAt = when && !Number.isNaN(when.getTime()) ? when.toISOString() : new Date().toISOString();
    items.push({
      id: `rss-${feed.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Buffer.from(link).toString("base64url").slice(0, 24)}`,
      headline,
      summary: excerpt || headline,
      category: feed.category,
      source: feed.source,
      link,
      publishedAt,
      origin: "rss",
    });
  }
  return items;
}

export interface FeedStatus { name: string; ok: boolean; count: number; error?: string }

export async function fetchRssNews(
  feeds: NewsFeed[] = NEWS_FEEDS,
  fetchImpl: typeof fetch = fetch,
): Promise<{ items: NewsItem[]; feeds: FeedStatus[] }> {
  const results = await Promise.all(feeds.map(async (feed) => {
    try {
      const res = await fetchImpl(feed.url, {
        headers: { "User-Agent": "AKSHAYA-POOKIPARAMB-News/1.0 (+https://akshayapkp.vercel.app)" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = (await res.text()).slice(0, 600_000);
      const items = parseFeedXml(xml, feed);
      return { items, status: { name: feed.name, ok: items.length > 0, count: items.length } as FeedStatus };
    } catch (e) {
      return { items: [] as NewsItem[], status: { name: feed.name, ok: false, count: 0, error: e instanceof Error ? e.message : "fetch failed" } as FeedStatus };
    }
  }));
  return { items: results.flatMap((r) => r.items), feeds: results.map((r) => r.status) };
}
