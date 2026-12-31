/**
 * Pure helpers shared by PDF Tools + JPG Tool (reference-tools round
 * 2026-12-30). No DOM, no imports — unit-testable in plain Node.
 * Everything in these tools runs locally in the browser; nothing is
 * uploaded, saved to a server, or kept in a history/library.
 */

export const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

/** 92,916 -> "90.7 KB"; small -> "812 B"; big -> "1.24 MB". */
export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 100 ? kb.toFixed(1) : kb.toFixed(2).replace(/0$/, "")} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/** Exact KB with 2 decimals, e.g. "92.11 KB" (reference-style readout). */
export function formatKB(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

export function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, "") || name;
}

export function safeFileName(name: string, fallback = "file"): string {
  const cleaned = name.replace(/[\\/:*?"<>|]+/g, "-").trim();
  return cleaned || fallback;
}

/* ------------------------------------------------------------------ */
/* Page ranges (Split PDF): "1-3, 5, 7-9" -> [[0,1,2],[4],[6,7,8]]    */
/* ------------------------------------------------------------------ */

export interface RangeParse {
  groups: number[][]; // 0-based page indexes, one group per output file
  error: string | null;
}

export function parsePageRanges(input: string, pageCount: number): RangeParse {
  const text = input.trim();
  if (!text) return { groups: [], error: "Type page ranges, e.g. 1-3, 5" };
  const groups: number[][] = [];
  for (const partRaw of text.split(",")) {
    const part = partRaw.trim();
    if (!part) continue;
    const m = part.match(/^(\d+)\s*(?:[-–—]\s*(\d+))?$/);
    if (!m) return { groups: [], error: `"${part}" is not a page or range like 2-4` };
    const a = parseInt(m[1], 10);
    const b = m[2] ? parseInt(m[2], 10) : a;
    if (a < 1 || b < 1 || a > pageCount || b > pageCount) {
      return { groups: [], error: `Pages must be between 1 and ${pageCount}` };
    }
    if (b < a) return { groups: [], error: `"${part}" goes backwards — write ${b}-${a}` };
    const group: number[] = [];
    for (let p = a; p <= b; p++) group.push(p - 1);
    groups.push(group);
  }
  if (!groups.length) return { groups: [], error: "Type page ranges, e.g. 1-3, 5" };
  return { groups, error: null };
}

/** Every-N-pages split groups. */
export function chunkPages(pageCount: number, every: number): number[][] {
  const n = Math.max(1, Math.floor(every) || 1);
  const groups: number[][] = [];
  for (let i = 0; i < pageCount; i += n) {
    const g: number[] = [];
    for (let p = i; p < Math.min(pageCount, i + n); p++) g.push(p);
    groups.push(g);
  }
  return groups;
}

/* ------------------------------------------------------------------ */
/* Paper / preset sizes                                                */
/* ------------------------------------------------------------------ */

/** Points (1/72in), portrait. */
export const PAPER_POINTS: Record<string, { w: number; h: number; label: string }> = {
  A3: { w: 841.89, h: 1190.55, label: "A3" },
  A4: { w: 595.28, h: 841.89, label: "A4" },
  A5: { w: 419.53, h: 595.28, label: "A5" },
  Legal: { w: 612, h: 1008, label: "Legal" },
  Letter: { w: 612, h: 792, label: "Letter" },
  Passport: { w: 99.21, h: 127.56, label: "Passport 35×45 mm" },
  "4x6": { w: 288, h: 432, label: "4×6 in" },
  "5x7": { w: 360, h: 504, label: "5×7 in" },
};

export const A4 = { w: 595.28, h: 841.89 };

/** Pixel size of a paper preset at a DPI (A4 @300dpi = 2480×3508). */
export function paperPixels(
  paper: string,
  dpi: number,
  landscape: boolean,
): { w: number; h: number } {
  const p = PAPER_POINTS[paper] || PAPER_POINTS.A4;
  const w = Math.round((p.w / 72) * dpi);
  const h = Math.round((p.h / 72) * dpi);
  return landscape ? { w: h, h: w } : { w, h };
}

export const cmToPx = (cm: number, dpi: number) => Math.round((cm / 2.54) * dpi);
export const pxToCm = (px: number, dpi: number) => (px / dpi) * 2.54;

/* ------------------------------------------------------------------ */
/* Compression level mapping (Compress PDF slider)                     */
/* Level 0 = best quality/biggest, 100 = smallest. Default 60.        */
/* ------------------------------------------------------------------ */

export interface LevelParams {
  /** Render scale for pdf.js (1 = 72 dpi). */
  renderScale: number;
  /** JPEG quality 0..1. */
  quality: number;
}

export function levelParams(level: number): LevelParams {
  const t = clamp(level, 0, 100) / 100;
  // 0 -> 200dpi q0.92 ; 60 -> ~128dpi q0.70 ; 100 -> 76dpi q0.40
  const dpi = 200 - 124 * Math.pow(t, 1.15);
  const quality = 0.92 - 0.52 * Math.pow(t, 1.1);
  return { renderScale: dpi / 72, quality };
}

/**
 * Target-size search parameterisation: t in [0,1] drives both the
 * downscale factor (relative to a high-res base render) and JPEG
 * quality together, monotonically, so encoded size grows with t and a
 * binary search can land just under the target.
 */
export function targetParams(t: number): { downscale: number; quality: number } {
  const x = clamp(t, 0, 1);
  return {
    downscale: 0.16 + 0.84 * Math.pow(x, 1.25),
    quality: 0.34 + 0.6 * Math.pow(x, 0.8),
  };
}

/**
 * Binary-search the largest t in [lo,hi] whose measured size fits the
 * budget. `measure(t)` must be monotonic non-decreasing in t.
 * Returns the best fitting t (or lo if nothing fits, hi if all fit),
 * plus the size measured at that t.
 */
export async function searchLargestUnder(
  measure: (t: number) => Promise<number>,
  budgetBytes: number,
  opts: { lo?: number; hi?: number; iterations?: number } = {},
): Promise<{ t: number; bytes: number; fits: boolean }> {
  let lo = opts.lo ?? 0;
  let hi = opts.hi ?? 1;
  const iterations = opts.iterations ?? 10;
  const hiBytes = await measure(hi);
  if (hiBytes <= budgetBytes) return { t: hi, bytes: hiBytes, fits: true };
  const loBytes = await measure(lo);
  if (loBytes > budgetBytes) return { t: lo, bytes: loBytes, fits: false };
  let bestT = lo;
  let bestBytes = loBytes;
  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2;
    const bytes = await measure(mid);
    if (bytes <= budgetBytes) {
      bestT = mid;
      bestBytes = bytes;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return { t: bestT, bytes: bestBytes, fits: true };
}

/* ------------------------------------------------------------------ */
/* Image filter maths (JPG Tool). Values -100..100, cleanup 0..100.    */
/* Operates in place on RGBA data so it is testable without canvas.    */
/* ------------------------------------------------------------------ */

export interface FilterValues {
  brightness: number;
  contrast: number;
  saturation: number;
  warmth: number;
  sharpness: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  fade: number;
  vignette: number;
  grain: number;
  cleanup: number; // background cleanup 0..100
}

export const ZERO_FILTERS: FilterValues = {
  brightness: 0, contrast: 0, saturation: 0, warmth: 0, sharpness: 0,
  highlights: 0, shadows: 0, whites: 0, blacks: 0, fade: 0,
  vignette: 0, grain: 0, cleanup: 0,
};

export function filtersAreZero(f: FilterValues): boolean {
  return (Object.keys(ZERO_FILTERS) as Array<keyof FilterValues>).every(
    (k) => !f[k],
  );
}

/** Deterministic pseudo-random for grain (stable between previews). */
function grainNoise(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return (((h ^ (h >> 16)) >>> 0) / 4294967295) * 2 - 1;
}

export function applyFiltersToPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  f: FilterValues,
): void {
  const bright = f.brightness * 1.1; // additive
  const contrastF = 1 + f.contrast / 100; // multiplicative around 128
  const satF = 1 + f.saturation / 100;
  const warmR = f.warmth * 0.55;
  const warmB = -f.warmth * 0.55;
  const fadeAmt = f.fade / 100; // lift blacks, wash out
  const cleanup = clamp(f.cleanup, 0, 100) / 100;
  const vig = f.vignette / 100;
  const grainAmt = (f.grain / 100) * 42;
  const cx = width / 2;
  const cy = height / 2;
  const maxDist = Math.sqrt(cx * cx + cy * cy) || 1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];

      // Background cleanup: whiten light background, kill grey/yellow
      // cast + soft shadows on scans. Bright, low-saturation pixels
      // are pushed towards clean white; dark ink is left alone.
      if (cleanup > 0) {
        const lum0 = 0.299 * r + 0.587 * g + 0.114 * b;
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        const sat0 = mx === 0 ? 0 : (mx - mn) / mx;
        const threshold = 235 - cleanup * 95; // stronger = lower bar
        if (lum0 > threshold && sat0 < 0.45) {
          const k = clamp(((lum0 - threshold) / Math.max(1, 255 - threshold)) * (0.35 + cleanup), 0, 1);
          const target = 255;
          r += (target - r) * k;
          g += (target - g) * k;
          b += (target - b) * k;
        } else if (lum0 > 120) {
          // gentle shadow lift on mid-light areas
          const lift = cleanup * 14 * ((lum0 - 120) / 135);
          r += lift; g += lift; b += lift;
        }
      }

      // Warmth
      r += warmR;
      b += warmB;

      // Brightness + contrast
      r = (r + bright - 128) * contrastF + 128;
      g = (g + bright - 128) * contrastF + 128;
      b = (b + bright - 128) * contrastF + 128;

      // Saturation (around luminance)
      if (satF !== 1) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        r = lum + (r - lum) * satF;
        g = lum + (g - lum) * satF;
        b = lum + (b - lum) * satF;
      }

      // Tonal zones, weighted by luminance
      if (f.highlights || f.shadows || f.whites || f.blacks) {
        const lum = clamp((0.299 * r + 0.587 * g + 0.114 * b) / 255, 0, 1);
        const wHigh = Math.pow(clamp((lum - 0.45) / 0.55, 0, 1), 1.6);
        const wShadow = Math.pow(clamp((0.55 - lum) / 0.55, 0, 1), 1.6);
        const wWhite = Math.pow(clamp((lum - 0.72) / 0.28, 0, 1), 2);
        const wBlack = Math.pow(clamp((0.28 - lum) / 0.28, 0, 1), 2);
        const delta =
          f.highlights * 0.85 * wHigh +
          f.shadows * 0.85 * wShadow +
          f.whites * 0.7 * wWhite +
          f.blacks * 0.7 * wBlack;
        r += delta; g += delta; b += delta;
      }

      // Fade: lift the floor and desaturate a little
      if (fadeAmt !== 0) {
        const lift = fadeAmt * 46;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const desat = 1 - Math.abs(fadeAmt) * 0.35;
        r = lum + (r - lum) * desat;
        g = lum + (g - lum) * desat;
        b = lum + (b - lum) * desat;
        r = r * (1 - Math.abs(fadeAmt) * 0.18) + lift;
        g = g * (1 - Math.abs(fadeAmt) * 0.18) + lift;
        b = b * (1 - Math.abs(fadeAmt) * 0.18) + lift;
      }

      // Vignette
      if (vig !== 0) {
        const d = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / maxDist;
        const k = 1 - vig * 0.85 * Math.pow(clamp((d - 0.42) / 0.58, 0, 1), 1.7);
        r *= k; g *= k; b *= k;
      }

      // Grain
      if (grainAmt !== 0) {
        const n = grainNoise(x, y) * grainAmt;
        r += n; g += n; b += n;
      }

      data[i] = clamp(r, 0, 255);
      data[i + 1] = clamp(g, 0, 255);
      data[i + 2] = clamp(b, 0, 255);
    }
  }
}

/** Unsharp-style 3x3 sharpen; amount -100..100 (negative = soften). */
export function sharpenPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  amount: number,
): void {
  if (!amount || width < 3 || height < 3) return;
  const src = new Uint8ClampedArray(data);
  const k = (amount / 100) * 0.9;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const centre = src[i + c];
        const blur =
          (src[i - 4 + c] + src[i + 4 + c] + src[i - width * 4 + c] + src[i + width * 4 + c]) / 4;
        data[i + c] = clamp(centre + (centre - blur) * k * 2, 0, 255);
      }
    }
  }
}

/** Auto-enhance values from mean luminance (0..255). */
export function enhanceValues(meanLum: number): FilterValues {
  const dark = clamp((150 - meanLum) / 3, -6, 34);
  return {
    ...ZERO_FILTERS,
    brightness: Math.round(dark),
    contrast: 24,
    saturation: 26,
    warmth: 3,
    sharpness: 38,
    highlights: -22,
    shadows: 30,
    whites: 26,
    blacks: -14,
  };
}

/* ------------------------------------------------------------------ */
/* Perspective warp maths: homography from 4 source -> 4 dest points   */
/* ------------------------------------------------------------------ */

export interface Pt { x: number; y: number }

/** Solve 3x3 homography mapping src[4] -> dst[4]. Returns 9 numbers. */
export function homography(src: Pt[], dst: Pt[]): number[] | null {
  // Build 8x8 linear system (h33 = 1) and solve by Gaussian elimination.
  const A: number[][] = [];
  const B: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    B.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    B.push(v);
  }
  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    }
    if (Math.abs(A[pivot][col]) < 1e-12) return null;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [B[col], B[pivot]] = [B[pivot], B[col]];
    const div = A[col][col];
    for (let c = col; c < n; c++) A[col][c] /= div;
    B[col] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = A[r][col];
      if (!factor) continue;
      for (let c = col; c < n; c++) A[r][c] -= factor * A[col][c];
      B[r] -= factor * B[col];
    }
  }
  return [...B, 1];
}

export function applyHomography(h: number[], x: number, y: number): Pt {
  const w = h[6] * x + h[7] * y + h[8];
  return {
    x: (h[0] * x + h[1] * y + h[2]) / w,
    y: (h[3] * x + h[4] * y + h[5]) / w,
  };
}

/** Output size for a perspective crop from its 4 corners (TL,TR,BR,BL). */
export function perspectiveOutputSize(corners: Pt[]): { w: number; h: number } {
  const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  const w = Math.round(Math.max(dist(corners[0], corners[1]), dist(corners[3], corners[2])));
  const h = Math.round(Math.max(dist(corners[0], corners[3]), dist(corners[1], corners[2])));
  return { w: Math.max(8, w), h: Math.max(8, h) };
}
