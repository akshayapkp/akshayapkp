/* Homepage rates (Gold / Currency / Weather) — pure core logic.
 * Irfan directed 2026-12-31: current rates on the customer homepage
 * only, no converters, no dashboard. Sources are free, key-less:
 *  - Currency: Frankfurter (central-bank daily reference rates)
 *  - Gold: AKGSMA (All Kerala Gold & Silver Merchants Association)
 *    official daily Kerala board rate, akgsma.com — 22K ₹/gram.
 *    Irfan 2026-12-31: Kerala current rate automatic daily, nobody
 *    updates manually, no estimate; stale/unavailable = chip hidden.
 *  - Weather: Open-Meteo for Pookiparamb (11.0077, 75.9563 —
 *    Open-Meteo geocoding has no Pookiparamb entry; coords are the
 *    town location, Tirurangadi taluk, Malappuram). */

export const POOKIPARAMB = { name: "പൂക്കിപ്പറമ്പ്", latitude: 11.0077, longitude: 75.9563 };

export const CURRENCY_CODES = ["SAR", "AED", "KWD", "QAR", "OMR", "USD"] as const;
export const CURRENCY_LABELS_ML: Record<string, string> = {
  SAR: "സൗദി റിയാൽ",
  AED: "UAE ദിർഹം",
  KWD: "കുവൈത്ത് ദിനാർ",
  QAR: "ഖത്തർ റിയാൽ",
  OMR: "ഒമാൻ റിയാൽ",
  USD: "ഡോളർ",
};

export interface CurrencyRate { code: string; labelMl: string; inr: number }
export interface CurrencyData { rates: CurrencyRate[]; date: string; source: string }
export interface GoldData {
  perGram22k: number;
  perPavan22k: number;
  kind: "board";
  date: string;
  source: string;
}
export interface WeatherData {
  tempC: number;
  conditionMl: string;
  rainChance: number | null;
  updatedAt: string;
  source: string;
}
export interface HomepageRates {
  gold: GoldData | null;
  currency: CurrencyData | null;
  weather: WeatherData | null;
}

export interface HomepageRatesSettings {
  enabled: boolean;
}
export const DEFAULT_RATES_SETTINGS: HomepageRatesSettings = {
  enabled: true,
};

export function sanitizeRatesSettings(raw: unknown): HomepageRatesSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { enabled: r.enabled !== false };
}

/** Frankfurter v2: [{date, base:"INR", quote:"SAR", rate:0.040097}]
 *  rate = foreign units per ₹1, so ₹ per unit = 1/rate. Also accepts
 *  the v1 shape {date, rates:{SAR:..}} with base INR. */
export function parseFrankfurter(payload: unknown): CurrencyData | null {
  const byCode = new Map<string, number>();
  let date = "";
  if (Array.isArray(payload)) {
    for (const row of payload as Record<string, unknown>[]) {
      const code = String(row?.quote || "").toUpperCase();
      const rate = Number(row?.rate);
      if (code && Number.isFinite(rate) && rate > 0) byCode.set(code, 1 / rate);
      if (!date && typeof row?.date === "string") date = row.date;
    }
  } else if (payload && typeof payload === "object") {
    const p = payload as Record<string, unknown>;
    const rates = (p.rates || {}) as Record<string, unknown>;
    for (const [code, rate] of Object.entries(rates)) {
      const r = Number(rate);
      if (Number.isFinite(r) && r > 0) byCode.set(code.toUpperCase(), 1 / r);
    }
    if (typeof p.date === "string") date = p.date;
  }
  const rates = CURRENCY_CODES.filter((c) => byCode.has(c)).map((code) => ({
    code,
    labelMl: CURRENCY_LABELS_ML[code],
    inr: Math.round(byCode.get(code)! * 100) / 100,
  }));
  if (rates.length === 0) return null;
  return { rates, date, source: "Frankfurter (central bank reference)" };
}

/** AKGSMA official Kerala board rate page (akgsma.com/index.php):
 *  "Today's Rate (31/12/2026) 22K916 (1gm) - ₹ 11550 ...".
 *  Returns null on any parse/sanity failure — homepage then hides
 *  the gold chip instead of showing a wrong or estimated rate. */
export function parseAkgsmaRate(html: unknown): GoldData | null {
  if (typeof html !== "string" || !html) return null;
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ");
  const dateMatch = text.match(/Today'?s Rate\s*\((\d{2})\/(\d{2})\/(\d{4})\)/i);
  const rateMatch = text.match(/22K\s*916\s*\(1\s*gm\)\s*-?\s*(?:₹|Rs\.?)?\s*([\d,]+)/i);
  if (!dateMatch || !rateMatch) return null;
  const [, dd, mm, yyyy] = dateMatch;
  const date = `${yyyy}-${mm}-${dd}`;
  const parsed = new Date(`${date}T00:00:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return null;
  const perGram22k = Number(rateMatch[1].replace(/,/g, ""));
  if (!Number.isFinite(perGram22k) || perGram22k < 3000 || perGram22k > 30000) return null;
  return {
    perGram22k: Math.round(perGram22k),
    perPavan22k: Math.round(perGram22k) * 8,
    kind: "board",
    date,
    source: "AKGSMA Kerala board rate",
  };
}

/** Show gold only while the board date is today or yesterday (IST):
 *  before AKGSMA posts the morning rate, yesterday's is still the
 *  latest board rate and is date-labelled in the tooltip. Older
 *  than that (fetch failing / source stale) hides the chip. */
export function freshGold(
  gold: GoldData | null,
  today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
): GoldData | null {
  if (!gold) return null;
  const ageDays = Math.round(
    (Date.parse(`${today}T00:00:00+05:30`) - Date.parse(`${gold.date}T00:00:00+05:30`)) / 86400000
  );
  return ageDays >= 0 && ageDays <= 1 ? gold : null;
}

const WEATHER_ML: [number[], string][] = [
  [[0], "തെളിഞ്ഞ ആകാശം"],
  [[1, 2], "ഭാഗികമായി മേഘാവൃതം"],
  [[3], "മേഘാവൃതം"],
  [[45, 48], "മൂടൽമഞ്ഞ്"],
  [[51, 53, 55, 56, 57], "ചാറ്റൽമഴ"],
  [[61, 63, 80, 81], "മഴ"],
  [[65, 66, 67, 82], "കനത്ത മഴ"],
  [[71, 73, 75, 77, 85, 86], "മഞ്ഞ്"],
  [[95, 96, 99], "ഇടിമിന്നലോടെ മഴ"],
];
export function weatherConditionMl(code: unknown): string {
  const c = Number(code);
  for (const [codes, label] of WEATHER_ML) if (codes.includes(c)) return label;
  return "കാലാവസ്ഥ";
}

/** Open-Meteo forecast payload (current + daily rain chance). */
export function parseOpenMeteo(payload: unknown): WeatherData | null {
  const p = (payload && typeof payload === "object" ? payload : {}) as Record<string, any>;
  const temp = Number(p.current?.temperature_2m);
  if (!Number.isFinite(temp)) return null;
  const rainRaw = Array.isArray(p.daily?.precipitation_probability_max)
    ? Number(p.daily.precipitation_probability_max[0])
    : NaN;
  return {
    tempC: Math.round(temp * 10) / 10,
    conditionMl: weatherConditionMl(p.current?.weather_code),
    rainChance: Number.isFinite(rainRaw) ? Math.min(100, Math.max(0, Math.round(rainRaw))) : null,
    updatedAt: String(p.current?.time || ""),
    source: "Open-Meteo",
  };
}

export const formatInr = (n: number, digits = 0): string =>
  "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });

export const formatRateDate = (iso: string): string => {
  if (!iso) return "";
  const d = new Date(iso.length <= 10 ? iso + "T00:00:00+05:30" : iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
};
