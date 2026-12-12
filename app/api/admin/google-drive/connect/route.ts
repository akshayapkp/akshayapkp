import { NextRequest, NextResponse } from "next/server";
import { randomBytes, createHash } from "node:crypto";
import { getResumeSession } from "@/lib/resume-auth";
import { googleOAuthConfig } from "@/lib/google-drive";
export const runtime = "nodejs";
export async function GET(request: NextRequest) {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin") return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  try {
    const config = googleOAuthConfig(request.nextUrl.origin);
    const state = randomBytes(32).toString("base64url");
    const verifier = randomBytes(48).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: config.clientId, redirect_uri: config.redirectUri, response_type: "code",
      scope: "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email",
      access_type: "offline", prompt: "consent select_account", include_granted_scopes: "true",
      state, code_challenge: challenge, code_challenge_method: "S256"
    }).toString();
    const response = NextResponse.redirect(url);
    const cookie = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 600 };
    response.cookies.set("akp_google_oauth_state", state, cookie);
    response.cookies.set("akp_google_oauth_verifier", verifier, cookie);
    return response;
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Google OAuth configuration error." }, { status: 503 });
  }
}
