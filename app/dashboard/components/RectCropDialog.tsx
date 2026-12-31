"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, RotateCcw, RotateCw, X } from "lucide-react";

type Point = { x: number; y: number };
type Rect = { x: number; y: number; w: number; h: number };
type Handle = "move" | "tl" | "tr" | "br" | "bl" | "t" | "r" | "b" | "l";
type Drag = { handle: Handle; start: Point; rect: Rect };

const MIN = 24;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
function fitRect(aspect: number | null, W: number, H: number): Rect {
  if (!aspect) return { x: W * .05, y: H * .05, w: W * .9, h: H * .9 };
  const w = Math.min(W * .9, H * .9 * aspect), h = w / aspect;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}
/** Switching shape keeps the staff framing: Free Size keeps the box
 *  exactly as-is (just unlocks it); a fixed shape keeps the centre and
 *  width, deriving height from the aspect. Never stretches the photo. */
function rectForAspect(aspect: number | null, current: Rect, W: number, H: number): Rect {
  if (!W || !H) return current;
  if (!aspect) return current;
  let w = Math.min(current.w, W), h = w / aspect;
  if (h > H) { h = H; w = h * aspect; }
  const cx = current.x + current.w / 2, cy = current.y + current.h / 2;
  return { x: clamp(cx - w / 2, 0, W - w), y: clamp(cy - h / 2, 0, H - h), w, h };
}

export default function RectCropDialog({ open, image, onCancel, onDone, targetAspect, targetLabel, defaultFree = true }: {
  open: boolean; image: string | null; onCancel: () => void; onDone: (image: string) => void; targetAspect?: number;
  /** Name for the exact-output preset button, e.g. "PSC size". */
  targetLabel?: string;
  /** Every crop tool starts in Free Size (Irfan, 2026-12-30), PSC
   *  included. The exact final output size is still enforced by the
   *  caller (uniform fit, never stretched); staff tap the output-size
   *  preset when they want the crop locked to it. */
  defaultFree?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sourceRef = useRef<HTMLCanvasElement | null>(null);
  const originalSourceRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef({ x: 0, y: 0, scale: 1, dpr: 1 });
  const dragRef = useRef<Drag | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [rect, setRect] = useState<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  const [ratioKey, setRatioKey] = useState("free");
  const [error, setError] = useState("");
  const [rotation, setRotation] = useState(0);
  const [hasTransparency, setHasTransparency] = useState(false);
  const [backgroundColor, setBackgroundColor] = useState("#ffffff");
  const validTarget = Number.isFinite(targetAspect) && (targetAspect ?? 0) > 0;
  // Free Size is ALWAYS offered first (Irfan, 2026-12-30): staff may
  // crop any rectangle; where the tool has an exact final size the
  // caller fits this crop into it uniformly — never squashed.
  const presets = [
    { key: "1:1", label: "1:1", value: 1 },
    { key: "7:9", label: "7:9 (35×45)", value: 7 / 9 },
    { key: "3:4", label: "3:4", value: 3 / 4 },
    { key: "4:3", label: "4:3", value: 4 / 3 },
  ].filter(r => !validTarget || Math.abs(r.value - (targetAspect as number)) > 0.01);
  const ratios: { key: string; label: string; value: number | null }[] = [
    { key: "free", label: "Free Size", value: null },
    ...(validTarget ? [{ key: "output", label: targetLabel || "Output size", value: targetAspect as number }] : []),
    ...presets,
  ];
  const ratio = ratios.find(r => r.key === ratioKey)?.value ?? null;

  useEffect(() => {
    if (!open || !image) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const src = document.createElement("canvas");
      src.width = img.naturalWidth; src.height = img.naturalHeight;
      const ctx = src.getContext("2d");
      if (!ctx) { setError("Could not open this image."); return; }
      ctx.drawImage(img, 0, 0); sourceRef.current = src; originalSourceRef.current = src;
      let transparent = false;
      try {
        const pixels = ctx.getImageData(0, 0, src.width, src.height).data;
        for (let i = 3; i < pixels.length; i += 4) { if (pixels[i] < 255) { transparent = true; break; } }
      } catch { transparent = false; }
      setHasTransparency(transparent);
      setBackgroundColor("#ffffff");
      setRotation(0);
      setSize({ width: src.width, height: src.height });
      const key = validTarget && !defaultFree ? "output" : "free";
      setRatioKey(key);
      setRect(fitRect(key === "output" ? targetAspect as number : null, src.width, src.height));
      setError("");
    };
    img.onerror = () => setError("Could not open this image. Please choose a JPG or PNG photo.");
    img.src = image;
    return () => { cancelled = true; };
  }, [open, image]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current, source = sourceRef.current;
    if (!canvas || !source || !size.width || !size.height) return;
    const box = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, Math.round(box.width * dpr)), ch = Math.max(1, Math.round(box.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    ctx.fillStyle = "#e2e8f0"; ctx.fillRect(0, 0, cw, ch);
    const scale = Math.min(cw / source.width, ch / source.height);
    const dw = source.width * scale, dh = source.height * scale;
    const ox = (cw - dw) / 2, oy = (ch - dh) / 2;
    viewRef.current = { x: ox, y: oy, scale, dpr };
    if (hasTransparency) { ctx.fillStyle = backgroundColor; ctx.fillRect(ox, oy, dw, dh); }
    ctx.drawImage(source, ox, oy, dw, dh);
    const rx = ox + rect.x * scale, ry = oy + rect.y * scale, rw = rect.w * scale, rh = rect.h * scale;
    ctx.fillStyle = "rgba(15,23,42,.55)";
    ctx.fillRect(ox, oy, dw, ry - oy); ctx.fillRect(ox, ry + rh, dw, oy + dh - ry - rh);
    ctx.fillRect(ox, ry, rx - ox, rh); ctx.fillRect(rx + rw, ry, ox + dw - rx - rw, rh);
    ctx.strokeStyle = "rgba(255,255,255,.45)"; ctx.lineWidth = dpr; ctx.beginPath();
    for (let i = 1; i < 3; i++) {
      ctx.moveTo(rx + rw * i / 3, ry); ctx.lineTo(rx + rw * i / 3, ry + rh);
      ctx.moveTo(rx, ry + rh * i / 3); ctx.lineTo(rx + rw, ry + rh * i / 3);
    }
    ctx.stroke(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2 * dpr; ctx.strokeRect(rx, ry, rw, rh);
    ctx.fillStyle = "#fff"; ctx.strokeStyle = "#0e7490"; ctx.lineWidth = 2.5 * dpr;
    const corners = [{ x: rx, y: ry }, { x: rx + rw, y: ry }, { x: rx + rw, y: ry + rh }, { x: rx, y: ry + rh }];
    corners.forEach(p => { ctx.beginPath(); ctx.arc(p.x, p.y, 8 * dpr, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); });
    if (!ratio) {
      const mids = [{ x: rx + rw / 2, y: ry }, { x: rx + rw, y: ry + rh / 2 }, { x: rx + rw / 2, y: ry + rh }, { x: rx, y: ry + rh / 2 }];
      mids.forEach(p => { ctx.beginPath(); ctx.arc(p.x, p.y, 6 * dpr, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); });
    }
  }, [rect, size, ratio, hasTransparency, backgroundColor]);

  useEffect(() => { draw(); }, [draw]);
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", draw);
    // The canvas area flexes to the dialog height (no scrollbar), so
    // redraw when its box changes size (e.g. transparency card appears).
    const canvas = canvasRef.current;
    const ro = canvas && typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => draw())
      : null;
    if (canvas && ro) ro.observe(canvas);
    return () => { window.removeEventListener("resize", draw); ro?.disconnect(); };
  }, [open, draw]);

  const pointFromEvent = (e: React.PointerEvent<HTMLCanvasElement>): Point | null => {
    const canvas = canvasRef.current; if (!canvas) return null;
    const box = canvas.getBoundingClientRect(), v = viewRef.current, factor = canvas.width / Math.max(1, box.width);
    return { x: ((e.clientX - box.left) * factor - v.x) / v.scale, y: ((e.clientY - box.top) * factor - v.y) / v.scale };
  };
  const hitTest = (p: Point): Handle | null => {
    const reach = 22 * viewRef.current.dpr / viewRef.current.scale, { x, y, w, h } = rect;
    const near = (q: Point) => Math.hypot(p.x - q.x, p.y - q.y) <= reach;
    if (near({ x, y })) return "tl";
    if (near({ x: x + w, y })) return "tr";
    if (near({ x: x + w, y: y + h })) return "br";
    if (near({ x, y: y + h })) return "bl";
    if (!ratio) {
      if (near({ x: x + w / 2, y })) return "t";
      if (near({ x: x + w, y: y + h / 2 })) return "r";
      if (near({ x: x + w / 2, y: y + h })) return "b";
      if (near({ x, y: y + h / 2 })) return "l";
    }
    return p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h ? "move" : null;
  };
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = pointFromEvent(e); if (!p) return;
    const handle = hitTest(p); if (!handle) return;
    dragRef.current = { handle, start: p, rect: { ...rect } };
    canvasRef.current?.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current; if (!drag) return;
    const p = pointFromEvent(e); if (!p) return;
    const { width: W, height: H } = size, r = drag.rect;
    if (drag.handle === "move") {
      setRect({ ...r, x: clamp(r.x + p.x - drag.start.x, 0, W - r.w), y: clamp(r.y + p.y - drag.start.y, 0, H - r.h) }); return;
    }
    if (drag.handle.length === 2) {
      const right = drag.handle.includes("r"), bottom = drag.handle.includes("b");
      const anchor = { x: right ? r.x : r.x + r.w, y: bottom ? r.y : r.y + r.h };
      const maxW = right ? W - anchor.x : anchor.x, maxH = bottom ? H - anchor.y : anchor.y;
      let w = Math.max(MIN, (right ? 1 : -1) * (p.x - anchor.x));
      let h = Math.max(MIN, (bottom ? 1 : -1) * (p.y - anchor.y));
      if (ratio) { w = Math.min(Math.max(w, h * ratio), maxW, maxH * ratio); h = w / ratio; }
      else { w = Math.min(w, maxW); h = Math.min(h, maxH); }
      setRect({ x: right ? anchor.x : anchor.x - w, y: bottom ? anchor.y : anchor.y - h, w, h }); return;
    }
    const next = { ...r };
    if (drag.handle === "l") { const x = clamp(p.x, 0, r.x + r.w - MIN); next.w = r.x + r.w - x; next.x = x; }
    if (drag.handle === "r") next.w = clamp(p.x, r.x + MIN, W) - r.x;
    if (drag.handle === "t") { const y = clamp(p.y, 0, r.y + r.h - MIN); next.h = r.y + r.h - y; next.y = y; }
    if (drag.handle === "b") next.h = clamp(p.y, r.y + MIN, H) - r.y;
    setRect(next);
  };
  const rotateBy = (degrees: number) => {
    const original = originalSourceRef.current;
    if (!original) return;
    const nextRotation = ((rotation + degrees) % 360 + 360) % 360;
    const radians = (nextRotation * Math.PI) / 180;
    const cos = Math.abs(Math.cos(radians));
    const sin = Math.abs(Math.sin(radians));
    const outWidth = Math.max(1, Math.ceil(original.width * cos + original.height * sin));
    const outHeight = Math.max(1, Math.ceil(original.width * sin + original.height * cos));
    let rotated = original;
    if (nextRotation !== 0) {
      const out = document.createElement("canvas");
      out.width = outWidth;
      out.height = outHeight;
      const ctx = out.getContext("2d");
      if (!ctx) { setError("Could not rotate this photo."); return; }
      ctx.translate(outWidth / 2, outHeight / 2);
      ctx.rotate(radians);
      ctx.drawImage(original, -original.width / 2, -original.height / 2);
      rotated = out;
    }
    sourceRef.current = rotated;
    setRotation(nextRotation);
    setSize({ width: rotated.width, height: rotated.height });
    setRect(fitRect(ratio, rotated.width, rotated.height));
    setError("");
  };
  const resetRotation = () => {
    const original = originalSourceRef.current;
    if (!original) return;
    sourceRef.current = original;
    setRotation(0);
    setSize({ width: original.width, height: original.height });
    setRect(fitRect(ratio, original.width, original.height));
    setError("");
  };
  const saveFullPhoto = () => {
    const src = sourceRef.current;
    if (!src) return;
    try {
      const out = document.createElement("canvas"); out.width = src.width; out.height = src.height;
      const ctx = out.getContext("2d"); if (!ctx) throw new Error("Cannot prepare the photo.");
      if (hasTransparency) { ctx.fillStyle = backgroundColor; ctx.fillRect(0, 0, out.width, out.height); }
      ctx.drawImage(src, 0, 0);
      onDone(out.toDataURL("image/png"));
    } catch { setError("Could not prepare the rotated photo."); }
  };
  const save = () => {
    const src = sourceRef.current; if (!src) return;
    try {
      setError("");
      const out = document.createElement("canvas"); out.width = Math.max(1, Math.round(rect.w)); out.height = Math.max(1, Math.round(rect.h));
      const ctx = out.getContext("2d"); if (!ctx) throw new Error("Cannot prepare the cropped image.");
      if (hasTransparency) { ctx.fillStyle = backgroundColor; ctx.fillRect(0, 0, out.width, out.height); }
      ctx.drawImage(src, rect.x, rect.y, rect.w, rect.h, 0, 0, out.width, out.height);
      onDone(out.toDataURL("image/png"));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not crop this image."); }
  };
  if (!open || !image) return null;
  // Fit-first layout: the dialog takes the full available height
  // (h-full of the padded fixed overlay — NOT 100dvh, because the
  // staff-tool stage's retained rise animation makes fixed
  // descendants resolve against the stage box below the header,
  // which clipped the footer by the header height),
  // the canvas area flexes (min-h-0) and controls stay compact, so
  // there is never a scrollbar and Cancel/Done are always visible —
  // 1366x768 (zoom 0.8), 1536, 1920 and phone alike.
  return (
    <div className="fixed inset-0 z-[1000000] flex items-center justify-center bg-slate-950/75 p-2 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="flex h-full max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <header className="flex shrink-0 items-center justify-between gap-3 bg-gradient-to-r from-sky-700 to-cyan-600 px-4 py-3 text-white sm:px-5">
          <div className="min-w-0"><h2 className="text-base font-black sm:text-xl">Crop Photo</h2><p className="mt-0.5 hidden text-xs text-white/80 min-[480px]:block">Drag the crop box to move it and drag the corners to resize.</p></div>
          <button type="button" onClick={onCancel} aria-label="Cancel crop" className="shrink-0 rounded-xl p-2 hover:bg-white/15"><X size={20}/></button>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_auto] gap-2 overflow-hidden p-2 sm:gap-3 sm:p-3 md:grid-cols-[minmax(0,1fr)_200px] md:grid-rows-1 md:p-4">
          <div className="min-h-0 min-w-0 overflow-hidden rounded-xl border bg-slate-100"><canvas ref={canvasRef} className="block h-full w-full touch-none rounded-xl" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => { dragRef.current = null; }} onPointerCancel={() => { dragRef.current = null; }}/></div>
          <aside className="grid min-h-0 grid-cols-2 content-start gap-2 overflow-hidden md:flex md:flex-col md:gap-2">
            <div className="col-span-2 rounded-xl bg-slate-50 p-2.5 md:col-span-1 md:p-3"><p className="text-sm font-bold text-slate-800">Crop size</p><div className="mt-1.5 flex flex-wrap gap-1.5">{ratios.map(r => <button key={r.key} type="button" aria-pressed={ratioKey === r.key} onClick={() => { setRatioKey(r.key); setRect(cur => rectForAspect(r.value, cur, size.width, size.height)); }} className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${ratioKey === r.key ? "border-cyan-600 bg-cyan-50 text-cyan-800" : "border-slate-200 bg-white text-slate-600"}`}>{r.label}</button>)}</div><p className="mt-1.5 hidden text-[11px] leading-4 text-slate-500 md:block">{ratio ? "Shape locked to this size. Corners resize, or tap Free Size for any shape." : "Free Size: drag any rectangle — corners and edges both work."}{validTarget && !ratio ? " Final output stays exact, fitted without stretching." : ""}</p>{size.width > 0 && <p className="mt-1 text-[11px] font-bold tabular-nums text-slate-600">Crop: {Math.round(rect.w)} × {Math.round(rect.h)} px</p>}</div>
            {hasTransparency && <div className="col-span-2 rounded-xl border border-cyan-200 bg-cyan-50/60 p-2.5 md:col-span-1">
              <p className="text-sm font-bold text-slate-800">Transparent PNG Background</p>
              <p className="mt-1 hidden text-xs text-slate-600 md:block">Transparent areas detected. This colour is filled behind the photo in the cropped result.</p>
              <div className="mt-2 grid grid-cols-4 gap-1.5 md:grid-cols-2">
                {[{ label: "White", value: "#ffffff" }, { label: "Light Blue", value: "#d9eaf7" }, { label: "Light Grey", value: "#eeeeee" }, { label: "Cream", value: "#f5f0e6" }].map(option => <button key={option.value} type="button" onClick={() => setBackgroundColor(option.value)} className={`flex items-center gap-1.5 rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold md:px-2 md:py-2 md:text-xs ${backgroundColor === option.value ? "border-cyan-600 bg-white text-cyan-800" : "border-slate-200 bg-white text-slate-700"}`}><span className="h-4 w-4 shrink-0 rounded border border-slate-300 md:h-5 md:w-5" style={{ backgroundColor: option.value }}/><span className="truncate">{option.label}</span></button>)}
              </div>
              <label className="mt-2 flex items-center justify-between gap-2 text-xs font-semibold text-slate-700">Custom color <input aria-label="Custom background color" type="color" value={backgroundColor} onChange={e => setBackgroundColor(e.target.value)} className="h-8 w-14 cursor-pointer rounded border border-slate-300 bg-white p-1"/></label>
            </div>}
            <div className="col-span-2 rounded-xl border bg-white p-2.5 md:col-span-1">
              <div className="flex items-center justify-between gap-2"><p className="text-sm font-bold text-slate-800">Fine rotation</p><span className="rounded-md bg-slate-50 px-2 py-0.5 text-sm font-bold tabular-nums text-slate-800">{rotation}°</span></div>
              <p className="mt-0.5 hidden text-xs text-slate-500 md:block">Each click rotates the photo by exactly 1°.</p>
              <div className="mt-2 grid grid-cols-3 gap-1.5 md:grid-cols-2">
                <button type="button" onClick={() => rotateBy(-1)} disabled={!size.width} className="flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs font-bold hover:bg-slate-50 disabled:opacity-40 sm:text-sm"><RotateCcw size={15}/> Rotate Left</button>
                <button type="button" onClick={() => rotateBy(1)} disabled={!size.width} className="flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs font-bold hover:bg-slate-50 disabled:opacity-40 sm:text-sm"><RotateCw size={15}/> Rotate Right</button>
                <button type="button" onClick={resetRotation} disabled={!size.width || rotation === 0} className="rounded-xl border px-2 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 md:col-span-2 md:py-2">Reset Rotation</button>
              </div>
            </div>
            <button type="button" onClick={() => setRect(fitRect(ratio, size.width, size.height))} className="rounded-xl border px-3 py-2.5 text-sm font-bold hover:bg-slate-50">Reset box</button>
            <button type="button" onClick={saveFullPhoto} className="rounded-xl border border-dashed px-3 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50">Skip crop: use full photo</button>
            {error && <p role="alert" className="col-span-2 rounded-xl bg-red-50 p-2.5 text-xs text-red-700 md:col-span-1">{error}</p>}
          </aside>
        </div>
        <footer className="flex shrink-0 items-center justify-between gap-2 border-t bg-white px-3 py-3 sm:px-5"><button type="button" onClick={onCancel} className="rounded-xl border px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50">Cancel</button><button type="button" disabled={!size.width} onClick={save} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-3 text-sm font-black text-white hover:bg-cyan-800 disabled:opacity-50 sm:flex-none sm:px-6"><Check size={17}/> Done: use cropped photo</button></footer>
      </div>
    </div>
  );
}
