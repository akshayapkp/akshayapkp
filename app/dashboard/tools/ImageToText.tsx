"use client";

/* Image & PDF To Text — layout-preserving OCR (Area 12 upgrade).
   - PDF text layer first (exact text, positioned, no OCR).
   - Scanned pages / images: in-browser Tesseract eng+mal with
     preprocessing variants + retry (contrast -> binarize -> sparse),
     deskew, upscale. Documents never leave this computer; only the
     OCR engine/language data download once from CDN (see core note).
   - Result is a Word-like white page: background removed, text only,
     each line at its original position/alignment/size, editable.
   - History (receipt OCR) and Work Status save kept as before. */

import { confirmPopup } from "@/lib/components/AppPopup";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowLeft, ChevronLeft,
  ChevronRight, Copy, Download, Eraser, FileText, History, Loader2, Printer,
  Save, ScanText, Sparkles, Trash2,
} from "lucide-react";
import { extractWorkData } from "@/app/dashboard/work-status/parser";
import { addWork } from "@/app/dashboard/work-status/storage";
import {
  OCR_FIRST_USE_NOTE, OCR_VARIANTS, cleanSpaces, countStats, emptyResultError,
  friendlyOcrError, isUsableOcr, isUsableTextLayer, pagePlainText,
  pdfItemsToBlocks, plainTextFromPages, scoreOcrText, tesseractBlocksToLayout,
  type BlockAlign, type FriendlyOcrError, type LayoutBlock, type LayoutPage,
  type OcrVariantId,
} from "./imageToTextCore";

interface ImageToTextProps {
  onClose: () => void;
  standalone?: boolean;
}

/* ---------- canvas preprocessing ---------- */

function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Draw source onto white, upscaled so small photos reach OCR size. */
function baseCanvas(source: CanvasImageSource, sw: number, sh: number) {
  const targetW = Math.min(3400, Math.max(sw, Math.min(2200, sw * 2)));
  const scale = targetW / sw;
  const c = makeCanvas(sw * scale, sh * scale);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

function toGrey(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const grey = new Uint8ClampedArray(w * h);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    grey[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  }
  return { img, grey };
}

function writeGrey(ctx: CanvasRenderingContext2D, img: ImageData, grey: Uint8ClampedArray) {
  const d = img.data;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    d[i] = d[i + 1] = d[i + 2] = grey[p];
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/** Variant 1: greyscale + percentile contrast stretch (fixes faded /
    low-contrast photos, the commonest silent-empty cause). */
function contrastVariant(src: HTMLCanvasElement) {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(src, 0, 0);
  const { img, grey } = toGrey(ctx, c.width, c.height);
  const hist = new Array(256).fill(0);
  for (const v of grey) hist[v]++;
  const total = grey.length;
  let lo = 0, hi = 255, acc = 0;
  while (lo < 255 && acc < total * 0.01) acc += hist[lo++];
  acc = 0;
  while (hi > 0 && acc < total * 0.01) acc += hist[hi--];
  const range = Math.max(1, hi - lo);
  for (let p = 0; p < grey.length; p++) {
    grey[p] = Math.min(255, Math.max(0, ((grey[p] - lo) / range) * 255));
  }
  writeGrey(ctx, img, grey);
  return c;
}

/** Variant 2: Otsu binarisation (fixes shadows / coloured paper). */
function binarizeVariant(src: HTMLCanvasElement) {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(src, 0, 0);
  const { img, grey } = toGrey(ctx, c.width, c.height);
  const hist = new Array(256).fill(0);
  for (const v of grey) hist[v]++;
  const total = grey.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, maxVar = -1, threshold = 180;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const between = wB * wF * (sumB / wB - (sum - sumB) / wF) ** 2;
    if (between > maxVar) { maxVar = between; threshold = i; }
  }
  for (let p = 0; p < grey.length; p++) grey[p] = grey[p] > threshold ? 255 : 0;
  writeGrey(ctx, img, grey);
  return c;
}

/** Deskew: projection-profile search on a downscaled binarised copy.
    Returns a rotated canvas only when a clear tilt (>=0.6°) is found. */
function deskew(src: HTMLCanvasElement): HTMLCanvasElement {
  try {
    const scale = Math.min(1, 700 / src.width);
    const w = Math.round(src.width * scale), h = Math.round(src.height * scale);
    const small = makeCanvas(w, h);
    const sctx = small.getContext("2d")!;
    sctx.drawImage(src, 0, 0, w, h);
    const { grey } = toGrey(sctx, w, h);
    const ink: [number, number][] = [];
    for (let y = 0; y < h; y += 2)
      for (let x = 0; x < w; x += 2)
        if (grey[y * w + x] < 140) ink.push([x, y]);
    if (ink.length < 400) return src;
    let bestAngle = 0, bestScore = -1;
    for (let deg = -6; deg <= 6; deg += 0.5) {
      const rad = (deg * Math.PI) / 180;
      const sin = Math.sin(rad), cos = Math.cos(rad);
      const rows = new Map<number, number>();
      for (const [x, y] of ink) {
        const ry = Math.round(-x * sin + y * cos);
        rows.set(ry, (rows.get(ry) || 0) + 1);
      }
      let score = 0;
      for (const n of rows.values()) score += n * n;
      if (score > bestScore) { bestScore = score; bestAngle = deg; }
    }
    if (Math.abs(bestAngle) < 0.6) return src;
    const rad = (bestAngle * Math.PI) / 180;
    const c = makeCanvas(src.width, src.height);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate(rad);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    return c;
  } catch {
    return src;
  }
}

/* ---------- component ---------- */

export default function ImageToTextTool({ onClose, standalone = false }: ImageToTextProps) {
  const [file, setFile] = useState<File | null>(null);
  const [pages, setPages] = useState<LayoutPage[]>([]);
  const [originals, setOriginals] = useState<string[]>([]);
  const [pageIdx, setPageIdx] = useState(0);
  const [view, setView] = useState<"layout" | "plain">("layout");
  const [plainOverride, setPlainOverride] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [alignScope, setAlignScope] = useState<"selected" | "all">("selected");
  const [showOriginal, setShowOriginal] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [error, setError] = useState<FriendlyOcrError | null>(null);
  const [warning, setWarning] = useState("");
  const [message, setMessage] = useState("");
  const [workMessage, setWorkMessage] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [historyItems, setHistoryItems] = useState<Array<{ id: string; extracted_text: string; created_at: string; status: string }>>([]);
  const [selectedHistoryId, setSelectedHistoryId] = useState("");
  const [historyText, setHistoryText] = useState("");
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyMessage, setHistoryMessage] = useState("");
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const runSeq = useRef(0);

  const plainText = plainOverride ?? plainTextFromPages(pages);
  const stats = countStats(plainText);
  const page = pages[pageIdx];
  const selectedBlock = page?.blocks.find((b) => b.id === selectedId) || null;

  useEffect(() => () => { originals.forEach((u) => { if (u.startsWith("blob:")) URL.revokeObjectURL(u); }); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []);

  /* ----- history (unchanged behaviour) ----- */
  const loadHistory = async () => {
    setHistoryBusy(true); setHistoryMessage("");
    try {
      const response = await fetch("/api/receipt-ocr", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "History load failed.");
      setHistoryItems(result.data || []);
      if (selectedHistoryId) {
        const selected = (result.data || []).find((item: { id: string }) => item.id === selectedHistoryId);
        if (selected) setHistoryText((selected as { extracted_text: string }).extracted_text);
      }
    } catch (e) {
      setHistoryMessage(e instanceof Error ? e.message : "History തുറക്കാൻ കഴിഞ്ഞില്ല.");
    } finally { setHistoryBusy(false); }
  };
  const saveHistoryText = async () => {
    if (!selectedHistoryId) return;
    setHistoryBusy(true);
    try {
      const response = await fetch("/api/receipt-ocr", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: selectedHistoryId, text: historyText }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Save failed.");
      setHistoryMessage("മാറ്റങ്ങൾ സൂക്ഷിച്ചു.");
      await loadHistory();
    } catch (e) { setHistoryMessage(e instanceof Error ? e.message : "സൂക്ഷിക്കാൻ കഴിഞ്ഞില്ല."); }
    finally { setHistoryBusy(false); }
  };
  const deleteHistoryItem = async (id: string) => {
    if (!await confirmPopup("ഈ History item ഡിലീറ്റ് ചെയ്യണോ?")) return;
    setHistoryBusy(true);
    try {
      const response = await fetch("/api/receipt-ocr?id=" + encodeURIComponent(id), { method: "DELETE" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Delete failed.");
      if (selectedHistoryId === id) { setSelectedHistoryId(""); setHistoryText(""); }
      await loadHistory();
    } catch (e) { setHistoryMessage(e instanceof Error ? e.message : "ഡിലീറ്റ് ചെയ്യാൻ കഴിഞ്ഞില്ല."); }
    finally { setHistoryBusy(false); }
  };
  const clearHistory = async () => {
    if (!await confirmPopup("എല്ലാ Receipt OCR History-യും സ്ഥിരമായി Clear ചെയ്യണോ?")) return;
    setHistoryBusy(true);
    try {
      const response = await fetch("/api/receipt-ocr", { method: "DELETE" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Clear failed.");
      setHistoryItems([]); setSelectedHistoryId(""); setHistoryText(""); setHistoryMessage("History clear ചെയ്തു.");
    } catch (e) { setHistoryMessage(e instanceof Error ? e.message : "History clear ചെയ്യാൻ കഴിഞ്ഞില്ല."); }
    finally { setHistoryBusy(false); }
  };

  /* ----- OCR engine ----- */
  const ocrCanvas = useCallback(async (
    source: HTMLCanvasElement,
    onStage: (label: string, pct: number) => void,
  ): Promise<LayoutPage> => {
    const { createWorker } = await import("tesseract.js");
    const stageRef = { current: "" };
    let attemptPct = 0;
    const logger = (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") {
        onStage(stageRef.current, Math.round(attemptPct + (m.progress || 0) * 30));
      } else if (m.status.includes("loading") || m.status.includes("initializ")) {
        onStage("OCR engine തയ്യാറാക്കുന്നു… (first time downloads language data)", 5);
      }
    };
    let worker;
    try {
      worker = await createWorker("eng+mal", undefined, { logger } as never);
    } catch (firstError) {
      // Default CDN unreachable (blocked/slow) is a known cause of
      // "OCR returns nothing" — retry once via alternate CDNs before
      // giving up with the friendly error.
      console.warn("OCR CDN fallback", firstError);
      onStage("OCR engine വേറെ വഴിയിൽ download ചെയ്യുന്നു…", 5);
      worker = await createWorker("eng+mal", undefined, {
        logger,
        workerPath: "https://unpkg.com/tesseract.js@7.0.0/dist/worker.min.js",
        corePath: "https://unpkg.com/tesseract.js-core@7.0.0",
        langPath: "https://cdn.jsdelivr.net/gh/naptha/tessdata@gh-pages/4.0.0",
      } as never);
    }
    try {
      await worker.setParameters({
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      } as never);
      const deskewed = deskew(source);
      const variants: { id: OcrVariantId; canvas: HTMLCanvasElement; psm: string }[] = [
        { id: "contrast", canvas: contrastVariant(deskewed), psm: "3" },
        { id: "binarize", canvas: binarizeVariant(deskewed), psm: "3" },
        { id: "sparse", canvas: contrastVariant(deskewed), psm: "11" },
      ];
      let best: { page: LayoutPage; score: number } | null = null;
      for (let i = 0; i < variants.length; i++) {
        const v = variants[i];
        attemptPct = i * 33;
        stageRef.current = OCR_VARIANTS[i].label;
        onStage(stageRef.current, attemptPct + 2);
        await worker.setParameters({ tessedit_pageseg_mode: v.psm } as never);
        const { data } = await worker.recognize(
          v.canvas as never,
          { rotateAuto: true } as never,
          { text: true, blocks: true } as never,
        );
        const blocks = tesseractBlocksToLayout(
          data.blocks as never, v.canvas.width, v.canvas.height);
        const text = blocks.map((b) => b.text).join("\n") || data.text || "";
        const score = scoreOcrText(text, data.confidence);
        const candidate: LayoutPage = {
          aspect: source.width / source.height,
          blocks,
          source: "ocr",
          confidence: Math.round(data.confidence || 0),
          variant: v.id,
        };
        if (!best || score > best.score) best = { page: candidate, score };
        if (isUsableOcr(text, data.confidence)) break;
      }
      onStage("Done", 100);
      return best!.page;
    } finally {
      await worker.terminate().catch(() => {});
    }
  }, []);

  const finishPages = useCallback((result: LayoutPage[], originalUrls: string[]) => {
    setPages(result);
    setOriginals(originalUrls);
    setPageIdx(0);
    setSelectedId(null);
    setPlainOverride(null);
    setView("layout");
    const text = plainTextFromPages(result);
    if (!text.trim()) {
      setError(emptyResultError());
      return;
    }
    const emptyPages = result
      .map((p, i) => (pagePlainText(p).trim() ? null : i + 1))
      .filter(Boolean);
    if (emptyPages.length) {
      setWarning(`Page ${emptyPages.join(", ")}: no text could be read there. മറ്റു pages ശരിയാണ്.`);
    }
    const work = extractWorkData(text);
    if (work) {
      const { created } = addWork(work);
      setWorkMessage(created
        ? `Work Status-ൽ save ചെയ്തു ✓ ${work.name || work.service}`
        : "ഈ Application ഇതിനകം Work Status-ൽ ഉണ്ട് ✓");
    }
  }, []);

  const handleFile = async (f: File) => {
    const run = ++runSeq.current;
    setFile(f);
    setError(null); setWarning(""); setMessage(""); setWorkMessage("");
    setPages([]); setOriginals([]); setPlainOverride(null); setSelectedId(null);
    setBusy(true); setProgress(2); setStage("File തുറക്കുന്നു…");
    const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
    const isImage = /^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
    try {
      if (!isPdf && !isImage) {
        setError({
          title: "This file type is not supported",
          message: "Please choose a PDF, JPG, JPEG or PNG file. (PDF / JPG / PNG ഫയൽ തിരഞ്ഞെടുക്കുക.)",
        });
        return;
      }
      if (isImage) {
        const url = URL.createObjectURL(f);
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("image load failed"));
          img.src = url;
        });
        const canvas = baseCanvas(img, img.naturalWidth, img.naturalHeight);
        const result = await ocrCanvas(canvas, (label, pct) => {
          if (runSeq.current === run) { setStage(label); setProgress(pct); }
        });
        if (runSeq.current !== run) return;
        finishPages([result], [url]);
      } else {
        const pdfjs = await import("pdfjs-dist");
        // Bundled worker (same as PDF Editor) — the old CDN fetch was a
        // silent failure source when the CDN was slow/blocked.
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url,
        ).toString();
        const buf = await f.arrayBuffer();
        const pdf = await pdfjs.getDocument({ data: buf }).promise;
        const result: LayoutPage[] = [];
        const urls: string[] = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          if (runSeq.current !== run) return;
          const pg = await pdf.getPage(i);
          const vp1 = pg.getViewport({ scale: 1 });
          setStage(`Page ${i} / ${pdf.numPages} പരിശോധിക്കുന്നു…`);
          setProgress(Math.round(((i - 1) / pdf.numPages) * 100) + 2);
          // 1) Exact text layer first — no OCR when the PDF carries text.
          let layoutPage: LayoutPage | null = null;
          try {
            const tc = await pg.getTextContent();
            const fontNames: Record<string, string> = {};
            for (const [id, font] of Object.entries(
              (tc as unknown as { styles?: Record<string, { fontFamily?: string }> }).styles || {})) {
              fontNames[id] = font.fontFamily || "";
            }
            const blocks = pdfItemsToBlocks(
              tc.items as never, vp1.width, vp1.height, fontNames);
            if (isUsableTextLayer(blocks)) {
              layoutPage = { aspect: vp1.width / vp1.height, blocks, source: "text-layer" };
            }
          } catch { /* fall through to OCR */ }
          // Render once: original preview + OCR source when needed.
          const renderScale = Math.min(3.2, Math.max(1.6, 2200 / vp1.width));
          const vp = pg.getViewport({ scale: renderScale });
          const canvas = makeCanvas(vp.width, vp.height);
          const ctx = canvas.getContext("2d")!;
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await pg.render({ canvas, canvasContext: ctx, viewport: vp } as never).promise;
          urls.push(canvas.toDataURL("image/jpeg", 0.82));
          if (!layoutPage) {
            setStage(`Page ${i} / ${pdf.numPages}: scanned page — OCR ചെയ്യുന്നു…`);
            layoutPage = await ocrCanvas(canvas, (label, pct) => {
              if (runSeq.current === run) {
                setStage(`Page ${i} / ${pdf.numPages} — ${label}`);
                setProgress(Math.round(((i - 1 + pct / 100) / pdf.numPages) * 100));
              }
            });
          }
          result.push(layoutPage);
          setPages([...result]);
          setOriginals([...urls]);
        }
        if (runSeq.current !== run) return;
        finishPages(result, urls);
      }
      setProgress(100);
    } catch (e) {
      console.error(e);
      if (runSeq.current === run) setError(friendlyOcrError(e));
    } finally {
      if (runSeq.current === run) { setBusy(false); setStage(""); }
    }
  };

  /* ----- editing actions ----- */
  const updateBlock = (id: string, patch: Partial<LayoutBlock>) => {
    setPages((prev) => prev.map((p, i) => i !== pageIdx ? p : {
      ...p,
      blocks: p.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
    setPlainOverride(null);
  };
  const applyAlign = (align: BlockAlign) => {
    if (alignScope === "all") {
      setPages((prev) => prev.map((p) => ({
        ...p, blocks: p.blocks.map((b) => ({ ...b, align })),
      })));
      setMessage("എല്ലാ text-ഉം align ചെയ്തു ✓");
    } else if (selectedBlock) {
      updateBlock(selectedBlock.id, { align });
    } else {
      setMessage("ആദ്യം ഒരു text block click ചെയ്ത് select ചെയ്യുക.");
    }
  };
  const cleanAll = () => {
    setPages((prev) => prev.map((p) => ({
      ...p,
      blocks: p.blocks
        .map((b) => ({ ...b, text: cleanSpaces(b.text) }))
        .filter((b) => b.text),
    })));
    setPlainOverride(null);
    setMessage("Extra spaces നീക്കി ✓");
  };
  const copyText = async (text: string, okMsg: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setMessage(okMsg);
    } catch {
      setMessage("Copy failed — text select ചെയ്ത് Ctrl+C അമർത്തുക.");
    }
  };
  const downloadTxt = () => {
    const blob = new Blob([plainText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "Extracted-Text.txt";
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };
  const downloadPdf = async () => {
    setBusy(true); setStage("PDF തയ്യാറാക്കുന്നു…");
    try {
      const [{ jsPDF }, { captureElementCanvas }] = await Promise.all([
        import("jspdf"), import("@/lib/screen-fit"),
      ]);
      if (document.fonts) await document.fonts.ready;
      const pdf = new jsPDF({ unit: "mm", format: "a4" });
      let first = true;
      for (let i = 0; i < pages.length; i++) {
        const el = pageRefs.current[i];
        if (!el) continue;
        const canvas = await captureElementCanvas(el, { scale: 2, backgroundColor: "#ffffff" });
        if (!first) pdf.addPage();
        first = false;
        const imgW = 210;
        const imgH = Math.min(297, (canvas.height / canvas.width) * imgW);
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, imgW, imgH, undefined, "SLOW");
      }
      pdf.save("Extracted-Text.pdf");
      setMessage("PDF download ചെയ്തു ✓");
    } catch (e) {
      console.error(e);
      setMessage("PDF ഉണ്ടാക്കാനായില്ല — Print button ഉപയോഗിച്ച് Save as PDF ചെയ്യുക.");
    } finally { setBusy(false); setStage(""); }
  };

  const alignButtons: { id: BlockAlign; label: string; Icon: typeof AlignLeft }[] = [
    { id: "left", label: "Left", Icon: AlignLeft },
    { id: "center", label: "Centre", Icon: AlignCenter },
    { id: "right", label: "Right", Icon: AlignRight },
    { id: "justify", label: "Justify", Icon: AlignJustify },
  ];

  const renderLayoutPage = (p: LayoutPage, idx: number, forPrint = false) => (
    <div
      key={idx}
      ref={(el) => { if (forPrint || !pageRefs.current[idx]) pageRefs.current[idx] = el; }}
      className="ocr-layout-page relative w-full overflow-hidden shadow-[0_18px_50px_rgba(15,23,42,0.18)] ring-1 ring-slate-200"
      /* Inline colours: the Word-like page stays white in dark mode
         (global dark CSS recolours bg-white/text-slate-900). */
      style={{ aspectRatio: String(p.aspect), containerType: "inline-size", backgroundColor: "#ffffff", color: "#0f172a" }}
      onClick={() => { if (!forPrint) setSelectedId(null); }}
    >
      {p.blocks.map((b) => (
        <div
          key={b.id}
          role={forPrint ? undefined : "textbox"}
          aria-label={forPrint ? undefined : "Editable text block"}
          contentEditable={!forPrint}
          suppressContentEditableWarning
          spellCheck={false}
          onClick={(e) => { e.stopPropagation(); if (!forPrint) { setPageIdx(idx); setSelectedId(b.id); } }}
          onBlur={(e) => {
            const text = (e.currentTarget.textContent || "").trim();
            if (text !== b.text) updateBlock(b.id, { text });
          }}
          className={`absolute whitespace-nowrap outline-none ${
            !forPrint && selectedId === b.id && idx === pageIdx
              ? "rounded-sm bg-indigo-50 ring-2 ring-indigo-400"
              : !forPrint ? "hover:bg-amber-50/70" : ""
          }`}
          style={{
            left: `${b.x * 100}%`,
            top: `${b.y * 100}%`,
            // Wider than the OCR box + slightly smaller type so the
            // rendered line never wraps onto the next line.
            width: `${Math.min(97 - b.x * 100, Math.max(b.w * 128, 10))}%`,
            fontSize: `${b.fontRel * 84}cqw`,
            lineHeight: 1.25,
            color: "#0f172a",
            fontWeight: b.bold ? 700 : 400,
            textAlign: b.align,
            minHeight: "1.3em",
          }}
        >
          {b.text}
        </div>
      ))}
      {p.blocks.length === 0 && (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm font-semibold text-slate-400">
          ഈ page-ൽ text കണ്ടെത്താനായില്ല
        </p>
      )}
    </div>
  );

  return (
    <div className={standalone
      ? "flex h-full min-h-0 w-full overflow-hidden bg-gradient-to-br from-slate-100 via-white to-amber-50 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950"
      : "fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden bg-slate-950/70 p-2 backdrop-blur-md sm:p-3"}>
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .ocr-print-area, .ocr-print-area * { visibility: visible !important; }
          .ocr-print-area { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; }
          .ocr-print-area .ocr-layout-page { box-shadow: none !important; page-break-after: always; }
        }
      `}</style>
      <div className={standalone
        ? "flex h-full min-h-0 w-full flex-col overflow-hidden"
        : "premium-enter flex h-[calc(100dvh-1rem)] w-full max-w-7xl flex-col overflow-hidden rounded-[28px] border border-white/80 bg-white/95 shadow-2xl dark:border-slate-700 dark:bg-slate-900/95"}>
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white/80 px-4 py-3 backdrop-blur-xl dark:border-slate-700/60 dark:bg-slate-900/80 sm:px-6">
          <div className="flex items-center gap-3">
            <button type="button" onClick={onClose} aria-label="Back to Tools"
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-black text-slate-700 transition hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">
              <ArrowLeft size={15} /> Tools
            </button>
            <div>
              <h3 className="flex items-center gap-1.5 text-lg font-black tracking-tight text-slate-800 dark:text-white sm:text-xl">
                Image &amp; PDF To Text <Sparkles size={14} className="text-amber-500" />
              </h3>
              <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 sm:text-xs">
                ഫോട്ടോ / PDF → അതേ layout-ൽ text മാത്രം · Malayalam + English
              </p>
            </div>
          </div>
          <button type="button" onClick={() => { setShowHistory((v) => !v); if (!showHistory) void loadHistory(); }}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">
            <History size={15} />{showHistory ? "OCR Tool" : "History"}
          </button>
        </div>

        {showHistory ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h4 className="font-black text-slate-800 dark:text-white">Receipt OCR History</h4>
              <button type="button" disabled={historyBusy || !historyItems.length} onClick={clearHistory}
                className="rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-600 disabled:opacity-40 dark:border-red-500/40">
                <Trash2 size={14} className="mr-1 inline" />Clear History
              </button>
            </div>
            {historyMessage && <p role="status" className="mb-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">{historyMessage}</p>}
            {historyBusy && <p className="py-3 text-sm text-slate-500">Loading...</p>}
            {!historyBusy && historyItems.length === 0 && (
              <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-600">History-യിൽ receipts ഒന്നുമില്ല.</p>
            )}
            <div className="grid gap-3 md:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.4fr)]">
              <div className="space-y-2">
                {historyItems.map((item) => (
                  <div key={item.id} className={`rounded-xl border p-3 ${selectedHistoryId === item.id ? "border-indigo-400 bg-indigo-50/50 dark:bg-indigo-500/10" : "border-slate-200 dark:border-slate-700"}`}>
                    <button type="button" onClick={() => { setSelectedHistoryId(item.id); setHistoryText(item.extracted_text); setHistoryMessage(""); }} className="w-full text-left">
                      <strong className="block text-xs text-slate-700 dark:text-slate-200">{new Date(item.created_at).toLocaleString("en-IN")}</strong>
                      <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{item.extracted_text.slice(0, 110)}{item.extracted_text.length > 110 ? "…" : ""}</span>
                    </button>
                    <button type="button" onClick={() => void deleteHistoryItem(item.id)} className="mt-2 text-xs font-bold text-red-600">
                      <Trash2 size={13} className="mr-1 inline" />Delete
                    </button>
                  </div>
                ))}
              </div>
              <div className="min-w-0">
                {selectedHistoryId ? (<>
                  <textarea value={historyText} onChange={(e) => setHistoryText(e.target.value)}
                    className="min-h-[260px] w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-800 outline-none focus:border-indigo-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" disabled={!historyText.trim()}
                      onClick={() => { void navigator.clipboard.writeText(historyText); setHistoryMessage("Text copy ചെയ്തു."); }}
                      className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
                      <Copy size={15} className="mr-1 inline" />Copy Text
                    </button>
                    <button type="button" disabled={historyBusy} onClick={() => void saveHistoryText()}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                      <Save size={15} className="mr-1 inline" />Save Changes
                    </button>
                  </div>
                </>) : (
                  <p className="rounded-xl bg-slate-50 p-6 text-sm text-slate-500 dark:bg-slate-800">ഒരു History item തിരഞ്ഞെടുക്കുക.</p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
            <div className="mx-auto flex min-h-full w-full max-w-[1500px] flex-col gap-3">
              {/* Upload */}
              <label className="group flex min-h-20 w-full flex-1 cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed border-amber-300/90 bg-gradient-to-br from-amber-50/80 to-orange-50/40 px-4 py-4 text-center transition hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-[0_16px_40px_rgba(245,158,11,0.15)] dark:border-amber-500/40 dark:from-amber-500/10 dark:to-orange-500/5">
                <ScanText size={26} className="mb-1 text-amber-500" />
                <p className="text-base font-black text-slate-800 dark:text-white">
                  {file ? file.name : "Browse Image or PDF · ഫയൽ തിരഞ്ഞെടുക്കുക"}
                </p>
                <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  PDF (multi-page) • JPG • JPEG • PNG — background നീക്കി, അതേ layout-ൽ text
                </p>
                <input type="file" accept=".pdf,application/pdf,image/jpeg,image/png,image/webp" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); e.target.value = ""; }} />
              </label>

              <p className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-semibold leading-5 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
                {OCR_FIRST_USE_NOTE} PDF-ൽ text ഉണ്ടെങ്കിൽ അത് നേരിട്ട് (exact) എടുക്കും; scan ആണെങ്കിൽ OCR ചെയ്യും.
              </p>

              {error && !busy && (
                <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                  <p className="text-sm font-black text-amber-800 dark:text-amber-200">{error.title}</p>
                  <p className="mt-1 text-xs font-semibold leading-5 text-amber-700 dark:text-amber-300">{error.message}</p>
                  <div className="mt-3 flex gap-2">
                    {file && (
                      <button type="button" onClick={() => void handleFile(file)}
                        className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-white hover:bg-amber-600">
                        Retry · വീണ്ടും ശ്രമിക്കുക
                      </button>
                    )}
                    <button type="button" onClick={() => setError(null)}
                      className="rounded-xl border border-amber-300 px-4 py-2 text-xs font-black text-amber-700 dark:border-amber-500/40 dark:text-amber-200">
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
              {warning && !busy && (
                <p role="status" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">{warning}</p>
              )}

              {busy && (
                <div className="space-y-2 rounded-3xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800/80">
                  <div className="flex items-center justify-between text-sm font-bold text-slate-700 dark:text-slate-200">
                    <span className="flex items-center gap-2"><Loader2 size={16} className="animate-spin text-indigo-500" />{stage || "Processing…"}</span>
                    <span>{progress}%</span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-teal-500 to-amber-500 transition-all" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              )}

              {pages.length > 0 && (
                <>
                  {/* Toolbar */}
                  <div className="flex flex-wrap items-center gap-2 rounded-3xl border border-slate-200/80 bg-white/85 p-3 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-800/85">
                    <div className="flex overflow-hidden rounded-xl border border-slate-200 dark:border-slate-600">
                      {(["layout", "plain"] as const).map((v) => (
                        <button key={v} type="button" onClick={() => setView(v)}
                          className={`px-3 py-2 text-xs font-black ${view === v ? "bg-indigo-600 text-white" : "bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>
                          {v === "layout" ? "Layout Page" : "Plain Text · ഒന്നിച്ച്"}
                        </button>
                      ))}
                    </div>
                    {pages.length > 1 && (
                      <div className="flex items-center gap-1 text-xs font-black text-slate-600 dark:text-slate-300">
                        <button type="button" aria-label="Previous page" disabled={pageIdx === 0}
                          onClick={() => { setPageIdx((i) => Math.max(0, i - 1)); setSelectedId(null); }}
                          className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-600"><ChevronLeft size={15} /></button>
                        Page {pageIdx + 1} / {pages.length}
                        <button type="button" aria-label="Next page" disabled={pageIdx >= pages.length - 1}
                          onClick={() => { setPageIdx((i) => Math.min(pages.length - 1, i + 1)); setSelectedId(null); }}
                          className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-600"><ChevronRight size={15} /></button>
                      </div>
                    )}
                    {page && (
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-black ${page.source === "text-layer"
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                        : "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"}`}>
                        {page.source === "text-layer"
                          ? "PDF text layer — exact ✓"
                          : `OCR${page.confidence != null ? ` · ${page.confidence}% confidence` : ""}`}
                      </span>
                    )}
                    <div className="flex items-center gap-1">
                      {alignButtons.map(({ id, label, Icon }) => (
                        <button key={id} type="button" title={`${label} align`} aria-label={`${label} align`}
                          onClick={() => applyAlign(id)}
                          className={`rounded-lg border p-2 transition hover:bg-slate-100 dark:hover:bg-slate-700 ${
                            selectedBlock?.align === id && alignScope === "selected"
                              ? "border-indigo-400 bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15"
                              : "border-slate-200 text-slate-600 dark:border-slate-600 dark:text-slate-300"}`}>
                          <Icon size={15} />
                        </button>
                      ))}
                      <select aria-label="Alignment applies to" value={alignScope}
                        onChange={(e) => setAlignScope(e.target.value as "selected" | "all")}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-bold text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">
                        <option value="selected">Selected block</option>
                        <option value="all">All text</option>
                      </select>
                    </div>
                    <button type="button" onClick={cleanAll}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-black text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700">
                      <Eraser size={14} /> Extra spaces നീക്കുക
                    </button>
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                      <input type="checkbox" checked={showOriginal} onChange={(e) => setShowOriginal(e.target.checked)} className="accent-indigo-600" />
                      Original കാണിക്കുക
                    </label>
                    <span className="ml-auto text-[11px] font-semibold text-slate-400">
                      {stats.chars} chars · {stats.words} words · {stats.lines} lines
                    </span>
                  </div>

                  {/* Result */}
                  {view === "layout" && page ? (
                    <div className={`grid items-start gap-4 ${showOriginal && originals[pageIdx] ? "xl:grid-cols-2" : ""}`}>
                      {showOriginal && originals[pageIdx] && (
                        <figure className="overflow-hidden rounded-lg bg-white shadow ring-1 ring-slate-200 dark:ring-slate-700">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={originals[pageIdx]} alt="Original page" className="w-full" />
                          <figcaption className="bg-slate-50 px-3 py-1.5 text-[11px] font-black text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            Original
                          </figcaption>
                        </figure>
                      )}
                      <div>
                        {renderLayoutPage(page, pageIdx)}
                        <p className="mt-2 text-[11px] font-semibold text-slate-400">
                          Text click ചെയ്ത് തിരുത്താം · Click any text block to edit it
                          {selectedBlock ? ` · Selected: “${selectedBlock.text.slice(0, 40)}”` : ""}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <textarea value={plainText} onChange={(e) => setPlainOverride(e.target.value)}
                      placeholder="Extracted text will appear here..."
                      className="min-h-[340px] w-full resize-y rounded-3xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-800 shadow-inner outline-none focus:border-amber-400 focus:ring-4 focus:ring-amber-500/10 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" />
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {workMessage && <p role="status" className="mr-auto text-xs font-bold text-emerald-600 dark:text-emerald-400">{workMessage}</p>}
                    <button type="button" disabled={!selectedBlock}
                      onClick={() => selectedBlock && void copyText(selectedBlock.text, "Selected text copy ചെയ്തു ✓")}
                      className="flex items-center gap-1.5 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-black text-indigo-700 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300">
                      <Copy size={16} /> Copy Selected
                    </button>
                    <button type="button" disabled={!plainText.trim()}
                      onClick={() => void copyText(plainText, "എല്ലാ text-ഉം copy ചെയ്തു ✓")}
                      className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-teal-600 px-4 py-2.5 text-sm font-black text-white shadow-lg transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40">
                      <Copy size={16} /> Copy All
                    </button>
                    <button type="button" disabled={!plainText.trim()} onClick={downloadTxt}
                      className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 px-4 py-2.5 text-sm font-black text-white shadow-lg transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40">
                      <FileText size={16} /> TXT
                    </button>
                    <button type="button" disabled={!plainText.trim() || busy} onClick={() => void downloadPdf()}
                      className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 px-4 py-2.5 text-sm font-black text-white shadow-lg transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40">
                      <Download size={16} /> PDF (same layout)
                    </button>
                    <button type="button" disabled={!plainText.trim()} onClick={() => window.print()}
                      className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-slate-700 to-slate-900 px-4 py-2.5 text-sm font-black text-white shadow-lg transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 dark:from-slate-600 dark:to-slate-800">
                      <Printer size={16} /> Print
                    </button>
                    <button type="button" disabled={!plainText.trim()}
                      onClick={() => {
                        const work = extractWorkData(plainText);
                        if (!work) { setWorkMessage("Name / Mobile / Application No കണ്ടെത്താനായില്ല"); return; }
                        const { created } = addWork(work);
                        setWorkMessage(created
                          ? `Work Status-ൽ save ചെയ്തു ✓ ${work.name || work.service}`
                          : "ഈ Application ഇതിനകം Work Status-ൽ ഉണ്ട് ✓");
                      }}
                      className="rounded-2xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2.5 text-sm font-black text-white shadow-lg transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40">
                      Work Status-ലേക്ക് Save
                    </button>
                  </div>
                  {message && <p role="status" className="text-right text-xs font-bold text-emerald-600 dark:text-emerald-400">{message}</p>}
                </>
              )}

              {/* Off-screen all-pages copy for print + PDF capture */}
              {pages.length > 0 && (
                <div className="ocr-print-area pointer-events-none fixed left-[-10000px] top-0 w-[794px]" aria-hidden="true">
                  {pages.map((p, i) => renderLayoutPage(p, i, true))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
