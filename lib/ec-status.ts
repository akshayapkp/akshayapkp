/* PEARL (Kerala Registration) EC status result parser (2026-12-30).
   Pure functions, dummy-fixture tested in scripts/test-ec-status.mjs.

   Official all_status_check.php behaviour (read from its public JS):
   - The EC/LC/CC/CD branch posts captcha = md5(typed captcha)
     (setmd5() fills the hidden txthCaptcha field). Sending "" — the
     old code — made PEARL answer with a wrong/garbled message.
   - Result is either "Mesg:<html fragment>" or an HTML table.
     The Mesg fragment is inserted as innerHTML on the official page
     and, when the certificate is ready, carries the download control
     (onclick DownloadEC() / a viewofficecopy.php link). Stripping
     tags blindly lost that control and left stray button text.
   - DownloadEC() opens viewofficecopy.php?trans_id=<id without the
     first letter>&tok=<session tok> in the same session — that is
     the original digitally-signed EC PDF.
   - Stage words in the official JS: Generated / Submitted /
     Accepted / Process (in progress) and Issued (ready; a
     "notSigned" marker means issued but digital signing pending). */

export type EcStage =
  | "generated"
  | "issued"
  | "issued-not-signed"
  | "in-process"
  | "message"
  | "table";

export type EcParseResult = {
  kind: "result" | "retry" | "captcha-wrong" | "not-found" | "invalid";
  stage: EcStage;
  /** Full status text exactly as PEARL worded it, cleaned of markup. */
  message: string;
  rows: string[][];
  /** Original signed PDF can be relayed for this result. */
  downloadAvailable: boolean;
  /** Same-origin PEARL path captured from the result, when present. */
  downloadPath: string | null;
};

const PEARL_ORIGIN = "https://pearl.registration.kerala.gov.in";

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

function stripScripts(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
}

export function ecHtmlToText(html: string): string {
  return decodeEntities(
    stripScripts(html)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function parseRows(html: string): string[][] {
  const clean = stripScripts(html);
  const rows: string[][] = [];
  for (const tr of clean.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells: string[] = [];
    for (const cell of tr[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)) {
      cells.push(ecHtmlToText(cell[1]).replace(/\n/g, " ").trim());
    }
    if (cells.some((c) => c.length > 0)) rows.push(cells);
  }
  return rows;
}

/* Capture the download control before any tag stripping.
   Returns a same-origin path, "office-copy" when the control is the
   official DownloadEC() button (path built server-side from the
   session), or null. Only PEARL paths are ever returned — a result
   fragment can never point our relay at another site. */
function captureDownload(html: string): string | null {
  if (/DownloadEC\s*\(/i.test(html)) return "office-copy";
  for (const m of html.matchAll(
    /(?:href|action|src)\s*=\s*["']([^"']+)["']/gi
  )) {
    const raw = decodeEntities(m[1]).trim();
    if (!/viewofficecopy\.php|view_pdf\.php|\.pdf(\?|$)/i.test(raw)) continue;
    try {
      const url = new URL(raw, `${PEARL_ORIGIN}/`);
      if (url.origin !== PEARL_ORIGIN) continue;
      return `${url.pathname.replace(/^\//, "")}${url.search}`;
    } catch {
      continue;
    }
  }
  if (/ccDownload\s*\(/i.test(html)) return "office-copy";
  return null;
}

/* Remove download controls (button/anchor/input) so their labels do
   not pollute the status text staff read. */
function removeDownloadControls(html: string): string {
  return html
    .replace(
      /<(a|button)[^>]*(?:DownloadEC|ccDownload|viewofficecopy|view_pdf)[^>]*>[\s\S]*?<\/\1>/gi,
      " "
    )
    .replace(
      /<input[^>]*(?:DownloadEC|ccDownload|viewofficecopy|view_pdf)[^>]*>/gi,
      " "
    )
    .replace(/<a[^>]*href\s*=\s*["'][^"']*\.pdf[^"']*["'][^>]*>[\s\S]*?<\/a>/gi, " ");
}

function cleanMessage(html: string): string {
  return ecHtmlToText(removeDownloadControls(html))
    .replace(/\bnotSigned\b/g, " ")
    .replace(/^Mesg:\s*/i, "")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}

export function parsePearlEcResult(rawHtml: string): EcParseResult {
  const html = stripScripts(rawHtml ?? "");
  const text = ecHtmlToText(html);
  const base: EcParseResult = {
    kind: "result",
    stage: "message",
    message: "",
    rows: [],
    downloadAvailable: false,
    downloadPath: null,
  };

  if (/retry after some time/i.test(text)) {
    return { ...base, kind: "retry" };
  }
  if (
    /captcha/i.test(text) &&
    /wrong|invalid|mismatch|incorrect|not match/i.test(text)
  ) {
    return { ...base, kind: "captcha-wrong" };
  }

  const downloadPath = captureDownload(html);

  const mesgIndex = html.search(/Mesg:/i);
  if (mesgIndex >= 0) {
    const fragment = html.slice(mesgIndex + "Mesg:".length);
    const message = cleanMessage(fragment);
    const notSigned = /notSigned/i.test(fragment);

    if (/invalid/i.test(message) && message.length < 120) {
      return { ...base, kind: "invalid", message };
    }
    if (/does not exist|not exists|notexists|no record/i.test(message)) {
      return { ...base, kind: "not-found", message };
    }

    let stage: EcStage = "message";
    if (/\bIssued\b/i.test(message)) {
      stage = notSigned ? "issued-not-signed" : "issued";
    } else if (/\bGenerated\b/i.test(message)) {
      stage = "generated";
    } else if (/\b(Submitted|Accepted|Process|Processing|Pending|Ready)\b/i.test(message)) {
      stage = "in-process";
    }

    const ready =
      stage === "generated" || stage === "issued" || downloadPath !== null;
    return {
      ...base,
      stage,
      message:
        stage === "issued-not-signed" && !/issued/i.test(message)
          ? "Certificate Issued"
          : message,
      downloadAvailable: ready && stage !== "issued-not-signed",
      downloadPath,
    };
  }

  // Non-Mesg branch: HTML table (digital EC/CC style result).
  const rows = parseRows(html).map((row) =>
    row.map((cell) => cell.replace(/\bnotSigned\b/g, "").trim())
  );
  const message = cleanMessage(html.replace(/<table[\s\S]*?<\/table>/gi, " "));
  if (rows.length === 0 && /invalid/i.test(text) && text.length < 200) {
    return { ...base, kind: "invalid", message: text };
  }
  const stageText = `${message}\n${rows.flat().join(" ")}`;
  const notSigned = /notSigned/i.test(html);
  let stage: EcStage = "table";
  if (/\bIssued\b/i.test(stageText)) stage = notSigned ? "issued-not-signed" : "issued";
  else if (/\bGenerated\b/i.test(stageText)) stage = "generated";
  else if (/\b(Submitted|Accepted|Process|Processing|Pending)\b/i.test(stageText))
    stage = "in-process";

  return {
    ...base,
    stage,
    message: rows.length > 0 ? "" : message.slice(0, 2000),
    rows,
    downloadAvailable:
      (downloadPath !== null || stage === "generated" || stage === "issued") &&
      stage !== "issued-not-signed",
    downloadPath,
  };
}

/* Path of the original signed EC PDF, exactly as the official
   DownloadEC() builds it. `rest` = transaction id without its first
   letter. A captured same-origin path wins when PEARL gave one. */
export function ecDownloadPath(
  captured: string | null,
  rest: string,
  tok: string
): string {
  if (captured && captured !== "office-copy") {
    // Keep PEARL's path but refresh the session tok if it carries one.
    if (/[?&]tok=/.test(captured)) {
      return captured.replace(/([?&]tok=)[^&]*/i, `$1${encodeURIComponent(tok)}`);
    }
    return captured;
  }
  return `viewofficecopy.php?trans_id=${encodeURIComponent(rest)}&tok=${encodeURIComponent(tok)}`;
}

export function isPdfBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length > 4 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 // F
  );
}
