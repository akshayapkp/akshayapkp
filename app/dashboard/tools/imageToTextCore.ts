/* Image To Text (OCR) pure helpers (unit-testable).
   The OCR engine (tesseract.js worker + core) and the English /
   Malayalam language data are downloaded from a CDN on first use
   and cached by the browser afterwards. Self-hosting was checked
   2026-12-29: node_modules/tesseract.js-core alone is ~44 MB of
   wasm variants and the eng/mal traineddata files are not in the
   repo at all, so bundling them would bloat every deploy for a
   one-time download — instead we warn before first use and fail
   friendly with a retry when the CDN is unreachable. */

export const OCR_FIRST_USE_NOTE =
  "First use downloads the OCR engine and English + Malayalam language data once (a few MB) — " +
  "keep the internet on. After that it is saved in this browser and works faster. " +
  "Your image/PDF itself is read on this computer only.";

export type FriendlyOcrError = { title: string; message: string };

/** Map any OCR/PDF failure to a friendly message. Never returns
    raw error text or JSON for the UI. */
export function friendlyOcrError(error: unknown): FriendlyOcrError {
  const raw =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown })?.message === "string"
        ? String((error as { message: string }).message)
        : String(error ?? "");
  const m = raw.toLowerCase();
  if (
    m.includes("failed to fetch") ||
    m.includes("network") ||
    m.includes("load") && (m.includes("worker") || m.includes("script") || m.includes("wasm") || m.includes("traineddata") || m.includes("language")) ||
    m.includes("traineddata") ||
    m.includes("cdn") ||
    m.includes("importscripts")
  ) {
    return {
      title: "OCR could not start — download failed",
      message:
        "The OCR engine/language data could not be downloaded. Check the internet connection and press Retry. " +
        "(ഇന്റർനെറ്റ് പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കുക.)",
    };
  }
  if (m.includes("pdf") || m.includes("invalid") && m.includes("document")) {
    return {
      title: "This PDF could not be read",
      message: "The file may be damaged or password-protected. Try another PDF, or upload a photo/screenshot of the page.",
    };
  }
  return {
    title: "Text could not be extracted",
    message: "Something went wrong while reading this file. Please press Retry, or try a clearer image/PDF.",
  };
}

/* ------------------------------------------------------------------ */
/* Layout-preserving result model                                      */
/*                                                                     */
/* Every extracted line becomes one block positioned in normalised   */
/* page coordinates (0..1), so the on-screen white page, the print   */
/* CSS and the downloaded PDF all render text only — background      */
/* removed — at the same place/alignment as the original.            */
/* ------------------------------------------------------------------ */

export type BlockAlign = "left" | "center" | "right" | "justify";

export interface LayoutBlock {
  id: string;
  text: string;
  /** Normalised position/size within the page (0..1). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Font height as a fraction of page width (drives cqw sizing). */
  fontRel: number;
  bold: boolean;
  align: BlockAlign;
  confidence?: number;
}

export interface LayoutPage {
  /** Page aspect: width / height of the original page/image. */
  aspect: number;
  blocks: LayoutBlock[];
  source: "text-layer" | "ocr";
  /** Mean OCR confidence 0..100 (OCR pages only). */
  confidence?: number;
  /** Which preprocessing variant produced the accepted result. */
  variant?: string;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

let blockSeq = 0;
const nextId = () => `b${++blockSeq}`;

/** Alignment from where a line sits on the page: centred lines have
    similar margins both sides, right-aligned lines hug the right
    margin with a wide left gap; everything else is left. */
export function detectAlign(x: number, w: number): BlockAlign {
  const leftGap = x;
  const rightGap = 1 - (x + w);
  const centre = x + w / 2;
  if (leftGap > 0.1 && rightGap > 0.1 && Math.abs(centre - 0.5) < 0.06) return "center";
  if (rightGap < 0.13 && leftGap > 0.4) return "right";
  return "left";
}

function makeBlock(
  text: string,
  px: number, py: number, pw: number, ph: number,
  pageW: number, pageH: number,
  bold: boolean,
  confidence?: number,
): LayoutBlock {
  const x = clamp01(px / pageW);
  const w = Math.min(1 - x, Math.max(0.02, pw / pageW));
  return {
    id: nextId(),
    text,
    x,
    y: clamp01(py / pageH),
    w,
    h: Math.max(0.008, ph / pageH),
    fontRel: Math.max(0.008, Math.min(0.09, ph / pageW)),
    bold,
    align: detectAlign(x, w),
    confidence,
  };
}

/* ---- PDF text layer (exact text, no OCR) ---- */

export interface PdfTextItemLike {
  str: string;
  /** pdf.js transform: [a,b,c,d,e,f]; e/f = baseline origin. */
  transform: number[];
  width?: number;
  height?: number;
  fontName?: string;
}

/** Group pdf.js text items into positioned lines. Items on (nearly)
    the same baseline join left-to-right; a wide horizontal gap keeps
    a double space so columns stay visibly separated. */
export function pdfItemsToBlocks(
  items: PdfTextItemLike[],
  pageW: number,
  pageH: number,
  fontNames: Record<string, string> = {},
): LayoutBlock[] {
  const usable = items
    .filter((it) => it.str && it.str.trim())
    .map((it) => {
      const fs = Math.hypot(it.transform[2] || 0, it.transform[3] || 0) || it.height || 12;
      return {
        str: it.str,
        x: it.transform[4] || 0,
        baseline: it.transform[5] || 0,
        w: it.width || it.str.length * fs * 0.55,
        fs,
        bold: /bold|black|heavy/i.test(fontNames[it.fontName || ""] || it.fontName || ""),
      };
    })
    .sort((a, b) => b.baseline - a.baseline || a.x - b.x);

  const lines: (typeof usable)[] = [];
  for (const it of usable) {
    const line = lines.find(
      (l) => Math.abs(l[0].baseline - it.baseline) <= Math.max(2, it.fs * 0.45),
    );
    if (line) line.push(it);
    else lines.push([it]);
  }

  return lines
    .map((line) => {
      const sorted = [...line].sort((a, b) => a.x - b.x);
      let text = "";
      let prevEnd: number | null = null;
      for (const it of sorted) {
        if (prevEnd !== null) {
          const gap = it.x - prevEnd;
          if (gap > it.fs * 1.6) text += "   ";
          // Malayalam glyph runs split with small gaps — only a clear
          // word gap earns a space (real spaces usually ride in str).
          else if (gap > it.fs * 0.34 && !text.endsWith(" ")) text += " ";
        }
        text += it.str;
        prevEnd = it.x + it.w;
      }
      const x = Math.min(...sorted.map((s) => s.x));
      const endX = Math.max(...sorted.map((s) => s.x + s.w));
      const fs = Math.max(...sorted.map((s) => s.fs));
      const baseline = sorted[0].baseline;
      // pdf.js origin is bottom-left; convert to top-left box.
      const top = pageH - baseline - fs;
      return makeBlock(text.trim(), x, top, endX - x, fs * 1.18, pageW, pageH,
        sorted.some((s) => s.bold));
    })
    .filter((b) => b.text)
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

/** A text layer is trusted only when it carries real text — scanned
    PDFs return nothing (or a stray stamp), and some carry a broken
    legacy-encoding layer that is mostly replacement glyphs. */
export function isUsableTextLayer(blocks: LayoutBlock[]): boolean {
  const text = blocks.map((b) => b.text).join(" ");
  const letters = (text.match(/[\p{L}\p{N}]/gu) || []).length;
  if (letters < 12) return false;
  // Broken legacy/subset encodings (common for Malayalam conjuncts in
  // generated PDFs) leak NUL/replacement glyphs: even a few means the
  // layer cannot be trusted as "exact" — OCR reads it better.
  const junk = (text.match(/[�\u0000-\u0008\u000e-\u001f]/g) || []).length;
  return junk < 3 && junk / Math.max(1, text.length) < 0.02;
}

/* ---- Tesseract OCR output ---- */

export interface OcrWordLike {
  text: string;
  confidence?: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  font_name?: string;
}
export interface OcrLineLike {
  text?: string;
  confidence?: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  words?: OcrWordLike[];
}
export interface OcrBlockLike {
  paragraphs?: { lines?: OcrLineLike[] }[];
}

/** Tesseract blocks -> one layout block per recognised line, keeping
    the line's own bounding box. Low-confidence single glyphs (scan
    noise) are dropped so the page is not littered with junk. */
export function tesseractBlocksToLayout(
  blocks: OcrBlockLike[] | null | undefined,
  pageW: number,
  pageH: number,
): LayoutBlock[] {
  const out: LayoutBlock[] = [];
  for (const block of blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const words = (line.words || []).filter(
          (w) => w.text.trim() && (w.confidence ?? 100) >= 25,
        );
        const text = (words.length ? words.map((w) => w.text).join(" ") : line.text || "").trim();
        if (!text) continue;
        // Tiny low-confidence fragments are border/logo noise, not text.
        if (text.length <= 3 && (line.confidence ?? 100) < 45) continue;
        const bb = line.bbox;
        const bold = words.some((w) => /bold/i.test(w.font_name || ""));
        out.push(makeBlock(
          text, bb.x0, bb.y0, bb.x1 - bb.x0, bb.y1 - bb.y0,
          pageW, pageH, bold, line.confidence,
        ));
      }
    }
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Fallback when only flat words are available: cluster by vertical
    overlap into lines. */
export function wordsToLayoutBlocks(
  words: OcrWordLike[],
  pageW: number,
  pageH: number,
): LayoutBlock[] {
  const usable = words
    .filter((w) => w.text.trim() && (w.confidence ?? 100) >= 25)
    .sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  const lines: OcrWordLike[][] = [];
  for (const w of usable) {
    const h = w.bbox.y1 - w.bbox.y0;
    const line = lines.find((l) => {
      const ly0 = Math.min(...l.map((x) => x.bbox.y0));
      const ly1 = Math.max(...l.map((x) => x.bbox.y1));
      const overlap = Math.min(ly1, w.bbox.y1) - Math.max(ly0, w.bbox.y0);
      return overlap > h * 0.45;
    });
    if (line) line.push(w);
    else lines.push([w]);
  }
  return lines
    .map((line) => {
      const s = [...line].sort((a, b) => a.bbox.x0 - b.bbox.x0);
      const x0 = Math.min(...s.map((w) => w.bbox.x0));
      const x1 = Math.max(...s.map((w) => w.bbox.x1));
      const y0 = Math.min(...s.map((w) => w.bbox.y0));
      const y1 = Math.max(...s.map((w) => w.bbox.y1));
      const conf = s.reduce((a, w) => a + (w.confidence ?? 0), 0) / s.length;
      return makeBlock(s.map((w) => w.text).join(" "), x0, y0, x1 - x0, y1 - y0,
        pageW, pageH, s.some((w) => /bold/i.test(w.font_name || "")), conf);
    })
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

/* ---- Scoring / retry decisions ---- */

/** Quality score for comparing OCR attempts: real letters weighted by
    confidence, junk glyphs penalised. Higher is better. */
export function scoreOcrText(text: string, confidence = 0): number {
  const letters = (text.match(/[\p{L}\p{N}]/gu) || []).length;
  const junk = (text.match(/[�|\\~^`_=<>{}[\]]/g) || []).length;
  if (!letters) return 0;
  return letters * (0.35 + Math.min(100, Math.max(0, confidence)) / 100) - junk * 2;
}

/** An OCR attempt is accepted without retry only when it found a
    reasonable amount of text at reasonable confidence. */
export function isUsableOcr(text: string, confidence = 0): boolean {
  const letters = (text.match(/[\p{L}\p{N}]/gu) || []).length;
  return letters >= 12 && confidence >= 55;
}

export const OCR_VARIANTS = [
  { id: "contrast", label: "Clearing the image (contrast)…" },
  { id: "binarize", label: "Trying black & white cleaning…" },
  { id: "sparse", label: "Trying another reading mode…" },
] as const;
export type OcrVariantId = (typeof OCR_VARIANTS)[number]["id"];

/** Honest empty-result error — the tool must never show a silent
    blank page when nothing could be read. */
export function emptyResultError(): FriendlyOcrError {
  return {
    title: "No text could be read from this file",
    message:
      "We tried three ways and still found no readable text. The photo may be too dark, tilted, " +
      "blurry or handwritten. Try a straight, bright, close-up photo — or a clearer PDF. " +
      "(നേരെ, വെളിച്ചത്തിൽ എടുത്ത വ്യക്തമായ ഫോട്ടോ വീണ്ടും ശ്രമിക്കുക.)",
  };
}

/* ---- Text cleanup / plain view ---- */

/** Remove extra spaces: collapse runs, trim line ends, drop blank
    lines beyond one, remove space before punctuation. */
export function cleanSpaces(text: string): string {
  return text
    .replace(/[ \t ]+/g, " ")
    .replace(/ +([,.;:!?%)])/g, "$1")
    .replace(/([(]) +/g, "$1")
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function pagePlainText(page: LayoutPage): string {
  return page.blocks.map((b) => b.text.trim()).filter(Boolean).join("\n");
}

/** Join-all-text view across pages (page markers only when multi-page). */
export function plainTextFromPages(pages: LayoutPage[]): string {
  if (pages.length <= 1) return pages[0] ? pagePlainText(pages[0]) : "";
  return pages
    .map((p, i) => `--- Page ${i + 1} ---\n${pagePlainText(p)}`)
    .join("\n\n");
}

export function countStats(text: string): { chars: number; words: number; lines: number } {
  const trimmed = text.trim();
  return {
    chars: text.length,
    words: trimmed ? trimmed.split(/\s+/).length : 0,
    lines: text ? text.split("\n").length : 0,
  };
}
