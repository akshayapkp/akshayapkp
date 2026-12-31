"use client";

/**
 * JPG Tool — reference layout (akshayaonline jpg_tool): left controls,
 * centre dark canvas, right EXPORT panel. Crop (free/px/cm/preset,
 * straighten, perspective), Filters (+ background cleanup), exact
 * size-limit export. All local in the browser: no history tab, no
 * library, no server save (owner's explicit rule).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check, Crop, Download, Eraser, FileImage, FolderOpen, Loader2,
  Maximize, Minus, Plus, Redo2, RotateCcw, RotateCw, ShieldCheck,
  SlidersHorizontal, Sparkles, Undo2, UploadCloud, Wand2, X,
} from "lucide-react";
import {
  ZERO_FILTERS, baseName, clamp, cmToPx, enhanceValues, filtersAreZero,
  formatKB, paperPixels, safeFileName, type FilterValues, type Pt,
} from "@/lib/pdf-jpg-tools/core";
import {
  applyFiltersToCanvas, canvasToBlob, cloneCanvas, cropCanvas,
  downloadBlob, encodeUnderLimit, fileToCanvas, meanLuminance,
  perspectiveWarp, rotate90Canvas, rotateAngleCanvas,
  type CropBox, type EncodedImage, type ExportFormat,
} from "@/lib/pdf-jpg-tools/image";
import { openPdf, pageThumbnails, renderPage } from "@/lib/pdf-jpg-tools/pdf";

const FILTER_SLIDERS: Array<{ key: keyof FilterValues; label: string }> = [
  { key: "brightness", label: "Brightness" },
  { key: "contrast", label: "Contrast" },
  { key: "saturation", label: "Saturation" },
  { key: "warmth", label: "Warmth" },
  { key: "sharpness", label: "Sharpness" },
  { key: "highlights", label: "Highlights" },
  { key: "shadows", label: "Shadows" },
  { key: "whites", label: "Whites" },
  { key: "blacks", label: "Blacks" },
  { key: "fade", label: "Fade" },
  { key: "vignette", label: "Vignette" },
  { key: "grain", label: "Grain" },
];

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
type Handle = (typeof HANDLES)[number];
const HANDLE_POS: Record<Handle, string> = {
  nw: "left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize",
  n: "left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize",
  ne: "right-0 top-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize",
  e: "right-0 top-1/2 translate-x-1/2 -translate-y-1/2 cursor-ew-resize",
  se: "right-0 bottom-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize",
  s: "left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2 cursor-ns-resize",
  sw: "left-0 bottom-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize",
  w: "left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize",
};

type SizeMode = "free" | "px" | "cm" | "preset";

export default function JpgTool() {
  const sourceRef = useRef<HTMLCanvasElement | null>(null);
  const [version, setVersion] = useState(0);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [imageName, setImageName] = useState("");
  const [tab, setTab] = useState<"crop" | "filters">("crop");
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const undoStack = useRef<HTMLCanvasElement[]>([]);
  const redoStack = useRef<HTMLCanvasElement[]>([]);
  const [histState, setHistState] = useState({ undo: 0, redo: 0 });
  const syncHist = useCallback(() => setHistState({ undo: undoStack.current.length, redo: redoStack.current.length }), []);

  // View
  const [zoom, setZoom] = useState<number | null>(null); // null = fit
  const scrollRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState({ w: 800, h: 600 });
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);

  // Crop
  const [box, setBox] = useState<CropBox | null>(null);
  const [sizeMode, setSizeMode] = useState<SizeMode>("free");
  const [pxW, setPxW] = useState(600);
  const [pxH, setPxH] = useState(800);
  const [cmW, setCmW] = useState(3.5);
  const [cmH, setCmH] = useState(4.5);
  const [cmDpi, setCmDpi] = useState(300);
  const [preset, setPreset] = useState("A4");
  const [presetLandscape, setPresetLandscape] = useState(false);
  const [presetDpi, setPresetDpi] = useState(300);
  const [exactSize, setExactSize] = useState(true);
  const [snapEdges, setSnapEdges] = useState(true);
  const [angle, setAngle] = useState(0);
  const [perspective, setPerspective] = useState(false);
  const [corners, setCorners] = useState<Pt[]>([]);
  const dragRef = useRef<
    | { kind: "draw"; start: Pt }
    | { kind: "move"; start: Pt; box: CropBox }
    | { kind: "resize"; handle: Handle; start: Pt; box: CropBox }
    | { kind: "corner"; index: number }
    | null
  >(null);

  // Filters
  const [filters, setFilters] = useState<FilterValues>(ZERO_FILTERS);

  // Export
  const [format, setFormat] = useState<ExportFormat>("jpg");
  const [quality, setQuality] = useState(92);
  const [limitKB, setLimitKB] = useState("");
  const [filename, setFilename] = useState("");
  const [estimate, setEstimate] = useState("");
  const [resultLine, setResultLine] = useState("");
  const [estimating, setEstimating] = useState(false);
  const [confirmCrop, setConfirmCrop] = useState(false);
  const encodedCache = useRef<{ key: string; encoded: EncodedImage } | null>(null);

  // PDF page picker
  const [pdfPick, setPdfPick] = useState<
    { bytes: Uint8Array; name: string; thumbs: string[] } | null
  >(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 4200);
  }, []);

  const targetSize = useMemo((): { w: number; h: number } | null => {
    if (sizeMode === "px") return { w: Math.max(1, pxW || 1), h: Math.max(1, pxH || 1) };
    if (sizeMode === "cm") return { w: cmToPx(cmW || 0.1, cmDpi), h: cmToPx(cmH || 0.1, cmDpi) };
    if (sizeMode === "preset") return paperPixels(preset, presetDpi, presetLandscape);
    return null;
  }, [sizeMode, pxW, pxH, cmW, cmH, cmDpi, preset, presetDpi, presetLandscape]);

  const aspect = targetSize ? targetSize.w / targetSize.h : null;

  const fitZoom = dims
    ? Math.min((containerSize.w - 48) / dims.w, (containerSize.h - 48) / dims.h, 1.5)
    : 1;
  const effZoom = zoom ?? Math.max(0.02, fitZoom);

  /* ---------- source management ---------- */

  const setSource = useCallback((canvas: HTMLCanvasElement, keepName?: string) => {
    sourceRef.current = canvas;
    setDims({ w: canvas.width, h: canvas.height });
    setBox({ x: 0, y: 0, w: canvas.width, h: canvas.height });
    setAngle(0);
    setPerspective(false);
    setCorners([]);
    setFilters(ZERO_FILTERS);
    setResultLine("");
    encodedCache.current = null;
    if (keepName) setImageName(keepName);
    setVersion((v) => v + 1);
  }, []);

  const pushUndo = useCallback(() => {
    if (sourceRef.current) {
      undoStack.current.push(cloneCanvas(sourceRef.current));
      if (undoStack.current.length > 12) undoStack.current.shift();
      redoStack.current = [];
      syncHist();
    }
  }, [syncHist]);

  const undo = () => {
    const prev = undoStack.current.pop();
    if (!prev || !sourceRef.current) return;
    redoStack.current.push(cloneCanvas(sourceRef.current));
    syncHist();
    setSource(prev);
  };
  const redo = () => {
    const next = redoStack.current.pop();
    if (!next || !sourceRef.current) return;
    undoStack.current.push(cloneCanvas(sourceRef.current));
    syncHist();
    setSource(next);
  };

  const loadPdfPage = useCallback(
    async (bytes: Uint8Array, pageNumber: number, name: string) => {
      setBusy("Opening PDF page…");
      try {
        const doc = await openPdf(bytes);
        const page = await doc.getPage(pageNumber);
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(200 / 72, 2600 / base.width);
        const { canvas } = await renderPage(doc, pageNumber, scale);
        await doc.destroy?.();
        undoStack.current = [];
        redoStack.current = [];
        syncHist();
        setFilename(`${safeFileName(baseName(name))}-edited`);
        setSource(canvas, name);
        setZoom(null);
      } catch {
        showToast("Could not open this PDF. It may be password-protected.");
      } finally {
        setBusy("");
      }
    },
    [setSource, showToast, setBusy, setFilename, setZoom, syncHist],
  );

  const loadFile = useCallback(
    async (file: File) => {
      const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      if (isPdf) {
        setBusy("Opening PDF…");
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const doc = await openPdf(bytes);
          const count = doc.numPages as number;
          await doc.destroy?.();
          if (count <= 1) {
            await loadPdfPage(bytes, 1, file.name);
          } else {
            const thumbs = await pageThumbnails(bytes, 220);
            setPdfPick({ bytes, name: file.name, thumbs: thumbs.map((t) => t.thumb) });
            setBusy("");
          }
        } catch {
          setBusy("");
          showToast("Could not open this PDF. It may be password-protected.");
        }
        return;
      }
      setBusy("Opening image…");
      try {
        const canvas = await fileToCanvas(file);
        undoStack.current = [];
        redoStack.current = [];
        syncHist();
        setFilename(`${safeFileName(baseName(file.name))}-edited`);
        setSource(canvas, file.name);
        setZoom(null);
      } catch {
        showToast("Could not open this file. Use JPG, PNG, WebP, GIF, BMP or PDF.");
      } finally {
        setBusy("");
      }
    },
    [loadPdfPage, setSource, showToast, setBusy, setFilename, setPdfPick, setZoom, syncHist],
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files || [])[0];
      if (file) void loadFile(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [loadFile]);

  /* ---------- container size + preview rendering ---------- */

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setContainerSize({ w: el.clientWidth, h: el.clientHeight }),
    );
    ro.observe(el);
    setContainerSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const src = sourceRef.current;
    const display = displayCanvasRef.current;
    if (!src || !display) return;
    const timer = window.setTimeout(() => {
      const preview = filtersAreZero(filters)
        ? src
        : applyFiltersToCanvas(src, filters, 1500);
      const maxDim = 1500;
      const s = Math.min(1, maxDim / Math.max(preview.width, preview.height));
      display.width = Math.max(1, Math.round(preview.width * s));
      display.height = Math.max(1, Math.round(preview.height * s));
      const ctx = display.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, display.width, display.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(preview, 0, 0, display.width, display.height);
    }, 40);
    return () => window.clearTimeout(timer);
  }, [version, filters, dims]);

  /* ---------- crop interactions ---------- */

  const snapBox = useCallback(
    (b: CropBox): CropBox => {
      if (!snapEdges || !dims) return b;
      const tol = 10 / Math.max(effZoom, 0.05);
      const out = { ...b };
      if (Math.abs(out.x) < tol) { out.w += out.x; out.x = 0; }
      if (Math.abs(out.y) < tol) { out.h += out.y; out.y = 0; }
      if (Math.abs(out.x + out.w - dims.w) < tol) out.w = dims.w - out.x;
      if (Math.abs(out.y + out.h - dims.h) < tol) out.h = dims.h - out.y;
      return out;
    },
    [snapEdges, dims, effZoom],
  );

  const applyAspect = useCallback(
    (b: CropBox): CropBox => {
      if (!aspect) return b;
      return { ...b, h: b.w / aspect };
    },
    [aspect],
  );

  // When a size mode/target is chosen, fit the box to that aspect.
  const fitBoxToAspect = useCallback(() => {
    if (!dims || !aspect) return;
    const w = Math.min(dims.w, dims.h * aspect);
    const h = w / aspect;
    setBox({ x: (dims.w - w) / 2, y: (dims.h - h) / 2, w, h });
  }, [dims, aspect]);

  // Keep the box on the chosen aspect whenever the target size changes.
  const prevAspect = useRef<number | null>(null);
  useEffect(() => {
    if (aspect && aspect !== prevAspect.current && dims) {
      setBox((b) => {
        if (!b) return b;
        const w = Math.min(b.w, dims.h * aspect);
        const h = w / aspect;
        return {
          x: clamp(b.x + (b.w - w) / 2, 0, Math.max(0, dims.w - w)),
          y: clamp(b.y + (b.h - h) / 2, 0, Math.max(0, dims.h - h)),
          w,
          h,
        };
      });
    }
    prevAspect.current = aspect;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspect]);

  const toImage = (e: React.PointerEvent, wrapper: HTMLElement): Pt => {
    const rect = wrapper.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / effZoom,
      y: (e.clientY - rect.top) / effZoom,
    };
  };

  const onOverlayDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dims || tab !== "crop") return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const p = toImage(e, e.currentTarget);
    if (perspective) return;
    dragRef.current = { kind: "draw", start: p };
    setBox({ x: p.x, y: p.y, w: 1, h: 1 });
  };

  const onOverlayMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !dims) return;
    const p = toImage(e, e.currentTarget);
    if (drag.kind === "corner") {
      setCorners((prev) =>
        prev.map((c, i) =>
          i === drag.index
            ? { x: clamp(p.x, -dims.w * 0.2, dims.w * 1.2), y: clamp(p.y, -dims.h * 0.2, dims.h * 1.2) }
            : c,
        ),
      );
      return;
    }
    if (drag.kind === "draw") {
      const b: CropBox = {
        x: Math.min(drag.start.x, p.x),
        y: Math.min(drag.start.y, p.y),
        w: Math.abs(p.x - drag.start.x),
        h: Math.abs(p.y - drag.start.y),
      };
      if (aspect) {
        b.h = b.w / aspect;
        if (p.y < drag.start.y) b.y = drag.start.y - b.h;
      }
      setBox(snapBox(b));
    } else if (drag.kind === "move") {
      const b = {
        ...drag.box,
        x: clamp(drag.box.x + (p.x - drag.start.x), -drag.box.w * 0.8, dims.w - drag.box.w * 0.2),
        y: clamp(drag.box.y + (p.y - drag.start.y), -drag.box.h * 0.8, dims.h - drag.box.h * 0.2),
      };
      setBox(snapBox(b));
    } else {
      const b = { ...drag.box };
      const dx = p.x - drag.start.x;
      const dy = p.y - drag.start.y;
      if (drag.handle.includes("e")) b.w = Math.max(8, drag.box.w + dx);
      if (drag.handle.includes("s")) b.h = Math.max(8, drag.box.h + dy);
      if (drag.handle.includes("w")) {
        const nx = Math.min(drag.box.x + dx, drag.box.x + drag.box.w - 8);
        b.w = drag.box.w + (drag.box.x - nx);
        b.x = nx;
      }
      if (drag.handle.includes("n")) {
        const ny = Math.min(drag.box.y + dy, drag.box.y + drag.box.h - 8);
        b.h = drag.box.h + (drag.box.y - ny);
        b.y = ny;
      }
      setBox(snapBox(applyAspect(b)));
    }
  };

  const onOverlayUp = () => {
    if (dragRef.current?.kind === "draw" && box && (box.w < 8 || box.h < 8) && dims) {
      setBox({ x: 0, y: 0, w: dims.w, h: dims.h });
    }
    dragRef.current = null;
  };

  const cropUnapplied = useMemo(() => {
    if (!dims || !box) return false;
    const full =
      Math.abs(box.x) < 1 && Math.abs(box.y) < 1 &&
      Math.abs(box.w - dims.w) < 1 && Math.abs(box.h - dims.h) < 1;
    return !full || angle !== 0 || perspective;
  }, [dims, box, angle, perspective]);

  const applyCrop = useCallback(() => {
    const src = sourceRef.current;
    if (!src || !box) return;
    pushUndo();
    if (perspective && corners.length === 4) {
      setSource(perspectiveWarp(src, corners));
      showToast("Perspective crop applied.");
      return;
    }
    const base = angle ? rotateAngleCanvas(src, angle) : src;
    const exact = exactSize && targetSize ? targetSize : null;
    setSource(cropCanvas(base, box, exact));
    showToast(
      exact
        ? `Crop applied — exactly ${exact.w}×${exact.h} px.`
        : "Crop applied.",
    );
  }, [box, angle, perspective, corners, exactSize, targetSize, pushUndo, setSource, showToast]);

  const resetCrop = () => {
    if (dims) setBox({ x: 0, y: 0, w: dims.w, h: dims.h });
    setAngle(0);
    setPerspective(false);
    setCorners([]);
  };

  const startPerspective = () => {
    if (!dims) return;
    const mx = dims.w * 0.08;
    const my = dims.h * 0.08;
    setCorners([
      { x: mx, y: my },
      { x: dims.w - mx, y: my },
      { x: dims.w - mx, y: dims.h - my },
      { x: mx, y: dims.h - my },
    ]);
    setPerspective(true);
  };

  const rotate90 = (dir: 1 | -1) => {
    const src = sourceRef.current;
    if (!src) return;
    pushUndo();
    setSource(rotate90Canvas(src, dir));
  };

  /* ---------- filters ---------- */

  const applyFilters = () => {
    const src = sourceRef.current;
    if (!src || filtersAreZero(filters)) return;
    pushUndo();
    setSource(applyFiltersToCanvas(src, filters));
    showToast("Filters applied.");
  };

  /* ---------- export ---------- */

  const exportCanvas = useCallback((): HTMLCanvasElement | null => {
    const src = sourceRef.current;
    if (!src) return null;
    return filtersAreZero(filters) ? src : applyFiltersToCanvas(src, filters);
  }, [filters]);

  const limitBytes = Number(limitKB) > 0 ? Math.round(Number(limitKB) * 1024) : null;

  useEffect(() => {
    if (!dims) return;
    const key = [version, JSON.stringify(filters), format, quality, limitKB].join("|");
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setEstimating(true);
      try {
        const canvas = exportCanvas();
        if (!canvas) return;
        if (limitBytes) {
          const encoded = await encodeUnderLimit(canvas, format, limitBytes);
          if (cancelled) return;
          encodedCache.current = { key, encoded };
          const pct = Math.round((encoded.bytes / limitBytes) * 100);
          setEstimate(formatKB(encoded.bytes));
          setResultLine(
            `${formatKB(encoded.bytes)} · ${encoded.width}×${encoded.height}` +
              (encoded.quality !== null ? ` · q${encoded.quality}` : "") +
              ` · ${pct}% of ${limitKB} KB limit` +
              (encoded.resized ? " · resized" : ""),
          );
        } else {
          const blob = await canvasToBlob(
            canvas,
            format === "jpg" ? "image/jpeg" : format === "png" ? "image/png" : "image/webp",
            format === "png" ? undefined : quality / 100,
          );
          if (cancelled) return;
          setEstimate(formatKB(blob.size));
          setResultLine("");
        }
      } catch {
        if (!cancelled) setEstimate("");
      } finally {
        if (!cancelled) setEstimating(false);
      }
    }, 550);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, filters, format, quality, limitKB, dims]);

  const doDownload = async () => {
    const canvas = exportCanvas();
    if (!canvas) return;
    setBusy("Preparing download…");
    try {
      const ext = format;
      const name = `${safeFileName(filename || "image-edited")}.${ext}`;
      if (limitBytes) {
        const key = [version, JSON.stringify(filters), format, quality, limitKB].join("|");
        const encoded =
          encodedCache.current?.key === key
            ? encodedCache.current.encoded
            : await encodeUnderLimit(canvas, format, limitBytes);
        downloadBlob(encoded.blob, name);
        const pct = Math.round((encoded.bytes / limitBytes) * 100);
        setResultLine(
          `${formatKB(encoded.bytes)} · ${encoded.width}×${encoded.height}` +
            (encoded.quality !== null ? ` · q${encoded.quality}` : "") +
            ` · ${pct}% of ${limitKB} KB limit` +
            (encoded.resized ? " · resized" : ""),
        );
        showToast(`Downloaded at ${formatKB(encoded.bytes)} — just under your ${limitKB} KB limit.`);
      } else {
        const blob = await canvasToBlob(
          canvas,
          format === "jpg" ? "image/jpeg" : format === "png" ? "image/png" : "image/webp",
          format === "png" ? undefined : quality / 100,
        );
        downloadBlob(blob, name);
        showToast(`Downloaded ${name} (${formatKB(blob.size)}).`);
      }
    } catch {
      showToast("Download failed in this browser. Try JPG format.");
    } finally {
      setBusy("");
    }
  };

  const onDownloadClick = () => {
    if (cropUnapplied && tab === "crop") {
      setConfirmCrop(true);
    } else {
      void doDownload();
    }
  };

  /* ---------- UI pieces ---------- */

  const navyBtn =
    "flex w-full items-center justify-center gap-2 rounded-full bg-[#1e2a5a] px-5 py-3 text-sm font-black text-white shadow-lg shadow-indigo-300/50 transition hover:bg-[#27377a] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45";
  const chip = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
      active
        ? "bg-[#1e2a5a] text-white shadow"
        : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-indigo-300"
    }`;
  const label = "mb-1.5 block text-[11px] font-black uppercase tracking-[0.14em] text-slate-400";
  const numInput =
    "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-200";
  const sliderRow = (
    text: string,
    value: number,
    min: number,
    max: number,
    onChange: (v: number) => void,
  ) => (
    <div key={text}>
      <div className="mb-1 flex items-center justify-between text-[13px] font-bold text-slate-700">
        <span>{text}</span>
        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-black text-violet-700">
          {value > 0 && min < 0 ? `+${value}` : value}
        </span>
      </div>
      <input
        type="range" min={min} max={max} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-violet-600"
        aria-label={text}
      />
    </div>
  );

  const resultDims = targetSize && exactSize
    ? targetSize
    : box
      ? { w: Math.round(box.w), h: Math.round(box.h) }
      : dims;

  return (
    <div className="h-full overflow-y-auto bg-gradient-to-br from-sky-100 via-indigo-50 to-emerald-50 text-slate-800 lg:overflow-hidden">
      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void loadFile(f);
          e.target.value = "";
        }}
      />
      <div className="grid min-h-full gap-4 p-4 lg:h-full lg:grid-cols-[340px_minmax(0,1fr)_262px]">
        {/* ---------- left controls ---------- */}
        <aside className="rounded-[26px] bg-white/90 p-5 shadow-xl shadow-indigo-200/40 ring-1 ring-white lg:min-h-0 lg:overflow-y-auto">
          <h1 className="text-2xl font-black tracking-tight text-slate-900">JPG Tool</h1>
          <p className="mb-4 text-[13px] font-semibold text-slate-500">
            Crop, filter and compress an image
          </p>
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-full bg-slate-100 p-1">
            {([
              ["crop", "Crop", Crop],
              ["filters", "Filters", SlidersHorizontal],
            ] as const).map(([id, text, Icon]) => (
              <button
                key={id} type="button"
                onClick={() => setTab(id)}
                className={`flex items-center justify-center gap-1.5 rounded-full py-2.5 text-[13px] font-black transition ${
                  tab === id ? "bg-[#1e2a5a] text-white shadow" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon size={15} /> {text}
              </button>
            ))}
          </div>

          <div className={!dims ? "pointer-events-none opacity-45" : ""}>
            {tab === "crop" ? (
              <div className="space-y-5">
                <div>
                  <span className={label}>Crop size</span>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      ["free", "Freeform"], ["px", "px"], ["cm", "cm"], ["preset", "Preset"],
                    ] as Array<[SizeMode, string]>).map(([id, text]) => (
                      <button
                        key={id} type="button" className={chip(sizeMode === id)}
                        onClick={() => setSizeMode(id)}
                      >
                        {text}
                      </button>
                    ))}
                  </div>

                  {sizeMode === "px" && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <label className="text-xs font-bold text-slate-500">
                        Width (px)
                        <input type="number" min={1} value={pxW} onChange={(e) => setPxW(Number(e.target.value))} className={numInput} />
                      </label>
                      <label className="text-xs font-bold text-slate-500">
                        Height (px)
                        <input type="number" min={1} value={pxH} onChange={(e) => setPxH(Number(e.target.value))} className={numInput} />
                      </label>
                    </div>
                  )}
                  {sizeMode === "cm" && (
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <label className="text-xs font-bold text-slate-500">
                        Width (cm)
                        <input type="number" min={0.1} step={0.1} value={cmW} onChange={(e) => setCmW(Number(e.target.value))} className={numInput} />
                      </label>
                      <label className="text-xs font-bold text-slate-500">
                        Height (cm)
                        <input type="number" min={0.1} step={0.1} value={cmH} onChange={(e) => setCmH(Number(e.target.value))} className={numInput} />
                      </label>
                      <label className="text-xs font-bold text-slate-500">
                        DPI
                        <input type="number" min={36} max={1200} value={cmDpi} onChange={(e) => setCmDpi(Number(e.target.value) || 300)} className={numInput} />
                      </label>
                    </div>
                  )}
                  {sizeMode === "preset" && (
                    <div className="mt-3 space-y-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {["A3", "A4", "A5", "Legal", "Letter"].map((p) => (
                          <button key={p} type="button" className={chip(preset === p)} onClick={() => setPreset(p)}>
                            {p}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-1.5">
                        {([["Portrait", false], ["Landscape", true]] as const).map(([text, land]) => (
                          <button
                            key={text} type="button"
                            className={`${chip(presetLandscape === land)} flex-1`}
                            onClick={() => setPresetLandscape(land)}
                          >
                            {text}
                          </button>
                        ))}
                      </div>
                      <label className="flex items-center gap-3 text-[13px] font-extrabold text-slate-700">
                        DPI
                        <input
                          type="number" min={36} max={1200} value={presetDpi}
                          onChange={(e) => setPresetDpi(Number(e.target.value) || 300)}
                          className="w-24 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold outline-none focus:border-indigo-400"
                        />
                        {targetSize && (
                          <span className="text-xs font-bold text-indigo-600">
                            = {targetSize.w}×{targetSize.h} px
                          </span>
                        )}
                      </label>
                    </div>
                  )}
                  {sizeMode !== "free" && (
                    <button
                      type="button"
                      className="mt-3 w-full rounded-full bg-indigo-50 py-2 text-xs font-black text-indigo-700 ring-1 ring-indigo-200 transition hover:bg-indigo-100"
                      onClick={fitBoxToAspect}
                    >
                      Fit crop box to this size
                    </button>
                  )}

                  <div className="mt-3 space-y-2">
                    <label className="flex cursor-pointer items-center gap-2.5 text-[13px] font-bold text-slate-700">
                      <input type="checkbox" checked={exactSize} onChange={(e) => setExactSize(e.target.checked)} className="h-4 w-4 accent-violet-600" />
                      Output exactly this size
                    </label>
                    <label className="flex cursor-pointer items-center gap-2.5 text-[13px] font-bold text-slate-700">
                      <input type="checkbox" checked={snapEdges} onChange={(e) => setSnapEdges(e.target.checked)} className="h-4 w-4 accent-violet-600" />
                      Snap to image edges
                    </label>
                  </div>
                </div>

                <div>
                  <span className={label}>Straighten</span>
                  <div className="mb-2 flex items-center gap-2">
                    <input
                      type="number" step={0.1} min={-45} max={45}
                      value={Number(angle.toFixed(2))}
                      onChange={(e) => setAngle(clamp(Number(e.target.value) || 0, -45, 45))}
                      className="w-24 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold outline-none focus:border-indigo-400"
                      aria-label="Straighten angle"
                    />
                    <span className="text-sm font-extrabold text-slate-500">degrees</span>
                  </div>
                  <input
                    type="range" min={-45} max={45} step={0.1} value={angle}
                    onChange={(e) => setAngle(Number(e.target.value))}
                    className="w-full accent-violet-600"
                    aria-label="Rotate wheel"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button type="button" className={chip(false)} onClick={() => setAngle((a) => clamp(a - 0.1, -45, 45))}>−0.1°</button>
                    <button type="button" className={chip(false)} onClick={() => setAngle((a) => clamp(a + 0.1, -45, 45))}>+0.1°</button>
                    <button type="button" className={chip(angle === 0)} onClick={() => setAngle(0)}>0°</button>
                    <button type="button" className={chip(false)} onClick={() => rotate90(-1)}>
                      <RotateCcw size={12} className="mr-1 inline" />90° L
                    </button>
                    <button type="button" className={chip(false)} onClick={() => rotate90(1)}>
                      <RotateCw size={12} className="mr-1 inline" />90° R
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-50 px-4 py-3 text-[13px] font-bold text-slate-600 ring-1 ring-slate-200/70">
                  <p>
                    Crop box:{" "}
                    <span className="text-slate-900">
                      {box ? `${Math.round(box.w)} × ${Math.round(box.h)} px` : "—"}
                    </span>
                  </p>
                  <p>
                    Result:{" "}
                    <span className="text-slate-900">
                      {resultDims ? `${resultDims.w} × ${resultDims.h} px` : "—"}
                    </span>
                    {exactSize && targetSize ? " (exact)" : ""}
                  </p>
                  {perspective && (
                    <p className="mt-1 text-indigo-600">Drag the 4 corner dots onto the document corners.</p>
                  )}
                </div>

                <div className="space-y-2">
                  {!perspective ? (
                    <button
                      type="button"
                      className="flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-black text-indigo-700 ring-2 ring-indigo-200 transition hover:ring-indigo-400"
                      onClick={startPerspective}
                    >
                      <Wand2 size={15} /> Perspective crop
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-black text-slate-600 ring-2 ring-slate-200 transition hover:ring-slate-300"
                      onClick={() => { setPerspective(false); setCorners([]); }}
                    >
                      <X size={15} /> Cancel perspective
                    </button>
                  )}
                  <button type="button" className={navyBtn} onClick={applyCrop} disabled={!cropUnapplied && !perspective}>
                    <Check size={16} /> {perspective ? "Apply perspective crop" : "Apply crop"}
                  </button>
                  <button
                    type="button"
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-2.5 text-[13px] font-black text-slate-500 ring-1 ring-slate-200 transition hover:text-slate-800"
                    onClick={resetCrop}
                  >
                    <Eraser size={14} /> Reset
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="flex flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-3 text-sm font-black text-white shadow transition hover:brightness-110"
                    onClick={() =>
                      sourceRef.current &&
                      setFilters(enhanceValues(meanLuminance(sourceRef.current)))
                    }
                  >
                    <Sparkles size={15} /> Enhance
                  </button>
                  <button
                    type="button"
                    className="rounded-full bg-white px-4 py-3 text-sm font-black text-slate-500 ring-1 ring-slate-200 transition hover:text-slate-800"
                    onClick={() => setFilters(ZERO_FILTERS)}
                  >
                    Reset
                  </button>
                </div>
                <div className="space-y-3">
                  {FILTER_SLIDERS.map(({ key, label: text }) =>
                    sliderRow(text, filters[key], -100, 100, (v) =>
                      setFilters((f) => ({ ...f, [key]: v })),
                    ),
                  )}
                </div>
                <div className="rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-100">
                  {sliderRow("Background cleanup", filters.cleanup, 0, 100, (v) =>
                    setFilters((f) => ({ ...f, cleanup: v })),
                  )}
                  <p className="mt-1 text-[11px] font-semibold leading-snug text-emerald-700">
                    Whitens the background and removes shadows / grey tint — for scans and ID copies.
                  </p>
                </div>
                <button type="button" className={navyBtn} onClick={applyFilters} disabled={filtersAreZero(filters)}>
                  <Check size={16} /> Apply filters
                </button>
                <p className="text-[11px] font-semibold leading-snug text-slate-400">
                  Preview is live. Download also includes filters you have not applied yet.
                </p>
              </div>
            )}
          </div>
        </aside>

        {/* ---------- centre editor ---------- */}
        <section className="flex min-h-[70vh] flex-col overflow-hidden rounded-[26px] bg-white shadow-xl shadow-indigo-200/40 ring-1 ring-white lg:min-h-0">
          <div className="flex flex-wrap items-center gap-2 bg-emerald-100/80 px-4 py-2.5">
            <button
              type="button"
              className="flex items-center gap-1.5 rounded-full bg-[#1e2a5a] px-4 py-2 text-xs font-black text-white shadow transition hover:bg-[#27377a]"
              onClick={() => inputRef.current?.click()}
            >
              <FolderOpen size={14} /> Open image / PDF
            </button>
            <span className="mx-1 hidden h-6 w-px bg-emerald-900/10 sm:block" />
            <button
              type="button" aria-label="Undo" disabled={!histState.undo}
              onClick={undo}
              className="rounded-full bg-white p-2 text-slate-600 shadow-sm transition hover:text-indigo-700 disabled:opacity-35"
            >
              <Undo2 size={15} />
            </button>
            <button
              type="button" aria-label="Redo" disabled={!histState.redo}
              onClick={redo}
              className="rounded-full bg-white p-2 text-slate-600 shadow-sm transition hover:text-indigo-700 disabled:opacity-35"
            >
              <Redo2 size={15} />
            </button>
            <span className="mx-1 hidden h-6 w-px bg-emerald-900/10 sm:block" />
            <button
              type="button" aria-label="Zoom out" disabled={!dims}
              onClick={() => setZoom(clamp(effZoom / 1.25, 0.02, 6))}
              className="rounded-full bg-white p-2 text-slate-600 shadow-sm transition hover:text-indigo-700 disabled:opacity-35"
            >
              <Minus size={15} />
            </button>
            <span className="w-14 text-center text-xs font-black text-slate-700">
              {dims ? `${Math.round(effZoom * 100)}%` : "—"}
            </span>
            <button
              type="button" aria-label="Zoom in" disabled={!dims}
              onClick={() => setZoom(clamp(effZoom * 1.25, 0.02, 6))}
              className="rounded-full bg-white p-2 text-slate-600 shadow-sm transition hover:text-indigo-700 disabled:opacity-35"
            >
              <Plus size={15} />
            </button>
            <button
              type="button" disabled={!dims}
              onClick={() => setZoom(null)}
              className="flex items-center gap-1 rounded-full bg-white px-3 py-2 text-xs font-black text-slate-600 shadow-sm transition hover:text-indigo-700 disabled:opacity-35"
            >
              <Maximize size={13} /> Fit
            </button>
            <button
              type="button" disabled={!dims}
              onClick={() => setZoom(1)}
              className="rounded-full bg-white px-3 py-2 text-xs font-black text-slate-600 shadow-sm transition hover:text-indigo-700 disabled:opacity-35"
            >
              100%
            </button>
            <span className="ml-auto truncate text-xs font-extrabold text-slate-500">
              {dims ? `${imageName ? `${imageName} · ` : ""}${dims.w} × ${dims.h} px` : ""}
            </span>
          </div>

          <div
            ref={scrollRef}
            className={`relative min-h-0 flex-1 overflow-auto bg-[#3a3f47] ${dragOver ? "ring-4 ring-inset ring-sky-400" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void loadFile(f);
            }}
            onWheel={(e) => {
              if ((e.ctrlKey || e.metaKey) && dims) {
                e.preventDefault();
                setZoom(clamp(effZoom * (e.deltaY < 0 ? 1.12 : 0.89), 0.02, 6));
              }
            }}
          >
            {!dims ? (
              <div className="flex h-full min-h-[420px] items-center justify-center p-6">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex w-full max-w-xl flex-col items-center justify-center gap-3 rounded-[22px] border-[3px] border-dashed border-sky-300/80 bg-white/5 px-6 py-16 text-center transition hover:border-sky-300 hover:bg-white/10"
                >
                  <span className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-violet-600 text-white shadow-xl">
                    <UploadCloud size={36} />
                  </span>
                  <span className="text-lg font-black text-white">Drop an image or PDF here</span>
                  <span className="text-[13px] font-semibold text-slate-300">
                    or click to choose · paste with Ctrl+V
                  </span>
                  <span className="rounded-full bg-white/10 px-4 py-1.5 text-xs font-extrabold text-slate-200">
                    JPG · PNG · WebP · GIF · BMP · PDF
                  </span>
                </button>
              </div>
            ) : (
              <div className="flex min-h-full items-center justify-center p-6">
                <div
                  className="relative shrink-0 touch-none select-none shadow-2xl"
                  style={{
                    width: Math.max(1, Math.round(dims.w * effZoom)),
                    height: Math.max(1, Math.round(dims.h * effZoom)),
                  }}
                  onPointerDown={onOverlayDown}
                  onPointerMove={onOverlayMove}
                  onPointerUp={onOverlayUp}
                >
                  <canvas
                    ref={displayCanvasRef}
                    className="pointer-events-none absolute inset-0 h-full w-full bg-white"
                    style={{ transform: angle ? `rotate(${angle}deg)` : undefined }}
                  />
                  {tab === "crop" && !perspective && box && (
                    <div
                      className="absolute border-2 border-dashed border-white shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
                      style={{
                        left: box.x * effZoom,
                        top: box.y * effZoom,
                        width: box.w * effZoom,
                        height: box.h * effZoom,
                        cursor: "move",
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                        const wrapper = (e.currentTarget.parentElement as HTMLElement);
                        dragRef.current = { kind: "move", start: toImage(e, wrapper), box: { ...box } };
                      }}
                    >
                      <div className="pointer-events-none absolute inset-0">
                        <div className="absolute left-1/3 top-0 h-full w-px bg-white/60" />
                        <div className="absolute left-2/3 top-0 h-full w-px bg-white/60" />
                        <div className="absolute left-0 top-1/3 h-px w-full bg-white/60" />
                        <div className="absolute left-0 top-2/3 h-px w-full bg-white/60" />
                      </div>
                      {HANDLES.map((h) => (
                        <span
                          key={h}
                          className={`absolute z-10 h-3.5 w-3.5 rounded-sm border-2 border-slate-900 bg-white shadow ${HANDLE_POS[h]}`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                            const wrapper = (e.currentTarget.parentElement?.parentElement as HTMLElement);
                            dragRef.current = {
                              kind: "resize", handle: h,
                              start: toImage(e, wrapper), box: { ...box },
                            };
                          }}
                        />
                      ))}
                      <span className="pointer-events-none absolute left-1/2 top-full z-10 mt-2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900/85 px-3 py-1 text-[11px] font-extrabold text-white">
                        {Math.round(box.w)} × {Math.round(box.h)} px
                      </span>
                    </div>
                  )}
                  {tab === "crop" && perspective && corners.length === 4 && (
                    <>
                      <svg
                        className="pointer-events-none absolute inset-0 h-full w-full"
                        viewBox={`0 0 ${dims.w} ${dims.h}`}
                        preserveAspectRatio="none"
                      >
                        <polygon
                          points={corners.map((c) => `${c.x},${c.y}`).join(" ")}
                          fill="rgba(56,189,248,0.18)"
                          stroke="#38bdf8"
                          strokeWidth={2 / Math.max(effZoom, 0.05)}
                          strokeDasharray={`${7 / Math.max(effZoom, 0.05)} ${5 / Math.max(effZoom, 0.05)}`}
                        />
                      </svg>
                      {corners.map((c, i) => (
                        <span
                          key={i}
                          className="absolute z-10 h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-[3px] border-sky-500 bg-white shadow active:cursor-grabbing"
                          style={{ left: c.x * effZoom, top: c.y * effZoom }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                            dragRef.current = { kind: "corner", index: i };
                          }}
                        />
                      ))}
                    </>
                  )}
                </div>
              </div>
            )}
            {busy && (
              <p className="absolute left-1/2 top-4 flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900/90 px-4 py-2 text-xs font-extrabold text-white shadow-xl">
                <Loader2 size={14} className="animate-spin" /> {busy}
              </p>
            )}
          </div>

          <footer className="bg-white px-4 py-2 text-center text-[11px] font-semibold text-slate-400">
            Drag on the image to draw a crop box · drag inside to move · handles resize ·
            Ctrl+scroll zooms · Ctrl+V pastes · nothing is saved or uploaded.
          </footer>
        </section>

        {/* ---------- right export ---------- */}
        <aside className="h-fit rounded-[26px] bg-white/90 p-5 shadow-xl shadow-indigo-200/40 ring-1 ring-white lg:min-h-0 lg:overflow-y-auto">
          <h2 className="mb-4 text-[11px] font-black uppercase tracking-[0.2em] text-slate-400">
            Export
          </h2>
          <div className={!dims ? "pointer-events-none opacity-45" : ""}>
            <span className={label}>Format</span>
            <div className="mb-5 grid grid-cols-3 gap-1 rounded-full bg-slate-100 p-1">
              {(["jpg", "png", "webp"] as ExportFormat[]).map((f) => (
                <button
                  key={f} type="button"
                  onClick={() => setFormat(f)}
                  className={`rounded-full py-2 text-xs font-black uppercase transition ${
                    format === f ? "bg-[#1e2a5a] text-white shadow" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            {sliderRow("Quality", quality, 10, 100, setQuality)}
            <p className="mb-5 mt-1 flex items-center gap-1.5 text-xs font-bold text-slate-500">
              {estimating && <Loader2 size={12} className="animate-spin" />}
              Estimated size:{" "}
              <span className="font-black text-slate-800">{estimate || "—"}</span>
              {format === "png" && <span className="text-slate-400">(PNG ignores quality)</span>}
            </p>

            <span className={label}>Size limit (exact fit)</span>
            <div className="flex items-center gap-2">
              <input
                type="number" min={5} inputMode="numeric" placeholder="No limit"
                value={limitKB}
                onChange={(e) => setLimitKB(e.target.value)}
                className={numInput}
                aria-label="Size limit in KB"
              />
              <span className="text-sm font-extrabold text-slate-500">KB</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[50, 100, 200, 500].map((kb) => (
                <button
                  key={kb} type="button"
                  className={chip(limitKB === String(kb))}
                  onClick={() => setLimitKB(String(kb))}
                >
                  {kb} KB
                </button>
              ))}
              <button
                type="button"
                className={chip(limitKB === "1024")}
                onClick={() => setLimitKB("1024")}
              >
                1 MB
              </button>
              {limitKB && (
                <button type="button" className={chip(false)} onClick={() => setLimitKB("")}>
                  Clear
                </button>
              )}
            </div>
            {limitBytes && (
              <p className="mt-2 text-[11px] font-semibold leading-snug text-indigo-600">
                Quality and size adjust automatically to land just under {limitKB} KB.
              </p>
            )}
            {resultLine && (
              <p className="mt-3 rounded-2xl bg-emerald-50 px-3.5 py-2.5 text-[12px] font-extrabold leading-snug text-emerald-800 ring-1 ring-emerald-100">
                {resultLine}
              </p>
            )}

            <div className="mt-5">
              <span className={label}>Filename</span>
              <div className="flex items-center gap-1.5">
                <input
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  placeholder="image-edited"
                  className={numInput}
                  aria-label="Filename"
                />
                <span className="text-sm font-extrabold text-slate-400">.{format}</span>
              </div>
            </div>

            <button
              type="button" className={`${navyBtn} mt-5`}
              disabled={!dims || !!busy}
              onClick={onDownloadClick}
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              Download
            </button>
            <p className="mt-4 flex items-start gap-1.5 text-[11px] font-semibold leading-snug text-slate-400">
              <ShieldCheck size={14} className="mt-px shrink-0 text-emerald-500" />
              Processed locally in your browser. No upload, no history, nothing saved on a server.
            </p>
          </div>
        </aside>
      </div>

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-[60] max-w-[92vw] -translate-x-1/2 rounded-full bg-slate-900 px-5 py-3 text-center text-[13px] font-extrabold text-white shadow-2xl">
          {toast}
        </div>
      )}

      {confirmCrop && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-[24px] bg-white p-6 shadow-2xl">
            <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
              <Crop size={18} className="text-indigo-600" /> Crop not applied yet
            </h3>
            <p className="mt-2 text-[13px] font-semibold leading-relaxed text-slate-500">
              You drew a crop box but have not applied it. Download the full
              image as it is, or apply the crop first?
            </p>
            <div className="mt-5 space-y-2">
              <button
                type="button" className={navyBtn}
                onClick={() => {
                  setConfirmCrop(false);
                  applyCrop();
                  window.setTimeout(() => void doDownload(), 60);
                }}
              >
                Apply crop &amp; download
              </button>
              <button
                type="button"
                className="w-full rounded-full bg-white px-5 py-3 text-sm font-black text-slate-600 ring-2 ring-slate-200 transition hover:ring-slate-300"
                onClick={() => {
                  setConfirmCrop(false);
                  void doDownload();
                }}
              >
                Download without crop
              </button>
              <button
                type="button"
                className="w-full py-1.5 text-[13px] font-black text-slate-400 hover:text-slate-700"
                onClick={() => setConfirmCrop(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {pdfPick && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-[24px] bg-white p-6 shadow-2xl">
            <div className="mb-1 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-black text-slate-900">
                <FileImage size={18} className="text-indigo-600" /> Choose a PDF page
              </h3>
              <button
                type="button" aria-label="Close"
                className="rounded-full bg-slate-100 p-2 text-slate-500 hover:bg-slate-200"
                onClick={() => setPdfPick(null)}
              >
                <X size={15} />
              </button>
            </div>
            <p className="mb-4 text-[13px] font-semibold text-slate-500">
              {pdfPick.name} has {pdfPick.thumbs.length} pages. Tap the page you want to edit.
            </p>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {pdfPick.thumbs.map((thumb, i) => (
                <button
                  key={i} type="button"
                  className="rounded-2xl bg-slate-50 p-2 ring-1 ring-slate-200 transition hover:ring-2 hover:ring-indigo-500"
                  onClick={() => {
                    const pick = pdfPick;
                    setPdfPick(null);
                    void loadPdfPage(pick.bytes, i + 1, pick.name);
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumb} alt={`Page ${i + 1}`} className="mx-auto h-36 w-full rounded-lg object-contain bg-white" />
                  <span className="mt-1.5 block text-xs font-extrabold text-slate-600">
                    Page {i + 1}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
