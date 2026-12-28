"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, X } from "lucide-react";
import { usePassportSize } from "../hooks/usePassportSize";
import { usePassportEnhance } from "../hooks/usePassportEnhance";
import RectCropDialog from "../components/RectCropDialog";
import PassportPhotoEnhancements from "./PassportPhotoEnhancements";
import PassportEnhancePanel from "./PassportEnhancePanel";
import PerspectiveDialog from "./PerspectiveDialog";
import { detectFaceBox } from "../lib/faceCentre";
import {
  computeFaceFraming,
  loadImageEl,
  type FaceBoxLike,
} from "../lib/photoEnhance";

export default function PassportSize({ onClose, standalone = false }: { onClose?: () => void; standalone?: boolean }) {
  const router = useRouter();
  const passport = usePassportSize();
  const {
    fileInputRef,
    image,
    originalImage,
    setOriginalImage,
    cropOpen,
    setCropOpen,
    cropImage,
    setCropImage,
    setImage,
    handleSelectImage,
    openFilePicker,
    setRemoveBackground,
    processedImage,
    backgroundReady,
    isProcessingBackground,
    backgroundProgress,
    backgroundError,
    retryBackgroundRemoval,
  } = passport;

  const [faceBox, setFaceBox] = useState<FaceBoxLike | null>(null);
  const [faceStatus, setFaceStatus] = useState("");
  const [perspectiveOpen, setPerspectiveOpen] = useState(false);

  const ensureCutout = useCallback(() => setRemoveBackground(true), [setRemoveBackground]);
  const enhance = usePassportEnhance({
    image,
    cutout: processedImage,
    faceBox,
    ensureCutout,
  });

  const close = onClose ?? (() => router.push("/dashboard"));

  const handleCropSave = (cropped: string) => {
    setFaceBox(null);
    setImage(cropped);
    setCropImage(null);
    setCropOpen(false);
  };

  /** AI Face Centre from the full uploaded photo: face centred, headroom,
   *  shoulders visible — wider than the reference Photo Setter crop. */
  const autoCentreFace = async () => {
    const source = originalImage ?? image;
    if (!source) return;
    try {
      setFaceStatus("Detecting face…");
      const found = await detectFaceBox(source);
      if (!found) {
        setFaceStatus("Face not found — use Crop Again and set the framing manually.");
        return;
      }
      const img = await loadImageEl(source);
      const rect = computeFaceFraming(found.box, found.imgW, found.imgH, 35 / 45);
      const canvas = document.createElement("canvas");
      canvas.width = rect.w;
      canvas.height = rect.h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas is not available.");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
      setFaceBox({
        x: found.box.x - rect.x,
        y: found.box.y - rect.y,
        width: found.box.width,
        height: found.box.height,
      });
      setImage(canvas.toDataURL("image/png"));
      setFaceStatus("✓ Face centred with AI — headroom and shoulders kept. Drag/zoom in Crop settings to adjust.");
    } catch {
      setFaceStatus("AI Face Centre could not run — check internet for the first model download, or crop manually.");
    }
  };

  const handlePerspectiveDone = (straightened: string) => {
    setPerspectiveOpen(false);
    setOriginalImage(straightened);
    setFaceBox(null);
    setImage(straightened);
    setFaceStatus("Photo straightened. Now use AI Face Centre or Crop Again to frame it.");
  };

  return (
    <main className={standalone ? "h-full min-h-0 w-full overflow-x-hidden overflow-y-auto bg-slate-50 p-2 sm:p-3" : "min-h-[100dvh] w-full overflow-x-hidden bg-slate-50 px-3 py-4 sm:px-5 sm:py-6"}>
      <div className={standalone ? "mx-auto w-full max-w-none" : "mx-auto w-full max-w-7xl"}>
        {!standalone && <header className="premium-enter mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-gradient-to-r from-indigo-600 via-teal-600 to-amber-500 px-4 py-3 text-white shadow-[0_14px_32px_rgba(79,70,229,0.18)] sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="premium-tilt flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20"><Camera size={20}/></span>
            <div className="min-w-0"><h1 className="truncate text-lg font-black sm:text-xl">Passport Photo Creator</h1><p className="text-xs text-indigo-50/90">Face centre, background, dress colour and print sheets</p></div>
          </div>
          <button type="button" onClick={close} aria-label="Close Passport Photo Creator" className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 transition hover:-translate-y-0.5 hover:bg-white/20"><X size={19}/></button>
        </header>}

        <input ref={fileInputRef} hidden type="file" accept="image/*" onChange={handleSelectImage}/>

        <PassportPhotoEnhancements
          image={enhance.enhancedImage ?? image}
          backgroundColor={enhance.bgMode === "colour" ? enhance.bgColour : "#ffffff"}
          transparentBackground={enhance.bgMode === "transparent"}
          sourceSize={enhance.enhancedSize}
          upscaleOn={enhance.upscale}
          onEnableUpscale={() => enhance.setUpscale(true)}
          onChoosePhoto={openFilePicker}
          onCropAgain={() => {
            const source = originalImage ?? image;
            if (source) {
              setCropImage(source);
              setCropOpen(true);
            } else {
              openFilePicker();
            }
          }}
          enhancePanel={
            <PassportEnhancePanel
              hasPhoto={Boolean(image)}
              enhance={enhance}
              faceStatus={faceStatus}
              onFaceCentre={() => void autoCentreFace()}
              onPerspective={() => setPerspectiveOpen(true)}
              bgProcessing={isProcessingBackground}
              bgProgress={backgroundProgress?.percent ?? null}
              bgError={backgroundError}
              onBgRetry={retryBackgroundRemoval}
              bgReady={backgroundReady}
            />
          }
        />
      </div>

      <RectCropDialog
        targetAspect={35 / 45}
        open={cropOpen}
        image={cropImage}
        onCancel={() => { setCropOpen(false); setCropImage(null); }}
        onDone={handleCropSave}
      />
      <PerspectiveDialog
        open={perspectiveOpen}
        image={originalImage ?? image}
        onCancel={() => setPerspectiveOpen(false)}
        onDone={handlePerspectiveDone}
      />
    </main>
  );
}
