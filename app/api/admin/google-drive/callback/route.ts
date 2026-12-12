import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import { encryptGoogleToken, googleOAuthConfig } from "@/lib/google-drive";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin") return NextResponse.redirect(new URL("/dashboard/data-backup?drive=admin-required", request.url));
  const params = request.nextUrl.searchParams;
  const code = params.get("code"); const state = params.get("state");
  if (!code || !state || state !== request.cookies.get("akp_google_oauth_state")?.value) return NextResponse.redirect(new URL("/dashboard/data-backup?drive=oauth-failed", request.url));
  try {
    const config = googleOAuthConfig(request.nextUrl.origin);
    const verifier = request.cookies.get("akp_google_oauth_verifier")?.value;
    if (!verifier) throw new Error("OAuth verifier missing.");
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri, grant_type: "authorization_code", code_verifier: verifier }) });
    const tokens = await tokenResponse.json();
    if (!tokenResponse.ok || !tokens.refresh_token) throw new Error(tokens.error_description || "Google did not return a refresh token. Reconnect and grant access.");
    const userResponse = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${tokens.access_token}` } });
    const user = await userResponse.json();
    if (!userResponse.ok || !user.email) throw new Error("Could not verify Google account email.");
    const allowedEmail = process.env.GOOGLE_DRIVE_ALLOWED_EMAIL?.trim().toLowerCase();
    if (allowedEmail && user.email.toLowerCase() !== allowedEmail) throw new Error("ഈ Google അക്കൗണ്ടിന് Backup access അനുവദിച്ചിട്ടില്ല.");
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    const { error } = await db.from("google_drive_backup_connection").upsert({ id: true, google_email: user.email, refresh_token_encrypted: encryptGoogleToken(tokens.refresh_token), updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) throw error;
    const response = NextResponse.redirect(new URL("/dashboard/data-backup?drive=connected", request.url));
    response.cookies.delete("akp_google_oauth_state"); response.cookies.delete("akp_google_oauth_verifier");
    return response;
  } catch (error) {
    console.error("Google Drive OAuth callback failed", error);
    return NextResponse.redirect(new URL("/dashboard/data-backup?drive=oauth-failed", request.url));
  }
}
