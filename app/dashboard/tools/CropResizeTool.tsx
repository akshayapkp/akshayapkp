"use client";

import {
  Crop,
  Download,
  Eraser,
  Lock,
  PenLine,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useCropResize } from "../hooks/useCropResize";
import AiPhotoPanel from "./AiPhotoPanel";
import type { InkMode, PhotoKind } from "@/lib/photo-presets";

interface CropResizeToolProps {
  onClose: () => void;
  isActive?: boolean;
  standalone?: boolean;
}

type HandleId = "move" | "tl" | "tr" | "br" | "bl" | "t" | "r" | "b" | "l";

const HANDLES: Array<{ id: Exclude<HandleId, "move">; className: string; cursor: string }> = [
  { id: "tl", className: "-left-2 -top-2", cursor: "nwse-resize" },
  { id: "tr", className: "-right-2 -top-2", cursor: "nesw-resize" },
  { id: "br", className: "-bottom-2 -right-2", cursor: "nwse-resize" },
  { id: "bl", className: "-bottom-2 -left-2", cursor: "nesw-resize" },
  { id: "t", className: "left-1/2 -top-2 -translate-x-1/2", cursor: "ns-resize" },
  { id: "b", className: "bottom-[-8px] left-1/2 -translate-x-1/2", cursor: "ns-resize" },
  { id: "l", className: "-left-2 top-1/2 -translate-y-1/2", cursor: "ew-resize" },
  { id: "r", className: "-right-2 top-1/2 -translate-y-1/2", cursor: "ew-resize" },
];

const inputClass =
  "mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-bold text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10";
const labelClass = "text-[10px] font-black uppercase tracking-[0.14em] text-slate-400";

/**
 * Photo Studio — reference resize_image style, improved:
 * upload only (no Library, nothing saved), Photo/Signature presets with
 * exact px + Min/Max KB + DPI, ratio-locked crop box, plus background
 * removal, signature ink cleanup and brightness/contrast.
 */
export default function CropResizeTool({
  onClose,
  isActive = true,
  standalone = false,
}: CropResizeToolProps) {
  const tool = useCropResize();
  const stageRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 640, height: 520 });
  const dragRef = useRef<{
    handle: HandleId;
    startFx: number;
    startFy: number;
    startCenter: { x: number; y: number };
    anchor: { x: number; y: number };
  } | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () =>
      setStageSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isActive]);

  // Paste an image straight into the tool (Ctrl+V from scanner/WhatsApp).
  useEffect(() => {
    if (!isActive) return;
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find((f) =>
        f.type.startsWith("image/")
      );
      if (file) tool.loadFile(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, tool.loadFile]);

  const rad = (Math.abs(tool.rotation) * Math.PI) / 180;
  const bboxNatW =
    tool.naturalSize.width * Math.cos(rad) + tool.naturalSize.height * Math.sin(rad);
  const bboxNatH =
    tool.naturalSize.width * Math.sin(rad) + tool.naturalSize.height * Math.cos(rad);
  const stageScale = Math.min(
    (stageSize.width - 32) / bboxNatW,
    (stageSize.height - 32) / bboxNatH
  );
  const boxW = Math.max(80, bboxNatW * stageScale);
  const boxH = Math.max(80, bboxNatH * stageScale);
  const imgW = tool.naturalSize.width * stageScale;
  const imgH = tool.naturalSize.height * stageScale;

  const toFraction = (clientX: number, clientY: number) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { x: 0.5, y: 0.5 };
    return {
      x: (clientX - rect.left) / rect.width,
      y: (clientY - rect.top) / rect.height,
    };
  };

  const startPointer = (handle: HandleId) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const f = toFraction(e.clientX, e.clientY);
    const c = tool.crop;
    const anchor = {
      x: handle.includes("l") ? c.x + c.w : handle.includes("r") ? c.x : c.x + c.w / 2,
      y: handle.includes("t") ? c.y + c.h : handle.includes("b") ? c.y : c.y + c.h / 2,
    };
    dragRef.current = {
      handle,
      startFx: f.x,
      startFy: f.y,
      startCenter: { x: c.x + c.w / 2, y: c.y + c.h / 2 },
      anchor,
    };
  };

  const movePointer = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const f = toFraction(e.clientX, e.clientY);
    if (drag.handle === "move") {
      tool.moveCropTo(
        drag.startCenter.x + (f.x - drag.startFx),
        drag.startCenter.y + (f.y - drag.startFy)
      );
    } else {
      tool.resizeCrop(
        drag.anchor,
        f,
        drag.handle === "t" || drag.handle === "b",
        drag.handle === "l" || drag.handle === "r"
      );
    }
  };

  const endPointer = () => {
    dragRef.current = null;
  };

  const modeButton = (value: PhotoKind, label: string) => (
    <button
      type="button"
      onClick={() => tool.setMode(value)}
      aria-pressed={tool.mode === value}
      className={`rounded-lg px-4 py-2 text-xs font-black transition ${
        tool.mode === value
          ? "bg-white text-indigo-700 shadow-sm"
          : "text-white/90 hover:bg-white/15"
      }`}
    >
      {label}
    </button>
  );

  const sliderRow = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    onChange: (v: number) => void,
    suffix = ""
  ) => (
    <label className="block">
      <span className="flex items-center justify-between text-xs font-bold text-slate-600">
        {label}
        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-black text-slate-700">
          {value}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full accent-indigo-600"
      />
    </label>
  );

  return (
    <div
      className={`${standalone ? "relative h-full min-h-0 w-full overflow-hidden bg-white" : "fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-slate-950/65 p-3 backdrop-blur-md sm:p-5"} ${isActive ? "" : "hidden"}`}
      style={{ display: isActive ? "flex" : "none" }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = Array.from(e.dataTransfer.files).find((f) =>
          f.type.startsWith("image/")
        );
        if (file) tool.loadFile(file);
      }}
    >
      <div
        className={
          standalone
            ? "flex h-full min-h-0 w-full flex-col overflow-hidden bg-white"
            : "premium-enter my-4 flex max-h-[95vh] w-full max-w-6xl flex-col overflow-y-auto rounded-[30px] border border-white/80 bg-white/95 shadow-[0_30px_100px_rgba(15,23,42,0.28)] backdrop-blur-2xl"
        }
      >
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-violet-700 via-fuchsia-600 to-indigo-600 px-5 py-3 text-white shadow-lg sm:px-6">
          <div className="flex items-center gap-3">
            <div className="premium-tilt hidden rounded-2xl bg-white/15 p-2.5 ring-1 ring-white/20 sm:flex">
              <Crop size={20} />
            </div>
            <div>
              <h3 className="flex items-center gap-1.5 text-xl font-black tracking-tight">
                Photo Studio <Sparkles size={16} className="text-amber-200" />
              </h3>
              <p className="text-xs font-medium text-indigo-50/90">
                Crop &amp; resize photo and signature to exact pixel and KB size
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 p-1">
              {modeButton("photo", "Photo")}
              {modeButton("signature", "Signature")}
            </div>
            {!standalone && (
              <button
                type="button"
                onClick={onClose}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 transition hover:bg-white/20"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            )}
          </div>
        </div>

        <div className={`grid grid-cols-1 gap-4 p-3 sm:p-4 lg:grid-cols-12 lg:gap-4 ${standalone ? "min-h-0 flex-1 lg:grid-rows-[minmax(0,1fr)]" : ""}`}>
          {/* Stage */}
          <section className={`lg:col-span-7 ${standalone ? "flex min-h-0 flex-col overflow-hidden" : ""}`}>
            <div
              ref={stageRef}
              className={`relative flex items-center justify-center overflow-hidden rounded-3xl bg-slate-950 shadow-inner ${standalone ? "min-h-0 flex-1" : "h-[520px]"}`}
              onWheel={(e) => {
                if (!tool.image) return;
                tool.setZoom(tool.zoom + (e.deltaY < 0 ? 10 : -10));
              }}
            >
              {!tool.image ? (
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed border-white/25 px-10 py-14 text-center text-slate-300 transition hover:border-indigo-400 hover:text-white">
                  <Upload size={40} />
                  <span className="mt-4 text-base font-black">
                    Upload {tool.mode === "photo" ? "photo" : "signature"}
                  </span>
                  <span className="mt-1 text-xs font-medium text-slate-400">
                    Click, drag &amp; drop, or paste (Ctrl+V) — JPG, PNG, WebP
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    className="hidden"
                    onChange={tool.uploadImage}
                  />
                </label>
              ) : (
                <div
                  ref={boxRef}
                  className="relative shrink-0"
                  style={{
                    width: boxW,
                    height: boxH,
                    backgroundColor: tool.backgroundFill ?? "transparent",
                  }}
                >
                  <img
                    src={tool.effectiveImage ?? tool.image}
                    alt="Crop preview"
                    draggable={false}
                    className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
                    style={{
                      width: imgW,
                      height: imgH,
                      transform: `translate(-50%, -50%) rotate(${tool.rotation}deg)`,
                      filter: `brightness(${100 + tool.brightness}%) contrast(${100 + tool.contrast}%)`,
                    }}
                  />
                  {/* Dim outside crop */}
                  <div className="pointer-events-none absolute inset-x-0 top-0 bg-slate-950/55" style={{ height: tool.crop.y * boxH }} />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-950/55" style={{ height: (1 - tool.crop.y - tool.crop.h) * boxH }} />
                  <div className="pointer-events-none absolute left-0 bg-slate-950/55" style={{ top: tool.crop.y * boxH, height: tool.crop.h * boxH, width: tool.crop.x * boxW }} />
                  <div className="pointer-events-none absolute right-0 bg-slate-950/55" style={{ top: tool.crop.y * boxH, height: tool.crop.h * boxH, width: (1 - tool.crop.x - tool.crop.w) * boxW }} />
                  {/* Crop box */}
                  <div
                    role="slider"
                    aria-label="Crop area. Arrow keys move, plus and minus zoom."
                    tabIndex={0}
                    className="absolute cursor-move touch-none border-2 border-sky-400 shadow-[0_0_0_1px_rgba(255,255,255,0.7)] outline-none focus:border-sky-300"
                    style={{
                      left: tool.crop.x * boxW,
                      top: tool.crop.y * boxH,
                      width: tool.crop.w * boxW,
                      height: tool.crop.h * boxH,
                    }}
                    onPointerDown={startPointer("move")}
                    onPointerMove={movePointer}
                    onPointerUp={endPointer}
                    onPointerCancel={endPointer}
                    onKeyDown={(e) => {
                      const step = e.shiftKey ? 0.02 : 0.005;
                      const cx = tool.crop.x + tool.crop.w / 2;
                      const cy = tool.crop.y + tool.crop.h / 2;
                      if (e.key === "ArrowLeft") tool.moveCropTo(cx - step, cy);
                      else if (e.key === "ArrowRight") tool.moveCropTo(cx + step, cy);
                      else if (e.key === "ArrowUp") tool.moveCropTo(cx, cy - step);
                      else if (e.key === "ArrowDown") tool.moveCropTo(cx, cy + step);
                      else if (e.key === "+" || e.key === "=") tool.setZoom(tool.zoom + 10);
                      else if (e.key === "-") tool.setZoom(tool.zoom - 10);
                      else return;
                      e.preventDefault();
                    }}
                  >
                    {/* Thirds grid */}
                    <div className="pointer-events-none absolute inset-0">
                      <div className="absolute left-1/3 top-0 h-full w-px bg-white/50" />
                      <div className="absolute left-2/3 top-0 h-full w-px bg-white/50" />
                      <div className="absolute left-0 top-1/3 h-px w-full bg-white/50" />
                      <div className="absolute left-0 top-2/3 h-px w-full bg-white/50" />
                    </div>
                    {HANDLES.map((h) => (
                      <span
                        key={h.id}
                        onPointerDown={startPointer(h.id)}
                        onPointerMove={movePointer}
                        onPointerUp={endPointer}
                        onPointerCancel={endPointer}
                        className={`absolute z-10 h-4 w-4 touch-none rounded-[4px] border-2 border-sky-500 bg-white shadow ${h.className}`}
                        style={{ cursor: h.cursor }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {tool.image && tool.faceCheck && (
                <div
                  role="status"
                  className={`absolute left-3 top-3 z-10 max-w-[75%] rounded-2xl px-3 py-2 text-[11px] font-black leading-4 shadow-lg backdrop-blur ${
                    tool.faceCheck.ok
                      ? "bg-emerald-500/90 text-white"
                      : "bg-amber-400/95 text-amber-950"
                  }`}
                >
                  {tool.faceCheck.hint}
                  {tool.preset.faceTarget && (
                    <span className="block text-[10px] font-bold opacity-90">
                      {tool.preset.label}: {tool.preset.faceTarget.label}
                    </span>
                  )}
                </div>
              )}
              {tool.image && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold text-slate-200 backdrop-blur">
                  Drag crop box • Handles resize (ratio locked) • Mouse wheel zooms
                </div>
              )}
              {(tool.bg.isProcessing || tool.sigProcessing) && (
                <div className="absolute left-1/2 top-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900/85 px-3 py-1.5 text-[11px] font-black text-white">
                  {tool.bg.isProcessing
                    ? `Removing background${tool.bg.progress !== null ? ` ${tool.bg.progress}%` : "…"}`
                    : "Cleaning signature…"}
                </div>
              )}
            </div>

            <p className="mt-2 flex shrink-0 items-center gap-2 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-1.5 text-[11px] font-bold text-emerald-800">
              <ShieldCheck size={16} className="shrink-0" />
              Privacy: your {tool.mode} is processed only in this browser — it is
              never uploaded, saved on a server, or kept in history.
            </p>
          </section>

          {/* Controls */}
          <section className={`space-y-3 lg:col-span-5 ${standalone ? "min-h-0 overflow-y-auto pr-1" : ""}`}>
            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <label className="block">
                <span className={labelClass}>Preset</span>
                <select
                  value={tool.presetId}
                  onChange={(e) => tool.applyPreset(e.target.value)}
                  className={inputClass}
                >
                  <optgroup label="Photo">
                    {tool.presets
                      .filter((p) => p.kind === "photo")
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label} — {p.width}×{p.height}px, {p.minKb > 0 ? `${p.minKb}–${p.maxKb}` : `max ${p.maxKb}`} KB
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label="Signature">
                    {tool.presets
                      .filter((p) => p.kind === "signature")
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label} — {p.width}×{p.height}px, {p.minKb > 0 ? `${p.minKb}–${p.maxKb}` : `max ${p.maxKb}`} KB
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label="Custom">
                    <option value="custom">Custom — 800×600px, 20–200 KB</option>
                  </optgroup>
                </select>
              </label>
              {tool.preset.guidance && (
                <div
                  role="note"
                  className={`mt-2 rounded-2xl px-3 py-2 text-[11px] font-bold leading-4 ring-1 ${
                    tool.preset.guidanceAlert
                      ? "bg-amber-50 text-amber-900 ring-amber-300"
                      : "bg-indigo-50 text-indigo-900 ring-indigo-200"
                  }`}
                >
                  {tool.preset.guidanceAlert ? "⚠ " : ""}
                  {tool.preset.guidance}
                  <span className="mt-1 flex flex-wrap gap-1">
                    {[
                      tool.preset.background,
                      `${tool.preset.dpi} DPI`,
                      tool.preset.minKb > 0
                        ? `${tool.preset.minKb}–${tool.preset.maxKb} KB`
                        : `max ${tool.preset.maxKb} KB`,
                      tool.preset.faceTarget?.label,
                      tool.preset.filename ? `File: ${tool.preset.filename}` : null,
                    ]
                      .filter(Boolean)
                      .map((chip) => (
                        <span
                          key={chip as string}
                          className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-black ring-1 ring-black/5"
                        >
                          {chip}
                        </span>
                      ))}
                  </span>
                </div>
              )}
              <p className="mt-1.5 text-[11px] font-medium text-slate-400">
                Picking a signature preset switches to Signature mode (and photo
                presets to Photo). All fields below stay editable.
              </p>

              <label className="mt-4 block cursor-pointer">
                <span className={labelClass}>Image</span>
                <span className="mt-1 flex items-center gap-3 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/80 p-3.5 transition hover:border-indigo-400 hover:bg-indigo-50/30">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    className="hidden"
                    onChange={tool.uploadImage}
                  />
                  <span className="rounded-xl bg-gradient-to-br from-indigo-500 to-teal-500 p-2.5 text-white shadow">
                    <Upload size={16} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-black text-slate-800">
                      {tool.imageName || `Choose ${tool.mode}`}
                    </span>
                    <span className="text-xs font-medium text-slate-400">
                      JPG • PNG • WebP — upload only, no library
                    </span>
                  </span>
                </span>
              </label>

              <div className="mt-4 grid grid-cols-3 gap-3">
                <label>
                  <span className={labelClass}>Width px</span>
                  <input value={tool.width} onChange={(e) => tool.setWidth(e.target.value)} inputMode="numeric" className={inputClass} />
                </label>
                <label>
                  <span className={labelClass}>Height px</span>
                  <input value={tool.height} onChange={(e) => tool.setHeight(e.target.value)} inputMode="numeric" className={inputClass} />
                </label>
                <label>
                  <span className={labelClass}>DPI</span>
                  <input value={tool.dpi} onChange={(e) => tool.setDpi(e.target.value)} inputMode="numeric" className={inputClass} />
                </label>
                <label>
                  <span className={labelClass}>Min KB</span>
                  <input value={tool.minKb} onChange={(e) => tool.setMinKb(e.target.value)} inputMode="numeric" className={inputClass} />
                </label>
                <label>
                  <span className={labelClass}>Max KB</span>
                  <input value={tool.maxKb} onChange={(e) => tool.setMaxKb(e.target.value)} inputMode="numeric" className={inputClass} />
                </label>
                <div className="flex items-end pb-1 text-[11px] font-bold leading-4 text-slate-400">
                  <Lock size={12} className="mr-1 shrink-0" />
                  Crop ratio follows Width ÷ Height. Min 0 = no minimum.
                </div>
              </div>

              <div className="mt-4 space-y-3">
                {sliderRow("Zoom", tool.zoom, 100, 400, 1, tool.setZoom, "%")}
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    {sliderRow("Rotate", tool.rotation, -180, 180, 0.5, tool.setRotation, "°")}
                  </div>
                  <button
                    type="button"
                    onClick={() => tool.setRotation(((tool.rotation + 270) % 360) - 180)}
                    className="mb-1 rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 shadow-sm transition hover:bg-slate-50"
                    aria-label="Rotate 90 degrees left"
                    title="Rotate 90° left"
                  >
                    <RotateCcw size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => tool.setRotation(((tool.rotation + 450) % 360) - 180)}
                    className="mb-1 rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 shadow-sm transition hover:bg-slate-50"
                    aria-label="Rotate 90 degrees right"
                    title="Rotate 90° right"
                  >
                    <RotateCw size={16} />
                  </button>
                </div>
                {sliderRow("Brightness", tool.brightness, -50, 50, 1, tool.setBrightness)}
                {sliderRow("Contrast", tool.contrast, -50, 50, 1, tool.setContrast)}
              </div>
            </div>

            {tool.mode === "photo" ? (
              <AiPhotoPanel
                hasPhoto={Boolean(tool.image)}
                faceStatus={tool.faceStatus}
                faceButtonLabel="Fit face (AI)"
                onFaceCentre={() => void tool.autoCentreFace()}
                bgEnabled={tool.bg.enabled}
                onToggleBg={tool.bg.setEnabled}
                bgColor={tool.bg.backgroundColor}
                onBgColor={tool.bg.setBackgroundColor}
                bgProcessing={tool.bg.isProcessing}
                bgProgress={tool.bg.progress}
                bgError={tool.bg.error}
                onBgRetry={tool.bg.retry}
                bgReady={tool.bg.ready}
              />
            ) : (
              <div className="rounded-3xl border border-violet-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-2 text-sm font-black text-slate-800">
                  <span className="rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 p-2 text-white shadow-md shadow-violet-500/30">
                    <PenLine size={16} />
                  </span>
                  Signature cleanup
                  <span className="ml-auto rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-violet-700">
                    Stays on this computer
                  </span>
                </div>

                <div className="mt-4">
                  <span className={labelClass}>Ink colour</span>
                  <div className="mt-1 grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1">
                    {(
                      [
                        ["original", "Original ink"],
                        ["black", "Black ink"],
                      ] as Array<[InkMode, string]>
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={tool.sigInk === value}
                        onClick={() => tool.setSigInk(value)}
                        className={`rounded-xl px-3 py-2.5 text-xs font-black transition ${
                          tool.sigInk === value
                            ? "bg-slate-900 text-white shadow"
                            : "text-slate-600 hover:bg-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] font-medium text-slate-400">
                    Black ink converts blue-pen signatures to clean black.
                    Original keeps the ink exactly as scanned.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={!tool.image || tool.sigProcessing}
                  aria-pressed={tool.sigRemoveBg}
                  onClick={() => tool.setSigRemoveBg(!tool.sigRemoveBg)}
                  className={`mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-3 py-3 text-sm font-black shadow-lg transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    tool.sigRemoveBg
                      ? "bg-slate-900 text-white shadow-slate-900/20"
                      : "bg-gradient-to-r from-indigo-600 to-teal-600 text-white shadow-indigo-500/25"
                  }`}
                >
                  <Eraser size={18} />
                  {tool.sigProcessing
                    ? "Cleaning signature…"
                    : tool.sigRemoveBg
                      ? "Background Removed ✓ — Undo"
                      : "Remove Background"}
                </button>
                <p className="mt-2 text-[11px] leading-4 text-slate-400">
                  Removes the paper behind the signature and exports on clean
                  white. Undo restores the original scan instantly.
                </p>
              </div>
            )}

            {tool.result && (
              <p
                role="status"
                className={`rounded-2xl px-4 py-3 text-sm font-black ${
                  tool.result.includes("within target range") &&
                  !tool.result.includes("Reminder:")
                    ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                    : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                }`}
              >
                {tool.result}
              </p>
            )}

            <div className="sticky bottom-3 z-10 space-y-2 rounded-3xl bg-white/95 p-2 shadow-lg backdrop-blur">
              <button
                type="button"
                disabled={!tool.image || tool.downloading || tool.bg.isProcessing}
                onClick={() => void tool.download()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 py-3.5 font-black text-white shadow-[0_14px_32px_rgba(79,70,229,0.22)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download size={17} />
                {tool.downloading
                  ? "Preparing download…"
                  : tool.preset.liveOnly
                    ? `Download legacy ${tool.outW}×${tool.outH}px JPG (live capture in form)`
                    : `Download ${tool.outW}×${tool.outH}px JPG`}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={tool.resetAdjustments}
                  className="rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-black text-slate-700 transition hover:bg-slate-50"
                >
                  Reset position
                </button>
                <button
                  type="button"
                  onClick={tool.reset}
                  className="rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-black text-slate-700 transition hover:bg-slate-50"
                >
                  Clear image
                </button>
              </div>
              <p className="px-1 pb-1 text-center text-[11px] font-medium text-slate-400">
                Export searches quality to land between Min and Max KB at{" "}
                {tool.dpi || 300} DPI.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
