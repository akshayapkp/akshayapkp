"use client";

import { useState } from "react";
import {
  Calendar,
  ChevronDown,
  Download,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
  X,
} from "lucide-react";
import SignatureTool from "./SignatureTool";
import AiPhotoPanel from "./AiPhotoPanel";
import { PSC_FACE_FIT, PSC_PREVIEW, usePSCPhoto } from "../hooks/usePSCPhoto";
import type { Lighting } from "@/lib/photo-presets";

interface PSCPhotoToolProps {
  onClose: () => void;
  isActive?: boolean;
  standalone?: boolean;
}

const labelClass = "text-[10px] font-black uppercase tracking-[0.14em] text-slate-400";
const inputClass =
  "mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10";

/**
 * PSC Photo — separate full-page tool (reference psc_photo layout,
 * neat small preview): photo + name/date board, 150×200 under 29 KB,
 * plus PSC Signature tab 150×100. Background removal, lighting and
 * AI face fit included. English-only; upload only, nothing saved.
 */
export default function PSCPhotoTool({
  onClose,
  isActive = true,
  standalone = false,
}: PSCPhotoToolProps) {
  const psc = usePSCPhoto();
  const [activeTab, setActiveTab] = useState<"photo" | "signature">("photo");
  const [lightingOpen, setLightingOpen] = useState(false);
  const [editingField, setEditingField] = useState<"name" | "date" | null>(null);

  const dateToInputValue = (value: string) => {
    const [day, month, year] = value.split("-");
    return day?.length === 2 && month?.length === 2 && year?.length === 4
      ? `${year}-${month}-${day}`
      : "";
  };
  const inputValueToDate = (value: string) => {
    const [year, month, day] = value.split("-");
    return year && month && day ? `${day}-${month}-${year}` : "";
  };

  const lightingSlider = (label: string, key: keyof Lighting) => (
    <label className="block">
      <span className="flex items-center justify-between text-xs font-bold text-slate-600">
        {label}
        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-black text-slate-700">
          {psc.lighting[key]}
        </span>
      </span>
      <input
        type="range"
        min={-50}
        max={50}
        value={psc.lighting[key]}
        onChange={(e) =>
          psc.setLighting({ ...psc.lighting, [key]: Number(e.target.value) })
        }
        className="mt-1 w-full accent-indigo-600"
      />
    </label>
  );

  const tabButton = (value: "photo" | "signature", label: string) => (
    <button
      type="button"
      onClick={() => setActiveTab(value)}
      aria-pressed={activeTab === value}
      className={`rounded-xl px-5 py-2.5 text-sm font-black transition ${
        activeTab === value
          ? "bg-gradient-to-r from-indigo-600 to-teal-600 text-white shadow-lg shadow-indigo-500/20"
          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div
      className={`${standalone ? "relative h-full min-h-0 w-full overflow-hidden bg-white" : "fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-slate-950/65 p-3 backdrop-blur-md sm:p-5"} ${isActive ? "" : "hidden"}`}
      style={{ display: isActive ? "flex" : "none" }}
    >
      <div
        className={
          standalone
            ? "flex h-full min-h-0 w-full flex-col overflow-y-auto bg-white"
            : "premium-enter my-4 flex max-h-[95vh] w-full max-w-6xl flex-col overflow-y-auto rounded-[30px] border border-white/80 bg-white/95 shadow-[0_30px_100px_rgba(15,23,42,0.28)] backdrop-blur-2xl"
        }
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-violet-700 via-fuchsia-600 to-indigo-600 px-5 py-5 text-white shadow-lg sm:px-7">
          <div>
            <h3 className="flex items-center gap-1.5 text-2xl font-black tracking-tight">
              PSC Photo <Sparkles size={16} className="text-amber-200" />
            </h3>
            <p className="text-xs font-medium text-indigo-50/90">
              Photo with name and date, 150×200 px under 29 KB
            </p>
          </div>
          {!standalone && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close PSC Photo"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 transition hover:bg-white/20"
            >
              <X size={20} />
            </button>
          )}
        </div>

        <div className="p-4 sm:p-6">
          {/* Tabs — close together at the top */}
          <div className="mb-5 flex items-center gap-2">
            {tabButton("photo", "PSC Photo")}
            {tabButton("signature", "PSC Signature")}
          </div>

          {activeTab === "signature" ? (
            <SignatureTool />
          ) : (
            <div
              className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = Array.from(e.dataTransfer.files).find((f) =>
                  f.type.startsWith("image/")
                );
                if (file) psc.loadFile(file);
              }}
            >
              {/* Preview — neat small card, borderless like the download */}
              <section className="flex flex-col items-center lg:col-span-5">
                <div className="flex w-full flex-col items-center rounded-3xl border border-slate-200/80 bg-slate-50/80 px-4 py-6 shadow-sm">
                  <span className="self-start text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                    PSC Photo Preview
                  </span>

                  <div
                    className="relative mt-4 select-none overflow-hidden bg-white shadow-[0_18px_50px_rgba(15,23,42,0.14)]"
                    style={{
                      width: PSC_PREVIEW.width,
                      height: PSC_PREVIEW.height,
                      /* borderless: preview matches download */
                    }}
                    onWheel={(e) => {
                      psc.setZoom((v) =>
                        Math.min(400, Math.max(20, v + (e.deltaY < 0 ? 10 : -10)))
                      );
                    }}
                    onPointerDown={(e) => psc.startDrag(e.clientX, e.clientY)}
                    onPointerMove={(e) => psc.moveDrag(e.clientX, e.clientY)}
                    onPointerUp={psc.stopDrag}
                    onPointerLeave={psc.stopDrag}
                  >
                    {/* Photo area */}
                    <div
                      className="relative flex cursor-grab touch-none items-center justify-center overflow-hidden active:cursor-grabbing"
                      style={{
                        width: PSC_PREVIEW.width,
                        height: PSC_PREVIEW.photoHeight,
                        backgroundColor: psc.bg.ready ? psc.bg.backgroundColor : "#f1f5f9",
                      }}
                    >
                      {!psc.photo ? (
                        <label className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center bg-gradient-to-br from-slate-50 to-white text-slate-400 transition-colors hover:text-indigo-500">
                          <Upload size={26} />
                          <span className="mt-2 text-xs font-bold">Click to upload photo</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/jpg,image/webp"
                            className="hidden"
                            onChange={psc.uploadPhoto}
                          />
                        </label>
                      ) : (
                        <div
                          className="absolute inset-0 flex items-center justify-center"
                          style={{
                            transform: `translate(${psc.position.x}px, ${psc.position.y}px) scale(${psc.zoom / 100}) rotate(${psc.rotation}deg)`,
                          }}
                        >
                          <img
                            src={psc.previewImage ?? psc.photo}
                            alt="PSC preview"
                            draggable={false}
                            className="pointer-events-none max-w-none select-none"
                            style={{ width: PSC_PREVIEW.width }}
                          />
                        </div>
                      )}
                      {psc.photo && (
                        <div className="pointer-events-none absolute inset-0 z-10">
                          <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-indigo-400/50" />
                          {/* Headroom guide: hair/hijab top stays below this line */}
                          <div
                            className="absolute left-0 w-full border-t border-dashed border-indigo-400/50"
                            style={{ top: PSC_PREVIEW.photoHeight * PSC_FACE_FIT.headTopMarginRatio }}
                          />
                          <div
                            className="absolute left-1/2 -translate-x-1/2 rounded-[50%] border-2 border-dashed border-indigo-400/70"
                            style={{
                              top:
                                PSC_PREVIEW.photoHeight *
                                (PSC_FACE_FIT.centreYRatio - PSC_FACE_FIT.faceHeightRatio / 2),
                              width: PSC_PREVIEW.width * 0.48,
                              height: PSC_PREVIEW.photoHeight * PSC_FACE_FIT.faceHeightRatio,
                            }}
                          />
                        </div>
                      )}
                      {psc.photo && psc.faceCentre && (
                        <div
                          className={`pointer-events-none absolute bottom-2 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-black text-white ${
                            psc.faceCentre.ok ? "bg-emerald-600/90" : "bg-amber-600/90"
                          }`}
                        >
                          {psc.faceCentre.hint}
                        </div>
                      )}
                      {psc.bg.isProcessing && (
                        <div className="absolute bottom-2 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900/85 px-3 py-1.5 text-[11px] font-black text-white">
                          Removing background{psc.bg.progress !== null ? ` ${psc.bg.progress}%` : "…"}
                        </div>
                      )}
                    </div>

                    {/* Name board */}
                    <div
                      className="relative flex items-center justify-center overflow-hidden whitespace-nowrap bg-white px-1.5 font-bold text-black"
                      style={{
                        height: PSC_PREVIEW.nameHeight,
                        fontSize: psc.fittedNameFontSize,
                        lineHeight: 1,
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setEditingField("name")}
                      title="Click to edit name"
                    >
                      {editingField === "name" ? (
                        <input
                          autoFocus
                          type="text"
                          value={psc.applicantName}
                          onChange={(e) => psc.setApplicantName(e.target.value)}
                          onBlur={() => setEditingField(null)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === "Escape") setEditingField(null);
                          }}
                          className="h-full w-full border-none bg-white px-1 text-center font-bold uppercase text-black outline-none"
                          style={{ fontSize: psc.fittedNameFontSize }}
                          placeholder="NAME"
                        />
                      ) : (
                        <span className="cursor-text">
                          {(psc.applicantName || "NAME").toUpperCase()}
                        </span>
                      )}
                    </div>

                    {/* Date board */}
                    <div
                      className="relative flex items-center justify-center overflow-hidden whitespace-nowrap bg-white px-1.5 font-bold text-black"
                      style={{
                        height: PSC_PREVIEW.dateHeight,
                        fontSize: psc.fittedDateFontSize,
                        lineHeight: 1,
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => setEditingField("date")}
                      title="Click to edit date"
                    >
                      {editingField === "date" ? (
                        <input
                          autoFocus
                          type="text"
                          inputMode="numeric"
                          value={psc.photoDate}
                          onChange={(e) => psc.setPhotoDate(e.target.value)}
                          onBlur={() => setEditingField(null)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === "Escape") setEditingField(null);
                          }}
                          className="h-full w-full border-none bg-white px-1 text-center font-bold text-black outline-none"
                          style={{ fontSize: psc.fittedDateFontSize }}
                          placeholder="DD-MM-YYYY"
                        />
                      ) : (
                        <span className="cursor-text">{psc.photoDate || "DD-MM-YYYY"}</span>
                      )}
                    </div>
                  </div>

                  <label className="mt-4 flex w-[225px] items-center gap-3 text-xs font-bold text-slate-600">
                    Zoom
                    <input
                      type="range"
                      min={20}
                      max={400}
                      value={psc.zoom}
                      onChange={(e) => psc.setZoom(Number(e.target.value))}
                      className="flex-1 accent-indigo-600"
                    />
                    <span className="w-12 rounded-md bg-white px-2 py-0.5 text-center text-[11px] font-black text-slate-700 shadow-sm">
                      {psc.zoom}%
                    </span>
                  </label>
                  <p className="mt-3 text-center text-[11px] font-medium leading-4 text-slate-400">
                    Drag photo to move • Mouse wheel to zoom • Click name/date on
                    the card to edit • Output 150 × 200 px, under 29 KB
                  </p>
                </div>

                <p className="mt-3 flex w-full items-center gap-2 rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
                  <ShieldCheck size={16} className="shrink-0" />
                  Privacy: processed only in this browser — never uploaded or saved.
                </p>
              </section>

              {/* Controls */}
              <section className="space-y-4 lg:col-span-7">
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h4 className="text-lg font-black tracking-tight text-slate-800">
                    Create PSC Photo
                  </h4>
                  <p className="text-xs font-medium text-slate-500">
                    Choose photo, type name and date, then download.
                  </p>

                  <label className="mt-4 block cursor-pointer">
                    <span className={labelClass}>Choose photo</span>
                    <span className="mt-1 flex items-center gap-3 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/80 p-3.5 transition hover:border-indigo-400 hover:bg-indigo-50/30">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/jpg,image/webp"
                        className="hidden"
                        onChange={psc.uploadPhoto}
                      />
                      <span className="rounded-xl bg-gradient-to-br from-indigo-500 to-teal-500 p-2.5 text-white shadow">
                        <Upload size={16} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-black text-slate-800">
                          {psc.fileName || "Click to select photo"}
                        </span>
                        <span className="text-xs font-medium text-slate-400">
                          JPG • PNG • WebP — face is centred automatically
                        </span>
                      </span>
                    </span>
                  </label>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_150px]">
                    <label className="block">
                      <span className={labelClass}>Name</span>
                      <input
                        type="text"
                        placeholder="Enter full name"
                        value={psc.applicantName}
                        onChange={(e) => psc.setApplicantName(e.target.value)}
                        className={`${inputClass} uppercase`}
                      />
                    </label>
                    <label className="block">
                      <span className={labelClass}>Name font size</span>
                      <span className="mt-1 flex h-10 items-center gap-2">
                        <input
                          type="range"
                          min={10}
                          max={28}
                          value={psc.nameFontSize}
                          onChange={(e) => psc.setNameFontSize(Number(e.target.value))}
                          className="flex-1 accent-indigo-600"
                        />
                        <span className="w-8 rounded-md bg-slate-100 px-1.5 py-0.5 text-center text-[11px] font-black text-slate-700">
                          {psc.nameFontSize}
                        </span>
                      </span>
                    </label>
                    <label className="block">
                      <span className={labelClass}>Date (dd-mm-yyyy)</span>
                      <span className="relative block">
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="DD-MM-YYYY"
                          value={psc.photoDate}
                          onChange={(e) => psc.setPhotoDate(e.target.value)}
                          className={`${inputClass} pr-11`}
                        />
                        <Calendar
                          size={15}
                          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-indigo-600"
                        />
                      </span>
                    </label>
                    <label className="block">
                      <span className={labelClass}>Date font size</span>
                      <span className="mt-1 flex h-10 items-center gap-2">
                        <input
                          type="range"
                          min={8}
                          max={24}
                          value={psc.dateFontSize}
                          onChange={(e) => psc.setDateFontSize(Number(e.target.value))}
                          className="flex-1 accent-indigo-600"
                        />
                        <span className="w-8 rounded-md bg-slate-100 px-1.5 py-0.5 text-center text-[11px] font-black text-slate-700">
                          {psc.dateFontSize}
                        </span>
                      </span>
                    </label>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-500">
                      <Calendar size={14} className="text-indigo-600" />
                      Pick date
                      <input
                        type="date"
                        value={dateToInputValue(psc.photoDate)}
                        onChange={(e) => psc.setPhotoDate(inputValueToDate(e.target.value))}
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400"
                      />
                    </label>
                    <p className="text-[11px] font-medium text-slate-400">
                      Long names shrink automatically to one line. Date sits below
                      the name, never overlapping.
                    </p>
                  </div>

                  <label className="mt-4 block">
                    <span className="flex items-center justify-between text-xs font-bold text-slate-600">
                      Rotate
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-black text-slate-700">
                        {psc.rotation}°
                      </span>
                    </span>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={0.5}
                      value={psc.rotation}
                      onChange={(e) => psc.setRotation(Number(e.target.value))}
                      className="mt-1 w-full accent-indigo-600"
                    />
                  </label>

                  {/* Lighting */}
                  <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setLightingOpen(!lightingOpen)}
                      aria-expanded={lightingOpen}
                      className="flex w-full items-center gap-2 bg-slate-50 px-4 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-100"
                    >
                      <Sun size={16} className="text-amber-500" />
                      Lighting
                      <ChevronDown
                        size={16}
                        className={`ml-auto transition-transform ${lightingOpen ? "rotate-180" : ""}`}
                      />
                    </button>
                    {lightingOpen && (
                      <div className="space-y-3 px-4 py-4">
                        {lightingSlider("Brightness", "brightness")}
                        {lightingSlider("Contrast", "contrast")}
                        {lightingSlider("Shadows", "shadows")}
                        {lightingSlider("Highlights", "highlights")}
                        <button
                          type="button"
                          onClick={() =>
                            psc.setLighting({ brightness: 0, contrast: 0, shadows: 0, highlights: 0 })
                          }
                          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-black text-slate-700 transition hover:bg-slate-50"
                        >
                          Reset lighting
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!psc.photo}
                      onClick={() => void psc.autoCentreFace()}
                      className="flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2.5 text-sm font-black text-white shadow-lg shadow-violet-500/25 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ScanFace size={17} /> Fit face
                    </button>
                    <button
                      type="button"
                      onClick={psc.resetPosition}
                      className="min-h-11 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-black text-slate-700 shadow-sm transition hover:bg-slate-50"
                    >
                      Reset position
                    </button>
                  </div>
                  {psc.faceStatus && (
                    <p className="mt-3 rounded-xl bg-violet-50 px-3 py-2 text-xs font-bold text-violet-900">
                      {psc.faceStatus}
                    </p>
                  )}
                </div>

                <AiPhotoPanel
                  hasPhoto={Boolean(psc.photo)}
                  faceStatus=""
                  onFaceCentre={() => void psc.autoCentreFace()}
                  hideFaceCentre
                  title="Background"
                  bgEnabled={psc.bg.enabled}
                  onToggleBg={psc.bg.setEnabled}
                  bgColor={psc.bg.backgroundColor}
                  onBgColor={psc.bg.setBackgroundColor}
                  bgProcessing={psc.bg.isProcessing}
                  bgProgress={psc.bg.progress}
                  bgError={psc.bg.error}
                  onBgRetry={psc.bg.retry}
                  bgReady={psc.bg.ready}
                />

                {psc.result && (
                  <p
                    role="status"
                    className={`rounded-2xl px-4 py-3 text-sm font-black ${
                      psc.result.includes("under 29 KB")
                        ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                        : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                    }`}
                  >
                    {psc.result}
                  </p>
                )}

                <div className="sticky bottom-3 z-10 space-y-2 rounded-3xl bg-white/95 p-2 shadow-lg backdrop-blur">
                  <button
                    type="button"
                    disabled={!psc.photo || psc.downloading || psc.bg.isProcessing}
                    onClick={() => void psc.download()}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 py-3.5 font-black text-white shadow-[0_14px_32px_rgba(79,70,229,0.22)] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Download size={17} />
                    {psc.downloading ? "Preparing download…" : "Download PSC Photo"}
                  </button>
                  <button
                    type="button"
                    onClick={psc.reset}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-black text-slate-700 transition hover:bg-slate-50"
                  >
                    Clear all
                  </button>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
