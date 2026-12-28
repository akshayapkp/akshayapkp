"use client";

/**
 * Photo Setter-style enhancements for the Passport Photo tool.
 * Everything runs in this browser — the customer photo is never sent to
 * any external AI/server. Pure cores (RGBA buffers, framing, warp) are
 * DOM-free so they can be unit-tested in Node; canvas wrappers are thin.
 */

export type Rgba = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number };
export type FaceBoxLike = { x: number; y: number; width: number; height: number };

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return { r: 255, g: 255, b: 255 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
const luminance = (r: number, g: number, b: number) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

/* ------------------------------------------------------------------ */
/* Face framing: centred, headroom, shoulders visible.                 */
/* Reference Photo Setter cropped too tight and right-shifted; these   */
/* rules deliberately frame wider.                                     */
/* ------------------------------------------------------------------ */
export function computeFaceFraming(
  face: FaceBoxLike,
  imgW: number,
  imgH: number,
  aspect: number // width / height of the output frame
): { x: number; y: number; w: number; h: number } {
  const faceCx = face.x + face.width / 2;
  const chin = face.y + face.height;
  const headTop = Math.max(0, face.y - face.height * 0.38); // hair above forehead box
  // Face height at most 48% of frame; headroom 8%; bottom at least
  // chin + 1.0 x face height so shoulders are visible.
  let rectH = Math.max(
    face.height / 0.48,
    (chin + face.height - headTop) / 0.92
  );
  let rectW = rectH * aspect;
  // Fit inside the image; shrink keeping aspect if needed.
  if (rectW > imgW) { rectW = imgW; rectH = rectW / aspect; }
  if (rectH > imgH) { rectH = imgH; rectW = rectH * aspect; }
  let x = faceCx - rectW / 2; // face exactly centred horizontally
  let y = headTop - rectH * 0.08; // headroom
  x = Math.min(Math.max(0, x), Math.max(0, imgW - rectW));
  y = Math.min(Math.max(0, y), Math.max(0, imgH - rectH));
  return { x: Math.round(x), y: Math.round(y), w: Math.round(rectW), h: Math.round(rectH) };
}

/* ------------------------------------------------------------------ */
/* Cut-out strength / edge softness on the removal mask alpha.         */
/* strength 50 = unchanged; higher = tighter cut-out (less fringe),    */
/* lower = keeps more edge. Softness blurs the mask edge (canvas).     */
/* ------------------------------------------------------------------ */
export function adjustAlphaCurve(img: Rgba, strength: number): void {
  if (strength === 50) return;
  const t = (strength - 50) / 100; // -0.5..0.5
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) {
    const a = d[i] / 255;
    let out: number;
    if (t > 0) out = (a - t * 0.6) / (1 - t * 0.6);
    else out = a / (1 + t * 0.6) + (-t * 0.3) * a;
    d[i] = clamp255(Math.round(Math.min(1, Math.max(0, out)) * 255));
  }
}

/* ------------------------------------------------------------------ */
/* Colour & light                                                      */
/* ------------------------------------------------------------------ */
export type ColourLight = {
  brightness: number; contrast: number; shadows: number;
  colourStrength: number; warmth: number;
};
export const COLOUR_LIGHT_DEFAULT: ColourLight = {
  brightness: 0, contrast: 0, shadows: 0, colourStrength: 0, warmth: 0,
};

export function analyseAutoAdjust(img: Rgba, maskAlpha: Uint8ClampedArray | null): ColourLight {
  const { data, width: W, height: H } = img;
  let n = 0, sum = 0, sumSq = 0, dark = 0;
  for (let p = 0; p < W * H; p++) {
    const i = p * 4;
    const a = maskAlpha ? maskAlpha[p] : data[i + 3];
    if (a <= 160) continue;
    const lum = luminance(data[i], data[i + 1], data[i + 2]) / 255;
    n++; sum += lum; sumSq += lum * lum;
    if (lum < 0.28) dark++;
  }
  if (!n) return { ...COLOUR_LIGHT_DEFAULT };
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));
  return {
    // Never darken much: passport photos should get brighter/clearer.
    brightness: clamp((0.5 - mean) * 85, -6, 42),
    contrast: clamp((0.23 - std) * 70, -4, 20),
    shadows: clamp((dark / n) * 70, 0, 42),
    colourStrength: 6,
    warmth: 4,
  };
}

export function applyColourLight(
  img: Rgba,
  settings: ColourLight,
  maskAlpha: Uint8ClampedArray | null
): void {
  const { brightness, contrast, shadows, colourStrength, warmth } = settings;
  if (!brightness && !contrast && !shadows && !colourStrength && !warmth) return;
  const { data, width: W, height: H } = img;
  const c = contrast * 1.6;
  const contrastFactor = (259 * (c + 255)) / (255 * (259 - c));
  const satFactor = 1 + colourStrength / 100;
  for (let p = 0; p < W * H; p++) {
    const i = p * 4;
    if (data[i + 3] < 8) continue;
    if (maskAlpha && maskAlpha[p] <= 128) continue; // keep background colour pure
    let r = data[i], g = data[i + 1], b = data[i + 2];
    const lum = luminance(r, g, b);
    const shadowLift = shadows * Math.pow(1 - lum / 255, 2) * 0.95;
    r += brightness * 0.9 + shadowLift;
    g += brightness * 0.9 + shadowLift;
    b += brightness * 0.9 + shadowLift;
    r = contrastFactor * (r - 128) + 128;
    g = contrastFactor * (g - 128) + 128;
    b = contrastFactor * (b - 128) + 128;
    const grey = luminance(r, g, b);
    r = grey + (r - grey) * satFactor;
    g = grey + (g - grey) * satFactor;
    b = grey + (b - grey) * satFactor;
    r += warmth * 0.55;
    b -= warmth * 0.55;
    data[i] = clamp255(r); data[i + 1] = clamp255(g); data[i + 2] = clamp255(b);
  }
}

/* ------------------------------------------------------------------ */
/* Upscale & sharpen (classical: high-quality resample + unsharp mask; */
/* NOT an AI model — labelled honestly in the UI/report).              */
/* ------------------------------------------------------------------ */
export function unsharpMask(img: Rgba, amount = 0.4): void {
  const { data, width: W, height: H } = img;
  const src = new Uint8ClampedArray(data);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = (y * W + x) * 4;
      if (src[i + 3] < 200) continue;
      for (let ch = 0; ch < 3; ch++) {
        const centre = src[i + ch];
        const blur =
          (src[i - 4 + ch] + src[i + 4 + ch] + src[i - W * 4 + ch] + src[i + W * 4 + ch]) / 4;
        data[i + ch] = clamp255(centre + (centre - blur) * amount);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Perspective straighten: homography warp (pure core).                */
/* corners: TL, TR, BR, BL in source pixel coordinates.                */
/* ------------------------------------------------------------------ */
export type Point = { x: number; y: number };

function solveHomography(src: Point[], dst: Point[]): number[] | null {
  // 8x8 linear system, Gaussian elimination with partial pivoting.
  const A: number[][] = [];
  for (let k = 0; k < 4; k++) {
    const { x, y } = src[k];
    const { x: u, y: v } = dst[k];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let row = col + 1; row < 8; row++)
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    if (Math.abs(A[pivot][col]) < 1e-10) return null;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    const div = A[col][col];
    for (let j = col; j < 9; j++) A[col][j] /= div;
    for (let row = 0; row < 8; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      for (let j = col; j < 9; j++) A[row][j] -= factor * A[col][j];
    }
  }
  return A.map((row) => row[8]);
}

export function warpPerspective(
  src: Rgba,
  corners: Point[],
  outW: number,
  outH: number
): Rgba | null {
  const dst: Point[] = [
    { x: 0, y: 0 }, { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 }, { x: 0, y: outH - 1 },
  ];
  const h = solveHomography(dst, corners); // output -> source
  if (!h) return null;
  const out = new Uint8ClampedArray(outW * outH * 4);
  const { data, width: W, height: H } = src;
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const denom = h[6] * x + h[7] * y + 1;
      const sx = (h[0] * x + h[1] * y + h[2]) / denom;
      const sy = (h[3] * x + h[4] * y + h[5]) / denom;
      const oi = (y * outW + x) * 4;
      if (sx < 0 || sy < 0 || sx > W - 1 || sy > H - 1) continue;
      const x0 = Math.floor(sx), y0 = Math.floor(sy);
      const x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1);
      const fx = sx - x0, fy = sy - y0;
      for (let ch = 0; ch < 4; ch++) {
        const top = data[(y0 * W + x0) * 4 + ch] * (1 - fx) + data[(y0 * W + x1) * 4 + ch] * fx;
        const bot = data[(y1 * W + x0) * 4 + ch] * (1 - fx) + data[(y1 * W + x1) * 4 + ch] * fx;
        out[oi + ch] = top * (1 - fy) + bot * fy;
      }
    }
  }
  return { data: out, width: outW, height: outH };
}

export function perspectiveOutputSize(corners: Point[], maxPx = 1600): { w: number; h: number } {
  const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  let w = Math.round((dist(corners[0], corners[1]) + dist(corners[3], corners[2])) / 2);
  let h = Math.round((dist(corners[0], corners[3]) + dist(corners[1], corners[2])) / 2);
  const scale = Math.min(1, maxPx / Math.max(w, h, 1));
  w = Math.max(10, Math.round(w * scale));
  h = Math.max(10, Math.round(h * scale));
  return { w, h };
}

/* ------------------------------------------------------------------ */
/* Canvas wrappers                                                     */
/* ------------------------------------------------------------------ */
export function loadImageEl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not open the photo."));
    img.src = src;
  });
}

export function imageToCanvas(img: HTMLImageElement, maxPx = 1400): HTMLCanvasElement {
  const scale = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

export function canvasToRgba(canvas: HTMLCanvasElement): Rgba {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not available.");
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { data: imageData.data, width: canvas.width, height: canvas.height };
}

export function rgbaToCanvas(img: Rgba): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (ctx) ctx.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  return canvas;
}

/** Alpha mask of a cutout canvas, resized to w x h. */
export function maskAlphaOf(cutout: HTMLCanvasElement, w: number, h: number): Uint8ClampedArray {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return new Uint8ClampedArray(w * h).fill(255);
  ctx.drawImage(cutout, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const alpha = new Uint8ClampedArray(w * h);
  for (let p = 0; p < w * h; p++) alpha[p] = data[p * 4 + 3];
  return alpha;
}

/** Blur only the alpha edge of a cutout canvas (edge softness 0..10). */
export function softenCutoutEdges(canvas: HTMLCanvasElement, softness: number): HTMLCanvasElement {
  if (softness <= 0) return canvas;
  const mask = document.createElement("canvas");
  mask.width = canvas.width; mask.height = canvas.height;
  const mctx = mask.getContext("2d");
  if (!mctx) return canvas;
  mctx.filter = `blur(${softness}px)`;
  mctx.drawImage(canvas, 0, 0);
  const out = document.createElement("canvas");
  out.width = canvas.width; out.height = canvas.height;
  const ctx = out.getContext("2d");
  if (!ctx) return canvas;
  ctx.drawImage(canvas, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(mask, 0, 0);
  return out;
}

/** 2x upscale in steps (better resampling) + unsharp mask. */
export function upscaleCanvas(canvas: HTMLCanvasElement, factor = 2): HTMLCanvasElement {
  let current = canvas;
  let remaining = factor;
  while (remaining > 1.01) {
    const step = Math.min(1.5, remaining);
    const next = document.createElement("canvas");
    next.width = Math.round(current.width * step);
    next.height = Math.round(current.height * step);
    const ctx = next.getContext("2d");
    if (!ctx) break;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(current, 0, 0, next.width, next.height);
    current = next;
    remaining /= step;
  }
  const rgba = canvasToRgba(current);
  unsharpMask(rgba, 0.4);
  return rgbaToCanvas(rgba);
}
