import { NextResponse } from "next/server";
import {
  requireStaff,
  govFetch,
  isTimeoutError,
  slowMessage,
  failMessage,
  htmlToText,
  parseHtmlRows,
  parseOptions,
} from "@/app/lib/status-center-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Revenue Department (revenue.kerala.gov.in) public status checks,
   replayed server-side so the result shows inside our Status Center
   (Irfan's rule: no link-redirect options). No captcha, no login on
   any of these — verified against the live site 2026-12-28:
   1. Application Status (#!verifycert): service dropdown
      1 Thandapper Pakarppu, 2 Location Map, 3 Tharam Mattam, 5 FMB,
      6 e-BTR, 50 LTIN + application number (e.g. 1/2022/1134).
      POST pages/certverify.php? pubaplcnum/aplctntype/opt.
      Dummy verified: "Nothing To Show..." for a wrong number.
   2. Verify Land → Pokkuvaravu: district/SRO/year/doc no/doc date,
      POST pages/verify_result.php?option=pvdoc. Form + SRO list
      verified; the search itself hung >25s from our test server
      (registration DB link), so result parsing is generic and the
      valid-number result is UNVERIFIED — timeout + friendly message.
   3. Verify Land → Tax Dues / Ownership: district→taluk→village→
      search type→block cascade, then Thandapper No or Survey No.
      Dummy verified: "Thandapper Number Does Not Exists."
   Dropdown lists come from the government server and are cached
   in-memory (they change rarely). */

const ORIGIN = "https://revenue.kerala.gov.in";
const VERIFY_URL = `${ORIGIN}/pages/verify_result.php`;
const CERTVERIFY_URL = `${ORIGIN}/pages/certverify.php?`;
const SITE = "Revenue";

const HEADERS = {
  "Content-Type": "application/x-www-form-urlencoded",
  "X-Requested-With": "XMLHttpRequest",
  Referer: `${ORIGIN}/master.php`,
};

const SERVICES = new Set(["1", "2", "3", "5", "6", "50"]);

const optionsCache = new Map<
  string,
  { at: number; options: { value: string; label: string }[] }
>();
const OPTIONS_TTL_MS = 6 * 60 * 60 * 1000;

async function postForm(
  url: string,
  fields: Record<string, string>,
  timeoutMs = 15_000
): Promise<string> {
  const response = await govFetch(url, {
    method: "POST",
    headers: HEADERS,
    body: new URLSearchParams(fields).toString(),
    timeoutMs,
  });
  if (!response.ok) throw new Error(`upstream ${response.status}`);
  return response.text();
}

function clean(value: unknown, max = 40): string {
  return String(value ?? "")
    .trim()
    .slice(0, max);
}

function digits(value: unknown, max = 10): string {
  return clean(value, max).replace(/[^\d]/g, "");
}

function resultResponse(html: string, notFoundPatterns: RegExp[]) {
  const text = htmlToText(html);
  const rows = parseHtmlRows(html);
  const notFound = notFoundPatterns.some((p) => p.test(text));
  if (notFound || (rows.length === 0 && text.length < 120)) {
    return NextResponse.json({
      success: true,
      found: false,
      message:
        "ഈ വിവരങ്ങളിൽ application/record കണ്ടെത്തിയില്ല. Number-ഉം select ചെയ്ത വിവരങ്ങളും ശരിയാണോ എന്ന് check ചെയ്യൂ.",
      rows: [],
    });
  }
  return NextResponse.json({
    success: true,
    found: true,
    rows,
    message: rows.length === 0 ? text.slice(0, 2000) : "",
  });
}

async function handleOptions(body: Record<string, unknown>) {
  const option = clean(body.option, 20);
  const district = digits(body.district, 2);
  const taluk = digits(body.taluk, 2);
  const village = digits(body.village, 2);
  const searchType = digits(body.searchType, 2);

  let fields: Record<string, string> | null = null;
  if (option === "sro" && district)
    fields = { dist: district, option: "callsro" };
  else if (option === "taluk" && district)
    fields = { dist: district, option: "calltaluk" };
  else if (option === "village" && district && taluk)
    fields = { dist: district, taluk, option: "callvillage" };
  else if (option === "searchtype" && district && taluk && village)
    fields = { dist: district, taluk, village, option: "callresvsrch" };
  else if (option === "block" && district && taluk && village && searchType)
    fields = {
      dist: district,
      taluk,
      village,
      option: "callblock",
      typsrch: searchType,
    };

  if (!fields) {
    return NextResponse.json(
      { success: false, error: "ആദ്യം മുകളിലുള്ള വിവരങ്ങൾ select ചെയ്യൂ." },
      { status: 400 }
    );
  }

  const cacheKey = JSON.stringify(fields);
  const cached = optionsCache.get(cacheKey);
  if (cached && Date.now() - cached.at < OPTIONS_TTL_MS) {
    return NextResponse.json({ success: true, options: cached.options });
  }

  const html = await postForm(VERIFY_URL, fields, 12_000);
  const options = parseOptions(html);
  if (options.length > 0)
    optionsCache.set(cacheKey, { at: Date.now(), options });
  return NextResponse.json({ success: true, options });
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

  const kind = clean(body.kind, 20);

  try {
    if (kind === "options") return await handleOptions(body);

    if (kind === "application") {
      const service = digits(body.service, 2);
      const applicationNumber = clean(body.applicationNumber, 30);
      if (!SERVICES.has(service) || !applicationNumber) {
        return NextResponse.json(
          {
            success: false,
            error: "Service select ചെയ്ത് Application Number enter ചെയ്യൂ.",
          },
          { status: 400 }
        );
      }
      if (!/^[\d/]+$/.test(applicationNumber)) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Application Number ശരിയായ format-ൽ enter ചെയ്യൂ (ഉദാ: 1/2022/1134).",
          },
          { status: 400 }
        );
      }
      const html = await postForm(CERTVERIFY_URL, {
        pubaplcnum: applicationNumber,
        aplctntype: service,
        opt: "applictiondetails", // their spelling on the official site
      });
      return resultResponse(html, [/nothing to show/i, /no data/i]);
    }

    if (kind === "pokkuvaravu") {
      const district = digits(body.district, 2);
      const sro = digits(body.sro, 6);
      const year = digits(body.year, 4);
      const docNo = digits(body.docNo, 6);
      const docDate = clean(body.docDate, 10); // DD-MM-YYYY, may be empty
      if (!district || !sro || !year || !docNo) {
        return NextResponse.json(
          {
            success: false,
            error: "District, SRO, Year, Document Number എല്ലാം enter ചെയ്യൂ.",
          },
          { status: 400 }
        );
      }
      if (docDate && !/^\d{2}-\d{2}-\d{4}$/.test(docDate)) {
        return NextResponse.json(
          { success: false, error: "Document Date ശരിയായി enter ചെയ്യൂ." },
          { status: 400 }
        );
      }
      const html = await postForm(
        `${VERIFY_URL}?option=pvdoc`,
        {
          filter_type: "1",
          distcd1: district,
          sro,
          year,
          docno: docNo,
          dcdte2: docDate,
        },
        20_000
      );
      return resultResponse(html, [
        /nothing to show/i,
        /no data/i,
        /not exists/i,
        /no record/i,
      ]);
    }

    if (kind === "thandaper") {
      const district = digits(body.district, 2);
      const taluk = digits(body.taluk, 2);
      const village = digits(body.village, 2);
      const block = digits(body.block, 6);
      const mode = clean(body.mode, 10);
      const number = digits(body.number, 15);
      const subNumber = clean(body.subNumber, 15);
      if (!district || !taluk || !village || !block || !number) {
        return NextResponse.json(
          {
            success: false,
            error:
              "District, Taluk, Village, Block select ചെയ്ത് Number enter ചെയ്യൂ.",
          },
          { status: 400 }
        );
      }
      if (mode !== "tp" && mode !== "survey") {
        return NextResponse.json(
          { success: false, error: "Search രീതി select ചെയ്യൂ." },
          { status: 400 }
        );
      }
      const html = await postForm(VERIFY_URL, {
        distindex1: district,
        distindex2: taluk,
        distindex3: village,
        distindex4: block,
        distindex5: number,
        distindex6: subNumber,
        option: mode === "tp" ? "callTpsearch" : "callLandsearch",
      });
      return resultResponse(html, [
        /does not exists/i,
        /nothing to show/i,
        /no data/i,
        /no record/i,
      ]);
    }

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
