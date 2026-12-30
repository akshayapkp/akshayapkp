import { NextResponse } from "next/server";
import {
  requireStaff,
  govFetch,
  isTimeoutError,
  slowMessage,
  failMessage,
  mergeCookies,
} from "@/app/lib/status-center-server";
import {
  getEcSession,
  updateEcSession,
  hashTransactionId,
} from "@/app/lib/ec-status-session";
import { ecDownloadPath, isPdfBytes } from "@/lib/ec-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Original digitally-signed EC PDF relay (2026-12-30).
   After a ready EC status result, staff Download/Print fetches the
   PEARL PDF through our server in the same PEARL session — the exact
   viewofficecopy.php request the official DownloadEC() makes — so
   staff get the original signed certificate inside our site, never a
   screenshot of our page and never a redirect to PEARL.
   Staff-auth, 30s timeout, PDF magic checked before relaying; a
   PEARL HTML answer (retry / not ready) becomes a Malayalam error,
   never a fake PDF. Filename carries no transaction number. */

const ORIGIN = "https://pearl.registration.kerala.gov.in";
const SITE = "PEARL Registration";
const MAX_PDF_BYTES = 25 * 1024 * 1024;

function errorJson(error: string, status: number) {
  return NextResponse.json(
    { success: false, error },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const denied = await requireStaff();
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return errorJson("Request ശരിയല്ല. വീണ്ടും try ചെയ്യൂ.", 400);
  }

  const sessionId = String(body.sessionId ?? "").trim();
  const transactionId = String(body.transactionId ?? "")
    .trim()
    .toUpperCase()
    .slice(0, 10);
  if (!sessionId || transactionId.length < 2) {
    return errorJson("EC download വിവരം കിട്ടിയില്ല. Status വീണ്ടും check ചെയ്യൂ.", 400);
  }

  const stored = getEcSession(sessionId);
  if (!stored?.download || Date.now() > stored.download.expiresAt) {
    return errorJson(
      "EC download session കഴിഞ്ഞു. Captcha refresh ചെയ്ത് status വീണ്ടും check ചെയ്തിട്ട് download ചെയ്യൂ.",
      400
    );
  }
  if (stored.download.transHash !== hashTransactionId(transactionId)) {
    return errorJson(
      "ഈ download ഈ Transaction ID-യുടേതല്ല. Status വീണ്ടും check ചെയ്യൂ.",
      400
    );
  }

  const path = ecDownloadPath(
    stored.download.capturedPath,
    transactionId.slice(1),
    stored.tok
  );

  try {
    const response = await govFetch(`${ORIGIN}/${path}`, {
      headers: {
        Cookie: stored.cookies,
        Referer: `${ORIGIN}/all_status_check.php?tok=${stored.tok}`,
        Accept: "application/pdf,*/*",
      },
      timeoutMs: 30_000,
    });
    updateEcSession(sessionId, mergeCookies(stored.cookies, response));
    if (!response.ok) throw new Error(`upstream ${response.status}`);

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > MAX_PDF_BYTES) {
      return errorJson("EC PDF വളരെ വലുതാണ്. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും try ചെയ്യൂ.", 502);
    }
    if (!isPdfBytes(bytes)) {
      const text = new TextDecoder().decode(bytes.slice(0, 4096));
      if (/retry after some time/i.test(text)) {
        return errorJson(
          "PEARL സൈറ്റ് ഇപ്പോൾ \"Retry After Some Time\" എന്നാണ് പറയുന്നത് (server busy / block). കുറച്ച് കഴിഞ്ഞ് വീണ്ടും Download try ചെയ്യൂ.",
          502
        );
      }
      return errorJson(
        "PEARL-ൽ നിന്ന് original EC PDF കിട്ടിയില്ല (certificate ready ആയിട്ടില്ലായിരിക്കാം). കുറച്ച് കഴിഞ്ഞ് status വീണ്ടും check ചെയ്യൂ.",
        502
      );
    }

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="EC.pdf"',
        "Content-Length": String(bytes.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorJson(
      isTimeoutError(error) ? slowMessage(SITE) : failMessage(SITE),
      502
    );
  }
}
