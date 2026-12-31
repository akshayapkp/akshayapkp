import {
  POOKIPARAMB,
  goldEstimate,
  parseFrankfurter,
  parseGoldSpotUsdOz,
  parseOpenMeteo,
  resolveGold,
  usdInrFromFrankfurter,
  type CurrencyData,
  type GoldData,
  type HomepageRates,
  type HomepageRatesSettings,
  type WeatherData,
} from "./homepage-rates-core";

/* Server-side fetch + in-memory cache for homepage rates.
 * Weather ~30 min, currency/gold ~3 h. On upstream failure the last
 * good value is served stale (with its date); if there is none, that
 * card is simply omitted — the homepage never breaks or waits long. */

const WEATHER_TTL = 30 * 60 * 1000;
const RATES_TTL = 3 * 60 * 60 * 1000;

interface Slot<T> { value: T | null; at: number }
const cache: { weather: Slot<WeatherData>; currency: Slot<CurrencyData>; goldEstimate: Slot<GoldData> } = {
  weather: { value: null, at: 0 },
  currency: { value: null, at: 0 },
  goldEstimate: { value: null, at: 0 },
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
const goldUrl = "https://xaus.com/api/v1/spot";

export async function getHomepageRates(settings: HomepageRatesSettings): Promise<HomepageRates> {
  const [currency, weather, estimate] = await Promise.all([
    cached(cache.currency, RATES_TTL, async () =>
      parseFrankfurter(await fetchJson(frankfurterUrl, RATES_TTL / 1000))),
    cached(cache.weather, WEATHER_TTL, async () =>
      parseOpenMeteo(await fetchJson(weatherUrl, WEATHER_TTL / 1000))),
    cached(cache.goldEstimate, RATES_TTL, async () => {
      const [spotPayload, fxPayload] = await Promise.all([
        fetchJson(goldUrl, RATES_TTL / 1000),
        fetchJson(frankfurterUrl, RATES_TTL / 1000),
      ]);
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      return goldEstimate(parseGoldSpotUsdOz(spotPayload), usdInrFromFrankfurter(fxPayload), today);
    }),
  ]);
  return { gold: resolveGold(settings, estimate), currency, weather };
}
