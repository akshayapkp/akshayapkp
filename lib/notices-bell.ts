// Pure helpers for the dashboard Bell (notification) popup.
//
// The Bell shows the homepage notices (Instinct daily list) to staff inside
// the staff dashboard, including a clickable official-website link per
// notice (Irfan's request). The homepage/customer side still never shows
// links — the public API strips them; only this staff-only popup and the
// full staff page (/dashboard/notices) expose them. The documents checklist
// stays on the full page, so documents are dropped here at the boundary.

export type BellNotice = {
  title: string;
  tag?: string;
  lastDate?: string; // "YYYY-MM-DD"
  link?: string; // official website, staff-only
};

export const BELL_NOTICE_CAP = 6;

const MONTHS = [
  "ജനുവരി", "ഫെബ്രുവരി", "മാർച്ച്", "ഏപ്രിൽ", "മേയ്", "ജൂൺ",
  "ജൂലൈ", "ഓഗസ്റ്റ്", "സെപ്റ്റംബർ", "ഒക്ടോബർ", "നവംബർ", "ഡിസംബർ",
];

/** Today in Kerala as "YYYY-MM-DD" (same convention as HomeNotices). */
export function todayInKerala(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Whole days from `today` until the notice's lastDate; null when undated/invalid. */
export function bellDaysLeft(notice: BellNotice, today: string): number | null {
  if (!notice.lastDate) return null;
  const end = Date.parse(notice.lastDate + "T00:00:00+05:30");
  const start = Date.parse(today + "T00:00:00+05:30");
  if (Number.isNaN(end) || Number.isNaN(start)) return null;
  return Math.round((end - start) / 86400000);
}

/**
 * Sanitise whatever /api/notices/staff returned into BellNotices.
 * Anything malformed is dropped; documents are never copied across, and
 * only http(s) links are kept (no javascript:/data: URLs in the popup).
 */
export function toBellNotices(raw: unknown): BellNotice[] {
  if (!Array.isArray(raw)) return [];
  const out: BellNotice[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const title = typeof record.title === "string" ? record.title.trim() : "";
    if (!title) continue;
    const notice: BellNotice = { title };
    if (typeof record.tag === "string" && record.tag.trim()) notice.tag = record.tag.trim();
    if (typeof record.lastDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(record.lastDate)) {
      notice.lastDate = record.lastDate;
    }
    if (typeof record.link === "string" && /^https?:\/\/\S+$/.test(record.link.trim())) {
      notice.link = record.link.trim();
    }
    out.push(notice);
  }
  return out;
}

/**
 * Notices from a fetch result. A failed/401/non-JSON response yields an
 * empty list — the Bell then simply shows staff announcements, with no
 * fake notices and no crash.
 */
export function bellNoticesFromResponse(ok: boolean, data: unknown): BellNotice[] {
  if (!ok || !data || typeof data !== "object") return [];
  return toBellNotices((data as Record<string, unknown>).notices);
}

/**
 * Active notices for the Bell: expired excluded, soonest lastDate first,
 * undated after dated (original order kept within each group).
 */
export function activeBellNotices(list: BellNotice[], today: string): BellNotice[] {
  return list
    .map((notice, index) => ({ notice, index, left: bellDaysLeft(notice, today) }))
    .filter((entry) => entry.left === null || entry.left >= 0)
    .sort((a, b) => {
      if (a.left === null && b.left === null) return a.index - b.index;
      if (a.left === null) return 1; // undated after dated
      if (b.left === null) return -1;
      if (a.left !== b.left) return a.left - b.left; // soonest first
      return a.index - b.index;
    })
    .map((entry) => entry.notice);
}

/**
 * Bell badge total: active notices + unread staff announcements, because
 * the popup contains both. The popup header breaks the total down.
 */
export function bellBadgeCount(activeNoticeCount: number, announcementCount: number): number {
  return Math.max(0, activeNoticeCount) + Math.max(0, announcementCount);
}

export function formatBellLastDate(iso?: string): string {
  if (!iso) return "തീയതി പ്രഖ്യാപിച്ചിട്ടില്ല";
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return `${day} ${MONTHS[month - 1] || ""} ${year}`;
}

/** Malayalam days-left wording for one notice row. */
export function bellDateLabel(notice: BellNotice, today: string): string {
  const left = bellDaysLeft(notice, today);
  if (left === null) return "തീയതി പ്രഖ്യാപിച്ചിട്ടില്ല";
  const date = formatBellLastDate(notice.lastDate);
  if (left < 0) return `കഴിഞ്ഞു · ${date}`;
  if (left === 0) return `ഇന്ന് അവസാനിക്കും · ${date}`;
  if (left === 1) return `നാളെ അവസാനിക്കും · ${date}`;
  return `${left} ദിവസം ബാക്കി · അവസാന തീയതി: ${date}`;
}
