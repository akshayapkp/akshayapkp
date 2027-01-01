// ഇന്നത്തെ വാർത്തകൾ (hybrid news): Instinct primary summaries + RSS backup.
// Pure validation / merge helpers — no I/O, unit-tested with dummy data.

export const NEWS_CATEGORIES = [
  "കേരളം", "ഇന്ത്യ", "ലോകം", "കായികം", "പ്രാദേശികം", "സർക്കാർ അറിയിപ്പുകൾ",
] as const;
export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export interface NewsItem {
  id: string;
  headline: string;
  summary: string;
  category: NewsCategory;
  source: string;
  link?: string;
  publishedAt: string; // ISO instant
  breaking?: boolean;
  origin: "instinct" | "rss";
}

export const NEWS_STALE_MS = 6 * 60 * 60 * 1000;
export const NEWS_MIN_ACTIVE = 5;
export const NEWS_MAX_PUBLIC = 30;

const HTML_ISH = /<[^>]*>|javascript:|data:/i;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

function clean(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const t = value.replace(/\s+/g, " ").trim();
  if (!t || t.length > max || HTML_ISH.test(t) || CONTROL.test(value)) return null;
  return t;
}

export function validateNews(payload: unknown): { items: NewsItem[] } | { error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    return { error: 'Body must be JSON: {"items":[...]}' };
  for (const key of Object.keys(payload as Record<string, unknown>))
    if (key !== "items") return { error: `unknown top-level field "${key}"` };
  const list = (payload as Record<string, unknown>).items;
  if (!Array.isArray(list) || list.length === 0 || list.length > 40)
    return { error: "items must be an array of 1-40 items" };
  const allowed = new Set(["id", "headline", "summary", "category", "source", "link", "publishedAt", "breaking"]);
  const seen = new Set<string>();
  const items: NewsItem[] = [];
  for (const [i, raw] of list.entries()) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      return { error: `items[${i}] must be an object` };
    const item = raw as Record<string, unknown>;
    for (const key of Object.keys(item))
      if (!allowed.has(key)) return { error: `items[${i}]: unknown field "${key}"` };
    const id = clean(item.id, 80);
    const headline = clean(item.headline, 220);
    const summary = clean(item.summary, 600);
    const source = clean(item.source, 80);
    if (!id || !/^[A-Za-z0-9._-]+$/.test(id)) return { error: `items[${i}].id: required, letters/numbers/._- only` };
    if (seen.has(id)) return { error: `items[${i}].id: duplicate "${id}"` };
    seen.add(id);
    if (!headline) return { error: `items[${i}].headline: required, max 220 chars, no HTML` };
    if (!summary) return { error: `items[${i}].summary: required own-words summary, max 600 chars, no HTML` };
    if (!source) return { error: `items[${i}].source: required (verified source name)` };
    if (!(NEWS_CATEGORIES as readonly string[]).includes(String(item.category)))
      return { error: `items[${i}].category must be one of: ${NEWS_CATEGORIES.join(", ")}` };
    const publishedAt = typeof item.publishedAt === "string" ? item.publishedAt : "";
    const when = new Date(publishedAt);
    if (!publishedAt || Number.isNaN(when.getTime()))
      return { error: `items[${i}].publishedAt: required ISO date-time` };
    if (when.getTime() > Date.now() + 60 * 60 * 1000)
      return { error: `items[${i}].publishedAt: cannot be in the future` };
    const out: NewsItem = {
      id, headline, summary, source,
      category: item.category as NewsCategory,
      publishedAt: when.toISOString(),
      origin: "instinct",
    };
    if (item.link !== undefined && item.link !== null && item.link !== "") {
      const link = clean(item.link, 500);
      if (!link || /\s/.test(link) || !link.startsWith("https://"))
        return { error: `items[${i}].link must be an https URL` };
      try { new URL(link); } catch { return { error: `items[${i}].link is not a valid URL` }; }
      out.link = link;
    }
    if (item.breaking !== undefined) {
      if (typeof item.breaking !== "boolean") return { error: `items[${i}].breaking must be true/false` };
      if (item.breaking) out.breaking = true;
    }
    items.push(out);
  }
  return { items };
}

export function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function dedupeNews(items: NewsItem[]): NewsItem[] {
  const seen = new Set<string>();
  const out: NewsItem[] = [];
  for (const item of items) {
    const keys = [normalizeTitle(item.headline), item.link ? item.link.replace(/\/$/, "") : ""].filter(Boolean);
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    out.push(item);
  }
  return out;
}

export function sortNewsNewest(items: NewsItem[]): NewsItem[] {
  return [...items].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

/** Instinct is stale when never updated or last update > 6h ago. */
export function isNewsStale(updatedAt: string | null, now = Date.now()): boolean {
  if (!updatedAt) return true;
  const t = new Date(updatedAt).getTime();
  return Number.isNaN(t) || now - t > NEWS_STALE_MS;
}

export interface MergedNews {
  items: NewsItem[];
  stale: boolean;
  rssUsed: boolean;
}

/** Instinct primary. RSS joins only when Instinct is stale/empty or thin
 *  (<5 visible items). Hidden ids always excluded. Newest first, cap 30. */
export function mergeNews(input: {
  instinct: NewsItem[];
  rss: NewsItem[];
  hiddenIds: string[];
  instinctUpdatedAt: string | null;
  now?: number;
}): MergedNews {
  const now = input.now ?? Date.now();
  const hidden = new Set(input.hiddenIds);
  const instinct = sortNewsNewest(dedupeNews(input.instinct.filter((i) => !hidden.has(i.id))));
  const stale = isNewsStale(input.instinctUpdatedAt, now);
  const rssUsed = stale || instinct.length < NEWS_MIN_ACTIVE;
  const rss = rssUsed ? input.rss.filter((i) => !hidden.has(i.id)) : [];
  const items = sortNewsNewest(dedupeNews([...instinct, ...rss])).slice(0, NEWS_MAX_PUBLIC);
  return { items, stale, rssUsed };
}

export function newsCountsByCategory(items: NewsItem[]): Record<NewsCategory, number> {
  const counts = Object.fromEntries(NEWS_CATEGORIES.map((c) => [c, 0])) as Record<NewsCategory, number>;
  for (const item of items) counts[item.category] = (counts[item.category] ?? 0) + 1;
  return counts;
}

/** Malayalam relative time, e.g. "25 മിനിറ്റ് മുമ്പ്", "2 മണിക്കൂർ മുമ്പ്". */
export function relativeTimeMl(iso: string, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "ഇപ്പോൾ";
  if (mins < 60) return `${mins} മിനിറ്റ് മുമ്പ്`;
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  if (hours < 24) return rest ? `${hours} മണിക്കൂർ ${rest} മിനിറ്റ് മുമ്പ്` : `${hours} മണിക്കൂർ മുമ്പ്`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "ഇന്നലെ" : `${days} ദിവസം മുമ്പ്`;
}

/** Next scheduled Instinct update slot (IST 7:00 / 13:00 / 18:00 / 21:00). */
export function nextNewsSlotLabel(now = new Date()): string {
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const slots: Array<[number, string]> = [
    [7 * 60, "രാവിലെ 7 മണിക്ക്"], [13 * 60, "ഉച്ചയ്ക്ക് 1 മണിക്ക്"],
    [18 * 60, "വൈകുന്നേരം 6 മണിക്ക്"], [21 * 60, "രാത്രി 9 മണിക്ക്"],
  ];
  for (const [at, label] of slots) if (mins < at) return `അടുത്ത update ${label}`;
  return "അടുത്ത update നാളെ രാവിലെ 7 മണിക്ക്";
}
