"use client";

import { Eraser, ScanFace, Shirt, SlidersHorizontal, Sparkles, Wand2 } from "lucide-react";
import {
  BG_COLOURS,
  DRESS_COLOURS,
  type BgMode,
  usePassportEnhance,
} from "../hooks/usePassportEnhance";

type Enhance = ReturnType<typeof usePassportEnhance>;

type Props = {
  hasPhoto: boolean;
  enhance: Enhance;
  faceStatus: string;
  onFaceCentre: () => void;
  onPerspective: () => void;
  bgProcessing: boolean;
  bgProgress: number | null;
  bgError: string | null;
  onBgRetry: () => void;
  bgReady: boolean;
};

function Section({
  icon, title, children, defaultOpen = false,
}: {
  icon: React.ReactNode; title: string; children: React.ReactNode; defaultOpen?: boolean;
}) {
  return (
    <details open={defaultOpen} className="group rounded-2xl border border-indigo-100 bg-white/85">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3.5 text-sm font-black text-slate-900">
        <span className="rounded-lg bg-gradient-to-br from-violet-600 to-fuchsia-600 p-1.5 text-white">{icon}</span>
        {title}
        <span className="ml-auto text-indigo-400 transition group-open:rotate-180">⌄</span>
      </summary>
      <div className="space-y-3 border-t border-indigo-50 p-4">{children}</div>
    </details>
  );
}

function Slider({
  label, value, min, max, onChange,
}: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void;
}) {
  return (
    <label className="block text-xs font-semibold text-slate-600">
      {label}
      <input
        type="range" min={min} max={max} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1.5 w-full accent-indigo-600"
        aria-label={label}
      />
      <span className="float-right text-[10px] font-bold">{value}</span>
    </label>
  );
}

function ColourButton({
  label, value, selected, onClick,
}: {
  label: string; value: string; selected: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button" onClick={onClick} aria-pressed={selected}
      className={`flex items-center gap-2 rounded-lg border px-2 py-2 text-xs font-semibold transition ${
        selected ? "border-indigo-600 bg-indigo-50 text-indigo-800 ring-2 ring-indigo-500/20" : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300"
      }`}
    >
      <span className="h-5 w-5 shrink-0 rounded border border-slate-300" style={{ backgroundColor: value }} />
      {label}
    </button>
  );
}

/** Photo Setter-style numbered enhancement sections for Passport Photo. */
export default function PassportEnhancePanel({
  hasPhoto, enhance, faceStatus, onFaceCentre, onPerspective,
  bgProcessing, bgProgress, bgError, onBgRetry, bgReady,
}: Props) {
  const e = enhance;
  const cl = e.colourLight;
  const setCl = (patch: Partial<typeof cl>) => e.setColourLight({ ...cl, ...patch });

  const chooseBg = (mode: BgMode, colour?: string) => {
    e.setBgMode(mode);
    if (colour) e.setBgColour(colour);
  };

  return (
    <div className="space-y-3">
      <Section icon={<ScanFace size={15} />} title="1 · Face Centre & Straighten" defaultOpen>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button" disabled={!hasPhoto} onClick={onFaceCentre}
            className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-3 text-sm font-black text-white shadow-md shadow-violet-500/25 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
          >
            AI Face Centre
          </button>
          <button
            type="button" disabled={!hasPhoto} onClick={onPerspective}
            className="rounded-xl border border-indigo-200 bg-white px-3 py-3 text-sm font-black text-slate-700 transition hover:-translate-y-0.5 hover:border-indigo-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Perspective Straighten
          </button>
        </div>
        <p className="text-[11px] leading-4 text-slate-500">
          Face Centre frames the face in the middle with headroom and shoulders
          visible. Perspective Straighten fixes a tilted photo with 4 corner
          points. The photo stays on this computer.
        </p>
        {faceStatus && (
          <p className="rounded-xl bg-violet-50 px-3 py-2 text-xs font-bold text-violet-900">{faceStatus}</p>
        )}
      </Section>

      <Section icon={<Eraser size={15} />} title="2 · Background Colour" defaultOpen>
        <div className="grid grid-cols-2 gap-2">
          <ColourButton label="Original background" value="linear-gradient(135deg,#fbbf24,#38bdf8)" selected={e.bgMode === "original"} onClick={() => chooseBg("original")} />
          {BG_COLOURS.map((c) => (
            <ColourButton key={c.value} label={c.label} value={c.value}
              selected={e.bgMode === "colour" && e.bgColour === c.value}
              onClick={() => chooseBg("colour", c.value)} />
          ))}
          <ColourButton label="Transparent (PNG)" value="repeating-conic-gradient(#cbd5e1 0% 25%, #ffffff 0% 50%) 0 0/10px 10px"
            selected={e.bgMode === "transparent"} onClick={() => chooseBg("transparent")} />
        </div>
        <label className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-700">
          Pick any colour
          <input
            aria-label="Custom background colour" type="color" value={e.bgColour}
            onChange={(ev) => chooseBg("colour", ev.target.value)}
            className="h-9 w-14 cursor-pointer rounded border border-slate-300 bg-white p-1"
          />
        </label>
        {bgProcessing && (
          <div>
            <p className="text-xs font-bold text-rose-700">
              Removing background{bgProgress !== null ? ` ${bgProgress}%` : "…"}
            </p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500 transition-all duration-300" style={{ width: `${bgProgress ?? 15}%` }} />
            </div>
          </div>
        )}
        {bgError && (
          <div className="rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700">
            {bgError}
            <button type="button" onClick={onBgRetry} className="ml-2 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-black text-white hover:bg-red-500">Retry</button>
          </div>
        )}
        {bgReady && e.bgMode !== "original" && (
          <p className="text-xs font-black text-emerald-600">✓ Background removed — pick a colour above.</p>
        )}
        {e.bgMode !== "original" && (
          <>
            <Slider label="Cut-out strength" value={e.cutoutStrength} min={0} max={100} onChange={e.setCutoutStrength} />
            <Slider label="Edge softness" value={e.edgeSoftness} min={0} max={10} onChange={e.setEdgeSoftness} />
          </>
        )}
        <p className="text-[11px] leading-4 text-slate-500">
          Pick a colour and the background is replaced automatically. First use
          downloads the AI model once, then it is cached. Sheet paper always
          stays white — colour applies inside the photo frame only.
        </p>
      </Section>

      <Section icon={<Shirt size={15} />} title="3 · Change Dress Colour">
        <label className="flex cursor-pointer items-center justify-between gap-3 text-sm font-black text-slate-800">
          Recolour the dress
          <button
            type="button" role="switch" aria-checked={e.dressEnabled} aria-label="Recolour the dress"
            disabled={!hasPhoto}
            onClick={() => e.setDressEnabled(!e.dressEnabled)}
            className={`relative h-7 w-12 shrink-0 rounded-full shadow-inner transition-colors disabled:opacity-40 ${e.dressEnabled ? "bg-gradient-to-r from-violet-600 to-fuchsia-600" : "bg-slate-300"}`}
          >
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${e.dressEnabled ? "left-6" : "left-1"}`} />
          </button>
        </label>
        {e.dressEnabled && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {DRESS_COLOURS.map((c) => (
                <ColourButton key={c.value} label={c.label} value={c.value}
                  selected={e.dressColour === c.value}
                  onClick={() => e.setDressColour(c.value)} />
              ))}
            </div>
            <label className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-700">
              Any other colour
              <input
                aria-label="Custom dress colour" type="color" value={e.dressColour}
                onChange={(ev) => e.setDressColour(ev.target.value)}
                className="h-9 w-14 cursor-pointer rounded border border-slate-300 bg-white p-1"
              />
            </label>
            <Slider label="Recolour strength" value={e.dressStrength} min={0} max={100} onChange={e.setDressStrength} />
            <Slider label="Shadow detail" value={e.shadowDetail} min={0} max={100} onChange={e.setShadowDetail} />
            <button
              type="button" onClick={() => e.setDressEnabled(false)}
              className="w-full rounded-lg border px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Original dress (undo)
            </button>
          </>
        )}
        {e.dressStatus && (
          <p className="rounded-xl bg-violet-50 px-3 py-2 text-xs font-bold text-violet-900">{e.dressStatus}</p>
        )}
        <p className="text-[11px] leading-4 text-slate-500">
          Only the dress changes — skin, hair and background stay as they are.
          Dark, plain dresses work best. No AI credit used; the photo never
          leaves this computer.
        </p>
      </Section>

      <Section icon={<SlidersHorizontal size={15} />} title="4 · Colour & Light">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700">Automatic correction</span>
          <button type="button" disabled={!hasPhoto} onClick={() => void e.autoAdjust()}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-black text-white transition hover:bg-indigo-500 disabled:opacity-40">
            Auto Adjust
          </button>
        </div>
        {e.autoStatus && (
          <p className="rounded-xl bg-violet-50 px-3 py-2 text-xs font-bold text-violet-900">{e.autoStatus}</p>
        )}
        <Slider label="Brightness" value={cl.brightness} min={-60} max={60} onChange={(v) => setCl({ brightness: v })} />
        <Slider label="Contrast" value={cl.contrast} min={-60} max={60} onChange={(v) => setCl({ contrast: v })} />
        <Slider label="Shadows (lighten dark areas)" value={cl.shadows} min={0} max={80} onChange={(v) => setCl({ shadows: v })} />
        <Slider label="Colour strength" value={cl.colourStrength} min={-60} max={60} onChange={(v) => setCl({ colourStrength: v })} />
        <Slider label="Warmth (cool ↔ warm)" value={cl.warmth} min={-60} max={60} onChange={(v) => setCl({ warmth: v })} />
        <button type="button" onClick={e.resetColourLight}
          className="w-full rounded-lg border px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
          Reset Colour & Light
        </button>
      </Section>

      <Section icon={<Wand2 size={15} />} title="5 · Improve Quality">
        <label className="flex cursor-pointer items-center justify-between gap-3 text-sm font-black text-slate-800">
          Upscale & sharpen
          <button
            type="button" role="switch" aria-checked={e.upscale} aria-label="Upscale and sharpen"
            disabled={!hasPhoto}
            onClick={() => e.setUpscale(!e.upscale)}
            className={`relative h-7 w-12 shrink-0 rounded-full shadow-inner transition-colors disabled:opacity-40 ${e.upscale ? "bg-gradient-to-r from-violet-600 to-fuchsia-600" : "bg-slate-300"}`}
          >
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${e.upscale ? "left-6" : "left-1"}`} />
          </button>
        </label>
        {e.upscale && e.upscaleInfo && (
          <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
            Quality improved: {e.upscaleInfo.before} → {e.upscaleInfo.after}.
            Check the face still looks natural — turn it off to go back to the plain photo.
          </p>
        )}
        <p className="flex items-start gap-1.5 text-[11px] leading-4 text-slate-500">
          <Sparkles size={13} className="mt-0.5 shrink-0 text-violet-500" />
          Best for small WhatsApp photos. Do this first, then change the
          background or dress colour.
        </p>
      </Section>
    </div>
  );
}
