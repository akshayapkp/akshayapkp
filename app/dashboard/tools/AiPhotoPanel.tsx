"use client";

import { Eraser, ScanFace, Sparkles } from "lucide-react";

export const BG_COLORS: Array<[string, string]> = [
  ["#ffffff", "White"],
  ["#e5e7eb", "Grey"],
  ["#2563eb", "Blue"],
];

interface AiPhotoPanelProps {
  hasPhoto: boolean;
  faceStatus: string;
  onFaceCentre: () => void;
  bgEnabled: boolean;
  onToggleBg: (next: boolean) => void;
  bgColor: string;
  onBgColor: (color: string) => void;
  bgProcessing: boolean;
  bgProgress: number | null;
  bgError: string | null;
  onBgRetry: () => void;
  bgReady: boolean;
}

/** Shared AI actions for Photo Studio: face centre + background removal. */
export default function AiPhotoPanel({
  hasPhoto,
  faceStatus,
  onFaceCentre,
  bgEnabled,
  onToggleBg,
  bgColor,
  onBgColor,
  bgProcessing,
  bgProgress,
  bgError,
  onBgRetry,
  bgReady,
}: AiPhotoPanelProps) {
  return (
    <div className="overflow-hidden rounded-3xl border border-violet-200 bg-gradient-to-br from-violet-600 via-fuchsia-600 to-indigo-600 p-[1.5px] shadow-[0_16px_40px_rgba(124,58,237,0.25)]">
      <div className="rounded-[22px] bg-white/95 p-4 backdrop-blur sm:p-5">
        <div className="flex items-center gap-2 text-sm font-black text-slate-800">
          <span className="rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 p-2 text-white shadow-md shadow-violet-500/30">
            <Sparkles size={16} />
          </span>
          AI Tools
          <span className="ml-auto rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-violet-700">
            Photo stays on this computer
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            disabled={!hasPhoto}
            onClick={onFaceCentre}
            className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-3 text-sm font-black text-white shadow-lg shadow-violet-500/25 transition-all hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ScanFace size={18} /> AI Face Centre
          </button>

          <button
            type="button"
            disabled={!hasPhoto || bgProcessing}
            onClick={() => onToggleBg(!bgEnabled)}
            aria-pressed={bgEnabled}
            className={`flex min-h-12 items-center justify-center gap-2 rounded-2xl px-3 py-3 text-sm font-black shadow-lg transition-all hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 ${
              bgEnabled
                ? "bg-slate-900 text-white shadow-slate-900/20"
                : "bg-gradient-to-r from-indigo-600 to-teal-600 text-white shadow-indigo-500/25"
            }`}
          >
            <Eraser size={18} />
            {bgProcessing
              ? `Removing background${bgProgress !== null ? ` ${bgProgress}%` : "…"}`
              : bgEnabled
                ? "Background Removed ✓ — Undo"
                : "Remove Background"}
          </button>
        </div>

        {bgProcessing && (
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500 transition-all duration-300"
              style={{ width: `${bgProgress ?? 15}%` }}
            />
          </div>
        )}

        {bgEnabled && (
          <div className="mt-3 flex items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-wide text-slate-400">
              New background
            </span>
            {BG_COLORS.map(([color, label]) => (
              <button
                key={color}
                type="button"
                onClick={() => onBgColor(color)}
                className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-black transition ${
                  bgColor === color
                    ? "border-violet-500 bg-violet-50 ring-2 ring-violet-500/20"
                    : "border-slate-200 bg-white hover:border-violet-300"
                }`}
              >
                <span
                  className="h-4 w-4 rounded-full border border-slate-300"
                  style={{ backgroundColor: color }}
                />
                {label}
              </button>
            ))}
            {bgReady && (
              <span className="ml-auto text-[11px] font-black text-emerald-600">
                ✓ Done
              </span>
            )}
          </div>
        )}

        {faceStatus && (
          <p className="mt-3 rounded-xl bg-violet-50 px-3 py-2 text-xs font-bold text-violet-900">
            {faceStatus}
          </p>
        )}

        {bgError && (
          <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
            {bgError}{" "}
            <button
              type="button"
              onClick={onBgRetry}
              className="ml-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-black text-white transition hover:bg-rose-500"
            >
              Retry
            </button>
          </div>
        )}

        <p className="mt-3 text-[10px] leading-4 text-slate-400">
          AI Face Centre frames the face in the centre for PSC, UPSC, SSC,
          scholarship and exam uploads. First background removal downloads
          the AI model once, then it is cached.
        </p>
      </div>
    </div>
  );
}
