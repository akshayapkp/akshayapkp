import {
  POOKIPARAMB,
  freshGold,
  parseAkgsmaRate,
  parseFrankfurter,
  parseOpenMeteo,
  type CurrencyData,
  type GoldData,
  type HomepageRates,
  type HomepageRatesSettings,
  type WeatherData,
} from "./homepage-rates-core";

/* Server-side fetch + in-memory cache for homepage rates.
 * Weather ~30 min, currency ~3 h, AKGSMA gold board rate ~1 h
 * (morning rate + possible afternoon revision). Gold is shown only
 * while its board date is today/yesterday IST; stale or unavailable
 * hides the gold chip — never an estimate, never manual entry. */

const WEATHER_TTL = 30 * 60 * 1000;
const RATES_TTL = 3 * 60 * 60 * 1000;
const GOLD_TTL = 60 * 60 * 1000;

interface Slot<T> { value: T | null; at: number }
const cache: { weather: Slot<WeatherData>; currency: Slot<CurrencyData>; gold: Slot<GoldData> } = {
  weather: { value: null, at: 0 },
  currency: { value: null, at: 0 },
  gold: { value: null, at: 0 },
};

async function fetchJson(url: string, revalidateSec: number): Promise<unknown> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(6000),
    next: { revalidate: revalidateSec },
  });
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  return res.json();
}

async function cached<T>(slot: Slot<T>, ttl: number, load: () => Promise<T | null>): Promise<T | null> {
  if (slot.value && Date.now() - slot.at < ttl) return slot.value;
  try {
    const fresh = await load();
    if (fresh) {
      slot.value = fresh;
      slot.at = Date.now();
      return fresh;
    }
  } catch {
    /* serve stale below */
  }
  return slot.value;
}

const frankfurterUrl =
  "https://api.frankfurter.dev/v2/rates?base=INR&quotes=SAR,AED,KWD,QAR,OMR,USD";
const weatherUrl =
  `https://api.open-meteo.com/v1/forecast?latitude=${POOKIPARAMB.latitude}&longitude=${POOKIPARAMB.longitude}` +
  "&current=temperature_2m,weather_code&daily=precipitation_probability_max&timezone=Asia%2FKolkata&forecast_days=1";
const goldUrl = "https://akgsma.com/index.php";

async function fetchAkgsma(): Promise<GoldData | null> {
  const res = await fetch(goldUrl, {
    headers: {
      Accept: "text/html",
      "User-Agent": "AkshayaPookiparamb-HomepageRates/1.0 (+https://akshayapkp.vercel.app)",
    },
    signal: AbortSignal.timeout(6000),
    next: { revalidate: GOLD_TTL / 1000 },
  });
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  return parseAkgsmaRate(await res.text());
}

export async function getHomepageRates(_settings: HomepageRatesSettings): Promise<HomepageRates> {
  const [currency, weather, gold] = await Promise.all([
    cached(cache.currency, RATES_TTL, async () =>
      parseFrankfurter(await fetchJson(frankfurterUrl, RATES_TTL / 1000))),
    cached(cache.weather, WEATHER_TTL, async () =>
      parseOpenMeteo(await fetchJson(weatherUrl, WEATHER_TTL / 1000))),
    cached(cache.gold, GOLD_TTL, fetchAkgsma),
  ]);
  return { gold: freshGold(gold), currency, weather };
}
