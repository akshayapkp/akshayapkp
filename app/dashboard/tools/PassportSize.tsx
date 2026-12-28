"use client";

import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCcw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";

import { usePassportSize } from "../hooks/usePassportSize";
import { drawPassportSheet } from "../lib/passportCanvas";
import PerspectiveCropDialog from "../components/PerspectiveCropDialog";

interface PassportSizeProps {
  onClose?: () => void;
}

export default function PassportSize({
  onClose,
}: PassportSizeProps) {
  const {
    fileInputRef,
    previewContainerRef,
    previewCanvasRef,
    image,
    imagePosition,
    paperType,
    copies,
    borderSize,
    backgroundColor,
    brightness,
    contrast,
    saturation,
    hue,
    zoom,
    rotation,
    setPaperType,
    setCopies,
    setBorderSize,
    setBackgroundColor,
    setBrightness,
    setContrast,
    setSaturation,
    setHue,
    setZoom,
    setRotation,
    handleSelectImage,
    openFilePicker,
    handleDrop,
    handleDragOver,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleMouseLeave,
    cropOpen,
    setCropOpen,
    cropImage,
    setCropImage,
    setImage,
    resetAll,
    removeBackground,
    setRemoveBackground,
    effectiveImage,
    backgroundReady,
    isProcessingBackground,
    backgroundProgress,
    backgroundError,
    retryBackgroundRemoval,
  } = usePassportSize();

  const handleDownload = async () => {
    if (!effectiveImage || isProcessingBackground) return;

    const img = new Image();
    img.src = effectiveImage;

    img.onload = () => {
      const canvas = drawPassportSheet({
        image: img,
        paperType,
        copies,
        borderSize,
        backgroundColor,
        brightness,
        contrast,
        saturation,
        hue,
        zoom,
        rotation,
        imagePosition,
      });

      if (!canvas) return;

      const link = document.createElement("a");
      link.download = "passport-photo-sheet.jpg";
      link.href = canvas.toDataURL("image/png", 1);
      link.click();
    };
  };

  const handleCropSave = (cropped: string) => {
    setImage(cropped);
    setCropImage(null);
    setCropOpen(false);
  };

  return (
    <>
      <div className="h-full w-full overflow-auto bg-gradient-to-br from-slate-100 via-white to-rose-50">
        <div className="flex min-h-full items-start justify-center p-3 sm:p-5">
          <div className="w-full max-w-7xl overflow-hidden rounded-[30px] border border-white/70 bg-slate-50/95 shadow-[0_30px_100px_rgba(15,23,42,0.3)] backdrop-blur-2xl">
            
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-br from-rose-600 via-pink-600 to-fuchsia-700 px-5 py-5 text-white shadow-lg sm:px-7 sm:py-6">
              <div>
                <h1 className="text-2xl font-black leading-none tracking-tight sm:text-[28px]">
                  Passport Photo Creator
                </h1>
                <p className="mt-2 text-sm text-white/80">
                  Generate and print multi-photo sheets
                </p>
              </div>

              <div className="flex gap-2 sm:gap-3">
                <button
                  onClick={openFilePicker}
                  className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 transition-all hover:-translate-y-0.5 hover:bg-white/20 sm:h-12 sm:w-12"
                >
                  <Camera size={24} />
                </button>

                {onClose && (
                  <button
                    onClick={onClose}
                    className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 transition-all hover:-translate-y-0.5 hover:bg-white/20 sm:h-12 sm:w-12"
                  >
                    <X size={22} />
                  </button>
                )}
              </div>
            </div>

            <input
              ref={fileInputRef}
              hidden
              type="file"
              accept="image/*"
              onChange={handleSelectImage}
            />

            <div className="grid grid-cols-1 gap-4 p-4 sm:p-5 lg:gap-5 lg:p-6 xl:grid-cols-[1.35fr_0.85fr]">
              
              {/* ===========================
                  LEFT PANEL (Live Preview)
              =========================== */}
              <div className="overflow-hidden rounded-[26px] border border-white/80 bg-white/90 shadow-[0_12px_40px_rgba(15,23,42,0.07)] backdrop-blur-xl">
                <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 px-4 py-4 sm:px-5">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-500">
                    Live Preview
                  </h3>
                  <span className="text-[10px] font-bold text-slate-500 sm:text-[11px]">
                    {paperType === "A4"
                      ? "A4 Paper (210 × 297 mm)"
                      : '6" × 4" Paper (152 × 102 mm)'}
                  </span>
                </div>

                <div className="p-4 sm:p-5">
                  <div
                    ref={previewContainerRef}
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    onMouseDown={handleMouseDown}
                    onMouseMove={handleMouseMove}
                    onMouseUp={handleMouseUp}
                    onMouseLeave={handleMouseLeave}
                    className="flex min-h-[420px] items-center justify-center overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100 p-3 sm:min-h-[500px] lg:min-h-[520px]"
                  >
                    <div
                      className={`flex items-center justify-center overflow-hidden rounded-xl border border-slate-300 bg-white shadow-[0_12px_35px_rgba(15,23,42,0.12)] ${
                        paperType === "A4"
                          ? "w-[360px] h-[510px]"
                          : "w-[430px] h-[286px]"
                      }`}
                    >
                      <canvas
                        ref={previewCanvasRef}
                        className="w-full h-full object-contain bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex justify-center pt-5 sm:pt-7">
                    <button
                      type="button"
                      disabled={!image || isProcessingBackground}
                      onClick={handleDownload}
                      className="flex h-12 w-full max-w-[320px] items-center justify-center gap-2 rounded-2xl bg-slate-200 font-black text-white shadow-sm transition-all enabled:bg-gradient-to-r enabled:from-rose-600 enabled:to-pink-600 enabled:hover:-translate-y-0.5 enabled:hover:shadow-lg disabled:cursor-not-allowed"
                    >
                      {isProcessingBackground ? (
                        <Loader2 size={18} className="animate-spin" />
                      ) : (
                        <Download size={18} />
                      )}
                      {isProcessingBackground
                        ? "Background removing…"
                        : "Download Sheet"}
                    </button>
                  </div>
                </div>
              </div>

              {/* ===========================
                  RIGHT PANEL
              =========================== */}
              <div className="space-y-4 sm:space-y-5">
                
                {/* Initial Source & Background */}
                <div className="rounded-3xl border border-white/80 bg-white/90 p-5 shadow-[0_10px_32px_rgba(15,23,42,0.06)] backdrop-blur-xl">
                  <h3 className="text-[11px] uppercase tracking-[0.18em] font-bold text-slate-500">
                    Initial Source & Background
                  </h3>

                  <div
                    onClick={openFilePicker}
                    className="group mt-5 flex h-[92px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 transition-all duration-200 hover:-translate-y-0.5 hover:border-rose-300 hover:bg-rose-50/40 hover:shadow-md"
                  >
                    <Upload size={20} className="text-slate-500 mb-2" />
                    <p className="text-xs font-semibold text-slate-600">
                      Choose Photo or Drag & Drop
                    </p>
                  </div>

                  {/* Background removal */}
                  <div className="mt-4 rounded-2xl border border-rose-100 bg-gradient-to-br from-rose-50/80 to-fuchsia-50/60 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-rose-600 to-fuchsia-600 text-white shadow-md shadow-rose-500/25">
                          <Sparkles size={16} />
                        </span>
                        <div>
                          <p className="text-sm font-black leading-tight text-slate-800">
                            Remove Background
                          </p>
                          <p className="text-[11px] font-semibold leading-tight text-slate-500">
                            പിന്നിലെ background മാറ്റി white/blue ആക്കാം
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={removeBackground}
                        aria-label="Remove Background"
                        onClick={() => setRemoveBackground(!removeBackground)}
                        className={`relative h-7 w-12 shrink-0 rounded-full shadow-inner transition-colors duration-200 ${
                          removeBackground
                            ? "bg-gradient-to-r from-rose-600 to-fuchsia-600"
                            : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${
                            removeBackground ? "left-6" : "left-1"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {[
                        ["#ffffff", "White"],
                        ["#e5e7eb", "Grey"],
                        ["#2563eb", "Blue"],
                      ].map(([color, label]) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setBackgroundColor(color)}
                          className={`rounded-xl border bg-white px-2 py-2 text-[11px] font-black text-slate-700 transition hover:-translate-y-0.5 ${
                            backgroundColor === color
                              ? "border-rose-500 ring-2 ring-rose-500/25"
                              : "border-slate-200"
                          }`}
                        >
                          <span
                            className="mx-auto mb-1 block h-5 w-5 rounded-full border border-slate-300"
                            style={{ backgroundColor: color }}
                          />
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="mt-3 text-[11px] font-semibold leading-5 text-slate-500">
                      {isProcessingBackground ? (
                        <p className="flex items-center gap-2 text-rose-700">
                          <Loader2 size={14} className="animate-spin" />
                          Background remove ചെയ്യുന്നു…
                          {backgroundProgress
                            ? ` (${backgroundProgress.percent}%)`
                            : ""}
                        </p>
                      ) : backgroundError ? (
                        <div className="rounded-xl bg-red-50 p-3 text-red-700">
                          <p className="flex items-start gap-2">
                            <AlertCircle size={14} className="mt-0.5 shrink-0" />
                            {backgroundError}
                          </p>
                          <button
                            type="button"
                            onClick={retryBackgroundRemoval}
                            className="mt-2 rounded-lg bg-red-600 px-3 py-1.5 text-[11px] font-black text-white transition hover:bg-red-700"
                          >
                            വീണ്ടും try ചെയ്യൂ
                          </button>
                        </div>
                      ) : backgroundReady ? (
                        <p className="flex items-center gap-2 text-emerald-700">
                          <CheckCircle2 size={14} />
                          Background removed — colour മാറ്റി നോക്കൂ, download ready.
                        </p>
                      ) : removeBackground && !image ? (
                        <p>
                          Photo choose ചെയ്ത് crop ചെയ്താൽ background
                          automatically remove ആകും.
                        </p>
                      ) : (
                        <p>
                          ON ചെയ്താൽ photo-യുടെ പിന്നിലെ background മാറി
                          തിരഞ്ഞെടുത്ത colour വരും. Photo ഈ computer-ൽ തന്നെ
                          process ചെയ്യും, പുറത്തേക്ക് പോകില്ല.
                        </p>
                      )}
                      <p className="mt-1 text-slate-400">
                        ആദ്യ തവണ മാത്രം AI model download ആകാൻ കുറച്ച് സമയം
                        എടുക്കും; പിന്നെ browser cache-ൽ നിന്ന് വേഗത്തിലാകും.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Print Parameters */}
                <div className="rounded-3xl border border-white/80 bg-white/90 p-5 shadow-[0_10px_32px_rgba(15,23,42,0.06)] backdrop-blur-xl">
                  <h3 className="mb-5 text-[10px] font-black uppercase tracking-[0.18em] text-slate-500">
                    Print Parameters
                  </h3>

                  <div className="grid grid-cols-[1fr_auto] gap-4">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 sm:text-[11px]">
                        Paper Size
                      </label>
                      <select
                        value={paperType}
                        onChange={(e) => {
                          const nextPaperType = e.target.value as "A4" | "6x4";
                          setPaperType(nextPaperType);

                          const maxCopies = nextPaperType === "6x4" ? 8 : 30;
                          setCopies((current) => Math.min(current, maxCopies));
                        }}
                        className="mt-2 h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-semibold outline-none transition focus:border-rose-400 focus:bg-white focus:ring-4 focus:ring-rose-500/10"
                      >
                        <option value="A4">A4 Paper</option>
                        <option value="6x4">6 × 4 Paper</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-500 sm:text-[11px]">
                        Bg Color
                      </label>
                      <input
                        type="color"
                        value={backgroundColor}
                        onChange={(e) => setBackgroundColor(e.target.value)}
                        className="mt-2 h-10 w-10 cursor-pointer rounded-xl border border-slate-300 shadow-sm"
                      />
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 sm:text-[11px]">
                        Number of Copies
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={paperType === "6x4" ? 8 : 30}
                        value={copies === 0 ? "" : copies}
                        onChange={(e) => {
                          const rawValue = e.target.value;

                          if (rawValue === "") {
                            setCopies(0);
                            return;
                          }

                          const value = Number(rawValue);
                          const maxCopies = paperType === "6x4" ? 8 : 30;

                          setCopies(
                            Math.max(
                              0,
                              Math.min(maxCopies, Number.isFinite(value) ? value : 0)
                            )
                          );
                        }}
                        className="mt-2 h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 font-semibold outline-none transition focus:border-rose-400 focus:bg-white focus:ring-4 focus:ring-rose-500/10"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-500 sm:text-[11px]">
                        Border Size (px)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={borderSize === 0 ? "" : borderSize}
                        onChange={(e) => {
                          const rawValue = e.target.value;

                          if (rawValue === "") {
                            setBorderSize(0);
                            return;
                          }

                          const value = Number(rawValue);

                          setBorderSize(
                            Math.max(
                              0,
                              Math.min(
                                20,
                                Number.isFinite(value) ? value : 0
                              )
                            )
                          );
                        }}
                        className="mt-2 h-10 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 font-semibold outline-none transition focus:border-rose-400 focus:bg-white focus:ring-4 focus:ring-rose-500/10"
                      />
                    </div>
                  </div>
                </div>

                {/* Fine Tuning */}
                <div className="rounded-3xl border border-white/80 bg-white/90 p-5 shadow-[0_10px_32px_rgba(15,23,42,0.06)] backdrop-blur-xl">
                  <h3 className="mb-5 text-[10px] font-black uppercase tracking-[0.18em] text-slate-500">
                    Fine Tuning Adjustments
                  </h3>

                  <div className="space-y-4">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 sm:text-[11px]">Brightness</label>
                      <input type="range" min={0} max={200} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="mt-2 w-full accent-rose-600" />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 sm:text-[11px]">Contrast</label>
                      <input type="range" min={0} max={200} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="mt-2 w-full accent-rose-600" />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 sm:text-[11px]">Saturation</label>
                      <input type="range" min={0} max={200} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} className="mt-2 w-full accent-rose-600" />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 sm:text-[11px]">Zoom</label>
                      <input type="range" min={50} max={250} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="mt-2 w-full accent-rose-600" />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 sm:text-[11px]">Rotation</label>
                      <input type="range" min={-180} max={180} value={rotation} onChange={(e) => setRotation(Number(e.target.value))} className="mt-2 w-full accent-rose-600" />
                    </div>
                  </div>

                  <div className="mt-6 grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={resetAll}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white font-black text-slate-700 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-md"
                    >
                      <RefreshCcw size={16} />
                      Reset
                    </button>
                    <button
                      type="button"
                      onClick={handleDownload}
                      disabled={!image || isProcessingBackground}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 font-black text-white shadow-lg shadow-rose-500/20 transition-all hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:bg-slate-300 disabled:from-slate-300 disabled:to-slate-300"
                    >
                      {isProcessingBackground ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <Download size={16} />
                      )}
                      {isProcessingBackground ? "Removing…" : "Download"}
                    </button>
                  </div>
                </div>

              </div>

            </div>
          </div>
        </div>
      </div>

      {/* Crop Dialog Component */}
      <PerspectiveCropDialog
        open={cropOpen}
        image={cropImage}
        onCancel={() => {
          setCropOpen(false);
          setCropImage(null);
        }}
        onDone={handleCropSave}
      />
    </>
  );
}