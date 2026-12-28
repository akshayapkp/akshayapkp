"use client";

/* Document Auto Crop — WhatsApp-ൽ വന്ന document photo auto detect ചെയ്ത്
   നേരെയാക്കി A4 sheet-ൽ print-ready ആക്കുന്ന staff tool.
   Sharda Tools-നേക്കാൾ മെച്ചം: document ഒരിക്കലും squash/stretch ചെയ്യില്ല,
   aspect ratio നോക്കി type suggest ചെയ്യും. എല്ലാം browser-ൽ തന്നെ —
   document server-ലേക്ക് upload ആകില്ല. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Camera, Crop, Download, FileImage, ImagePlus, Loader2,
  Pipette, Printer, RefreshCw, RotateCcw, RotateCw, ShieldCheck, Sparkles,
  Trash2, TriangleAlert, Wand2, X,
} from "lucide-react";
import {
  canvasToRgba, imageToCanvas, loadImageEl, perspectiveOutputSize,
  rgbaToCanvas, warpPerspective, type Rgba,
} from "@/app/dashboard/lib/photoEnhance";
import {
  PRESETS, applyLevelsEyedropperRgba, autoColourRgba, detectDocumentCorners,
  enhanceRgba, fitInsideBox, hasLevelsPoints, invertLevelsRgb, isSpreadAspect, levelsMapRgb, orderCorners,
  quadAspect, ratioMismatch, sampleAverageRgba, suggestPreset,
  type ColourStrength, type LevelsPoints, type Preset, type Pt, type Rgb,
} from "./documentCropCore";

type EnhanceMode = "none" | "auto" | "xerox";

type DocItem = {
  id: string;
  label: string;
  src: string; // data URL of original photo
  w: number;
  h: number;
  corners: Pt[]; // normalized 0..1, TL TR BR BL
  detected: boolean;
  confidence: number;
  presetId: string;
  customW: number;
  customH: number;
  enhance: EnhanceMode; // "auto" = Auto Colour, ON by default
  colourStrength: ColourStrength;
  levels: LevelsPoints; // Photoshop Levels eyedropper points (manual refinement)
  presetTouched?: boolean; // staff picked size manually — auto logic backs off
  spreadAuto?: boolean; // booklet-spread + landscape auto-applied
  straighten: boolean;
  scale: number; // 0.5..1.5
  warped: string; // data URL of straightened (+ auto colour) document
  warpedOriginal: string; // same crop without colour adjustment (compare)
  aspect: number;
};

const A4_PORTRAIT = { w: 210, h: 297 };
const A4_LANDSCAPE = { w: 297, h: 210 };
type SheetOrientation = "portrait" | "landscape";
let uid = 0;
const nextId = () => `doc-${++uid}-${Date.now()}`;

function presetOf(doc: DocItem): Preset {
  const base = PRESETS.find((p) => p.id === doc.presetId) || PRESETS[0];
  if (base.id === "custom")
    return { ...base, wMm: Math.max(20, doc.customW || 100), hMm: Math.max(20, doc.customH || 70) };
  return base;
}

async function detectOnSrc(src: string) {
  const img = await loadImageEl(src);
  const small = imageToCanvas(img, 640);
  const rgba = canvasToRgba(small);
  const det = detectDocumentCorners(rgba.data, rgba.width, rgba.height);
  return { img, det, smallW: rgba.width, smallH: rgba.height };
}

async function buildDoc(label: string, src: string): Promise<DocItem> {
  const { img, det, smallW, smallH } = await detectOnSrc(src);
  const corners: Pt[] = det
    ? det.corners.map((p) => ({ x: p.x / smallW, y: p.y / smallH }))
    : [
        { x: 0.08, y: 0.08 }, { x: 0.92, y: 0.08 },
        { x: 0.92, y: 0.92 }, { x: 0.08, y: 0.92 },
      ];
  const aspect = det ? det.aspect : quadAspect(
    corners.map((p) => ({ x: p.x * img.naturalWidth, y: p.y * img.naturalHeight }))
  );
  const suggestion = suggestPreset(aspect);
  return {
    id: nextId(), label, src,
    w: img.naturalWidth, h: img.naturalHeight,
    corners, detected: !!det, confidence: det ? det.confidence : 0,
    // Single landscape spread-ratio doc: default A4 + suggestion chip
    // (could be A4 landscape). Two spreads together auto-apply in
    // addFiles — front/back booklet context resolves the ambiguity.
    presetId: det ? (isSpreadAspect(aspect) ? "a4" : suggestion.presetId) : "id",
    customW: 178, customH: 76,
    enhance: "auto", colourStrength: "normal", levels: {}, straighten: true, scale: 1,
    warped: "", warpedOriginal: "", aspect,
  };
}

/** Apply the document's colour mode to warped RGBA in place.
 *  Auto Colour is the default automatic step (white balance, shadow
 *  lift, clean paper, crisp text); Xerox B/W is a fallback option. */
function applyColourMode(
  rgba: Rgba,
  doc: DocItem
) {
  if (doc.enhance === "auto")
    autoColourRgba(rgba.data, rgba.width, rgba.height, doc.colourStrength);
  else enhanceRgba(rgba.data, doc.enhance);
  // Photoshop Levels eyedropper points: manual refinement applied AFTER
  // Auto Colour (sampled from the displayed preview, so what staff
  // clicks is what gets corrected). With Auto Colour off ("Original")
  // the eyedroppers act alone, exactly like Photoshop.
  applyLevelsEyedropperRgba(rgba.data, doc.levels || {});
}

/** Warp/straighten one document; returns auto-colour result + the same
 *  crop without colour adjustment (hold-to-compare original). */
async function warpDoc(doc: DocItem): Promise<{ warped: string; original: string }> {
  const img = await loadImageEl(doc.src);
  const canvas = imageToCanvas(img, 1600);
  const sx = canvas.width, sy = canvas.height;
  const cornersPx = doc.corners.map((p) => ({ x: p.x * sx, y: p.y * sy }));
  let rgba: Rgba;
  if (doc.straighten) {
    const { w, h } = perspectiveOutputSize(cornersPx, 1600);
    const warped = warpPerspective(canvasToRgba(canvas), cornersPx, w, h);
    if (!warped) return { warped: doc.src, original: doc.src };
    rgba = warped;
  } else {
    const xs = cornersPx.map((p) => p.x), ys = cornersPx.map((p) => p.y);
    const x0 = Math.max(0, Math.min(...xs)), y0 = Math.max(0, Math.min(...ys));
    const x1 = Math.min(sx, Math.max(...xs)), y1 = Math.min(sy, Math.max(...ys));
    const out = document.createElement("canvas");
    out.width = Math.max(10, Math.round(x1 - x0));
    out.height = Math.max(10, Math.round(y1 - y0));
    const ctx = out.getContext("2d");
    if (ctx) ctx.drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    rgba = canvasToRgba(out);
  }
  const original = rgbaToCanvas(rgba).toDataURL("image/jpeg", 0.92);
  applyColourMode(rgba, doc);
  return { warped: rgbaToCanvas(rgba).toDataURL("image/jpeg", 0.92), original };
}

type Placement = { doc: DocItem; x: number; y: number; w: number; h: number };

/** Flow-layout documents on A4 sheets (mm). Never distorts: each document
 *  keeps its detected aspect inside its preset box. */
function layoutSheets(
  docs: DocItem[], margin: number, gap: number, stacked: boolean,
  sheetDims: { w: number; h: number } = A4_PORTRAIT
): Placement[][] {
  const sheets: Placement[][] = [];
  let sheet: Placement[] = [];
  let cx = margin, cy = margin, rowH = 0;
  const innerW = sheetDims.w - margin * 2, innerH = sheetDims.h - margin * 2;
  const newSheet = () => { if (sheet.length) sheets.push(sheet); sheet = []; cx = margin; cy = margin; rowH = 0; };

  for (const doc of docs) {
    const preset = presetOf(doc);
    if (preset.spread) {
      // Booklet spread: own row on the landscape sheet — Front spread
      // top row, Back spread bottom row, centred, aspect preserved
      // (never squash; row height limits width at correct ratio).
      if (cx > margin) { cx = margin; cy += rowH + gap; rowH = 0; }
      const boxH = Math.min((innerH - gap) / 2, preset.hMm * doc.scale * 1.6);
      const fit = fitInsideBox(innerW, Math.max(boxH, 40), doc.aspect);
      if (cy + fit.h > sheetDims.h - margin + 0.01 && sheet.length) newSheet();
      sheet.push({ doc, x: margin + (innerW - fit.w) / 2, y: cy, w: fit.w, h: fit.h });
      cy += fit.h + gap; cx = margin; rowH = 0;
      continue;
    }
    let boxW: number, boxH: number;
    if (preset.fullPage) {
      boxW = innerW; boxH = innerH;
    } else {
      boxW = Math.min(preset.wMm * doc.scale, innerW);
      boxH = Math.min(preset.hMm * doc.scale, innerH);
    }
    const fit = fitInsideBox(boxW, boxH, doc.aspect);
    const w = fit.w, h = fit.h;
    if (stacked && sheet.length && cx > margin) { cx = margin; cy += rowH + gap; rowH = 0; }
    if (cx + w > sheetDims.w - margin + 0.01 && cx > margin) { cx = margin; cy += rowH + gap; rowH = 0; }
    if (cy + h > sheetDims.h - margin + 0.01 && sheet.length) newSheet();
    sheet.push({ doc, x: cx, y: cy, w, h });
    cx += w + gap;
    rowH = Math.max(rowH, h);
    if (preset.fullPage) newSheet();
  }
  if (sheet.length) sheets.push(sheet);
  return sheets.length ? sheets : [[]];
}

async function renderSheetCanvas(
  placements: Placement[], orientation: SheetOrientation = "portrait"
): Promise<HTMLCanvasElement> {
  const DPI = 300, mm = DPI / 25.4;
  const canvas = document.createElement("canvas");
  if (orientation === "landscape") { canvas.width = 3508; canvas.height = 2480; }
  else { canvas.width = 2480; canvas.height = 3508; } // A4 @300dpi
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const p of placements) {
    if (!p.doc.warped) continue;
    const img = await loadImageEl(p.doc.warped);
    ctx.drawImage(img, p.x * mm, p.y * mm, p.w * mm, p.h * mm);
  }
  return canvas;
}

function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}

export default function DocumentAutoCropTool({ onBack }: { onBack: () => void }) {
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adjustId, setAdjustId] = useState<string | null>(null);
  const [margin, setMargin] = useState(10);
  const [gap, setGap] = useState(4);
  const [stacked, setStacked] = useState(false);
  const [orientationMode, setOrientationMode] = useState<"auto" | SheetOrientation>("auto");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [compareId, setCompareId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<string | null>(null);

  const selected = docs.find((d) => d.id === selectedId) || docs[0] || null;
  // Landscape auto-switches for booklet-spread presets; staff can force
  // Portrait/Landscape in Sheet layout (Auto = follow the documents).
  const orientation: SheetOrientation =
    orientationMode !== "auto"
      ? orientationMode
      : docs.some((d) => presetOf(d).spread) ? "landscape" : "portrait";
  const sheetDims = orientation === "landscape" ? A4_LANDSCAPE : A4_PORTRAIT;
  const sheets = useMemo(
    () => layoutSheets(docs, margin, gap, stacked, sheetDims),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [docs, margin, gap, stacked, orientation]
  );

  const patch = useCallback((id: string, p: Partial<DocItem>) => {
    setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, ...p } : d)));
  }, []);

  // Re-warp whenever crop settings change.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const doc of docs) {
        const key = JSON.stringify([doc.corners, doc.enhance, doc.colourStrength, doc.levels, doc.straighten, doc.src.length]);
        if ((doc as DocItem & { _key?: string })._key === key && doc.warped) continue;
        const { warped, original } = await warpDoc(doc);
        if (cancelled) return;
        setDocs((prev) =>
          prev.map((d) =>
            d.id === doc.id
              ? { ...d, warped, warpedOriginal: original, ...({ _key: key } as object) }
              : d
          )
        );
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs.map((d) => [d.id, d.corners, d.enhance, d.colourStrength, JSON.stringify(d.levels || {}), d.straighten].join("|")).join(";")]);

  const labelFor = (index: number) =>
    index === 0 ? "Front side (മുൻവശം)" : index === 1 ? "Back side (പിൻവശം)" : `Page ${index + 1}`;

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setBusy("Document detect ചെയ്യുന്നു…");
    setMessage("");
    try {
      const newDocs: DocItem[] = [];
      for (const file of list) {
        let src: string;
        if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
          src = await pdfFirstPageToDataUrl(file);
        } else if (file.type.startsWith("image/")) {
          src = await fileToDataUrl(file);
        } else {
          setMessage("JPG / PNG / WEBP photo അല്ലെങ്കിൽ PDF മാത്രം ഇടൂ.");
          continue;
        }
        const doc = await buildDoc(labelFor(docs.length + newDocs.length), src);
        newDocs.push(doc);
        if (!doc.detected) {
          setMessage(
            "Document auto detect ചെയ്യാൻ കഴിഞ്ഞില്ല — photo-യിൽ document മുഴുവൻ ഉണ്ടോ, background plain ആണോ എന്ന് നോക്കൂ. Corner-കൾ manual ആയി വലിച്ച് ശരിയാക്കാം."
          );
        }
      }
      if (newDocs.length) {
        // Booklet-spread auto logic: TWO landscape spread-ratio docs
        // (front+back) = passport/ration booklet -> auto-apply spread
        // preset + landscape sheet. One alone only gets a suggestion
        // chip (it might be a plain A4 landscape page).
        const combined = [...docs, ...newDocs];
        const candidates = combined.filter(
          (d) => d.detected && isSpreadAspect(d.aspect) && !d.presetTouched
        );
        if (candidates.length >= 2) {
          const candIds = new Set(candidates.map((d) => d.id));
          const onlySpreads = combined.length === candidates.length;
          let candIdx = 0;
          const applied = combined.map((d) => {
            if (!candIds.has(d.id)) return d;
            const label = onlySpreads
              ? candIdx === 0
                ? "Front spread (മുൻവശം — രണ്ടു പേജ്)"
                : candIdx === 1
                  ? "Back spread (പിൻവശം — രണ്ടു പേജ്)"
                  : `Spread page ${candIdx + 1}`
              : d.label;
            candIdx++;
            return { ...d, presetId: "passport-spread", spreadAuto: true, label };
          });
          setDocs(applied);
        } else {
          setDocs(combined);
        }
        setSelectedId(newDocs[0].id);
      }
    } catch {
      setMessage("ഈ file തുറക്കാൻ കഴിഞ്ഞില്ല. വേറെ photo try ചെയ്യൂ.");
    } finally {
      setBusy("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs.length]);

  // Paste from clipboard (WhatsApp photo copy-paste).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length) { e.preventDefault(); void addFiles(files); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  const replaceDoc = async (id: string, file: File) => {
    setBusy("Document detect ചെയ്യുന്നു…");
    try {
      const src = file.type === "application/pdf"
        ? await pdfFirstPageToDataUrl(file)
        : await fileToDataUrl(file);
      const old = docs.find((d) => d.id === id);
      const fresh = await buildDoc(old?.label || "Document", src);
      setDocs((prev) => prev.map((d) => (d.id === id ? { ...fresh, id, enhance: old?.enhance ?? fresh.enhance, colourStrength: old?.colourStrength ?? fresh.colourStrength, levels: old?.levels ?? {} } : d)));
      setSelectedId(id);
    } catch {
      setMessage("ഈ file തുറക്കാൻ കഴിഞ്ഞില്ല.");
    } finally { setBusy(""); }
  };

  const rotateDoc = async (doc: DocItem, dir: 1 | -1) => {
    const img = await loadImageEl(doc.src);
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalHeight; canvas.height = img.naturalWidth;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((dir * Math.PI) / 2);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    const fresh = await buildDoc(doc.label, canvas.toDataURL("image/jpeg", 0.92));
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...fresh, id: doc.id, presetId: doc.presetId, enhance: doc.enhance, colourStrength: doc.colourStrength, levels: doc.levels } : d)));
  };

  const redetect = async (doc: DocItem) => {
    const fresh = await buildDoc(doc.label, doc.src);
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...fresh, id: doc.id, enhance: doc.enhance, colourStrength: doc.colourStrength, levels: doc.levels } : d)));
    if (!fresh.detected)
      setMessage("Document auto detect ചെയ്യാൻ കഴിഞ്ഞില്ല — corner-കൾ manual ആയി ശരിയാക്കൂ.");
  };

  const exportPdf = async () => {
    if (!docs.length) return;
    setBusy("A4 PDF ഉണ്ടാക്കുന്നു…");
    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation });
      for (let i = 0; i < sheets.length; i++) {
        if (i > 0) pdf.addPage("a4", orientation);
        const canvas = await renderSheetCanvas(sheets[i], orientation);
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, sheetDims.w, sheetDims.h);
      }
      pdf.save("AKSHAYA-Document-Auto-Crop-A4.pdf");
      setMessage("A4 PDF download ആയി ✅");
    } finally { setBusy(""); }
  };

  const exportJpg = async () => {
    if (!docs.length) return;
    setBusy("JPG ഉണ്ടാക്കുന്നു…");
    try {
      for (let i = 0; i < sheets.length; i++) {
        const canvas = await renderSheetCanvas(sheets[i], orientation);
        download(canvas.toDataURL("image/jpeg", 0.92),
          `AKSHAYA-Document-Sheet${i + 1}.jpg`);
      }
      setMessage(orientation === "landscape"
        ? "JPG download ആയി ✅ (3508 × 2480, Landscape, 300 DPI)"
        : "JPG download ആയി ✅ (2480 × 3508, 300 DPI)");
    } finally { setBusy(""); }
  };

  const printSheets = async () => {
    if (!docs.length) return;
    setBusy("Print ready ആക്കുന്നു…");
    try {
      const imgs: string[] = [];
      for (const sheet of sheets) {
        const canvas = await renderSheetCanvas(sheet, orientation);
        imgs.push(canvas.toDataURL("image/jpeg", 0.92));
      }
      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.right = "0"; iframe.style.bottom = "0";
      iframe.style.width = "0"; iframe.style.height = "0";
      iframe.style.border = "0";
      document.body.appendChild(iframe);
      const doc = iframe.contentDocument;
      if (!doc) return;
      doc.open();
      doc.write(`<html><head><style>@page{size:A4 ${orientation};margin:0}html,body{margin:0;padding:0}img{width:${sheetDims.w}mm;height:${sheetDims.h}mm;display:block;page-break-after:always}</style></head><body>${imgs.map((s) => `<img src="${s}">`).join("")}</body></html>`);
      doc.close();
      iframe.onload = () => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => iframe.remove(), 2000);
      };
    } finally { setBusy(""); }
  };

  const adjustDoc = docs.find((d) => d.id === adjustId) || null;

  return (
    <div
      className="flex h-full flex-col overflow-hidden bg-gradient-to-br from-indigo-50 via-white to-fuchsia-50 text-slate-800"
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); void addFiles(e.dataTransfer.files); }}
    >
      {/* Header */}
      <header className="flex shrink-0 flex-wrap items-center gap-3 bg-gradient-to-r from-indigo-700 via-violet-700 to-fuchsia-700 px-4 py-3 text-white shadow">
        <button onClick={onBack} className="inline-flex items-center gap-2 rounded-lg bg-white/15 px-3 py-2 text-sm font-semibold backdrop-blur transition hover:bg-white/25">
          <ArrowLeft size={16} /> Dashboard
        </button>
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-lg font-extrabold leading-tight">
            <Crop size={20} /> Document Auto Crop
          </h1>
          <p className="text-xs text-white/85">
            Fully automatic — photo ഇടൂ, detect/crop/Auto Colour/size/sheet എല്ലാം tool ചെയ്യും, Print ready
          </p>
        </div>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-emerald-500/90 px-3 py-1.5 text-xs font-bold">
          <ShieldCheck size={14} /> Document upload ആകില്ല — browser-ൽ തന്നെ
        </span>
      </header>

      {message && (
        <div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-900">
          <TriangleAlert size={17} className="mt-0.5 shrink-0" />
          <span className="flex-1">{message}</span>
          <button onClick={() => setMessage("")} aria-label="Close"><X size={16} /></button>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[380px_1fr] lg:overflow-hidden">
        {/* Left: upload + documents + settings */}
        <section className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto lg:pr-1">
          <button
            onClick={() => fileRef.current?.click()}
            className={`rounded-2xl border-2 border-dashed p-5 text-center transition ${dragOver ? "border-violet-600 bg-violet-100" : "border-violet-300 bg-white/80 hover:border-violet-500 hover:bg-violet-50"}`}
          >
            <ImagePlus className="mx-auto text-violet-600" size={34} />
            <p className="mt-2 font-bold">Document photo ഇവിടെ ഇടൂ / click ചെയ്യൂ</p>
            <p className="mt-1 text-xs text-slate-500">
              Aadhaar, PAN, Voter ID, DL, റേഷൻ കാർഡ്, certificate — JPG/PNG/WEBP/PDF.
              Copy ചെയ്ത photo Ctrl+V paste-ഉം ചെയ്യാം.
            </p>
            <p className="mt-1 text-xs font-semibold text-violet-700">
              ഒന്നും manual ആയി ചെയ്യേണ്ട — ആദ്യ photo Front, രണ്ടാമത്തേത് Back, Auto Colour-ഉം automatic, രണ്ടും ഒരേ A4 sheet-ൽ വരും
            </p>
          </button>
          <input ref={fileRef} type="file" accept="image/*,.pdf" multiple className="hidden"
            onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }} />
          <input ref={replaceRef} type="file" accept="image/*,.pdf" className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f && replaceTarget.current) void replaceDoc(replaceTarget.current, f);
              e.target.value = "";
            }} />

          {busy && (
            <p className="flex items-center gap-2 rounded-xl bg-violet-100 px-4 py-2.5 text-sm font-semibold text-violet-800">
              <Loader2 size={16} className="animate-spin" /> {busy}
            </p>
          )}

          {docs.map((doc) => {
            const preset = presetOf(doc);
            const mismatch = ratioMismatch(preset, doc.aspect);
            const suggestion = suggestPreset(doc.aspect);
            const isSel = selected?.id === doc.id;
            return (
              <article key={doc.id}
                className={`rounded-2xl border bg-white p-3 shadow-sm transition ${isSel ? "border-violet-500 ring-2 ring-violet-200" : "border-slate-200"}`}
                onClick={() => setSelectedId(doc.id)}>
                <div className="flex items-center gap-3">
                  {doc.warped
                    ? <img src={compareId === doc.id && doc.warpedOriginal ? doc.warpedOriginal : doc.warped}
                        alt={doc.label} title="Hold ചെയ്താൽ original colour കാണാം"
                        className="h-14 w-20 shrink-0 cursor-pointer rounded-lg border object-contain bg-slate-50"
                        onPointerDown={(e) => { e.stopPropagation(); setCompareId(doc.id); }}
                        onPointerUp={() => setCompareId(null)}
                        onPointerLeave={() => setCompareId(null)} />
                    : <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-100"><Loader2 className="animate-spin" size={18} /></div>}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-extrabold">{doc.label}</p>
                    <p className="text-xs text-slate-500">
                      {doc.detected
                        ? `✅ Auto detect ആയി (${Math.round(doc.confidence * 100)}%)`
                        : "⚠️ Auto detect ആയില്ല — corner ശരിയാക്കൂ"}
                      {" · "}ratio {doc.aspect.toFixed(2)}
                    </p>
                  </div>
                  <button title="Remove" className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                    onClick={(e) => { e.stopPropagation(); setDocs((p) => p.filter((d) => d.id !== doc.id)); }}>
                    <Trash2 size={17} />
                  </button>
                </div>

                {doc.detected && suggestion.presetId !== doc.presetId && (
                  <button
                    className="mt-2 flex w-full items-center gap-2 rounded-xl bg-fuchsia-50 px-3 py-2 text-left text-xs font-bold text-fuchsia-800 ring-1 ring-fuchsia-200 transition hover:bg-fuchsia-100"
                    onClick={(e) => { e.stopPropagation(); patch(doc.id, { presetId: suggestion.presetId, presetTouched: true }); }}>
                    <Sparkles size={15} /> {suggestion.labelMl} — tap ചെയ്ത് apply ചെയ്യൂ
                  </button>
                )}
                {doc.detected && suggestion.presetId === doc.presetId && !doc.spreadAuto && (
                  <p className="mt-2 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
                    <Sparkles size={15} /> {suggestion.labelMl} — auto apply ചെയ്തു ✓
                  </p>
                )}

                {doc.enhance === "auto" ? (
                  <p className="mt-2 flex items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-xs font-bold text-sky-900 ring-1 ring-sky-200">
                    🎨 Auto Colour ✓ automatic ആയി ചെയ്തു
                    ({doc.colourStrength === "light" ? "Light" : doc.colourStrength === "strong" ? "Strong" : "Normal"})
                    <span className="font-medium text-sky-700">— thumbnail hold ചെയ്താൽ original കാണാം</span>
                  </p>
                ) : (
                  <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold text-slate-600 ring-1 ring-slate-200">
                    {doc.enhance === "xerox" ? "Xerox B/W ആണ്" : "Original colour ആണ്"} — Auto Colour off
                  </p>
                )}

                {doc.spreadAuto && (
                  <p className="mt-2 flex items-center gap-2 rounded-xl bg-teal-50 px-3 py-2 text-xs font-bold text-teal-900 ring-1 ring-teal-200">
                    📖 Passport/Ration booklet spread പോലെ തോന്നുന്നു — Landscape sheet
                    auto set ചെയ്തു ✓ (Front മുകളിൽ, Back താഴെ)
                  </p>
                )}
                {hasLevelsPoints(doc.levels) && (
                  <p className="mt-2 flex items-center gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-900 ring-1 ring-indigo-200">
                    💧 Levels eyedropper apply ചെയ്തു
                    ({[
                      doc.levels.black && "കറുപ്പ് point",
                      doc.levels.gray && "ചാര point",
                      doc.levels.white && "വെള്ള point",
                    ].filter(Boolean).join(" + ")})
                    — Adjust-ൽ മാറ്റാം/reset ചെയ്യാം
                  </p>
                )}

                {doc.detected && doc.confidence < 0.75 && (
                  <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
                    Result automatic ആയി ready ആണ്. Shadow/കൈ കാരണം crop ശരിയായില്ലെങ്കിൽ താഴെ Adjust-ൽ corner ശരിയാക്കാം.
                  </p>
                )}

                {isSel && (
                  <div className="mt-3 space-y-3" onClick={(e) => e.stopPropagation()}>
                    <label className="block text-xs font-bold text-slate-600">
                      Document size / type
                      <select value={doc.presetId}
                        onChange={(e) => patch(doc.id, { presetId: e.target.value, presetTouched: true, spreadAuto: false })}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-semibold">
                        {PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.labelMl} — {p.wMm}×{p.hMm} mm
                          </option>
                        ))}
                      </select>
                    </label>
                    {doc.presetId === "custom" && (
                      <div className="flex gap-2">
                        <label className="flex-1 text-xs font-bold text-slate-600">Width mm
                          <input type="number" min={20} max={210} value={doc.customW}
                            onChange={(e) => patch(doc.id, { customW: Number(e.target.value) })}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm" />
                        </label>
                        <label className="flex-1 text-xs font-bold text-slate-600">Height mm
                          <input type="number" min={20} max={297} value={doc.customH}
                            onChange={(e) => patch(doc.id, { customH: Number(e.target.value) })}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm" />
                        </label>
                      </div>
                    )}
                    {mismatch > 0.03 && !preset.fullPage && (
                      <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
                        ⚠️ തിരഞ്ഞെടുത്ത size-ന്റെ shape document-മായി match അല്ല.
                        Document വലിച്ചു ചുരുക്കില്ല (squash ഇല്ല) — size-നുള്ളിൽ
                        correct shape-ൽ fit ചെയ്യും, ചുറ്റും white space വരും.
                      </p>
                    )}
                    <details className="rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200">
                      <summary className="cursor-pointer text-xs font-extrabold text-slate-600">
                        ശരിയായില്ലേ? Adjust ചെയ്യൂ <span className="font-medium text-slate-400">(fallback മാത്രം — സാധാരണ വേണ്ട)</span>
                      </summary>
                      <div className="mt-2 space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      <ToolBtn onClick={() => setAdjustId(doc.id)} icon={<Crop size={15} />}>Corner ശരിയാക്കൂ</ToolBtn>
                      <ToolBtn onClick={() => void redetect(doc)} icon={<Wand2 size={15} />}>Auto detect വീണ്ടും</ToolBtn>
                      <ToolBtn onClick={() => void rotateDoc(doc, -1)} icon={<RotateCcw size={15} />}>Rotate</ToolBtn>
                      <ToolBtn onClick={() => void rotateDoc(doc, 1)} icon={<RotateCw size={15} />}>Rotate</ToolBtn>
                      <ToolBtn onClick={() => { replaceTarget.current = doc.id; replaceRef.current?.click(); }} icon={<RefreshCw size={15} />}>Replace</ToolBtn>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-xs font-bold text-slate-600">Colour
                        <select value={doc.enhance}
                          onChange={(e) => patch(doc.id, { enhance: e.target.value as EnhanceMode })}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-semibold">
                          <option value="auto">🎨 Auto Colour (automatic ✓)</option>
                          <option value="none">Original (adjust ഇല്ല)</option>
                          <option value="xerox">Xerox B/W</option>
                        </select>
                      </label>
                      {doc.enhance === "auto" && (
                        <label className="text-xs font-bold text-slate-600">Auto Colour strength
                          <select value={doc.colourStrength}
                            onChange={(e) => patch(doc.id, { colourStrength: e.target.value as ColourStrength })}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-semibold">
                            <option value="light">Light (കുറച്ച് മാത്രം)</option>
                            <option value="normal">Normal (recommended)</option>
                            <option value="strong">Strong (വളരെ ഇരുണ്ട photo)</option>
                          </select>
                        </label>
                      )}
                      <label className="flex items-end gap-2 pb-1 text-xs font-bold text-slate-600">
                        <input type="checkbox" checked={doc.straighten}
                          onChange={(e) => patch(doc.id, { straighten: e.target.checked })}
                          className="h-4 w-4 accent-violet-600" />
                        Straighten (നേരെയാക്കൂ)
                      </label>
                    </div>
                    <LevelsEyedropper doc={doc} patch={patch} />
                    <label className="block text-xs font-bold text-slate-600">
                      Size scale: {Math.round(doc.scale * 100)}%
                      <input type="range" min={50} max={150} value={Math.round(doc.scale * 100)}
                        onChange={(e) => patch(doc.id, { scale: Number(e.target.value) / 100 })}
                        className="w-full accent-violet-600" />
                    </label>
                      </div>
                    </details>
                  </div>
                )}
              </article>
            );
          })}

          {docs.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
              <p className="text-sm font-extrabold">Sheet layout</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button onClick={() => setStacked(false)}
                  className={`rounded-lg px-3 py-2 text-sm font-bold ring-1 transition ${!stacked ? "bg-violet-600 text-white ring-violet-600" : "bg-white ring-slate-300 hover:bg-violet-50"}`}>
                  Side by side
                </button>
                <button onClick={() => setStacked(true)}
                  className={`rounded-lg px-3 py-2 text-sm font-bold ring-1 transition ${stacked ? "bg-violet-600 text-white ring-violet-600" : "bg-white ring-slate-300 hover:bg-violet-50"}`}>
                  Stacked (ഒന്നിനു താഴെ)
                </button>
              </div>
              <p className="mt-3 text-xs font-bold text-slate-600">
                Sheet orientation
                {orientationMode === "auto" && (
                  <span className="font-semibold text-teal-700">
                    {" "}— Auto ({orientation === "landscape" ? "Landscape" : "Portrait"})
                  </span>
                )}
              </p>
              <div className="mt-1 grid grid-cols-3 gap-2">
                {([
                  ["auto", "Auto"],
                  ["portrait", "Portrait ↕"],
                  ["landscape", "Landscape ↔"],
                ] as const).map(([mode, label]) => (
                  <button key={mode} onClick={() => setOrientationMode(mode)}
                    className={`rounded-lg px-2 py-2 text-xs font-bold ring-1 transition ${orientationMode === mode ? "bg-teal-600 text-white ring-teal-600" : "bg-white ring-slate-300 hover:bg-teal-50"}`}>
                    {label}
                  </button>
                ))}
              </div>
              <label className="mt-3 block text-xs font-bold text-slate-600">
                Sheet margin: {margin} mm
                <input type="range" min={0} max={25} value={margin}
                  onChange={(e) => setMargin(Number(e.target.value))} className="w-full accent-violet-600" />
              </label>
              <label className="block text-xs font-bold text-slate-600">
                Gap: {gap} mm
                <input type="range" min={0} max={20} value={gap}
                  onChange={(e) => setGap(Number(e.target.value))} className="w-full accent-violet-600" />
              </label>
              <button onClick={() => fileRef.current?.click()}
                className="mt-2 w-full rounded-lg bg-violet-50 px-3 py-2 text-sm font-bold text-violet-800 ring-1 ring-violet-200 transition hover:bg-violet-100">
                + വേറെ document / page ചേർക്കൂ
              </button>
            </div>
          )}
        </section>

        {/* Right: A4 sheet preview + output */}
        <section className="flex min-h-0 flex-col lg:overflow-y-auto">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <p className="mr-auto text-sm font-extrabold text-slate-700">
              A4 Sheet preview {docs.length ? `· ${sheets.length} sheet · ${orientation === "landscape" ? "Landscape ↔" : "Portrait ↕"}` : ""}
            </p>
            <button disabled={!docs.length || !!busy} onClick={() => void exportPdf()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-sm font-extrabold text-white shadow transition hover:opacity-90 disabled:opacity-40">
              <Download size={16} /> Download A4 PDF
            </button>
            <button disabled={!docs.length || !!busy} onClick={() => void exportJpg()}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-violet-800 ring-1 ring-violet-300 transition hover:bg-violet-50 disabled:opacity-40">
              <FileImage size={16} /> Save JPG
            </button>
            <button disabled={!docs.length || !!busy} onClick={() => void printSheets()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white shadow transition hover:bg-emerald-500 disabled:opacity-40">
              <Printer size={16} /> Print
            </button>
          </div>

          {docs.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-violet-300 bg-white/70 p-8 text-center">
              <Camera size={44} className="text-violet-400" />
              <p className="mt-3 max-w-md font-bold text-slate-700">
                WhatsApp-ൽ വന്ന ചരിഞ്ഞ document photo ഇടൂ
              </p>
              <p className="mt-1 max-w-md text-sm text-slate-500">
                Tool തന്നെ 4 corner-ഉം കണ്ടെത്തി, background കളഞ്ഞ്, നേരെയാക്കി,
                Auto Colour ചെയ്ത് (മഞ്ഞ/ഇരുട്ട്/shadow കളഞ്ഞ് paper വെളുപ്പിച്ച്),
                correct size-ൽ A4 sheet-ൽ വെക്കും. Document ഒരിക്കലും
                വലിച്ചു ചുരുക്കില്ല (no squash).
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-start justify-center gap-4 pb-4">
              {sheets.map((sheet, si) => (
                <figure key={si} className={`w-full ${orientation === "landscape" ? "max-w-[760px]" : "max-w-[520px]"}`}>
                  <div className="relative w-full overflow-hidden rounded-md bg-white shadow-xl ring-1 ring-slate-300"
                    style={{ aspectRatio: `${sheetDims.w} / ${sheetDims.h}` }}>
                    {sheet.filter((p) => p.doc.warped).map((p) => (
                      <img key={p.doc.id} src={p.doc.warped} alt={p.doc.label}
                        className="absolute cursor-pointer outline outline-1 outline-violet-200 transition hover:outline-violet-500"
                        style={{
                          left: `${(p.x / sheetDims.w) * 100}%`, top: `${(p.y / sheetDims.h) * 100}%`,
                          width: `${(p.w / sheetDims.w) * 100}%`, height: `${(p.h / sheetDims.h) * 100}%`,
                        }}
                        onClick={() => setSelectedId(p.doc.id)} />
                    ))}
                  </div>
                  <figcaption className="mt-1.5 text-center text-xs font-semibold text-slate-500">
                    Sheet {si + 1} of {sheets.length} · A4 {orientation === "landscape" ? "Landscape" : "Portrait"}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </section>
      </div>

      {adjustDoc && (
        <AdjustCorners
          doc={adjustDoc}
          onClose={() => setAdjustId(null)}
          onChange={(corners) => {
            const px = corners.map((p) => ({ x: p.x * adjustDoc.w, y: p.y * adjustDoc.h }));
            patch(adjustDoc.id, { corners, aspect: quadAspect(orderCorners(px)) });
          }}
          onRedetect={() => void redetect(adjustDoc)}
        />
      )}
    </div>
  );
}

type DropperKind = "black" | "gray" | "white";

const DROPPERS: {
  kind: DropperKind; labelMl: string; hintMl: string; dot: string;
}[] = [
  { kind: "black", labelMl: "കറുപ്പ് point", hintMl: "ഏറ്റവും ഇരുണ്ട സ്ഥലം (text) click ചെയ്യൂ → ശുദ്ധ കറുപ്പ് ആകും", dot: "#111827" },
  { kind: "gray", labelMl: "ചാര point", hintMl: "ചാര നിറം ആകേണ്ട സ്ഥലം click ചെയ്യൂ → colour cast മാറും", dot: "#9ca3af" },
  { kind: "white", labelMl: "വെള്ള point", hintMl: "വെള്ള ആകേണ്ട സ്ഥലം (paper) click ചെയ്യൂ → വെള്ള ആയി colour clear ആകും", dot: "#ffffff" },
];

const rgbCss = (c: Rgb) =>
  `rgb(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)})`;
const rgbText = (c: Rgb) =>
  `${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}`;

/** Photoshop Levels eyedroppers (Ctrl+L droppers) as manual refinement.
 *  Fully-automatic flow is untouched: Auto Colour already ran; staff
 *  only come here when they want the Photoshop white-point trick.
 *  Points are sampled from the displayed preview, converted back to
 *  pre-eyedropper space, and stored per document. */
function LevelsEyedropper({ doc, patch }: {
  doc: DocItem;
  patch: (id: string, p: Partial<DocItem>) => void;
}) {
  const [armed, setArmed] = useState<DropperKind | null>(null);
  const [hover, setHover] = useState<Rgb | null>(null);
  const pixelsRef = useRef<{ src: string; data: Uint8ClampedArray; w: number; h: number } | null>(null);
  const loadingRef = useRef<Promise<void> | null>(null);
  const levels = doc.levels || {};

  const ensurePixels = useCallback(async () => {
    if (pixelsRef.current?.src === doc.warped) return;
    if (loadingRef.current) return loadingRef.current;
    loadingRef.current = (async () => {
      const img = await loadImageEl(doc.warped);
      const canvas = imageToCanvas(img, 1600);
      const rgba = canvasToRgba(canvas);
      pixelsRef.current = { src: doc.warped, data: rgba.data, w: rgba.width, h: rgba.height };
    })();
    try { await loadingRef.current; } finally { loadingRef.current = null; }
  }, [doc.warped]);

  const sampleAt = async (e: React.PointerEvent<HTMLImageElement>): Promise<Rgb | null> => {
    // Capture geometry synchronously: currentTarget is null after await.
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    await ensurePixels();
    const px = pixelsRef.current;
    if (!px) return null;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;
    // 11x11 average, like Photoshop's sample size (noise-proof).
    return sampleAverageRgba(px.data, px.w, px.h, nx * px.w, ny * px.h, 5);
  };

  const pick = async (e: React.PointerEvent<HTMLImageElement>) => {
    if (!armed) return;
    const sampled = await sampleAt(e);
    if (!sampled) return;
    // Preview already includes current points; store in pre-point space.
    const stored = invertLevelsRgb(levels, sampled);
    patch(doc.id, {
      levels: { ...levels, [armed]: stored },
      // Eyedropper on top of Xerox B/W is meaningless; go back to colour.
      ...(doc.enhance === "xerox" ? { enhance: "auto" as EnhanceMode } : {}),
    });
    setArmed(null);
    setHover(null);
  };

  const armedInfo = DROPPERS.find((d) => d.kind === armed);
  const hoverResult = armed && hover
    ? levelsMapRgb(
        { ...levels, [armed]: invertLevelsRgb(levels, hover) },
        invertLevelsRgb(levels, hover)
      )
    : null;

  return (
    <div className="rounded-xl bg-indigo-50/70 p-2.5 ring-1 ring-indigo-200">
      <p className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-900">
        <Pipette size={15} /> Levels Eyedropper
        <span className="font-semibold text-indigo-600">(Photoshop Ctrl+L droppers പോലെ)</span>
      </p>
      <p className="mt-1 text-[11px] font-medium leading-snug text-slate-600">
        Auto Colour-ന് പുറമെ ഒരു manual refinement ആണ് ഇത് — സാധാരണ വേണ്ട.
        Colour-ൽ ‘Original’ തിരഞ്ഞെടുത്താൽ Photoshop-ലെ പോലെ തന്നെ work ചെയ്യും.
      </p>

      {/* Irfan's Photoshop habit: the third (white) dropper. */}
      <button
        onClick={() => { setArmed(armed === "white" ? null : "white"); void ensurePixels(); }}
        className={`mt-2 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-extrabold shadow-sm ring-1 transition ${
          armed === "white"
            ? "bg-indigo-600 text-white ring-indigo-600"
            : "bg-white text-indigo-900 ring-indigo-300 hover:bg-indigo-100"
        }`}>
        <span className="inline-block h-4 w-4 rounded-full border-2 border-slate-400 bg-white" />
        വെള്ള point — paper-ൽ click ചെയ്യൂ
        <span className="text-[11px] font-bold opacity-75">(Photoshop 3-ാമത്തെ dropper)</span>
      </button>

      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
        {DROPPERS.map((d) => (
          <button key={d.kind}
            onClick={() => { setArmed(armed === d.kind ? null : d.kind); void ensurePixels(); }}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-extrabold ring-1 transition ${
              armed === d.kind
                ? "bg-indigo-600 text-white ring-indigo-600"
                : "bg-white text-slate-700 ring-slate-300 hover:bg-indigo-100"
            }`}>
            <span className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-slate-400"
              style={{ background: d.dot }} />
            {d.labelMl}
            {levels[d.kind] ? " ✓" : ""}
          </button>
        ))}
      </div>

      {armedInfo && (
        <p className="mt-2 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white">
          💧 {armedInfo.labelMl}: {armedInfo.hintMl}
          <span className="block font-medium text-indigo-100">
            താഴത്തെ document preview-യിൽ click ചെയ്യൂ. Cancel ചെയ്യാൻ button വീണ്ടും അമർത്തൂ.
          </span>
        </p>
      )}

      {doc.warped && (
        <img src={doc.warped} alt={`${doc.label} — eyedropper preview`}
          draggable={false}
          className={`mt-2 w-full rounded-lg border bg-white object-contain ${
            armed ? "cursor-crosshair outline outline-2 outline-indigo-500" : ""
          }`}
          onPointerMove={(e) => { if (armed) void sampleAt(e).then(setHover); }}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => void pick(e as unknown as React.PointerEvent<HTMLImageElement>)} />
      )}

      {armed && hover && hoverResult && (
        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-700">
          <span className="inline-block h-5 w-8 rounded border border-slate-300"
            style={{ background: rgbCss(hover) }} />
          ഇപ്പോൾ: RGB {rgbText(hover)}
          <span aria-hidden>→</span>
          <span className="inline-block h-5 w-8 rounded border border-slate-300"
            style={{ background: rgbCss(hoverResult) }} />
          click ചെയ്താൽ: RGB {rgbText(hoverResult)}
        </p>
      )}

      {hasLevelsPoints(levels) && (
        <div className="mt-2 space-y-1">
          {DROPPERS.filter((d) => levels[d.kind]).map((d) => {
            const c = levels[d.kind] as Rgb;
            const mapped = levelsMapRgb(levels, c);
            return (
              <p key={d.kind} className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-700">
                <span className="inline-block h-4 w-6 rounded border border-slate-300"
                  style={{ background: rgbCss(c) }} />
                {d.labelMl}: RGB {rgbText(c)} → {rgbText(mapped)}
                <button aria-label={`${d.labelMl} remove`}
                  className="rounded px-1 text-red-600 hover:bg-red-50"
                  onClick={() => patch(doc.id, { levels: { ...levels, [d.kind]: null } })}>
                  <X size={14} />
                </button>
              </p>
            );
          })}
          <button
            onClick={() => { patch(doc.id, { levels: {} }); setArmed(null); }}
            className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-extrabold text-red-700 ring-1 ring-red-200 transition hover:bg-red-50">
            <RotateCcw size={14} /> Eyedropper reset (Auto Colour മാത്രം)
          </button>
        </div>
      )}
    </div>
  );
}

function ToolBtn({ children, icon, onClick }: {
  children: React.ReactNode; icon: React.ReactNode; onClick: () => void;
}) {
  return (
    <button onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-2.5 py-2 text-xs font-bold text-violet-800 ring-1 ring-violet-200 transition hover:bg-violet-100">
      {icon} {children}
    </button>
  );
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function pdfFirstPageToDataUrl(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url
  ).toString();
  const buf = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: buf }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width; canvas.height = viewport.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL("image/jpeg", 0.92);
}

/** Draggable 4-corner adjustment over the original photo. */
function AdjustCorners({ doc, onClose, onChange, onRedetect }: {
  doc: DocItem;
  onClose: () => void;
  onChange: (corners: Pt[]) => void;
  onRedetect: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const dragIdx = useRef<number | null>(null);

  const move = (clientX: number, clientY: number) => {
    if (dragIdx.current === null || !boxRef.current) return;
    const rect = boxRef.current.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    const next = doc.corners.map((p, i) => (i === dragIdx.current ? { x, y } : p));
    onChange(next);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-3xl rounded-2xl bg-white p-4 shadow-2xl">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="mr-auto font-extrabold">Corner ശരിയാക്കൂ — {doc.label}</h2>
          <button onClick={onRedetect}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-3 py-2 text-xs font-bold text-violet-800 ring-1 ring-violet-200 hover:bg-violet-100">
            <Wand2 size={15} /> Auto detect
          </button>
          <button onClick={onClose}
            className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-extrabold text-white hover:bg-violet-500">
            Done ✓
          </button>
        </div>
        <p className="mb-2 text-xs font-medium text-slate-500">
          നീല corner-കൾ document-ന്റെ 4 മൂലയിലേക്ക് വലിച്ചു വെക്കൂ.
        </p>
        <div ref={boxRef} className="relative mx-auto w-fit max-w-full touch-none select-none overflow-hidden rounded-xl bg-slate-100"
          onPointerMove={(e) => move(e.clientX, e.clientY)}
          onPointerUp={() => { dragIdx.current = null; }}
          onPointerLeave={() => { dragIdx.current = null; }}>
          <img src={doc.src} alt={doc.label} draggable={false}
            className="max-h-[65dvh] w-auto max-w-full" />
          <svg className="pointer-events-none absolute inset-0 h-full w-full"
            viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon
              points={doc.corners.map((p) => `${p.x * 100},${p.y * 100}`).join(" ")}
              fill="rgba(124,58,237,0.18)" stroke="#2563eb" strokeWidth={0.6} />
          </svg>
          {doc.corners.map((p, i) => (
            <button key={i} aria-label={`Corner ${i + 1}`}
              className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-[3px] border-white bg-blue-600 shadow-lg active:cursor-grabbing"
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              onPointerDown={(e) => { e.preventDefault(); dragIdx.current = i; }} />
          ))}
        </div>
      </div>
    </div>
  );
}
