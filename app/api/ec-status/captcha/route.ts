import { NextResponse } from "next/server";
import {
  requireStaff,
  govFetch,
  isTimeoutError,
  slowMessage,
  failMessage,
  mergeCookies,
} from "@/app/lib/status-center-server";
import { createEcSession } from "@/app/lib/ec-status-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* PEARL Encumbrance Certificate status — captcha relay, step 1.
   Official flow (verified 2026-12-28): homepage carries a session
   `tok` link to all_status_check.php; that page has Transaction
   ID/Token No + plain image captcha (getimg.php, same PHP session).
   We open that session server-side and relay only the captcha image
   to staff. No captcha solving — staff reads and types it. */

const ORIGIN = "https://pearl.registration.kerala.gov.in";
const SITE = "PEARL Registration";

export async function GET() {
  const denied = await requireStaff();
  if (denied) return denied;

  try {
    const home = await govFetch(`${ORIGIN}/`, { timeoutMs: 12_000 });
    if (!home.ok) throw new Error(`upstream ${home.status}`);
    let cookies = mergeCookies("", home);
    const homeHtml = await home.text();
    const tokMatch = homeHtml.match(/all_status_check\.php\?tok=([a-z0-9]+)/i);
    if (!tokMatch) throw new Error("status link not found");

    const page = await govFetch(
      `${ORIGIN}/all_status_check.php?tok=${tokMatch[1]}`,
      {
        headers: { Cookie: cookies, Referer: `${ORIGIN}/` },
        timeoutMs: 12_000,
      }
    );
    if (!page.ok) throw new Error(`upstream ${page.status}`);
    cookies = mergeCookies(cookies, page);
    const pageHtml = await page.text();
    const htok =
      pageHtml.match(/id="htok"[^>]*value="([a-z0-9]+)"/i)?.[1] ??
      tokMatch[1];
    if (!/tokenNo/.test(pageHtml)) throw new Error("status form not found");

    const captcha = await govFetch(`${ORIGIN}/getimg.php`, {
      headers: {
        Cookie: cookies,
        Referer: `${ORIGIN}/all_status_check.php?tok=${htok}`,
      },
      timeoutMs: 12_000,
    });
    if (!captcha.ok) throw new Error(`upstream ${captcha.status}`);
    cookies = mergeCookies(cookies, captcha);
    const image = Buffer.from(await captcha.arrayBuffer());
    const contentType = captcha.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/") || image.length < 200) {
      throw new Error("captcha image not returned");
    }

    const sessionId = createEcSession(cookies, htok);
    return NextResponse.json({
      success: true,
      sessionId,
      captchaImage: `data:${contentType};base64,${image.toString("base64")}`,
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: isTimeoutError(error) ? slowMessage(SITE) : failMessage(SITE),
      },
      { status: 502 }
    );
  }
}
