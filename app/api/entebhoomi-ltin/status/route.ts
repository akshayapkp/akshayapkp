import { NextResponse } from "next/server";
import {
  requireStaff,
  govFetch,
  isTimeoutError,
  slowMessage,
  mergeCookies,
} from "@/app/lib/status-center-server";
import {
  getEnteBhoomiSession,
  deleteEnteBhoomiSession,
} from "@/app/lib/entebhoomi-ltin-session";
import {
  ENTEBHOOMI_ORIGIN,
  ENTEBHOOMI_STATUS_PAGE,
  ENTEBHOOMI_STATUS_POST,
  isValidCaptchaText,
  isValidLtin,
  normaliseLtin,
  parseEnteBhoomiResult,
} from "@/lib/entebhoomi-ltin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* Ente Bhoomi LTIN status — captcha relay, step 2. Submits the same
   POST the official form uses (_csrf + ltin + captcha) in the session
   opened by the captcha route, follows the redirect, and parses the
   result generically with personal data masked (see lib). The LTIN is
   never stored or logged. Captcha is single-use: the session is
   deleted after every attempt and the UI loads a fresh captcha.
   Valid-LTIN result structure is unverified until a real test at
   preview/centre (dummy values only were used in development). */

const SITE = "Ente Bhoomi";
const REFRESH_MSG =
  "Ente Bhoomi സൈറ്റ് respond ചെയ്തില്ല. Captcha refresh ചെയ്ത് വീണ്ടും try ചെയ്യൂ.";

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const denied = await requireStaff();
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ success: false, error: "Request ശരിയല്ല. വീണ്ടും try ചെയ്യൂ." }, 400);
  }

  const sessionId = String(body.sessionId ?? "").trim();
  const ltin = normaliseLtin(body.ltin);
  const captcha = String(body.captcha ?? "").trim();

  if (!isValidLtin(ltin)) {
    return json(
      {
        success: false,
        error: "ശരിയായ LTIN code enter ചെയ്യൂ (ഉദാ: 2020ABCDEF).",
      },
      400
    );
  }
  if (!isValidCaptchaText(captcha)) {
    return json(
      { success: false, error: "Captcha ചിത്രത്തിൽ കാണുന്നത് അതേപടി type ചെയ്യൂ." },
      400
    );
  }

  const session = getEnteBhoomiSession(sessionId);
  if (!session) {
    return json(
      { success: false, error: "Captcha session കഴിഞ്ഞു. Captcha refresh ചെയ്ത് വീണ്ടും try ചെയ്യൂ." },
      400
    );
  }

  try {
    let cookies = session.cookies;
    let response = await govFetch(ENTEBHOOMI_STATUS_POST, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Cookie: cookies,
        Origin: ENTEBHOOMI_ORIGIN,
        Referer: ENTEBHOOMI_STATUS_PAGE,
      },
      body: new URLSearchParams({
        _csrf: session.csrf,
        ltin,
        captcha,
      }).toString(),
      redirect: "manual",
      timeoutMs: 25_000,
    });
    cookies = mergeCookies(cookies, response);

    // Official flow redirects (302) to the page carrying the result
    // or the error message. Follow manually with the same session.
    for (let hop = 0; hop < 3; hop++) {
      const location = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !location) break;
      await response.body?.cancel().catch(() => undefined);
      response = await govFetch(new URL(location, ENTEBHOOMI_ORIGIN).toString(), {
        headers: { Cookie: cookies, Referer: ENTEBHOOMI_STATUS_PAGE },
        redirect: "manual",
        timeoutMs: 25_000,
      });
      cookies = mergeCookies(cookies, response);
    }

    if (!response.ok) throw new Error(`upstream ${response.status}`);
    const html = await response.text();
    const parsed = parseEnteBhoomiResult(html);

    if (parsed.kind === "invalid") {
      return json({
        success: true,
        found: false,
        message:
          "ദയവായി സാധുവായ ഒരു എൽ.ടി.ഐ.എൻ നൽകുക — LTIN code-ഉം captcha-യും ശരിയാണോ എന്ന് check ചെയ്ത് വീണ്ടും try ചെയ്യൂ.",
        rows: [],
      });
    }
    if (parsed.kind === "captcha") {
      return json({
        success: false,
        error: "Captcha തെറ്റാണ്. Captcha refresh ചെയ്ത് ശരിയായി type ചെയ്യൂ.",
      });
    }
    if (parsed.kind === "not-found") {
      return json({
        success: true,
        found: false,
        message:
          "ഈ LTIN-ൽ status വിവരം കിട്ടിയില്ല. LTIN code ശരിയാണോ എന്ന് check ചെയ്ത് വീണ്ടും try ചെയ്യൂ.",
        rows: [],
      });
    }
    return json({
      success: true,
      found: true,
      message: parsed.message,
      rows: parsed.rows,
    });
  } catch (error) {
    /* Empty reply / network flake: the typed captcha may already be
       consumed upstream, so do not resubmit it blindly — ask staff to
       refresh the captcha and retry. */
    return json(
      {
        success: false,
        error: isTimeoutError(error) ? slowMessage(SITE) : REFRESH_MSG,
      },
      502
    );
  } finally {
    deleteEnteBhoomiSession(sessionId);
  }
}
