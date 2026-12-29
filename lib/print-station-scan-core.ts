/* Pure logic for the Print Station in-site document scanner.
   No DOM, no React — unit-tested by scripts/test-print-station-scan.mjs.
   The scanner runs entirely on the customer's phone; only the finished
   PDF/image enters the existing Print Station submit flow (which uploads
   to the admin-connected Google Drive). Nothing here talks to a network. */

export type ScanPoint = { x: number; y: number };
export type ScanMode = "a4" | "id";

/** True A4 in PDF points (210 x 297 mm). */
export const A4_PAGE_PT = { width: 595.28, height: 841.89 } as const;
/** Long/short side ratio of an A4 sheet. */
export const A4_ASPECT = 297 / 210; // ≈ 1.414
/** Standard ID card (CR80) 85.6 x 54 mm. */
export const ID_CARD_ASPECT = 85.6 / 54; // ≈ 1.585

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/* ------------------------------------------------------------------ */
/* object-cover coordinate mapping                                     */
/*                                                                     */
/* The live <video> fills its box with object-fit: cover, so part of  */
/* the frame is cropped away. A point in video pixels lands at        */
/* (offset + point * scale) in box pixels, where scale covers the     */
/* box and offsets are <= 0 on the cropped axis. The overlay quad     */
/* must use exactly this transform or the outline drifts off the      */
/* document edges.                                                     */
/* ------------------------------------------------------------------ */

export type CoverTransform = {
  scale: number;
  offsetX: number;
  offsetY: number;
  drawnWidth: number;
  drawnHeight: number;
};

export function coverTransform(
  videoWidth: number,
  videoHeight: number,
  boxWidth: number,
  boxHeight: number,
): CoverTransform {
  const scale = Math.max(boxWidth / videoWidth, boxHeight / videoHeight);
  const drawnWidth = videoWidth * scale;
  const drawnHeight = videoHeight * scale;
  return {
    scale,
    offsetX: (boxWidth - drawnWidth) / 2,
    offsetY: (boxHeight - drawnHeight) / 2,
    drawnWidth,
    drawnHeight,
  };
}

/** Video-pixel point -> box-pixel point (for the overlay). */
export function mapVideoPointToBox(
  point: ScanPoint,
  videoWidth: number,
  videoHeight: number,
  boxWidth: number,
  boxHeight: number,
): ScanPoint {
  const t = coverTransform(videoWidth, videoHeight, boxWidth, boxHeight);
  return {
    x: t.offsetX + point.x * t.scale,
    y: t.offsetY + point.y * t.scale,
  };
}

/** Box-pixel point -> video-pixel point (inverse, e.g. guide frame). */
export function mapBoxPointToVideo(
  point: ScanPoint,
  videoWidth: number,
  videoHeight: number,
  boxWidth: number,
  boxHeight: number,
): ScanPoint {
  const t = coverTransform(videoWidth, videoHeight, boxWidth, boxHeight);
  return {
    x: (point.x - t.offsetX) / t.scale,
    y: (point.y - t.offsetY) / t.scale,
  };
}

/* ------------------------------------------------------------------ */
/* Quad smoothing + stability (auto-capture decision)                  */
/* ------------------------------------------------------------------ */

/** Exponential smoothing so the outline does not jitter frame to frame.
    Corners are normalised (0..1) TL, TR, BR, BL. */
export function smoothQuad(
  previous: ScanPoint[] | null,
  next: ScanPoint[],
  alpha = 0.45,
): ScanPoint[] {
  if (!previous || previous.length !== 4) return next.map((p) => ({ ...p }));
  return next.map((p, i) => ({
    x: previous[i].x + (p.x - previous[i].x) * alpha,
    y: previous[i].y + (p.y - previous[i].y) * alpha,
  }));
}

/** Largest corner movement between two normalised quads, as a fraction
    of the frame diagonal. */
export function quadMovement(a: ScanPoint[], b: ScanPoint[]): number {
  let max = 0;
  for (let i = 0; i < 4; i++) {
    const d = Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y) / Math.SQRT2;
    if (d > max) max = d;
  }
  return max;
}

export type StabilityUpdate = {
  /** 0..1 progress towards auto-capture. */
  progress: number;
  shouldCapture: boolean;
  /** True while a believable quad is being tracked. */
  tracking: boolean;
};

/** Auto-capture fires only when a confident quad stays almost still for
    holdMs. Any real movement, a lost quad, or low confidence restarts
    the clock, so a passing hand or a shifting page never captures. */
export class StabilityTracker {
  private anchor: ScanPoint[] | null = null;
  private since = 0;

  private holdMs: number;
  private maxMovement: number;
  private minConfidence: number;

  constructor(holdMs = 900, maxMovement = 0.012, minConfidence = 0.6) {
    this.holdMs = holdMs;
    this.maxMovement = maxMovement;
    this.minConfidence = minConfidence;
  }

  reset() {
    this.anchor = null;
    this.since = 0;
  }

  update(
    quad: ScanPoint[] | null,
    confidence: number,
    now: number,
  ): StabilityUpdate {
    if (!quad || quad.length !== 4 || confidence < this.minConfidence) {
      this.reset();
      return { progress: 0, shouldCapture: false, tracking: false };
    }
    if (!this.anchor || quadMovement(this.anchor, quad) > this.maxMovement) {
      this.anchor = quad.map((p) => ({ ...p }));
      this.since = now;
      return { progress: 0, shouldCapture: false, tracking: true };
    }
    const progress = Math.min(1, (now - this.since) / this.holdMs);
    return { progress, shouldCapture: progress >= 1, tracking: true };
  }
}

/* ------------------------------------------------------------------ */
/* Aspect awareness                                                    */
/*                                                                     */
/* Deliberately tolerant: perspective shortens one side, customers     */
/* hold pages at an angle, and a too-strict gate would mean auto-      */
/* capture never fires. Aspect only guides hints + the auto gate;      */
/* manual capture is never blocked by it.                              */
/* ------------------------------------------------------------------ */

export type AspectCheck = {
  /** Close enough to the expected document shape. */
  ok: boolean;
  /** 1 = perfect ratio, lower = further away. */
  score: number;
  orientation: "portrait" | "landscape";
};

export function aspectCheck(mode: ScanMode, aspect: number): AspectCheck {
  const orientation = aspect >= 1 ? "landscape" : "portrait";
  const target = mode === "a4" ? A4_ASPECT : ID_CARD_ASPECT;
  // Compare long/short ratios so portrait and landscape both match.
  const ratio = Math.max(aspect, 1 / Math.max(aspect, 0.0001));
  const relDiff = Math.abs(ratio - target) / target;
  const score = Math.max(0, 1 - relDiff);
  return { ok: relDiff <= 0.28, score, orientation };
}

/** Dashed guide frame (box fractions) the customer aims the document
    into. A4 follows the box orientation; an ID card is landscape. */
export function guideRect(
  mode: ScanMode,
  boxWidth: number,
  boxHeight: number,
): { x: number; y: number; width: number; height: number } {
  const boxAspect = boxWidth / Math.max(boxHeight, 1);
  const docAspect =
    mode === "id"
      ? ID_CARD_ASPECT
      : boxAspect >= 1
        ? A4_ASPECT
        : 1 / A4_ASPECT;
  const margin = 0.07;
  let width = 1 - margin * 2;
  let height = (width * boxWidth) / docAspect / boxHeight;
  if (height > 1 - margin * 2) {
    height = 1 - margin * 2;
    width = (height * boxHeight * docAspect) / boxWidth;
  }
  return { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
}

/* ------------------------------------------------------------------ */
/* Scanned A4 PDF layout                                               */
/* ------------------------------------------------------------------ */

/** A4 page (points) oriented to match the scanned image, so a landscape
    page is not shrunk onto a portrait sheet. Still true A4 either way. */
export function a4PageForImage(imageWidth: number, imageHeight: number) {
  return imageWidth > imageHeight
    ? { width: A4_PAGE_PT.height, height: A4_PAGE_PT.width }
    : { width: A4_PAGE_PT.width, height: A4_PAGE_PT.height };
}

/** Fit an image inside a page with a small margin, aspect preserved
    (never squashed), centred. PDF origin is bottom-left. */
export function fitImageOnPage(
  imageWidth: number,
  imageHeight: number,
  pageWidth: number,
  pageHeight: number,
  marginPt = 18,
): { x: number; y: number; width: number; height: number } {
  const availW = pageWidth - marginPt * 2;
  const availH = pageHeight - marginPt * 2;
  const scale = Math.min(availW / imageWidth, availH / imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return {
    x: (pageWidth - width) / 2,
    y: (pageHeight - height) / 2,
    width,
    height,
  };
}

/** Scan_20261229_1855.pdf */
export function scanFileName(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `Scan_${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `_${pad(date.getHours())}${pad(date.getMinutes())}.pdf`
  );
}
