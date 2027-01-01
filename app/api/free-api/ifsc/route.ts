import { NextResponse } from "next/server";
import { isValidIfsc } from "@/lib/free-api-core";

/* IFSC lookup via Razorpay's free public IFSC API (no key).
 * Server-side proxy + cache; only the IFSC code leaves the site. */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const cache = new Map<string, { at: number; body: unknown }>();

export async function GET(request: Request) {
  const code = (new URL(request.url).searchParams.get("code") ?? "").trim().toUpperCase();
  if (!isValidIfsc(code)) {
    return NextResponse.json({ error: "ശരിയായ IFSC code അടിക്കൂ (ഉദാ: SBIN0001234)." }, { status: 400 });
  }
  const hit = cache.get(code);
  if (hit && Date.now() - hit.at < 86400000) return NextResponse.json(hit.body);
  try {
    const res = await fetch(`https://ifsc.razorpay.com/${code}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
      next: { revalidate: 86400 },
    });
    if (res.status === 404) {
      return NextResponse.json({ error: "ഈ IFSC code കണ്ടില്ല. Code ഒന്നുകൂടി നോക്കൂ." }, { status: 404 });
    }
    if (!res.ok) throw new Error(`upstream ${res.status}`);
    const j = (await res.json()) as Record<string, unknown>;
    const body = {
      ifsc: code, bank: j.BANK ?? "", branch: j.BRANCH ?? "", city: j.CITY ?? "",
      district: j.DISTRICT ?? "", state: j.STATE ?? "", address: j.ADDRESS ?? "",
      source: "Razorpay IFSC API",
    };
    cache.set(code, { at: Date.now(), body });
    return NextResponse.json(body);
  } catch {
    return NextResponse.json({ error: "IFSC വിവരം ഇപ്പോൾ കിട്ടുന്നില്ല. കുറച്ച് കഴിഞ്ഞ് ശ്രമിക്കൂ." }, { status: 502 });
  }
}
