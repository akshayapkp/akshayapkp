"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, X } from "lucide-react";
import {
  canvasToRgba,
  imageToCanvas,
  loadImageEl,
  perspectiveOutputSize,
  rgbaToCanvas,
  warpPerspective,
  type Point,
} from "../lib/photoEnhance";

/**
 * Perspective straighten: drag the 4 corner points to the corners of the
 * tilted photo/document, then Apply warps it straight (homography).
 */
export default function PerspectiveDialog({
  open, image, onCancel, onDone,
}: {
  open: boolean;
  image: string | null;
  onCancel: () => void;
  onDone: (image: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sourceRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef({ x: 0, y: 0, scale: 1 });
  const dragRef = useRef<number | null>(null);
  const [corners, setCorners] = useState<Point[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const defaultCorners = (w: number, h: number): Point[] => [
    { x: w * 0.08, y: h * 0.08 },
    { x: w * 0.92, y: h * 0.08 },
    { x: w * 0.92, y: h * 0.92 },
    { x: w * 0.08, y: h * 0.92 },
  ];

  useEffect(() => {
    if (!open || !image) return;
    let cancelled = false;
    loadImageEl(image)
      .then((img) => {
        if (cancelled) return;
        const canvas = imageToCanvas(img, 1600);
        sourceRef.current = canvas;
        setCorners(defaultCorners(canvas.width, canvas.height));
        setError("");
      })
      .catch(() => setError("Could not open this photo."));
    return () => { cancelled = true; };
  }, [open, image]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const source = sourceRef.current;
    if (!open || !canvas || !source || corners.length !== 4) return;
    const box = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, Math.round(box.width * dpr));
    const ch = Math.max(1, Math.round(box.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw; canvas.height = ch;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, cw, ch);
    const scale = Math.min(cw / source.width, ch / source.height);
    const dw = source.width * scale, dh = source.height * scale;
    const ox = (cw - dw) / 2, oy = (ch - dh) / 2;
    viewRef.current = { x: ox, y: oy, scale };
    ctx.drawImage(source, ox, oy, dw, dh);
    const pts = corners.map((p) => ({ x: ox + p.x * scale, y: oy + p.y * scale }));
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = "rgba(124,58,237,0.18)";
    ctx.fill();
    ctx.strokeStyle = "#a78bfa";
    ctx.lineWidth = 2.5 * dpr;
    ctx.stroke();
    pts.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 11 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = "#7c3aed";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2.5 * dpr;
      ctx.stroke();
    });
  }, [open, corners]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setCorners((c) => [...c]));
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [open]);

  if (!open) return null;

  const pointFromEvent = (e: React.PointerEvent<HTMLCanvasElement>): Point | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const box = canvas.getBoundingClientRect();
    const v = viewRef.current;
    const factor = canvas.width / Math.max(1, box.width);
    return {
      x: ((e.clientX - box.left) * factor - v.x) / v.scale,
      y: ((e.clientY - box.top) * factor - v.y) / v.scale,
    };
  };

  const apply = () => {
    const source = sourceRef.current;
    if (!source || corners.length !== 4) return;
    setBusy(true);
    setError("");
    // Let the busy state paint before the warp loop.
    window.setTimeout(() => {
      try {
        const { w, h } = perspectiveOutputSize(corners);
        const warped = warpPerspective(canvasToRgba(source), corners, w, h);
        if (!warped) throw new Error("Those corner points cannot be straightened. Move them and try again.");
        onDone(rgbaToCanvas(warped).toDataURL("image/png"));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Straightening failed. Try again.");
      } finally {
        setBusy(false);
      }
    }, 30);
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/70 p-2 backdrop-blur-md">
      {/* Full-height fit: canvas flexes, no scrollbar, buttons always visible. */}
      <div className="flex h-[calc(100dvh-1rem)] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between bg-gradient-to-r from-violet-700 via-fuchsia-600 to-indigo-600 px-4 py-3 text-white sm:px-5">
          <div>
            <h3 className="text-lg font-black">Perspective Straighten</h3>
            <p className="hidden text-xs text-indigo-50/90 min-[480px]:block">
              Drag the 4 corner points to the corners of the tilted photo, then Apply.
            </p>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 transition hover:bg-white/20">
            <X size={19} />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col p-3 sm:p-4">
          <canvas
            ref={canvasRef}
            className="block min-h-0 w-full flex-1 touch-none rounded-2xl bg-slate-900"
            onPointerDown={(e) => {
              const p = pointFromEvent(e);
              if (!p) return;
              let best = -1, bestDist = Infinity;
              corners.forEach((c, i) => {
                const d = Math.hypot(c.x - p.x, c.y - p.y);
                if (d < bestDist) { bestDist = d; best = i; }
              });
              const source = sourceRef.current;
              const threshold = source ? Math.max(source.width, source.height) * 0.08 : 60;
              if (best >= 0 && bestDist < threshold) {
                dragRef.current = best;
                (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
              }
            }}
            onPointerMove={(e) => {
              if (dragRef.current === null) return;
              const p = pointFromEvent(e);
              const source = sourceRef.current;
              if (!p || !source) return;
              const idx = dragRef.current;
              setCorners((prev) => prev.map((c, i) =>
                i === idx
                  ? { x: Math.min(source.width, Math.max(0, p.x)), y: Math.min(source.height, Math.max(0, p.y)) }
                  : c
              ));
            }}
            onPointerUp={() => { dragRef.current = null; }}
            onPointerCancel={() => { dragRef.current = null; }}
          />
          {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-xs font-bold text-red-700">{error}</p>}
          <div className="mt-3 flex shrink-0 flex-wrap gap-2">
            <button type="button" disabled={busy || corners.length !== 4} onClick={apply}
              className="flex-1 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-3 text-sm font-black text-white shadow-md transition hover:-translate-y-0.5 disabled:opacity-40">
              {busy ? "Straightening…" : "Apply Straighten"}
            </button>
            <button type="button"
              onClick={() => {
                const source = sourceRef.current;
                if (source) setCorners(defaultCorners(source.width, source.height));
              }}
              className="flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-3 text-sm font-black text-slate-700 hover:bg-slate-50">
              <RotateCcw size={16} /> Reset Corners
            </button>
            <button type="button" onClick={onCancel}
              className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-black text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
