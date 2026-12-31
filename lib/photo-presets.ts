/**
 * Shared photo/signature presets and image helpers for Photo Studio
 * (reference: akshayaapp resize_image) and the PSC Photo tool
 * (reference: akshayaapp psc_photo / psc_sign).
 *
 * Everything here runs in the browser only — photos are never uploaded,
 * saved to a server, or kept in any history.
 */

export type PhotoKind = "photo" | "signature";

export interface PhotoPreset {
  id: string;
  label: string;
  /** Which Photo Studio mode this preset belongs to ("custom" = either). */
  kind: PhotoKind | "custom";
  width: number;
  height: number;
  /** 0 = no minimum. */
  minKb: number;
  maxKb: number;
  dpi: number;
}

/** Exact reference presets (all 300 DPI; fields stay editable after picking). */
export const PHOTO_PRESETS: PhotoPreset[] = [
  { id: "custom", label: "Custom", kind: "custom", width: 800, height: 600, minKb: 20, maxKb: 200, dpi: 300 },
  { id: "uti-pan-photo", label: "UTI PAN Photo", kind: "photo", width: 213, height: 213, minKb: 0, maxKb: 30, dpi: 300 },
  { id: "uti-pan-signature", label: "UTI PAN Signature", kind: "signature", width: 400, height: 200, minKb: 0, maxKb: 30, dpi: 300 },
  { id: "nsdl-pan-photo", label: "NSDL PAN Photo", kind: "photo", width: 213, height: 213, minKb: 0, maxKb: 50, dpi: 300 },
  { id: "nsdl-pan-signature", label: "NSDL PAN Signature", kind: "signature", width: 400, height: 200, minKb: 0, maxKb: 50, dpi: 300 },
  { id: "upsc-photo", label: "UPSC Photo", kind: "photo", width: 350, height: 350, minKb: 20, maxKb: 300, dpi: 300 },
  { id: "upsc-signature", label: "UPSC Signature", kind: "signature", width: 350, height: 350, minKb: 20, maxKb: 300, dpi: 300 },
  { id: "dl-photo", label: "Driving Licence Photo", kind: "photo", width: 300, height: 300, minKb: 0, maxKb: 100, dpi: 300 },
  { id: "dl-signature", label: "Driving Licence Signature", kind: "signature", width: 400, height: 200, minKb: 0, maxKb: 50, dpi: 300 },
  { id: "ssc-photo", label: "SSC Photo", kind: "photo", width: 200, height: 230, minKb: 20, maxKb: 50, dpi: 300 },
  { id: "ssc-signature", label: "SSC Signature", kind: "signature", width: 140, height: 60, minKb: 10, maxKb: 20, dpi: 300 },
  { id: "rrb-photo", label: "Railway RRB Photo", kind: "photo", width: 320, height: 240, minKb: 20, maxKb: 50, dpi: 300 },
  { id: "rrb-signature", label: "Railway RRB Signature", kind: "signature", width: 320, height: 240, minKb: 10, maxKb: 40, dpi: 300 },
];

export function presetById(id: string): PhotoPreset {
  return PHOTO_PRESETS.find((p) => p.id === id) ?? PHOTO_PRESETS[0];
}

/* ------------------------------------------------------------------ */
/* Image loading                                                       */
/* ------------------------------------------------------------------ */

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image."));
    img.src = src;
  });
}

const clamp255 = (v: number) => Math.min(255, Math.max(0, v));

/* ------------------------------------------------------------------ */
/* Signature cleanup: background removal + blue ink -> black           */
/* ------------------------------------------------------------------ */

export type InkMode = "original" | "black" | "blue";

export interface SignatureOptions {
  /** Make the paper transparent (ink keeps soft, feathered edges). */
  removeBackground: boolean;
  /** "black"/"blue" re-render ink in that colour; "original" keeps ink colour. */
  ink: InkMode;
}

/**
 * Ink strength 0..1 for one pixel. Dark pixels are ink; strongly blue
 * pixels (blue pen on white paper) count as ink even when fairly light.
 */
function inkStrength(r: number, g: number, b: number): number {
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  let s = Math.min(1, Math.max(0, (238 - lum) / 190));
  if (b > r + 14 && b > g + 6) {
    s = Math.max(s, Math.min(1, (b - r) / 85) * 0.95);
  }
  return s;
}

/**
 * Process a signature scan in-browser. Returns a PNG data URL.
 * - removeBackground: paper -> transparent, ink alpha feathered by strength.
 * - ink "black": ink rendered pure black (on white if background kept,
 *   with the paper cleaned to white by the same strength curve).
 * - ink "original" + background kept: returns the source unchanged.
 */
export async function processSignatureImage(
  src: string,
  options: SignatureOptions
): Promise<string> {
  if (!options.removeBackground && options.ink === "original") return src;
  const img = await loadImage(src);
  const MAX = 1600;
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return src;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const s = inkStrength(r, g, b);
    if (options.removeBackground) {
      if (options.ink === "black") {
        px[i] = 0; px[i + 1] = 0; px[i + 2] = 0;
      } else if (options.ink === "blue") {
        px[i] = 0; px[i + 1] = 0; px[i + 2] = 180;
      }
      // Feather: faint paper noise disappears, ink edges stay smooth.
      px[i + 3] = Math.round(255 * Math.min(1, s * 1.25));
    } else {
      // Chosen ink colour on cleaned white paper (strength = darkness).
      const k = Math.min(1, s * 1.2);
      if (options.ink === "blue") {
        px[i] = Math.round(255 * (1 - k));
        px[i + 1] = Math.round(255 * (1 - k));
        px[i + 2] = Math.round(255 - 75 * k);
      } else {
        const v = Math.round(255 * (1 - k));
        px[i] = v; px[i + 1] = v; px[i + 2] = v;
      }
      px[i + 3] = 255;
    }
  }
  ctx.putImageData(data, 0, 0);
  return canvas.toDataURL("image/png");
}

/* ------------------------------------------------------------------ */
/* Lighting (brightness / contrast / shadows / highlights)             */
/* ------------------------------------------------------------------ */

export interface Lighting {
  brightness: number; // -50..50
  contrast: number; // -50..50
  shadows: number; // -50..50
  highlights: number; // -50..50
}

export const NO_LIGHTING: Lighting = { brightness: 0, contrast: 0, shadows: 0, highlights: 0 };

export function lightingIsNeutral(l: Lighting): boolean {
  return l.brightness === 0 && l.contrast === 0 && l.shadows === 0 && l.highlights === 0;
}

/** Apply lighting to a canvas in place (pixel curve, alpha preserved). */
export function applyLightingToCanvas(canvas: HTMLCanvasElement, l: Lighting): void {
  if (lightingIsNeutral(l)) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  const bright = l.brightness * 1.6; // -80..80 levels
  const contrastFactor = (259 * (l.contrast * 2.55 + 255)) / (255 * (259 - l.contrast * 2.55));
  const shadowAmt = l.shadows / 50; // -1..1
  const highlightAmt = l.highlights / 50;
  for (let i = 0; i < px.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      let v = px[i + c];
      const t = v / 255;
      // Shadows lift/crush the dark end, highlights the bright end.
      v += shadowAmt * 70 * (1 - t) * (1 - t) * t * 4 * 0.25 + shadowAmt * 26 * (1 - t) * (1 - t);
      v += highlightAmt * 70 * t * t * (1 - t) * 4 * 0.25 + highlightAmt * 26 * t * t;
      v = contrastFactor * (v - 128) + 128 + bright;
      px[i + c] = clamp255(v);
    }
  }
  ctx.putImageData(data, 0, 0);
}

/** Lighting-adjusted copy of an image as a data URL (for live preview). */
export async function litImageDataUrl(src: string, l: Lighting): Promise<string> {
  if (lightingIsNeutral(l)) return src;
  const img = await loadImage(src);
  const MAX = 900;
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return src;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  applyLightingToCanvas(canvas, l);
  return canvas.toDataURL("image/png");
}

/* ------------------------------------------------------------------ */
/* JPEG export: real DPI metadata + exact Min/Max KB search            */
/* ------------------------------------------------------------------ */

/**
 * Write real JFIF density metadata (units = pixels/inch) so portals and
 * Photoshop read the requested DPI. Pixel dimensions never change.
 */
export async function applyJpegDpi(blob: Blob, dpi: number): Promise<Blob> {
  const input = new Uint8Array(await blob.arrayBuffer());
  if (input.length < 2 || input[0] !== 0xff || input[1] !== 0xd8) return blob;

  let offset = 2;
  while (offset + 4 <= input.length) {
    if (input[offset] !== 0xff) { offset += 1; continue; }
    const marker = input[offset + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const segmentLength = (input[offset + 2] << 8) | input[offset + 3];
    if (segmentLength < 2) break;
    if (
      marker === 0xe0 &&
      segmentLength >= 16 &&
      offset + 2 + segmentLength <= input.length &&
      input[offset + 4] === 0x4a && // J
      input[offset + 5] === 0x46 && // F
      input[offset + 6] === 0x49 && // I
      input[offset + 7] === 0x46 && // F
      input[offset + 8] === 0x00
    ) {
      const result = new Uint8Array(input);
      result[offset + 11] = 1; // units: pixels/inch
      result[offset + 12] = (dpi >> 8) & 0xff;
      result[offset + 13] = dpi & 0xff;
      result[offset + 14] = (dpi >> 8) & 0xff;
      result[offset + 15] = dpi & 0xff;
      return new Blob([result], { type: "image/jpeg" });
    }
    offset += 2 + segmentLength;
  }

  // No JFIF APP0 found — insert one right after SOI.
  const app0 = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x02, 0x01,
    (dpi >> 8) & 0xff, dpi & 0xff,
    (dpi >> 8) & 0xff, dpi & 0xff,
    0x00, 0x00,
  ]);
  const result = new Uint8Array(input.length + app0.length);
  result.set(input.subarray(0, 2), 0);
  result.set(app0, 2);
  result.set(input.subarray(2), 2 + app0.length);
  return new Blob([result], { type: "image/jpeg" });
}

/**
 * Grow a JPEG to at least `minBytes` with standard COM (comment) segments.
 * The image data is untouched — this only meets portals that reject files
 * below a minimum KB (e.g. SSC signature 10–20 KB at 140×60 px, which is
 * naturally ~3 KB). Segments go right after SOI, before the image data.
 */
async function padJpegToMinBytes(blob: Blob, minBytes: number): Promise<Blob> {
  if (blob.size >= minBytes) return blob;
  const input = new Uint8Array(await blob.arrayBuffer());
  if (input.length < 2 || input[0] !== 0xff || input[1] !== 0xd8) return blob;
  let needed = minBytes - blob.size;
  const segments: Uint8Array[] = [];
  while (needed > 0) {
    // Each COM segment: FF FE + 2-byte length (incl. length bytes) + payload.
    const payload = Math.min(needed - 4, 65533);
    if (payload < 0) {
      // 1–3 bytes short: one tiny segment overshoots by a few bytes,
      // still far inside any Max limit that also has a Min.
      segments.push(new Uint8Array([0xff, 0xfe, 0x00, 0x02]));
      needed = 0;
      break;
    }
    const seg = new Uint8Array(payload + 4);
    seg[0] = 0xff; seg[1] = 0xfe;
    seg[2] = ((payload + 2) >> 8) & 0xff;
    seg[3] = (payload + 2) & 0xff;
    seg.fill(0x20, 4);
    segments.push(seg);
    needed -= payload + 4;
  }
  const padLength = segments.reduce((n, s) => n + s.length, 0);
  const result = new Uint8Array(input.length + padLength);
  result.set(input.subarray(0, 2), 0);
  let at = 2;
  for (const seg of segments) { result.set(seg, at); at += seg.length; }
  result.set(input.subarray(2), at);
  return new Blob([result], { type: "image/jpeg" });
}

export interface JpegExportResult {
  blob: Blob;
  sizeKb: number;
  /** True when the final file sits inside [minKb, maxKb]. */
  withinRange: boolean;
  quality: number;
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/**
 * Encode a canvas as JPEG landing inside [minKb, maxKb] at the best
 * quality that fits: binary-search quality against Max, then (only if
 * still below Min at top quality) pad with COM segments to reach Min.
 * DPI metadata is applied before measuring, so the reported size is the
 * exact downloaded file.
 */
export async function encodeJpegInRange(
  canvas: HTMLCanvasElement,
  opts: { minKb: number; maxKb: number; dpi?: number }
): Promise<JpegExportResult | null> {
  const minBytes = Math.max(0, opts.minKb) * 1024;
  const maxBytes = opts.maxKb > 0 ? opts.maxKb * 1024 : Infinity;
  const dpi = opts.dpi ?? 300;

  const encode = async (quality: number): Promise<Blob | null> => {
    const raw = await canvasToJpegBlob(canvas, quality);
    return raw ? applyJpegDpi(raw, dpi) : null;
  };

  let best = await encode(0.98);
  if (!best) return null;
  let bestQuality = 0.98;

  if (best.size > maxBytes) {
    // Highest quality whose file still fits under Max.
    let lo = 0.02, hi = 0.98;
    let fitted: Blob | null = null;
    let fittedQuality = lo;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      const blob = await encode(mid);
      if (!blob) break;
      if (blob.size <= maxBytes) {
        fitted = blob;
        fittedQuality = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    if (fitted) {
      best = fitted;
      bestQuality = fittedQuality;
    } else {
      const smallest = await encode(0.02);
      if (smallest) { best = smallest; bestQuality = 0.02; }
    }
  }

  if (best.size < minBytes) {
    best = await padJpegToMinBytes(best, Math.ceil(minBytes) + 64);
  }

  return {
    blob: best,
    sizeKb: best.size / 1024,
    withinRange: best.size >= minBytes && best.size <= maxBytes,
    quality: bestQuality,
  };
}

export function formatKb(kb: number): string {
  return kb >= 100 ? kb.toFixed(0) : kb.toFixed(1);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
