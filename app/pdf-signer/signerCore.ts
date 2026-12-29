/* PDF Signer core — place photo & signature (plus text/date) on PDF
   pages, entirely in the browser. Nothing is uploaded anywhere.
   Coordinates are PDF points, top-left origin (screen-like); the
   export flips Y for pdf-lib's bottom-left origin. */

import { PDFDocument, StandardFonts, rgb, degrees, type PDFFont } from "pdf-lib";

export type SignerMode = "uti" | "others";
export type ElementKind = "photo" | "sign" | "text" | "date";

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
  dataUrl?: string;
  text?: string;
  fontSize?: number;
  color?: string;
  bold?: boolean;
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

export function todayStamp(d = new Date()): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
}

/** Default placement size for a prepared item on a page (points). */
export function defaultPlacement(
  kind: ElementKind,
  aspect: number,
  page: { width: number; height: number }
): { x: number; y: number; w: number; h: number } {
  let w: number;
  if (kind === "photo") w = Math.min(110, page.width * 0.28);
  else if (kind === "sign") w = Math.min(180, page.width * 0.42);
  else w = Math.min(200, page.width * 0.5);
  const h = kind === "text" || kind === "date" ? 28 : w / Math.max(aspect, 0.05);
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

/** Signature always renders above photo (reference behaviour). */
export function elementOrder(a: PlacedElement, b: PlacedElement): number {
  const rank = (k: ElementKind) => (k === "photo" ? 0 : k === "sign" ? 3 : k === "text" ? 1 : 2);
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
  removeBg: number; // 0..100 light-background removal threshold
  darken: number; // 0..100
  colour: "black" | "darkblue" | "original";
}

/** Turn a signature photo/scan into transparent ink. */
export async function processInk(dataUrl: string, opts: InkOptions): Promise<string> {
  const img = await loadImage(dataUrl);
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, c.width, c.height);
  const d = imageData.data;
  const threshold = 140 + (opts.removeBg / 100) * 110; // 140..250
  const strength = 0.35 + (opts.strength / 100) * 1.15;
  const darkenFactor = 1 - (opts.darken / 100) * 0.75;
  const ink = opts.colour === "black" ? [8, 8, 12] : opts.colour === "darkblue" ? [10, 28, 110] : null;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    let alpha = ((threshold - lum) / Math.max(threshold, 1)) * 255 * strength;
    alpha = Math.max(0, Math.min(255, alpha));
    if (ink) {
      d[i] = ink[0]; d[i + 1] = ink[1]; d[i + 2] = ink[2];
    } else {
      d[i] = Math.round(d[i] * darkenFactor);
      d[i + 1] = Math.round(d[i + 1] * darkenFactor);
      d[i + 2] = Math.round(d[i + 2] * darkenFactor);
    }
    d[i + 3] = Math.round(alpha);
  }
  ctx.putImageData(imageData, 0, 0);
  return trimTransparent(c);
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

/** Typed signature rendered to transparent PNG. */
export function typedSignature(text: string, fontStack: string, colour: string): { dataUrl: string; aspect: number } {
  const c = document.createElement("canvas");
  c.width = 900;
  c.height = 300;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = colour;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let size = 120;
  const setFont = () => { ctx.font = `${size}px ${fontStack}`; };
  setFont();
  while (ctx.measureText(text).width > c.width - 60 && size > 28) {
    size -= 6;
    setFont();
  }
  ctx.fillText(text, c.width / 2, c.height / 2);
  const trimmed = trimTransparent(c);
  return { dataUrl: trimmed, aspect: 3 };
}

export const SIGN_FONTS: { label: string; stack: string }[] = [
  { label: "Handwriting 1", stack: "'Segoe Script','Brush Script MT','Apple Chancery',cursive" },
  { label: "Handwriting 2", stack: "'Comic Sans MS','Segoe Print',cursive" },
  { label: "Handwriting 3", stack: "'Lucida Handwriting','Brush Script MT',cursive" },
  { label: "Classic italic", stack: "italic 'Times New Roman',serif" },
];

/* ---------------- PDF export ---------------- */

const hexRgb = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return rgb(0, 0, 0);
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

const dataUrlBytes = (dataUrl: string) =>
  Uint8Array.from(atob(dataUrl.split(",")[1] || ""), (ch) => ch.charCodeAt(0));

const hasMalayalam = (s: string) => /[\u0D00-\u0D7F]/.test(s);

async function malayalamFont(doc: PDFDocument, bold: boolean): Promise<PDFFont | null> {
  try {
    const fontkit = (await import("@pdf-lib/fontkit")).default;
    doc.registerFontkit(fontkit);
    const res = await fetch(bold ? "/fonts/NotoSansMalayalam-Bold.ttf" : "/fonts/NotoSansMalayalam-Regular.ttf");
    if (!res.ok) return null;
    return await doc.embedFont(await res.arrayBuffer(), { subset: true });
  } catch {
    return null;
  }
}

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
  const helvetica = await out.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await out.embedFont(StandardFonts.HelveticaBold);
  let mlFont: PDFFont | null | undefined;
  let mlBold: PDFFont | null | undefined;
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
      if ((el.kind === "photo" || el.kind === "sign") && el.dataUrl) {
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
      } else if ((el.kind === "text" || el.kind === "date") && el.text) {
        const size = el.fontSize || 14;
        let font: PDFFont = el.bold ? helveticaBold : helvetica;
        if (hasMalayalam(el.text)) {
          if (el.bold) { if (mlBold === undefined) mlBold = await malayalamFont(out, true); if (mlBold) font = mlBold; }
          else { if (mlFont === undefined) mlFont = await malayalamFont(out, false); if (mlFont) font = mlFont; }
        }
        const lines = el.text.split("\n");
        lines.forEach((line, i) => {
          if (!line) return;
          const off = rotateOffset(-el.w / 2, -el.h / 2 + size * 0.85 + i * size * 1.25, el.rotation);
          pdfPage.drawText(line, {
            x: cx + off.x,
            y: page.height - (cyTop + off.y),
            size,
            font,
            color: hexRgb(el.color || "#111827"),
            rotate: degrees(-el.rotation),
          });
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
      if ((el.kind === "photo" || el.kind === "sign") && el.dataUrl) {
        const img = await loadImage(el.dataUrl);
        ctx.drawImage(img, (-el.w / 2) * scale, (-el.h / 2) * scale, el.w * scale, el.h * scale);
      } else if (el.text) {
        const size = (el.fontSize || 14) * scale;
        ctx.font = `${el.bold ? "bold " : ""}${size}px 'Noto Sans Malayalam',Arial,sans-serif`;
        ctx.fillStyle = el.color || "#111827";
        ctx.textBaseline = "top";
        el.text.split("\n").forEach((line, i) => {
          ctx.fillText(line, (-el.w / 2) * scale, (-el.h / 2) * scale + i * size * 1.25);
        });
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
