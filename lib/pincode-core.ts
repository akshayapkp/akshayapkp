/* Shared PIN-code autofill logic (2026-12-31).
 * Source: api.postalpincode.in via our /api/pincode proxy (zippopotam
 * fallback server-side). Only the 6 PIN digits ever leave the site.
 * Rule everywhere: auto-fill only empty or previously auto-filled
 * fields — never overwrite what staff/customer typed themselves. */

export interface PinOffice { name: string; district: string; state: string }
export interface PinResult {
  postOffices: PinOffice[];
  district: string;
  state: string;
  source: string;
}

export const isValidPin = (pin: string): boolean => /^[1-9]\d{5}$/.test(pin.trim());

/** Parse our /api/pincode response (also tolerates raw postalpincode). */
export function parsePinResult(data: unknown): PinResult | null {
  const d = data as any;
  if (Array.isArray(d?.postOffices) && d.postOffices.length > 0) {
    const postOffices = d.postOffices
      .map((o: any) => ({
        name: String(o?.name || "").trim(),
        district: String(o?.district || d.district || "").trim(),
        state: String(o?.state || d.state || "").trim(),
      }))
      .filter((o: PinOffice) => o.name);
    if (!postOffices.length) return null;
    return {
      postOffices,
      district: String(d.district || postOffices[0].district || ""),
      state: String(d.state || postOffices[0].state || ""),
      source: String(d.source || "PIN directory"),
    };
  }
  const offices = Array.isArray(d) ? d[0]?.PostOffice : null;
  if (Array.isArray(offices) && offices.length > 0) {
    const postOffices = offices
      .map((o: any) => ({
        name: String(o?.Name || "").trim(),
        district: String(o?.District || "").trim(),
        state: String(o?.State || "").trim(),
      }))
      .filter((o: PinOffice) => o.name);
    if (!postOffices.length) return null;
    return { postOffices, district: postOffices[0].district, state: postOffices[0].state, source: "India Post" };
  }
  return null;
}

/** Decide the next value for a field being auto-filled.
 *  Fill when empty or still holding our earlier auto value. */
export function autoFillValue(current: string, lastAuto: string, incoming: string): string {
  if (!incoming) return current;
  if (!current.trim() || current === lastAuto) return incoming;
  return current;
}

/** Address-line suggestion from a PIN result, e.g.
 *  "Valakkulam, Malappuram, Kerala – 676508". */
export function pinAddressLine(pin: string, result: PinResult): string {
  const office = result.postOffices[0];
  const parts = [office?.name, result.district, result.state].filter(Boolean);
  return parts.length ? `${parts.join(", ")} – ${pin}` : pin;
}

const clientCache = new Map<string, PinResult | null>();

/** Browser lookup through our own proxy, cached per PIN. */
export async function lookupPincode(pin: string): Promise<PinResult | null> {
  if (!isValidPin(pin)) return null;
  if (clientCache.has(pin)) return clientCache.get(pin) ?? null;
  let result: PinResult | null = null;
  try {
    const res = await fetch(`/api/pincode?pin=${pin}`, { signal: AbortSignal.timeout(12000) });
    if (res.ok) result = parsePinResult(await res.json().catch(() => null));
  } catch {
    result = null;
  }
  clientCache.set(pin, result);
  return result;
}
