/**
 * Automatic festival themes — dates come from the internet, not by hand.
 *
 * Primary feed : Malayalam Calendar (calendar.armid.in) "all festivals"
 *                iCal feed — covers New Year, Vishu, both Eids, Onam,
 *                Deepavali and Christmas, years ahead, refreshed daily.
 * Secondary    : Office Holidays Kerala iCal feed (follows the Kerala
 *                gazette; no New Year's Day, which the primary covers).
 * Server fetch + weekly cache: app/lib/festivalFeed.ts, served to the
 * browser via app/api/festival-theme/route.ts. Page render never waits
 * on the feeds; if both are unreachable the FALLBACK snapshot below is
 * used so the site never breaks. Nobody needs to edit dates each year —
 * the fallback is only a safety net.
 *
 * A theme gently appears `leadDays` before the festival, is full on the
 * day, fades over `fadeDays`, then disappears. Overlaps: strongest wins.
 * Eid dates are moon-dependent/tentative in the feeds; the multi-day
 * window naturally tolerates a ±1 day shift.
 *
 * Preview (demo/testing): ?festival=onam|christmas|deepavali|eid-fitr|
 * eid-adha|vishu|new-year|off  (old ?newyear=preview also works).
 * Staff Auto/Off toggle on the dashboard is per-device (localStorage).
 */

export type FestivalDecoration =
  | "lights"
  | "flowers"
  | "diya"
  | "crescent"
  | "snow";

export interface FestivalTheme {
  id: string;
  name: string;
  leadDays: number;
  fadeDays: number;
  /** May contain {year}, replaced with the festival's year. */
  greetingEn: string;
  greetingMl: string;
  icon: string;
  colors: string[];
  badgeGradient: string;
  decoration: FestivalDecoration;
}

export const FESTIVAL_THEMES: FestivalTheme[] = [
  {
    id: "new-year",
    name: "New Year",
    leadDays: 0,
    fadeDays: 4, // Jan 1 full -> Jan 5 gentle -> Jan 6 gone
    greetingEn: "Happy New Year {year}",
    greetingMl: "പുതുവത്സരാശംസകൾ",
    icon: "🎉",
    colors: ["#14b8a6", "#f5c542", "#fb7185", "#34d399", "#38bdf8", "#fbbf24"],
    badgeGradient: "linear-gradient(100deg,#0d2c66,#0e7490 45%,#b45309 110%)",
    decoration: "lights",
  },
  {
    id: "eid-fitr",
    name: "Eid al-Fitr (Cheriya Perunnal)",
    leadDays: 2,
    fadeDays: 2,
    greetingEn: "Eid Mubarak",
    greetingMl: "ഈദ് മുബാറക് · ചെറിയ പെരുന്നാൾ ആശംസകൾ",
    icon: "🌙",
    colors: ["#0f766e", "#14b8a6", "#f5c542", "#a7f3d0", "#fbbf24"],
    badgeGradient: "linear-gradient(100deg,#042f2e,#0f766e 55%,#b45309 115%)",
    decoration: "crescent",
  },
  {
    id: "vishu",
    name: "Vishu",
    leadDays: 2,
    fadeDays: 2,
    greetingEn: "Happy Vishu",
    greetingMl: "വിഷു ആശംസകൾ",
    icon: "🌼",
    colors: ["#facc15", "#f59e0b", "#fde68a", "#84cc16", "#fbbf24"],
    badgeGradient: "linear-gradient(100deg,#713f12,#b45309 50%,#65a30d 115%)",
    decoration: "flowers",
  },
  {
    id: "eid-adha",
    name: "Eid al-Adha (Bakrid / Valiya Perunnal)",
    leadDays: 2,
    fadeDays: 2,
    greetingEn: "Eid Mubarak · Bakrid",
    greetingMl: "ബക്രീദ് ആശംസകൾ · വലിയ പെരുന്നാൾ",
    icon: "🌙",
    colors: ["#0f766e", "#2dd4bf", "#f5c542", "#a7f3d0", "#fbbf24"],
    badgeGradient: "linear-gradient(100deg,#042f2e,#115e59 55%,#92400e 115%)",
    decoration: "crescent",
  },
  {
    id: "onam",
    name: "Onam (Thiruvonam)",
    leadDays: 9, // from Atham
    fadeDays: 2,
    greetingEn: "Happy Onam",
    greetingMl: "ഓണാശംസകൾ",
    icon: "🌸",
    colors: ["#f59e0b", "#facc15", "#fb7185", "#84cc16", "#f97316", "#fef08a"],
    badgeGradient: "linear-gradient(100deg,#7c2d12,#b45309 45%,#4d7c0f 110%)",
    decoration: "flowers",
  },
  {
    id: "deepavali",
    name: "Deepavali",
    leadDays: 3,
    fadeDays: 2,
    greetingEn: "Happy Deepavali",
    greetingMl: "ദീപാവലി ആശംസകൾ",
    icon: "🪔",
    colors: ["#f59e0b", "#f97316", "#facc15", "#ef4444", "#fde68a"],
    badgeGradient: "linear-gradient(100deg,#450a0a,#9a3412 50%,#b45309 110%)",
    decoration: "diya",
  },
  {
    id: "christmas",
    name: "Christmas",
    leadDays: 5,
    fadeDays: 3,
    greetingEn: "Merry Christmas",
    greetingMl: "ക്രിസ്മസ് ആശംസകൾ",
    icon: "🎄",
    colors: ["#ef4444", "#22c55e", "#f5c542", "#f8fafc", "#fbbf24"],
    badgeGradient: "linear-gradient(100deg,#450a0a,#166534 55%,#92400e 115%)",
    decoration: "snow",
  },
];

export interface DatedFestival {
  theme: FestivalTheme;
  /** Main festival day, YYYY-MM-DD (Asia/Kolkata). */
  mainDate: string;
  source: string;
}

/**
 * FALLBACK SNAPSHOT — verified 2027 dates, used only if the feeds are
 * unreachable or a festival is missing from them. Checked 2026-12-27
 * against Kerala Govt holiday list G.O.(P) No.22/2026/GAD, Drik Panchang
 * (Thiruvonam 12 Sep 2027) and India Eid listings. Eid dates are
 * expected/moon-dependent. Normal operation never needs editing here.
 */
export const FALLBACK_DATES: Record<string, string[]> = {
  "new-year": ["2027-01-01", "2028-01-01"],
  "eid-fitr": ["2027-03-10"],
  vishu: ["2027-04-15"],
  "eid-adha": ["2027-05-17"],
  onam: ["2027-09-12"],
  deepavali: ["2027-10-28"],
  christmas: ["2027-12-25"],
};

/* ---------------- iCal parsing + name matching ---------------- */

export interface CalendarEvent {
  /** YYYY-MM-DD */
  date: string;
  summary: string;
}

export function parseIcs(text: string): CalendarEvent[] {
  // Unfold continuation lines (RFC 5545: lines starting with space/tab).
  const unfolded = text.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "");
  const events: CalendarEvent[] = [];
  for (const block of unfolded.split("BEGIN:VEVENT").slice(1)) {
    const dt = block.match(/DTSTART[^:\r\n]*:(\d{4})(\d{2})(\d{2})/);
    const sm = block.match(/SUMMARY[^:\r\n]*:([^\r\n]+)/);
    if (!dt || !sm) continue;
    events.push({
      date: `${dt[1]}-${dt[2]}-${dt[3]}`,
      summary: sm[1].replace(/\\,/g, ",").replace(/\\;/g, ";").trim(),
    });
  }
  return events;
}

function normalise(s: string): string {
  return s
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Map a feed event name to a festival theme id, or null.
 * Only the MAIN day matches (e.g. Thiruvonam, not First/Third Onam;
 * Id-ul-Adha, not the extra "Id-ul-Ad'ha Holiday" after it).
 */
export function matchFestivalId(summary: string): string | null {
  const s = normalise(summary.replace(/^kerala\s*:\s*/i, ""));
  if (s.includes("malayalam new year")) return null;
  if (s.includes("new year")) return "new-year";
  if (/(id ul fitr|eid ul fitr|eid al fitr|ramzan id|idul fitr)/.test(s)) return "eid-fitr";
  if (/(id ul adha|eid ul adha|eid al adha|bakrid|idul adha|id ul zuha)/.test(s)) {
    return s.endsWith("holiday") ? null : "eid-adha";
  }
  if (s === "vishu" || s.startsWith("vishu ")) return "vishu";
  if (s.includes("thiruvonam")) return "onam";
  if (s.includes("deepavali") || s.includes("diwali")) return "deepavali";
  if ((s.includes("christmas")) && !s.includes("eve")) return "christmas";
  return null;
}

/**
 * Merge dated festivals from feed events (in priority order) with the
 * fallback snapshot. First source to provide a festival+year wins.
 * Fixed-date festivals (New Year, Christmas) are also generated for the
 * current/next year so they recur even if a feed drops them.
 */
export function buildDatedFestivals(
  sources: { name: string; events: CalendarEvent[] }[],
  now: Date = new Date(),
): DatedFestival[] {
  const byKey = new Map<string, DatedFestival>();
  const themeById = new Map(FESTIVAL_THEMES.map((t) => [t.id, t]));
  const add = (id: string, mainDate: string, source: string) => {
    const theme = themeById.get(id);
    if (!theme) return;
    const key = `${id}:${mainDate.slice(0, 4)}`;
    if (!byKey.has(key)) byKey.set(key, { theme, mainDate, source });
  };

  for (const { name, events } of sources) {
    // Earliest date per festival+year within a source (e.g. Deepavali
    // Kerala day before pan-India Diwali if a feed lists both).
    const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date));
    for (const ev of sorted) {
      const id = matchFestivalId(ev.summary);
      if (id) add(id, ev.date, name);
    }
  }
  for (const [id, dates] of Object.entries(FALLBACK_DATES)) {
    for (const d of dates) add(id, d, "fallback-snapshot");
  }
  const year = Number(istDateString(now).slice(0, 4));
  for (const y of [year, year + 1]) {
    add("new-year", `${y}-01-01`, "fixed-date");
    add("christmas", `${y}-12-25`, "fixed-date");
  }
  return [...byKey.values()].sort((a, b) => a.mainDate.localeCompare(b.mainDate));
}

/* ---------------- active festival / intensity ---------------- */

export interface ActiveFestival {
  festival: FestivalTheme & { greetingEn: string };
  mainDate: string;
  source: string;
  /** 0..1 — 1 on the main day, ramping up before, fading after. */
  intensity: number;
}

export function istDateString(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "01";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

export function festivalIntensity(theme: FestivalTheme, mainDate: string, todayIst: string): number {
  const diff = dayDiff(todayIst, mainDate);
  if (diff === 0) return 1;
  if (diff < 0) {
    if (-diff > theme.leadDays) return 0;
    return 0.3 + 0.4 * (1 - -diff / (theme.leadDays + 1));
  }
  if (diff > theme.fadeDays) return 0;
  return Math.max(0.22, 1 - (0.82 * diff) / (theme.fadeDays + 0.5));
}

function toActive(d: DatedFestival, intensity: number): ActiveFestival {
  return {
    festival: {
      ...d.theme,
      greetingEn: d.theme.greetingEn.replace("{year}", d.mainDate.slice(0, 4)),
    },
    mainDate: d.mainDate,
    source: d.source,
    intensity,
  };
}

/** Active festival from dated entries; override = ?festival= value. */
export function activeFestivalFrom(
  dated: DatedFestival[],
  now: Date = new Date(),
  override?: string | null,
  legacyNewYear?: string | null,
): ActiveFestival | null {
  if (override === "off" || legacyNewYear === "off") return null;
  const wanted =
    override && override !== "auto"
      ? override
      : legacyNewYear?.startsWith("preview")
        ? "new-year"
        : null;
  const today = istDateString(now);
  if (wanted) {
    const theme = FESTIVAL_THEMES.find((t) => t.id === wanted);
    if (!theme) return null;
    const upcoming =
      dated.filter((d) => d.theme.id === wanted && d.mainDate >= today)[0] ??
      dated.filter((d) => d.theme.id === wanted).at(-1) ?? {
        theme,
        mainDate: `${today.slice(0, 4)}-01-01`,
        source: "preview",
      };
    const intensity =
      legacyNewYear === "preview-medium" ? 0.65 : legacyNewYear === "preview-fade" ? 0.3 : 1;
    return toActive(upcoming, intensity);
  }

  let best: ActiveFestival | null = null;
  let bestDist = Infinity;
  for (const d of dated) {
    const intensity = festivalIntensity(d.theme, d.mainDate, today);
    if (intensity <= 0) continue;
    const dist = Math.abs(dayDiff(today, d.mainDate));
    if (!best || intensity > best.intensity || (intensity === best.intensity && dist < bestDist)) {
      best = toActive(d, intensity);
      bestDist = dist;
    }
  }
  return best;
}

/** Fallback-only active festival (client preview / feed failure). */
export function activeFestivalFallback(
  now: Date = new Date(),
  override?: string | null,
  legacyNewYear?: string | null,
): ActiveFestival | null {
  return activeFestivalFrom(buildDatedFestivals([], now), now, override, legacyNewYear);
}
