import { NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";

/* Shared helpers for Status Center API routes (2026-12-28).
   Staff auth: same session cookie the login page sets and other staff
   API routes (income-affidavit, staff, attendance…) already check via
   getResumeSession(). Page gating alone left these routes open to
   anyone who knew the URL. */

export async function requireStaff(): Promise<NextResponse | null> {
  const session = await getResumeSession();
  if (!session) {
    return NextResponse.json(
      {
        success: false,
        error:
          "Staff login session കഴിഞ്ഞു. വീണ്ടും login ചെയ്തിട്ട് try ചെയ്യൂ.",
      },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
  return null;
}

export const GOV_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

export function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

export function slowMessage(site: string): string {
  return `${site} സർക്കാർ സൈറ്റ് ഇപ്പോൾ respond ചെയ്യുന്നില്ല (വളരെ slow). കുറച്ച് കഴിഞ്ഞ് വീണ്ടും try ചെയ്യൂ.`;
}

export function failMessage(site: string): string {
  return `${site} സൈറ്റിലേക്ക് connect ചെയ്യാൻ കഴിഞ്ഞില്ല. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും try ചെയ്യൂ.`;
}

/* One upstream call with a hard timeout — a hung government server must
   never hang the tool (measured 56s hang on e-District before). */
export async function govFetch(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const { timeoutMs = 15_000, ...rest } = init;
  return fetch(url, {
    ...rest,
    headers: { "User-Agent": GOV_UA, ...(rest.headers ?? {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export function decodeEntities(text: string): string {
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

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/* Government result fragments are plain HTML tables whose exact layout
   we cannot always verify with a real application number. Parse rows
   generically: every <tr> becomes an array of cleaned cell texts.
   Script/style blocks (some fragments embed an Excel-export script)
   are removed first so their text never leaks into the result. */
export function parseHtmlRows(html: string): string[][] {
  const clean = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  const rows: string[][] = [];
  for (const tr of clean.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells: string[] = [];
    for (const cell of tr[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)) {
      const text = htmlToText(cell[1]).replace(/\n/g, " ").trim();
      cells.push(text);
    }
    if (cells.some((c) => c.length > 0)) rows.push(cells);
  }
  return rows;
}

/* <option> list from a government dropdown fragment. Values may be
   quoted or unquoted (Revenue site mixes both). */
export function parseOptions(
  html: string
): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = [];
  for (const m of html.matchAll(
    /<option[^>]*value="?([^">\s]*)"?[^>]*>([^<]*)/gi
  )) {
    const value = m[1].trim();
    const label = decodeEntities(m[2]).replace(/\s+/g, " ").trim();
    if (value && value !== "0" && label) options.push({ value, label });
  }
  return options;
}

export function cookieHeaderFrom(response: Response): string {
  const headers = response.headers as Headers & {
    getSetCookie?: () => string[];
  };
  const raw =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : [headers.get("set-cookie") ?? ""].filter(Boolean);
  return raw
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

export function mergeCookies(existing: string, response: Response): string {
  const jar = new Map<string, string>();
  for (const part of existing.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k) jar.set(k, v.join("="));
  }
  for (const part of cookieHeaderFrom(response).split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k) jar.set(k, v.join("="));
  }
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}
