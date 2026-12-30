import { NextResponse } from "next/server";
import {
  requireStaff,
  govFetch,
  isTimeoutError,
  slowMessage,
  failMessage,
  mergeCookies,
} from "@/app/lib/status-center-server";
import { createEnteBhoomiSession } from "@/app/lib/entebhoomi-ltin-session";
import {
  ENTEBHOOMI_ORIGIN,
  ENTEBHOOMI_STATUS_PAGE,
  extractCsrf,
} from "@/lib/entebhoomi-ltin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* Ente Bhoomi LTIN status — captcha relay, step 1.
   Official flow (verified 2026-12-30, dummy only): status page sets a
   session cookie + CSRF token; captcha is a plain session-bound image
   at /captcha. No login/OTP for LTIN search. The site is slow/flaky
   (empty replies seen), so the page fetch retries once. Staff reads
   and types the captcha — no solving. */

const SITE = "Ente Bhoomi";

async function openSession(): Promise<{ cookies: string; csrf: string }> {
  const page = await govFetch(ENTEBHOOMI_STATUS_PAGE, { timeoutMs: 15_000 });
  if (!page.ok) throw new Error(`upstream ${page.status}`);
  const cookies = mergeCookies("", page);
  const html = await page.text();
  const csrf = extractCsrf(html);
  if (!csrf || !/name="ltin"/.test(html)) {
    throw new Error("status form not found");
  }
  return { cookies, csrf };
}

export async function GET() {
  const denied = await requireStaff();
  if (denied) return denied;

  try {
    let session: { cookies: string; csrf: string };
    try {
      session = await openSession();
    } catch {
      // Flaky upstream: one retry with a fresh session.
      session = await openSession();
    }

    const captcha = await govFetch(
      `${ENTEBHOOMI_ORIGIN}/captcha?p=${Date.now()}`,
      {
        headers: { Cookie: session.cookies, Referer: ENTEBHOOMI_STATUS_PAGE },
        timeoutMs: 15_000,
      }
    );
    if (!captcha.ok) throw new Error(`upstream ${captcha.status}`);
    const cookies = mergeCookies(session.cookies, captcha);
    const image = Buffer.from(await captcha.arrayBuffer());
    const contentType = captcha.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/") || image.length < 200) {
      throw new Error("captcha image not returned");
    }

    const sessionId = createEnteBhoomiSession(cookies, session.csrf);
    return NextResponse.json(
      {
        success: true,
        sessionId,
        captchaImage: `data:${contentType};base64,${image.toString("base64")}`,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: isTimeoutError(error) ? slowMessage(SITE) : failMessage(SITE),
      },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
