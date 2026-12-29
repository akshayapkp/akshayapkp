"use client";

/* Application Forms preview viewer — real PDF viewer (pdf.js, already
 * in the project) instead of the old Drive iframe + CSS scale trick.
 * Zoom −/%/+, Fit width / Fit page, Ctrl+wheel zoom, drag-to-pan,
 * double-click zoom, page navigation with real page count, rotate,
 * fullscreen, keyboard +/−/0 and ←/→.
 *
 * PDF bytes come from the existing staff route /api/google-drive/print
 * (the same URL one-click print uses) — print/download URLs and the
 * Drive server route are unchanged, no Drive key reaches the browser.
 * If that route cannot serve the file (Drive not connected on this
 * computer, non-PDF, local preview entry) we fall back to the previous
 * Google Drive iframe preview so nothing that worked before breaks. */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft, ChevronRight, LoaderCircle, Maximize, Minimize,
  Minus, Plus, RotateCw, TriangleAlert,
} from "lucide-react";
import {
  formPreviewUrl, formPrintUrl, isPdfForm, type ApplicationFormFile,
} from "@/lib/application-forms-core";
import {
  clampPage, clampZoom, fitPageScale, fitWidthScale, panScroll,
  rotatedPageSize, zoomIn, zoomOut, zoomPercent, zoomScrollAnchor,
  type ZoomMode,
} from "@/lib/application-forms-viewer";

type PdfDoc = {
  numPages: number;
  getPage: (n: number) => Promise<PdfPage>;
  cleanup: () => Promise<unknown>;
};
type PdfPage = {
  getViewport: (o: { scale: number; rotation?: number }) => { width: number; height: number };
  render: (o: { canvas: HTMLCanvasElement; viewport: unknown }) => { promise: Promise<void>; cancel: () => void };
};

const btn =
  "inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-extrabold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700";
const btnActive =
  "inline-flex items-center gap-1 rounded-lg border border-transparent bg-gradient-to-r from-sky-500 to-indigo-600 px-2 py-1.5 text-[11px] font-extrabold text-white shadow transition";

export default function FormPdfViewer({ file }: { file: ApplicationFormFile }) {
  const canRender = isPdfForm(file) && !file.id.startsWith("local-preview-");
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">(
    canRender ? "loading" : "fallback"
  );
  const [fallbackReason, setFallbackReason] = useState("");
  const [pageCount, setPageCount] = useState(0);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [rotation, setRotation] = useState(0);
  const [zoomMode, setZoomMode] = useState<ZoomMode>("fit-width");
  const [scale, setScale] = useState(1);
  const [pageSize, setPageSize] = useState({ width: 595, height: 842 }); // A4 until loaded
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const docRef = useRef<PdfDoc | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const dragRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const stateRef = useRef({ scale, zoomMode });
  stateRef.current = { scale, zoomMode };

  const rotated = rotatedPageSize(pageSize.width, pageSize.height, rotation);
  const displayWidth = Math.round(rotated.width * scale);
  const displayHeight = Math.round(rotated.height * scale);

  /* ---- load the PDF through the existing staff print route ---- */
  useEffect(() => {
    if (!canRender) { setStatus("fallback"); return; }
    let cancelled = false;
    setStatus("loading"); setFallbackReason("");
    setPage(1); setPageInput("1"); setRotation(0); setZoomMode("fit-width");
    (async () => {
      try {
        const response = await fetch(formPrintUrl(file), { cache: "no-store" });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.error || "Could not load this PDF for preview.");
        }
        const buf = await response.arrayBuffer();
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url
        ).toString();
        const loadingTask = pdfjs.getDocument({ data: buf.slice(0) });
        const doc = (await loadingTask.promise) as unknown as PdfDoc;
        if (cancelled) { void loadingTask.destroy().catch(() => {}); return; }
        docRef.current = doc;
        setPageCount(doc.numPages);
        const first = await doc.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        if (!cancelled) { setPageSize({ width: vp.width, height: vp.height }); setStatus("ready"); }
      } catch (error) {
        if (!cancelled) {
          setFallbackReason(error instanceof Error ? error.message : "Preview load ചെയ്യാനായില്ല.");
          setStatus("fallback");
        }
      }
    })();
    return () => {
      cancelled = true;
      renderTaskRef.current?.cancel();
      const doc = docRef.current; docRef.current = null;
      if (doc) void doc.cleanup().catch(() => {});
    };
  }, [file, canRender]);

  /* ---- track scroll-area size (also covers fullscreen resize) ---- */
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || status !== "ready") return;
    const update = () => setContainerSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [status]);

  /* ---- fit modes follow container / page / rotation ---- */
  useEffect(() => {
    if (status !== "ready" || !containerSize.width) return;
    if (zoomMode === "fit-width") setScale(fitWidthScale(containerSize.width, rotated.width));
    else if (zoomMode === "fit-page") {
      setScale(fitPageScale(containerSize.width, containerSize.height, rotated.width, rotated.height));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, zoomMode, containerSize, pageSize, rotation]);

  /* ---- render current page to canvas (crisp at zoom × device ratio) ---- */
  useEffect(() => {
    const doc = docRef.current;
    const canvas = canvasRef.current;
    if (status !== "ready" || !doc || !canvas) return;
    let cancelled = false;
    (async () => {
      try {
        const pdfPage = await doc.getPage(clampPage(page, pageCount));
        const base = pdfPage.getViewport({ scale: 1, rotation });
        if (!cancelled) setPageSize((prev) =>
          Math.abs(prev.width - rotatedPageSize(base.width, base.height, rotation).width) > 1 ||
          Math.abs(prev.height - rotatedPageSize(base.width, base.height, rotation).height) > 1
            ? rotatedPageSize(base.width, base.height, rotation) : prev);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        let renderScale = scale * dpr;
        const px = base.width * renderScale * base.height * renderScale;
        if (px > 20_000_000) renderScale *= Math.sqrt(20_000_000 / px);
        const viewport = pdfPage.getViewport({ scale: renderScale, rotation });
        const temp = document.createElement("canvas");
        temp.width = Math.floor(viewport.width);
        temp.height = Math.floor(viewport.height);
        const task = pdfPage.render({ canvas: temp, viewport });
        renderTaskRef.current = task;
        await task.promise;
        if (cancelled) return;
        canvas.width = temp.width;
        canvas.height = temp.height;
        canvas.getContext("2d")?.drawImage(temp, 0, 0);
      } catch { /* render cancelled by zoom/page change — next effect re-renders */ }
    })();
    return () => { cancelled = true; renderTaskRef.current?.cancel(); };
  }, [status, page, pageCount, scale, rotation]);

  const goPage = useCallback((next: number) => {
    const clamped = clampPage(next, pageCount);
    setPage(clamped); setPageInput(String(clamped));
    scrollRef.current?.scrollTo({ top: 0, left: 0 });
  }, [pageCount]);

  const setCustomZoom = useCallback((next: number) => {
    setZoomMode("custom"); setScale(clampZoom(next));
  }, []);

  /* ---- Ctrl+wheel zoom (non-passive so the page itself doesn't zoom) ---- */
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || status !== "ready") return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const { scale: oldScale } = stateRef.current;
      const next = clampZoom(oldScale * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
      if (next === oldScale) return;
      const rect = el.getBoundingClientRect();
      const left = zoomScrollAnchor(el.scrollLeft, e.clientX - rect.left, oldScale, next, el.scrollWidth, el.clientWidth);
      const top = zoomScrollAnchor(el.scrollTop, e.clientY - rect.top, oldScale, next, el.scrollHeight, el.clientHeight);
      setZoomMode("custom"); setScale(next);
      requestAnimationFrame(() => { el.scrollLeft = left; el.scrollTop = top; });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [status]);

  /* ---- fullscreen ---- */
  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void wrapRef.current?.requestFullscreen().catch(() => {});
  };

  /* ---- drag to pan ---- */
  const onPointerDown = (e: React.PointerEvent) => {
    const el = scrollRef.current;
    if (!el || e.button !== 0) return;
    dragRef.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    setDragging(true);
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const el = scrollRef.current; const drag = dragRef.current;
    if (!el || !drag) return;
    el.scrollLeft = panScroll(drag.left, drag.x - e.clientX, el.scrollWidth, el.clientWidth);
    el.scrollTop = panScroll(drag.top, drag.y - e.clientY, el.scrollHeight, el.clientHeight);
  };
  const endDrag = () => { dragRef.current = null; setDragging(false); };

  const onDoubleClick = () => {
    if (zoomMode === "custom" && scale > 1.5) setZoomMode("fit-width");
    else setCustomZoom(2);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    if (e.key === "+" || e.key === "=") { e.preventDefault(); setCustomZoom(zoomIn(scale)); }
    else if (e.key === "-" || e.key === "_") { e.preventDefault(); setCustomZoom(zoomOut(scale)); }
    else if (e.key === "0") { e.preventDefault(); setZoomMode("fit-width"); }
    else if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); goPage(page + 1); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); goPage(page - 1); }
  };

  if (status === "fallback") {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {fallbackReason && (
          <div className="mb-2 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] leading-4 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
            <TriangleAlert size={14} className="mt-0.5 shrink-0" />
            <span>{fallbackReason} പഴയ Drive preview ആണ് കാണിക്കുന്നത് — Print/Download അതേപടി work ചെയ്യും.</span>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-hidden rounded-2xl bg-slate-100 p-2 dark:bg-slate-800 sm:p-3">
          <iframe key={file.id} title={file.name} src={formPreviewUrl(file)}
            className="block h-full min-h-[420px] w-full border-0 bg-white shadow-md" allow="autoplay" />
        </div>
      </div>
    );
  }

  return (
    <div ref={wrapRef} tabIndex={0} onKeyDown={onKeyDown}
      className="flex min-h-0 flex-1 flex-col outline-none focus-visible:ring-2 focus-visible:ring-sky-400 [&:fullscreen]:bg-slate-900 [&:fullscreen]:p-3"
      aria-label={`Preview of ${file.name}. Plus and minus zoom, arrow keys change page.`}>
      {/* Viewer toolbar — sticky above the page, always reachable */}
      <div className="flex flex-wrap items-center gap-1.5 pb-2">
        <button className={btn} onClick={() => goPage(page - 1)} disabled={page <= 1} title="Previous page · മുമ്പത്തെ page"><ChevronLeft size={14} /></button>
        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
          Page
          <input value={pageInput} inputMode="numeric" aria-label="Page number"
            onChange={(e) => setPageInput(e.target.value.replace(/[^0-9]/g, ""))}
            onBlur={() => goPage(Number(pageInput) || page)}
            onKeyDown={(e) => { if (e.key === "Enter") goPage(Number(pageInput) || page); }}
            className="w-10 rounded-lg border border-slate-200 bg-white px-1 py-1 text-center text-[11px] font-extrabold text-slate-700 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
          / {pageCount || "…"}
        </span>
        <button className={btn} onClick={() => goPage(page + 1)} disabled={page >= pageCount} title="Next page · അടുത്ത page"><ChevronRight size={14} /></button>
        <span className="mx-1 hidden h-5 w-px bg-slate-200 dark:bg-slate-700 sm:block" />
        <button className={btn} onClick={() => setCustomZoom(zoomOut(scale))} title="Zoom out · ചെറുതാക്കുക ( − )"><Minus size={14} /></button>
        <button className={`${btn} min-w-[52px] justify-center`} onClick={() => setCustomZoom(1)} title="Actual size 100%">{zoomPercent(scale)}%</button>
        <button className={btn} onClick={() => setCustomZoom(zoomIn(scale))} title="Zoom in · വലുതാക്കുക ( + )"><Plus size={14} /></button>
        <button className={zoomMode === "fit-width" ? btnActive : btn} onClick={() => setZoomMode("fit-width")} title="Fit width · വീതിക്ക് അനുസരിച്ച് ( 0 )">Fit width</button>
        <button className={zoomMode === "fit-page" ? btnActive : btn} onClick={() => setZoomMode("fit-page")} title="Fit page · മുഴുവൻ page കാണുക">Fit page</button>
        <button className={btn} onClick={() => setRotation((r) => (r + 90) % 360)} title="Rotate · തിരിക്കുക"><RotateCw size={14} /></button>
        <button className={`${btn} ml-auto`} onClick={toggleFullscreen}
          title={isFullscreen ? "Exit fullscreen" : "Fullscreen preview · മുഴുവൻ screen"}>
          {isFullscreen ? <Minimize size={14} /> : <Maximize size={14} />} {isFullscreen ? "Exit" : "Fullscreen"}
        </button>
      </div>

      <div ref={scrollRef}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={endDrag} onPointerCancel={endDrag} onDoubleClick={onDoubleClick}
        className={`relative min-h-0 flex-1 touch-none overflow-auto rounded-2xl bg-slate-200/70 dark:bg-slate-800 ${dragging ? "cursor-grabbing" : "cursor-grab"}`}>
        {status === "loading" ? (
          <div className="flex h-full min-h-[420px] flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
            <LoaderCircle size={30} className="animate-spin text-sky-500" />
            <p className="text-xs font-bold">Preview load ചെയ്യുന്നു… (Loading preview)</p>
          </div>
        ) : (
          <div className="flex min-h-full items-start justify-center p-4"
            style={{ width: Math.max(containerSize.width, displayWidth + 32) }}>
            <canvas ref={canvasRef} aria-label={`${file.name}, page ${page} of ${pageCount}`}
              className="shrink-0 select-none bg-white shadow-lg"
              style={{ width: displayWidth, height: displayHeight }} />
          </div>
        )}
      </div>
      <p className="pt-1.5 text-center text-[10px] font-semibold text-slate-400 dark:text-slate-500">
        Ctrl + mouse wheel = zoom · drag = move page · double-click = zoom / fit · + / − / 0 keys · ← → page
        <span className="hidden sm:inline"> · വലുതാക്കാൻ Ctrl+wheel, page നീക്കാൻ drag ചെയ്യൂ</span>
      </p>
    </div>
  );
}
