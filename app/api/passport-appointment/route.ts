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
  createPassportSession,
  getPassportSession,
  deletePassportSession,
} from "@/app/lib/passport-appointment-session";
import { runPassportChatbot } from "@/app/lib/passport-chatbot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* Passport Seva "Check Appointment Availability", replayed
   server-side so the earliest dates show inside our Status Center
   (Irfan's rule: no link-redirect options). Official public
   facility, NO login/OTP — Passport Office + PSK/POPSK + a plain
   image captcha staff types here (same captcha-relay pattern as
   PEARL EC). Verified 2026-12-30 against the official page's own
   API (api1.passportindia.gov.in): office/centre lists, captcha
   image + session cookies, and a real availability result for
   Kozhikode → PSK Malappuram II (Normal/Tatkaal/PCC earliest
   dates). Nothing about any customer is sent or stored. */

const API = "https://api1.passportindia.gov.in";
const SITE = "Passport Seva";

const HEADERS = {
  "Content-Type": "application/json",
  Origin: "https://www.passportindia.gov.in",
  Referer: "https://www.passportindia.gov.in/",
};

type Option = { value: string; label: string };
const optionsCache = new Map<string, { at: number; options: Option[] }>();
const OPTIONS_TTL_MS = 6 * 60 * 60 * 1000;

function clean(value: unknown, max = 60): string {
  return String(value ?? "")
    .trim()
    .slice(0, max);
}

async function postUpstream(
  path: string,
  requestResponseMap: Record<string, unknown>,
  cookies = ""
): Promise<{ data: Record<string, any>; cookies: string }> {
  const response = await govFetch(`${API}${path}`, {
    method: "POST",
    headers: cookies ? { ...HEADERS, Cookie: cookies } : HEADERS,
    body: JSON.stringify({ requestResponseMap }),
    timeoutMs: 15_000,
  });
  const merged = mergeCookies(cookies, response);
  const data = (await response.json().catch(() => null)) as Record<
    string,
    any
  > | null;
  if (!response.ok || !data) throw new Error(`upstream ${response.status}`);
  return { data, cookies: merged };
}

async function cachedOptions(
  key: string,
  load: () => Promise<Option[]>
): Promise<Option[]> {
  const cached = optionsCache.get(key);
  if (cached && Date.now() - cached.at < OPTIONS_TTL_MS) return cached.options;
  const options = await load();
  if (options.length > 0) optionsCache.set(key, { at: Date.now(), options });
  return options;
}

async function handleOptions(body: Record<string, unknown>) {
  const pboId = clean(body.pboId, 6).replace(/[^\d]/g, "");
  const offices = await cachedOptions("pbo", async () => {
    const { data } = await postUpstream("/v1/master/getPBOList", {});
    const list = data.requestResponseMap?.pboList;
    return (Array.isArray(list) ? list : [])
      .map((o: any) => ({
        value: String(o?.PBO_ID_PK ?? ""),
        label: clean(o?.PBO_SHORT_NAME, 60),
      }))
      .filter((o: Option) => o.value && o.label);
  });
  let centres: Option[] = [];
  if (pboId) {
    centres = await cachedOptions(`psk-${pboId}`, async () => {
      const { data } = await postUpstream("/v1/master/getpskListByPboId", {
        pboNameId: pboId,
        pinCode: "",
      });
      const list = data.requestResponseMap?.pfcList;
      const names = (Array.isArray(list) ? list : [])
        .map((c: any) => clean(c?.PFC_NAME, 90))
        .filter(Boolean);
      return [...new Set(names)].map((name) => ({ value: name, label: name }));
    });
  }
  return NextResponse.json({ success: true, offices, centres });
}

async function handleCaptcha() {
  const { data, cookies } = await postUpstream(
    "/v1/secure/getCaptchaImage",
    {}
  );
  const map = data.requestResponseMap ?? {};
  const base64 = typeof map.base64 === "string" ? map.base64 : "";
  const upstreamSessionId = clean(map.sessionId, 200);
  if (!base64 || base64.length < 200 || !upstreamSessionId) {
    throw new Error("captcha not returned");
  }
  const sessionId = createPassportSession(cookies, upstreamSessionId);
  return NextResponse.json({
    success: true,
    sessionId,
    captchaImage: `data:image/jpeg;base64,${base64}`,
  });
}

/* Same wording the official result table uses. */
function applicationType(row: Record<string, any>): string {
  switch (clean(row.SLOT_TYPE, 30)) {
    case "PCC":
      return "PCC";
    case "Enquiry":
      return "—";
    case "IC":
      return "Identity Certificate";
    case "SC":
      return "Surrender Certificate";
    case "LOC":
      return "LOC Permit";
    default:
      return clean(row.REMOVED, 10) === "YES" ? "Passport/PCC" : "Passport";
  }
}

function quota(row: Record<string, any>): string {
  const slot = clean(row.SLOT_TYPE, 30);
  if (slot === "Online") return "Normal";
  if (slot === "PCC") return "—";
  return slot || "—";
}

function fmtDate(value: unknown): string {
  const text = clean(value, 20);
  const m = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : text || "—";
}

async function handleCheck(body: Record<string, unknown>) {
  const pboId = clean(body.pboId, 6).replace(/[^\d]/g, "");
  const pskName = clean(body.pskName, 90);
  const captcha = clean(body.captcha, 20).toUpperCase();
  const sessionId = clean(body.sessionId, 80);
  if (!pboId || !captcha) {
    return NextResponse.json(
      {
        success: false,
        error: "Passport Office select ചെയ്ത് captcha enter ചെയ്യൂ.",
      },
      { status: 400 }
    );
  }
  const session = getPassportSession(sessionId);
  if (!session) {
    return NextResponse.json(
      {
        success: false,
        error: "Captcha കാലാവധി കഴിഞ്ഞു. Refresh ചെയ്ത് വീണ്ടും try ചെയ്യൂ.",
      },
      { status: 400 }
    );
  }
  // Captcha is single-use whatever happens next.
  deletePassportSession(sessionId);

  const { data } = await postUpstream(
    pskName
      ? "/v1/online/appointmentAvailGridByPskId"
      : "/v1/online/appointmentAvailGrid",
    pskName
      ? {
          pboId,
          pskName,
          captcha,
          sessionId: session.upstreamSessionId,
        }
      : { pboId, captcha, sessionId: session.upstreamSessionId },
    session.cookies
  );

  const errors = Array.isArray(data.actionErrors)
    ? data.actionErrors.map((e: unknown) => clean(e, 200)).filter(Boolean)
    : [];
  const list =
    data.requestResponseMap?.listOfEarliestApptDateAndCapacityByPsk ??
    data.requestResponseMap?.listOfEarliestApptDateAndCapacity;
  const results = Array.isArray(list) ? list : [];

  if (results.length === 0) {
    const first = errors[0] ?? "";
    if (/correctly enter the characters/i.test(first)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Captcha ശരിയല്ല. പുതിയ captcha ചിത്രം നോക്കി വീണ്ടും type ചെയ്യൂ.",
        },
        { status: 400 }
      );
    }
    if (/strange behaviour|try again later/i.test(first)) {
      return NextResponse.json(
        { success: false, error: slowMessage(SITE) },
        { status: 502 }
      );
    }
    return NextResponse.json({
      success: true,
      found: false,
      message:
        "ഈ Passport Office / centre-ൽ ഇപ്പോൾ appointment വിവരം കിട്ടിയില്ല. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും try ചെയ്യൂ.",
      rows: [],
    });
  }

  const rows: string[][] = [
    ["Centre", "Application Type", "Quota", "ഏറ്റവും അടുത്ത തീയതി (Earliest)"],
  ];
  for (const row of results.slice(0, 60)) {
    rows.push([
      clean(row?.PSK_NAME, 90) || pskName || "—",
      applicationType(row ?? {}),
      quota(row ?? {}),
      row?.APPT_DATE ? fmtDate(row.APPT_DATE) : "—",
    ]);
  }
  const checkedAt = new Date().toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return NextResponse.json({
    success: true,
    found: true,
    rows,
    message: `Passport Seva-യിൽ ഇപ്പോൾ (${checkedAt} IST) കാണിക്കുന്ന ഏറ്റവും അടുത്ത appointment തീയതികൾ. Booking ചെയ്യുന്ന സമയത്ത് date മാറാൻ സാധ്യതയുണ്ട്.`,
  });
}

/* Track Application Status through the Virtual Assistant chatbot
   backend — no captcha/login (verified 2026-12-30 with a dummy
   file number: clean "not available in the system" reply).
   File number + DOB are staff-typed, sent only to Passport Seva,
   and never stored or logged here. */
async function handleTrack(body: Record<string, unknown>) {
  const fileNo = clean(body.fileNo, 20).toUpperCase().replace(/\s/g, "");
  const dob = clean(body.dob, 10); // DD-MM-YYYY from the date input
  if (!/^[A-Z]{2}[0-9A-Z]{3}\d{10}$/.test(fileNo)) {
    return NextResponse.json(
      {
        success: false,
        error:
          "File Number ശരിയായ format-ൽ enter ചെയ്യൂ (15 characters, ഉദാ: KOZ071234567890).",
      },
      { status: 400 }
    );
  }
  const dobMatch = dob.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  const dobDate = dobMatch
    ? new Date(
        Date.UTC(Number(dobMatch[3]), Number(dobMatch[2]) - 1, Number(dobMatch[1]))
      )
    : null;
  if (
    !dobMatch ||
    !dobDate ||
    dobDate.getUTCDate() !== Number(dobMatch[1]) ||
    dobDate.getTime() > Date.now()
  ) {
    return NextResponse.json(
      { success: false, error: "Date of Birth ശരിയായി enter ചെയ്യൂ." },
      { status: 400 }
    );
  }

  const sequence = [
    "/greet",
    "checkpassportstatus",
    "track_pass_pcc_ic_gep",
    fileNo,
    `/dateofbirth{"dob":"${dob}"}`,
  ];
  const waitFor = [
    /quick_replies/,
    /quick_replies/,
    /Enter your File Number/,
    /Select Date of Birth/,
    null,
  ];
  let texts: string[];
  try {
    texts = (await runPassportChatbot(sequence, waitFor)).texts;
  } catch {
    // Chatbot socket is occasionally slow to answer; one retry.
    texts = (await runPassportChatbot(sequence, waitFor)).texts;
  }
  const meaningful = texts.filter(
    (t) => !/feedback to improve/i.test(t) && !/^select date of birth$/i.test(t)
  );
  if (meaningful.length === 0) throw new Error("chatbot gave no status");
  const joined = meaningful.join("\n");
  if (/not available in the system|no record|not found|invalid/i.test(joined)) {
    return NextResponse.json({
      success: true,
      found: false,
      message:
        "ഈ File Number-ന്റെ status Passport Seva system-ൽ കിട്ടിയില്ല. File Number-ഉം Date of Birth-ഉം ശരിയാണോ എന്ന് check ചെയ്യൂ.",
      rows: [],
    });
  }
  return NextResponse.json({
    success: true,
    found: true,
    rows: [["Application Status", joined]],
    message: "",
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

  try {
    const kind = clean(body.kind, 15);
    if (kind === "options") return await handleOptions(body);
    if (kind === "captcha") return await handleCaptcha();
    if (kind === "check") return await handleCheck(body);
    if (kind === "track") return await handleTrack(body);
    return NextResponse.json(
      { success: false, error: "Request ശരിയല്ല. വീണ്ടും try ചെയ്യൂ." },
      { status: 400 }
    );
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
