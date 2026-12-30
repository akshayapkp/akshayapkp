import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import {
  requireStaff,
  govFetch,
  isTimeoutError,
  slowMessage,
  failMessage,
  htmlToText,
  mergeCookies,
} from "@/app/lib/status-center-server";
import {
  getEcSession,
  updateEcSession,
  deleteEcSession,
  markEcSessionForDownload,
} from "@/app/lib/ec-status-session";
import { parsePearlEcResult } from "@/lib/ec-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* PEARL EC status — captcha relay, step 2. Replays the exact AJAX
   chain the official all_status_check.php page runs
   (getDocumentDetails), with the captcha staff typed:
   - Token starting "T": xml/xmlall_status_check.php opt=2.
   - Otherwise: opt=3 returns application type (EC/LC/CC/CD…), then
     xmlecapln.php option=57, then the type-specific status call.
   Captcha handling differs per branch on the official page and was
   the garbled-status bug: the EC/LC/CC/CD branch posts
   captcha = md5(typed captcha) (setmd5() fills hidden txthCaptcha),
   while the 018/022 digital branch posts the plain typed captcha.
   The old code sent "" for EC, so PEARL answered wrongly.

   Result parsing lives in lib/ec-status.ts (dummy-fixture tested):
   full Mesg status text, stage (Generated / Issued / In Process…),
   and the download control are captured instead of discarded. When
   the signed PDF is ready the PEARL session is kept server-side
   (15 min, transaction number stored only as a hash) so
   /api/ec-status/download can relay the original PDF in-site.
   "Retry After Some Time" (datacenter throttling) is shown as a
   friendly Malayalam message — never faked as a result. */

const ORIGIN = "https://pearl.registration.kerala.gov.in";
const SITE = "PEARL Registration";

type Session = { cookies: string; tok: string };

async function postXml(
  session: Session,
  path: string,
  fields: Record<string, string>
): Promise<string> {
  const response = await govFetch(`${ORIGIN}/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "X-Requested-With": "XMLHttpRequest",
      Cookie: session.cookies,
      Referer: `${ORIGIN}/all_status_check.php?tok=${session.tok}`,
    },
    body: new URLSearchParams({ tok: session.tok, ...fields }).toString(),
    timeoutMs: 15_000,
  });
  session.cookies = mergeCookies(session.cookies, response);
  if (!response.ok) throw new Error(`upstream ${response.status}`);
  return response.text();
}

function retryResponse() {
  return NextResponse.json({
    success: false,
    error:
      "PEARL സൈറ്റ് ഇപ്പോൾ \"Retry After Some Time\" എന്നാണ് പറയുന്നത് (server busy / block). കുറച്ച് കഴിഞ്ഞ് captcha refresh ചെയ്ത് വീണ്ടും try ചെയ്യൂ.",
  });
}

function resultFromHtml(
  html: string,
  ctx: { sessionId: string; transactionId: string; appType?: string },
  markDownload: () => void
) {
  const parsed = parsePearlEcResult(html);
  if (parsed.kind === "retry") return retryResponse();
  if (parsed.kind === "captcha-wrong") {
    return NextResponse.json({
      success: false,
      error: "Captcha തെറ്റാണ്. Captcha refresh ചെയ്ത് ശരിയായി type ചെയ്യൂ.",
    });
  }
  if (parsed.kind === "invalid") {
    return NextResponse.json({
      success: true,
      found: false,
      message:
        "Transaction ID / Token No തെറ്റാണ്. SMS-ൽ വന്ന full number (ആദ്യത്തെ അക്ഷരം ഉൾപ്പെടെ) check ചെയ്യൂ.",
      rows: [],
    });
  }
  if (parsed.kind === "not-found") {
    return NextResponse.json({
      success: true,
      found: false,
      message: "ഈ Transaction ID-യിൽ application കണ്ടെത്തിയില്ല.",
      rows: [],
    });
  }

  // Original signed PDF relay is an EC feature; other application
  // types keep showing their full in-site status text only.
  const downloadAvailable =
    parsed.downloadAvailable && (!ctx.appType || ctx.appType === "EC");
  if (downloadAvailable) {
    markEcSessionForDownload(
      ctx.sessionId,
      ctx.transactionId,
      parsed.downloadPath
    );
    markDownload();
  }

  return NextResponse.json({
    success: true,
    found: true,
    rows: parsed.rows,
    message: parsed.message,
    stage: parsed.stage,
    isEc: !ctx.appType || ctx.appType === "EC",
    downloadAvailable,
    downloadSessionId: downloadAvailable ? ctx.sessionId : null,
  });
}

export async function POST(request: Request) {
  const denied = await requireStaff();
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { success: false, error: "Request ശരിയല്ല. വീണ്ടും try ചെയ്യൂ." },
      { status: 400 }
    );
  }

  const sessionId = String(body.sessionId ?? "").trim();
  const transactionId = String(body.transactionId ?? "")
    .trim()
    .toUpperCase()
    .slice(0, 10);
  const captcha = String(body.captcha ?? "").trim().slice(0, 10);

  if (!transactionId || !captcha) {
    return NextResponse.json(
      {
        success: false,
        error: "Transaction ID-ഉം captcha-യും enter ചെയ്യൂ.",
      },
      { status: 400 }
    );
  }

  const stored = getEcSession(sessionId);
  if (!stored || stored.used) {
    return NextResponse.json(
      {
        success: false,
        error: "Captcha session കഴിഞ്ഞു. Captcha refresh ചെയ്ത് വീണ്ടും try ചെയ്യൂ.",
      },
      { status: 400 }
    );
  }
  const session: Session = { cookies: stored.cookies, tok: stored.tok };
  let downloadMarked = false;
  const markDownload = () => {
    downloadMarked = true;
  };

  try {
    const firstChar = transactionId.charAt(0);

    if (firstChar === "T") {
      const html = await postXml(session, "xml/xmlall_status_check.php", {
        opt: "2",
        tokNo: transactionId,
        flag: "1",
      });
      return resultFromHtml(html, { sessionId, transactionId }, markDownload);
    }

    const rest = transactionId.slice(1);
    const typeResponse = (
      await postXml(session, "xml/xmlall_status_check.php", {
        opt: "3",
        tokNo: rest,
        checkCharacter: firstChar,
      })
    ).trim();

    if (/retry after some time/i.test(htmlToText(typeResponse)))
      return retryResponse();
    if (/invalid/i.test(typeResponse)) {
      return NextResponse.json({
        success: true,
        found: false,
        message:
          "Transaction ID / Token No തെറ്റാണ്. SMS-ൽ വന്ന full number (ആദ്യത്തെ അക്ഷരം ഉൾപ്പെടെ) check ചെയ്യൂ.",
        rows: [],
      });
    }
    if (/notexists/i.test(typeResponse)) {
      return NextResponse.json({
        success: true,
        found: false,
        message: "ഈ Transaction ID-യിൽ application കണ്ടെത്തിയില്ല.",
        rows: [],
      });
    }

    const appType = typeResponse.replace(/<[^>]+>/g, "").trim().slice(0, 10);
    const code = (
      await postXml(session, "xml/xmlecapln.php", {
        option: "57",
        trans_id: transactionId,
      })
    ).trim();

    if (code === "018" || code === "022") {
      if (code === "022" && appType === "RM01") {
        return NextResponse.json({
          success: true,
          found: true,
          rows: [],
          message:
            "ഈ application-ന് additional fee അടയ്ക്കാനുണ്ട് എന്നാണ് PEARL സൈറ്റ് പറയുന്നത്.",
        });
      }
      // Digital branch: official page posts the plain typed captcha.
      const html = await postXml(
        session,
        code === "018" ? "xml/xmlecapln.php" : "xml/xmlccapln_dig.php",
        {
          option: code === "018" ? "56" : "38",
          trans_id: transactionId,
          captcha,
          app_type: appType,
        }
      );
      return resultFromHtml(
        html,
        { sessionId, transactionId, appType },
        markDownload
      );
    }

    const typeCalls: Record<string, [string, string]> = {
      EC: ["xml/xmlecapln.php", "38"],
      LC: ["xml/xmllistapln.php", "34"],
      CC: ["xml/xmlccapln.php", "32"],
      CD: ["xml/xmlccapln.php", "32"],
    };
    const call = typeCalls[appType];
    if (!call) {
      return NextResponse.json({
        success: true,
        found: true,
        rows: [],
        message: `Application type: ${appType || "—"}. Status വിവരം PEARL സൈറ്റിൽ നിന്ന് കിട്ടിയില്ല, വീണ്ടും try ചെയ്യൂ.`,
      });
    }
    // Official page posts captcha = md5(typed captcha) here
    // (hidden txthCaptcha filled by setmd5 on change).
    const html = await postXml(session, call[0], {
      option: call[1],
      trans_id: rest,
      captcha: createHash("md5").update(captcha).digest("hex"),
    });
    return resultFromHtml(
      html,
      { sessionId, transactionId, appType },
      markDownload
    );
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: isTimeoutError(error) ? slowMessage(SITE) : failMessage(SITE),
      },
      { status: 502 }
    );
  } finally {
    updateEcSession(sessionId, session.cookies);
    // Captcha is single-use; a spent session is dropped unless it is
    // being kept briefly to relay the original signed EC PDF.
    if (!downloadMarked) deleteEcSession(sessionId);
  }
}
