"use client";

/* Document Auto Crop — staff tool that auto-detects a document photo
   (e.g. from WhatsApp), straightens it and makes it print-ready on an
   A4 sheet. Better than Sharda Tools: a document is never squashed or
   stretched, and its type is suggested from the aspect ratio.
   Everything runs in the browser — documents are never uploaded. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Camera, Copy, Crop, Download, FileImage, ImagePlus, Loader2,
  Maximize, Minus, Pipette, Plus, Printer, RefreshCw, RotateCcw, RotateCw,
  ShieldCheck, Sparkles, Trash2, TriangleAlert, Wand2, X,
} from "lucide-react";
import {
  canvasToRgba, imageToCanvas, loadImageEl, perspectiveOutputSize,
  rgbaToCanvas, warpPerspective, type Rgba,
} from "@/app/dashboard/lib/photoEnhance";
import {
  PRESETS, applyLevelsEyedropperRgba, autoColourRgba, detectDocumentCorners,
  enhanceRgba, fitInsideBox, hasLevelsPoints, isSpreadAspect, orderCorners,
  quadAspect, ratioMismatch, sampleAverageRgba, suggestPreset,
  type ColourStrength, type LevelsPoints, type Preset, type Pt, type Rgb,
} from "./documentCropCore";
import {
  copyPlacementToSheet, deleteSheet, movePlacementToSheet, normalizeSheets,
  resizeFromCorner, type Corner,
} from "./sheetOps";
import { confirmPopup } from "@/lib/components/AppPopup";

type EnhanceMode = "none" | "auto" | "xerox";

type DocItem = {
  id: string;
  label: string;
  slot?: number; // 0 = First Page, 1 = Second Page, 2+ = extra pages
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
  fromPdf?: boolean; // imported from a PDF file (all pages)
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

async function buildDoc(
  label: string, src: string, opts?: { fromPdf?: boolean }
): Promise<DocItem> {
  const fromPdf = !!opts?.fromPdf;
  const img = await loadImageEl(src);
  const imgAspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  // A clean A4 PDF page is already the full page: never let corner
  // detection crop into the text. Whole page = the document.
  const isA4Ratio =
    Math.abs(imgAspect - 210 / 297) / (210 / 297) <= 0.05 ||
    Math.abs(imgAspect - 297 / 210) / (297 / 210) <= 0.05;
  if (fromPdf && isA4Ratio) {
    return {
      id: nextId(), label, src,
      w: img.naturalWidth, h: img.naturalHeight,
      corners: [
        { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 },
      ],
      detected: true, confidence: 1,
      presetId: "a4",
      customW: 178, customH: 76,
      enhance: "auto", colourStrength: "normal", levels: {},
      straighten: true, scale: 1, fromPdf,
      warped: "", warpedOriginal: "", aspect: imgAspect,
    };
  }
  const { det, smallW, smallH } = await detectOnSrc(src);
  const corners: Pt[] = det
    ? det.corners.map((p) => ({ x: p.x / smallW, y: p.y / smallH }))
    : fromPdf
      ? [
          { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 },
        ]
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
    // A4 portrait (ratio ~0.707) auto-recognises as A4 Full Page.
    presetId: det || fromPdf
      ? (isSpreadAspect(aspect) && !fromPdf ? "a4" : suggestion.presetId)
      : "id",
    customW: 178, customH: 76,
    enhance: "auto", colourStrength: "normal", levels: {}, straighten: true, scale: 1,
    fromPdf,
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

type Placement = { doc: DocItem; x: number; y: number; w: number; h: number; rot?: number };
/** Free-canvas placement (Photoshop-style): staff dragged / resized /
 *  rotated this image on the sheet. mm from sheet top-left, rot degrees. */
type FreePlacement = { docId: string; sheet: number; x: number; y: number; w: number; h: number; rot: number };
export type Sheet = { orientation: SheetOrientation; placements: Placement[] };
const dimsOf = (o: SheetOrientation) => (o === "landscape" ? A4_LANDSCAPE : A4_PORTRAIT);

/** Layout documents on A4 sheets (mm), one orientation per sheet.
 *  Never distorts: each document keeps its detected aspect.
 *  - A4 / full-page doc: its OWN sheet, fitted edge-to-edge with only a
 *    small print margin; landscape A4 photo -> landscape sheet.
 *  - Booklet spreads: rows on a landscape sheet (Front top, Back below).
 *  - ID cards etc.: flow-packed on portrait sheets (front/back together).
 *  Mixed types therefore flow sensibly sheet by sheet, in order. */
function layoutSheets(
  docs: DocItem[], margin: number, gap: number, stacked: boolean,
  orientationMode: "auto" | SheetOrientation = "auto"
): Sheet[] {
  const forced = orientationMode !== "auto" ? orientationMode : null;
  const sheets: Sheet[] = [];
  let cur: Sheet | null = null;
  let cx = margin, cy = margin, rowH = 0;
  const close = () => {
    if (cur && cur.placements.length) sheets.push(cur);
    cur = null; cx = margin; cy = margin; rowH = 0;
  };
  const ensure = (o: SheetOrientation): Sheet => {
    if (cur && cur.orientation !== o) close();
    if (!cur) { cur = { orientation: o, placements: [] }; cx = margin; cy = margin; rowH = 0; }
    return cur;
  };

  for (const doc of docs) {
    const preset = presetOf(doc);

    if (preset.fullPage) {
      // Full A4 page: own sheet, full fit, small print margin only.
      close();
      const o: SheetOrientation = forced ?? (doc.aspect >= 1 ? "landscape" : "portrait");
      const dims = dimsOf(o);
      const m = Math.min(margin, 5);
      const innerW = dims.w - m * 2, innerH = dims.h - m * 2;
      const fit = fitInsideBox(innerW, innerH, doc.aspect);
      let w = Math.min(innerW, fit.w * doc.scale);
      let h = w / doc.aspect;
      if (h > innerH) { h = innerH; w = h * doc.aspect; }
      sheets.push({
        orientation: o,
        placements: [{ doc, x: (dims.w - w) / 2, y: (dims.h - h) / 2, w, h }],
      });
      continue;
    }

    if (preset.spread) {
      const sheet = ensure(forced ?? "landscape");
      const dims = dimsOf(sheet.orientation);
      const innerW = dims.w - margin * 2, innerH = dims.h - margin * 2;
      if (cx > margin) { cx = margin; cy += rowH + gap; rowH = 0; }
      const boxH = Math.min((innerH - gap) / 2, preset.hMm * doc.scale * 1.6);
      const fit = fitInsideBox(innerW, Math.max(boxH, 40), doc.aspect);
      if (cy + fit.h > dims.h - margin + 0.01 && sheet.placements.length) {
        close();
        const next = ensure(forced ?? "landscape");
        next.placements.push({
          doc, x: margin + (innerW - fit.w) / 2, y: margin, w: fit.w, h: fit.h,
        });
        cy = margin + fit.h + gap; cx = margin; rowH = 0;
        continue;
      }
      sheet.placements.push({
        doc, x: margin + (innerW - fit.w) / 2, y: cy, w: fit.w, h: fit.h,
      });
      cy += fit.h + gap; cx = margin; rowH = 0;
      continue;
    }

    // Normal document (ID card, ration, cheque, custom...): pack flow.
    let sheet = ensure(forced ?? "portrait");
    let dims = dimsOf(sheet.orientation);
    let innerW = dims.w - margin * 2, innerH = dims.h - margin * 2;
    const boxW = Math.min(preset.wMm * doc.scale, innerW);
    const boxH = Math.min(preset.hMm * doc.scale, innerH);
    const fit = fitInsideBox(boxW, boxH, doc.aspect);
    const w = fit.w, h = fit.h;
    if (stacked && sheet.placements.length && cx > margin) { cx = margin; cy += rowH + gap; rowH = 0; }
    if (cx + w > dims.w - margin + 0.01 && cx > margin) { cx = margin; cy += rowH + gap; rowH = 0; }
    if (cy + h > dims.h - margin + 0.01 && sheet.placements.length) {
      close();
      sheet = ensure(forced ?? "portrait");
      dims = dimsOf(sheet.orientation);
      innerW = dims.w - margin * 2; innerH = dims.h - margin * 2;
    }
    sheet.placements.push({ doc, x: cx, y: cy, w, h });
    cx += w + gap;
    rowH = Math.max(rowH, h);
  }
  close();
  return sheets.length
    ? sheets
    : [{ orientation: forced ?? "portrait", placements: [] }];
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
    if (p.rot) {
      ctx.save();
      ctx.translate((p.x + p.w / 2) * mm, (p.y + p.h / 2) * mm);
      ctx.rotate((p.rot * Math.PI) / 180);
      ctx.drawImage(img, (-p.w / 2) * mm, (-p.h / 2) * mm, p.w * mm, p.h * mm);
      ctx.restore();
    } else {
      ctx.drawImage(img, p.x * mm, p.y * mm, p.w * mm, p.h * mm);
    }
  }
  return canvas;
}

function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}

/** Small status chips under a document box. */
function DocChips({ doc, onFix }: { doc: DocItem; onFix: () => void }) {
  const isA4 = presetOf(doc).fullPage;
  const landscape = doc.spreadAuto || presetOf(doc).spread || (isA4 && doc.aspect > 1);
  return (
    <div className="mt-2 flex flex-wrap justify-center gap-1">
      {doc.detected
        ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-emerald-700 ring-1 ring-emerald-200">Auto Crop ✓</span>
        : <button className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-800 ring-1 ring-amber-300"
            onClick={(e) => { e.stopPropagation(); onFix(); }}>
            ⚠ Fix corners
          </button>}
      {isA4 && (
        <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-extrabold text-violet-800 ring-1 ring-violet-200">A4 Page ✓</span>
      )}
      {doc.enhance === "auto" && (
        <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-extrabold text-sky-800 ring-1 ring-sky-200">Auto Colour ✓</span>
      )}
      {landscape && (
        <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-extrabold text-teal-800 ring-1 ring-teal-200">Landscape ✓</span>
      )}
    </div>
  );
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
  // Drag-enter/leave fire for every child element; a depth counter
  // keeps the drop highlight steady instead of flickering.
  const dragDepth = useRef(0);
  const [compareId, setCompareId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<string | null>(null);
  const slotRef = useRef<HTMLInputElement>(null);
  const slotIndex = useRef(0);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [levelsOpen, setLevelsOpen] = useState<DropperKind | null>(null);
  // Free canvas (Photoshop-style): null = automatic layout. First drag /
  // resize / rotate / add snapshots the auto layout, then staff arrange
  // freely. "Auto arrange" returns to automatic.
  const [free, setFree] = useState<FreePlacement[] | null>(null);
  const [freeOrient, setFreeOrient] = useState<SheetOrientation[]>([]);
  const [zoom, setZoom] = useState(1);
  // Undo snapshot for Delete Sheet (one level, shown as an Undo bar).
  const [undoDelete, setUndoDelete] = useState<{
    docs: DocItem[]; free: FreePlacement[] | null;
    freeOrient: SheetOrientation[]; selectedId: string | null; sheetIdx: number;
  } | null>(null);

  const selected = docs.find((d) => d.id === selectedId) || docs[0] || null;
  // One orientation per sheet (Auto): A4 page = own full sheet (landscape
  // A4 photo -> landscape sheet), booklet spreads = landscape rows,
  // ID cards pack on portrait. Staff can force Portrait/Landscape in
  // Sheet layout.
  const autoSheets = useMemo(
    () => layoutSheets(docs, margin, gap, stacked, orientationMode),
    [docs, margin, gap, stacked, orientationMode]
  );
  const sheets: Sheet[] = useMemo(() => {
    if (!free) return autoSheets;
    const byId = new Map(docs.map((d) => [d.id, d]));
    const count = Math.max(1, freeOrient.length, ...free.map((f) => f.sheet + 1));
    return Array.from({ length: count }, (_, si) => ({
      orientation: freeOrient[si] || "portrait",
      placements: free
        .filter((f) => f.sheet === si && byId.has(f.docId))
        .map((f) => ({ doc: byId.get(f.docId) as DocItem, x: f.x, y: f.y, w: f.w, h: f.h, rot: f.rot })),
    })).filter((s, si) => s.placements.length || si === 0);
  }, [free, freeOrient, docs, autoSheets]);

  const snapshotFree = useCallback((): FreePlacement[] => {
    if (free) return free;
    const snap: FreePlacement[] = [];
    autoSheets.forEach((sheet, si) =>
      sheet.placements.forEach((p) =>
        snap.push({ docId: p.doc.id, sheet: si, x: p.x, y: p.y, w: p.w, h: p.h, rot: 0 })
      )
    );
    setFreeOrient(autoSheets.map((s) => s.orientation));
    setFree(snap);
    return snap;
  }, [free, autoSheets]);

  const updateFree = useCallback((docId: string, p: Partial<FreePlacement>) => {
    const base = snapshotFree();
    setFree(base.map((f) => (f.docId === docId ? { ...f, ...p } : f)));
  }, [snapshotFree]);
  const sheetRefs = useRef<(HTMLElement | null)[]>([]);
  const [sheetIdx, setSheetIdx] = useState(0);
  const currentSheetIdx = Math.min(sheetIdx, Math.max(0, sheets.length - 1));
  const currentOrientation = sheets[currentSheetIdx]?.orientation || "portrait";
  /** Portrait/Landscape page toggle: ONLY the page changes. Images
   *  keep exact size/position/rotation — x/y are clamped into the
   *  new page only if they would fall outside it (minimal move).
   *  Automatic orientation stands until staff switches. PDF/print/
   *  JPG already follow sheet.orientation, so output matches. */
  const chooseOrientation = useCallback((o: SheetOrientation) => {
    setOrientationMode(o);
    const si = Math.min(sheetIdx, Math.max(0, sheets.length - 1));
    if ((sheets[si]?.orientation || "portrait") === o) return;
    const base = snapshotFree();
    const dims = dimsOf(o);
    setFreeOrient((prev) => {
      const next = sheets.map((s, i) => prev[i] || s.orientation);
      next[si] = o;
      return next;
    });
    setFree(base.map((f) => (f.sheet !== si ? f : {
      ...f,
      x: Math.min(Math.max(0, f.x), Math.max(0, dims.w - f.w)),
      y: Math.min(Math.max(0, f.y), Math.max(0, dims.h - f.h)),
    })));
  }, [sheetIdx, sheets, snapshotFree]);
  const goSheet = (i: number) => {
    const next = Math.min(sheets.length - 1, Math.max(0, i));
    setSheetIdx(next);
    sheetRefs.current[next]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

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
    index === 0 ? "First Page / Front" : index === 1 ? "Second Page / Back" : `Page ${index + 1}`;

  // Two landscape spread-ratio PHOTOS (front+back) = passport/ration
  // booklet -> auto-apply spread preset + landscape sheet. One alone
  // stays A4 (full landscape sheet; suggestion in Adjust). PDF pages
  // are never booklet spreads — a landscape A4 PDF stays A4.
  const applySpreadAuto = (combined: DocItem[]): DocItem[] => {
    const candidates = combined.filter(
      (d) => d.detected && !d.fromPdf && isSpreadAspect(d.aspect) && !d.presetTouched
    );
    if (candidates.length < 2) {
      // e.g. one spread removed: the other goes back to full A4.
      return combined.map((d) =>
        d.spreadAuto && !d.presetTouched
          ? { ...d, presetId: "a4", spreadAuto: false }
          : d
      );
    }
    const candIds = new Set(candidates.map((d) => d.id));
    return combined.map((d) =>
      candIds.has(d.id) ? { ...d, presetId: "passport-spread", spreadAuto: true } : d
    );
  };

  const slotDoc = (index: number) => docs.find((d) => d.slot === index);

  const MAX_PDF_PAGES = 20;

  /** Import photos and/or PDFs. A PDF brings ALL its pages (max 20),
   *  each page its own document/sheet, in order. preferredSlot is the
   *  First/Second box the file was dropped on (replaces that box, extra
   *  PDF pages flow into the next free slots). */
  const importFiles = useCallback(async (
    files: FileList | File[], preferredSlot?: number
  ) => {
    const list = Array.from(files);
    if (!list.length) return;
    setBusy("Detecting document…");
    setMessage("");
    try {
      const base = preferredSlot === undefined
        ? docs
        : docs.filter((d) => d.slot !== preferredSlot);
      const usedSlots = new Set(base.map((d) => d.slot ?? -1));
      const nextSlot = () => {
        let slot = 0;
        while (usedSlots.has(slot)) slot++;
        usedSlots.add(slot);
        return slot;
      };
      const newDocs: DocItem[] = [];
      const notes: string[] = [];
      let first = true;
      for (const file of list) {
       try {
        const lowerName = file.name.toLowerCase();
        const isPdf = file.type === "application/pdf" ||
          lowerName.endsWith(".pdf");
        const isHeic = file.type === "image/heic" || file.type === "image/heif" ||
          lowerName.endsWith(".heic") || lowerName.endsWith(".heif");
        let pages: { src: string; fromPdf: boolean }[] = [];
        if (isHeic) {
          // Chrome/Firefox cannot decode iPhone HEIC photos. Say so
          // plainly instead of failing the whole batch silently.
          notes.push("HEIC photo cannot open here. Please send it as JPG (WhatsApp photo works).");
          continue;
        } else if (isPdf) {
          const { srcs, total } = await pdfPagesToDataUrls(file, MAX_PDF_PAGES);
          pages = srcs.map((src) => ({ src, fromPdf: true }));
          if (total > MAX_PDF_PAGES)
            notes.push(`Only first ${MAX_PDF_PAGES} pages added.`);
          else if (total > 1)
            notes.push(`${total} Pages added ✅`);
        } else if (file.type.startsWith("image/") ||
                   /\.(jpe?g|png|webp|gif|bmp|avif)$/.test(lowerName)) {
          pages = [{ src: await fileToDataUrl(file), fromPdf: false }];
        } else {
          notes.push("Please add a JPG / PNG / WEBP photo or a PDF only.");
          continue;
        }
        for (const page of pages) {
          const slot = first && preferredSlot !== undefined
            ? (usedSlots.add(preferredSlot), preferredSlot)
            : nextSlot();
          first = false;
          const doc = await buildDoc(labelFor(slot), page.src, { fromPdf: page.fromPdf });
          doc.slot = slot;
          newDocs.push(doc);
          if (!doc.detected)
            notes.push("Could not find the document automatically — drag the blue corners to its 4 corners.");
        }
       } catch {
         // One bad file must not lose the rest of the batch.
         notes.push(`Could not open "${file.name}". Please try a JPG/PNG photo or PDF.`);
       }
      }
      if (newDocs.length) {
        const combined = [...base, ...newDocs].sort(
          (a, b) => (a.slot ?? 99) - (b.slot ?? 99)
        );
        setDocs(applySpreadAuto(combined));
        setSelectedId(newDocs[0].id);
        if (free) {
          // Free canvas: new image lands on the current sheet, ready
          // to drag anywhere (Photoshop-style + Add Image).
          const dims = dimsOf(freeOrient[sheetIdx] || "portrait");
          setFree((prev) => [
            ...(prev || []),
            ...newDocs.map((d, i) => {
              const preset = presetOf(d);
              const fit = fitInsideBox(
                Math.min(preset.wMm, dims.w - 20),
                Math.min(preset.hMm, dims.h - 20),
                d.aspect
              );
              return {
                docId: d.id, sheet: sheetIdx,
                x: Math.max(5, (dims.w - fit.w) / 2 + i * 8),
                y: Math.max(5, (dims.h - fit.h) / 2 + i * 8),
                w: fit.w, h: fit.h, rot: 0,
              };
            }),
          ]);
        } else {
          setSheetIdx(0);
        }
        // Never silently do nothing: if detection failed, show the
        // drag handles straight away.
        const undetected = newDocs.find((d) => !d.detected);
        if (undetected) setAdjustId(undetected.id);
      }
      if (notes.length) setMessage([...new Set(notes)].join(" "));
    } catch {
      setMessage("Could not open this file. Please try another photo.");
    } finally {
      setBusy("");
    }
  }, [docs, free, freeOrient, sheetIdx]);

  const addFiles = useCallback(
    (files: FileList | File[]) => importFiles(files),
    [importFiles]
  );

  // Paste from clipboard (WhatsApp Web: right-click photo -> Copy
  // image, then Ctrl+V here; also a file copied in Explorer).
  // Chrome fills clipboardData.files; some Firefox builds only fill
  // clipboardData.items, so read both (files first, no duplicates).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const dt = e.clipboardData;
      if (!dt) return;
      let files = Array.from(dt.files || []);
      if (!files.length) {
        files = Array.from(dt.items || [])
          .filter((item) => item.kind === "file")
          .map((item) => item.getAsFile())
          .filter((f): f is File => !!f);
      }
      if (files.length) { e.preventDefault(); void addFiles(files); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  const replaceDoc = async (id: string, file: File) => {
    const old = docs.find((d) => d.id === id);
    const isPdf = file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");
    if (isPdf) {
      // Multi-page PDF replaces this box and adds the rest as pages.
      await importFiles([file], old?.slot ?? 0);
      return;
    }
    setBusy("Detecting document…");
    try {
      const src = await fileToDataUrl(file);
      const fresh = await buildDoc(old?.label || "Document", src);
      setDocs((prev) => applySpreadAuto(prev.map((d) => (d.id === id ? { ...fresh, id, slot: old?.slot, enhance: old?.enhance ?? fresh.enhance, colourStrength: old?.colourStrength ?? fresh.colourStrength, levels: old?.levels ?? {} } : d))));
      setSelectedId(id);
    } catch {
      setMessage("Could not open this file.");
    } finally { setBusy(""); }
  };

  const openSlot = (index: number) => {
    slotIndex.current = index;
    slotRef.current?.click();
  };

  const handleSlotFile = async (index: number, file: File) => {
    // Drop/click on First or Second box: that box gets the first
    // photo/PDF page, extra PDF pages become Page 3, 4, ...
    await importFiles([file], index);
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
    const fresh = await buildDoc(doc.label, canvas.toDataURL("image/jpeg", 0.92), { fromPdf: doc.fromPdf });
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...fresh, id: doc.id, slot: doc.slot, presetId: doc.presetId, presetTouched: doc.presetTouched, spreadAuto: doc.spreadAuto, scale: doc.scale, enhance: doc.enhance, colourStrength: doc.colourStrength, levels: doc.levels } : d)));
  };

  const redetect = async (doc: DocItem) => {
    const fresh = await buildDoc(doc.label, doc.src, { fromPdf: doc.fromPdf });
    setDocs((prev) => applySpreadAuto(prev.map((d) => (d.id === doc.id ? { ...fresh, id: doc.id, slot: doc.slot, scale: doc.scale, enhance: doc.enhance, colourStrength: doc.colourStrength, levels: doc.levels } : d))));
    if (!fresh.detected)
      setMessage("Could not find the document automatically — drag the blue corners to its 4 corners.");
  };

  const exportPdf = async () => {
    if (!docs.length) return;
    setBusy("Creating A4 PDF…");
    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({
        unit: "mm", format: "a4", orientation: sheets[0].orientation,
      });
      for (let i = 0; i < sheets.length; i++) {
        const sheet = sheets[i];
        if (i > 0) pdf.addPage("a4", sheet.orientation);
        const canvas = await renderSheetCanvas(sheet.placements, sheet.orientation);
        const dims = dimsOf(sheet.orientation);
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, dims.w, dims.h);
      }
      pdf.save("AKSHAYA-Document-Auto-Crop-A4.pdf");
      setMessage(sheets.length > 1
        ? `A4 PDF downloaded ✅ (${sheets.length} Sheets)`
        : "A4 PDF downloaded ✅");
    } finally { setBusy(""); }
  };

  const exportJpg = async () => {
    if (!docs.length) return;
    setBusy("Creating JPG…");
    try {
      for (let i = 0; i < sheets.length; i++) {
        const canvas = await renderSheetCanvas(sheets[i].placements, sheets[i].orientation);
        download(canvas.toDataURL("image/jpeg", 0.92),
          `AKSHAYA-Document-Sheet${i + 1}.jpg`);
      }
      setMessage(sheets.length > 1
        ? `JPG downloaded ✅ (${sheets.length} Sheets, 300 DPI)`
        : sheets[0].orientation === "landscape"
          ? "JPG downloaded ✅ (3508 × 2480, Landscape, 300 DPI)"
          : "JPG downloaded ✅ (2480 × 3508, 300 DPI)");
    } finally { setBusy(""); }
  };

  const printSheets = async () => {
    if (!docs.length) return;
    setBusy("Preparing print…");
    try {
      const pages: { src: string; orientation: SheetOrientation }[] = [];
      for (const sheet of sheets) {
        const canvas = await renderSheetCanvas(sheet.placements, sheet.orientation);
        pages.push({
          src: canvas.toDataURL("image/jpeg", 0.92),
          orientation: sheet.orientation,
        });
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
      doc.write(`<html><head><style>@page portrait{size:A4 portrait;margin:0}@page landscape{size:A4 landscape;margin:0}html,body{margin:0;padding:0}img{display:block;page-break-after:always}.p{page:portrait;width:210mm;height:297mm}.l{page:landscape;width:297mm;height:210mm}</style></head><body>${pages.map((pg) => `<img class="${pg.orientation === "landscape" ? "l" : "p"}" src="${pg.src}">`).join("")}</body></html>`);
      doc.close();
      iframe.onload = () => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => iframe.remove(), 2000);
      };
    } finally { setBusy(""); }
  };

  const duplicateSelected = () => {
    if (!selected) return;
    const base = snapshotFree();
    const orig = base.find((f) => f.docId === selected.id);
    const slot = Math.max(0, ...docs.map((d) => (d.slot ?? 0) + 1));
    const copy: DocItem = { ...selected, id: nextId(), slot, label: labelFor(slot) };
    setDocs((prev) => [...prev, copy]);
    setFree([
      ...base,
      orig
        ? { ...orig, docId: copy.id, x: orig.x + 8, y: orig.y + 8 }
        : { docId: copy.id, sheet: sheetIdx, x: 15, y: 15, w: 100, h: 100 / copy.aspect, rot: 0 },
    ]);
    setSelectedId(copy.id);
  };

  const deleteSelected = () => {
    if (!selected) return;
    setDocs((prev) => applySpreadAuto(prev.filter((d) => d.id !== selected.id)));
    setFree((prev) => (prev ? prev.filter((f) => f.docId !== selected.id) : prev));
  };

  /** Which sheet the selected image sits on (auto or free layout). */
  const selectedSheetIdx = selected
    ? Math.max(0, sheets.findIndex((s) => s.placements.some((p) => p.doc.id === selected.id)))
    : 0;

  /** Move / copy the selected image to another sheet (or a new one).
   *  Size, rotation and crop are kept; the image is clamped inside
   *  the target sheet. Works even when the target sheet is off-screen. */
  const moveSelectedToSheet = (target: number, copy: boolean) => {
    if (!selected) return;
    const base = snapshotFree();
    const orientations = sheets.map((s) => s.orientation);
    const isNewSheet = target >= sheets.length;
    const targetOrientation = isNewSheet
      ? orientations[selectedSheetIdx] || "portrait"
      : orientations[target];
    const targetDims = dimsOf(targetOrientation);
    if (copy) {
      const slot = Math.max(0, ...docs.map((d) => (d.slot ?? 0) + 1));
      const docCopy: DocItem = { ...selected, id: nextId(), slot, label: labelFor(slot) };
      setDocs((prev) => [...prev, docCopy]);
      setFree(copyPlacementToSheet(base, selected.id, docCopy.id, target, targetDims));
      if (isNewSheet) setFreeOrient([...orientations, targetOrientation]);
      setSelectedId(docCopy.id);
      setSheetIdx(target);
      setMessage(`Copied to Sheet ${target + 1} ✅`);
      return;
    }
    const moved = movePlacementToSheet(base, selected.id, target, targetDims);
    const nextOrient = isNewSheet ? [...orientations, targetOrientation] : orientations;
    // Source sheet may now be empty: compact indices + orientations.
    const norm = normalizeSheets(moved, nextOrient);
    setFree(norm.placements);
    setFreeOrient(norm.orientations);
    const landed = norm.placements.find((f) => f.docId === selected.id);
    setSheetIdx(landed ? landed.sheet : target);
    setMessage(`Moved to Sheet ${(landed ? landed.sheet : target) + 1} ✅`);
  };

  /** Delete a whole sheet/page (e.g. one page of a 2-page PDF).
   *  Animated in-site confirm + one-level Undo. Remaining sheets
   *  keep their images, order and orientation; print/PDF follow. */
  const deleteSheetAt = async (si: number) => {
    const sheet = sheets[si];
    if (!sheet) return;
    const count = sheet.placements.length;
    const ok = await confirmPopup(
      sheets.length > 1
        ? `Sheet ${si + 1} delete ചെയ്യട്ടെ? അതിലെ ${count} page/image പോകും. ബാക്കി sheets അതുപോലെ ഇരിക്കും.`
        : `ഈ sheet-ലെ ${count} page/image delete ചെയ്യട്ടെ?`,
      { danger: true, confirmLabel: "Delete Sheet", cancelLabel: "Cancel" }
    );
    if (!ok) return;
    setUndoDelete({ docs, free, freeOrient, selectedId, sheetIdx });
    const base = snapshotFree();
    const result = deleteSheet(base, sheets.map((s) => s.orientation), si);
    const remaining = docs.filter((d) => !result.removedDocIds.includes(d.id));
    setDocs(applySpreadAuto(remaining));
    if (!remaining.length) {
      setFree(null);
      setFreeOrient([]);
      setSelectedId(null);
      setSheetIdx(0);
    } else {
      setFree(result.placements);
      setFreeOrient(result.orientations);
      if (selected && result.removedDocIds.includes(selected.id)) {
        setSelectedId(remaining[0].id);
      }
      setSheetIdx(Math.min(si, Math.max(0, result.orientations.length - 1)));
    }
    setMessage(`Sheet ${si + 1} deleted — Undo വേണമെങ്കിൽ താഴെ കാണും`);
  };

  /** Delete one page/image (e.g. one page of a 2-page PDF) from its
   *  thumbnail, with confirm + Undo. Other pages stay intact. */
  const deleteDocPage = async (doc: DocItem) => {
    const ok = await confirmPopup(
      `${doc.label} delete ചെയ്യട്ടെ? ബാക്കി pages അതുപോലെ ഇരിക്കും.`,
      { danger: true, confirmLabel: "Delete Page", cancelLabel: "Cancel" }
    );
    if (!ok) return;
    setUndoDelete({ docs, free, freeOrient, selectedId, sheetIdx });
    setDocs((prev) => applySpreadAuto(prev.filter((d) => d.id !== doc.id)));
    if (free) {
      const kept = free.filter((f) => f.docId !== doc.id);
      if (kept.length) {
        const norm = normalizeSheets(kept, sheets.map((s) => s.orientation));
        setFree(norm.placements);
        setFreeOrient(norm.orientations);
      } else {
        setFree(null);
        setFreeOrient([]);
      }
    }
    if (selectedId === doc.id) {
      const rest = docs.filter((d) => d.id !== doc.id);
      setSelectedId(rest[0]?.id ?? null);
    }
    setMessage(`${doc.label} deleted — Undo താഴെ കാണും`);
  };

  const undoDeleteSheet = () => {
    if (!undoDelete) return;
    setDocs(undoDelete.docs);
    setFree(undoDelete.free);
    setFreeOrient(undoDelete.freeOrient);
    setSelectedId(undoDelete.selectedId);
    setSheetIdx(undoDelete.sheetIdx);
    setUndoDelete(null);
    setMessage("Sheet തിരിച്ചു വന്നു ✅");
  };

  // Free-canvas pointer drag: move / corner resize (free size; hold
  // Shift to keep shape) / rotate handle. mm math from the sheet rect,
  // so zoom and screen-fit never skew it.
  const dragRef = useRef<{
    id: string; mode: "move" | "resize" | "rotate"; corner: Corner;
    startX: number; startY: number; orig: FreePlacement;
    rect: DOMRect; dims: { w: number; h: number };
    grabDX: number; grabDY: number;
    base: FreePlacement[]; orientations: SheetOrientation[];
    last: FreePlacement;
  } | null>(null);

  const startDrag = (
    e: React.PointerEvent, p: Placement, si: number,
    mode: "move" | "resize" | "rotate", corner: Corner = "se"
  ) => {
    e.preventDefault(); e.stopPropagation();
    setSelectedId(p.doc.id); setSheetIdx(si);
    const sheetEl = (e.currentTarget as HTMLElement).closest("[data-sheet]") as HTMLElement | null;
    if (!sheetEl) return;
    const base = snapshotFree();
    const orig = base.find((f) => f.docId === p.doc.id) || {
      docId: p.doc.id, sheet: si, x: p.x, y: p.y, w: p.w, h: p.h, rot: p.rot || 0,
    };
    const rect = sheetEl.getBoundingClientRect();
    const dims = dimsOf(sheets[si].orientation);
    dragRef.current = {
      id: p.doc.id, mode, corner, startX: e.clientX, startY: e.clientY,
      orig: { ...orig }, rect, dims,
      grabDX: ((e.clientX - rect.left) / rect.width) * dims.w - orig.x,
      grabDY: ((e.clientY - rect.top) / rect.height) * dims.h - orig.y,
      base, orientations: sheets.map((s) => s.orientation),
      last: { ...orig },
    };
    const move = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const mmX = ((ev.clientX - d.startX) / d.rect.width) * d.dims.w;
      const mmY = ((ev.clientY - d.startY) / d.rect.height) * d.dims.h;
      if (d.mode === "move") {
        // Dragging over another visible sheet moves the image onto
        // that sheet (Sheet 1 -> Sheet 2 and back).
        let target = d.orig.sheet;
        let tRect = d.rect;
        let tDims = d.dims;
        sheetRefs.current.forEach((fig, ti) => {
          const el = fig?.querySelector("[data-sheet]") as HTMLElement | null;
          if (!el) return;
          const r = el.getBoundingClientRect();
          if (ev.clientX >= r.left && ev.clientX <= r.right &&
              ev.clientY >= r.top && ev.clientY <= r.bottom) {
            target = ti; tRect = r;
            tDims = dimsOf(d.orientations[ti] || "portrait");
          }
        });
        const px = ((ev.clientX - tRect.left) / tRect.width) * tDims.w;
        const py = ((ev.clientY - tRect.top) / tRect.height) * tDims.h;
        d.last = {
          ...d.orig, sheet: target,
          x: Math.min(tDims.w - 10, Math.max(-d.orig.w + 10, px - d.grabDX)),
          y: Math.min(tDims.h - 10, Math.max(-d.orig.h + 10, py - d.grabDY)),
        };
        updateFree(d.id, { sheet: d.last.sheet, x: d.last.x, y: d.last.y });
      } else if (d.mode === "resize") {
        const r = resizeFromCorner(d.orig, d.corner, mmX, mmY, ev.shiftKey);
        d.last = r;
        updateFree(d.id, { x: r.x, y: r.y, w: r.w, h: r.h });
      } else {
        const cx = d.rect.left + ((d.orig.x + d.orig.w / 2) / d.dims.w) * d.rect.width;
        const cy = d.rect.top + ((d.orig.y + d.orig.h / 2) / d.dims.h) * d.rect.height;
        const ang = (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI + 90;
        d.last = { ...d.orig, rot: Math.round(ang * 10) / 10 };
        updateFree(d.id, { rot: d.last.rot });
      }
    };
    const up = () => {
      const d = dragRef.current;
      dragRef.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      // Landed on another sheet: compact indices if the source
      // sheet is now empty, and follow the image to its sheet.
      if (d && d.mode === "move" && d.last.sheet !== d.orig.sheet) {
        const list = d.base.map((f) => (f.docId === d.id ? d.last : f));
        const norm = normalizeSheets(list, d.orientations);
        setFree(norm.placements);
        setFreeOrient(norm.orientations);
        const landed = norm.placements.find((f) => f.docId === d.id);
        if (landed) {
          setSheetIdx(landed.sheet);
          setMessage(`Moved to Sheet ${landed.sheet + 1} ✅`);
        }
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const adjustDoc = docs.find((d) => d.id === adjustId) || null;

  return (
    <div
      className="relative flex h-full flex-col overflow-hidden bg-gradient-to-br from-indigo-50 via-white to-fuchsia-50 text-slate-800 dark:bg-slate-950 dark:bg-none dark:text-slate-100"
      onDragEnter={(e) => {
        if (!Array.from(e.dataTransfer?.types || []).includes("Files")) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragOver(true);
      }}
      onDragOver={(e) => { e.preventDefault(); }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDragOver(false);
        if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files);
      }}
    >
      {/* Full-page drop highlight while dragging a photo/PDF in from
          the desktop. pointer-events-none so the drop lands below. */}
      {dragOver && (
        <div className="pointer-events-none absolute inset-3 z-50 flex flex-col items-center justify-center gap-2 rounded-3xl border-4 border-dashed border-violet-500 bg-violet-600/15 text-center backdrop-blur-[1px]">
          <ImagePlus className="text-violet-700" size={56} />
          <p className="text-2xl font-extrabold text-violet-900">Drop photo / PDF here</p>
          <p className="text-sm font-bold text-violet-800">Automatic crop ചെയ്ത് ready ആക്കും</p>
        </div>
      )}
      {/* Header */}
      <header className="flex shrink-0 flex-wrap items-center gap-3 bg-gradient-to-r from-indigo-700 via-violet-700 to-fuchsia-700 px-4 py-3 text-white shadow">
        <button onClick={onBack} className="inline-flex items-center gap-2 rounded-lg bg-white/15 px-3 py-2 text-sm font-semibold backdrop-blur transition hover:bg-white/25">
          <ArrowLeft size={16} /> Back to Tools
        </button>
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-lg font-extrabold leading-tight">
            <Crop size={20} /> Document Auto Crop
          </h1>
          <p className="text-xs text-white/85">
            Fully automatic · Print ready
          </p>
        </div>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-emerald-500/90 px-3 py-1.5 text-xs font-bold">
          <ShieldCheck size={14} /> Not uploaded · Browser only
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
        {/* Left: two small neat upload boxes + one Adjust section.
            Boxes are fixed-height (never flex-stretched tall). */}
        <section className="flex min-h-0 flex-col gap-3 pb-6 lg:overflow-y-auto lg:pr-1">
          <div className="grid shrink-0 grid-cols-2 gap-3">
            {[0, 1].map((index) => {
              const doc = slotDoc(index);
              return (
                <div key={index}
                  onClick={() => (doc ? setSelectedId(doc.id) : openSlot(index))}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault(); e.stopPropagation();
                    dragDepth.current = 0; setDragOver(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) void handleSlotFile(index, f);
                  }}
                  className={`relative flex h-[190px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed p-3 text-center transition ${
                    doc
                      ? selected?.id === doc.id
                        ? "border-violet-500 bg-white ring-2 ring-violet-200"
                        : "border-violet-300 bg-white hover:border-violet-500"
                      : dragOver
                        ? "border-violet-600 bg-violet-100"
                        : "border-violet-300 bg-white/80 hover:border-violet-500 hover:bg-violet-50"
                  }`}>
                  <p className="text-base font-extrabold leading-tight text-slate-800">
                    {index === 0 ? "First Page" : "Second Page"}
                    <span className="block text-xs font-bold text-slate-500">
                      {index === 0 ? "Front" : "Back"}
                    </span>
                  </p>
                  {doc ? (
                    <>
                      {doc.warped
                        ? <img src={compareId === doc.id && doc.warpedOriginal ? doc.warpedOriginal : doc.warped}
                            alt={doc.label} title="Hold to see the original colour"
                            className="mt-2 max-h-[104px] w-full rounded-lg border object-contain bg-slate-50"
                            onPointerDown={(e) => { e.stopPropagation(); setCompareId(doc.id); }}
                            onPointerUp={() => setCompareId(null)}
                            onPointerLeave={() => setCompareId(null)} />
                        : <Loader2 className="mt-3 animate-spin text-violet-600" size={26} />}
                      <DocChips doc={doc} onFix={() => { setSelectedId(doc.id); setAdjustId(doc.id); }} />
                      <button title={`Delete ${doc.label}`} aria-label={`Delete ${doc.label}`}
                        className="absolute right-2 top-2 rounded-lg bg-red-600 p-2 text-white shadow ring-1 ring-red-700 hover:bg-red-500"
                        onClick={(e) => { e.stopPropagation(); void deleteDocPage(doc); }}>
                        <Trash2 size={16} />
                      </button>
                    </>
                  ) : (
                    <>
                      <ImagePlus className="mt-3 text-violet-600" size={40} />
                      <p className="mt-2 text-sm font-bold text-slate-600">Click or drop photo</p>
                    </>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-center text-xs font-extrabold text-violet-800 dark:text-violet-300">
            ID Card · Passport · Ration Card · A4 Page — all automatic
          </p>
          <p className="text-center text-xs font-semibold text-slate-500">
            Or drop photos / PDF together anywhere · Paste with Ctrl+V
          </p>
          <button onClick={() => fileRef.current?.click()}
            className="w-full rounded-xl border-2 border-dashed border-violet-400 bg-white/80 px-4 py-3 text-base font-extrabold text-violet-800 transition hover:bg-violet-50">
            + Add Page
          </button>
          <input ref={fileRef} type="file" accept="image/*,.pdf,.heic,.heif" multiple className="hidden"
            onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }} />
          <input ref={slotRef} type="file" accept="image/*,.pdf,.heic,.heif" className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleSlotFile(slotIndex.current, f);
              e.target.value = "";
            }} />
          <input ref={replaceRef} type="file" accept="image/*,.pdf,.heic,.heif" className="hidden"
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

          {docs.filter((d) => (d.slot ?? 0) >= 2).length > 0 && (
            <div className="grid grid-cols-2 gap-3">
              {docs.filter((d) => (d.slot ?? 0) >= 2).map((doc) => (
                <div key={doc.id} onClick={() => setSelectedId(doc.id)}
                  className={`relative flex min-h-[150px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed bg-white p-3 text-center transition ${
                    selected?.id === doc.id
                      ? "border-violet-500 ring-2 ring-violet-200"
                      : "border-violet-300 hover:border-violet-500"
                  }`}>
                  <p className="text-base font-extrabold leading-tight text-slate-800">{doc.label}</p>
                  {doc.warped
                    ? <img src={doc.warped} alt={doc.label}
                        className="mt-2 max-h-[84px] w-full rounded-lg border object-contain bg-slate-50" />
                    : <Loader2 className="mt-3 animate-spin text-violet-600" size={24} />}
                  <DocChips doc={doc} onFix={() => { setSelectedId(doc.id); setAdjustId(doc.id); }} />
                  <button title={`Delete ${doc.label}`} aria-label={`Delete ${doc.label}`}
                    className="absolute right-2 top-2 rounded-lg bg-red-600 p-2 text-white shadow ring-1 ring-red-700 hover:bg-red-500"
                    onClick={(e) => { e.stopPropagation(); void deleteDocPage(doc); }}>
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {docs.length > 0 && selected && (
            <>
              <div className="flex gap-2">
                <button onClick={() => setAdjustOpen((o) => !o)}
                  className="flex-1 rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-slate-700 ring-1 ring-slate-300 transition hover:bg-slate-50">
                  Adjust / More Options {adjustOpen ? "▾" : "▸"}
                </button>
                <button
                  onClick={() => setLevelsOpen("white")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-indigo-500">
                  <span className="inline-block h-3.5 w-3.5 rounded-full border-2 border-white/70 bg-white" />
                  White Point
                </button>
              </div>

              {adjustOpen && (
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-slate-400">
                    Adjusting: {selected.label}
                  </p>

                  {(() => {
                    const suggestion = suggestPreset(selected.aspect);
                    return suggestion.presetId !== selected.presetId ? (
                      <button
                        className="flex w-full items-center gap-2 rounded-xl bg-fuchsia-50 px-3 py-2 text-left text-xs font-bold text-fuchsia-800 ring-1 ring-fuchsia-200 transition hover:bg-fuchsia-100"
                        onClick={() => patch(selected.id, { presetId: suggestion.presetId, presetTouched: true })}>
                        <Sparkles size={15} /> Use suggested size — tap to apply
                      </button>
                    ) : null;
                  })()}

                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => setAdjustId(selected.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-violet-500">
                      <Crop size={14} /> Free Size crop
                    </button>
                    <span className="text-[11px] font-semibold leading-4 text-slate-500">
                      Drag the 4 corners anywhere — any shape. The size below is only the final print size; the document is fitted into it, never stretched.
                    </span>
                  </div>

                  <label className="block text-xs font-bold text-slate-600">
                    Document size / type (final print size)
                    <select value={selected.presetId}
                      onChange={(e) => patch(selected.id, { presetId: e.target.value, presetTouched: true, spreadAuto: false })}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-semibold">
                      {PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label} — {p.wMm}×{p.hMm} mm
                        </option>
                      ))}
                    </select>
                  </label>
                  {selected.presetId === "custom" && (
                    <div className="flex gap-2">
                      <label className="flex-1 text-xs font-bold text-slate-600">Width mm
                        <input type="number" min={20} max={210} value={selected.customW}
                          onChange={(e) => patch(selected.id, { customW: Number(e.target.value) })}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm" />
                      </label>
                      <label className="flex-1 text-xs font-bold text-slate-600">Height mm
                        <input type="number" min={20} max={297} value={selected.customH}
                          onChange={(e) => patch(selected.id, { customH: Number(e.target.value) })}
                          className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm" />
                      </label>
                    </div>
                  )}
                  {ratioMismatch(presetOf(selected), selected.aspect) > 0.03 && !presetOf(selected).fullPage && (
                    <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
                      ⚠ This size shape does not match the document. It will not be
                      stretched or squashed — it fits at its correct shape with white space around it.
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    <ToolBtn onClick={() => setAdjustId(selected.id)} icon={<Crop size={15} />}>Fix corners</ToolBtn>
                    <ToolBtn onClick={() => void redetect(selected)} icon={<Wand2 size={15} />}>Auto-detect again</ToolBtn>
                    <ToolBtn onClick={() => void rotateDoc(selected, -1)} icon={<RotateCcw size={15} />}>Rotate</ToolBtn>
                    <ToolBtn onClick={() => void rotateDoc(selected, 1)} icon={<RotateCw size={15} />}>Rotate</ToolBtn>
                    <ToolBtn onClick={() => { replaceTarget.current = selected.id; replaceRef.current?.click(); }} icon={<RefreshCw size={15} />}>Replace photo</ToolBtn>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs font-bold text-slate-600">Colour
                      <select value={selected.enhance}
                        onChange={(e) => patch(selected.id, { enhance: e.target.value as EnhanceMode })}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-semibold">
                        <option value="auto">Auto Colour ✓</option>
                        <option value="none">Original</option>
                        <option value="xerox">Xerox B/W</option>
                      </select>
                    </label>
                    {selected.enhance === "auto" && (
                      <label className="text-xs font-bold text-slate-600">Auto Colour strength
                        <select value={selected.colourStrength}
                          onChange={(e) => patch(selected.id, { colourStrength: e.target.value as ColourStrength })}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-semibold">
                          <option value="light">Light</option>
                          <option value="normal">Normal</option>
                          <option value="strong">Strong</option>
                        </select>
                      </label>
                    )}
                    <label className="flex items-end gap-2 pb-1 text-xs font-bold text-slate-600">
                      <input type="checkbox" checked={selected.straighten}
                        onChange={(e) => patch(selected.id, { straighten: e.target.checked })}
                        className="h-4 w-4 accent-violet-600" />
                      Straighten
                    </label>
                  </div>

                  <button onClick={() => setLevelsOpen("white")}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-50 px-3 py-2.5 text-sm font-extrabold text-indigo-900 ring-1 ring-indigo-200 transition hover:bg-indigo-100">
                    <Pipette size={16} /> Levels… (Photoshop Ctrl+L)
                    {hasLevelsPoints(selected.levels) ? " ✓" : ""}
                  </button>

                  <label className="block text-xs font-bold text-slate-600">
                    Size scale: {Math.round(selected.scale * 100)}%
                    <input type="range" min={50} max={150} value={Math.round(selected.scale * 100)}
                      onChange={(e) => patch(selected.id, { scale: Number(e.target.value) / 100 })}
                      className="w-full accent-violet-600" />
                  </label>

                  <div className="border-t border-slate-100 pt-3">
                    <p className="text-sm font-extrabold">Sheet layout</p>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button onClick={() => setStacked(false)}
                        className={`rounded-lg px-3 py-2 text-sm font-bold ring-1 transition ${!stacked ? "bg-violet-600 text-white ring-violet-600" : "bg-white ring-slate-300 hover:bg-violet-50"}`}>
                        Side by side
                      </button>
                      <button onClick={() => setStacked(true)}
                        className={`rounded-lg px-3 py-2 text-sm font-bold ring-1 transition ${stacked ? "bg-violet-600 text-white ring-violet-600" : "bg-white ring-slate-300 hover:bg-violet-50"}`}>
                        Stacked
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {([
                        ["auto", "Auto"],
                        ["portrait", "Portrait"],
                        ["landscape", "Landscape"],
                      ] as const).map(([mode, label]) => (
                        <button key={mode} onClick={() => (mode === "auto" ? setOrientationMode("auto") : chooseOrientation(mode))}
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
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* Right: A4 sheet preview + output */}
        <section className="flex min-h-0 flex-col lg:overflow-y-auto">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <p className="mr-auto flex flex-wrap items-center gap-2 text-base font-extrabold text-slate-700">
              A4 Sheet
              {docs.length > 0 && (
                <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-extrabold text-violet-800 ring-1 ring-violet-200">
                  {docs.length} {docs.length === 1 ? "Page" : "Pages"}
                  {sheets.length > 1 ? ` · ${sheets.length} Sheets` : ""}
                </span>
              )}
              {sheets.length > 1 && (
                <span className="inline-flex items-center gap-1 text-sm font-extrabold text-slate-600">
                  <button aria-label="Previous sheet" disabled={sheetIdx <= 0}
                    onClick={() => goSheet(sheetIdx - 1)}
                    className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-slate-300 transition hover:bg-violet-50 disabled:opacity-40">‹</button>
                  Sheet {Math.min(sheetIdx + 1, sheets.length)} / {sheets.length}
                  <button aria-label="Next sheet" disabled={sheetIdx >= sheets.length - 1}
                    onClick={() => goSheet(sheetIdx + 1)}
                    className="rounded-lg bg-white px-2.5 py-1 ring-1 ring-slate-300 transition hover:bg-violet-50 disabled:opacity-40">›</button>
                </span>
              )}
            </p>
            <button disabled={!docs.length || !!busy} onClick={() => void printSheets()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-base font-extrabold text-white shadow transition hover:bg-emerald-500 disabled:opacity-40">
              <Printer size={19} /> Print
            </button>
            <button disabled={!docs.length || !!busy} onClick={() => void exportPdf()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 py-3 text-base font-extrabold text-white shadow transition hover:opacity-90 disabled:opacity-40">
              <Download size={18} /> Download PDF
            </button>
            <button disabled={!docs.length || !!busy} onClick={() => void exportJpg()}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-base font-extrabold text-violet-800 ring-1 ring-violet-300 transition hover:bg-violet-50 disabled:opacity-40">
              <FileImage size={18} /> Save JPG
            </button>
          </div>

          {docs.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-2xl bg-white/85 p-2 shadow-sm ring-1 ring-violet-200">
              <button onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-violet-500">
                <Plus size={15} /> Add Image
              </button>
              <button onClick={duplicateSelected} disabled={!selected}
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-3 py-2 text-xs font-extrabold text-violet-800 ring-1 ring-violet-200 transition hover:bg-violet-100 disabled:opacity-40">
                <Copy size={15} /> Duplicate
              </button>
              <button disabled={!selected}
                onClick={() => selected && updateFree(selected.id, { rot: ((free?.find((f) => f.docId === selected.id)?.rot || 0) - 90) })}
                className="inline-flex items-center gap-1 rounded-lg bg-violet-50 px-2.5 py-2 text-xs font-extrabold text-violet-800 ring-1 ring-violet-200 transition hover:bg-violet-100 disabled:opacity-40">
                <RotateCcw size={15} /> 90°
              </button>
              <button disabled={!selected}
                onClick={() => selected && updateFree(selected.id, { rot: ((free?.find((f) => f.docId === selected.id)?.rot || 0) + 90) })}
                className="inline-flex items-center gap-1 rounded-lg bg-violet-50 px-2.5 py-2 text-xs font-extrabold text-violet-800 ring-1 ring-violet-200 transition hover:bg-violet-100 disabled:opacity-40">
                <RotateCw size={15} /> 90°
              </button>
              <button onClick={deleteSelected} disabled={!selected}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs font-extrabold text-red-700 ring-1 ring-red-200 transition hover:bg-red-100 disabled:opacity-40">
                <Trash2 size={15} /> Delete
              </button>
              <button onClick={() => selected && setAdjustId(selected.id)} disabled={!selected}
                title="Drag the 4 blue corner points to the document corners"
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-xs font-extrabold text-blue-800 ring-1 ring-blue-200 transition hover:bg-blue-100 disabled:opacity-40">
                <Crop size={15} /> Fix corners (4 points)
              </button>
              {selected && sheets.map((_, si) => si !== selectedSheetIdx && (
                <span key={si} className="inline-flex items-center gap-1">
                  <button onClick={() => moveSelectedToSheet(si, false)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-2 text-xs font-extrabold text-emerald-800 ring-1 ring-emerald-200 transition hover:bg-emerald-100">
                    Move to Sheet {si + 1}
                  </button>
                  <button onClick={() => moveSelectedToSheet(si, true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-2 text-xs font-extrabold text-emerald-800 ring-1 ring-emerald-200 transition hover:bg-emerald-50">
                    Copy to Sheet {si + 1}
                  </button>
                </span>
              ))}
              {selected && (
                <button onClick={() => moveSelectedToSheet(sheets.length, false)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-2 text-xs font-extrabold text-white transition hover:bg-emerald-500">
                  <Plus size={14} /> Move to New Sheet
                </button>
              )}
              <button onClick={() => void deleteSheetAt(currentSheetIdx)}
                title="Delete this whole sheet/page"
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-red-500">
                <Trash2 size={15} /> Delete Sheet {currentSheetIdx + 1}
              </button>
              {free && (
                <button onClick={() => setFree(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-teal-500">
                  <Wand2 size={15} /> Auto arrange
                </button>
              )}
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 ring-1 ring-slate-300"
                role="group" aria-label="Page orientation" title="Page only changes — image stays as it is">
                {([
                  ["portrait", "Portrait"],
                  ["landscape", "Landscape"],
                ] as const).map(([o, label]) => (
                  <button key={o} data-orientation={o} aria-pressed={currentOrientation === o}
                    onClick={() => chooseOrientation(o)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-extrabold transition ${currentOrientation === o ? "bg-teal-600 text-white shadow" : "text-slate-600 hover:bg-white"}`}>
                    <span aria-hidden className={`block rounded-[2px] border-2 ${currentOrientation === o ? "border-white" : "border-slate-400"} ${o === "portrait" ? "h-3.5 w-2.5" : "h-2.5 w-3.5"}`} />
                    {label}
                  </button>
                ))}
              </span>
              <span className="ml-auto inline-flex items-center gap-1 text-xs font-extrabold text-slate-600">
                <button aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))}
                  className="rounded-lg bg-white p-1.5 ring-1 ring-slate-300 hover:bg-violet-50"><Minus size={15} /></button>
                {Math.round(zoom * 100)}%
                <button aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.1) * 10) / 10))}
                  className="rounded-lg bg-white p-1.5 ring-1 ring-slate-300 hover:bg-violet-50"><Plus size={15} /></button>
                <button onClick={() => setZoom(1)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1.5 ring-1 ring-slate-300 hover:bg-violet-50">
                  <Maximize size={14} /> Fit
                </button>
              </span>
              <p className="w-full text-[11px] font-semibold text-slate-500">
                Drag image to move (drag onto another sheet to move it there) · drag any of the 4 blue corners to make smaller/bigger (Shift = keep shape) · double-click image = Fix corners · top handle to rotate · Ctrl + mouse wheel = zoom · Portrait/Landscape changes page only, image stays
              </p>
            </div>
          )}

          {undoDelete && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-slate-800 px-4 py-2.5 text-sm font-bold text-white shadow">
              <span className="mr-auto">Sheet deleted.</span>
              <button onClick={undoDeleteSheet}
                className="rounded-lg bg-white px-3 py-1.5 text-xs font-extrabold text-slate-800 transition hover:bg-violet-100">
                Undo — sheet തിരിച്ചു കൊണ്ടുവരൂ
              </button>
              <button aria-label="Dismiss undo" onClick={() => setUndoDelete(null)}
                className="rounded-lg bg-white/15 p-1.5 transition hover:bg-white/25">
                <X size={14} />
              </button>
            </div>
          )}

          {docs.length === 0 ? (
            <div className="flex min-h-0 flex-1 items-center justify-center pb-6">
              {/* Balanced A4 sheet preview, centred — not a full-height
                  empty box, and clear of the corner floats. */}
              <div className="flex max-h-full flex-col items-center justify-center rounded-md bg-white p-8 text-center shadow-xl ring-1 ring-slate-300"
                style={{ aspectRatio: "210 / 297", height: "min(700px, 100%)", maxWidth: "92%" }}>
                <Camera size={48} className="text-violet-400" />
                <p className="mt-3 text-lg font-extrabold text-slate-700">Add First Page photo</p>
                <p className="mt-1 text-sm font-extrabold text-violet-800">ID Card · Passport · Ration Card · A4 Page — all automatic</p>
                <p className="mt-1 text-sm font-semibold text-slate-500">Auto Crop ✓ &nbsp;·&nbsp; Auto Colour ✓ &nbsp;·&nbsp; Print ready</p>
                <p className="mt-3 text-xs font-semibold text-slate-400">Drop photo / PDF anywhere · Paste with Ctrl+V</p>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-start justify-center gap-4 pb-4">
              {sheets.map((sheet, si) => {
                const dims = dimsOf(sheet.orientation);
                /* Screen fit: 100dvh divided by the screen-fit zoom
                   (centre 1366 = 0.8) minus header/action/toolbar
                   chrome, so the whole A4 sheet fits the screen
                   height at 100% instead of rendering ~20% small. */
                return (
                <figure key={si}
                  onPointerDown={() => setSheetIdx(si)}
                  ref={(el) => { sheetRefs.current[si] = el; }}
                  className="scroll-mt-2 shrink-0"
                  style={{ width: zoom <= 1 ? `min(${(sheet.orientation === "landscape" ? 880 : 560) * zoom}px, 100%, calc(((100dvh / var(--screen-fit, 1)) - 340px) * ${dims.w / dims.h}))` : `${(sheet.orientation === "landscape" ? 880 : 560) * zoom}px` }}>
                  <div data-sheet className="relative w-full overflow-visible rounded-md bg-white shadow-xl ring-1 ring-slate-300"
                    style={{ aspectRatio: `${dims.w} / ${dims.h}` }}
                    onWheel={(e) => {
                      if (!e.ctrlKey) return;
                      e.preventDefault();
                      setZoom((z) => Math.min(2, Math.max(0.5, Math.round((z + (e.deltaY < 0 ? 0.1 : -0.1)) * 10) / 10)));
                    }}>
                    {sheet.placements.filter((p) => p.doc.warped).map((p) => {
                      const isSel = selected?.id === p.doc.id;
                      return (
                      <div key={p.doc.id}
                        className={`absolute touch-none select-none ${isSel ? "z-20" : "z-10"}`}
                        style={{
                          left: `${(p.x / dims.w) * 100}%`, top: `${(p.y / dims.h) * 100}%`,
                          width: `${(p.w / dims.w) * 100}%`, height: `${(p.h / dims.h) * 100}%`,
                          transform: p.rot ? `rotate(${p.rot}deg)` : undefined,
                        }}
                        onPointerDown={(e) => startDrag(e, p, si, "move")}
                        onDoubleClick={() => setAdjustId(p.doc.id)}>
                        <img src={p.doc.warped} alt={p.doc.label} draggable={false}
                          className={`h-full w-full cursor-move ${isSel ? "outline outline-2 outline-blue-600" : "outline outline-1 outline-violet-200 hover:outline-violet-500"}`} />
                        {isSel && (
                          <>
                            <span aria-hidden className="absolute left-1/2 top-0 h-5 w-0.5 -translate-x-1/2 -translate-y-full bg-blue-600" />
                            <button aria-label="Rotate" title="Drag to rotate"
                              className="absolute left-1/2 top-0 flex h-6 w-6 -translate-x-1/2 -translate-y-[26px] cursor-grab items-center justify-center rounded-full border-2 border-white bg-blue-600 text-white shadow"
                              onPointerDown={(e) => startDrag(e, p, si, "rotate")}>
                              <RotateCw size={13} />
                            </button>
                            {(["nw", "ne", "sw", "se"] as const).map((c) => (
                              <button key={c} type="button"
                                aria-label={`Resize from ${c} corner`}
                                title="Drag corner to make smaller / bigger (Shift = keep shape)"
                                className={`absolute z-30 h-7 w-7 touch-none rounded-full border-[3px] border-white bg-blue-600 shadow-md ring-1 ring-blue-800/40 transition hover:scale-110 hover:bg-blue-500 ${
                                  c === "nw" || c === "se" ? "cursor-nwse-resize" : "cursor-nesw-resize"
                                }`}
                                style={{
                                  left: c.includes("w") ? -14 : undefined,
                                  right: c.includes("e") ? -14 : undefined,
                                  top: c.includes("n") ? -14 : undefined,
                                  bottom: c.includes("s") ? -14 : undefined,
                                }}
                                onPointerDown={(e) => startDrag(e, p, si, "resize", c)} />
                            ))}
                            <span className="absolute left-1 top-1 whitespace-nowrap rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                              {Math.round(p.w)} × {Math.round(p.h)} mm{p.rot ? ` · ${Math.round(p.rot)}°` : ""}
                            </span>
                          </>
                        )}
                      </div>
                      );
                    })}
                  </div>
                  <figcaption className="mt-1.5 flex items-center justify-center gap-2 text-center text-xs font-semibold text-slate-500">
                    <span>
                      {sheets.length > 1 ? `Sheet ${si + 1} / ${sheets.length} · ` : ""}A4 {sheet.orientation === "landscape" ? "Landscape" : "Portrait"}
                    </span>
                    <button type="button" onClick={() => void deleteSheetAt(si)}
                      title={`Delete Sheet ${si + 1} (whole page)`}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-[11px] font-extrabold text-red-700 ring-1 ring-red-200 transition hover:bg-red-100">
                      <Trash2 size={12} /> Delete Sheet
                    </button>
                  </figcaption>
                </figure>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {levelsOpen && selected && (
        <LevelsDialog
          doc={selected}
          initialKind={levelsOpen}
          onClose={() => setLevelsOpen(null)}
          onApply={(levels) => {
            patch(selected.id, {
              levels,
              ...(selected.enhance === "xerox" ? { enhance: "auto" as EnhanceMode } : {}),
            });
            setLevelsOpen(null);
          }}
        />
      )}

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
  kind: DropperKind; label: string; hint: string; dot: string;
}[] = [
  { kind: "black", label: "Black Point", hint: "Click the darkest area (text)", dot: "#111827" },
  { kind: "gray", label: "Gray Point", hint: "Click an area that should be gray", dot: "#9ca3af" },
  { kind: "white", label: "White Point", hint: "Click the paper (white area)", dot: "#ffffff" },
];

const rgbCss = (c: Rgb) =>
  `rgb(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)})`;

/** Photoshop Levels dialog (Ctrl+L): eyedroppers + Input Levels
 *  sliders, live preview on the document, OK applies / Cancel
 *  reverts. Base image = auto-colour result WITHOUT levels, so
 *  sampling and preview are exact. */
function LevelsDialog({ doc, initialKind, onClose, onApply }: {
  doc: DocItem;
  initialKind: DropperKind;
  onClose: () => void;
  onApply: (levels: LevelsPoints) => void;
}) {
  const [draft, setDraft] = useState<LevelsPoints>(() => ({
    black: doc.levels?.black || null,
    gray: doc.levels?.gray || null,
    white: doc.levels?.white || null,
    sliders: doc.levels?.sliders || { black: 0, gamma: 1, white: 255 },
  }));
  const [armed, setArmed] = useState<DropperKind | null>(initialKind);
  const [baseSrc, setBaseSrc] = useState("");
  const [previewSrc, setPreviewSrc] = useState("");
  const basePixels = useRef<{ data: Uint8ClampedArray; w: number; h: number } | null>(null);
  const sliders = draft.sliders || { black: 0, gamma: 1, white: 255 };

  // Base = same crop + Auto Colour, no levels.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { warped } = await warpDoc({ ...doc, levels: {} });
      if (cancelled) return;
      const img = await loadImageEl(warped);
      const canvas = imageToCanvas(img, 1200);
      const rgba = canvasToRgba(canvas);
      basePixels.current = { data: rgba.data, w: rgba.width, h: rgba.height };
      setBaseSrc(warped);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id]);

  // Live preview: draft levels applied to base pixels.
  useEffect(() => {
    const base = basePixels.current;
    if (!base || !baseSrc) return;
    const copy = new Uint8ClampedArray(base.data);
    applyLevelsEyedropperRgba(copy, draft);
    const canvas = rgbaToCanvas({ data: copy, width: base.w, height: base.h });
    setPreviewSrc(canvas.toDataURL("image/jpeg", 0.9));
  }, [draft, baseSrc]);

  const pick = (e: React.PointerEvent<HTMLImageElement>) => {
    if (!armed || !basePixels.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;
    const base = basePixels.current;
    const sampled = sampleAverageRgba(base.data, base.w, base.h, nx * base.w, ny * base.h, 5);
    setDraft((d) => ({ ...d, [armed]: sampled }));
  };

  const armedInfo = DROPPERS.find((d) => d.kind === armed);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-3 backdrop-blur-sm">
      <div className="flex max-h-[calc(96dvh/var(--screen-fit,1))] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-slate-100 shadow-2xl">
        <div className="flex items-center gap-2 bg-slate-800 px-4 py-2.5 text-white">
          <Pipette size={17} />
          <h2 className="mr-auto text-sm font-extrabold">
            Levels — {doc.label} <span className="font-semibold text-slate-300">(Photoshop Ctrl+L)</span>
          </h2>
          <button onClick={onClose} aria-label="Close levels"
            className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"><X size={16} /></button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 sm:grid-cols-[1fr_250px]">
          <div className="flex min-h-0 flex-col items-center justify-center rounded-xl bg-[repeating-conic-gradient(#e2e8f0_0%_25%,#f8fafc_0%_50%)] bg-[length:18px_18px] p-2">
            {previewSrc || baseSrc ? (
              <img src={previewSrc || baseSrc} alt={`${doc.label} levels preview`}
                draggable={false}
                className={`max-h-[calc(62dvh/var(--screen-fit,1))] w-auto max-w-full rounded shadow ${armed ? "cursor-crosshair outline outline-2 outline-blue-600" : ""}`}
                onPointerDown={pick} />
            ) : (
              <Loader2 className="animate-spin text-violet-600" size={30} />
            )}
            <p className="mt-2 text-center text-xs font-bold text-slate-600">
              {armedInfo
                ? `💧 ${armedInfo.label}: ${armedInfo.hint}`
                : "Pick an eyedropper, then click on the document."}
            </p>
          </div>

          <div className="space-y-3 rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
            <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500">Eyedroppers</p>
            <div className="grid grid-cols-3 gap-1.5">
              {DROPPERS.map((d) => (
                <button key={d.kind}
                  onClick={() => setArmed(armed === d.kind ? null : d.kind)}
                  className={`flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] font-extrabold ring-1 transition ${
                    armed === d.kind
                      ? "bg-blue-600 text-white ring-blue-600"
                      : "bg-white text-slate-700 ring-slate-300 hover:bg-blue-50"
                  }`}>
                  <span className="inline-block h-4 w-4 rounded-full border border-slate-400"
                    style={{ background: d.dot }} />
                  {d.label.replace(" Point", "")}{draft[d.kind] ? " ✓" : ""}
                </button>
              ))}
            </div>
            {DROPPERS.filter((d) => draft[d.kind]).map((d) => (
              <p key={d.kind} className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <span className="inline-block h-4 w-7 rounded border border-slate-300"
                  style={{ background: rgbCss(draft[d.kind] as Rgb) }} />
                {d.label} ✓
                <button aria-label={`${d.label} remove`}
                  className="ml-auto rounded px-1 text-red-600 hover:bg-red-50"
                  onClick={() => setDraft((v) => ({ ...v, [d.kind]: null }))}>
                  <X size={14} />
                </button>
              </p>
            ))}

            <div className="border-t border-slate-100 pt-2">
              <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
                Input Levels
              </p>
              <label className="mt-2 block text-xs font-bold text-slate-600">
                Black: {sliders.black}
                <input type="range" min={0} max={200} value={sliders.black}
                  onChange={(e) => setDraft((v) => ({ ...v, sliders: { ...sliders, black: Number(e.target.value) } }))}
                  className="w-full accent-slate-800" />
              </label>
              <label className="block text-xs font-bold text-slate-600">
                Midtone (gamma): {sliders.gamma.toFixed(2)}
                <input type="range" min={20} max={300} value={Math.round(sliders.gamma * 100)}
                  onChange={(e) => setDraft((v) => ({ ...v, sliders: { ...sliders, gamma: Number(e.target.value) / 100 } }))}
                  className="w-full accent-slate-500" />
              </label>
              <label className="block text-xs font-bold text-slate-600">
                White: {sliders.white}
                <input type="range" min={55} max={255} value={sliders.white}
                  onChange={(e) => setDraft((v) => ({ ...v, sliders: { ...sliders, white: Number(e.target.value) } }))}
                  className="w-full accent-slate-300" />
              </label>
              <div aria-hidden className="h-2.5 rounded bg-gradient-to-r from-black via-slate-400 to-white ring-1 ring-slate-300" />
            </div>

            <button
              onClick={() => setDraft({ black: null, gray: null, white: null, sliders: { black: 0, gamma: 1, white: 255 } })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-extrabold text-red-700 ring-1 ring-red-200 transition hover:bg-red-50">
              <RotateCcw size={14} /> Reset
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3">
          <button onClick={onClose}
            className="rounded-xl bg-white px-5 py-2.5 text-sm font-extrabold text-slate-700 ring-1 ring-slate-300 transition hover:bg-slate-50">
            Cancel
          </button>
          <button onClick={() => onApply(draft)}
            className="rounded-xl bg-blue-600 px-7 py-2.5 text-sm font-extrabold text-white shadow transition hover:bg-blue-500">
            OK ✓
          </button>
        </div>
      </div>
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

/** Render ALL pages of a PDF (max `maxPages`) to images, in order.
 *  Each page becomes its own document/sheet in the tool. */
async function pdfPagesToDataUrls(
  file: File, maxPages: number
): Promise<{ srcs: string[]; total: number }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url
  ).toString();
  const buf = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: buf }).promise;
  const total = pdf.numPages;
  const srcs: string[] = [];
  for (let n = 1; n <= Math.min(total, maxPages); n++) {
    const page = await pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    // ~200 DPI for an A4 page, capped for very large pages.
    const scale = Math.min(3, Math.max(1.5, 1654 / base.width));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    srcs.push(canvas.toDataURL("image/jpeg", 0.92));
  }
  return { srcs, total };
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-2 backdrop-blur-sm sm:p-4">
      <div className="flex max-h-[calc(100dvh-1rem)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white p-3 shadow-2xl sm:p-4">
        <div className="mb-2 flex shrink-0 flex-wrap items-center gap-2">
          <h2 className="mr-auto font-extrabold">Fix corners — {doc.label}</h2>
          <button onClick={onRedetect}
            className="inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-3 py-2 text-xs font-bold text-violet-800 ring-1 ring-violet-200 hover:bg-violet-100">
            <Wand2 size={15} /> Auto detect
          </button>
          <button onClick={onClose}
            className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-extrabold text-white hover:bg-violet-500">
            Done ✓
          </button>
        </div>
        <p className="mb-2 hidden shrink-0 text-xs font-medium text-slate-500 min-[480px]:block">
          <strong>Free Size:</strong> drag the blue corners anywhere — to the 4 corners of the document, or any shape you want.
        </p>
        <div ref={boxRef} className="relative mx-auto w-fit max-w-full touch-none select-none rounded-xl bg-slate-100"
          onPointerMove={(e) => move(e.clientX, e.clientY)}
          onPointerUp={() => { dragIdx.current = null; }}
          onPointerLeave={() => { dragIdx.current = null; }}>
          <img src={doc.src} alt={doc.label} draggable={false}
            className="max-h-[calc((100dvh/var(--screen-fit,1))-170px)] w-auto max-w-full object-contain" />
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
