"use client";

/* Photo / Signature creator: upload + crop + adjust (reference form),
   plus draw pad and typed signature (our improvements). */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  X, Upload, PenLine, Type, RotateCw, FlipHorizontal2, FlipVertical2,
  RefreshCcw, Check, Eraser, Undo2, ImagePlus, Loader2, Wand2,
} from "lucide-react";
import styles from "./pdf-signer.module.css";
import {
  type PreparedItem, type CropState, type InkOptions, type PhotoAdjust,
  uid, loadImage, fileToDataUrl, transformedCanvas, cropToDataUrl,
  processInk, adjustPhoto, typedSignature, trimTransparent, SIGN_FONTS,
} from "./signerCore";

const SIGN_ASPECTS: { label: string; value: number | null }[] = [
  { label: "Free", value: null },
  { label: "3:1", value: 3 },
  { label: "2:1", value: 2 },
  { label: "4:1", value: 4 },
];
const PHOTO_ASPECTS: { label: string; value: number | null }[] = [
  { label: "3.5 × 4.5 cm (Passport)", value: 3.5 / 4.5 },
  { label: "Free", value: null },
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
  const [method, setMethod] = useState<"upload" | "draw" | "type">("upload");
  const [step, setStep] = useState<"choose" | "crop" | "adjust">("choose");
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [displayUrl, setDisplayUrl] = useState("");
  const [crop, setCrop] = useState<CropState>({ x: 0.08, y: 0.08, w: 0.84, h: 0.84, rotate: 0, flipX: false, flipY: false });
  const [aspect, setAspect] = useState<number | null>(isSign ? 3 : 3.5 / 4.5);
  const [zoom, setZoom] = useState(1);
  const [croppedUrl, setCroppedUrl] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ mode: string; startX: number; startY: number; orig: CropState } | null>(null);

  const [ink, setInk] = useState<InkOptions>({ strength: 70, removeBg: 65, darken: 30, colour: "darkblue" });
  const [adj, setAdj] = useState<PhotoAdjust>({ brightness: 0, contrast: 0, saturation: 0, bgColour: null });
  const [bgStrength, setBgStrength] = useState(70);
  const [cutoutUrl, setCutoutUrl] = useState("");

  // Draw pad
  const drawRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<{ colour: string; width: number; points: { x: number; y: number }[] }[]>([]);
  const drawingRef = useRef(false);
  const [penColour, setPenColour] = useState("#0a1c6e");
  const [penWidth, setPenWidth] = useState(3.5);
  const [hasDrawing, setHasDrawing] = useState(false);

  // Typed signature
  const [typedText, setTypedText] = useState("");
  const [typedFont, setTypedFont] = useState(0);
  const [typedColour, setTypedColour] = useState("#0a1c6e");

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
    setStep("adjust");
  };

  // Live adjust preview
  useEffect(() => {
    if (step !== "adjust" || !croppedUrl) return;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      try {
        const out = isSign
          ? await processInk(croppedUrl, ink)
          : await adjustPhoto(cutoutUrl || croppedUrl, adj);
        if (!cancelled) setPreviewUrl(out);
      } catch { /* keep previous preview */ }
    }, 120);
    return () => { cancelled = true; window.clearTimeout(t); };
  }, [step, croppedUrl, cutoutUrl, ink, adj, isSign]);

  const makeBgWhite = async () => {
    setBusy(true);
    setError("");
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
    } catch {
      setError("Background removal ഇപ്പോൾ നടന്നില്ല. Internet ഉണ്ടോ എന്ന് നോക്കി വീണ്ടും ശ്രമിക്കൂ, അല്ലെങ്കിൽ അതില്ലാതെ തുടരാം.");
    } finally {
      setBusy(false);
    }
  };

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

  /* ---- draw pad ---- */
  const redrawPad = useCallback(() => {
    const canvas = drawRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const s of strokesRef.current) {
      ctx.strokeStyle = s.colour;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      s.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }
  }, []);

  useEffect(() => {
    if (method === "draw" && step === "choose") {
      const canvas = drawRef.current;
      if (canvas && canvas.width !== 900) { canvas.width = 900; canvas.height = 360; }
      redrawPad();
    }
  }, [method, step, redrawPad]);

  const padPoint = (e: React.PointerEvent) => {
    const canvas = drawRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const aspects = isSign ? SIGN_ASPECTS : PHOTO_ASPECTS;
  const stageW = Math.round(620 * zoom);
  const stageH = Math.round(stageW / Math.max(transformedAspect(), 0.05));

  return (
    <div className={styles.modalBack} role="dialog" aria-modal="true" aria-label={isSign ? "Add signature" : "Add photo"}>
      <div className={styles.modal}>
        <div className={styles.modalHead}>
          <h3>{isSign ? "✍️ Signature ചേർക്കൂ" : "🖼️ Photo ചേർക്കൂ"}</h3>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close"><X size={17} /></button>
        </div>

        {isSign && step === "choose" && (
          <div className={styles.tabs} role="tablist" aria-label="Signature method">
            <button type="button" className={method === "upload" ? styles.chipActive : styles.chip} onClick={() => setMethod("upload")}><Upload size={14} /> Upload image</button>
            <button type="button" className={method === "draw" ? styles.chipActive : styles.chip} onClick={() => setMethod("draw")}><PenLine size={14} /> Draw</button>
            <button type="button" className={method === "type" ? styles.chipActive : styles.chip} onClick={() => setMethod("type")}><Type size={14} /> Type name</button>
          </div>
        )}

        {error && <p className={styles.error}>{error}</p>}

        {step === "choose" && method === "upload" && (
          <>
            <p className={styles.muted}>
              {isSign
                ? "വെള്ള പേപ്പറിൽ ഒപ്പിട്ട photo/scan upload ചെയ്യൂ. Background നീക്കി മഷി മാത്രം എടുക്കും."
                : "Customer-ന്റെ photo upload ചെയ്യൂ. Crop ചെയ്ത് background white ആക്കാം."}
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

        {step === "choose" && method === "draw" && (
          <>
            <p className={styles.muted}>താഴെയുള്ള box-ൽ mouse / വിരൽ കൊണ്ട് ഒപ്പിടൂ.</p>
            <canvas
              ref={drawRef}
              className={styles.drawPad}
              aria-label="Draw your signature"
              onPointerDown={(e) => {
                (e.target as HTMLElement).setPointerCapture(e.pointerId);
                drawingRef.current = true;
                strokesRef.current.push({ colour: penColour, width: penWidth * 2.2, points: [padPoint(e)] });
                setHasDrawing(true);
                redrawPad();
              }}
              onPointerMove={(e) => {
                if (!drawingRef.current) return;
                strokesRef.current[strokesRef.current.length - 1]?.points.push(padPoint(e));
                redrawPad();
              }}
              onPointerUp={() => { drawingRef.current = false; }}
            />
            <div className={styles.rowFlex} style={{ marginTop: 12 }}>
              <span className={styles.label} style={{ margin: 0 }}>Pen colour</span>
              {[{ c: "#0a1c6e", l: "Dark blue" }, { c: "#111111", l: "Black" }].map(({ c, l }) => (
                <button key={c} type="button" aria-label={l} title={l}
                  className={`${styles.swatch} ${penColour === c ? styles.swatchActive : ""}`}
                  style={{ background: c }} onClick={() => setPenColour(c)} />
              ))}
              <span className={styles.label} style={{ margin: 0 }}>Thickness</span>
              <input type="range" min={1.5} max={7} step={0.5} value={penWidth}
                onChange={(e) => setPenWidth(Number(e.target.value))} className={styles.range} style={{ width: 130 }} aria-label="Pen thickness" />
              <button type="button" className={styles.btn} disabled={!hasDrawing}
                onClick={() => { strokesRef.current.pop(); setHasDrawing(strokesRef.current.length > 0); redrawPad(); }}>
                <Undo2 size={15} /> Undo stroke
              </button>
              <button type="button" className={styles.btn} disabled={!hasDrawing}
                onClick={() => { strokesRef.current = []; setHasDrawing(false); redrawPad(); }}>
                <Eraser size={15} /> Clear
              </button>
            </div>
            <div className={styles.rowFlex} style={{ marginTop: 16, justifyContent: "flex-end" }}>
              <button type="button" className={styles.btn} onClick={onClose}>Cancel</button>
              <button type="button" className={styles.btnPrimary} disabled={!hasDrawing}
                onClick={() => { if (drawRef.current) void finishPrepared(trimTransparent(drawRef.current), "Drawn signature"); }}>
                <Check size={16} /> Use signature
              </button>
            </div>
          </>
        )}

        {step === "choose" && method === "type" && (
          <>
            <label className={styles.label} htmlFor="typed-sign">Name type ചെയ്യൂ</label>
            <input id="typed-sign" className={styles.input} style={{ width: "100%" }} value={typedText}
              onChange={(e) => setTypedText(e.target.value)} placeholder="e.g. Abdul Rahman" />
            <div className={styles.grid2} style={{ marginTop: 12 }}>
              <div>
                <label className={styles.label} htmlFor="typed-font">Handwriting style</label>
                <select id="typed-font" className={styles.select} style={{ width: "100%" }} value={typedFont}
                  onChange={(e) => setTypedFont(Number(e.target.value))}>
                  {SIGN_FONTS.map((f, i) => <option key={f.label} value={i}>{f.label}</option>)}
                </select>
              </div>
              <div>
                <span className={styles.label}>Ink colour</span>
                <div className={styles.swatchRow}>
                  {[{ c: "#0a1c6e", l: "Dark blue" }, { c: "#111111", l: "Black" }].map(({ c, l }) => (
                    <button key={c} type="button" aria-label={l} title={l}
                      className={`${styles.swatch} ${typedColour === c ? styles.swatchActive : ""}`}
                      style={{ background: c }} onClick={() => setTypedColour(c)} />
                  ))}
                </div>
              </div>
            </div>
            <div className={styles.previewBox} style={{ marginTop: 14 }}>
              {typedText.trim()
                ? <img src={typedSignature(typedText.trim(), SIGN_FONTS[typedFont].stack, typedColour).dataUrl} alt="Typed signature preview" />
                : <p className={styles.muted}>Preview ഇവിടെ കാണും</p>}
            </div>
            <div className={styles.rowFlex} style={{ marginTop: 16, justifyContent: "flex-end" }}>
              <button type="button" className={styles.btn} onClick={onClose}>Cancel</button>
              <button type="button" className={styles.btnPrimary} disabled={!typedText.trim()}
                onClick={() => void finishPrepared(
                  typedSignature(typedText.trim(), SIGN_FONTS[typedFont].stack, typedColour).dataUrl,
                  `Typed: ${typedText.trim()}`
                )}>
                <Check size={16} /> Use signature
              </button>
            </div>
          </>
        )}

        {step === "crop" && img && (
          <>
            <div className={styles.rowFlex} style={{ marginBottom: 10 }}>
              <span className={styles.label} style={{ margin: 0 }}>Crop shape</span>
              {aspects.map((a) => (
                <button key={a.label} type="button"
                  className={aspect === a.value ? styles.chipActive : styles.chip}
                  onClick={() => applyAspect(a.value)}>{a.label}</button>
              ))}
            </div>
            <div style={{ overflow: "auto", maxHeight: "52vh", padding: 4 }}>
              <div ref={stageRef} className={styles.cropStage}
                style={{ width: stageW, height: stageH }}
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
              <input type="range" min={0.6} max={2.2} step={0.1} value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))} className={styles.range} style={{ width: 130 }} aria-label="Crop zoom" />
              <button type="button" className={styles.btn} onClick={() => { setZoom(1); applyAspect(aspect); }}>
                <RefreshCcw size={15} /> Reset
              </button>
            </div>
            <p className={styles.muted}>Box drag ചെയ്ത് നീക്കാം, മൂലകൾ വലിച്ച് size മാറ്റാം.</p>
            <div className={styles.rowFlex} style={{ justifyContent: "flex-end" }}>
              <button type="button" className={styles.btn} onClick={() => setStep("choose")}>Back</button>
              <button type="button" className={styles.btnPrimary} onClick={toAdjust}><Check size={16} /> Crop &amp; adjust</button>
            </div>
          </>
        )}

        {step === "adjust" && (
          <div className={styles.grid2}>
            <div>
              <span className={styles.label}>Preview</span>
              <div className={styles.previewBox}>
                {previewUrl ? <img src={previewUrl} alt="Adjusted preview" /> : <p className={styles.muted}>Preparing…</p>}
              </div>
            </div>
            <div>
              {isSign ? (
                <>
                  <div className={styles.sliderRow}><span>Ink strength</span>
                    <input type="range" min={0} max={100} value={ink.strength} className={styles.range} aria-label="Ink strength"
                      onChange={(e) => setInk({ ...ink, strength: Number(e.target.value) })} /><output>{ink.strength}</output></div>
                  <div className={styles.sliderRow}><span>Remove light background</span>
                    <input type="range" min={0} max={100} value={ink.removeBg} className={styles.range} aria-label="Remove light background"
                      onChange={(e) => setInk({ ...ink, removeBg: Number(e.target.value) })} /><output>{ink.removeBg}</output></div>
                  <div className={styles.sliderRow}><span>Darken ink</span>
                    <input type="range" min={0} max={100} value={ink.darken} className={styles.range} aria-label="Darken ink"
                      onChange={(e) => setInk({ ...ink, darken: Number(e.target.value) })} /><output>{ink.darken}</output></div>
                  <span className={styles.label}>Ink colour</span>
                  <div className={styles.chips}>
                    {([["black", "Black"], ["darkblue", "Dark blue"], ["original", "Original"]] as const).map(([v, l]) => (
                      <button key={v} type="button" className={ink.colour === v ? styles.chipActive : styles.chip}
                        onClick={() => setInk({ ...ink, colour: v })}>{l}</button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className={styles.sliderRow}><span>Brightness</span>
                    <input type="range" min={-50} max={50} value={adj.brightness} className={styles.range} aria-label="Brightness"
                      onChange={(e) => setAdj({ ...adj, brightness: Number(e.target.value) })} /><output>{adj.brightness}</output></div>
                  <div className={styles.sliderRow}><span>Contrast</span>
                    <input type="range" min={-50} max={50} value={adj.contrast} className={styles.range} aria-label="Contrast"
                      onChange={(e) => setAdj({ ...adj, contrast: Number(e.target.value) })} /><output>{adj.contrast}</output></div>
                  <div className={styles.sliderRow}><span>Saturation</span>
                    <input type="range" min={-50} max={50} value={adj.saturation} className={styles.range} aria-label="Saturation"
                      onChange={(e) => setAdj({ ...adj, saturation: Number(e.target.value) })} /><output>{adj.saturation}</output></div>
                  <button type="button" className={styles.btn} disabled={busy} onClick={() => void makeBgWhite()}>
                    {busy ? <Loader2 size={15} /> : <Wand2 size={15} />}
                    {busy ? "Background നീക്കുന്നു… (ആദ്യതവണ model download ~95 MB)" : "Make background white"}
                  </button>
                  <div className={styles.sliderRow} style={{ marginTop: 10 }}><span>Background strength</span>
                    <input type="range" min={0} max={100} value={bgStrength} className={styles.range} aria-label="Background strength"
                      onChange={(e) => setBgStrength(Number(e.target.value))} /><output>{bgStrength}</output></div>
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
              <div className={styles.rowFlex} style={{ marginTop: 18, justifyContent: "flex-end" }}>
                <button type="button" className={styles.btn} onClick={() => setStep("crop")}>Back</button>
                <button type="button" className={styles.btnPrimary} disabled={!previewUrl}
                  onClick={() => void finishPrepared(previewUrl, isSign ? "Uploaded signature" : "Photo")}>
                  <Check size={16} /> {isSign ? "Use signature" : "Use photo"}
                </button>
              </div>
            </div>
          </div>
        )}

        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickFile(f); e.target.value = ""; }} />
      </div>
    </div>
  );
}
