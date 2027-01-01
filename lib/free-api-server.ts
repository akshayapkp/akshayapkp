import { createClient } from "@supabase/supabase-js";
import {
  DEFAULT_FREE_API_SETTINGS, EMPTY_ENTRIES, FRESHNESS, isFresh, parsePscGazettes,
  sanitizeEntries, sanitizeFreeApiSettings, upcomingDeadlines, weatherWarningMl,
  type FreeApiEntries, type FreeApiSettings, type PscGazette,
} from "./free-api-core";
import { POOKIPARAMB } from "./homepage-rates-core";
import { getFestivalSources } from "@/app/lib/festivalFeed";
import { holidaysFromFeedEvents, mergeHolidays } from "./malayalam-calendar";

/* Server fetch + cache for Free-API features. Storage: existing
 * akshaya_shared_records, storage_key "free-api" (settings + admin
 * entries) — no new SQL, homepage-rates pattern. Live sources are
 * free/key-less except mandi (data.gov.in key via env, card hidden
 * until a key is set). Every payload carries source + updatedAt;
 * stale data is dropped here so cards hide automatically. */

const STORAGE_KEY = "free-api";
const RECORD_ID = "settings";

function dbClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export interface FreeApiStored { settings: FreeApiSettings; entries: FreeApiEntries }

export async function readFreeApiStored(): Promise<FreeApiStored> {
  const fallback = { settings: DEFAULT_FREE_API_SETTINGS, entries: EMPTY_ENTRIES };
  const db = dbClient();
  if (!db) return fallback;
  try {
    const { data, error } = await db.from("akshaya_shared_records").select("payload")
      .eq("storage_key", STORAGE_KEY).eq("record_id", RECORD_ID).maybeSingle();
    if (error) throw error;
    const p = (data?.payload ?? {}) as Record<string, unknown>;
    return { settings: sanitizeFreeApiSettings(p.settings), entries: sanitizeEntries(p.entries) };
  } catch (e) {
    console.error("[free-api] read failed:", e);
    return fallback;
  }
}

export async function writeFreeApiStored(value: FreeApiStored): Promise<boolean> {
  const db = dbClient();
  if (!db) return false;
  const { error } = await db.from("akshaya_shared_records").upsert({
    storage_key: STORAGE_KEY, record_id: RECORD_ID,
    payload: { settings: sanitizeFreeApiSettings(value.settings), entries: sanitizeEntries(value.entries) },
    updated_at: new Date().toISOString(),
  }, { onConflict: "storage_key,record_id" });
  if (error) { console.error("[free-api] write failed:", error); return false; }
  return true;
}

/* ---------- cached fetch helpers (homepage-rates pattern) ---------- */
interface Slot<T> { value: T | null; at: number }
const slot = <T,>(): Slot<T> => ({ value: null, at: 0 });
async function cached<T>(s: Slot<T>, ttl: number, load: () => Promise<T | null>): Promise<T | null> {
  if (s.value && Date.now() - s.at < ttl) return s.value;
  try {
    const fresh = await load();
    if (fresh) { s.value = fresh; s.at = Date.now(); return fresh; }
  } catch { /* serve last good below; freshness gate decides display */ }
  return s.value;
}
async function fetchText(url: string, revalidateSec: number): Promise<string> {
  const res = await fetch(url, {
    headers: { Accept: "text/html,application/json", "User-Agent": "AkshayaPookiparamb-FreeApi/1.0 (+https://akshayapkp.vercel.app)" },
    signal: AbortSignal.timeout(8000),
    next: { revalidate: revalidateSec },
  });
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  return res.text();
}

/* ---------- live sources ---------- */
const pscSlot = slot<{ gazettes: PscGazette[]; updatedAt: string }>();
async function getPsc() {
  const data = await cached(pscSlot, 6 * 3600000, async () => {
    const gazettes = parsePscGazettes(await fetchText("https://www.keralapsc.gov.in/notifications", 21600));
    return gazettes.length ? { gazettes: gazettes.slice(0, 3), updatedAt: new Date().toISOString() } : null;
  });
  if (!data?.gazettes.length) return null;
  // Hide if even the latest gazette is old (site layout changed / no new gazette).
  if (!isFresh(`${data.gazettes[0].date}T00:00:00+05:30`, FRESHNESS.pscMs)) return null;
  return { ...data, source: "keralapsc.gov.in" };
}

const weatherSlot = slot<{ warning: string; updatedAt: string }>();
async function getWeatherWarning() {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${POOKIPARAMB.latitude}&longitude=${POOKIPARAMB.longitude}` +
    "&current=weather_code&daily=weather_code,precipitation_probability_max&timezone=Asia%2FKolkata&forecast_days=2";
  const data = await cached(weatherSlot, 30 * 60000, async () => {
    const j = JSON.parse(await fetchText(url, 1800)) as {
      current?: { weather_code?: number };
      daily?: { weather_code?: number[]; precipitation_probability_max?: (number | null)[] };
    };
    const rain = Math.max(...(j.daily?.precipitation_probability_max ?? []).map((v) => v ?? 0), 0);
    const warning = weatherWarningMl(j.current?.weather_code ?? null, j.daily?.weather_code ?? [], rain || null);
    return warning ? { warning, updatedAt: new Date().toISOString() } : null;
  });
  if (!data || !isFresh(data.updatedAt, FRESHNESS.weatherMs)) return null;
  return { ...data, source: "Open-Meteo (പൂക്കിപ്പറമ്പ്)" };
}

export interface MandiRow { commodity: string; market: string; modalPrice: number; date: string }
const mandiSlot = slot<{ rows: MandiRow[]; updatedAt: string }>();
async function getMandi() {
  const key = process.env.AGMARKNET_API_KEY || process.env.DATA_GOV_IN_API_KEY;
  if (!key) return null; // no key = card hidden, settings page explains
  const url = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070" +
    `?api-key=${encodeURIComponent(key)}&format=json&limit=50&filters[state]=Kerala&filters[district]=Malappuram`;
  const data = await cached(mandiSlot, 6 * 3600000, async () => {
    const j = JSON.parse(await fetchText(url, 21600)) as { records?: Record<string, string>[] };
    const rows = (j.records ?? []).map((r) => ({
      commodity: r.commodity ?? "", market: r.market ?? "",
      modalPrice: Number(r.modal_price), date: r.arrival_date ?? "",
    })).filter((r) => r.commodity && Number.isFinite(r.modalPrice) && r.modalPrice > 0).slice(0, 8);
    return rows.length ? { rows, updatedAt: new Date().toISOString() } : null;
  });
  if (!data || !isFresh(data.updatedAt, FRESHNESS.mandiMs)) return null;
  return { ...data, source: "data.gov.in Agmarknet — Malappuram" };
}

async function getBankHolidays() {
  try {
    const sources = await getFestivalSources();
    let holidays = holidaysFromFeedEvents([]);
    for (const s of sources) holidays = mergeHolidays(holidays, holidaysFromFeedEvents(s.events));
    const today = new Date().toISOString().slice(0, 10);
    const upcoming = holidays
      .filter((h) => h.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 5)
      .map((h) => ({ date: h.date, name: h.nameMl }));
    return upcoming.length
      ? { holidays: upcoming, source: "Kerala Gazette holiday feeds", updatedAt: new Date().toISOString() }
      : null;
  } catch { return null; }
}

/* ---------- public bundle ---------- */
export async function getFreeApiPublic() {
  const { settings, entries } = await readFreeApiStored();
  const now = new Date();
  const [psc, weatherWarning, mandi, bankHolidays] = await Promise.all([
    settings.psc ? getPsc().catch(() => null) : null,
    settings.weatherWarning ? getWeatherWarning().catch(() => null) : null,
    settings.mandi ? getMandi().catch(() => null) : null,
    settings.bankHolidays ? getBankHolidays().catch(() => null) : null,
  ]);
  const fuel = settings.fuel && entries.fuel &&
    isFresh(`${entries.fuel.date}T00:00:00+05:30`, FRESHNESS.fuelMs, now)
    ? { ...entries.fuel, source: "Centre admin entry (വില ബോർഡ്)" } : null;
  const lottery = settings.lottery && entries.lottery &&
    isFresh(`${entries.lottery.date}T15:00:00+05:30`, FRESHNESS.lotteryMs, now)
    ? { ...entries.lottery, source: "Kerala State Lotteries" } : null;
  const uidaiAlerts = settings.uidaiAlerts
    ? entries.uidaiAlerts.filter((a) => isFresh(`${a.date}T00:00:00+05:30`, FRESHNESS.uidaiMs, now))
        .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)
    : [];
  return {
    settings,
    psc, weatherWarning, mandi, bankHolidays, fuel, lottery, uidaiAlerts,
    deadlines: settings.deadlines ? upcomingDeadlines(entries.deadlines, now).slice(0, 12) : [],
    mandiKeyConfigured: Boolean(process.env.AGMARKNET_API_KEY || process.env.DATA_GOV_IN_API_KEY),
  };
}

/* ---------- portal health (staff) ---------- */
export const PORTALS = [
  { name: "UIDAI / Aadhaar", url: "https://uidai.gov.in" },
  { name: "Kerala PSC", url: "https://www.keralapsc.gov.in" },
  { name: "Parivahan", url: "https://parivahan.gov.in" },
  { name: "e-District Kerala", url: "https://edistrict.kerala.gov.in" },
  { name: "HSCAP", url: "https://www.hscap.kerala.gov.in" },
  { name: "Income Tax", url: "https://www.incometax.gov.in" },
  { name: "GST", url: "https://www.gst.gov.in" },
  { name: "IRCTC", url: "https://www.irctc.co.in" },
  { name: "KSRTC Swift", url: "https://onlineksrtcswift.com" },
  { name: "K-SMART", url: "https://ksmart.lsgkerala.gov.in" },
] as const;

const healthSlot = slot<{ portals: { name: string; url: string; ok: boolean; ms: number | null; status: number | null }[]; updatedAt: string }>();
export async function getPortalHealth() {
  return cached(healthSlot, 5 * 60000, async () => {
    const portals = await Promise.all(PORTALS.map(async (p) => {
      const started = Date.now();
      try {
        const res = await fetch(p.url, {
          method: "GET", redirect: "follow",
          headers: { "User-Agent": "AkshayaPookiparamb-PortalHealth/1.0" },
          signal: AbortSignal.timeout(7000), cache: "no-store",
        });
        return { name: p.name, url: p.url, ok: res.status < 500, ms: Date.now() - started, status: res.status };
      } catch {
        return { name: p.name, url: p.url, ok: false, ms: null, status: null };
      }
    }));
    return { portals, updatedAt: new Date().toISOString() };
  });
}
