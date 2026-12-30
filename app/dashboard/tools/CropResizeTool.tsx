 "use client";

import {
  Upload,
  Download,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Crop,
  X,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useCropResize } from "../hooks/useCropResize";
import RectCropDialog from "../components/RectCropDialog";
import AiPhotoPanel from "./AiPhotoPanel";
import { screenFitZoom } from "@/lib/screen-fit";

interface CropResizeToolProps {
  onClose: () => void;
  isActive?: boolean;
  standalone?: boolean;
  onSwitchMode?: (mode: "crop" | "psc") => void;
}

export default function CropResizeTool({
  onClose,
  isActive = true,
  standalone = false,
  onSwitchMode,
}: CropResizeToolProps) {
  const crop = useCropResize();

  const { width: previewWidth, height: previewHeight } =
    crop.getComputedDimensions();

  const previewAspect = previewWidth / (previewHeight || 1);

  const [naturalImageSize, setNaturalImageSize] = useState({
    width: 1,
    height: 1,
  });

  useEffect(() => {
    if (!crop.selectedImage) {
      setNaturalImageSize({ width: 1, height: 1 });
      return;
    }

    const img = new Image();

    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setNaturalImageSize({
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      }
    };

    img.src = crop.selectedImage;
  }, [crop.selectedImage]);

  const previewBoxSize = 300;

  const previewScale =
    previewWidth > 0 && previewHeight > 0
      ? Math.min(
          previewBoxSize / previewWidth,
          previewBoxSize / previewHeight
        )
      : 1;

  const coverScale =
    Math.max(
      previewWidth / naturalImageSize.width,
      previewHeight / naturalImageSize.height
    ) * (crop.zoomLevel / 100);

  const previewImageWidth =
    naturalImageSize.width * coverScale * previewScale;

  const previewImageHeight =
    naturalImageSize.height * coverScale * previewScale;

  const previewPositionX =
    crop.imagePosition.x * coverScale * previewScale;

  const previewPositionY =
    crop.imagePosition.y * coverScale * previewScale;

  const unitLabel: Record<string, string> = {
    px: "px",
    mm: "mm",
    cm: "cm",
    inch: "in",
  };

  return (
    <>
    <div className={`${standalone ? "relative h-full min-h-0 w-full overflow-hidden bg-white" : "fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-slate-950/65 p-3 backdrop-blur-md sm:p-5"} ${isActive ? "" : "hidden"}`} style={{ display: isActive ? "flex" : "none" }}>
      {!standalone && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <div className="absolute -left-20 -top-20 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="absolute right-0 top-1/3 h-80 w-80 rounded-full bg-teal-400/15 blur-3xl" />
          <div className="absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-amber-400/15 blur-3xl" />
        </div>
      )}
      <div className={standalone ? "flex h-full min-h-0 w-full flex-col overflow-y-auto bg-white" : "premium-enter my-4 flex max-h-[95vh] w-full max-w-6xl flex-col overflow-y-auto rounded-[30px] border border-white/80 bg-white/95 shadow-[0_30px_100px_rgba(15,23,42,0.28)] backdrop-blur-2xl"}>

        <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-violet-700 via-fuchsia-600 to-indigo-600 px-5 py-5 text-white shadow-lg sm:px-7 sm:py-6">
          <div className="flex items-center gap-3">
            <div className="premium-tilt hidden rounded-2xl bg-white/15 p-2.5 ring-1 ring-white/20 sm:flex">
              <Crop size={20} />
            </div>
            <div>
              <h3 className="flex items-center gap-1.5 text-2xl font-black tracking-tight">
                Crop & Resize Image <Sparkles size={16} className="text-amber-200" />
              </h3>
              <p className="text-xs font-medium text-indigo-50/90">
                Photo & signature — exact size for PSC, UPSC, SSC and exam uploads
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-black">
                {["1 · Upload", "2 · AI Face Centre / Remove Background", "3 · Download"].map((t) => (
                  <span key={t} className="rounded-full bg-white/15 px-2.5 py-1 ring-1 ring-white/25">{t}</span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onSwitchMode && (
              <div className="mr-1 flex items-center gap-1 rounded-xl border border-white/20 bg-white/10 p-1">
                <button type="button" onClick={() => onSwitchMode("crop")} className="rounded-lg bg-white px-3 py-2 text-xs font-black text-indigo-700 shadow-sm">Crop & Resize</button>
                <button type="button" onClick={() => onSwitchMode("psc")} className="rounded-lg px-3 py-2 text-xs font-black text-white/90 transition hover:bg-white/15">PSC Creator</button>
              </div>
            )}
            {!standalone && (
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 transition-all hover:-translate-y-0.5 hover:bg-white/20"
              aria-label="Close"
            >
              <X size={20} />
            </button>)}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 p-4 sm:p-5 lg:grid-cols-12 lg:gap-5 lg:p-6">

          <section className="space-y-4 lg:col-span-7">
            <div className="relative flex min-h-[430px] flex-col items-center justify-center rounded-3xl border border-slate-200/80 bg-slate-50/80 p-4 shadow-sm sm:min-h-[520px] sm:p-6">

              <div className="absolute left-4 top-4 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                Preview
              </div>

              <div className="absolute right-4 top-4 flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    crop.setZoomLevel((v) => Math.min(v + 10, 400))
                  }
                  className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
                  aria-label="Zoom in"
                >
                  <ZoomIn size={16} />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    crop.setZoomLevel((v) => Math.max(v - 10, 20))
                  }
                  className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
                  aria-label="Zoom out"
                >
                  <ZoomOut size={16} />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    crop.setFineRotation((v) => v + 90)
                  }
                  className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
                  aria-label="Rotate"
                >
                  <RotateCcw size={16} />
                </button>
              </div>

              <div
                className="relative cursor-grab overflow-hidden rounded-2xl border-2 border-slate-200 shadow-[0_18px_50px_rgba(15,23,42,0.14)] active:cursor-grabbing"
                style={{
                  width: previewAspect >= 1 ? 300 : 300 * previewAspect,
                  height: previewAspect >= 1 ? 300 / previewAspect : 300,
                  backgroundColor: crop.removeBackground
                    ? crop.backgroundColor
                    : "#ffffff",
                }}
                onWheel={(e) => {
                  e.preventDefault();
                  crop.setZoomLevel((v) =>
                    Math.min(
                      400,
                      Math.max(20, v + (e.deltaY < 0 ? 10 : -10))
                    )
                  );
                }}
                onMouseDown={(e) =>
                  crop.startDrag(e.clientX, e.clientY, coverScale * previewScale * screenFitZoom())
                }
                onMouseMove={(e) =>
                  crop.moveDrag(e.clientX, e.clientY)
                }
                onMouseUp={crop.stopDrag}
                onMouseLeave={crop.stopDrag}
              >
                {!crop.selectedImage ? (
                  <label className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center bg-gradient-to-br from-slate-50 to-white text-slate-400 transition-colors hover:text-indigo-500">
                    <Upload size={32} />
                    <span className="mt-3 text-xs font-bold">
                      Click to Upload Image
                    </span>

                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp"
                      className="hidden"
                      onChange={crop.uploadImage}
                    />
                  </label>
                ) : crop.removeBackground && crop.bg.ready ? (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <img
                      src={crop.displayImage ?? crop.selectedImage}
                      alt="Background removed preview"
                      draggable={false}
                      className="h-full w-full select-none object-fill"
                    />
                  </div>
                ) : (
                  <div
                    className="absolute inset-0 flex items-center justify-center"
                    style={{
                      transform: `
                        translate(${previewPositionX}px, ${previewPositionY}px)
                        rotate(${crop.fineRotation}deg)
                      `,
                    }}
                  >
                    <img
                      src={crop.selectedImage}
                      alt="Preview"
                      draggable={false}
                      className="pointer-events-none max-w-none select-none"
                      style={{
                        width: previewImageWidth,
                        height: previewImageHeight,
                        maxWidth: "none",
                      }}
                    />
                  </div>
                )}
                {crop.selectedImage && (
                  <div className="pointer-events-none absolute inset-0 z-10">
                    <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-violet-400/50" />
                    <div className="absolute left-1/2 top-[14%] h-[52%] w-[52%] -translate-x-1/2 rounded-[50%] border-2 border-dashed border-violet-400/70" />
                  </div>
                )}
                {crop.isProcessingBackground && (
                  <div className="absolute bottom-2 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900/85 px-3 py-1.5 text-[11px] font-black text-white">
                    Removing background{crop.bg.progress !== null ? ` ${crop.bg.progress}%` : "…"}
                  </div>
                )}
                {crop.bg.ready && (
                  <div className="absolute bottom-2 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-600 px-3 py-1.5 text-[11px] font-black text-white">
                    ✓ Background removed
                  </div>
                )}
              </div>

              <div className="mt-5 rounded-xl bg-white/70 px-3 py-2 text-center text-xs font-medium text-slate-500 shadow-sm">
                Drag image • Mouse wheel to zoom • Rotate freely
              </div>
            </div>
          </section>

          <section className="space-y-4 lg:col-span-5">
            <AiPhotoPanel
              hasPhoto={Boolean(crop.selectedImage)}
              faceStatus={crop.faceStatus}
              onFaceCentre={() => void crop.autoCentreFace()}
              bgEnabled={crop.bg.enabled}
              onToggleBg={crop.bg.setEnabled}
              bgColor={crop.bg.backgroundColor}
              onBgColor={crop.bg.setBackgroundColor}
              bgProcessing={crop.bg.isProcessing}
              bgProgress={crop.bg.progress}
              bgError={crop.bg.error}
              onBgRetry={crop.bg.retry}
              bgReady={crop.bg.ready}
            />
            <div className="rounded-3xl border border-white/80 bg-white/90 p-5 shadow-[0_12px_40px_rgba(15,23,42,0.07)] backdrop-blur-xl sm:p-6">

              <div className="mb-5">
                <h3 className="text-xl font-black tracking-tight text-slate-800">
                  Crop Settings
                </h3>
                <p className="mt-1 text-xs font-medium text-slate-500">
                  Configure exact output size
                </p>
              </div>

              <label className="mb-4 block">
                <span className="text-xs font-bold uppercase text-slate-500">
                  Image
                </span>

                <label className="group mt-2 flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/80 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-400 hover:bg-indigo-50/30 hover:shadow-md">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    className="hidden"
                    onChange={crop.uploadImage}
                  />

                  <div className="premium-tilt rounded-2xl bg-gradient-to-br from-indigo-500 to-teal-500 p-3 text-white shadow-lg shadow-indigo-500/20">
                    <Upload size={18} />
                  </div>

                  <div className="min-w-0">
                    <p className="truncate text-sm font-black text-slate-800">
                      {crop.imageName || "Choose Image"}
                    </p>
                    <p className="text-xs font-medium text-slate-400">
                      JPG • PNG • WEBP
                    </p>
                  </div>
                </label>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label>
                  <span className="text-xs font-bold uppercase text-slate-500">
                    Width
                  </span>
                  <input
                    value={crop.targetWidth}
                    onChange={(e) => crop.setTargetWidth(e.target.value)}
                    inputMode="decimal"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  />
                </label>

                <label>
                  <span className="text-xs font-bold uppercase text-slate-500">
                    Height
                  </span>
                  <input
                    value={crop.targetHeight}
                    onChange={(e) => crop.setTargetHeight(e.target.value)}
                    inputMode="decimal"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  />
                </label>
              </div>

              <label className="mt-4 block">
                <span className="text-xs font-bold uppercase text-slate-500">
                  Unit
                </span>

                <select
                  value={crop.selectedUnit}
                  onChange={(e) => crop.setSelectedUnit(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                >
                  <option value="px">Pixels (PX)</option>
                  <option value="mm">Millimeter (MM)</option>
                  <option value="cm">Centimeter (CM)</option>
                  <option value="inch">Inch (IN)</option>
                </select>
              </label>

              <div className="mt-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-[10px] font-semibold leading-4 text-indigo-700">
                Physical units use 300 DPI for sharp output:
                1 inch = 25.4 mm = 2.54 cm = 300 pixels.
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <label>
                  <span className="text-xs font-bold uppercase text-slate-500">
                    Min KB
                  </span>
                  <input
                    value={crop.minKb}
                    onChange={(e) => crop.setMinKb(e.target.value)}
                    inputMode="numeric"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  />
                </label>

                <label>
                  <span className="text-xs font-bold uppercase text-slate-500">
                    Max KB
                  </span>
                  <input
                    value={crop.maxKb}
                    onChange={(e) => crop.setMaxKb(e.target.value)}
                    inputMode="numeric"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  />
                </label>
              </div>

              <p className="mt-2 text-[10px] leading-4 text-slate-400">
                Quality is prioritized during download. If the maximum KB is
                too low to keep the image clear, the tool stops compressing
                instead of making the photo excessively blurry.
              </p>

              <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => crop.setFineRotation((v) => v - 90)}
                  className="flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white py-3 font-black text-slate-700 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-md"
                >
                  Rotate Left
                </button>

                <button
                  type="button"
                  onClick={() => crop.setFineRotation((v) => v + 90)}
                  className="flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white py-3 font-black text-slate-700 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-md"
                >
                  Rotate Right
                </button>
              </div>

              <button
                type="button"
                disabled={!crop.selectedImage || crop.isProcessingBackground}
                onClick={crop.handleProcessAndDownloadImage}
                className="sticky bottom-3 z-10 mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 py-3.5 font-black text-white shadow-[0_14px_32px_rgba(79,70,229,0.22)] transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(79,70,229,0.3)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download size={17} />
                {crop.isProcessingBackground
                  ? "Processing…"
                  : "Download Clear Image"}
              </button>

              <button
                type="button"
                onClick={crop.reset}
                className="mt-3 w-full rounded-xl border border-slate-300 bg-white py-3 font-black text-slate-700 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-slate-50"
              >
                Reset
              </button>
            </div>

            <div className="rounded-3xl border border-slate-700/60 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-5 text-white shadow-[0_16px_40px_rgba(15,23,42,0.18)]">
              <div className="flex items-center gap-2 text-sm font-black">
                <Crop size={16} />
                Output Information
              </div>

              <div className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-300">Width</span>
                  <span>
                    {crop.targetWidth} {unitLabel[crop.selectedUnit] ?? crop.selectedUnit}
                  </span>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-300">Height</span>
                  <span>
                    {crop.targetHeight} {unitLabel[crop.selectedUnit] ?? crop.selectedUnit}
                  </span>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-300">Output Pixels</span>
                  <span>
                    {crop.getComputedDimensions().width} ×{" "}
                    {crop.getComputedDimensions().height}px
                  </span>
                </div>

                <div className="flex justify-between">
                  <span className="text-slate-300">Size Limit</span>
                  <span>
                    {crop.minKb} KB - {crop.maxKb} KB
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
    <RectCropDialog
      defaultFree
      targetLabel={`Output size (${previewWidth}×${previewHeight}px)`}
      targetAspect={previewAspect}
      open={isActive && Boolean(crop.pendingUpload)}
      image={crop.pendingUpload?.dataUrl ?? null}
      onCancel={crop.cancelUploadedImage}
      onDone={(croppedImage) => crop.acceptUploadedImage(croppedImage, crop.pendingUpload?.name)}
    />
    </>
  );
}
