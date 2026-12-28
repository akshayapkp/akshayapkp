"use client";

import { useRouter } from "next/navigation";
import { AlertCircle, Camera, CheckCircle2, Loader2, Sparkles, X } from "lucide-react";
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
    removeBackground,
    setRemoveBackground,
    effectiveImage,
    backgroundReady,
    isProcessingBackground,
    backgroundProgress,
    backgroundError,
    retryBackgroundRemoval,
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

        {/* Background removal (approved demo): in-browser @imgly model via
            usePassportSize; the transparent result is passed to
            PassportPhotoEnhancements, which fills the photo frame with the
            chosen background colour (White/Light Blue/Grey/Cream/custom)
            while the sheet paper stays white. Toggle OFF restores the
            original photo instantly. */}
        <div className="mb-4 rounded-2xl border border-rose-100 bg-gradient-to-br from-rose-50/80 to-fuchsia-50/60 p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-rose-600 to-fuchsia-600 text-white shadow-md shadow-rose-500/25">
                <Sparkles size={16} />
              </span>
              <div>
                <p className="text-sm font-black leading-tight text-slate-800">Remove Background</p>
                <p className="text-[11px] font-semibold leading-tight text-slate-500">പിന്നിലെ background മാറ്റി white/blue ആക്കാം</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={removeBackground}
              aria-label="Remove Background"
              onClick={() => setRemoveBackground(!removeBackground)}
              className={`relative h-7 w-12 shrink-0 rounded-full shadow-inner transition-colors duration-200 ${removeBackground ? "bg-gradient-to-r from-rose-600 to-fuchsia-600" : "bg-slate-300"}`}
            >
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all duration-200 ${removeBackground ? "left-6" : "left-1"}`} />
            </button>
          </div>
          <div className="mt-3 text-[11px] font-semibold leading-5 text-slate-500">
            {isProcessingBackground ? (
              <p className="flex items-center gap-2 text-rose-700">
                <Loader2 size={14} className="animate-spin" />
                Background remove ചെയ്യുന്നു…{backgroundProgress ? ` (${backgroundProgress.percent}%)` : ""}
              </p>
            ) : backgroundError ? (
              <div className="rounded-xl bg-red-50 p-3 text-red-700">
                <p className="flex items-start gap-2"><AlertCircle size={14} className="mt-0.5 shrink-0" />{backgroundError}</p>
                <button type="button" onClick={retryBackgroundRemoval} className="mt-2 rounded-lg bg-red-600 px-3 py-1.5 text-[11px] font-black text-white transition hover:bg-red-700">വീണ്ടും try ചെയ്യൂ</button>
              </div>
            ) : backgroundReady ? (
              <p className="flex items-center gap-2 text-emerald-700"><CheckCircle2 size={14} />Background removed — താഴെ colour തിരഞ്ഞെടുക്കാം, download ready.</p>
            ) : removeBackground && !image ? (
              <p>Photo choose ചെയ്ത് crop ചെയ്താൽ background automatically remove ആകും.</p>
            ) : (
              <p>ON ചെയ്താൽ photo-യുടെ പിന്നിലെ background മാറി തിരഞ്ഞെടുത്ത colour വരും. Photo ഈ computer-ൽ തന്നെ process ചെയ്യും, പുറത്തേക്ക് പോകില്ല.</p>
            )}
          </div>
        </div>
        <PassportPhotoEnhancements
          image={effectiveImage}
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
