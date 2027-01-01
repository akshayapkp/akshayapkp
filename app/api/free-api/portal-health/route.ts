import { NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";
import { getPortalHealth, readFreeApiStored } from "@/lib/free-api-server";

/* Portal Health Monitor — staff only. Server pings govt portals
 * (cached 5 min) so staff can warn customers when a site is down. */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getResumeSession().catch(() => null);
  if (!session) return NextResponse.json({ error: "വീണ്ടും login ചെയ്യൂ." }, { status: 401 });
  const { settings } = await readFreeApiStored();
  if (!settings.portalHealth) {
    return NextResponse.json({ enabled: false, portals: [] }, { headers: { "Cache-Control": "no-store" } });
  }
  const health = await getPortalHealth();
  return NextResponse.json({ enabled: true, ...health }, { headers: { "Cache-Control": "no-store" } });
}
