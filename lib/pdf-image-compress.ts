/**
 * Adaptive compression for form PDF pages (Irfan 2026-12-30):
 * government/site upload limits need each PDF page under ~100 KB
 * (single page <100 KB, Income 2 pages <200 KB), so each captured
 * A4 page is encoded stepwise until it fits a 95 KB/page budget
 * (safety margin under the limit), with a readability floor.
 *
 * Order: colour JPEG first, scale/quality lowered only as needed
 * (signature ink stays blue — Police/Ration fit this way). Dense
 * pages (NCL table, Income) cannot reach the budget as JPEG above
 * the readability floor — Malayalam glyphs are high-frequency — so
 * they fall back to a binarized (black-on-white) 1-bit PNG at high
 * resolution: forms are black text, so this is crisp at 100%/print
 * and far smaller (~35-60 KB at 1.6x layout width); signature ink
 * becomes black. Grayscale JPEG is the last fallback if PNG
 * encoding is unavailable. Deterministic, bounded steps, never
 * throws: if the budget is unreachable, the smallest readable
 * encode is returned so download never fails.
 */
export interface CompressedPageImage {
  dataUrl: string;
  format: "JPEG" | "PNG";
  bytes: number;      // encoded image byte size
  scale: number;      // x the A4 layout width (794px)
  quality: number;    // JPEG quality (1 for PNG)
  grayscale: boolean;
}

/** Per-page PDF budget: 95 KB (upload limit is 100 KB/page). */
export const PDF_PAGE_BUDGET_BYTES = 95 * 1024;
// Leave room for jsPDF page/metadata overhead inside the budget.
const IMAGE_BUDGET_BYTES = PDF_PAGE_BUDGET_BYTES - 5 * 1024;

// [scale x layout width, JPEG quality], best first.
const COLOUR_STEPS: Array<[number, number]> = [
  [1.6, 0.85], [1.5, 0.82], [1.4, 0.8], [1.3, 0.78], [1.25, 0.75], [1.15, 0.72], [1.05, 0.7],
];
const PNG_SCALES = [1.6, 1.5, 1.4, 1.3, 1.25];
const GRAY_STEPS: Array<[number, number]> = [
  [1.3, 0.75], [1.25, 0.72], [1.15, 0.7], [1.05, 0.68], [0.95, 0.65],
];

function scaledCanvas(source: HTMLCanvasElement, layoutWidth: number, scale: number) {
  const width = Math.max(1, Math.round(layoutWidth * scale));
  const height = Math.max(1, Math.round(source.height * (width / source.width)));
  const out = document.createElement("canvas");
  out.width = width; out.height = height;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return { canvas: out, ctx, width, height };
}

const dataUrlBytes = (u: string) =>
  Math.floor(((u.length - u.indexOf(",") - 1) * 3) / 4);

function encodeJpeg(
  source: HTMLCanvasElement, layoutWidth: number,
  scale: number, quality: number, grayscale: boolean,
): CompressedPageImage {
  const { canvas, ctx, width, height } = scaledCanvas(source, layoutWidth, scale);
  if (grayscale) {
    // Luminance + levels: near-white -> white, dark -> black.
    const img = ctx.getImageData(0, 0, width, height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = lum >= 205 ? 255 : lum <= 95 ? 0 : Math.round(((lum - 95) / 110) * 255);
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
  }
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  return { dataUrl, format: "JPEG", bytes: dataUrlBytes(dataUrl), scale, quality, grayscale };
}

/* ---- minimal 1-bit grayscale PNG encoder (canvas PNG is 32-bit) ---- */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
async function encodeBinarizedPng(
  source: HTMLCanvasElement, layoutWidth: number, scale: number,
): Promise<CompressedPageImage> {
  const { ctx, width, height } = scaledCanvas(source, layoutWidth, scale);
  const d = ctx.getImageData(0, 0, width, height).data;
  const rowBytes = Math.ceil(width / 8);
  const raw = new Uint8Array(height * (1 + rowBytes));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + rowBytes); // filter byte 0
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum >= 180) raw[rowStart + 1 + (x >> 3)] |= 0x80 >> (x & 7); // 1 = white
    }
  }
  const stream = new Blob([raw as BlobPart]).stream()
    .pipeThrough(new CompressionStream("deflate"));
  const idat = new Uint8Array(await new Response(stream).arrayBuffer());
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width); dv.setUint32(4, height);
  ihdr[8] = 1; // bit depth 1, colour type 0 (grayscale)
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) { png.set(p, off); off += p.length; }
  let bin = "";
  for (let i = 0; i < png.length; i += 8192) bin += String.fromCharCode(...png.subarray(i, i + 8192));
  return {
    dataUrl: "data:image/png;base64," + btoa(bin), format: "PNG",
    bytes: png.length, scale, quality: 1, grayscale: true,
  };
}

/**
 * Encode a captured A4 page canvas (captured at 2x layout size) as
 * the best-quality image that fits the per-page budget.
 */
export async function compressPageCanvas(
  canvas: HTMLCanvasElement, layoutWidth = 794,
): Promise<CompressedPageImage> {
  let smallest: CompressedPageImage | null = null;
  const consider = (img: CompressedPageImage) => {
    if (!smallest || img.bytes < smallest.bytes) smallest = img;
    return img.bytes <= IMAGE_BUDGET_BYTES ? img : null;
  };
  for (const [scale, quality] of COLOUR_STEPS) {
    const hit = consider(encodeJpeg(canvas, layoutWidth, scale, quality, false));
    if (hit) return hit;
  }
  if (typeof CompressionStream !== "undefined") {
    for (const scale of PNG_SCALES) {
      try {
        const hit = consider(await encodeBinarizedPng(canvas, layoutWidth, scale));
        if (hit) return hit;
      } catch { break; /* fall through to grayscale JPEG */ }
    }
  }
  for (const [scale, quality] of GRAY_STEPS) {
    const hit = consider(encodeJpeg(canvas, layoutWidth, scale, quality, true));
    if (hit) return hit;
  }
  return smallest!;
}
