"use client";

/* Photo / Signature creator: upload + crop + adjust, exactly the
   reference form. Signature = customer WhatsApp photo, background
   removed to black greyscale ink only. Photo background -> white
   by default. */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  X, RotateCw, FlipHorizontal2, FlipVertical2,
  RefreshCcw, Check, ImagePlus, Loader2, Wand2,
} from "lucide-react";
import styles from "./pdf-signer.module.css";
import {
  type PreparedItem, type CropState, type InkOptions, type PhotoAdjust,
  uid, loadImage, fileToDataUrl, transformedCanvas, cropToDataUrl,
  processInkDetailed, adjustPhoto, whitenPhotoBackground, type InkBackground,
} from "./signerCore";

const SIGN_ASPECTS: { label: string; value: number | null }[] = [
  { label: "Free Size", value: null },
  { label: "3:1", value: 3 },
  { label: "2:1", value: 2 },
  { label: "4:1", value: 4 },
];
const PHOTO_ASPECTS: { label: string; value: number | null }[] = [
  { label: "Free Size", value: null },
  { label: "3.5 × 4.5 cm (Passport)", value: 3.5 / 4.5 },
  { label: "1:1", value: 1 },
  { label: "3:4", value: 3 / 4 },
  { label: "4:3", value: 4 / 3 },
];
const BG_SWATCHES = ["#ffffff", "#dbeafe", "#bfdbfe", "#f3f4f6", "#fef3c7", "#dcfce7"];

function fitCrop(imgAspect: number, targetAspect: number | null): CropState {
  // Largest centred crop (fractions) matching target aspect.
  if (!targetAspect) return { x: 0.08, y: 0.08, w: 0.84, h: 0.84, rotate: 0, flipX: false, flipY: false };
  let w = 0.92;
  let h = (w * imgAspect) / targetAspect; // fraction of height
  if (h > 0.92) { h = 0.92; w = (h * targetAspect) / imgAspect; }
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h, rotate: 0, flipX: false, flipY: false };
}

export default function CreatorModal({
  kind,
  onDone,
  onClose,
}: {
  kind: "photo" | "sign";
  onDone: (item: PreparedItem) => void;
  onClose: () => void;
}) {
  const isSign = kind === "sign";
  const [step, setStep] = useState<"choose" | "crop" | "adjust">("choose");
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [displayUrl, setDisplayUrl] = useState("");
  const [crop, setCrop] = useState<CropState>({ x: 0.08, y: 0.08, w: 0.84, h: 0.84, rotate: 0, flipX: false, flipY: false });
  // Free Size default for both (Irfan, 2026-12-30); passport/3:1 etc.
  // remain one tap away as presets.
  const [aspect, setAspect] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [croppedUrl, setCroppedUrl] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ mode: string; startX: number; startY: number; orig: CropState } | null>(null);

  const [ink, setInk] = useState<InkOptions>({ strength: 70, removeBg: 65, darken: 30 });
  const [inkBg, setInkBg] = useState<InkBackground | null>(null);
  const [adj, setAdj] = useState<PhotoAdjust>({ brightness: 0, contrast: 0, saturation: 0, bgColour: "#ffffff" });
  const [whiteBg, setWhiteBg] = useState(true); // white background ON by default
  const [bgNote, setBgNote] = useState("");
  const autoWhiteTriedRef = useRef(false);
  const bgRunRef = useRef(0);
  const [bgStrength, setBgStrength] = useState(70);
  const [cutoutUrl, setCutoutUrl] = useState("");


  const transformedAspect = useCallback(() => {
    if (!img) return 1;
    const swap = crop.rotate % 180 !== 0;
    return swap ? img.naturalHeight / img.naturalWidth : img.naturalWidth / img.naturalHeight;
  }, [img, crop.rotate]);

  useEffect(() => {
    if (!img) return;
    const c = transformedCanvas(img, crop.rotate, crop.flipX, crop.flipY);
    setDisplayUrl(c.toDataURL("image/png"));
  }, [img, crop.rotate, crop.flipX, crop.flipY]);

  const pickFile = async (file: File) => {
    setError("");
    try {
      const url = await fileToDataUrl(file);
      const image = await loadImage(url);
      setImg(image);
      const a = image.naturalWidth / image.naturalHeight;
      setCrop(fitCrop(a, aspect));
      setCutoutUrl("");
      setStep("crop");
    } catch {
      setError("ആ image വായിക്കാൻ കഴിഞ്ഞില്ല. JPG/PNG image തിരഞ്ഞെടുക്കൂ.");
    }
  };

  const applyAspect = (value: number | null) => {
    setAspect(value);
    setCrop((c) => ({ ...fitCrop(transformedAspect(), value), rotate: c.rotate, flipX: c.flipX, flipY: c.flipY }));
  };

  const onStagePointer = (mode: string) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { mode, startX: e.clientX, startY: e.clientY, orig: { ...crop } };
  };
  const onStageMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;
    const rect = stage.getBoundingClientRect();
    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    const o = drag.orig;
    const imgA = transformedAspect();
    if (drag.mode === "move") {
      setCrop({
        ...o,
        x: Math.min(Math.max(o.x + dx, 0), 1 - o.w),
        y: Math.min(Math.max(o.y + dy, 0), 1 - o.h),
      });
    } else {
      // corner resize; aspect locked when a preset is chosen
      let w = o.w + (drag.mode.includes("e") ? dx : -dx);
      let h = o.h + (drag.mode.includes("s") ? dy : -dy);
      w = Math.max(0.05, w);
      h = Math.max(0.05, h);
      if (aspect) h = (w * imgA) / aspect;
      let x = drag.mode.includes("w") ? o.x + o.w - w : o.x;
      let y = drag.mode.includes("n") ? o.y + o.h - h : o.y;
      x = Math.max(0, x); y = Math.max(0, y);
      w = Math.min(w, 1 - x); h = Math.min(h, 1 - y);
      if (aspect) { h = (w * imgA) / aspect; if (y + h > 1) { h = 1 - y; w = (h * aspect) / imgA; } }
      setCrop({ ...o, x, y, w, h });
    }
  };

  const toAdjust = () => {
    if (!img) return;
    const { dataUrl } = cropToDataUrl(img, crop);
    setCroppedUrl(dataUrl);
    setCutoutUrl("");
    autoWhiteTriedRef.current = false;
    setStep("adjust");
  };

  // Live adjust preview
  useEffect(() => {
    if (step !== "adjust" || !croppedUrl) return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      try {
        if (isSign) {
          const r = await processInkDetailed(croppedUrl, ink);
          if (!cancelled) { setPreviewUrl(r.dataUrl); setInkBg(r.background); }
        } else {
          const out = await adjustPhoto(whiteBg && cutoutUrl ? cutoutUrl : croppedUrl, adj);
          if (!cancelled) setPreviewUrl(out);
        }
      } catch { /* keep previous preview */ }
    }, 120);
    return () => { cancelled = true; window.clearTimeout(t); };
  }, [step, croppedUrl, cutoutUrl, ink, adj, isSign, whiteBg]);

  const makeBgWhite = useCallback(async () => {
    if (!croppedUrl) return;
    const run = ++bgRunRef.current;
    setBusy(true);
    setBgNote("");
    try {
      const { removeBackground } = await import("@imgly/background-removal");
      const blob = await (await fetch(croppedUrl)).blob();
      const cut = await removeBackground(blob, {
        progress: () => {},
      } as never);
      const url = URL.createObjectURL(cut as Blob);
      const image = await loadImage(url);
      const c = document.createElement("canvas");
      c.width = image.naturalWidth;
      c.height = image.naturalHeight;
      const ctx = c.getContext("2d")!;
      // bgStrength fades the cut-out edge alpha for a softer join.
      ctx.globalAlpha = 0.55 + (bgStrength / 100) * 0.45;
      ctx.drawImage(image, 0, 0);
      setCutoutUrl(c.toDataURL("image/png"));
      setAdj((a) => ({ ...a, bgColour: a.bgColour || "#ffffff" }));
      setBgNote("AI background removal കഴിഞ്ഞു — background white ആക്കി.");
    } catch {
      // AI model could not run (offline / download failed): fall
      // back to simple uniform-background removal so a blue studio
      // backdrop still becomes white.
      try {
        const out = await whitenPhotoBackground(croppedUrl, bgStrength);
        setCutoutUrl(out);
        setAdj((a) => ({ ...a, bgColour: "#ffffff" }));
        setBgNote("AI model load ആയില്ല, simple background removal ഉപയോഗിച്ചു — background white ആക്കി. Result check ചെയ്യൂ.");
      } catch {
        setError("Background white ആക്കാൻ കഴിഞ്ഞില്ല. Internet ഉണ്ടോ എന്ന് നോക്കി വീണ്ടും ശ്രമിക്കൂ, അല്ലെങ്കിൽ toggle OFF ചെയ്ത് അതില്ലാതെ തുടരാം.");
      }
    } finally {
      // Only the latest run clears busy: toggling OFF mid-download
      // frees the UI immediately instead of sticking on "processing".
      if (bgRunRef.current === run) setBusy(false);
    }
  }, [croppedUrl, bgStrength]);

  // White background is ON by default: run it as soon as the photo
  // adjust step opens (UTI especially needs a white background).
  useEffect(() => {
    if (!isSign && step === "adjust" && croppedUrl && whiteBg && !cutoutUrl && !autoWhiteTriedRef.current) {
      autoWhiteTriedRef.current = true;
      void makeBgWhite();
    }
  }, [isSign, step, croppedUrl, whiteBg, cutoutUrl, makeBgWhite]);

  const finishPrepared = async (dataUrl: string, label: string) => {
    const image = await loadImage(dataUrl);
    onDone({
      id: uid(kind),
      kind,
      label,
      dataUrl,
      aspect: image.naturalWidth / Math.max(image.naturalHeight, 1),
    });
  };

  const aspects = isSign ? SIGN_ASPECTS : PHOTO_ASPECTS;
  const imgAspect = Math.max(transformedAspect(), 0.05);
  // Whole photo always visible: stage fits modal width AND the
  // screen-height budget left after header/chips/controls/footer
  // (~340px), with dvh divided by the screen-fit zoom so centre
  // screens (1366, zoom 0.8) get the real height. No scrolling at
  // any zoom — zoom enlarges only up to the fit cap.
  const stageWidth = `min(${Math.round(620 * zoom)}px, 100%, calc((100dvh / var(--screen-fit, 1) - 340px) * ${imgAspect.toFixed(4)}))`;

  return (
    <div className={styles.modalBack} role="dialog" aria-modal="true" aria-label={isSign ? "Add signature" : "Add photo"}>
      <div className={styles.modal}>
        <div className={styles.modalHead}>
          <h3>{isSign ? "✍️ Signature ചേർക്കൂ" : "🖼️ Photo ചേർക്കൂ"}</h3>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close"><X size={17} /></button>
        </div>

        {error && <p className={styles.error}>{error}</p>}

        {step === "choose" && (
          <>
            <p className={styles.muted}>
              {isSign
                ? "Customer WhatsApp-ൽ അയച്ച signature photo upload ചെയ്യൂ. Background (വെള്ള / grey / കറുപ്പ്) നീക്കി black ink മാത്രം എടുക്കും."
                : "Customer-ന്റെ photo upload ചെയ്യൂ. Crop ചെയ്താൽ background white ആക്കും (blue background ആയാലും)."}
            </p>
            <div
              className={styles.dropzone}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void pickFile(f); }}
            >
              <ImagePlus size={36} />
              <h3>{isSign ? "Signature image തിരഞ്ഞെടുക്കൂ" : "Photo തിരഞ്ഞെടുക്കൂ"}</h3>
              <p className={styles.muted}>Click ചെയ്യുക അല്ലെങ്കിൽ image ഇവിടെ drop ചെയ്യുക (JPG / PNG / WEBP)</p>
            </div>
          </>
        )}

        {step === "crop" && img && (
          <div className={styles.cropStep}>
            <div className={styles.rowFlex} style={{ marginBottom: 10 }}>
              <span className={styles.label} style={{ margin: 0 }}>Crop shape</span>
              {aspects.map((a) => (
                <button key={a.label} type="button"
                  className={aspect === a.value ? styles.chipActive : styles.chip}
                  onClick={() => applyAspect(a.value)}>{a.label}</button>
              ))}
            </div>
            <div style={{ overflow: "hidden", flex: "1 1 auto", minHeight: 0, padding: 4, display: "grid", placeItems: "center" }}>
              <div ref={stageRef} className={styles.cropStage}
                data-testid="crop-stage"
                style={{ width: stageWidth, aspectRatio: String(imgAspect) }}
                onPointerMove={onStageMove}
                onPointerUp={() => { dragRef.current = null; }}>
                {displayUrl && <img src={displayUrl} alt="Crop preview" draggable={false} />}
                <div className={styles.cropBox}
                  style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }}
                  onPointerDown={onStagePointer("move")} />
                {(["nw", "ne", "sw", "se"] as const).map((corner) => (
                  <div key={corner} className={styles.cropHandle}
                    style={{
                      left: `${(corner.includes("w") ? crop.x : crop.x + crop.w) * 100}%`,
                      top: `${(corner.includes("n") ? crop.y : crop.y + crop.h) * 100}%`,
                      cursor: corner === "nw" || corner === "se" ? "nwse-resize" : "nesw-resize",
                    }}
                    onPointerDown={onStagePointer(corner)} />
                ))}
              </div>
            </div>
            <div className={styles.rowFlex} style={{ marginTop: 12 }}>
              <button type="button" className={styles.btn} onClick={() => setCrop((c) => ({ ...fitCrop(transformedAspect(), aspect), rotate: (c.rotate + 90) % 360, flipX: c.flipX, flipY: c.flipY }))}>
                <RotateCw size={15} /> Rotate
              </button>
              <button type="button" className={styles.btn} onClick={() => setCrop((c) => ({ ...c, flipX: !c.flipX }))}>
                <FlipHorizontal2 size={15} /> Flip ↔
              </button>
              <button type="button" className={styles.btn} onClick={() => setCrop((c) => ({ ...c, flipY: !c.flipY }))}>
                <FlipVertical2 size={15} /> Flip ↕
              </button>
              <span className={styles.label} style={{ margin: 0 }}>Zoom</span>
              <input type="range" min={0.5} max={2.2} step={0.1} value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))} className={styles.range} style={{ width: 130 }} aria-label="Crop zoom" />
              <button type="button" className={styles.btn} onClick={() => { setZoom(1); applyAspect(aspect); }}>
                <RefreshCcw size={15} /> Reset
              </button>
            </div>
            <p className={styles.muted}>Box drag ചെയ്ത് നീക്കാം, മൂലകൾ വലിച്ച് size മാറ്റാം.</p>
            <div className={`${styles.rowFlex} ${styles.modalFooter}`}>
              <button type="button" className={styles.btn} onClick={() => setStep("choose")}>Back</button>
              <button type="button" className={styles.btnPrimary} onClick={toAdjust}><Check size={16} /> Crop &amp; adjust</button>
            </div>
          </div>
        )}

        {step === "adjust" && (
          <div className={styles.grid2}>
            <div>
              <span className={styles.label}>Before (original)</span>
              <div className={styles.previewBox} style={{ background: "#fff" }}>
                {croppedUrl ? <img src={croppedUrl} alt="Original before background removal" /> : <p className={styles.muted}>…</p>}
              </div>
              <span className={styles.label} style={{ marginTop: 12 }}>After {isSign ? "(black ink only)" : "(white background)"}</span>
              <div className={styles.previewBox} style={{ background: "#fff" }}>
                {previewUrl ? <img src={previewUrl} alt="After background removal preview" /> : <p className={styles.muted}>Preparing…</p>}
              </div>
              {isSign && inkBg && (
                <p className={styles.muted} style={{ marginTop: 8 }}>
                  {inkBg === "dark"
                    ? "⚫ Dark/black background കണ്ടു — background നീക്കി ink മാത്രം black ആക്കി."
                    : inkBg === "shadow"
                      ? "🌗 Shadow/grey background കണ്ടു — background നീക്കി ink മാത്രം black ആക്കി."
                      : "⚪ Light background — background നീക്കി ink മാത്രം black ആക്കി."}
                </p>
              )}
              {!isSign && bgNote && <p className={styles.muted} style={{ marginTop: 8 }}>{bgNote}</p>}
            </div>
            <div>
              {isSign ? (
                <>
                  <div className={styles.sliderRow}><span>Ink strength</span>
                    <input type="range" min={0} max={100} value={ink.strength} className={styles.range} aria-label="Ink strength"
                      onChange={(e) => setInk({ ...ink, strength: Number(e.target.value) })} /><output>{ink.strength}</output></div>
                  <div className={styles.sliderRow}><span>Remove background</span>
                    <input type="range" min={0} max={100} value={ink.removeBg} className={styles.range} aria-label="Remove background"
                      onChange={(e) => setInk({ ...ink, removeBg: Number(e.target.value) })} /><output>{ink.removeBg}</output></div>
                  <div className={styles.sliderRow}><span>Darken ink</span>
                    <input type="range" min={0} max={100} value={ink.darken} className={styles.range} aria-label="Darken ink"
                      onChange={(e) => setInk({ ...ink, darken: Number(e.target.value) })} /><output>{ink.darken}</output></div>
                  <p className={styles.muted}>Signature എപ്പോഴും <strong>black</strong> ആയിട്ടാണ് വരിക — blue pen കൊണ്ട് ഒപ്പിട്ടാലും black greyscale ആകും. Background മുഴുവൻ transparent ആകും, ink lines മാത്രം നിലനിൽക്കും.</p>
                </>
              ) : (
                <>
                  <button type="button" role="switch" aria-checked={whiteBg}
                    className={whiteBg ? styles.chipActive : styles.chip}
                    style={{ width: "100%", padding: "13px 16px", fontSize: 14.5, marginBottom: 12 }}
                    data-testid="white-bg-toggle"
                    onClick={() => {
                      const next = !whiteBg;
                      setWhiteBg(next);
                      if (!next) {
                        // OFF must work instantly even while the AI
                        // model is still downloading: cancel the run's
                        // claim on the UI, preview falls back to the
                        // original photo, Use photo re-enables.
                        bgRunRef.current++;
                        setBusy(false);
                        setError("");
                      } else if (!cutoutUrl) {
                        autoWhiteTriedRef.current = true;
                        void makeBgWhite();
                      }
                    }}>
                    <Wand2 size={16} style={{ verticalAlign: -3 }} /> Make background white: {whiteBg ? "ON" : "OFF"}
                  </button>
                  <p className={styles.muted} style={{ marginTop: 0 }}>Blue / മറ്റ് colour background ഉള്ള photo ആയാലും white background ആക്കും. വേണ്ടെങ്കിൽ OFF ചെയ്യൂ.</p>
                  <div className={styles.sliderRow}><span>Brightness</span>
                    <input type="range" min={-50} max={50} value={adj.brightness} className={styles.range} aria-label="Brightness"
                      onChange={(e) => setAdj({ ...adj, brightness: Number(e.target.value) })} /><output>{adj.brightness}</output></div>
                  <div className={styles.sliderRow}><span>Contrast</span>
                    <input type="range" min={-50} max={50} value={adj.contrast} className={styles.range} aria-label="Contrast"
                      onChange={(e) => setAdj({ ...adj, contrast: Number(e.target.value) })} /><output>{adj.contrast}</output></div>
                  <div className={styles.sliderRow}><span>Saturation</span>
                    <input type="range" min={-50} max={50} value={adj.saturation} className={styles.range} aria-label="Saturation"
                      onChange={(e) => setAdj({ ...adj, saturation: Number(e.target.value) })} /><output>{adj.saturation}</output></div>
                  <button type="button" className={styles.btn} disabled={busy && whiteBg} onClick={() => { setWhiteBg(true); void makeBgWhite(); }}>
                    {busy ? <Loader2 size={15} /> : <Wand2 size={15} />}
                    {busy ? "Background നീക്കുന്നു… (ആദ്യതവണ model download ~95 MB)" : cutoutUrl ? "Background വീണ്ടും white ആക്കൂ" : "Make background white"}
                  </button>
                  <div className={styles.sliderRow} style={{ marginTop: 10 }}><span>Background strength</span>
                    <input type="range" min={0} max={100} value={bgStrength} className={styles.range} aria-label="Background strength"
                      onChange={(e) => setBgStrength(Number(e.target.value))}
                      onPointerUp={() => { if (whiteBg && bgNote.includes("simple")) void makeBgWhite(); }} /><output>{bgStrength}</output></div>
                  <span className={styles.label}>Background colour</span>
                  <div className={styles.swatchRow}>
                    {BG_SWATCHES.map((c) => (
                      <button key={c} type="button" aria-label={`Background ${c}`} title={c}
                        className={`${styles.swatch} ${adj.bgColour === c ? styles.swatchActive : ""}`}
                        style={{ background: c }} onClick={() => setAdj({ ...adj, bgColour: c })} />
                    ))}
                    <button type="button" className={adj.bgColour === null ? styles.chipActive : styles.chip}
                      onClick={() => setAdj({ ...adj, bgColour: null })}>None</button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
        {step === "adjust" && (
          <div className={`${styles.rowFlex} ${styles.modalFooter}`}>
            <button type="button" className={styles.btn} onClick={() => setStep("crop")}>Back</button>
            <button type="button" className={styles.btnPrimary} data-testid="use-photo"
              disabled={!previewUrl || (whiteBg && busy)}
              onClick={() => void finishPrepared(previewUrl, isSign ? "Uploaded signature" : "Photo")}>
              <Check size={16} /> {isSign ? "Use signature" : "Use photo"}
            </button>
          </div>
        )}

        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickFile(f); e.target.value = ""; }} />
      </div>
    </div>
  );
}
