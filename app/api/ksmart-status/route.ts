import { NextResponse } from "next/server";
import {
  requireStaff,
  govFetch,
  isTimeoutError,
  slowMessage,
  failMessage,
} from "@/app/lib/status-center-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* K-SMART (Kerala LSGD/IKM) public File Tracking, replayed
   server-side so the result shows inside our Status Center
   (Irfan's rule: no link-redirect options). The official public
   page (ksmart.lsgkerala.gov.in/ui/file-management/public/
   file-tracking) needs NO login, OTP, mobile or captcha — staff
   types the File No or the Application/Inward Number and the
   official API returns status + current seat + movement history.
   Verified 2026-12-30 from our server: invalid numbers get a
   clean JSON 400 "Invalid file number/applicationNumber: …".
   Entered numbers are never stored or logged here. */

const API =
  "https://api.ksmart.lsgkerala.gov.in/file-management-services/files/v2/file-tracker";
const SITE = "K-SMART";

const HEADERS = {
  Accept: "application/json",
  "X-STATE-CODE": "kl",
  "X-LANGUAGE": "en",
  Origin: "https://ksmart.lsgkerala.gov.in",
  Referer: "https://ksmart.lsgkerala.gov.in/",
};

function clean(value: unknown, max = 40): string {
  return String(value ?? "")
    .trim()
    .slice(0, max);
}

/* "2026-12-08T08:51:17" -> "08-12-2026 08:51"; anything else as-is. */
function fmtDate(value: unknown): string {
  const text = clean(value, 30);
  const m = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return text;
  return `${m[3]}-${m[2]}-${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ""}`;
}

function joinParts(parts: unknown[], sep = " • "): string {
  return parts
    .map((p) => clean(p, 120))
    .filter(Boolean)
    .join(sep);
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

  const mode = clean(body.mode, 15);
  const number = clean(body.number, 40).toUpperCase();
  if (mode !== "file" && mode !== "application") {
    return NextResponse.json(
      { success: false, error: "Search രീതി select ചെയ്യൂ." },
      { status: 400 }
    );
  }
  if (mode === "file" && !/^\d{1,10}-\d{4}$/.test(number)) {
    return NextResponse.json(
      {
        success: false,
        error:
          "File No ശരിയായ format-ൽ enter ചെയ്യൂ (ഉദാ: 1234567-2026).",
      },
      { status: 400 }
    );
  }
  if (mode === "application" && !/^[A-Z0-9-]{4,40}$/.test(number)) {
    return NextResponse.json(
      {
        success: false,
        error:
          "Application / Inward Number acknowledgement-ൽ ഉള്ളതുപോലെ enter ചെയ്യൂ.",
      },
      { status: 400 }
    );
  }

  try {
    const query =
      mode === "file"
        ? `fileNo=${encodeURIComponent(number)}`
        : `applicationNumber=${encodeURIComponent(number)}`;
    const response = await govFetch(`${API}?${query}`, {
      headers: HEADERS,
      timeoutMs: 15_000,
    });
    const data = (await response.json().catch(() => null)) as Record<
      string,
      any
    > | null;

    if (response.status === 400 || response.status === 404) {
      return NextResponse.json({
        success: true,
        found: false,
        message:
          "ഈ number-ൽ K-SMART file/application കണ്ടെത്തിയില്ല. Number ശരിയാണോ എന്ന് check ചെയ്ത് വീണ്ടും try ചെയ്യൂ.",
        rows: [],
      });
    }
    if (!response.ok || !data || typeof data !== "object") {
      throw new Error(`upstream ${response.status}`);
    }

    const rows: string[][] = [];
    const statusLine = joinParts([data.status, data.stage], " — ");
    if (statusLine) rows.push(["Status", statusLine]);
    if (data.serviceName) rows.push(["Service", clean(data.serviceName, 160)]);
    if (data.localBodyName)
      rows.push(["Local Body (പഞ്ചായത്ത്/നഗരസഭ)", clean(data.localBodyName, 160)]);
    if (data.fileNo) rows.push(["File No", clean(data.fileNo, 40)]);
    if (data.inwardNo) rows.push(["Inward No", clean(data.inwardNo, 60)]);
    if (data.fileDate) rows.push(["File Date", fmtDate(data.fileDate)]);
    if (data.applicantName)
      rows.push(["Applicant", clean(data.applicantName, 160)]);

    const current = (data.currentUser ?? {}) as Record<string, any>;
    const seat = joinParts([
      current.employeeName,
      current.designation,
      current.postNameInEng,
      current.location,
    ]);
    if (seat) rows.push(["ഇപ്പോൾ file ഉള്ളത് (Current Seat)", seat]);
    if (data.currentUserFileReceivedAt)
      rows.push([
        "ഈ seat-ൽ കിട്ടിയത്",
        fmtDate(data.currentUserFileReceivedAt),
      ]);

    const applications = Array.isArray(data.applicationDetails)
      ? data.applicationDetails
      : [];
    for (const app of applications.slice(0, 5)) {
      const line = joinParts(
        [
          app?.applicationNumber,
          app?.applicationSubmittedDate
            ? fmtDate(app.applicationSubmittedDate)
            : "",
          Array.isArray(app?.applicantNames)
            ? app.applicantNames.join(", ")
            : app?.applicantNames,
        ],
        " • "
      );
      if (line) rows.push(["Application", line]);
    }

    const logs = Array.isArray(data.fileActionLogs)
      ? data.fileActionLogs
      : [];
    if (logs.length > 0) {
      rows.push(["File Movement (ചരിത്രം)", `${logs.length} steps`]);
      for (const log of logs.slice(0, 30)) {
        const head = joinParts([log?.stage, log?.status], " — ") || "Step";
        const who = joinParts([
          log?.employeeName,
          log?.designation,
          log?.postnameEng ?? log?.postNameInEng,
        ]);
        const when = joinParts(
          [
            log?.fileReceivedDate
              ? `കിട്ടി: ${fmtDate(log.fileReceivedDate)}`
              : "",
            log?.actionTakenDate
              ? `Action: ${fmtDate(log.actionTakenDate)}`
              : "",
            log?.duration ? `Duration: ${clean(log.duration, 40)}` : "",
          ],
          " • "
        );
        rows.push([head, joinParts([who, when], "\n") || "—"]);
      }
    }

    if (rows.length === 0) {
      return NextResponse.json({
        success: true,
        found: false,
        message:
          "ഈ number-ൽ K-SMART file/application കണ്ടെത്തിയില്ല. Number ശരിയാണോ എന്ന് check ചെയ്ത് വീണ്ടും try ചെയ്യൂ.",
        rows: [],
      });
    }
    return NextResponse.json({ success: true, found: true, rows, message: "" });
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
