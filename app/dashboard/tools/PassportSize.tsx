"use client";

import { useRouter } from "next/navigation";
import { Camera, Upload, X } from "lucide-react";
import { usePassportSize } from "../hooks/usePassportSize";
import RectCropDialog from "../components/RectCropDialog";
import PassportPhotoEnhancements from "./PassportPhotoEnhancements";

export default function PassportSize({ onClose, standalone = false }: { onClose?: () => void; standalone?: boolean }) {
  const router = useRouter();
  const {
    fileInputRef,
    image,
    cropOpen,
    setCropOpen,
    cropImage,
    setCropImage,
    setImage,
    handleSelectImage,
    openFilePicker,
  } = usePassportSize();

  const close = onClose ?? (() => router.push("/dashboard"));
  const handleCropSave = (cropped: string) => {
    setImage(cropped);
    setCropImage(null);
    setCropOpen(false);
  };

  return (
    <main className={standalone ? "h-full min-h-0 w-full overflow-x-hidden overflow-y-auto bg-slate-50 p-2 sm:p-3" : "min-h-[100dvh] w-full overflow-x-hidden bg-slate-50 px-3 py-4 sm:px-5 sm:py-6"}>
      <div className={standalone ? "mx-auto w-full max-w-none" : "mx-auto w-full max-w-7xl"}>
        {!standalone && <header className="premium-enter mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-gradient-to-r from-indigo-600 via-teal-600 to-amber-500 px-4 py-3 text-white shadow-[0_14px_32px_rgba(79,70,229,0.18)] sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="premium-tilt flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20"><Camera size={20}/></span>
            <div className="min-w-0"><h1 className="truncate text-lg font-black sm:text-xl">Passport Photo Creator</h1><p className="text-xs text-indigo-50/90">Advanced photo editing and print studio</p></div>
          </div>
          <button type="button" onClick={close} aria-label="Close Passport Photo Creator" className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 transition hover:-translate-y-0.5 hover:bg-white/20"><X size={19}/></button>
        </header>}

        <input ref={fileInputRef} hidden type="file" accept="image/*" onChange={handleSelectImage}/>
        <PassportPhotoEnhancements
          image={image}
          onChoosePhoto={openFilePicker}
          onCropAgain={() => {
            if (image) {
              setCropImage(image);
              setCropOpen(true);
            } else {
              openFilePicker();
            }
          }}
        />
      </div>

      <RectCropDialog
        targetAspect={35 / 45}
        open={cropOpen}
        image={cropImage}
        onCancel={() => { setCropOpen(false); setCropImage(null); }}
        onDone={handleCropSave}
      />
    </main>
  );
}
