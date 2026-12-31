/**
 * PDF engine for PDF Tools. Everything runs in the browser:
 * pdf.js renders, pdf-lib assembles, qpdf (WASM) optimises/unlocks.
 * Files are never sent to a server and never saved anywhere.
 */
import {
  A4,
  PAPER_POINTS,
  clamp,
  levelParams,
  searchLargestUnder,
  targetParams,
} from "./core";
import {
  canvasToBytes,
  cleanBackgroundInPlace,
  fileToCanvas,
  makeCanvas,
  scaledCanvas,
} from "./image";

/* eslint-disable @typescript-eslint/no-explicit-any */

let pdfjsPromise: Promise<any> | null = null;
export async function loadPdfJs(): Promise<any> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

export async function openPdf(bytes: Uint8Array, password?: string): Promise<any> {
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({
    data: bytes.slice(0),
    ...(password ? { password } : {}),
  });
  return task.promise;
}

export async function pdfPageCount(bytes: Uint8Array): Promise<number> {
  const doc = await openPdf(bytes);
  const n = doc.numPages as number;
  await doc.destroy?.();
  return n;
}

export interface PageSize { w: number; h: number }

export async function renderPage(
  doc: any,
  pageNumber: number, // 1-based
  scale: number,
  extraRotate = 0,
): Promise<{ canvas: HTMLCanvasElement; size: PageSize }> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const rotation = ((page.rotate || 0) + extraRotate) % 360;
  const viewport = page.getViewport({ scale, rotation });
  const canvas = makeCanvas(viewport.width, viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, viewport } as any).promise;
  const swapped = rotation % 180 !== 0;
  return {
    canvas,
    size: swapped ? { w: base.height, h: base.width } : { w: base.width, h: base.height },
  };
}

export async function pdfThumbnail(
  bytes: Uint8Array,
  maxWidth = 220,
): Promise<string | null> {
  try {
    const doc = await openPdf(bytes);
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const { canvas } = await renderPage(doc, 1, maxWidth / base.width);
    const url = canvas.toDataURL("image/jpeg", 0.8);
    await doc.destroy?.();
    return url;
  } catch {
    return null;
  }
}

export async function pageThumbnails(
  bytes: Uint8Array,
  maxWidth = 260,
  onProgress?: (done: number, total: number) => void,
): Promise<Array<{ thumb: string; size: PageSize }>> {
  const doc = await openPdf(bytes);
  const out: Array<{ thumb: string; size: PageSize }> = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const { canvas, size } = await renderPage(doc, i, maxWidth / base.width);
    out.push({ thumb: canvas.toDataURL("image/jpeg", 0.82), size });
    onProgress?.(i, doc.numPages);
  }
  await doc.destroy?.();
  return out;
}

/* ------------------------------------------------------------------ */
/* qpdf (WASM) — stream optimisation + password removal, in-browser    */
/* ------------------------------------------------------------------ */

async function qpdfRun(
  bytes: Uint8Array,
  args: string[],
): Promise<Uint8Array | null> {
  try {
    const mod: any = await import("@wasm-zoo/qpdf");
    const qpdf = await mod.load();
    try {
      const result = await qpdf.exec(["/input.pdf", "/output.pdf", ...args], {
        files: [{ name: "/input.pdf", data: bytes }],
        outputs: ["/output.pdf"],
      });
      const out = result?.files?.[0]?.data as Uint8Array | undefined;
      return out && out.length ? new Uint8Array(out) : null;
    } finally {
      qpdf.dispose?.();
    }
  } catch {
    return null;
  }
}

/** Lossless stream recompression; keeps text selectable. */
export async function qpdfOptimise(bytes: Uint8Array): Promise<Uint8Array | null> {
  return qpdfRun(bytes, [
    "--object-streams=generate",
    "--compress-streams=y",
    "--recompress-flate",
    "--compression-level=9",
    "--normalize-content=y",
  ]);
}

/* ------------------------------------------------------------------ */
/* Compress                                                            */
/* ------------------------------------------------------------------ */

export interface CompressOptions {
  mode: "level" | "target";
  level: number; // 0..100
  targetKB: number;
  preserveText: boolean;
}

export interface CompressResult {
  bytes: Uint8Array;
  note: string;
  method: "original" | "text" | "raster";
}

async function buildRasterPdf(
  pages: Array<{ canvas: HTMLCanvasElement; size: PageSize }>,
  downscale: number,
  quality: number,
  cleanBg: boolean,
): Promise<{ bytes: Uint8Array; imageBytes: number }> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  let imageBytes = 0;
  for (const p of pages) {
    let canvas = p.canvas;
    if (downscale < 0.999) {
      canvas = scaledCanvas(p.canvas, p.canvas.width * downscale, p.canvas.height * downscale);
    }
    if (cleanBg) {
      if (canvas === p.canvas) canvas = scaledCanvas(p.canvas, p.canvas.width, p.canvas.height);
      cleanBackgroundInPlace(canvas);
    }
    const jpg = await canvasToBytes(canvas, "image/jpeg", quality);
    imageBytes += jpg.length;
    const img = await doc.embedJpg(jpg);
    const page = doc.addPage([p.size.w, p.size.h]);
    page.drawImage(img, { x: 0, y: 0, width: p.size.w, height: p.size.h });
  }
  const bytes = await doc.save({ useObjectStreams: true });
  return { bytes, imageBytes };
}

export async function compressPdf(
  input: Uint8Array,
  opts: CompressOptions,
  onProgress?: (msg: string) => void,
): Promise<CompressResult> {
  const targetBytes =
    opts.mode === "target" ? Math.max(8, Math.round(opts.targetKB * 1024)) : null;

  // Already under target: keep the original untouched (best quality).
  if (targetBytes && input.length <= targetBytes) {
    return {
      bytes: input,
      method: "original",
      note: "Already under the target size — original kept as-is.",
    };
  }

  // Preserve-text path first: lossless qpdf stream compression.
  let textResult: Uint8Array | null = null;
  if (opts.preserveText) {
    onProgress?.("Trying text-preserving compression…");
    textResult = await qpdfOptimise(input);
    if (textResult && targetBytes && textResult.length <= targetBytes) {
      return {
        bytes: textResult,
        method: "text",
        note: "Text preserved (selectable) and inside the target size.",
      };
    }
  }

  onProgress?.("Rendering pages…");
  const doc = await openPdf(input);
  const baseScale =
    opts.mode === "target" ? 200 / 72 : levelParams(opts.level).renderScale;
  const pages: Array<{ canvas: HTMLCanvasElement; size: PageSize }> = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    // Cap the base render so huge pages stay manageable in memory.
    const scale = Math.min(baseScale, 1900 / base.width);
    pages.push(await renderPage(doc, i, scale));
    onProgress?.(`Rendering page ${i} of ${doc.numPages}…`);
  }
  await doc.destroy?.();

  const cleanBg = opts.preserveText; // clean background fallback look

  if (!targetBytes) {
    const { quality } = levelParams(opts.level);
    onProgress?.("Compressing…");
    const { bytes } = await buildRasterPdf(pages, 1, quality, cleanBg);
    if (textResult && textResult.length <= bytes.length) {
      return { bytes: textResult, method: "text", note: "Text preserved (selectable)." };
    }
    if (bytes.length >= input.length && input.length > 0) {
      return {
        bytes: input,
        method: "original",
        note: "This PDF is already well compressed — original kept.",
      };
    }
    return {
      bytes,
      method: "raster",
      note: opts.preserveText
        ? "Text could not be kept at this size, so pages were cleaned and compressed as images."
        : "Compressed as images.",
    };
  }

  // Target mode: binary-search downscale+quality so the finished PDF
  // lands just under the target (aim >=95% of it when source is bigger).
  onProgress?.("Fitting to target size…");
  const overhead = 700 + pages.length * 420; // pdf-lib structure estimate
  const budget = Math.max(4096, targetBytes - overhead);
  const cache = new Map<string, number>();
  const measure = async (t: number): Promise<number> => {
    const { downscale, quality } = targetParams(t);
    const key = `${downscale.toFixed(3)}|${quality.toFixed(3)}`;
    if (!cache.has(key)) {
      let total = 0;
      for (const p of pages) {
        const c =
          downscale < 0.999
            ? scaledCanvas(p.canvas, p.canvas.width * downscale, p.canvas.height * downscale)
            : p.canvas;
        total += (await canvasToBytes(c, "image/jpeg", quality)).length;
      }
      cache.set(key, total);
    }
    return cache.get(key)!;
  };
  const iterations = pages.length > 8 ? 7 : 10;
  const found = await searchLargestUnder(measure, budget, { iterations });
  let t = found.t;
  let built = await buildRasterPdf(
    pages,
    targetParams(t).downscale,
    targetParams(t).quality,
    cleanBg,
  );
  // Correct for estimate error: nudge t until the real file is just
  // under target (never over if we can help it, as close as possible).
  for (let attempt = 0; attempt < 5; attempt++) {
    const size = built.bytes.length;
    if (size <= targetBytes && size >= targetBytes * 0.95) break;
    if (size > targetBytes && t <= 0.001) break;
    if (size < targetBytes * 0.95 && t >= 0.999) break;
    const ratio = Math.sqrt(targetBytes / Math.max(1, size));
    const nextT = clamp(t * clamp(ratio, 0.55, 1.8), 0, 1);
    if (Math.abs(nextT - t) < 0.004) break;
    const candidate = await buildRasterPdf(
      pages,
      targetParams(nextT).downscale,
      targetParams(nextT).quality,
      cleanBg,
    );
    // Accept only if it improves closeness without going over.
    const better =
      candidate.bytes.length <= targetBytes &&
      (size > targetBytes || candidate.bytes.length > size);
    if (!better && size <= targetBytes) break;
    t = nextT;
    built = candidate;
    if (built.bytes.length <= targetBytes && size > targetBytes) {
      // keep nudging up towards the target on the next loop
    }
  }

  if (textResult && textResult.length <= targetBytes && textResult.length >= built.bytes.length * 0.6) {
    return {
      bytes: textResult,
      method: "text",
      note: "Text preserved (selectable) and inside the target size.",
    };
  }
  const pct = Math.round((built.bytes.length / targetBytes) * 100);
  return {
    bytes: built.bytes,
    method: "raster",
    note:
      built.bytes.length <= targetBytes
        ? `Fitted to ${pct}% of the ${opts.targetKB} KB target${opts.preserveText ? " (clean-background images; text could not be kept at this size)" : ""}.`
        : `Smallest readable size reached — still above the ${opts.targetKB} KB target. Try a bigger target.`,
  };
}

/** Apply compress options to an already-built PDF (other modes). */
export async function maybeCompress(
  bytes: Uint8Array,
  enabled: boolean,
  opts: CompressOptions,
  onProgress?: (msg: string) => void,
): Promise<Uint8Array> {
  if (!enabled) return bytes;
  const res = await compressPdf(bytes, opts, onProgress);
  return res.bytes.length < bytes.length || opts.mode === "target" ? res.bytes : bytes;
}

/* ------------------------------------------------------------------ */
/* Merge / Split / Rearrange                                           */
/* ------------------------------------------------------------------ */

export interface MergeItem {
  name: string;
  bytes: Uint8Array;
  isPdf: boolean;
  file?: Blob;
}

export async function mergeFiles(items: MergeItem[]): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const out = await PDFDocument.create();
  for (const item of items) {
    if (item.isPdf) {
      const src = await PDFDocument.load(item.bytes.slice(0), { ignoreEncryption: true });
      const copied = await out.copyPages(src, src.getPageIndices());
      copied.forEach((p) => out.addPage(p));
    } else {
      const canvas = await fileToCanvas(item.file || new Blob([item.bytes as BlobPart]));
      const jpg = await canvasToBytes(canvas, "image/jpeg", 0.92);
      const img = await out.embedJpg(jpg);
      // Image page: A4-ish width, keep aspect (fit within A4 box).
      const scale = Math.min(A4.w / canvas.width, A4.h / canvas.height);
      const w = canvas.width * scale;
      const h = canvas.height * scale;
      const page = out.addPage([A4.w, A4.h]);
      page.drawImage(img, { x: (A4.w - w) / 2, y: (A4.h - h) / 2, width: w, height: h });
    }
  }
  return out.save({ useObjectStreams: true });
}

export async function extractPages(
  bytes: Uint8Array,
  groups: number[][],
): Promise<Uint8Array[]> {
  const { PDFDocument } = await import("pdf-lib");
  const src = await PDFDocument.load(bytes.slice(0), { ignoreEncryption: true });
  const results: Uint8Array[] = [];
  for (const group of groups) {
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, group);
    copied.forEach((p) => out.addPage(p));
    results.push(await out.save({ useObjectStreams: true }));
  }
  return results;
}

/* ------------------------------------------------------------------ */
/* Crop / Resize to A4 / Image to PDF / PDF to Image / Unlock          */
/* ------------------------------------------------------------------ */

export interface PageCrop {
  /** Normalised 0..1 box relative to the (rotated) page. */
  x: number; y: number; w: number; h: number;
}

export async function cropPdf(
  bytes: Uint8Array,
  crops: Array<PageCrop | null>,
  rotations: number[],
  keepOnlyCropped: boolean,
  onProgress?: (msg: string) => void,
): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await openPdf(bytes);
  const out = await PDFDocument.create();
  for (let i = 1; i <= doc.numPages; i++) {
    onProgress?.(`Cropping page ${i} of ${doc.numPages}…`);
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(200 / 72, 2000 / base.width);
    const { canvas, size } = await renderPage(doc, i, scale, rotations[i - 1] || 0);
    const crop = crops[i - 1];
    let region = canvas;
    let regionPt = { w: size.w, h: size.h };
    if (crop) {
      const rx = clamp(crop.x, 0, 1) * canvas.width;
      const ry = clamp(crop.y, 0, 1) * canvas.height;
      const rw = Math.max(8, clamp(crop.w, 0.01, 1) * canvas.width);
      const rh = Math.max(8, clamp(crop.h, 0.01, 1) * canvas.height);
      region = makeCanvas(rw, rh);
      const rctx = region.getContext("2d")!;
      rctx.fillStyle = "#ffffff";
      rctx.fillRect(0, 0, region.width, region.height);
      rctx.drawImage(canvas, -rx, -ry);
      regionPt = { w: size.w * clamp(crop.w, 0.01, 1), h: size.h * clamp(crop.h, 0.01, 1) };
    }
    const jpg = await canvasToBytes(region, "image/jpeg", 0.92);
    const img = await out.embedJpg(jpg);
    if (keepOnlyCropped) {
      const pageOut = out.addPage([regionPt.w, regionPt.h]);
      pageOut.drawImage(img, { x: 0, y: 0, width: regionPt.w, height: regionPt.h });
    } else {
      // Place on a white A4 sheet (orientation follows the crop),
      // centred with a small margin — ready to print directly.
      const landscape = regionPt.w > regionPt.h;
      const sheet = landscape ? { w: A4.h, h: A4.w } : A4;
      const margin = 24;
      const fit = Math.min(
        (sheet.w - margin * 2) / regionPt.w,
        (sheet.h - margin * 2) / regionPt.h,
        1.6,
      );
      const w = regionPt.w * fit;
      const h = regionPt.h * fit;
      const pageOut = out.addPage([sheet.w, sheet.h]);
      pageOut.drawImage(img, {
        x: (sheet.w - w) / 2,
        y: (sheet.h - h) / 2,
        width: w,
        height: h,
      });
    }
  }
  await doc.destroy?.();
  return out.save({ useObjectStreams: true });
}

export async function resizeToA4(
  bytes: Uint8Array,
  keepLarger: boolean,
): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const src = await PDFDocument.load(bytes.slice(0), { ignoreEncryption: true });
  const out = await PDFDocument.create();
  for (const srcPage of src.getPages()) {
    const { width, height } = srcPage.getSize();
    const landscape = width > height;
    const sheet = landscape ? { w: A4.h, h: A4.w } : A4;
    if (keepLarger && width >= sheet.w && height >= sheet.h) {
      const [copied] = await out.copyPages(src, [src.getPages().indexOf(srcPage)]);
      out.addPage(copied);
      continue;
    }
    const embedded = await out.embedPage(srcPage);
    const fit = Math.min(sheet.w / width, sheet.h / height);
    const w = width * fit;
    const h = height * fit;
    const page = out.addPage([sheet.w, sheet.h]);
    page.drawPage(embedded, { x: (sheet.w - w) / 2, y: (sheet.h - h) / 2, width: w, height: h });
  }
  return out.save({ useObjectStreams: true });
}

export async function imagesToPdf(
  files: Blob[],
  sizeKey: string,
  landscape: boolean,
  marginMm: number,
  onProgress?: (msg: string) => void,
): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const out = await PDFDocument.create();
  const marginPt = (Math.max(0, marginMm) / 25.4) * 72;
  for (let i = 0; i < files.length; i++) {
    onProgress?.(`Adding image ${i + 1} of ${files.length}…`);
    const canvas = await fileToCanvas(files[i]);
    const jpg = await canvasToBytes(canvas, "image/jpeg", 0.92);
    const img = await out.embedJpg(jpg);
    if (sizeKey === "Original") {
      // 96dpi pixels -> points, margin added around.
      const w = (canvas.width / 96) * 72;
      const h = (canvas.height / 96) * 72;
      const page = out.addPage([w + marginPt * 2, h + marginPt * 2]);
      page.drawImage(img, { x: marginPt, y: marginPt, width: w, height: h });
    } else {
      const paper = PAPER_POINTS[sizeKey] || PAPER_POINTS.A4;
      const sheet = landscape ? { w: paper.h, h: paper.w } : paper;
      const availW = Math.max(10, sheet.w - marginPt * 2);
      const availH = Math.max(10, sheet.h - marginPt * 2);
      const fit = Math.min(availW / canvas.width, availH / canvas.height);
      const w = canvas.width * fit;
      const h = canvas.height * fit;
      const page = out.addPage([sheet.w, sheet.h]);
      page.drawImage(img, {
        x: (sheet.w - w) / 2,
        y: (sheet.h - h) / 2,
        width: w,
        height: h,
      });
    }
  }
  return out.save({ useObjectStreams: true });
}

export async function pdfToImagesZip(
  bytes: Uint8Array,
  base: string,
  format: "jpg" | "png",
  dpi: number,
  compress: boolean,
  onProgress?: (msg: string) => void,
): Promise<{ blob: Blob; count: number }> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const doc = await openPdf(bytes);
  const pad = String(doc.numPages).length;
  for (let i = 1; i <= doc.numPages; i++) {
    onProgress?.(`Converting page ${i} of ${doc.numPages}…`);
    const { canvas } = await renderPage(doc, i, dpi / 72);
    const imgBytes = await canvasToBytes(
      canvas,
      format === "jpg" ? "image/jpeg" : "image/png",
      format === "jpg" ? (compress ? 0.7 : 0.92) : undefined,
    );
    zip.file(`${base}-page-${String(i).padStart(pad, "0")}.${format}`, imgBytes);
  }
  const count = doc.numPages as number;
  await doc.destroy?.();
  const blob = await zip.generateAsync({ type: "blob" });
  return { blob, count };
}

export async function makeZip(
  entries: Array<{ name: string; bytes: Uint8Array }>,
): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  entries.forEach((e) => zip.file(e.name, e.bytes));
  return zip.generateAsync({ type: "blob" });
}

export interface UnlockResult {
  bytes: Uint8Array;
  method: "qpdf" | "render";
  note: string;
}

/**
 * Remove a known password entirely in the browser (qpdf WASM).
 * Falls back to rendering pages with pdf.js if qpdf cannot load —
 * the file is NEVER sent to a server either way.
 */
export async function unlockPdf(
  bytes: Uint8Array,
  password: string,
  onProgress?: (msg: string) => void,
): Promise<UnlockResult> {
  onProgress?.("Unlocking in your browser…");
  const args = password
    ? [`--password=${password}`, "--decrypt"]
    : ["--decrypt"];
  const out = await qpdfRun(bytes, args);
  if (out) {
    return {
      bytes: out,
      method: "qpdf",
      note: "Password removed in your browser — text and quality kept exactly.",
    };
  }
  // Fallback: open with pdf.js (throws if the password is wrong) and
  // rebuild from rendered pages.
  onProgress?.("Rebuilding pages in your browser…");
  let doc: any;
  try {
    doc = await openPdf(bytes, password || undefined);
  } catch {
    throw new Error(
      password
        ? "Wrong password, or this PDF uses protection we cannot remove. Check the password and try again."
        : "This PDF needs its password. Type the password and try again.",
    );
  }
  const { PDFDocument } = await import("pdf-lib");
  const outDoc = await PDFDocument.create();
  for (let i = 1; i <= doc.numPages; i++) {
    onProgress?.(`Rebuilding page ${i} of ${doc.numPages}…`);
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(200 / 72, 2000 / base.width);
    const { canvas, size } = await renderPage(doc, i, scale);
    const jpg = await canvasToBytes(canvas, "image/jpeg", 0.92);
    const img = await outDoc.embedJpg(jpg);
    const p = outDoc.addPage([size.w, size.h]);
    p.drawImage(img, { x: 0, y: 0, width: size.w, height: size.h });
  }
  await doc.destroy?.();
  return {
    bytes: await outDoc.save({ useObjectStreams: true }),
    method: "render",
    note: "Unlocked by rebuilding pages in your browser — pages are images now, so text is not selectable.",
  };
}
