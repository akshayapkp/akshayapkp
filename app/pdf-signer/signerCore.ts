/* PDF Signer core — place photo & signature on PDF pages, entirely
   in the browser (reference form: akshayaapp.com/pdf_signer).
   Nothing is uploaded anywhere.
   Coordinates are PDF points, top-left origin (screen-like); the
   export flips Y for pdf-lib's bottom-left origin. */

import { PDFDocument, degrees } from "pdf-lib";

export type SignerMode = "uti" | "others";
export type ElementKind = "photo" | "sign";

export interface SignerPage {
  id: string;
  kind: "pdf" | "image";
  fileName: string;
  /** Original PDF bytes (pdf pages only, shared per file). */
  pdfBytes?: ArrayBuffer;
  srcIndex?: number;
  /** Rendered page image for display + raster export. */
  renderDataUrl: string;
  thumbDataUrl: string;
  width: number; // points
  height: number; // points
}

export interface PlacedElement {
  id: string;
  pageId: string;
  kind: ElementKind;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number; // degrees, clockwise on screen
  dataUrl: string;
  z: number;
}

export interface PreparedItem {
  id: string;
  kind: "photo" | "sign";
  label: string;
  dataUrl: string;
  aspect: number; // w / h
}

export const A4 = { width: 595.28, height: 841.89 };

export const SIZE_TARGETS: { label: string; bytes: number | null }[] = [
  { label: "Original size (text stays selectable)", bytes: null },
  { label: "100 KB", bytes: 100 * 1024 },
  { label: "200 KB", bytes: 200 * 1024 },
  { label: "300 KB", bytes: 300 * 1024 },
  { label: "500 KB", bytes: 500 * 1024 },
  { label: "1 MB", bytes: 1024 * 1024 },
  { label: "2 MB", bytes: 2 * 1024 * 1024 },
  { label: "Custom size…", bytes: -1 },
];

let uidCounter = 0;
export function uid(prefix = "el"): string {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Images become pages in filename order (natural sort: page2 < page10). */
export function sortImageFiles<T extends { name: string }>(files: T[]): T[] {
  return [...files].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  );
}

export function isPdfFile(f: { name: string; type: string }): boolean {
  return f.type === "application/pdf" || /\.pdf$/i.test(f.name);
}
export function isImageFile(f: { name: string; type: string }): boolean {
  return /^image\/(jpe?g|png|webp)$/i.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
}

/** Image page size: fit inside A4 keeping aspect (points). */
export function imagePageSize(imgW: number, imgH: number): { width: number; height: number } {
  const scale = Math.min(A4.width / imgW, A4.height / imgH);
  return { width: Math.round(imgW * scale), height: Math.round(imgH * scale) };
}

/** Default placement size for a prepared item on a page (points). */
export function defaultPlacement(
  kind: ElementKind,
  aspect: number,
  page: { width: number; height: number }
): { x: number; y: number; w: number; h: number } {
  const w = kind === "photo" ? Math.min(110, page.width * 0.28) : Math.min(180, page.width * 0.42);
  const h = w / Math.max(aspect, 0.05);
  return {
    x: Math.max(8, (page.width - w) / 2),
    y: Math.max(8, page.height * 0.62),
    w,
    h,
  };
}

/* UTI PAN form preset (A4). Approximate box positions for the UTI
   PAN application form: two photo boxes at the top of page 1,
   signature across the left photo, signature bottom-right page 2.
   Staff can drag/resize after placement to match the exact form. */
export interface UtiSlot {
  key: "photoLeft" | "photoRight" | "signAcross" | "signPage2";
  kind: "photo" | "sign";
  pageIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
}
export function utiPreset(page: { width: number; height: number }): UtiSlot[] {
  const sx = page.width / A4.width;
  const sy = page.height / A4.height;
  const s = (key: UtiSlot["key"], kind: UtiSlot["kind"], pageIndex: number,
    x: number, y: number, w: number, h: number): UtiSlot => ({
    key, kind, pageIndex, x: x * sx, y: y * sy, w: w * sx, h: h * sy,
  });
  return [
    s("photoLeft", "photo", 0, 38, 118, 99, 127),
    s("photoRight", "photo", 0, 458, 118, 99, 127),
    s("signAcross", "sign", 0, 38, 212, 99, 33),
    s("signPage2", "sign", 1, 398, 742, 160, 48),
  ];
}

export function clampElement(el: PlacedElement, page: { width: number; height: number }): PlacedElement {
  const w = Math.min(Math.max(el.w, 12), page.width * 1.2);
  const h = Math.min(Math.max(el.h, 8), page.height * 1.2);
  return {
    ...el,
    w,
    h,
    x: Math.min(Math.max(el.x, -w * 0.6), page.width - w * 0.4),
    y: Math.min(Math.max(el.y, -h * 0.6), page.height - h * 0.4),
  };
}

/** Snap a dragged element to its UTI box position when close (points).
    Returns snapped x/y plus guide lines to draw (null when no snap). */
export function snapToUtiSlot(
  el: { kind: ElementKind; x: number; y: number; w: number; h: number },
  pageIndex: number,
  page: { width: number; height: number },
  threshold = 9
): { x: number; y: number; guideX: number | null; guideY: number | null } {
  let { x, y } = el;
  let guideX: number | null = null;
  let guideY: number | null = null;
  let bestDx = threshold + 1;
  let bestDy = threshold + 1;
  for (const slot of utiPreset(page)) {
    if (slot.pageIndex !== pageIndex || slot.kind !== el.kind) continue;
    // Left/top edge to box left/top, right/bottom edge to box right/bottom;
    // closest candidate wins per axis.
    const candX: [number, number][] = [
      [slot.x, slot.x],
      [slot.x + slot.w - el.w, slot.x + slot.w],
    ];
    for (const [nx, guide] of candX) {
      const d = Math.abs(el.x - nx);
      if (d <= threshold && d < bestDx) { bestDx = d; x = nx; guideX = guide; }
    }
    const candY: [number, number][] = [
      [slot.y, slot.y],
      [slot.y + slot.h - el.h, slot.y + slot.h],
    ];
    for (const [ny, guide] of candY) {
      const d = Math.abs(el.y - ny);
      if (d <= threshold && d < bestDy) { bestDy = d; y = ny; guideY = guide; }
    }
  }
  return { x, y, guideX, guideY };
}

/** Signature always renders above photo (reference behaviour). */
export function elementOrder(a: PlacedElement, b: PlacedElement): number {
  const rank = (k: ElementKind) => (k === "photo" ? 0 : 1);
  return rank(a.kind) - rank(b.kind) || a.z - b.z;
}

/* ---------------- image helpers (browser canvas) ---------------- */

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read that image."));
    img.src = src;
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Could not read that file."));
    r.readAsDataURL(file);
  });
}

export interface CropState {
  x: number; y: number; w: number; h: number; // fractions of transformed image
  rotate: number; // 0 | 90 | 180 | 270
  flipX: boolean;
  flipY: boolean;
}

/** Apply rotate/flip, returning a canvas of the transformed image. */
export function transformedCanvas(img: HTMLImageElement, rotate: number, flipX: boolean, flipY: boolean): HTMLCanvasElement {
  const swap = rotate % 180 !== 0;
  const c = document.createElement("canvas");
  c.width = swap ? img.naturalHeight : img.naturalWidth;
  c.height = swap ? img.naturalWidth : img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return c;
}

export function cropToDataUrl(
  img: HTMLImageElement,
  crop: CropState,
  maxDim = 1400
): { dataUrl: string; aspect: number } {
  const src = transformedCanvas(img, crop.rotate, crop.flipX, crop.flipY);
  const sx = crop.x * src.width;
  const sy = crop.y * src.height;
  const sw = Math.max(8, crop.w * src.width);
  const sh = Math.max(8, crop.h * src.height);
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const out = document.createElement("canvas");
  out.width = Math.round(sw * scale);
  out.height = Math.round(sh * scale);
  out.getContext("2d")!.drawImage(src, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return { dataUrl: out.toDataURL("image/png"), aspect: out.width / out.height };
}

export interface InkOptions {
  strength: number; // 0..100 ink strength
  removeBg: number; // 0..100 background removal strength
  darken: number; // 0..100
}

export type InkBackground = "light" | "dark" | "shadow";
export interface InkStats { background: InkBackground; inkPixels: number; totalPixels: number }

const lumOf = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / Math.max(b - a, 1e-6)));
  return t * t * (3 - 2 * t);
};

/**
 * Turn a signature photo (WhatsApp photo of ink on paper) into
 * transparent BLACK greyscale ink — blue pen becomes black too.
 * Handles white paper, grey/shadow/uneven lighting (local
 * background estimate) and black/dark backgrounds (ink lighter
 * than the background, logic inverts). Pure pixel function so it
 * can be unit-tested without a canvas. Mutates `d` in place.
 */
export function processInkPixels(
  d: Uint8ClampedArray, width: number, height: number, opts: InkOptions
): InkStats {
  const n = width * height;
  const lum = new Float32Array(n);
  const sat = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    lum[i] = lumOf(r, g, b);
    sat[i] = Math.max(r, g, b) - Math.min(r, g, b);
  }
  // Background estimate from the border (paper around the signature).
  const borderLum: number[] = [];
  const borderSat: number[] = [];
  const step = Math.max(1, Math.floor(Math.max(width, height) / 400));
  for (let x = 0; x < width; x += step) {
    borderLum.push(lum[x], lum[(height - 1) * width + x]);
    borderSat.push(sat[x], sat[(height - 1) * width + x]);
  }
  for (let y = 0; y < height; y += step) {
    borderLum.push(lum[y * width], lum[y * width + width - 1]);
    borderSat.push(sat[y * width], sat[y * width + width - 1]);
  }
  const bgLum = median(borderLum);
  const bgSat = median(borderSat);
  const sortedBorder = [...borderLum].sort((a, b) => a - b);
  const borderSpread = sortedBorder[Math.floor(sortedBorder.length * 0.9)] - sortedBorder[Math.floor(sortedBorder.length * 0.1)];
  const dark = bgLum < 95;
  const background: InkBackground = dark ? "dark" : borderSpread > 55 ? "shadow" : "light";

  // Local background luminance via box blur (integral image) so
  // shadows / uneven lighting flatten out.
  const radius = Math.max(9, Math.min(55, Math.round(Math.min(width, height) / 9)));
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    for (let x = 0; x < width; x++) {
      rowSum += lum[y * width + x];
      integral[(y + 1) * (width + 1) + x + 1] = integral[y * (width + 1) + x + 1] + rowSum;
    }
  }
  const localBg = (x: number, y: number) => {
    const x0 = Math.max(0, x - radius), x1 = Math.min(width, x + radius + 1);
    const y0 = Math.max(0, y - radius), y1 = Math.min(height, y + radius + 1);
    const sum = integral[y1 * (width + 1) + x1] - integral[y0 * (width + 1) + x1]
      - integral[y1 * (width + 1) + x0] + integral[y0 * (width + 1) + x0];
    return sum / ((x1 - x0) * (y1 - y0));
  };

  const threshold = 0.035 + (opts.removeBg / 100) * 0.2; // stronger removal -> higher bar
  const strengthFactor = 0.45 + (opts.strength / 100) * 1.1;
  const darken = opts.darken / 100;
  let inkPixels = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const bg = localBg(x, y);
      // Ink contrast against the local background. On a dark
      // background the ink is the lighter part, so invert.
      const contrast = dark
        ? (lum[i] - bg) / Math.max(55, 255 - bg)
        : (bg - lum[i]) / Math.max(45, bg);
      // Coloured ink (blue pen) also counts via saturation excess,
      // even where its luminance is close to a grey background.
      const satExcess = Math.max(0, sat[i] - bgSat - 18) / 230;
      const raw = Math.max(contrast, satExcess * (dark ? 1 : 0.9)) + Math.min(contrast, satExcess) * 0.35;
      let alpha = smoothstep(threshold, threshold + 0.34, raw) * strengthFactor;
      alpha = Math.min(1, Math.max(0, alpha)) * (d[i * 4 + 3] / 255);
      // Always black greyscale: core strokes near-black, faint
      // edges lighter grey (shading preserved, not harsh binary).
      const grey = Math.round(Math.min(165, Math.max(4,
        150 - smoothstep(threshold, threshold + 0.55, raw) * 145 - darken * 55)));
      d[i * 4] = grey;
      d[i * 4 + 1] = grey;
      d[i * 4 + 2] = grey;
      d[i * 4 + 3] = Math.round(alpha * 255);
      if (alpha > 0.35) inkPixels++;
    }
  }
  return { background, inkPixels, totalPixels: n };
}

/** Signature image -> transparent black ink PNG + detected background. */
export async function processInkDetailed(
  dataUrl: string, opts: InkOptions
): Promise<{ dataUrl: string; background: InkBackground }> {
  const img = await loadImage(dataUrl);
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, c.width, c.height);
  const stats = processInkPixels(imageData.data, c.width, c.height, opts);
  ctx.putImageData(imageData, 0, 0);
  return { dataUrl: trimTransparent(c), background: stats.background };
}

export async function processInk(dataUrl: string, opts: InkOptions): Promise<string> {
  return (await processInkDetailed(dataUrl, opts)).dataUrl;
}

/** Trim fully-transparent borders, return PNG data URL. */
export function trimTransparent(canvas: HTMLCanvasElement): string {
  const ctx = canvas.getContext("2d")!;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return canvas.toDataURL("image/png");
  const pad = 6;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad); maxY = Math.min(height - 1, maxY + pad);
  const out = document.createElement("canvas");
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  out.getContext("2d")!.drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

export interface PhotoAdjust {
  brightness: number; // -50..50
  contrast: number;
  saturation: number;
  bgColour: string | null; // fill behind cut-out photo
}

export async function adjustPhoto(dataUrl: string, adj: PhotoAdjust): Promise<string> {
  const img = await loadImage(dataUrl);
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  if (adj.bgColour) {
    ctx.fillStyle = adj.bgColour;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.filter = `brightness(${1 + adj.brightness / 100}) contrast(${1 + adj.contrast / 100}) saturate(${1 + adj.saturation / 100})`;
  ctx.drawImage(img, 0, 0);
  return c.toDataURL("image/png");
}

/**
 * Simple background -> white for a photo with a fairly uniform
 * background (e.g. blue studio backdrop): flood-fills the
 * background connected to the borders by colour similarity and
 * composites the person over white. Used when the AI background
 * removal model cannot run. Pure pixel function; mutates `d`.
 * Returns the fraction of pixels treated as background.
 */
export function whitenBackgroundPixels(
  d: Uint8ClampedArray, width: number, height: number, strength = 70
): number {
  const n = width * height;
  const border: number[][] = [[], [], []];
  const step = Math.max(1, Math.floor(Math.max(width, height) / 300));
  const push = (i: number) => { border[0].push(d[i * 4]); border[1].push(d[i * 4 + 1]); border[2].push(d[i * 4 + 2]); };
  for (let x = 0; x < width; x += step) { push(x); push((height - 1) * width + x); }
  for (let y = 0; y < height; y += step) { push(y * width); push(y * width + width - 1); }
  const bg = [median(border[0]), median(border[1]), median(border[2])];
  const tol = 34 + (strength / 100) * 95; // colour distance allowed
  const dist = (i: number) => Math.hypot(d[i * 4] - bg[0], d[i * 4 + 1] - bg[1], d[i * 4 + 2] - bg[2]);
  const isBg = new Uint8Array(n);
  const queue: number[] = [];
  const seed = (i: number) => { if (!isBg[i] && dist(i) <= tol) { isBg[i] = 1; queue.push(i); } };
  for (let x = 0; x < width; x++) { seed(x); seed((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { seed(y * width); seed(y * width + width - 1); }
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % width, y = Math.floor(i / width);
    if (x > 0) seed(i - 1);
    if (x < width - 1) seed(i + 1);
    if (y > 0) seed(i - width);
    if (y < height - 1) seed(i + width);
  }
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (isBg[i]) {
      count++;
      // Feather: pixels near the tolerance edge blend to white.
      const t = Math.min(1, Math.max(0, 1 - dist(i) / Math.max(tol, 1)));
      const a = 0.35 + t * 0.65;
      d[i * 4] = Math.round(d[i * 4] * (1 - a) + 255 * a);
      d[i * 4 + 1] = Math.round(d[i * 4 + 1] * (1 - a) + 255 * a);
      d[i * 4 + 2] = Math.round(d[i * 4 + 2] * (1 - a) + 255 * a);
      d[i * 4 + 3] = 255;
    }
  }
  return count / Math.max(n, 1);
}

export async function whitenPhotoBackground(dataUrl: string, strength = 70): Promise<string> {
  const img = await loadImage(dataUrl);
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, c.width, c.height);
  whitenBackgroundPixels(imageData.data, c.width, c.height, strength);
  ctx.putImageData(imageData, 0, 0);
  return c.toDataURL("image/png");
}

/* ---------------- PDF export ---------------- */

const dataUrlBytes = (dataUrl: string) =>
  Uint8Array.from(atob(dataUrl.split(",")[1] || ""), (ch) => ch.charCodeAt(0));

/** Rotate a local offset (screen coords, y down) clockwise by deg. */
export function rotateOffset(x: number, y: number, deg: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return { x: x * Math.cos(rad) - y * Math.sin(rad), y: x * Math.sin(rad) + y * Math.cos(rad) };
}

/**
 * Original-quality export: copy source PDF pages (text stays
 * selectable) and stamp elements on top with pdf-lib.
 */
export async function exportOriginalPdf(
  pages: SignerPage[],
  elements: PlacedElement[]
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const srcDocs = new Map<ArrayBuffer, PDFDocument>();
  const imgCache = new Map<string, Awaited<ReturnType<typeof out.embedPng>>>();

  for (const page of pages) {
    let pdfPage;
    if (page.kind === "pdf" && page.pdfBytes && page.srcIndex !== undefined) {
      let src = srcDocs.get(page.pdfBytes);
      if (!src) {
        src = await PDFDocument.load(page.pdfBytes, { ignoreEncryption: true });
        srcDocs.set(page.pdfBytes, src);
      }
      const [copied] = await out.copyPages(src, [page.srcIndex]);
      pdfPage = out.addPage(copied);
    } else {
      pdfPage = out.addPage([page.width, page.height]);
      const bytes = dataUrlBytes(page.renderDataUrl);
      const img = page.renderDataUrl.startsWith("data:image/png")
        ? await out.embedPng(bytes)
        : await out.embedJpg(bytes);
      pdfPage.drawImage(img, { x: 0, y: 0, width: page.width, height: page.height });
    }

    const pageEls = elements.filter((e) => e.pageId === page.id).sort(elementOrder);
    for (const el of pageEls) {
      const cx = el.x + el.w / 2;
      const cyTop = el.y + el.h / 2;
      if (el.dataUrl) {
        let img = imgCache.get(el.dataUrl);
        if (!img) {
          const bytes = dataUrlBytes(el.dataUrl);
          img = el.dataUrl.startsWith("data:image/png")
            ? await out.embedPng(bytes)
            : await out.embedJpg(bytes);
          imgCache.set(el.dataUrl, img);
        }
        const corner = rotateOffset(-el.w / 2, el.h / 2, el.rotation);
        pdfPage.drawImage(img, {
          x: cx + corner.x,
          y: page.height - (cyTop + corner.y),
          width: el.w,
          height: el.h,
          rotate: degrees(-el.rotation),
        });
      }
    }
  }
  return out.save({ useObjectStreams: true });
}

/**
 * Size-target export: rasterize every page (text no longer
 * selectable) and step quality/scale down until under target.
 */
export async function exportRasterPdf(
  pages: SignerPage[],
  elements: PlacedElement[],
  targetBytes: number
): Promise<{ bytes: Uint8Array; underTarget: boolean }> {
  const scales = [2, 1.6, 1.3, 1.05, 0.85, 0.65, 0.5];
  const qualities = [0.86, 0.74, 0.62, 0.5, 0.4, 0.32];
  let smallest: Uint8Array | null = null;

  const renderPageJpeg = async (page: SignerPage, scale: number, quality: number) => {
    const c = document.createElement("canvas");
    c.width = Math.round(page.width * scale);
    c.height = Math.round(page.height * scale);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    const base = await loadImage(page.renderDataUrl);
    ctx.drawImage(base, 0, 0, c.width, c.height);
    const els = elements.filter((e) => e.pageId === page.id).sort(elementOrder);
    for (const el of els) {
      ctx.save();
      ctx.translate((el.x + el.w / 2) * scale, (el.y + el.h / 2) * scale);
      ctx.rotate((el.rotation * Math.PI) / 180);
      if (el.dataUrl) {
        const img = await loadImage(el.dataUrl);
        ctx.drawImage(img, (-el.w / 2) * scale, (-el.h / 2) * scale, el.w * scale, el.h * scale);
      }
      ctx.restore();
    }
    return c.toDataURL("image/jpeg", quality);
  };

  for (const scale of scales) {
    for (const quality of qualities) {
      const doc = await PDFDocument.create();
      for (const page of pages) {
        const jpg = await renderPageJpeg(page, scale, quality);
        const img = await doc.embedJpg(dataUrlBytes(jpg));
        const p = doc.addPage([page.width, page.height]);
        p.drawImage(img, { x: 0, y: 0, width: page.width, height: page.height });
      }
      const bytes = await doc.save({ useObjectStreams: true });
      if (!smallest || bytes.length < smallest.length) smallest = bytes;
      if (bytes.length <= targetBytes) return { bytes, underTarget: true };
      // If even the highest quality at this scale is way over, drop scale fast.
      if (quality === qualities[0] && bytes.length > targetBytes * 2.2) break;
    }
  }
  return { bytes: smallest!, underTarget: false };
}

export function signedFileName(original: string): string {
  const base = (original || "document").replace(/\.(pdf|jpe?g|png|webp)$/i, "");
  return `${base}-signed.pdf`;
}
