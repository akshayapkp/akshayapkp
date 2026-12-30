import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requirePrintStationAdmin, saveDriveConnection } from "@/lib/print-station-drive";
export const runtime = "nodejs";
export async function GET(request: Request) {
  const url = new URL(request.url);
  const jar = await cookies();
  const expected = jar.get("print_station_drive_state")?.value;
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const returnTo = jar.get("print_station_drive_return")?.value === "/dashboard/settings/connections" ? "/dashboard/settings/connections" : "/print-station-admin";
  const fail = (reason: string) => {
    const response = NextResponse.redirect(new URL(returnTo + "?drive=error", url.origin));
    response.cookies.delete("print_station_drive_state");
    response.cookies.set("print_station_drive_error", reason, { httpOnly: false, secure: url.protocol === "https:", sameSite: "lax", path: "/", maxAge: 120 });
    return response;
  };
  if (!await requirePrintStationAdmin()) return NextResponse.redirect(new URL("/login", url.origin));
  if (url.searchParams.get("error")) return fail("Google authorization was cancelled.");
  if (!code || !state || !expected || state !== expected) return fail("Google authorization state validation failed. Please try again.");
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return fail("Google OAuth client ID or secret is missing.");
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: url.origin + "/api/print-station/drive/callback", grant_type: "authorization_code" }),
      cache: "no-store",
    });
    const tokens = await tokenResponse.json();
    if (!tokenResponse.ok || !tokens.access_token) return fail("Google token exchange failed. Check the OAuth redirect URI.");
    const userResponse = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${tokens.access_token}` }, cache: "no-store" });
    const user = await userResponse.json();
    if (!userResponse.ok || !user.email || user.verified_email !== true) return fail("Google did not return a verified account email.");
    if (!tokens.refresh_token) return fail("Google did not return a refresh token. Revoke this app's access and reconnect with consent.");
    const folderResponse = await fetch("https://www.googleapis.com/drive/v3/files?fields=files(id,name,mimeType)&pageSize=100&q=" + encodeURIComponent("name='Akshaya PKP Print Station' and mimeType='application/vnd.google-apps.folder' and trashed=false"), { headers: { Authorization: `Bearer ${tokens.access_token}` }, cache: "no-store" });
    const folderPayload = await folderResponse.json();
    if (!folderResponse.ok) return fail("Could not check the Print Station folder in Google Drive.");
    let folder = folderPayload.files?.[0];
    if (!folder) {
      const createResponse = await fetch("https://www.googleapis.com/drive/v3/files?fields=id,name", {
        method: "POST", headers: { Authorization: `Bearer ${tokens.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Akshaya PKP Print Station", mimeType: "application/vnd.google-apps.folder" }), cache: "no-store",
      });
      folder = await createResponse.json();
      if (!createResponse.ok || !folder.id) return fail("Could not create the Akshaya PKP Print Station folder.");
    }
    await saveDriveConnection({ email: user.email, accountId: user.id, refreshToken: tokens.refresh_token, folderId: folder.id, folderName: folder.name || "Akshaya PKP Print Station",
      mode: jar.get("print_station_drive_mode")?.value === "add" ? "add" : "replace",
      name: jar.get("print_station_drive_name")?.value || undefined });
    const response = NextResponse.redirect(new URL(returnTo + "?drive=connected", url.origin));
    response.cookies.delete("print_station_drive_state");
    return response;
  } catch (error) {
    console.error("Print Station Drive OAuth error:", error);
    return fail(error instanceof Error ? error.message : "Google Drive connection failed.");
  }
}
