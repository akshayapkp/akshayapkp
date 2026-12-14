import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { requirePrintStationAdmin } from "@/lib/print-station-drive";
export const runtime = "nodejs";
export async function GET(request: Request) {
  if (!await requirePrintStationAdmin()) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID;
  if (!clientId) return NextResponse.json({ error: "GOOGLE_DRIVE_CLIENT_ID is not configured." }, { status: 500 });
  const origin = new URL(request.url).origin;
  const state = randomBytes(32).toString("hex");
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", origin + "/api/print-station/drive/callback");
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email https://www.googleapis.com/auth/drive");
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent select_account");
  authUrl.searchParams.set("state", state);
  const response = NextResponse.redirect(authUrl);
  response.cookies.set("print_station_drive_state", state, { httpOnly: true, secure: new URL(request.url).protocol === "https:", sameSite: "lax", path: "/api/print-station/drive/callback", maxAge: 600 });
  return response;
}
