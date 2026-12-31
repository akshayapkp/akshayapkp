/* Homepage rates (Gold / Currency / Weather) — pure core logic.
 * Irfan directed 2026-12-31: current rates on the customer homepage
 * only, no converters, no dashboard. Sources are free, key-less:
 *  - Currency: Frankfurter (central-bank daily reference rates)
 *  - Gold estimate: XAUS spot XAU/USD + Frankfurter USD/INR.
 *    There is NO free official Kerala board-rate API, so the derived
 *    figure is labelled "ഏകദേശ നിരക്ക്" (approximate) and admin can
 *    type today's Kerala board rate in Settings, which overrides it.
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
  kind: "board" | "estimate";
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
  /** Admin-typed Kerala board rate, ₹ per gram of 22K. 0 = not set. */
  manualGoldPerGram: number;
  /** Admin-typed Kerala board rate, ₹ per pavan (8g) of 22K. 0 = not set. */
  manualGoldPerPavan: number;
  manualGoldDate: string;
}
export const DEFAULT_RATES_SETTINGS: HomepageRatesSettings = {
  enabled: true,
  manualGoldPerGram: 0,
  manualGoldPerPavan: 0,
  manualGoldDate: "",
};

const num = (v: unknown, max = 10_000_000): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= max ? n : 0;
};

export function sanitizeRatesSettings(raw: unknown): HomepageRatesSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    enabled: r.enabled !== false,
    manualGoldPerGram: num(r.manualGoldPerGram, 100_000),
    manualGoldPerPavan: num(r.manualGoldPerPavan, 1_000_000),
    manualGoldDate: /^\d{4}-\d{2}-\d{2}$/.test(String(r.manualGoldDate || ""))
      ? String(r.manualGoldDate)
      : "",
  };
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

/** USD→INR from the same Frankfurter payload (for the gold estimate). */
export function usdInrFromFrankfurter(payload: unknown): number {
  const parsed = parseFrankfurter(payload);
  return parsed?.rates.find((r) => r.code === "USD")?.inr || 0;
}

/** XAUS spot payload: { spot_usd_oz: 3569.37, ... } (24K, USD/troy oz). */
export function parseGoldSpotUsdOz(payload: unknown): number {
  const p = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const direct = Number(p.spot_usd_oz);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const xau = (p.xau || {}) as Record<string, unknown>;
  const price = Number(xau.price);
  return Number.isFinite(price) && price > 0 && String(xau.currency || "USD") === "USD" && String(xau.unit || "oz") === "oz"
    ? price
    : 0;
}

export const GRAMS_PER_TROY_OZ = 31.1034768;
export const KARAT_22 = 22 / 24;

/** 22K ₹/gram + ₹/pavan (8g) estimate from spot + USD/INR.
 *  Note: Kerala board rate also carries import duty/GST/local premium,
 *  so this estimate runs below the board rate — hence the label and
 *  the admin override. */
export function goldEstimate(spotUsdOz: number, usdInr: number, date: string): GoldData | null {
  if (!(spotUsdOz > 0) || !(usdInr > 0)) return null;
  const perGram24k = (spotUsdOz / GRAMS_PER_TROY_OZ) * usdInr;
  const perGram22k = Math.round(perGram24k * KARAT_22);
  return {
    perGram22k,
    perPavan22k: perGram22k * 8,
    kind: "estimate",
    date,
    source: "XAUS spot + USD/INR",
  };
}

/** Admin board rate wins over the estimate — but ONLY on its date
 *  (today, Asia/Kolkata). Kerala board rate changes daily, so a typed
 *  rate must never sit stale on the homepage: from the next day the
 *  automatic estimate takes over again, no manual clearing needed. */
export function resolveGold(
  settings: HomepageRatesSettings,
  estimate: GoldData | null,
  today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
): GoldData | null {
  const perGram = settings.manualGoldPerGram;
  const perPavan = settings.manualGoldPerPavan;
  if ((perGram > 0 || perPavan > 0) && settings.manualGoldDate === today) {
    return {
      perGram22k: perGram > 0 ? Math.round(perGram) : Math.round(perPavan / 8),
      perPavan22k: perPavan > 0 ? Math.round(perPavan) : Math.round(perGram * 8),
      kind: "board",
      date: settings.manualGoldDate,
      source: "Kerala board rate (admin)",
    };
  }
  return estimate;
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
