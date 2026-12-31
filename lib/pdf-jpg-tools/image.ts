/**
 * Canvas/image engine for JPG Tool + PDF Tools. Browser-only, all
 * processing is local — no uploads, no history, no server save.
 */
import {
  applyFiltersToPixels,
  clamp,
  filtersAreZero,
  homography,
  applyHomography,
  perspectiveOutputSize,
  searchLargestUnder,
  sharpenPixels,
  type FilterValues,
  type Pt,
} from "./core";

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function cloneCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = makeCanvas(src.width, src.height);
  c.getContext("2d")!.drawImage(src, 0, 0);
  return c;
}

export function scaledCanvas(
  src: HTMLCanvasElement,
  w: number,
  h: number,
  whiteBg = true,
): HTMLCanvasElement {
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d")!;
  if (whiteBg) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Load JPG/PNG/WebP/GIF(first frame)/BMP etc. into a canvas. */
export async function fileToCanvas(file: Blob): Promise<HTMLCanvasElement> {
  let bmp: ImageBitmap | null = null;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    bmp = null;
  }
  if (bmp) {
    const c = makeCanvas(bmp.width, bmp.height);
    c.getContext("2d")!.drawImage(bmp, 0, 0);
    bmp.close?.();
    return c;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not open this image."));
      el.src = url;
    });
    const c = makeCanvas(img.naturalWidth, img.naturalHeight);
    c.getContext("2d")!.drawImage(img, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Encoding failed in this browser."))),
      type,
      quality,
    );
  });
}

export async function canvasToBytes(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Uint8Array> {
  const blob = await canvasToBlob(canvas, type, quality);
  return new Uint8Array(await blob.arrayBuffer());
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadBytes(
  bytes: Uint8Array,
  filename: string,
  type = "application/pdf",
): void {
  downloadBlob(new Blob([bytes as BlobPart], { type }), filename);
}

/* ------------------------------------------------------------------ */
/* Filters                                                             */
/* ------------------------------------------------------------------ */

export function applyFiltersToCanvas(
  src: HTMLCanvasElement,
  f: FilterValues,
  maxDim?: number,
): HTMLCanvasElement {
  let work = src;
  if (maxDim && Math.max(src.width, src.height) > maxDim) {
    const s = maxDim / Math.max(src.width, src.height);
    work = scaledCanvas(src, src.width * s, src.height * s, false);
  } else {
    work = cloneCanvas(src);
  }
  if (filtersAreZero(f)) return work;
  const ctx = work.getContext("2d", { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, work.width, work.height);
  applyFiltersToPixels(img.data, work.width, work.height, f);
  if (f.sharpness) sharpenPixels(img.data, work.width, work.height, f.sharpness);
  ctx.putImageData(img, 0, 0);
  return work;
}

export function meanLuminance(src: HTMLCanvasElement): number {
  const sample = scaledCanvas(src, 64, Math.max(1, Math.round((64 * src.height) / src.width)), false);
  const ctx = sample.getContext("2d", { willReadFrequently: true })!;
  const d = ctx.getImageData(0, 0, sample.width, sample.height).data;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < d.length; i += 16) {
    sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    n++;
  }
  return n ? sum / n : 140;
}

/** Whiten near-white background (clean scan look) in place. */
export function cleanBackgroundInPlace(canvas: HTMLCanvasElement, strength = 0.75): void {
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  const threshold = 242 - strength * 55;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum > threshold) {
      const k = clamp(((lum - threshold) / Math.max(1, 255 - threshold)) * (0.4 + strength), 0, 1);
      d[i] += (255 - d[i]) * k;
      d[i + 1] += (255 - d[i + 1]) * k;
      d[i + 2] += (255 - d[i + 2]) * k;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

export interface CropBox { x: number; y: number; w: number; h: number }

/**
 * Crop (box may extend outside the image -> white), optionally
 * resampling to an exact output size.
 */
export function cropCanvas(
  src: HTMLCanvasElement,
  box: CropBox,
  exact?: { w: number; h: number } | null,
): HTMLCanvasElement {
  const outW = exact ? exact.w : Math.max(1, Math.round(box.w));
  const outH = exact ? exact.h : Math.max(1, Math.round(box.h));
  const c = makeCanvas(outW, outH);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const sx = outW / box.w;
  const sy = outH / box.h;
  ctx.drawImage(
    src,
    0, 0, src.width, src.height,
    -box.x * sx, -box.y * sy, src.width * sx, src.height * sy,
  );
  return c;
}

/** Rotate by a small straighten angle, same canvas size, white corners. */
export function rotateAngleCanvas(src: HTMLCanvasElement, degrees: number): HTMLCanvasElement {
  if (!degrees) return cloneCanvas(src);
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((degrees * Math.PI) / 180);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

export function rotate90Canvas(src: HTMLCanvasElement, dir: 1 | -1): HTMLCanvasElement {
  const c = makeCanvas(src.height, src.width);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((dir * Math.PI) / 2);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

/** Perspective-crop: warp the 4 corners (TL,TR,BR,BL) to a rectangle. */
export function perspectiveWarp(src: HTMLCanvasElement, corners: Pt[]): HTMLCanvasElement {
  const { w, h } = perspectiveOutputSize(corners);
  const dst: Pt[] = [
    { x: 0, y: 0 }, { x: w - 1, y: 0 }, { x: w - 1, y: h - 1 }, { x: 0, y: h - 1 },
  ];
  const inv = homography(dst, corners);
  const out = makeCanvas(w, h);
  const octx = out.getContext("2d", { willReadFrequently: true })!;
  octx.fillStyle = "#ffffff";
  octx.fillRect(0, 0, w, h);
  if (!inv) return out;
  const sctx = src.getContext("2d", { willReadFrequently: true })!;
  const sdata = sctx.getImageData(0, 0, src.width, src.height).data;
  const img = octx.getImageData(0, 0, w, h);
  const d = img.data;
  const sample = (x: number, y: number, ch: number): number => {
    const x0 = clamp(Math.floor(x), 0, src.width - 1);
    const y0 = clamp(Math.floor(y), 0, src.height - 1);
    const x1 = Math.min(src.width - 1, x0 + 1);
    const y1 = Math.min(src.height - 1, y0 + 1);
    const fx = clamp(x - x0, 0, 1);
    const fy = clamp(y - y0, 0, 1);
    const idx = (xx: number, yy: number) => (yy * src.width + xx) * 4 + ch;
    const top = sdata[idx(x0, y0)] * (1 - fx) + sdata[idx(x1, y0)] * fx;
    const bot = sdata[idx(x0, y1)] * (1 - fx) + sdata[idx(x1, y1)] * fx;
    return top * (1 - fy) + bot * fy;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = applyHomography(inv, x, y);
      const i = (y * w + x) * 4;
      if (p.x < -1 || p.y < -1 || p.x > src.width || p.y > src.height) continue;
      d[i] = sample(p.x, p.y, 0);
      d[i + 1] = sample(p.x, p.y, 1);
      d[i + 2] = sample(p.x, p.y, 2);
      d[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

/* ------------------------------------------------------------------ */
/* Exact-size export (JPG Tool size limit)                             */
/* ------------------------------------------------------------------ */

export type ExportFormat = "jpg" | "png" | "webp";
export const FORMAT_MIME: Record<ExportFormat, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export interface EncodedImage {
  blob: Blob;
  width: number;
  height: number;
  quality: number | null; // 0..100, null for PNG
  resized: boolean;
  bytes: number;
}

/**
 * Encode to land essentially exact just under a byte limit:
 * first search quality at full size; if even low quality is too big,
 * search resize scale at q82, then fine-tune quality at that scale
 * to creep back up towards the limit. PNG resizes only.
 */
export async function encodeUnderLimit(
  src: HTMLCanvasElement,
  format: ExportFormat,
  limitBytes: number,
): Promise<EncodedImage> {
  const mime = FORMAT_MIME[format];
  const encodeAt = async (scale: number, quality: number) => {
    const w = Math.max(8, Math.round(src.width * scale));
    const h = Math.max(8, Math.round(src.height * scale));
    const canvas = scale === 1 ? src : scaledCanvas(src, w, h, format === "jpg");
    const blob = await canvasToBlob(canvas, mime, format === "png" ? undefined : quality);
    return { blob, width: w, height: h };
  };

  if (format === "png") {
    const full = await encodeAt(1, 1);
    if (full.blob.size <= limitBytes) {
      return { ...full, quality: null, resized: false, bytes: full.blob.size };
    }
    const cache = new Map<number, Awaited<ReturnType<typeof encodeAt>>>();
    const measure = async (t: number) => {
      const scale = 0.04 + 0.96 * t;
      const key = Math.round(scale * 4000);
      if (!cache.has(key)) cache.set(key, await encodeAt(scale, 1));
      return cache.get(key)!.blob.size;
    };
    const found = await searchLargestUnder(measure, limitBytes, { iterations: 9 });
    const scale = 0.04 + 0.96 * found.t;
    const best = cache.get(Math.round(scale * 4000)) || (await encodeAt(scale, 1));
    return { ...best, quality: null, resized: true, bytes: best.blob.size };
  }

  // 1) Quality search at full size (q 0.30 .. 0.98).
  const qCache = new Map<number, Awaited<ReturnType<typeof encodeAt>>>();
  const measureQ = async (t: number) => {
    const q = 0.3 + 0.68 * t;
    const key = Math.round(q * 1000);
    if (!qCache.has(key)) qCache.set(key, await encodeAt(1, q));
    return qCache.get(key)!.blob.size;
  };
  const qFound = await searchLargestUnder(measureQ, limitBytes, { iterations: 9 });
  if (qFound.fits) {
    const q = 0.3 + 0.68 * qFound.t;
    const best = qCache.get(Math.round(q * 1000)) || (await encodeAt(1, q));
    return {
      ...best,
      quality: Math.round(q * 100),
      resized: false,
      bytes: best.blob.size,
    };
  }

  // 2) Resize search at q82, then quality fine-tune at that scale.
  const sCache = new Map<string, Awaited<ReturnType<typeof encodeAt>>>();
  const measureS = async (t: number) => {
    const scale = 0.04 + 0.96 * t;
    const key = `s${Math.round(scale * 4000)}`;
    if (!sCache.has(key)) sCache.set(key, await encodeAt(scale, 0.82));
    return sCache.get(key)!.blob.size;
  };
  const sFound = await searchLargestUnder(measureS, limitBytes, { iterations: 9 });
  const scale = 0.04 + 0.96 * sFound.t;

  const fCache = new Map<number, Awaited<ReturnType<typeof encodeAt>>>();
  const measureF = async (t: number) => {
    const q = 0.55 + 0.43 * t; // 0.55 .. 0.98 around q82
    const key = Math.round(q * 1000);
    if (!fCache.has(key)) fCache.set(key, await encodeAt(scale, q));
    return fCache.get(key)!.blob.size;
  };
  const fFound = await searchLargestUnder(measureF, limitBytes, { iterations: 7 });
  const q = 0.55 + 0.43 * fFound.t;
  const best =
    fCache.get(Math.round(q * 1000)) ||
    sCache.get(`s${Math.round(scale * 4000)}`) ||
    (await encodeAt(scale, 0.82));
  const usedQ = fCache.has(Math.round(q * 1000)) ? q : 0.82;
  return {
    ...best,
    quality: Math.round(usedQ * 100),
    resized: true,
    bytes: best.blob.size,
  };
}
