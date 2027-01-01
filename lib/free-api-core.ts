/* Free-API / public-data features (Irfan approved ALL from demo
 * 2027-01-01; real build same day). Pure core logic — no fetch here.
 *
 * Honesty rules (same as homepage gold rate): a card shows ONLY
 * fresh data with its source + updated time; stale/unavailable data
 * hides the card automatically. Never fake, estimated or silently
 * manual data presented as live. Admin-managed entries (deadlines,
 * fuel, lottery result, UIDAI alerts) always carry their date and
 * auto-hide after their freshness window. */

export const FREE_API_FEATURES = [
  "psc", "deadlines", "weatherWarning", "fuel", "train", "lottery",
  "ifscRto", "bankHolidays", "mandi", "portalHealth", "uidaiAlerts",
  "deadlineRadar",
] as const;
export type FreeApiFeature = (typeof FREE_API_FEATURES)[number];

export const FREE_API_LABELS: Record<FreeApiFeature, { ml: string; en: string }> = {
  psc: { ml: "PSC വിജ്ഞാപനങ്ങൾ", en: "PSC notifications" },
  deadlines: { ml: "അവസാന തീയതികൾ", en: "Deadline Calendar" },
  weatherWarning: { ml: "കാലാവസ്ഥ മുന്നറിയിപ്പ്", en: "Weather warning" },
  fuel: { ml: "ഇന്ധന & LPG വില", en: "Fuel & LPG prices" },
  train: { ml: "Train / PNR പരിശോധന", en: "Train / PNR check" },
  lottery: { ml: "Kerala Lottery Result", en: "Kerala Lottery result" },
  ifscRto: { ml: "IFSC / RTO പരിശോധന", en: "IFSC / RTO lookup" },
  bankHolidays: { ml: "Bank അവധികൾ", en: "Bank holidays" },
  mandi: { ml: "കർഷക വിള വില", en: "Mandi prices" },
  portalHealth: { ml: "Portal Health Monitor", en: "Portal Health Monitor" },
  uidaiAlerts: { ml: "UIDAI SOP അറിയിപ്പുകൾ", en: "UIDAI SOP alerts" },
  deadlineRadar: { ml: "Deadline Radar (7 ദിവസം)", en: "Deadline Radar" },
};

export type FreeApiSettings = Record<FreeApiFeature, boolean>;

/* Lottery is DEFAULT OFF (Irfan's rule); everything else on. */
export const DEFAULT_FREE_API_SETTINGS: FreeApiSettings = {
  psc: true, deadlines: true, weatherWarning: true, fuel: true,
  train: true, lottery: false, ifscRto: true, bankHolidays: true,
  mandi: true, portalHealth: true, uidaiAlerts: true, deadlineRadar: true,
};

export function sanitizeFreeApiSettings(raw: unknown): FreeApiSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_FREE_API_SETTINGS };
  for (const key of FREE_API_FEATURES) {
    if (typeof r[key] === "boolean") out[key] = r[key] as boolean;
  }
  return out;
}

/* ---------- IST date helpers ---------- */
const IST = "Asia/Kolkata";
export function istDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(date); // YYYY-MM-DD
}
/** Whole days from today (IST) until a YYYY-MM-DD date; negative = past. */
export function daysUntilIst(dateKey: string, now: Date = new Date()): number {
  const a = Date.parse(`${istDateKey(now)}T00:00:00Z`);
  const b = Date.parse(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  return Math.round((b - a) / 86400000);
}
export function countdownLabelMl(days: number): string {
  if (!Number.isFinite(days)) return "";
  if (days < 0) return "കഴിഞ്ഞു";
  if (days === 0) return "ഇന്ന് അവസാന ദിവസം!";
  if (days === 1) return "നാളെ അവസാനം";
  return `${days} ദിവസം ബാക്കി`;
}

/* ---------- freshness / stale-hide ---------- */
/** True while `updatedAt` is within maxAgeMs. Missing/invalid = stale. */
export function isFresh(updatedAt: string | null | undefined, maxAgeMs: number, now: Date = new Date()): boolean {
  if (!updatedAt) return false;
  const t = Date.parse(updatedAt);
  return Number.isFinite(t) && now.getTime() - t <= maxAgeMs && t - now.getTime() <= 86400000;
}
export const FRESHNESS = {
  weatherMs: 3 * 3600000,
  fuelMs: 48 * 3600000,       // admin-entered price hides after 2 days
  lotteryMs: 36 * 3600000,    // result hides after 1.5 days
  mandiMs: 4 * 86400000,
  pscMs: 45 * 86400000,       // latest gazette older than this = hide
  uidaiMs: 60 * 86400000,
} as const;

/* ---------- admin-managed entries ---------- */
export const DEADLINE_CATEGORIES = ["PSC", "ജോലി", "പരീക്ഷ", "സ്കോളർഷിപ്പ്", "മറ്റുള്ളവ"] as const;
export interface DeadlineEntry {
  id: string; title: string; category: string; lastDate: string; // YYYY-MM-DD
  link?: string; note?: string;
}
export interface FuelEntry {
  petrol: number | null; diesel: number | null; lpg: number | null;
  place: string; date: string; // YYYY-MM-DD the price belongs to
}
export interface LotteryEntry {
  drawName: string; date: string; firstPrizeNumber: string; firstPrizeAmount?: string;
}
export interface UidaiAlertEntry {
  id: string; title: string; date: string; link?: string;
}
export interface FreeApiEntries {
  deadlines: DeadlineEntry[];
  fuel: FuelEntry | null;
  lottery: LotteryEntry | null;
  uidaiAlerts: UidaiAlertEntry[];
}
export const EMPTY_ENTRIES: FreeApiEntries = { deadlines: [], fuel: null, lottery: null, uidaiAlerts: [] };

const cleanText = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
const cleanDate = (v: unknown) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) ? v : "";
const cleanLink = (v: unknown) => {
  const s = cleanText(v, 300);
  return /^https:\/\/[^\s]+$/.test(s) ? s : undefined;
};
const cleanPrice = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 && n < 100000 ? Math.round(n * 100) / 100 : null;
};

export function sanitizeEntries(raw: unknown): FreeApiEntries {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const deadlines = (Array.isArray(r.deadlines) ? r.deadlines : [])
    .slice(0, 60)
    .map((d, i) => {
      const o = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
      return {
        id: cleanText(o.id, 40) || `d${i}`,
        title: cleanText(o.title, 140),
        category: (DEADLINE_CATEGORIES as readonly string[]).includes(String(o.category)) ? String(o.category) : "മറ്റുള്ളവ",
        lastDate: cleanDate(o.lastDate),
        link: cleanLink(o.link),
        note: cleanText(o.note, 140) || undefined,
      };
    })
    .filter((d) => d.title && d.lastDate);
  const f = (r.fuel && typeof r.fuel === "object" ? r.fuel : null) as Record<string, unknown> | null;
  const fuel: FuelEntry | null = f && cleanDate(f.date)
    ? { petrol: cleanPrice(f.petrol), diesel: cleanPrice(f.diesel), lpg: cleanPrice(f.lpg),
        place: cleanText(f.place, 60) || "മലപ്പുറം", date: cleanDate(f.date) }
    : null;
  const l = (r.lottery && typeof r.lottery === "object" ? r.lottery : null) as Record<string, unknown> | null;
  const lottery: LotteryEntry | null = l && cleanDate(l.date) && cleanText(l.firstPrizeNumber, 30)
    ? { drawName: cleanText(l.drawName, 80), date: cleanDate(l.date),
        firstPrizeNumber: cleanText(l.firstPrizeNumber, 30).toUpperCase(),
        firstPrizeAmount: cleanText(l.firstPrizeAmount, 40) || undefined }
    : null;
  const uidaiAlerts = (Array.isArray(r.uidaiAlerts) ? r.uidaiAlerts : [])
    .slice(0, 20)
    .map((a, i) => {
      const o = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
      return { id: cleanText(o.id, 40) || `u${i}`, title: cleanText(o.title, 180),
               date: cleanDate(o.date), link: cleanLink(o.link) };
    })
    .filter((a) => a.title && a.date);
  return { deadlines, fuel: fuel && (fuel.petrol || fuel.diesel || fuel.lpg) ? fuel : null, lottery, uidaiAlerts };
}

/** Upcoming deadlines only (today onwards), soonest first. */
export function upcomingDeadlines(entries: DeadlineEntry[], now: Date = new Date()): (DeadlineEntry & { daysLeft: number })[] {
  return entries
    .map((d) => ({ ...d, daysLeft: daysUntilIst(d.lastDate, now) }))
    .filter((d) => Number.isFinite(d.daysLeft) && d.daysLeft >= 0)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}
/** Deadline Radar: due within the next 7 days (inclusive). */
export function radarDeadlines(entries: DeadlineEntry[], now: Date = new Date()) {
  return upcomingDeadlines(entries, now).filter((d) => d.daysLeft <= 7);
}

/* ---------- IFSC / RTO / PNR validation ---------- */
export const isValidIfsc = (v: string) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v.trim().toUpperCase());
export const isValidPnr = (v: string) => /^\d{10}$/.test(v.replace(/\s/g, ""));
export const isValidTrainNo = (v: string) => /^\d{5}$/.test(v.trim());

/* Kerala RTO codes — public reference data (not live data). */
export const KL_RTO: Record<string, string> = {
  "KL-01": "Thiruvananthapuram", "KL-02": "Kollam", "KL-03": "Pathanamthitta",
  "KL-04": "Alappuzha", "KL-05": "Kottayam", "KL-06": "Idukki", "KL-07": "Ernakulam",
  "KL-08": "Thrissur", "KL-09": "Palakkad", "KL-10": "Malappuram", "KL-11": "Kozhikode",
  "KL-12": "Wayanad", "KL-13": "Kannur", "KL-14": "Kasaragod", "KL-15": "KSRTC Thiruvananthapuram",
  "KL-16": "Attingal", "KL-17": "Muvattupuzha", "KL-18": "Vadakara", "KL-19": "Parassala",
  "KL-20": "Neyyattinkara", "KL-21": "Nedumangad", "KL-22": "Kazhakkoottam", "KL-23": "Karunagappally",
  "KL-24": "Kottarakkara", "KL-25": "Punalur", "KL-26": "Adoor", "KL-27": "Thiruvalla",
  "KL-28": "Mallappally", "KL-29": "Kayamkulam", "KL-30": "Chengannur", "KL-31": "Mavelikkara",
  "KL-32": "Cherthala", "KL-33": "Changanassery", "KL-34": "Kanjirappally", "KL-35": "Pala",
  "KL-36": "Vaikom", "KL-37": "Vandiperiyar", "KL-38": "Thodupuzha", "KL-39": "Thripunithura",
  "KL-40": "Perumbavoor", "KL-41": "Aluva", "KL-42": "North Paravur", "KL-43": "Mattancherry",
  "KL-44": "Kothamangalam", "KL-45": "Irinjalakuda", "KL-46": "Guruvayur", "KL-47": "Kodungallur",
  "KL-48": "Wadakkanchery", "KL-49": "Alathur", "KL-50": "Mannarkkad", "KL-51": "Ottapalam",
  "KL-52": "Pattambi", "KL-53": "Perinthalmanna", "KL-54": "Ponnani", "KL-55": "Tirur",
  "KL-56": "Koyilandy", "KL-57": "Koduvalli", "KL-58": "Thalassery", "KL-59": "Thaliparamba",
  "KL-60": "Kanhangad", "KL-61": "Kunnathur", "KL-62": "Ranni", "KL-63": "Angamaly",
  "KL-64": "Chalakkudy", "KL-65": "Thirurangadi", "KL-66": "Kuttanad", "KL-67": "Ulloor",
  "KL-68": "Devikulam", "KL-69": "Udumbanchola", "KL-70": "Chittur", "KL-71": "Nilambur",
  "KL-72": "Mananthavady", "KL-73": "Sulthan Bathery", "KL-74": "Kattakkada", "KL-75": "Thrippunithura (sub)",
  "KL-76": "Nanminda", "KL-77": "Perambra", "KL-78": "Iritty", "KL-79": "Vellarikundu",
  "KL-80": "Pathanapuram", "KL-81": "Varkala", "KL-82": "Chadayamangalam", "KL-83": "Konni",
  "KL-84": "Kondotty", "KL-85": "Feroke", "KL-86": "Payyannur",
};
export function lookupRto(raw: string): { code: string; place: string } | null {
  const m = raw.trim().toUpperCase().replace(/\s/g, "").match(/^KL-?(\d{1,2})$/);
  if (!m) return null;
  const code = `KL-${m[1].padStart(2, "0")}`;
  const place = KL_RTO[code];
  return place ? { code, place } : null;
}

/* ---------- weather warning (Open-Meteo WMO codes) ---------- */
const SEVERE_CODES: Record<number, string> = {
  65: "കനത്ത മഴ", 67: "കനത്ത മഴ (ഐസ്)", 82: "അതിശക്തമായ മഴ",
  95: "ഇടിമിന്നലോടെ മഴ", 96: "ഇടിമിന്നലും ആലിപ്പഴവും", 99: "ശക്തമായ ഇടിമിന്നൽ",
};
export function weatherWarningMl(currentCode: number | null, dailyCodes: number[], rainChance: number | null): string | null {
  const codes = [currentCode, ...dailyCodes].filter((c): c is number => typeof c === "number");
  for (const c of codes) if (SEVERE_CODES[c]) return SEVERE_CODES[c];
  if (rainChance !== null && rainChance >= 90) return "മഴയ്ക്ക് വലിയ സാധ്യത";
  return null; // no warning = banner hides
}

/* ---------- PSC gazette parsing (keralapsc.gov.in/notifications) ---------- */
export interface PscGazette { title: string; date: string; url: string }
export function parsePscGazettes(html: string): PscGazette[] {
  const out: PscGazette[] = [];
  const re = /href="([^"]*gazette[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < 10) {
    const title = m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const dm = title.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (!dm || !/gazette/i.test(title)) continue;
    const url = m[1].startsWith("http") ? m[1] : `https://www.keralapsc.gov.in${m[1].startsWith("/") ? "" : "/"}${m[1]}`;
    out.push({ title, date: `${dm[3]}-${dm[2]}-${dm[1]}`, url });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
