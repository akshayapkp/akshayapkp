"use client";

import { Download, Eraser, PenLine, ShieldCheck, Upload } from "lucide-react";
import { PSC_SIGN_PREVIEW, useSignature } from "../hooks/useSignature";
import type { InkMode } from "@/lib/photo-presets";

const labelClass = "text-[10px] font-black uppercase tracking-[0.14em] text-slate-400";

/**
 * PSC Signature tab (reference psc_sign layout, improved):
 * neat landscape preview left, controls right, 150×100 under 29 KB,
 * signature background removal + blue-ink-to-black / original ink.
 */
export default function SignatureTool() {
  const signature = useSignature();

  return (
    <div
      className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = Array.from(e.dataTransfer.files).find((f) =>
          f.type.startsWith("image/")
        );
        if (file) signature.loadFile(file);
      }}
    >
      {/* Preview */}
      <section className="flex flex-col items-center lg:col-span-6">
        <div className="flex w-full flex-col items-center rounded-3xl border border-slate-200/80 bg-slate-50/80 px-4 py-6 shadow-sm">
          <span className="self-start text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
            PSC Signature Preview
          </span>
          <div
            className="relative mt-4 cursor-grab touch-none select-none overflow-hidden bg-white shadow-[0_18px_50px_rgba(15,23,42,0.14)] active:cursor-grabbing"
            style={{
              width: PSC_SIGN_PREVIEW.width,
              height: PSC_SIGN_PREVIEW.height,
              /* borderless: preview matches download */
            }}
            onWheel={(e) => {
              signature.setZoom((v) =>
                Math.min(400, Math.max(20, v + (e.deltaY < 0 ? 10 : -10)))
              );
            }}
            onPointerDown={(e) => signature.startDrag(e.clientX, e.clientY)}
            onPointerMove={(e) => signature.moveDrag(e.clientX, e.clientY)}
            onPointerUp={signature.stopDrag}
            onPointerLeave={signature.stopDrag}
          >
            {!signature.image ? (
              <label className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center bg-gradient-to-br from-slate-50 to-white text-slate-400 transition-colors hover:text-indigo-500">
                <Upload size={28} />
                <span className="mt-2 text-xs font-bold">Click to upload signature</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  className="hidden"
                  onChange={signature.upload}
                />
              </label>
            ) : (
              <div
                className="absolute inset-0 flex items-center justify-center"
                style={{
                  transform: `translate(${signature.position.x}px, ${signature.position.y}px) scale(${signature.zoom / 100}) rotate(${signature.rotation}deg)`,
                }}
              >
                <img
                  src={signature.effectiveImage ?? signature.image}
                  alt="PSC signature preview"
                  draggable={false}
                  className="pointer-events-none max-w-none select-none"
                  style={{ width: PSC_SIGN_PREVIEW.width }}
                />
              </div>
            )}
            {signature.processing && (
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900/85 px-3 py-1.5 text-[11px] font-black text-white">
                Cleaning signature…
              </div>
            )}
          </div>

          <label className="mt-4 flex w-[300px] items-center gap-3 text-xs font-bold text-slate-600">
            Zoom
            <input
              type="range"
              min={20}
              max={400}
              value={signature.zoom}
              onChange={(e) => signature.setZoom(Number(e.target.value))}
              className="flex-1 accent-indigo-600"
            />
            <span className="w-12 rounded-md bg-white px-2 py-0.5 text-center text-[11px] font-black text-slate-700 shadow-sm">
              {signature.zoom}%
            </span>
          </label>
          <p className="mt-3 text-center text-[11px] font-medium text-slate-400">
            Drag to move • Mouse wheel to zoom • Output 150 × 100 px, under 29 KB
          </p>
        </div>

        <p className="mt-3 flex w-full items-center gap-2 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
          <ShieldCheck size={16} className="shrink-0" />
          Privacy: processed only in this browser — never uploaded or saved.
        </p>
      </section>

      {/* Controls */}
      <section className="space-y-4 lg:col-span-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h4 className="text-lg font-black tracking-tight text-slate-800">
            Create PSC Signature
          </h4>
          <p className="text-xs font-medium text-slate-500">
            Photo with signature only — 150×100 px under 29 KB.
          </p>

          <label className="mt-4 block cursor-pointer">
            <span className={labelClass}>Choose signature image</span>
            <span className="mt-1 flex items-center gap-3 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/80 p-3.5 transition hover:border-indigo-400 hover:bg-indigo-50/30">
              <input
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp"
                className="hidden"
                onChange={signature.upload}
              />
              <span className="rounded-xl bg-gradient-to-br from-indigo-500 to-teal-500 p-2.5 text-white shadow">
                <Upload size={16} />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-black text-slate-800">
                  {signature.fileName || "Click to select signature"}
                </span>
                <span className="text-xs font-medium text-slate-400">JPG • PNG • WebP</span>
              </span>
            </span>
          </label>

          <div className="mt-4">
            <span className={labelClass}>Ink colour</span>
            <div className="mt-1 grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1">
              {(
                [
                  ["original", "Original"],
                  ["black", "Black ink"],
                  ["blue", "Blue ink"],
                ] as Array<[InkMode, string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={signature.ink === value}
                  onClick={() => signature.setInk(value)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-black transition ${
                    signature.ink === value
                      ? "bg-slate-900 text-white shadow"
                      : "text-slate-600 hover:bg-white"
                  }`}
                >
                  <PenLine size={14} /> {label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] font-medium text-slate-400">
              Black / Blue ink re-colours the signature cleanly. Original
              keeps the ink exactly as scanned.
            </p>
          </div>

          <button
            type="button"
            disabled={!signature.image || signature.processing}
            aria-pressed={signature.removeBg}
            onClick={() => signature.setRemoveBg(!signature.removeBg)}
            className={`mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-3 py-3 text-sm font-black shadow-lg transition disabled:cursor-not-allowed disabled:opacity-40 ${
              signature.removeBg
                ? "bg-slate-900 text-white shadow-slate-900/20"
                : "bg-gradient-to-r from-indigo-600 to-teal-600 text-white shadow-indigo-500/25"
            }`}
          >
            <Eraser size={18} />
            {signature.processing
              ? "Cleaning signature…"
              : signature.removeBg
                ? "Background Removed ✓ — Undo"
                : "Remove Background"}
          </button>

          <label className="mt-4 block">
            <span className="flex items-center justify-between text-xs font-bold text-slate-600">
              Rotate
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-black text-slate-700">
                {signature.rotation}°
              </span>
            </span>
            <input
              type="range"
              min={-180}
              max={180}
              step={0.5}
              value={signature.rotation}
              onChange={(e) => signature.setRotation(Number(e.target.value))}
              className="mt-1 w-full accent-indigo-600"
            />
          </label>
        </div>

        {signature.result && (
          <p
            role="status"
            className={`rounded-2xl px-4 py-3 text-sm font-black ${
              signature.result.includes("under 29 KB")
                ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
            }`}
          >
            {signature.result}
          </p>
        )}

        <div className="sticky bottom-3 z-10 space-y-2 rounded-3xl bg-white/95 p-2 shadow-lg backdrop-blur">
          <button
            type="button"
            disabled={!signature.image || signature.downloading || signature.processing}
            onClick={() => void signature.download()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 py-3.5 font-black text-white shadow-[0_14px_32px_rgba(79,70,229,0.22)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download size={17} />
            {signature.downloading ? "Preparing download…" : "Download Signature"}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={signature.resetPosition}
              className="rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-black text-slate-700 transition hover:bg-slate-50"
            >
              Reset position
            </button>
            <button
              type="button"
              onClick={signature.reset}
              className="rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-black text-slate-700 transition hover:bg-slate-50"
            >
              Clear image
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
