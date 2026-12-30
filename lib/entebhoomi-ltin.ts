/* Ente Bhoomi LTIN status — pure parsing/validation helpers.
   Official flow verified 2026-12-30 (dummy only): GET
   entebhoomi.kerala.gov.in/web/ltin/status (session + CSRF), image
   captcha at /captcha, POST /land_transaction_public/status with
   _csrf + ltin + captcha. No login, no OTP in LTIN mode.
   Kept dependency-free so scripts/test-entebhoomi-ltin.mjs can import
   it directly. LTIN values are never stored or logged anywhere. */

export const ENTEBHOOMI_ORIGIN = "https://entebhoomi.kerala.gov.in";
export const ENTEBHOOMI_STATUS_PAGE = `${ENTEBHOOMI_ORIGIN}/web/ltin/status`;
export const ENTEBHOOMI_STATUS_POST = `${ENTEBHOOMI_ORIGIN}/land_transaction_public/status`;

export function normaliseLtin(value: unknown): string {
  return String(value ?? "").trim().toUpperCase().replace(/[\s-]/g, "");
}

/* Placeholder on the official form is like 2020ABCDEF. Accept a sane
   alphanumeric range rather than guessing an exact official pattern. */
export function isValidLtin(value: string): boolean {
  return /^[A-Z0-9]{6,20}$/.test(value);
}

export function isValidCaptchaText(value: string): boolean {
  return /^[A-Za-z0-9]{3,10}$/.test(value.trim());
}

export function extractCsrf(html: string): string {
  return (
    html.match(/name="_csrf"[^>]*value="([^"]+)"/i)?.[1] ??
    html.match(/name="_csrf"\s+content="([^"]+)"/i)?.[1] ??
    ""
  );
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16))
    );
}

/* Minimise personal data in whatever the result fragment contains:
   mask mobile numbers, Aadhaar numbers and e-mails wherever they
   appear, even inside a longer line. */
export function maskPersonalData(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "***@***")
    .replace(/\b\d{4}[\s-]\d{4}[\s-]\d{4}\b/g, "**** **** ****")
    .replace(/(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, "**********")
    .replace(/\b\d{12}\b/g, "************");
}

const PERSONAL_LABEL =
  /(mobile|phone|aadhaar|aadhar|e-?mail|മൊബൈൽ|ഫോൺ|ആധാർ|ഇ-?മെയിൽ)/i;

function stripChrome(html: string): string {
  let clean = html;
  for (const tag of ["script", "style", "header", "footer", "nav", "form"]) {
    clean = clean.replace(
      new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`, "gi"),
      " "
    );
  }
  return clean;
}

function htmlLines(html: string): string[] {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h\d|td|th|span|a|button)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function parseRows(html: string): string[][] {
  const rows: string[][] = [];
  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells: string[] = [];
    for (const cell of tr[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)) {
      cells.push(htmlLines(cell[1]).join(" ").trim());
    }
    if (cells.some((c) => c.length > 0)) rows.push(cells);
  }
  return rows;
}

/* Lines that are page chrome on the official status page (verified
   2026-12-30) — never part of a result. */
const CHROME_LINES = new Set([
  "Ente Bhoomi - Digital Land Records System for Kerala",
  "-->",
  "ആപ്ലിക്കേഷൻ സ്റ്റാറ്റസ്",
  "LTIN പ്രകാരം തിരയുക",
  "മൊബൈൽ നമ്പർ ഉപയോഗിച്ച് തിരയുക",
  "സർക്കാർ",
  "വെബ്സൈറ്റുകൾ",
  "എന്റെ ഭൂമി",
  "-സോഷ്യൽ മീഡിയ",
  "↑",
  "ദയവായി കാത്തിരിക്കുക..",
]);

export type LtinParseResult =
  | { kind: "invalid" }
  | { kind: "captcha" }
  | { kind: "not-found" }
  | { kind: "found"; message: string; rows: string[][] };

export function parseEnteBhoomiResult(html: string): LtinParseResult {
  const clean = stripChrome(html);
  const lines = htmlLines(clean);

  /* Official error for a bad LTIN (also shown when captcha is wrong,
     verified with dummy values — the site does not distinguish). */
  if (lines.some((l) => l.includes("സാധുവായ ഒരു എൽ.ടി.ഐ.എൻ"))) {
    return { kind: "invalid" };
  }
  if (
    lines.some(
      (l) =>
        /captcha/i.test(l) &&
        /(wrong|invalid|incorrect|തെറ്റ്|ശരിയല്ല)/i.test(l)
    )
  ) {
    return { kind: "captcha" };
  }

  const rows = parseRows(clean)
    .filter((row) => !PERSONAL_LABEL.test(row[0] ?? ""))
    .map((row) => row.map((cell) => maskPersonalData(cell)));

  const rowText = new Set(rows.flat());
  const resultLines: string[] = [];
  for (const line of lines) {
    if (CHROME_LINES.has(line)) continue;
    if (PERSONAL_LABEL.test(line) && /[:：]/.test(line)) continue;
    const masked = maskPersonalData(line);
    if (rowText.has(masked) || resultLines.includes(masked)) continue;
    resultLines.push(masked);
  }

  if (rows.length === 0 && resultLines.length === 0) {
    return { kind: "not-found" };
  }

  return {
    kind: "found",
    message: resultLines.slice(0, 12).join("\n"),
    rows: rows.slice(0, 40),
  };
}
