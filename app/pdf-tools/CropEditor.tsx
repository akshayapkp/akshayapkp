"use client";

/**
 * Full-screen per-page crop editor (reference layout): dark slate
 * canvas, draw/move/resize a crop box per page, zoom, pan, rotate,
 * apply-to-all. Boxes are stored normalised (0..1) per page.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check, ChevronLeft, ChevronRight, Copy, Eraser, Hand, Maximize,
  Minus, MoveHorizontal, Plus, RotateCw, X,
} from "lucide-react";
import { clamp } from "@/lib/pdf-jpg-tools/core";
import { openPdf, renderPage, type PageCrop } from "@/lib/pdf-jpg-tools/pdf";

type Box = PageCrop;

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

export default function CropEditor({
  bytes,
  initialCrops,
  initialRotations,
  onDone,
  onClose,
}: {
  bytes: Uint8Array;
  initialCrops: Array<Box | null>;
  initialRotations: number[];
  onDone: (crops: Array<Box | null>, rotations: number[]) => void;
  onClose: () => void;
}) {
  const [images, setImages] = useState<string[]>([]);
  const [aspects, setAspects] = useState<number[]>([]);
  const [crops, setCrops] = useState<Array<Box | null>>(initialCrops);
  const [rotations, setRotations] = useState<number[]>(initialRotations);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(0.97);
  const [stageSize, setStageSize] = useState<{ w: number; h: number } | null>(null);
  const zoomTouchedRef = useRef(false);
  const [panMode, setPanMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const stageRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<
    | { kind: "draw"; startX: number; startY: number }
    | { kind: "move"; startX: number; startY: number; box: Box }
    | { kind: "resize"; handle: Handle; startX: number; startY: number; box: Box }
    | { kind: "pan"; startX: number; startY: number; sl: number; st: number }
    | null
  >(null);

  const renderOne = useCallback(
    async (doc: unknown, index: number, rotation: number) => {
      const { canvas, size } = await renderPage(doc, index + 1, 1300 / 595, rotation);
      return { url: canvas.toDataURL("image/jpeg", 0.88), aspect: size.w / size.h };
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const doc = await openPdf(bytes);
        const imgs: string[] = [];
        const asps: number[] = [];
        for (let i = 0; i < doc.numPages; i++) {
          const r = await renderOne(doc, i, initialRotations[i] || 0);
          imgs.push(r.url);
          asps.push(r.aspect);
        }
        await doc.destroy?.();
        if (!cancelled) {
          setImages(imgs);
          setAspects(asps);
          setCrops((prev) =>
            prev.length === imgs.length ? prev : imgs.map((_, i) => prev[i] ?? null),
          );
          setRotations((prev) =>
            prev.length === imgs.length ? prev : imgs.map((_, i) => prev[i] ?? 0),
          );
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          setError("Could not open this PDF for cropping. It may be password-protected.");
          setLoading(false);
        }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bytes]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const box = crops[page] ?? null;
  const setBox = (b: Box | null) =>
    setCrops((prev) => prev.map((c, i) => (i === page ? b : c)));

  const toNorm = (e: React.PointerEvent) => {
    const rect = stageRef.current!.getBoundingClientRect();
    return {
      x: clamp((e.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((e.clientY - rect.top) / rect.height, 0, 1),
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (loading) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    if (panMode && !e.shiftKey) {
      const sc = scrollRef.current!;
      dragRef.current = { kind: "pan", startX: e.clientX, startY: e.clientY, sl: sc.scrollLeft, st: sc.scrollTop };
      return;
    }
    const p = toNorm(e);
    dragRef.current = { kind: "draw", startX: p.x, startY: p.y };
    setBox({ x: p.x, y: p.y, w: 0.001, h: 0.001 });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === "pan") {
      const sc = scrollRef.current!;
      sc.scrollLeft = drag.sl - (e.clientX - drag.startX);
      sc.scrollTop = drag.st - (e.clientY - drag.startY);
      return;
    }
    const p = toNorm(e);
    if (drag.kind === "draw") {
      setBox({
        x: Math.min(drag.startX, p.x),
        y: Math.min(drag.startY, p.y),
        w: Math.abs(p.x - drag.startX),
        h: Math.abs(p.y - drag.startY),
      });
    } else if (drag.kind === "move") {
      setBox({
        ...drag.box,
        x: clamp(drag.box.x + (p.x - drag.startX), 0, 1 - drag.box.w),
        y: clamp(drag.box.y + (p.y - drag.startY), 0, 1 - drag.box.h),
      });
    } else {
      const b = { ...drag.box };
      const dx = p.x - drag.startX;
      const dy = p.y - drag.startY;
      if (drag.handle.includes("e")) b.w = clamp(drag.box.w + dx, 0.02, 1 - b.x);
      if (drag.handle.includes("s")) b.h = clamp(drag.box.h + dy, 0.02, 1 - b.y);
      if (drag.handle.includes("w")) {
        const nx = clamp(drag.box.x + dx, 0, drag.box.x + drag.box.w - 0.02);
        b.w = drag.box.w + (drag.box.x - nx);
        b.x = nx;
      }
      if (drag.handle.includes("n")) {
        const ny = clamp(drag.box.y + dy, 0, drag.box.y + drag.box.h - 0.02);
        b.h = drag.box.h + (drag.box.y - ny);
        b.y = ny;
      }
      setBox(b);
    }
  };

  const onPointerUp = () => {
    if (dragRef.current?.kind === "draw" && box && (box.w < 0.015 || box.h < 0.015)) {
      setBox(null); // a click, not a box
    }
    dragRef.current = null;
  };

  const rotate = async () => {
    const next = ((rotations[page] || 0) + 90) % 360;
    const nextRotations = rotations.map((r, i) => (i === page ? next : r));
    setRotations(nextRotations);
    setBox(null);
    try {
      const doc = await openPdf(bytes);
      const r = await renderOne(doc, page, next);
      await doc.destroy?.();
      setImages((prev) => prev.map((u, i) => (i === page ? r.url : u)));
      setAspects((prev) => prev.map((a, i) => (i === page ? r.aspect : a)));
    } catch { /* keep old image */ }
  };

  const baseW = 780;
  const aspect = aspects[page] || 0.707;
  /* Fit zoom from the real stage size (width AND height), so the
     whole page is visible at the centre 1366x768 screen instead of
     the old fixed 97% that overflowed the stage height. Manual
     zoom (buttons / Ctrl+wheel / Width) sticks until Fit/Reset. */
  const fitZoom = stageSize
    ? clamp(Math.min((stageSize.w - 48) / baseW, ((stageSize.h - 48) * aspect) / baseW), 0.3, 3)
    : 0.97;
  const widthZoom = stageSize ? clamp((stageSize.w - 48) / baseW, 0.3, 3) : 1.45;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setStageSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setStageSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!zoomTouchedRef.current) setZoom(fitZoom);
  }, [fitZoom]);
  const manualZoom = (next: number | ((z: number) => number)) => {
    zoomTouchedRef.current = true;
    setZoom(next);
  };
  const fitPage = () => {
    zoomTouchedRef.current = false;
    setZoom(fitZoom);
  };
  const displayW = Math.round(baseW * zoom);
  const displayH = Math.round(displayW / aspect);

  const btn =
    "flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/20 disabled:opacity-40";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900 text-white">
      <header className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-2.5">
        <h2 className="text-sm font-black">
          Crop — page {page + 1} of {Math.max(1, images.length)}
        </h2>
        <div className="ml-2 flex items-center gap-1">
          <button type="button" className={btn} disabled={page <= 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft size={14} /> Prev
          </button>
          <button type="button" className={btn} disabled={page >= images.length - 1} onClick={() => setPage(page + 1)}>
            Next <ChevronRight size={14} />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className={btn} onClick={() => manualZoom((z) => clamp(z - 0.15, 0.3, 3))} aria-label="Zoom out"><Minus size={14} /></button>
          <span className="w-12 text-center text-xs font-bold">{Math.round(zoom * 100)}%</span>
          <button type="button" className={btn} onClick={() => manualZoom((z) => clamp(z + 0.15, 0.3, 3))} aria-label="Zoom in"><Plus size={14} /></button>
          <button type="button" className={btn} onClick={fitPage}><Maximize size={13} /> Fit</button>
          <button type="button" className={btn} onClick={() => manualZoom(widthZoom)}><MoveHorizontal size={13} /> Width</button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className={btn} onClick={() => { setBox(null); fitPage(); }}>Reset</button>
          <button
            type="button"
            className={`${btn} ${panMode ? "!bg-sky-500" : ""}`}
            onClick={() => setPanMode((v) => !v)}
          >
            <Hand size={13} /> Pan
          </button>
          <button type="button" className={btn} onClick={rotate}><RotateCw size={13} /> Rotate</button>
          <button type="button" className={btn} onClick={() => setBox(null)}><Eraser size={13} /> Clear</button>
          <button
            type="button"
            className={btn}
            disabled={!box}
            onClick={() => box && setCrops(crops.map(() => ({ ...box })))}
          >
            <Copy size={13} /> Apply to all pages
          </button>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${box ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-slate-300"}`}>
            {box ? "Crop box set" : "No crop box yet"}
          </span>
          <button type="button" className={btn} onClick={onClose}><X size={14} /> Close</button>
          <button
            type="button"
            className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-1.5 text-xs font-black text-white shadow transition hover:brightness-110"
            onClick={() => onDone(crops, rotations)}
          >
            <Check size={14} /> Done
          </button>
        </div>
      </header>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-auto bg-slate-800"
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            manualZoom((z) => clamp(z - Math.sign(e.deltaY) * 0.1, 0.3, 3));
          }
        }}
      >
        <div className="flex min-h-full items-center justify-center p-6">
          {loading ? (
            <p className="mt-24 text-sm font-bold text-slate-300">Opening pages…</p>
          ) : error ? (
            <p className="mt-24 max-w-md text-center text-sm font-bold text-rose-300">{error}</p>
          ) : (
            <div
              ref={stageRef}
              className={`relative shrink-0 touch-none select-none shadow-2xl ${panMode ? "cursor-grab" : "cursor-crosshair"}`}
              style={{ width: displayW, height: displayH }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={images[page]}
                alt={`Page ${page + 1}`}
                className="pointer-events-none absolute inset-0 h-full w-full bg-white"
                draggable={false}
              />
              {box && (
                <>
                  <div className="pointer-events-none absolute inset-0 bg-slate-950/55" />
                  <div
                    className="absolute border-2 border-sky-400 shadow-[0_0_0_1px_rgba(255,255,255,0.7)]"
                    style={{
                      left: `${box.x * 100}%`,
                      top: `${box.y * 100}%`,
                      width: `${box.w * 100}%`,
                      height: `${box.h * 100}%`,
                      backgroundImage: `url(${images[page]})`,
                      backgroundSize: `${100 / Math.max(box.w, 0.001)}% ${100 / Math.max(box.h, 0.001)}%`,
                      backgroundPosition: `${(box.x / Math.max(1 - box.w, 0.001)) * 100}% ${(box.y / Math.max(1 - box.h, 0.001)) * 100}%`,
                      cursor: "move",
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                      const p = toNorm(e);
                      dragRef.current = { kind: "move", startX: p.x, startY: p.y, box: { ...box } };
                    }}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                  >
                    <div className="pointer-events-none absolute inset-0">
                      <div className="absolute left-1/3 top-0 h-full w-px bg-white/50" />
                      <div className="absolute left-2/3 top-0 h-full w-px bg-white/50" />
                      <div className="absolute left-0 top-1/3 h-px w-full bg-white/50" />
                      <div className="absolute left-0 top-2/3 h-px w-full bg-white/50" />
                    </div>
                    {HANDLES.map((h) => (
                      <span
                        key={h}
                        className={`absolute z-10 h-3.5 w-3.5 rounded-full border-2 border-sky-500 bg-white shadow ${HANDLE_POS[h]}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                          const p = toNorm(e);
                          dragRef.current = { kind: "resize", handle: h, startX: p.x, startY: p.y, box: { ...box } };
                        }}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <footer className="border-t border-white/10 px-4 py-2 text-center text-[11px] font-semibold text-slate-300">
        Drag on the page to draw a crop box · drag inside to move · drag edges to resize ·
        Pan tool (or Shift+drag) to draw while panning · Ctrl+scroll to zoom · Esc to close.
        Pages without a box are kept full.
      </footer>
    </div>
  );
}
