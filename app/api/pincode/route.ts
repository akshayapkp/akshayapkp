import { NextResponse } from "next/server";

/**
 * PIN code -> post offices lookup for the Aadhaar Enrollment tool.
 * Server-side proxy so the staff browser only talks to our own site.
 * Primary source: India Post pincode API (api.postalpincode.in);
 * fallback: zippopotam.us. Only the PIN code is sent upstream —
 * no customer details. Returns 404 when neither source knows the PIN,
 * and the UI then falls back to manual Post Office typing.
 */
export async function GET(request: Request) {
  const pin = new URL(request.url).searchParams.get("pin") || "";
  if (!/^\d{6}$/.test(pin)) {
    return NextResponse.json({ error: "Invalid PIN code" }, { status: 400 });
  }

  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 86400 },
    });
    if (res.ok) {
      const data = await res.json().catch(() => null);
      const offices = data?.[0]?.PostOffice;
      if (Array.isArray(offices) && offices.length > 0) {
        const seen = new Set<string>();
        const postOffices = offices
          .map((o: any) => ({
            name: String(o.Name || "").trim(),
            district: String(o.District || ""),
            state: String(o.State || ""),
          }))
          .filter((o: any) => o.name && !seen.has(o.name) && seen.add(o.name));
        return NextResponse.json({
          postOffices,
          district: String(offices[0].District || ""),
          state: String(offices[0].State || ""),
          source: "India Post",
        });
      }
    }
  } catch {
    /* fall through to fallback source */
  }

  try {
    const res = await fetch(`https://api.zippopotam.us/in/${pin}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 86400 },
    });
    if (res.ok) {
      const data = await res.json().catch(() => null);
      const places = Array.isArray(data?.places) ? data.places : [];
      if (places.length > 0) {
        const seen = new Set<string>();
        const postOffices = places
          .map((p: any) => ({
            name: String(p["place name"] || "").replace(/\s+(B\.O|S\.O|H\.O)$/i, "").trim(),
            district: "",
            state: String(p.state || ""),
          }))
          .filter((o: any) => o.name && !seen.has(o.name) && seen.add(o.name));
        return NextResponse.json({
          postOffices,
          district: "",
          state: String(places[0].state || ""),
          source: "PIN directory",
        });
      }
    }
  } catch {
    /* both sources unavailable */
  }

  return NextResponse.json({ error: "PIN not found" }, { status: 404 });
}
