/* Lamination & PVC — pure logic core (2026-12-31).
 *
 * One tool combining the 8 akshayaonline.in lamination tools
 * (eAadhaar, Voter ID, Driving Licence, RC Book, MEDiSEP, UHID,
 * Kathir, Misc/PVC), checked with dummy files + cm-grid probe PDFs.
 * Sizes below are the reference tools' measured/stated sizes.
 * Everything here is framework-free so scripts/test-lamination.mjs
 * can test detection, presets, password flow and sheet geometry
 * with dummy data. No customer data, no network, no storage of
 * passwords anywhere in this file.
 */

export type CardTypeId =
  | "aadhaar" | "voter" | "dl" | "rc" | "medisep" | "uhid" | "kathir" | "misc";

export type LayoutKind = "strip" | "single-strip" | "grid";
/** How front/back are taken from the uploaded file, mirroring the
 *  reference tools:
 *  - fixed-front-back: fixed-position extraction on the A4 page
 *    (eAadhaar strip, Voter single page) — no content trim, so
 *    letter text outside the card can never pull the crop open.
 *  - pages: page 1 = front, page 2 = back, card found by trim and
 *    aspect-locked to the printed side size (DL / RC / Misc).
 *  - full-page: the page itself is the card, placed whole and
 *    fitted into the card box (MEDiSEP / UHID / Kathir blind tools).
 *  - single: one side only. */
export type ExtractKind = "pages" | "fixed-front-back" | "full-page" | "single";

/** Crop rectangle as fractions (0..1) of its source page image. */
export interface Rect { x: number; y: number; w: number; h: number }

export interface CardPreset {
  id: CardTypeId;
  label: string;
  /** One side (front or back) print size in mm. sideHmm null = auto (Misc). */
  sideWmm: number;
  sideHmm: number | null;
  layout: LayoutKind;
  extract: ExtractKind;
  /** Sheet placement: left/top margin and gap between card rows, mm. */
  leftMm: number;
  topMm: number;
  gapMm: number;
  /** Portrait source pages are rotated to landscape (Kathir/MEDiSEP). */
  rotatePortrait: boolean;
  /** Reference batch limit per A4 sheet (extra cards paginate). */
  maxPerSheet: number;
  /** PVC JPG: Stretch/Fit choice (DL/RC/eAadhaar only), plain
   *  Stretch (Voter front+back, Misc), single JPG (Kathir), or
   *  no PVC at all (MEDiSEP/UHID) — exactly as the reference. */
  pvc: "stretch-fit" | "stretch" | "single" | "none";
  /** Auto-crop style: content bbox (DL/Misc, stray text kept like
   *  the reference), dense-card band (separate scans), or none —
   *  RC is mandatory manual crop from a large default box. */
  trimMode: "content" | "card" | "none";
  /** Whole-page placement: contain-fit (MEDiSEP/UHID, measured
   *  white bars) or fill the box (Kathir, measured 90x55 exact). */
  fillMode: "contain" | "fill";
  /** Single-page file: back = mirror of front by default. */
  mirrorSinglePage: boolean;
  hint: string;
}

export const A4 = { wMm: 210, hMm: 297 } as const;
/** PVC card JPG: 86x54 mm at 300 dpi. */
export const PVC = { wMm: 86, hMm: 54, wPx: 1016, hPx: 638 } as const;

export const CARD_PRESETS: CardPreset[] = [
  { id: "aadhaar", label: "eAadhaar", sideWmm: 90, sideHmm: 56.3,
    layout: "strip", extract: "fixed-front-back",
    leftMm: 15, topMm: 10, gapMm: 0, rotatePortrait: false, mirrorSinglePage: false,
    maxPerSheet: 5, pvc: "stretch-fit", trimMode: "card", fillMode: "fill",
    hint: "eAadhaar PDF — front and back are taken from the card strip at the bottom of the page. Password = first 4 letters of name + birth year." },
  { id: "voter", label: "Voter ID", sideWmm: 86.3, sideHmm: 54.3,
    layout: "strip", extract: "fixed-front-back",
    leftMm: 18.7, topMm: 5, gapMm: 0, rotatePortrait: false, mirrorSinglePage: false,
    maxPerSheet: 5, pvc: "stretch", trimMode: "card", fillMode: "fill",
    hint: "Voter ID PDF — front and back are taken from the single page." },
  { id: "dl", label: "Driving Licence", sideWmm: 90, sideHmm: 57.1,
    layout: "strip", extract: "pages",
    leftMm: 15, topMm: 5, gapMm: 0, rotatePortrait: false, mirrorSinglePage: true,
    maxPerSheet: 5, pvc: "stretch-fit", trimMode: "content", fillMode: "fill",
    hint: "Licence PDF — page 1 front, page 2 back." },
  { id: "rc", label: "RC Book", sideWmm: 90, sideHmm: 55.9,
    layout: "strip", extract: "pages",
    leftMm: 15, topMm: 5, gapMm: 0, rotatePortrait: false, mirrorSinglePage: false,
    maxPerSheet: 5, pvc: "stretch-fit", trimMode: "none", fillMode: "fill",
    hint: "RC front and back — upload one file, then Add Back for the other side." },
  { id: "medisep", label: "MEDiSEP", sideWmm: 90, sideHmm: 56.5,
    layout: "strip", extract: "full-page",
    leftMm: 15, topMm: 5, gapMm: 0, rotatePortrait: true, mirrorSinglePage: true,
    maxPerSheet: 5, pvc: "none", trimMode: "card", fillMode: "contain",
    hint: "MEDiSEP PDF — page 1 front, page 2 back." },
  { id: "uhid", label: "UHID", sideWmm: 90, sideHmm: 54.4,
    layout: "grid", extract: "full-page",
    leftMm: 15, topMm: 10, gapMm: 0, rotatePortrait: false, mirrorSinglePage: false,
    maxPerSheet: 10, pvc: "none", trimMode: "card", fillMode: "contain",
    hint: "UHID card — single side, 10 cards on one A4 sheet (2 x 5)." },
  { id: "kathir", label: "Kathir", sideWmm: 90, sideHmm: 55,
    layout: "strip", extract: "full-page",
    leftMm: 15, topMm: 5, gapMm: 0, rotatePortrait: true, mirrorSinglePage: true,
    maxPerSheet: 4, pvc: "single", trimMode: "card", fillMode: "fill",
    hint: "Kathir PDF — portrait pages are turned to the printed layout automatically." },
  { id: "misc", label: "Misc / PVC", sideWmm: 90, sideHmm: null,
    layout: "strip", extract: "pages",
    leftMm: 15, topMm: 10, gapMm: 5, rotatePortrait: false, mirrorSinglePage: true,
    maxPerSheet: 4, pvc: "stretch", trimMode: "content", fillMode: "fill",
    hint: "Any ID card — 9 cm wide, height follows the card shape." },
];

export const presetById = (id: CardTypeId): CardPreset =>
  CARD_PRESETS.find((p) => p.id === id) || CARD_PRESETS[CARD_PRESETS.length - 1];

/** Misc height rule (reference, measured output 90x57 mm): 9 cm
 *  wide, natural height kept up to the 5.7 cm cap. */
export function miscSideHeightMm(aspect: number): number {
  if (!isFinite(aspect) || aspect <= 0) return 57;
  return Math.round(Math.min(90 / aspect, 57) * 10) / 10;
}

/** RC manual-crop starting box: large default, staff adjust it
 *  (reference RC has no auto-crop at all). */
export const MANUAL_DEFAULT_CROP: Rect = { x: 0.04, y: 0.04, w: 0.92, h: 0.92 };

export function sideHeightMm(preset: CardPreset, cropAspect: number): number {
  return preset.sideHmm ?? miscSideHeightMm(cropAspect);
}

/** Correct cm label (the reference Misc tool mislabels mm as cm). */
export const cmLabel = (mm: number) => `${(mm / 10).toFixed(2).replace(/0$/, "")} cm`;
export const sizeLabel = (wMm: number, hMm: number) => `${cmLabel(wMm)} × ${cmLabel(hMm)}`;

/* ------------------------------------------------------------------ */
/* Auto-detection                                                      */
/* ------------------------------------------------------------------ */

export interface DetectInput {
  /** Text extracted from the PDF (empty for images / scanned PDFs). */
  text?: string;
  fileName?: string;
  pageCount?: number;
  /** First page width/height ratio, if known. */
  pageAspect?: number;
}

export interface DetectResult {
  type: CardTypeId;
  score: number;
  confidence: "high" | "medium" | "low";
  reason: string;
}

const KEYWORDS: { type: CardTypeId; words: [string, number][] }[] = [
  { type: "aadhaar", words: [
    ["unique identification authority", 10], ["uidai", 8], ["aadhaar", 8],
    ["आधार", 8], ["ആധാർ", 8], ["enrolment no", 4], ["vid :", 3], ["vid:", 3],
  ] },
  { type: "voter", words: [
    ["election commission", 10], ["elector", 7], ["epic", 7],
    ["voter", 6], ["identity card", 2], ["assembly constituency", 5],
  ] },
  { type: "dl", words: [
    ["driving licence", 10], ["driving license", 10], ["sarathi", 7],
    ["licence no", 5], ["dl no", 4], ["motor vehicles", 4],
  ] },
  { type: "rc", words: [
    ["registration certificate", 10], ["certificate of registration", 10],
    ["vehicle class", 6], ["chassis", 5], ["parivahan", 6], ["vahan", 5],
    ["regn. no", 5], ["registration no", 4],
  ] },
  { type: "medisep", words: [
    ["medisep", 10], ["medical insurance scheme", 7],
    ["state employees", 4], ["pensioners", 3],
  ] },
  { type: "uhid", words: [
    ["uhid", 10], ["unique health id", 8], ["health id", 5],
    ["ayushman", 4], ["pm-jay", 4],
  ] },
  { type: "kathir", words: [["kathir", 10]] },
];

const FILE_HINTS: { type: CardTypeId; pattern: RegExp; score: number }[] = [
  { type: "aadhaar", pattern: /aadhaar|adhaar|uidai|e-?aadhaar/i, score: 6 },
  { type: "voter", pattern: /voter|epic|election/i, score: 6 },
  { type: "dl", pattern: /driving|licen[cs]e|(^|[^a-z])dl([^a-z]|$)/i, score: 5 },
  { type: "rc", pattern: /(^|[^a-z])rc([^a-z]|$)|registration|vehicle/i, score: 5 },
  { type: "medisep", pattern: /medisep/i, score: 7 },
  { type: "uhid", pattern: /uhid|udid/i, score: 7 },
  { type: "kathir", pattern: /kathir/i, score: 7 },
];

export function detectCardType(input: DetectInput): DetectResult {
  const text = (input.text || "").toLowerCase();
  const name = input.fileName || "";
  const scores = new Map<CardTypeId, { score: number; reasons: string[] }>();
  const add = (type: CardTypeId, pts: number, why: string) => {
    const cur = scores.get(type) || { score: 0, reasons: [] };
    cur.score += pts; cur.reasons.push(why); scores.set(type, cur);
  };
  for (const { type, words } of KEYWORDS) {
    for (const [word, pts] of words) {
      if (text.includes(word)) add(type, pts, `“${word}” in file`);
    }
  }
  for (const hint of FILE_HINTS) {
    if (hint.pattern.test(name)) add(hint.type, hint.score, "file name");
  }
  // Shape hints only break ties / nudge, never decide alone.
  if (input.pageCount === 1 && input.pageAspect && input.pageAspect < 0.8) {
    // A4 portrait single page with no keywords: often eAadhaar/voter.
    add("aadhaar", 1, "single A4 page");
    add("voter", 1, "single A4 page");
  }
  let best: DetectResult = { type: "misc", score: 0, confidence: "low", reason: "no match — Misc / PVC" };
  for (const [type, { score, reasons }] of scores) {
    if (score > best.score) {
      best = {
        type, score,
        confidence: score >= 8 ? "high" : score >= 4 ? "medium" : "low",
        reason: reasons.slice(0, 2).join(", "),
      };
    }
  }
  if (best.score < 4) {
    return { type: "misc", score: best.score, confidence: "low",
      reason: best.score ? `weak match (${best.reason}) — Misc / PVC` : "no match — Misc / PVC" };
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Custom presets (staff-saved crop settings)                          */
/* ------------------------------------------------------------------ */

export interface CustomPreset {
  id: string;
  name: string;
  /** Words matched against PDF text / file name for auto-apply. */
  keywords: string[];
  /** Base type whose size/layout the preset uses. */
  baseType: CardTypeId;
  frontCrop: Rect | null;
  backCrop: Rect | null;
  border: boolean;
  orientation: "horizontal" | "vertical";
  createdAt: number;
}

export const CUSTOM_PRESET_KEY = "lamination-custom-presets-v1";

const isRect = (r: unknown): r is Rect => {
  if (!r || typeof r !== "object") return false;
  const v = r as Record<string, unknown>;
  return ["x", "y", "w", "h"].every((k) => typeof v[k] === "number" && isFinite(v[k] as number));
};

export function parseCustomPresets(raw: string | null): CustomPreset[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter((p): p is CustomPreset =>
      p && typeof p.id === "string" && typeof p.name === "string" && p.name.trim() !== "" &&
      Array.isArray(p.keywords) &&
      (p.frontCrop === null || isRect(p.frontCrop)) &&
      (p.backCrop === null || isRect(p.backCrop)),
    ).map((p) => ({
      ...p,
      keywords: p.keywords.filter((k: unknown) => typeof k === "string" && k.trim() !== ""),
      baseType: CARD_PRESETS.some((c) => c.id === p.baseType) ? p.baseType : "misc",
      border: Boolean(p.border),
      orientation: p.orientation === "vertical" ? "vertical" : "horizontal",
      createdAt: typeof p.createdAt === "number" ? p.createdAt : 0,
    }));
  } catch {
    return [];
  }
}

export const serializeCustomPresets = (list: CustomPreset[]) => JSON.stringify(list);

/** A saved preset auto-applies when one of its keywords (or its name)
 *  appears in the PDF text or file name. Longest keyword wins so a
 *  specific preset beats a generic one. */
export function matchCustomPreset(
  input: DetectInput, presets: CustomPreset[],
): CustomPreset | null {
  const hay = `${input.text || ""}\n${input.fileName || ""}`.toLowerCase();
  let best: { preset: CustomPreset; len: number } | null = null;
  for (const preset of presets) {
    const words = [preset.name, ...preset.keywords]
      .map((w) => w.trim().toLowerCase()).filter((w) => w.length >= 3);
    for (const word of words) {
      if (hay.includes(word) && (!best || word.length > best.len)) {
        best = { preset, len: word.length };
      }
    }
  }
  return best?.preset || null;
}

export function upsertCustomPreset(list: CustomPreset[], preset: CustomPreset): CustomPreset[] {
  const idx = list.findIndex((p) => p.id === preset.id);
  if (idx < 0) return [...list, preset];
  const next = [...list]; next[idx] = preset; return next;
}

export const removeCustomPreset = (list: CustomPreset[], id: string) =>
  list.filter((p) => p.id !== id);

/* ------------------------------------------------------------------ */
/* Password-protected PDFs                                             */
/* ------------------------------------------------------------------ */

/** File-name stem — staff often rename a protected eAadhaar PDF to
 *  its password (first 4 letters of name + birth year). */
export function fileNameStem(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "").trim();
}

export interface PasswordOpenResult<T> {
  doc: T;
  /** How it opened: no password, file-name password, or typed password. */
  source: "none" | "filename" | "typed";
}

/**
 * Open a possibly password-protected PDF.
 * Order (owner's direction): try with no password, then automatically
 * try the file name as the password; if that is wrong, ask staff to
 * type the password (askPassword receives why: "filename-wrong" when
 * the file-name attempt failed, else "needed") and retry with what
 * they type. Returning null/empty from askPassword cancels.
 * The password is used only for this open call — never stored/logged.
 * isPasswordError decides whether a failure means "wrong password"
 * (pdf.js throws PasswordException) vs a corrupt file.
 */
export async function openWithPasswordFlow<T>(opts: {
  fileName: string;
  open: (password?: string) => Promise<T>;
  isPasswordError: (err: unknown) => boolean;
  askPassword: (why: "filename-wrong" | "needed" | "typed-wrong") => Promise<string | null>;
}): Promise<PasswordOpenResult<T>> {
  try {
    return { doc: await opts.open(undefined), source: "none" };
  } catch (err) {
    if (!opts.isPasswordError(err)) throw err;
  }
  const stem = fileNameStem(opts.fileName);
  let filenameTried = false;
  if (stem.length >= 4) {
    filenameTried = true;
    try {
      return { doc: await opts.open(stem), source: "filename" };
    } catch (err) {
      if (!opts.isPasswordError(err)) throw err;
    }
  }
  let why: "filename-wrong" | "needed" | "typed-wrong" =
    filenameTried ? "filename-wrong" : "needed";
  for (let attempt = 0; attempt < 5; attempt++) {
    const typed = await opts.askPassword(why);
    if (!typed) throw new Error("password-cancelled");
    try {
      return { doc: await opts.open(typed), source: "typed" };
    } catch (err) {
      if (!opts.isPasswordError(err)) throw err;
      why = "typed-wrong";
    }
  }
  throw new Error("password-cancelled");
}

/** pdf.js password errors: name PasswordException, code 1/2. */
export function isPdfPasswordError(err: unknown): boolean {
  const e = err as { name?: string; code?: number; message?: string } | null;
  if (!e) return false;
  return e.name === "PasswordException" ||
    /password/i.test(String(e.message || ""));
}

/* ------------------------------------------------------------------ */
/* Crop rectangles                                                     */
/* ------------------------------------------------------------------ */

export const FULL_RECT: Rect = { x: 0, y: 0, w: 1, h: 1 };

export function clampRect(r: Rect): Rect {
  const w = Math.min(1, Math.max(0.02, r.w));
  const h = Math.min(1, Math.max(0.02, r.h));
  return {
    w, h,
    x: Math.min(1 - w, Math.max(0, r.x)),
    y: Math.min(1 - h, Math.max(0, r.y)),
  };
}

/** Fixed extraction positions on an A4 page (210x297 mm), recovered
 *  from the cm-grid probe outputs of the reference tools
 *  (lamination-assist-check/probe): the 1 cm / 5 cm grid lines in
 *  each output strip pin the source region the reference tool cuts.
 *  eAadhaar: strip x 17..194 mm, y 215..275 mm, split at the centre
 *  fold (front left, back right). Voter: front x 11..97 mm, back
 *  x 116..202 mm, both y 34..89 mm. Fixed cuts like the reference —
 *  letter text / instructions elsewhere on the page can never pull
 *  the crop open the way content-trim did (preview bug 2026-12-31:
 *  front/back not setting, voter crop stretched to ~94 mm tall). */
export const FIXED_A4_RECTS_MM: Partial<Record<CardTypeId,
  { front: { x: number; y: number; w: number; h: number };
    back: { x: number; y: number; w: number; h: number } }>> = {
  aadhaar: {
    front: { x: 17, y: 215, w: 88.5, h: 60 },
    back: { x: 105.5, y: 215, w: 88.5, h: 60 },
  },
  voter: {
    front: { x: 11, y: 34, w: 86, h: 55 },
    back: { x: 116, y: 34, w: 86, h: 55 },
  },
};

const mmRectToFractions = (r: { x: number; y: number; w: number; h: number }): Rect => ({
  x: r.x / A4.wMm, y: r.y / A4.hMm, w: r.w / A4.wMm, h: r.h / A4.hMm,
});

export interface ExtractPlan {
  front: Rect;
  back: Rect | null;
  /** True = use the rect exactly as-is (fixed reference cut or whole
   *  page). False = starting region for trim + aspect-lock. */
  fixed: boolean;
}

/** Extraction regions per type. `pageAspect` is page width/height of
 *  the uploaded first page: an A4 portrait page (aspect ~0.71) gets
 *  the reference fixed cuts; a wide strip image (already-cropped
 *  front+back scan) is split into left/right halves; anything else
 *  falls back to a trim region. Staff can always re-crop by hand,
 *  and a saved custom preset overrides these rects. */
export function extractRects(
  preset: CardPreset, pageAspect?: number,
): ExtractPlan {
  if (preset.extract === "fixed-front-back") {
    const fixed = FIXED_A4_RECTS_MM[preset.id];
    const isA4Portrait = pageAspect !== undefined &&
      pageAspect > 0.62 && pageAspect < 0.85;
    if (fixed && (isA4Portrait || pageAspect === undefined)) {
      return {
        front: mmRectToFractions(fixed.front),
        back: mmRectToFractions(fixed.back),
        fixed: true,
      };
    }
    if (pageAspect !== undefined && pageAspect > 1.8) {
      // Already a front+back strip image: left half front, right back.
      return {
        front: { x: 0, y: 0, w: 0.5, h: 1 },
        back: { x: 0.5, y: 0, w: 0.5, h: 1 },
        fixed: true,
      };
    }
    // Unknown page shape: trim inside the half where the card sits.
    if (preset.id === "aadhaar") {
      return {
        front: { x: 0.02, y: 0.66, w: 0.47, h: 0.32 },
        back: { x: 0.51, y: 0.66, w: 0.47, h: 0.32 },
        fixed: false,
      };
    }
    return {
      front: { x: 0.02, y: 0.02, w: 0.47, h: 0.5 },
      back: { x: 0.51, y: 0.02, w: 0.47, h: 0.5 },
      fixed: false,
    };
  }
  if (preset.extract === "full-page") {
    return { front: { ...FULL_RECT }, back: { ...FULL_RECT }, fixed: true };
  }
  return { front: { ...FULL_RECT }, back: { ...FULL_RECT }, fixed: false };
}

/** Pixel aspect (w/h) a crop must have so it fills the printed side
 *  box without distortion. Kathir portrait pages are rotated 90°,
 *  so their crop aspect is the inverse. Misc has no fixed height:
 *  the front keeps its natural aspect and the back locks to it. */
export function cropAspectForPreset(
  preset: CardPreset, pageAspect: number, frontAspect?: number,
): number | null {
  if (preset.sideHmm === null) return frontAspect ?? null;
  const sideAspect = preset.sideWmm / preset.sideHmm;
  return preset.rotatePortrait && pageAspect < 1
    ? 1 / sideAspect
    : sideAspect;
}

/** Grow/shrink a crop rect (page fractions) to an exact pixel aspect
 *  around its centre, staying inside the page. Front and back crops
 *  locked to the same aspect set identically in the fitted pair —
 *  independent content-trim aspects stretched differently per side
 *  was the other half of the preview mis-set. */
export function expandRectToAspect(
  rect: Rect, targetAspect: number, pageAspect: number,
): Rect {
  if (!isFinite(targetAspect) || targetAspect <= 0 ||
      !isFinite(pageAspect) || pageAspect <= 0) return clampRect(rect);
  // Crop pixel aspect = (w * pageW) / (h * pageH) = (w/h) * pageAspect.
  const targetRatio = targetAspect / pageAspect; // required w/h in fractions
  let { x, y, w, h } = rect;
  const cx = x + w / 2, cy = y + h / 2;
  if (w / h < targetRatio) w = h * targetRatio;
  else h = w / targetRatio;
  if (w > 1) { w = 1; h = w / targetRatio; }
  if (h > 1) { h = 1; w = h * targetRatio; }
  x = Math.min(1 - w, Math.max(0, cx - w / 2));
  y = Math.min(1 - h, Math.max(0, cy - h / 2));
  return clampRect({ x, y, w, h });
}

/** Content-edge trim: bounding box of non-near-white pixels inside
 *  `region` of an RGBA buffer, returned as page fractions.
 *  Returns the region unchanged when nothing is found. */
export function trimToContent(
  rgba: Uint8ClampedArray | number[], width: number, height: number,
  region: Rect = FULL_RECT, threshold = 242,
): Rect {
  const x0 = Math.floor(region.x * width), x1 = Math.ceil((region.x + region.w) * width);
  const y0 = Math.floor(region.y * height), y1 = Math.ceil((region.y + region.h) * height);
  let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  // Sample every 2nd pixel: plenty for a card edge, 4x faster.
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * width + x) * 4;
      if (rgba[i] < threshold || rgba[i + 1] < threshold || rgba[i + 2] < threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return clampRect(region);
  // Small pad so a light card border is not shaved off.
  const padX = width * 0.004, padY = height * 0.004;
  return clampRect({
    x: (minX - padX) / width,
    y: (minY - padY) / height,
    w: (maxX - minX + padX * 2) / width,
    h: (maxY - minY + padY * 2) / height,
  });
}

/** Find the card rectangle inside a region, ignoring stray letter
 *  text outside it. A printed card is a dense block (background,
 *  photo, header) while letter text is sparse lines, so the largest
 *  band of dense rows/columns is the card. The band is accepted
 *  only when its shape is card-like (aspect within 30% of target,
 *  when given); otherwise this falls back to the plain content
 *  bounding box. The result is aspect-locked by the caller. */
export function trimToCard(
  rgba: Uint8ClampedArray | number[], width: number, height: number,
  region: Rect = FULL_RECT, targetAspect?: number, threshold = 242,
): Rect {
  const x0 = Math.floor(region.x * width), x1 = Math.ceil((region.x + region.w) * width);
  const y0 = Math.floor(region.y * height), y1 = Math.ceil((region.y + region.h) * height);
  const dark = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return rgba[i] < threshold || rgba[i + 1] < threshold || rgba[i + 2] < threshold;
  };
  // Coverage of dense rows in [xa,xb) and dense cols in [ya,yb),
  // sampled every 2nd pixel.
  const rowCoverage = (xa: number, xb: number) => {
    const cov = new Float32Array(Math.max(1, y1 - y0));
    let samples = 0;
    for (let x = xa; x < xb; x += 2) samples++;
    for (let y = y0; y < y1; y += 2)
      for (let x = xa; x < xb; x += 2)
        if (dark(x, y)) cov[y - y0]++;
    for (let i = 0; i < cov.length; i++) cov[i] /= Math.max(1, samples);
    return cov;
  };
  const colCoverage = (ya: number, yb: number) => {
    const cov = new Float32Array(Math.max(1, x1 - x0));
    let samples = 0;
    for (let y = ya; y < yb; y += 2) samples++;
    for (let y = ya; y < yb; y += 2)
      for (let x = x0; x < x1; x += 2)
        if (dark(x, y)) cov[x - x0]++;
    for (let i = 0; i < cov.length; i++) cov[i] /= Math.max(1, samples);
    return cov;
  };
  const largestBand = (cov: Float32Array, minCov: number) => {
    let best: [number, number] | null = null;
    let start = -1;
    for (let i = 0; i <= cov.length; i++) {
      const dense = i < cov.length && cov[i] > minCov;
      if (dense && start < 0) start = i;
      if (!dense && start >= 0) {
        let gap = 0;
        while (i + gap < cov.length && cov[i + gap] <= minCov &&
               gap < cov.length * 0.03) gap++;
        if (i + gap < cov.length && cov[i + gap] > minCov) { i += gap - 1; continue; }
        if (!best || i - start > best[1] - best[0]) best = [start, i];
        start = -1;
      }
    }
    return best;
  };
  // Pass 1: dense row band (the card), then dense cols inside it.
  // Pass 2 (tall cards): dense col band, then dense rows inside it.
  const tryBand = (rows: [number, number] | null, cols: [number, number] | null) => {
    if (!rows || !cols) return null;
    const band: Rect = {
      x: (x0 + cols[0]) / width,
      y: (y0 + rows[0]) / height,
      w: (cols[1] - cols[0]) / width,
      h: (rows[1] - rows[0]) / height,
    };
    const bandAspect = (band.w * width) / Math.max(1, band.h * height);
    const shapeOk = targetAspect === undefined ||
      Math.abs(bandAspect - targetAspect) / targetAspect < 0.3;
    if (!shapeOk || band.w >= region.w * 0.98 && band.h >= region.h * 0.98) {
      return null;
    }
    const padX = width * 0.004, padY = height * 0.004;
    return clampRect({
      x: band.x - padX / width, y: band.y - padY / height,
      w: band.w + (padX * 2) / width, h: band.h + (padY * 2) / height,
    });
  };
  const rowsFirst = largestBand(rowCoverage(x0, x1), 0.3);
  if (rowsFirst) {
    const cols = largestBand(
      colCoverage(y0 + rowsFirst[0], y0 + rowsFirst[1]), 0.3);
    const hit = tryBand(rowsFirst, cols);
    if (hit) return hit;
  }
  const colsFirst = largestBand(colCoverage(y0, y1), 0.3);
  if (colsFirst) {
    const rows = largestBand(
      rowCoverage(x0 + colsFirst[0], x0 + colsFirst[1]), 0.3);
    const hit = tryBand(rows, colsFirst);
    if (hit) return hit;
  }
  return trimToContent(rgba, width, height, region, threshold);
}

/* ------------------------------------------------------------------ */
/* Sheet layout (exact mm, preview = print)                            */
/* ------------------------------------------------------------------ */

export interface MmPoint { x: number; y: number }

export interface LayoutCard {
  id: string;
  preset: CardPreset;
  /** Cropped front aspect (w/h) — drives Misc auto height. */
  frontAspect: number;
  hasBack: boolean;
  orientation: "horizontal" | "vertical";
  /** Staff drag offset on the sheet, mm from the auto position.
   *  Front+back move together as one fitted pair, so the centre
   *  fold join never opens up while positioning. */
  offsetMm?: MmPoint;
}

export interface Placement {
  cardId: string;
  side: "front" | "back" | "strip";
  sheet: number;
  xMm: number; yMm: number; wMm: number; hMm: number;
  /** Rotation to apply when drawing, degrees clockwise. */
  rotateDeg: 0 | 90 | -90;
}

const BOTTOM_MARGIN_MM = 5;

/** Lay cards onto A4 sheets. Strip cards stack top-to-bottom and
 *  paginate onto more sheets (no hard stop); UHID fills a 2x5 grid;
 *  eAadhaar places its 180 mm strip. Mixed types share sheets in
 *  upload order, each row using its own type's height/gap. */
export function layoutSheets(cards: LayoutCard[]): { placements: Placement[]; sheetCount: number } {
  const placements: Placement[] = [];
  let sheet = 0;
  let y = -1; // next row top on current sheet; -1 = fresh sheet
  let gridCol = 0, gridRow = 0, gridSheetStartY = 0;
  const sheetCounts = new Map<CardTypeId, number>();

  const newSheet = () => {
    sheet++; y = -1; gridCol = 0; gridRow = 0; sheetCounts.clear();
  };

  const applyOffset = (card: LayoutCard, start: number) => {
    const off = card.offsetMm;
    if (!off || (!off.x && !off.y)) return;
    for (let i = start; i < placements.length; i++) {
      placements[i] = { ...placements[i],
        xMm: placements[i].xMm + off.x, yMm: placements[i].yMm + off.y };
    }
  };

  for (const card of cards) {
    const start = placements.length;
    const p = card.preset;
    // Reference batch limit per sheet (DL/RC/MEDiSEP/eAadhaar/Voter
    // 5, Kathir/Misc 4, UHID 10): extra cards go to the next sheet.
    if ((sheetCounts.get(p.id) || 0) >= p.maxPerSheet) newSheet();
    sheetCounts.set(p.id, (sheetCounts.get(p.id) || 0) + 1);
    if (p.layout === "grid") {
      if (y === -1) { y = p.topMm; gridSheetStartY = y; }
      // A grid block needs its own rows; if a strip row is mid-sheet
      // the grid simply continues below it in 2 columns.
      if (gridRow >= 5) { newSheet(); y = p.topMm; gridSheetStartY = y; }
      const h = p.sideHmm ?? 54.4;
      const gy = gridSheetStartY + gridRow * (h + p.gapMm);
      if (gy + h > A4.hMm - BOTTOM_MARGIN_MM && gridRow > 0) {
        newSheet(); y = p.topMm; gridSheetStartY = y;
      }
      placements.push({
        cardId: card.id, side: "front", sheet,
        xMm: p.leftMm + gridCol * p.sideWmm,
        yMm: gridSheetStartY + gridRow * (h + p.gapMm),
        wMm: p.sideWmm, hMm: h, rotateDeg: 0,
      });
      gridCol++;
      if (gridCol >= 2) { gridCol = 0; gridRow++; }
      y = gridSheetStartY + (gridRow + (gridCol ? 1 : 0)) * (h + p.gapMm);
      applyOffset(card, start);
      continue;
    }

    gridCol = 0; gridRow = 0;
    const sideH = sideHeightMm(p, card.frontAspect);
    const vertical = card.orientation === "vertical" && p.layout === "strip";
    // Vertical: each half is rotated 90°, front/back toward each
    // other for folding (reference Misc behaviour).
    const rowH = vertical ? p.sideWmm : sideH;
    const rowW = p.layout === "single-strip" ? p.sideWmm * 2
      : vertical ? sideH * (card.hasBack ? 2 : 1)
      : p.sideWmm * (card.hasBack ? 2 : 1);
    if (y === -1) y = p.topMm;
    if (y + rowH > A4.hMm - BOTTOM_MARGIN_MM && y > p.topMm) {
      newSheet(); y = p.topMm;
    }
    const x = Math.max(5, (A4.wMm - rowW) / 2);
    if (p.layout === "single-strip") {
      placements.push({ cardId: card.id, side: "strip", sheet, xMm: x, yMm: y,
        wMm: rowW, hMm: sideH, rotateDeg: 0 });
    } else if (vertical) {
      placements.push({ cardId: card.id, side: "front", sheet, xMm: x, yMm: y,
        wMm: sideH, hMm: p.sideWmm, rotateDeg: -90 });
      if (card.hasBack) {
        placements.push({ cardId: card.id, side: "back", sheet, xMm: x + sideH, yMm: y,
          wMm: sideH, hMm: p.sideWmm, rotateDeg: 90 });
      }
    } else {
      placements.push({ cardId: card.id, side: "front", sheet, xMm: x, yMm: y,
        wMm: p.sideWmm, hMm: sideH, rotateDeg: 0 });
      if (card.hasBack) {
        placements.push({ cardId: card.id, side: "back", sheet, xMm: x + p.sideWmm, yMm: y,
          wMm: p.sideWmm, hMm: sideH, rotateDeg: 0 });
      }
    }
    y += rowH + p.gapMm;
    applyOffset(card, start);
  }
  return { placements, sheetCount: cards.length ? sheet + 1 : 0 };
}

/** PVC JPG draw rectangle: Stretch fills 1016x638; Fit keeps shape
 *  centred on white. */
export function pvcDrawRect(srcW: number, srcH: number, mode: "stretch" | "fit") {
  if (mode === "stretch" || srcW <= 0 || srcH <= 0) {
    return { dx: 0, dy: 0, dw: PVC.wPx, dh: PVC.hPx };
  }
  const scale = Math.min(PVC.wPx / srcW, PVC.hPx / srcH);
  const dw = Math.round(srcW * scale), dh = Math.round(srcH * scale);
  return { dx: Math.round((PVC.wPx - dw) / 2), dy: Math.round((PVC.hPx - dh) / 2), dw, dh };
}

/* ------------------------------------------------------------------ */
/* Mouse positioning, centre fold line, cut marks                      */
/* ------------------------------------------------------------------ */

/** Snap a drag offset back to the auto (centred) position when staff
 *  drag close to it, Photoshop-guide style. Threshold in mm. */
export function snapOffsetMm(offset: MmPoint, thresholdMm = 1.5): MmPoint {
  return {
    x: Math.abs(offset.x) <= thresholdMm ? 0 : offset.x,
    y: Math.abs(offset.y) <= thresholdMm ? 0 : offset.y,
  };
}

/** Keep a dragged card pair fully on the A4 sheet. `base` is the
 *  pair's bounding box at offset 0. */
export function clampOffsetMm(
  offset: MmPoint,
  base: { xMm: number; yMm: number; wMm: number; hMm: number },
): MmPoint {
  return {
    x: Math.min(A4.wMm - base.xMm - base.wMm, Math.max(-base.xMm, offset.x)),
    y: Math.min(A4.hMm - base.yMm - base.hMm, Math.max(-base.yMm, offset.y)),
  };
}

export interface CardBox {
  cardId: string; sheet: number;
  xMm: number; yMm: number; wMm: number; hMm: number;
  sides: Placement["side"][];
}

/** One bounding box per card per sheet (front+back pair = one box,
 *  so the border is a single rectangle around the fitted pair). */
export function cardBoxes(placements: Placement[]): CardBox[] {
  const map = new Map<string, CardBox>();
  for (const pl of placements) {
    const key = `${pl.cardId}:${pl.sheet}`;
    const box = map.get(key);
    if (!box) {
      map.set(key, { cardId: pl.cardId, sheet: pl.sheet,
        xMm: pl.xMm, yMm: pl.yMm, wMm: pl.wMm, hMm: pl.hMm, sides: [pl.side] });
    } else {
      const x2 = Math.max(box.xMm + box.wMm, pl.xMm + pl.wMm);
      const y2 = Math.max(box.yMm + box.hMm, pl.yMm + pl.hMm);
      box.xMm = Math.min(box.xMm, pl.xMm);
      box.yMm = Math.min(box.yMm, pl.yMm);
      box.wMm = x2 - box.xMm; box.hMm = y2 - box.yMm;
      box.sides.push(pl.side);
    }
  }
  return [...map.values()];
}

export interface FoldLine {
  cardId: string; sheet: number;
  /** Vertical line at xMm, from yMm, lengthMm tall. */
  xMm: number; yMm: number; lengthMm: number;
}

/** The single centre fold line between front and back (fold here,
 *  then laminate). One line per fitted pair: at the front/back join,
 *  or the middle of an eAadhaar combined strip. Single-side cards
 *  (UHID grid, front-only) get no fold line. The line follows the
 *  pair when staff drag it, since it is derived from placements. */
export function foldLines(placements: Placement[]): FoldLine[] {
  const lines: FoldLine[] = [];
  const byCard = new Map<string, Placement[]>();
  for (const pl of placements) {
    const key = `${pl.cardId}:${pl.sheet}`;
    byCard.set(key, [...(byCard.get(key) || []), pl]);
  }
  for (const group of byCard.values()) {
    const strip = group.find((p) => p.side === "strip");
    if (strip) {
      lines.push({ cardId: strip.cardId, sheet: strip.sheet,
        xMm: strip.xMm + strip.wMm / 2, yMm: strip.yMm, lengthMm: strip.hMm });
      continue;
    }
    const front = group.find((p) => p.side === "front");
    const back = group.find((p) => p.side === "back");
    if (front && back) {
      lines.push({ cardId: front.cardId, sheet: front.sheet,
        xMm: front.xMm + front.wMm,
        yMm: Math.min(front.yMm, back.yMm),
        lengthMm: Math.max(front.hMm, back.hMm) });
    }
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/* Separate Front / Back upload (scanned sides as two files)           */
/* ------------------------------------------------------------------ */

export type SideName = "front" | "back";

export interface SeparateSideInfo {
  fileName: string;
  kind: "pdf" | "image";
  pageCount: number;
}

/** Front/back pairing state for one card made from two separate
 *  files (e.g. scanned JPEG front + scanned JPEG back). A single
 *  PDF keeps the automatic front+back extraction instead. */
export interface SeparatePair {
  front: SeparateSideInfo | null;
  back: SeparateSideInfo | null;
}

export const emptySeparatePair = (): SeparatePair => ({ front: null, back: null });

export function sideFileKind(fileName: string, mimeType = ""): "pdf" | "image" {
  return /\.pdf$/i.test(fileName) || mimeType === "application/pdf"
    ? "pdf" : "image";
}

/** Add or replace one side of a separate pair (image+image,
 *  PDF front + image back, etc. all pair the same way). */
export function setSeparateSide(
  pair: SeparatePair, side: SideName, info: SeparateSideInfo,
): SeparatePair {
  return { ...pair, [side]: info };
}

/** Remove one side. Removing the front promotes the back to front
 *  (the card still has one side, awaiting a new back); removing the
 *  back leaves a front-only card (back optional / blank / mirror). */
export function removeSeparateSide(pair: SeparatePair, side: SideName): SeparatePair {
  if (side === "back") return { ...pair, back: null };
  return { front: pair.back, back: null };
}

export function separatePairStatus(
  pair: SeparatePair,
): "empty" | "front-only" | "back-only" | "paired" {
  if (pair.front && pair.back) return "paired";
  if (pair.front) return "front-only";
  if (pair.back) return "back-only";
  return "empty";
}

/** Layout preset for a card built from separate front/back files:
 *  always a fitted front+back strip pair (fold line between), even
 *  for types whose single-file layout is a combined strip (eAadhaar)
 *  or a grid (UHID) — the side size stays the type's own size. */
export function separateLayoutPreset(preset: CardPreset): CardPreset {
  return preset.layout === "strip"
    ? preset
    : { ...preset, layout: "strip", extract: "pages" };
}

export interface CutSegment {
  cardId: string; sheet: number;
  x1Mm: number; y1Mm: number; x2Mm: number; y2Mm: number;
}

/** Light cutting marks: short ticks just outside each corner of a
 *  card pair's box, standard crop-mark style. Gap keeps them off the
 *  card itself; segments are clipped to the sheet. Drawn thin and
 *  light grey by the UI/print so they guide the cutter without
 *  marking the laminated card. */
export function cutMarkSegments(
  placements: Placement[], gapMm = 1.5, lengthMm = 4,
): CutSegment[] {
  const segments: CutSegment[] = [];
  const push = (box: CardBox, x1: number, y1: number, x2: number, y2: number) => {
    const cx1 = Math.max(0, Math.min(A4.wMm, x1)), cx2 = Math.max(0, Math.min(A4.wMm, x2));
    const cy1 = Math.max(0, Math.min(A4.hMm, y1)), cy2 = Math.max(0, Math.min(A4.hMm, y2));
    if (Math.abs(cx2 - cx1) + Math.abs(cy2 - cy1) < 0.5) return;
    segments.push({ cardId: box.cardId, sheet: box.sheet,
      x1Mm: cx1, y1Mm: cy1, x2Mm: cx2, y2Mm: cy2 });
  };
  for (const box of cardBoxes(placements)) {
    const x = box.xMm, y = box.yMm, x2 = x + box.wMm, y2 = y + box.hMm;
    const g = gapMm, l = lengthMm;
    // top-left, top-right, bottom-left, bottom-right corners
    push(box, x - g - l, y, x - g, y);       push(box, x, y - g - l, x, y - g);
    push(box, x2 + g, y, x2 + g + l, y);    push(box, x2, y - g - l, x2, y - g);
    push(box, x - g - l, y2, x - g, y2);    push(box, x, y2 + g, x, y2 + g + l);
    push(box, x2 + g, y2, x2 + g + l, y2);  push(box, x2, y2 + g, x2, y2 + g + l);
  }
  return segments;
}

/* ---------- A4 sheet preview zoom (view-only) ----------
 * Zoom/pan only change how the sheet is shown on screen; print/PDF
 * placement in mm never reads these values. Zoom 1 = whole A4 sheet
 * fitted into the preview panel. */
export const PREVIEW_ZOOM_MIN = 0.5;
export const PREVIEW_ZOOM_MAX = 4;
export const PREVIEW_ZOOM_STEP = 1.25;

export function clampPreviewZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(PREVIEW_ZOOM_MAX, Math.max(PREVIEW_ZOOM_MIN, zoom));
}

/** One +/- button press (or keyboard step) from the current zoom. */
export function stepPreviewZoom(zoom: number, dir: 1 | -1): number {
  const next = dir > 0 ? zoom * PREVIEW_ZOOM_STEP : zoom / PREVIEW_ZOOM_STEP;
  // Snap back to exact fit when a step lands near it, so staff can
  // always return to a clean whole-sheet view.
  if (Math.abs(next - 1) < 0.06) return 1;
  return clampPreviewZoom(Math.round(next * 100) / 100);
}

/** Largest A4 sheet (px) that fits a preview panel, keeping the
 *  210:297 proportion. Uses the panel's real measured size so the
 *  default view fills the available height AND width. */
export function fitSheetPx(panelW: number, panelH: number): { w: number; h: number } {
  const w = Math.max(0, Math.min(panelW, (panelH * A4.wMm) / A4.hMm));
  return { w, h: (w * A4.hMm) / A4.wMm };
}

/** Keep the zoomed sheet reachable: pan (px from panel centre) is
 *  clamped so at least `keepPx` of sheet always stays in view. */
export function clampPreviewPan(
  pan: { x: number; y: number },
  zoom: number,
  sheet: { w: number; h: number },
  panel: { w: number; h: number },
  keepPx = 80,
): { x: number; y: number } {
  const maxX = Math.max(0, (zoom * sheet.w) / 2 + panel.w / 2 - keepPx);
  const maxY = Math.max(0, (zoom * sheet.h) / 2 + panel.h / 2 - keepPx);
  return {
    x: Math.min(maxX, Math.max(-maxX, pan.x)),
    y: Math.min(maxY, Math.max(-maxY, pan.y)),
  };
}

/** Zoom keeping the sheet point under the cursor fixed on screen.
 *  Cursor/pan are px relative to the panel centre. */
export function zoomAtPoint(
  zoom: number,
  pan: { x: number; y: number },
  nextZoom: number,
  cursor: { x: number; y: number },
): { zoom: number; pan: { x: number; y: number } } {
  const z = clampPreviewZoom(nextZoom);
  if (z === 1) return { zoom: 1, pan: { x: 0, y: 0 } };
  const ratio = z / zoom;
  return {
    zoom: z,
    pan: {
      x: cursor.x - (cursor.x - pan.x) * ratio,
      y: cursor.y - (cursor.y - pan.y) * ratio,
    },
  };
}
