"use client";

/* Lamination & PVC — one staff tool for all 8 card types
 * (eAadhaar, Voter ID, Driving Licence, RC Book, MEDiSEP, UHID,
 * Kathir, Misc/PVC), 2026-12-31 demo.
 *
 * Upload a file and the type is auto-detected (PDF text + file
 * name) and its preset applied; staff can change the type.
 * Separate Front / Back upload zones pair two scanned side files
 * (JPEG/PNG/PDF each) into one fitted card; a single PDF keeps
 * automatic front+back extraction.
 * Password PDFs: file name is tried as password first, then a
 * password box is shown. Custom presets: crop once, save under a
 * name, matching files auto-apply it next time (saved on this
 * computer — sync across centre computers is a decision for Irfan).
 * All processing is in-browser; nothing is uploaded or stored.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight, Check, Crop, Download, FileUp, ImageUp, KeyRound,
  Layers, Loader2, Minus, Move, Plus, Printer, RotateCw, Save, ScanLine,
  Scissors, Sparkles, Trash2, Wand2, X,
} from "lucide-react";
import {
  A4, CARD_PRESETS, CUSTOM_PRESET_KEY, PVC, cardBoxes, clampOffsetMm,
  clampRect, cropAspectForPreset, cutMarkSegments, detectCardType,
  expandRectToAspect, extractRects, foldLines, MANUAL_DEFAULT_CROP,
  isPdfPasswordError, layoutSheets, matchCustomPreset,
  openWithPasswordFlow, parseCustomPresets, presetById, pvcDrawRect,
  removeCustomPreset, removeSeparateSide, separateLayoutPreset,
  separatePairStatus, serializeCustomPresets, setSeparateSide,
  clampPreviewPan, clampPreviewZoom, fitSheetPx, stepPreviewZoom,
  zoomAtPoint,
  sideFileKind, sideHeightMm, sizeLabel,
  snapOffsetMm, trimToCard, trimToContent, upsertCustomPreset,
  type CardTypeId, type CustomPreset, type Placement, type Rect,
  type SeparatePair, type SideName,
} from "./laminationCore";

interface PageImg { src: string; w: number; h: number }

interface Card {
  id: string;
  fileName: string;
  typeId: CardTypeId;
  customName: string | null;
  detectedLabel: string | null;
  pages: PageImg[];
  frontPage: number;
  backPage: number | null;
  frontCrop: Rect;
  backCrop: Rect;
  border: boolean;
  orientation: "horizontal" | "vertical";
  mirrorBack: boolean;
  blankBack: boolean;
  /** Drag offset on the A4 sheet, mm (front+back move as one pair). */
  offsetMm: { x: number; y: number };
  text: string;
  /** Built from separate Front/Back file uploads (scanned sides),
   *  not one auto-extracted PDF. Pair holds the side file names. */
  separate: boolean;
  pair: SeparatePair;
}

let seq = 0;
const uid = () => `card-${Date.now()}-${seq++}`;

/* ---------------- image helpers ---------------- */

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function trimPage(
  page: PageImg, region: Rect, targetAspect?: number | null,
  mode: "content" | "card" = "card",
): Promise<Rect> {
  try {
    const img = await loadImage(page.src);
    const scale = Math.min(1, 500 / page.w);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(2, Math.round(page.w * scale));
    canvas.height = Math.max(2, Math.round(page.h * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return region;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    // DL/Misc reference auto-crop is the plain content bbox (stray
    // text kept); separate scans use the dense-card band.
    const trimmed = mode === "content"
      ? trimToContent(data.data, canvas.width, canvas.height, region)
      : trimToCard(data.data, canvas.width, canvas.height, region,
          targetAspect ?? undefined);
    return targetAspect
      ? expandRectToAspect(trimmed, targetAspect, page.w / page.h)
      : trimmed;
  } catch {
    return region;
  }
}

/** Draw one cropped side to a canvas. Portrait pages of rotate-types
 *  (Kathir) are turned 90° so the strip reads correctly. */
async function sideCanvas(
  card: Card, side: "front" | "back" | "strip", targetW: number,
): Promise<HTMLCanvasElement> {
  const pageIdx = side === "back" && card.backPage !== null ? card.backPage : card.frontPage;
  const page = card.pages[pageIdx] || card.pages[0];
  const crop = side === "back" ? card.backCrop : card.frontCrop;
  const img = await loadImage(page.src);
  const sx = crop.x * page.w, sy = crop.y * page.h;
  const sw = Math.max(2, crop.w * page.w), sh = Math.max(2, crop.h * page.h);
  const rotate = presetById(card.typeId).rotatePortrait && page.h > page.w && side !== "strip";
  const aspect = rotate ? sh / sw : sw / sh;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(targetW);
  canvas.height = Math.max(2, Math.round(targetW / aspect));
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (rotate) {
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, sx, sy, sw, sh,
      -canvas.height / 2, -canvas.width / 2, canvas.height, canvas.width);
    ctx.restore();
  } else {
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}

/* ---------------- dummy samples (demo / try-out) ---------------- */

function dummyPage(title: string, lines: string[], stripAtBottom = false): PageImg {
  const w = 1240, h = stripAtBottom ? 1754 : 780;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
  const drawCard = (x: number, y: number, cw: number, ch: number, head: string) => {
    ctx.fillStyle = "#eef4ff";
    ctx.strokeStyle = "#1e5ab4"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.roundRect(x, y, cw, ch, 36); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#143c8c"; ctx.font = "bold 54px sans-serif";
    ctx.fillText(head, x + 50, y + 90);
    ctx.fillStyle = "#111"; ctx.font = "34px sans-serif";
    lines.forEach((line, i) => ctx.fillText(line, x + 50, y + 170 + i * 58));
    ctx.fillStyle = "#888"; ctx.font = "32px sans-serif";
    ctx.fillText("SAMPLE — dummy data only", x + 50, y + ch - 36);
  };
  if (stripAtBottom) {
    // Realistic eAadhaar A4 letter: text above, card strip at the
    // fixed position y 215..275 mm (front x 17..105.5, back
    // 105.5..194 mm) at 1240x1754 px.
    ctx.fillStyle = "#333"; ctx.font = "bold 44px sans-serif";
    ctx.fillText(title, 80, 120);
    ctx.font = "34px sans-serif"; ctx.fillStyle = "#666";
    ctx.fillText("Dummy A4 letter — card strip at the bottom, like eAadhaar.", 80, 190);
    ctx.fillText("Address: DUMMY HOUSE, SAMPLE POST", 80, 1120);
    ctx.fillText("Cut along the line and laminate front + back.", 80, 1180);
    drawCard(100, 1270, 523, 355, "SAMPLE FRONT");
    drawCard(623, 1270, 523, 355, "SAMPLE BACK");
  } else {
    drawCard(60, 60, 1120, 660, title);
  }
  return { src: canvas.toDataURL("image/jpeg", 0.92), w, h };
}

function dummyHalves(): PageImg {
  // Realistic e-EPIC A4 page: front x 11..97 mm, back x 116..202 mm,
  // y 34..89 mm, instructions text below the cards.
  const w = 1240, h = 1754;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
  const half = (x: number, head: string, lines: string[]) => {
    ctx.fillStyle = "#eef4ff"; ctx.strokeStyle = "#1e5ab4"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.roundRect(x, 201, 508, 325, 36); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#143c8c"; ctx.font = "bold 42px sans-serif";
    ctx.fillText(head, x + 40, 285);
    ctx.fillStyle = "#111"; ctx.font = "36px sans-serif";
    lines.forEach((line, i) => ctx.fillText(line, x + 40, 360 + i * 58));
    ctx.fillStyle = "#888"; ctx.font = "30px sans-serif";
    ctx.fillText("SAMPLE — dummy data only", x + 40, 495);
  };
  half(65, "VOTER ID FRONT", ["Election Commission", "Elector: DUMMY", "EPIC: ABC0000000"]);
  half(685, "VOTER ID BACK", ["Address: DUMMY", "Assembly: SAMPLE"]);
  ctx.fillStyle = "#444"; ctx.font = "34px sans-serif";
  ctx.fillText("Instructions: cut the cards, fold at the centre, laminate.", 80, 700);
  ctx.fillText("This letter text below the cards must not enter the crop.", 80, 760);
  return { src: canvas.toDataURL("image/jpeg", 0.92), w, h };
}

/* ---------------- main tool ---------------- */

export default function LaminationTool() {
  const [cards, setCards] = useState<Card[]>([]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [pvcMode, setPvcMode] = useState<"stretch" | "fit">("stretch");
  const [sheetIdx, setSheetIdx] = useState(0);
  const [cropOpenId, setCropOpenId] = useState<string | null>(null);
  const [presets, setPresets] = useState<CustomPreset[]>(() =>
    typeof window === "undefined" ? []
      : parseCustomPresets(localStorage.getItem(CUSTOM_PRESET_KEY)));
  const [saveForm, setSaveForm] = useState<{ cardId: string; name: string; keywords: string } | null>(null);
  const [passwordAsk, setPasswordAsk] = useState<{
    fileName: string; why: string; resolve: (v: string | null) => void;
  } | null>(null);
  const [passwordText, setPasswordText] = useState("");
  const [sideUrls, setSideUrls] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const backFileRef = useRef<HTMLInputElement>(null);
  const backTargetRef = useRef<string | null>(null);
  const frontSideRef = useRef<HTMLInputElement>(null);
  const backSideRef = useRef<HTMLInputElement>(null);
  const replaceSideRef = useRef<HTMLInputElement>(null);
  const replaceTargetRef = useRef<{ cardId: string; side: SideName } | null>(null);
  /** Back file uploaded before any front — pairs with the next front. */
  const [pendingBack, setPendingBack] = useState<{
    fileName: string; page: PageImg; crop: Rect; text: string;
    kind: "pdf" | "image"; pageCount: number;
  } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [sideDragOver, setSideDragOver] = useState<SideName | null>(null);
  const [cutMarks, setCutMarks] = useState(false);
  /** RC-style page picker for a multi-page PDF side file. */
  const [pagePick, setPagePick] = useState<{
    title: string; pages: PageImg[]; resolve: (i: number) => void;
  } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  /* A4 preview zoom/pan — view only, print mm placement untouched.
   * Zoom 1 = whole sheet fitted to the panel (the default). */
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewPan, setPreviewPan] = useState({ x: 0, y: 0 });
  const [panelSize, setPanelSize] = useState({ w: 0, h: 0 });
  const [panning, setPanning] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const panDragRef = useRef<{ startX: number; startY: number;
    pan: { x: number; y: number } } | null>(null);
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const panelRef = useRef({ w: 0, h: 0 });
  const sheetRef = useRef<HTMLDivElement>(null);
  const sheetDragRef = useRef<{
    cardId: string; startX: number; startY: number;
    offset: { x: number; y: number };
    base: { xMm: number; yMm: number; wMm: number; hMm: number };
  } | null>(null);

  const persistPresets = (list: CustomPreset[]) => {
    setPresets(list);
    localStorage.setItem(CUSTOM_PRESET_KEY, serializeCustomPresets(list));
  };

  const layout = useMemo(() => layoutSheets(cards.map((c) => {
    const preset = c.separate
      ? separateLayoutPreset(presetById(c.typeId))
      : presetById(c.typeId);
    const page = c.pages[c.frontPage] || c.pages[0];
    const cropAspect = page
      ? (c.frontCrop.w * page.w) / Math.max(1, c.frontCrop.h * page.h)
      : 1.6;
    const aspect = preset.rotatePortrait && page && page.h > page.w
      ? 1 / cropAspect : cropAspect;
    return {
      id: c.id, preset, frontAspect: aspect,
      hasBack: preset.layout === "strip" &&
        (c.backPage !== null || c.mirrorBack || c.blankBack),
      orientation: c.orientation,
      offsetMm: c.offsetMm,
    };
  })), [cards]);

  /* Rendered side thumbnails for the sheet preview. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const card of cards) {
        for (const side of ["front", "back", "strip"] as const) {
          if (side === "strip" &&
            (card.separate || presetById(card.typeId).layout !== "single-strip")) continue;
          if (side === "back" && card.backPage === null && !card.mirrorBack) continue;
          const canvas = await sideCanvas(card, side, 640);
          next[`${card.id}:${side}`] = canvas.toDataURL("image/jpeg", 0.88);
        }
      }
      if (!cancelled) setSideUrls(next);
    })();
    return () => { cancelled = true; };
  }, [cards]);

  /* ---------- file loading ---------- */

  const askPassword = useCallback((fileName: string, why: string) =>
    new Promise<string | null>((resolve) => {
      setPasswordText("");
      setPasswordAsk({ fileName, why, resolve });
    }), []);

  const loadPdf = useCallback(async (file: File): Promise<{ pages: PageImg[]; text: string }> => {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const buf = await file.arrayBuffer();
    const { doc, source } = await openWithPasswordFlow({
      fileName: file.name,
      open: (password) => pdfjs.getDocument({ data: buf.slice(0), password }).promise,
      isPasswordError: isPdfPasswordError,
      askPassword: (why) => askPassword(file.name, why),
    });
    if (source === "filename") {
      setMessage(`Opened ${file.name} — file name worked as password ✓`);
    }
    const pages: PageImg[] = [];
    let text = "";
    for (let n = 1; n <= Math.min(doc.numPages, 6); n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(3, Math.max(1.5, 1654 / base.width));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      pages.push({ src: canvas.toDataURL("image/jpeg", 0.92), w: canvas.width, h: canvas.height });
      if (n <= 2) {
        try {
          const tc = await page.getTextContent();
          text += " " + tc.items.map((i) => ("str" in i ? i.str : "")).join(" ");
        } catch { /* scanned PDF — no text layer */ }
      }
    }
    return { pages, text };
  }, [askPassword]);

  const loadImageFile = useCallback(async (file: File): Promise<{ pages: PageImg[]; text: string }> => {
    const src = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const img = await loadImage(src);
    return { pages: [{ src, w: img.naturalWidth, h: img.naturalHeight }], text: "" };
  }, []);

  /** Front/back crops exactly like the reference tools extract:
   *  fixed-position cuts for eAadhaar/Voter A4 pages, whole page for
   *  MEDiSEP/UHID/Kathir, otherwise card trim aspect-locked to the
   *  printed side size so front and back set identically. */
  const extractCrops = useCallback(async (
    preset: ReturnType<typeof presetById>, pages: PageImg[],
    custom: CustomPreset | null,
  ) => {
    const pageAspect = pages[0] ? pages[0].w / pages[0].h : 0.707;
    const plan = extractRects(preset, pageAspect);
    const frontTarget = cropAspectForPreset(preset, pageAspect);
    const frontCrop = custom?.frontCrop
      ? clampRect(custom.frontCrop)
      : plan.fixed
        ? plan.front
        : preset.trimMode === "none"
          ? { ...MANUAL_DEFAULT_CROP }
          : await trimPage(pages[0], plan.front, frontTarget,
              preset.trimMode);
    const frontPixelAspect = pages[0]
      ? (frontCrop.w * pages[0].w) / Math.max(1, frontCrop.h * pages[0].h)
      : 1.6;
    let backPage: number | null = null;
    let backCrop: Rect = plan.back || plan.front;
    if (preset.extract === "fixed-front-back" && plan.back) {
      backPage = 0;
      backCrop = custom?.backCrop
        ? clampRect(custom.backCrop)
        : plan.fixed
          ? plan.back
          : await trimPage(pages[0], plan.back,
              cropAspectForPreset(preset, pageAspect, frontPixelAspect));
    } else if (pages.length > 1) {
      backPage = 1;
      const backAspect = pages[1].w / pages[1].h;
      backCrop = custom?.backCrop
        ? clampRect(custom.backCrop)
        : plan.fixed
          ? { x: 0, y: 0, w: 1, h: 1 }
          : preset.trimMode === "none"
            ? { ...MANUAL_DEFAULT_CROP }
            : await trimPage(pages[1], { x: 0, y: 0, w: 1, h: 1 },
                cropAspectForPreset(preset, backAspect, frontPixelAspect),
                preset.trimMode);
    }
    return { frontCrop, backCrop, backPage };
  }, []);

  const buildCard = useCallback(async (
    fileName: string, pages: PageImg[], text: string,
  ): Promise<Card> => {
    const custom = matchCustomPreset({ text, fileName }, presets);
    const detected = detectCardType({
      text, fileName, pageCount: pages.length,
      pageAspect: pages[0] ? pages[0].w / pages[0].h : undefined,
    });
    const typeId = custom ? custom.baseType : detected.type;
    const preset = presetById(typeId);
    const { frontCrop, backCrop, backPage } =
      await extractCrops(preset, pages, custom);
    return {
      id: uid(), fileName, typeId,
      customName: custom ? custom.name : null,
      detectedLabel: custom
        ? `Saved preset “${custom.name}” applied`
        : detected.confidence === "low"
          ? "Type not sure — Misc / PVC (change if needed)"
          : `Detected: ${preset.label} (${detected.reason})`,
      pages, frontPage: 0, backPage, frontCrop, backCrop,
      border: typeId === "voter" ? true : custom ? custom.border : true,
      orientation: custom ? custom.orientation : "horizontal",
      mirrorBack: backPage === null && preset.mirrorSinglePage && pages.length === 1,
      blankBack: false, offsetMm: { x: 0, y: 0 }, text,
      separate: false, pair: { front: null, back: null },
    };
  }, [presets, extractCrops]);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    setMessage("");
    for (const file of list) {
      setBusy(`Reading ${file.name}…`);
      try {
        const isPdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf";
        const { pages, text } = isPdf ? await loadPdf(file) : await loadImageFile(file);
        const card = await buildCard(file.name, pages, text);
        setCards((prev) => [...prev, card]);
        if (card.typeId === "rc") {
          setCropOpenId(card.id);
          setMessage("RC Book — adjust the crop box for front and back, then Done ✓");
        }
      } catch (err) {
        setMessage(err instanceof Error && err.message === "password-cancelled"
          ? `${file.name} skipped — password not given.`
          : `Could not read ${file.name}. Please check the file.`);
      }
    }
    setBusy("");
  }, [loadPdf, loadImageFile, buildCard]);

  const addBackFile = useCallback(async (cardId: string, file: File) => {
    setBusy(`Reading ${file.name}…`);
    try {
      const isPdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf";
      const { pages } = isPdf ? await loadPdf(file) : await loadImageFile(file);
      const card = cards.find((c) => c.id === cardId);
      const preset = card ? presetById(card.typeId) : presetById("misc");
      const frontPage = card?.pages[card.frontPage];
      const frontAspect = card && frontPage
        ? (card.frontCrop.w * frontPage.w) / Math.max(1, card.frontCrop.h * frontPage.h)
        : undefined;
      const backCrop = preset.trimMode === "none"
        ? { ...MANUAL_DEFAULT_CROP }
        : await trimPage(pages[0], { x: 0, y: 0, w: 1, h: 1 },
            cropAspectForPreset(preset, pages[0].w / pages[0].h, frontAspect),
            preset.trimMode);
      setCards((prev) => prev.map((c) => c.id === cardId ? {
        ...c,
        pages: [...c.pages, pages[0]],
        backPage: c.pages.length,
        backCrop, mirrorBack: false, blankBack: false,
      } : c));
    } catch {
      setMessage(`Could not read ${file.name}.`);
    }
    setBusy("");
  }, [loadPdf, loadImageFile, cards]);

  /* ---------- separate Front / Back upload (scanned sides) ---------- */

  /** Load one side file (PDF first page, or image) with password flow. */
  const loadSideFile = useCallback(async (file: File) => {
    const kind = sideFileKind(file.name, file.type);
    const { pages, text } = kind === "pdf"
      ? await loadPdf(file) : await loadImageFile(file);
    // Multi-page PDF side (reference RC): staff pick the page first.
    let page = pages[0];
    if (kind === "pdf" && pages.length > 1) {
      const idx = await new Promise<number>((resolve) =>
        setPagePick({ title: file.name, pages, resolve }));
      page = pages[idx] || pages[0];
    }
    return { kind, pages, text, page, pageCount: pages.length };
  }, [loadPdf, loadImageFile]);

  /** New card from a separate front file (+ back file dropped with
   *  it, or a pending back uploaded earlier). */
  const addSeparateFront = useCallback(async (file: File, backFile?: File) => {
    setMessage("");
    setBusy(`Reading front ${file.name}…`);
    try {
      const side = await loadSideFile(file);
      const custom = matchCustomPreset({ text: side.text, fileName: file.name }, presets);
      const detected = detectCardType({
        text: side.text, fileName: file.name, pageCount: 1,
        pageAspect: side.page.w / side.page.h,
      });
      const typeId = custom ? custom.baseType : detected.type;
      const preset = presetById(typeId);
      const frontCrop = custom?.frontCrop
        ? clampRect(custom.frontCrop)
        : preset.trimMode === "none"
          ? { ...MANUAL_DEFAULT_CROP }
          : await trimPage(side.page, { x: 0, y: 0, w: 1, h: 1 },
              cropAspectForPreset(preset, side.page.w / side.page.h),
              preset.trimMode);
      const frontAspect = (frontCrop.w * side.page.w) /
        Math.max(1, frontCrop.h * side.page.h);
      const pages = [side.page];
      let backPage: number | null = null;
      let backCrop: Rect = { x: 0, y: 0, w: 1, h: 1 };
      let pair: SeparatePair = setSeparateSide(
        { front: null, back: null }, "front",
        { fileName: file.name, kind: side.kind, pageCount: side.pageCount });
      if (backFile) {
        const backSide = await loadSideFile(backFile);
        pages.push(backSide.page);
        backPage = 1;
        backCrop = preset.trimMode === "none"
          ? { ...MANUAL_DEFAULT_CROP }
          : await trimPage(backSide.page, { x: 0, y: 0, w: 1, h: 1 },
              cropAspectForPreset(preset, backSide.page.w / backSide.page.h,
                frontAspect), preset.trimMode);
        pair = setSeparateSide(pair, "back", {
          fileName: backFile.name, kind: backSide.kind,
          pageCount: backSide.pageCount,
        });
      } else if (pendingBack) {
        pages.push(pendingBack.page);
        backPage = 1;
        backCrop = expandRectToAspect(pendingBack.crop,
          cropAspectForPreset(preset,
            pendingBack.page.w / pendingBack.page.h, frontAspect) ??
            frontAspect,
          pendingBack.page.w / pendingBack.page.h);
        pair = setSeparateSide(pair, "back", {
          fileName: pendingBack.fileName, kind: pendingBack.kind,
          pageCount: pendingBack.pageCount,
        });
        setPendingBack(null);
      }
      const card: Card = {
        id: uid(), fileName: file.name, typeId,
        customName: custom ? custom.name : null,
        detectedLabel: custom
          ? `Saved preset “${custom.name}” applied`
          : detected.confidence === "low"
            ? "Separate front — type not sure, Misc / PVC (change if needed)"
            : `Separate front — detected: ${preset.label} (${detected.reason})`,
        pages, frontPage: 0, backPage, frontCrop, backCrop,
        border: typeId === "voter" ? true : custom ? custom.border : true,
        orientation: custom ? custom.orientation : "horizontal",
        mirrorBack: false, blankBack: false,
        offsetMm: { x: 0, y: 0 }, text: side.text,
        separate: true, pair,
      };
      setCards((prev) => [...prev, card]);
      if (typeId === "rc") setCropOpenId(card.id);
      setMessage(backPage !== null
        ? "Front + back paired ✓ — check crop, then print."
        : "Front added ✓ — now upload the back side, or keep front only / blank back.");
      if (side.pageCount > 1) {
        setMessage(`Front added from page 1 of ${file.name}. Upload the back side separately.`);
      }
    } catch (err) {
      setMessage(err instanceof Error && err.message === "password-cancelled"
        ? `${file.name} skipped — password not given.`
        : `Could not read ${file.name}. Please check the file.`);
    }
    setBusy("");
  }, [loadSideFile, presets, pendingBack]);

  /** Attach a back file to the latest separate card waiting for one;
   *  if none is waiting, hold it as pending back for the next front. */
  const addSeparateBack = useCallback(async (file: File) => {
    setMessage("");
    setBusy(`Reading back ${file.name}…`);
    try {
      const side = await loadSideFile(file);
      const waiting = [...cards].reverse().find((c) =>
        c.separate && separatePairStatus(c.pair) === "front-only" &&
        !c.blankBack && !c.mirrorBack);
      const waitingPage = waiting?.pages[waiting.frontPage];
      const waitingFrontAspect = waiting && waitingPage
        ? (waiting.frontCrop.w * waitingPage.w) /
          Math.max(1, waiting.frontCrop.h * waitingPage.h)
        : undefined;
      const crop = waiting && presetById(waiting.typeId).trimMode === "none"
        ? { ...MANUAL_DEFAULT_CROP }
        : await trimPage(side.page, { x: 0, y: 0, w: 1, h: 1 },
            waiting
              ? cropAspectForPreset(presetById(waiting.typeId),
                  side.page.w / side.page.h, waitingFrontAspect)
              : null,
            waiting ? presetById(waiting.typeId).trimMode === "content"
              ? "content" : "card" : "card");
      if (!waiting) {
        setPendingBack({
          fileName: file.name, page: side.page, crop, text: side.text,
          kind: side.kind, pageCount: side.pageCount,
        });
        setMessage("Back ready ✓ — now upload the front side to pair them.");
      } else {
        setCards((prev) => prev.map((c) => c.id === waiting.id ? {
          ...c,
          pages: [...c.pages, side.page],
          backPage: c.pages.length,
          backCrop: crop, mirrorBack: false, blankBack: false,
          pair: setSeparateSide(c.pair, "back", {
            fileName: file.name, kind: side.kind, pageCount: side.pageCount,
          }),
        } : c));
        setMessage("Front + back paired ✓ — check crop, then print.");
      }
    } catch (err) {
      setMessage(err instanceof Error && err.message === "password-cancelled"
        ? `${file.name} skipped — password not given.`
        : `Could not read ${file.name}. Please check the file.`);
    }
    setBusy("");
  }, [loadSideFile, cards]);

  /** Drop handling for the Front/Back zones: one file = that side;
   *  two files dropped together pair as front + back. */
  const dropSeparate = useCallback(async (side: SideName, files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    if (list.length >= 2) {
      await addSeparateFront(list[0], list[1]);
      return;
    }
    if (side === "front") await addSeparateFront(list[0]);
    else await addSeparateBack(list[0]);
  }, [addSeparateFront, addSeparateBack]);

  /** Replace one side file of a separate card (front or back). */
  const replaceSideFile = useCallback(async (
    cardId: string, side: SideName, file: File,
  ) => {
    setBusy(`Reading ${side} ${file.name}…`);
    try {
      const loaded = await loadSideFile(file);
      const existing = cards.find((c) => c.id === cardId);
      const existingFrontPage = existing?.pages[existing.frontPage];
      const existingFrontAspect = existing && existingFrontPage
        ? (existing.frontCrop.w * existingFrontPage.w) /
          Math.max(1, existing.frontCrop.h * existingFrontPage.h)
        : undefined;
      const crop = existing && presetById(existing.typeId).trimMode === "none"
        ? { ...MANUAL_DEFAULT_CROP }
        : await trimPage(loaded.page, { x: 0, y: 0, w: 1, h: 1 },
            existing
              ? cropAspectForPreset(presetById(existing.typeId),
                  loaded.page.w / loaded.page.h, existingFrontAspect)
              : null,
            existing && presetById(existing.typeId).trimMode === "content"
              ? "content" : "card");
      setCards((prev) => prev.map((c) => {
        if (c.id !== cardId) return c;
        const pages = [...c.pages];
        const info = { fileName: file.name, kind: loaded.kind, pageCount: loaded.pageCount };
        if (side === "front") {
          pages[c.frontPage] = loaded.page;
          return { ...c, pages, frontCrop: crop, fileName: file.name,
            pair: setSeparateSide(c.pair, "front", info) };
        }
        if (c.backPage !== null) pages[c.backPage] = loaded.page;
        else pages.push(loaded.page);
        return { ...c, pages, backCrop: crop,
          backPage: c.backPage !== null ? c.backPage : c.pages.length,
          mirrorBack: false, blankBack: false,
          pair: setSeparateSide(c.pair, "back", info) };
      }));
      setMessage(`${side === "front" ? "Front" : "Back"} replaced with ${file.name} ✓`);
    } catch {
      setMessage(`Could not read ${file.name}.`);
    }
    setBusy("");
  }, [loadSideFile, cards]);

  /** Remove one side: back removal = front-only; front removal
   *  promotes the back to front (or removes the card if no back). */
  const removeSide = (card: Card, side: SideName) => {
    if (side === "front" && card.backPage === null) {
      setCards((prev) => prev.filter((c) => c.id !== card.id));
      return;
    }
    if (side === "back") {
      patchCard(card.id, {
        backPage: null, mirrorBack: false, blankBack: false,
        pair: removeSeparateSide(card.pair, "back"),
      });
      return;
    }
    patchCard(card.id, {
      frontPage: card.backPage!, frontCrop: card.backCrop,
      fileName: card.pair.back?.fileName || card.fileName,
      backPage: null, mirrorBack: false, blankBack: false,
      pair: removeSeparateSide(card.pair, "front"),
    });
  };

  const loadDummies = useCallback(async () => {
    setBusy("Loading dummy samples…");
    const samples: { name: string; pages: PageImg[]; text: string }[] = [
      { name: "dummy-eaadhaar.pdf",
        pages: [dummyPage("Unique Identification Authority of India",
          ["Name: DUMMY PERSON", "Aadhaar No: 0000 0000 0000"], true)],
        text: "Unique Identification Authority of India Aadhaar" },
      { name: "dummy-voter.pdf",
        pages: [dummyHalves()],
        text: "Election Commission of India Elector EPIC" },
      { name: "dummy-licence.pdf",
        pages: [
          dummyPage("Driving Licence — SAMPLE FRONT", ["Name: DUMMY PERSON", "DL No: KL00 00000000000"]),
          dummyPage("Driving Licence — SAMPLE BACK", ["Class: LMV", "Valid till: 00-00-0000"]),
        ],
        text: "Driving Licence Sarathi" },
      { name: "dummy-rc.pdf",
        pages: [
          dummyPage("RC Book — SAMPLE FRONT", ["Regn No: KL00A0000", "Vehicle Class: LMV"]),
          dummyPage("RC Book — SAMPLE BACK", ["Chassis: DUMMY0000", "Fuel: PETROL"]),
        ],
        text: "Certificate of Registration Vehicle Class Chassis" },
      { name: "dummy-medisep.pdf",
        pages: [
          dummyPage("MEDiSEP — SAMPLE FRONT", ["Name: DUMMY PERSON", "MEDiSEP ID: 000000"], true),
          dummyPage("MEDiSEP — SAMPLE BACK", ["Hospital: DUMMY", "Valid: 00-00-0000"], true),
        ],
        text: "MEDiSEP Medical Insurance Scheme" },
      { name: "dummy-uhid.pdf",
        pages: [dummyPage("UHID — SAMPLE", ["Name: DUMMY PERSON", "UHID: 0000 0000"], true)],
        text: "UHID Unique Health ID" },
      { name: "dummy-kathir.pdf",
        pages: [
          dummyPage("Kathir — SAMPLE FRONT", ["Name: DUMMY PERSON", "Kathir ID: 0000"], true),
          dummyPage("Kathir — SAMPLE BACK", ["Address: DUMMY", "Valid: 00-00-0000"], true),
        ],
        text: "Kathir" },
      { name: "dummy-misc.pdf",
        pages: [
          dummyPage("Misc ID — SAMPLE FRONT", ["Name: DUMMY PERSON", "ID No: 000000"]),
          dummyPage("Misc ID — SAMPLE BACK", ["Address: DUMMY"]),
        ],
        text: "sample identity" },
    ];
    const built: Card[] = [];
    for (const s of samples) built.push(await buildCard(s.name, s.pages, s.text));
    setCards((prev) => [...prev, ...built]);
    setBusy("");
    setMessage("Dummy samples loaded — detection and layout can be tried safely.");
  }, [buildCard]);

  /** Dummy separate scanned sides (two JPEG files) for try-out. */
  const loadDummySeparate = async () => {
    const toFile = async (page: PageImg, name: string) => {
      const blob = await (await fetch(page.src)).blob();
      return new File([blob], name, { type: "image/jpeg" });
    };
    const front = await toFile(
      dummyPage("Scanned FRONT — SAMPLE", ["Name: DUMMY PERSON", "Card No: 0000 0000"]),
      "dummy-scan-front.jpg");
    const back = await toFile(
      dummyPage("Scanned BACK — SAMPLE", ["Address: DUMMY", "Valid till: 00-00-0000"]),
      "dummy-scan-back.jpg");
    await addSeparateFront(front, back);
  };

  /* ---------- card edits ---------- */

  const patchCard = (id: string, patch: Partial<Card>) =>
    setCards((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const changeType = async (card: Card, typeId: CardTypeId) => {
    const preset = presetById(typeId);
    if (card.separate) {
      // Separate front/back files: keep both sides and their crops,
      // only the size/type changes.
      patchCard(card.id, {
        typeId, customName: null,
        detectedLabel: `Set by staff: ${preset.label} (separate front/back)`,
      });
      return;
    }
    const { frontCrop, backCrop, backPage } =
      await extractCrops(preset, card.pages, null);
    patchCard(card.id, {
      typeId, customName: null, frontCrop, backCrop, backPage,
      mirrorBack: backPage === null && preset.mirrorSinglePage,
      blankBack: false,
      detectedLabel: `Set by staff: ${preset.label}`,
    });
  };

  const savePreset = () => {
    if (!saveForm) return;
    const card = cards.find((c) => c.id === saveForm.cardId);
    if (!card || !saveForm.name.trim()) return;
    const keywords = saveForm.keywords.split(",").map((k) => k.trim()).filter(Boolean);
    const existing = presets.find(
      (p) => p.name.toLowerCase() === saveForm.name.trim().toLowerCase());
    persistPresets(upsertCustomPreset(presets, {
      id: existing?.id || uid(),
      name: saveForm.name.trim(),
      keywords,
      baseType: card.typeId,
      frontCrop: card.frontCrop,
      backCrop: card.backPage !== null ? card.backCrop : null,
      border: card.border,
      orientation: card.orientation,
      // eslint-disable-next-line react-hooks/purity -- event handler, not render
      createdAt: existing?.createdAt || Date.now(),
    }));
    patchCard(card.id, { customName: saveForm.name.trim() });
    setSaveForm(null);
    setMessage(`Preset “${saveForm.name.trim()}” saved on this computer. Matching files will use it automatically.`);
  };

  /* ---------- output ---------- */

  const composeSheet = useCallback(async (sheet: number): Promise<string> => {
    const W = 2480, H = 3508; // A4 at 300 dpi
    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    const px = (mm: number) => (mm / A4.wMm) * W;
    for (const pl of layout.placements.filter((p) => p.sheet === sheet)) {
      const card = cards.find((c) => c.id === pl.cardId);
      if (!card) continue;
      const x = px(pl.xMm), y = (pl.yMm / A4.hMm) * H;
      const w = px(pl.wMm), h = (pl.hMm / A4.hMm) * H;
      if (card.blankBack && pl.side === "back") {
        ctx.fillStyle = "#fff"; ctx.fillRect(x, y, w, h);
      } else {
        const side = await sideCanvas(card, pl.side, Math.round(Math.max(w, h)));
        ctx.save();
        ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        if (pl.rotateDeg === 0 && !card.separate &&
            presetById(card.typeId).extract === "full-page" &&
            presetById(card.typeId).fillMode === "contain") {
          // MEDiSEP/UHID whole page: contain-fit inside the box
          // (measured white bars). Kathir fills 90x55 exactly.
          const scale = Math.min(w / side.width, h / side.height);
          const dw = side.width * scale, dh = side.height * scale;
          ctx.drawImage(side, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
        } else if (pl.rotateDeg !== 0) {
          ctx.translate(x + w / 2, y + h / 2);
          ctx.rotate((pl.rotateDeg * Math.PI) / 180);
          ctx.drawImage(side, -h / 2, -w / 2, h, w);
        } else {
          ctx.drawImage(side, x, y, w, h);
        }
        ctx.restore();
      }
    }
    const sheetPlacementsAll = layout.placements.filter((p) => p.sheet === sheet);
    const yPx = (mm: number) => (mm / A4.hMm) * H;
    // One border rectangle around each fitted front+back pair.
    for (const box of cardBoxes(sheetPlacementsAll)) {
      const card = cards.find((c) => c.id === box.cardId);
      if (!card?.border) continue;
      ctx.strokeStyle = "#111"; ctx.lineWidth = 2;
      ctx.strokeRect(px(box.xMm) + 1, yPx(box.yMm) + 1,
        px(box.wMm) - 2, yPx(box.hMm) - 2);
    }
    // Single light centre fold line between front and back.
    ctx.strokeStyle = "rgba(71,85,105,0.8)";
    ctx.lineWidth = Math.max(2, px(0.25));
    ctx.setLineDash([px(1.4), px(1.1)]);
    for (const line of foldLines(sheetPlacementsAll)) {
      ctx.beginPath();
      ctx.moveTo(px(line.xMm), yPx(line.yMm));
      ctx.lineTo(px(line.xMm), yPx(line.yMm + line.lengthMm));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // Optional light cutting marks at the pair corners.
    if (cutMarks) {
      ctx.strokeStyle = "rgba(148,163,184,0.85)";
      ctx.lineWidth = Math.max(2, px(0.2));
      for (const seg of cutMarkSegments(sheetPlacementsAll)) {
        ctx.beginPath();
        ctx.moveTo(px(seg.x1Mm), yPx(seg.y1Mm));
        ctx.lineTo(px(seg.x2Mm), yPx(seg.y2Mm));
        ctx.stroke();
      }
    }
    return canvas.toDataURL("image/jpeg", 0.9);
  }, [cards, layout, cutMarks]);

  const downloadPdf = async () => {
    if (!cards.length) return;
    setBusy("Making lamination PDF…");
    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
      for (let s = 0; s < layout.sheetCount; s++) {
        if (s > 0) pdf.addPage("a4", "portrait");
        const img = await composeSheet(s);
        pdf.addImage(img, "JPEG", 0, 0, A4.wMm, A4.hMm);
      }
      pdf.save("lamination-sheet.pdf");
      setMessage("PDF downloaded. Print at 100% / Actual size — do not use Fit to page.");
    } finally { setBusy(""); }
  };

  const printSheets = async () => {
    if (!cards.length) return;
    setBusy("Preparing print…");
    const imgs: string[] = [];
    for (let s = 0; s < layout.sheetCount; s++) imgs.push(await composeSheet(s));
    setBusy("");
    const win = window.open("", "_blank");
    if (!win) { setMessage("Print window was blocked — please allow popups for this site."); return; }
    win.document.write(`<!doctype html><title>Lamination print — 100% Actual size</title>
      <style>@page{size:A4;margin:0}body{margin:0}img{width:210mm;height:297mm;display:block;page-break-after:always}</style>
      ${imgs.map((src) => `<img src="${src}">`).join("")}
      <script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script>`);
    win.document.close();
  };

  const downloadPvc = async (card: Card, side: "front" | "back") => {
    const src = await sideCanvas(card, side, PVC.wPx);
    const canvas = document.createElement("canvas");
    canvas.width = PVC.wPx; canvas.height = PVC.hPx;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, PVC.wPx, PVC.hPx);
    // Stretch/Fit choice exists only on DL/RC/eAadhaar reference
    // tools; Voter/Misc/Kathir PVC is plain Stretch.
    const r = pvcDrawRect(src.width, src.height,
      presetById(card.typeId).pvc === "stretch-fit" ? pvcMode : "stretch");
    ctx.drawImage(src, r.dx, r.dy, r.dw, r.dh);
    download(canvas.toDataURL("image/jpeg", 0.92),
      `${presetById(card.typeId).label.replace(/\s+/g, "-").toLowerCase()}-${side}-86x54mm.jpg`);
  };

  /* ---------- sheet mouse positioning (Photoshop-style drag) ---------- */

  const startSheetDrag = (cardId: string) => (e: React.PointerEvent) => {
    const card = cards.find((c) => c.id === cardId);
    const box = cardBoxes(layout.placements).find((b) => b.cardId === cardId);
    if (!card || !box) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedId(cardId);
    setDraggingId(cardId);
    sheetDragRef.current = {
      cardId, startX: e.clientX, startY: e.clientY,
      offset: { ...card.offsetMm },
      base: { xMm: box.xMm - card.offsetMm.x, yMm: box.yMm - card.offsetMm.y,
        wMm: box.wMm, hMm: box.hMm },
    };
  };

  const moveSheetDrag = (e: React.PointerEvent) => {
    const drag = sheetDragRef.current;
    const sheetEl = sheetRef.current;
    if (!drag || !sheetEl) return;
    const bounds = sheetEl.getBoundingClientRect();
    const mmPerPxX = A4.wMm / bounds.width;
    const mmPerPxY = A4.hMm / bounds.height;
    const raw = {
      x: drag.offset.x + (e.clientX - drag.startX) * mmPerPxX,
      y: drag.offset.y + (e.clientY - drag.startY) * mmPerPxY,
    };
    const next = clampOffsetMm(snapOffsetMm(raw), drag.base);
    patchCard(drag.cardId, {
      offsetMm: { x: Math.round(next.x * 10) / 10, y: Math.round(next.y * 10) / 10 },
    });
  };

  const endSheetDrag = () => {
    sheetDragRef.current = null;
    setDraggingId(null);
  };

  /* ---------- A4 preview zoom / pan (view only) ---------- */

  const applyZoom = useCallback((nextZoom: number,
    cursor = { x: 0, y: 0 }) => {
    const sheet = fitSheetPx(panelRef.current.w, panelRef.current.h);
    const r = zoomAtPoint(zoomRef.current, panRef.current, nextZoom, cursor);
    const pan = clampPreviewPan(r.pan, r.zoom, sheet, panelRef.current);
    zoomRef.current = r.zoom; panRef.current = pan;
    setPreviewZoom(r.zoom); setPreviewPan(pan);
  }, []);

  const resetPreviewZoom = useCallback(() => applyZoom(1), [applyZoom]);

  // Measure the preview panel so the default sheet fills it fully,
  // and wire plain mouse-wheel zoom over the preview (this panel
  // does not scroll the page, so wheel = zoom is safe; Ctrl+wheel
  // works too and no longer zooms the whole browser page).
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      panelRef.current = { w: r.width, h: r.height };
      setPanelSize({ w: r.width, h: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const cursor = { x: e.clientX - r.left - r.width / 2,
        y: e.clientY - r.top - r.height / 2 };
      const factor = Math.exp(-e.deltaY * 0.0015);
      applyZoom(clampPreviewZoom(zoomRef.current * factor), cursor);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => { ro.disconnect(); el.removeEventListener("wheel", onWheel); };
  }, [applyZoom]);

  /* Pan by dragging empty sheet/panel area when zoomed in. Dragging
   * a card pair still moves the pair (placements are excluded). */
  const startPan = (e: React.PointerEvent) => {
    if (previewZoom <= 1 && e.button !== 1) return;
    if ((e.target as HTMLElement).closest("[data-placement]")) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    panDragRef.current = { startX: e.clientX, startY: e.clientY,
      pan: { ...panRef.current } };
    setPanning(true);
  };
  const movePan = (e: React.PointerEvent) => {
    const drag = panDragRef.current;
    if (!drag) return;
    const sheet = fitSheetPx(panelRef.current.w, panelRef.current.h);
    const pan = clampPreviewPan({
      x: drag.pan.x + (e.clientX - drag.startX),
      y: drag.pan.y + (e.clientY - drag.startY),
    }, zoomRef.current, sheet, panelRef.current);
    panRef.current = pan; setPreviewPan(pan);
  };
  const endPan = () => { panDragRef.current = null; setPanning(false); };

  const previewKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "+" || e.key === "=") {
      e.preventDefault(); applyZoom(stepPreviewZoom(zoomRef.current, 1), { x: 0, y: -panelRef.current.h * 0.3 });
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault(); applyZoom(stepPreviewZoom(zoomRef.current, -1), { x: 0, y: -panelRef.current.h * 0.3 });
    } else if (e.key === "0") {
      e.preventDefault(); resetPreviewZoom();
    }
  };

  const nudgeSelected = (cardId: string) => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.1 : 0.5;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0],
      ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!delta) return;
    e.preventDefault();
    const card = cards.find((c) => c.id === cardId);
    const box = cardBoxes(layout.placements).find((b) => b.cardId === cardId);
    if (!card || !box) return;
    const base = { xMm: box.xMm - card.offsetMm.x, yMm: box.yMm - card.offsetMm.y,
      wMm: box.wMm, hMm: box.hMm };
    const next = clampOffsetMm(
      { x: card.offsetMm.x + delta[0], y: card.offsetMm.y + delta[1] }, base);
    patchCard(cardId, {
      offsetMm: { x: Math.round(next.x * 10) / 10, y: Math.round(next.y * 10) / 10 },
    });
  };

  /* ---------- render ---------- */

  const sheetPlacements = layout.placements.filter((p) => p.sheet === sheetIdx);

  return (
    <div className="flex h-full min-h-0 flex-col bg-gradient-to-br from-indigo-50 via-slate-50 to-teal-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 lg:flex-row">
      <style>{`@keyframes lam-rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
        .lam-rise{animation:lam-rise .45s ease both}`}</style>

      {/* Left: upload + cards */}
      <section className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 sm:p-4 lg:w-[45rem] lg:flex-none">
        <div
          role="button" tabIndex={0}
          onClick={() => fileRef.current?.click()}
          onKeyDown={(e) => { if (e.key === "Enter") fileRef.current?.click(); }}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); void addFiles(e.dataTransfer.files); }}
          className={`lam-rise cursor-pointer rounded-3xl border-2 border-dashed p-5 text-center transition ${
            dragOver
              ? "border-indigo-500 bg-indigo-100/70 dark:bg-indigo-500/20"
              : "border-indigo-300 bg-white/80 hover:border-indigo-400 hover:bg-white dark:border-indigo-500/40 dark:bg-white/5 dark:hover:bg-white/10"}`}
        >
          <FileUp className="mx-auto text-indigo-500" size={34} />
          <p className="mt-2 text-base font-black text-slate-800 dark:text-white">
            Drop ID card files here, or click to upload
          </p>
          <p className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
            PDF, JPG or PNG · Aadhaar, Voter, Licence, RC, MEDiSEP, UHID, Kathir — type is detected automatically.
            Password PDF? File name is tried first, then you can type the password.
          </p>
          <input ref={fileRef} type="file" multiple accept=".pdf,image/jpeg,image/png"
            className="hidden"
            onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }} />
        </div>

        {/* Separate scanned sides: front file + back file */}
        <div className="lam-rise">
          <div className="flex items-center gap-3" aria-hidden>
            <span className="h-px flex-1 bg-slate-300/70 dark:bg-white/15" />
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
              or separate sides — scanned front &amp; back
            </span>
            <span className="h-px flex-1 bg-slate-300/70 dark:bg-white/15" />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(["front", "back"] as const).map((side) => {
              const waitingCard = side === "back"
                ? [...cards].reverse().find((c) =>
                    c.separate && separatePairStatus(c.pair) === "front-only" &&
                    !c.blankBack && !c.mirrorBack)
                : undefined;
              const ready = side === "back" && pendingBack;
              return (
                <div key={side} role="button" tabIndex={0}
                  aria-label={`Upload ${side} side file`}
                  onClick={() => (side === "front" ? frontSideRef : backSideRef).current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      (side === "front" ? frontSideRef : backSideRef).current?.click();
                    }
                  }}
                  onDragOver={(e) => { e.preventDefault(); setSideDragOver(side); }}
                  onDragLeave={() => setSideDragOver(null)}
                  onDrop={(e) => {
                    e.preventDefault(); setSideDragOver(null);
                    void dropSeparate(side, e.dataTransfer.files);
                  }}
                  className={`cursor-pointer rounded-3xl border-2 border-dashed p-4 text-center transition ${
                    sideDragOver === side
                      ? "border-teal-500 bg-teal-100/70 dark:bg-teal-500/20"
                      : ready
                        ? "border-teal-400 bg-teal-50 dark:border-teal-500/50 dark:bg-teal-500/10"
                        : "border-teal-300 bg-white/80 hover:border-teal-400 hover:bg-white dark:border-teal-500/40 dark:bg-white/5 dark:hover:bg-white/10"}`}>
                  <ImageUp className="mx-auto text-teal-600 dark:text-teal-400" size={28} />
                  <p className="mt-1.5 text-sm font-black capitalize text-slate-800 dark:text-white">
                    Upload {side}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {ready
                      ? `Back ready: ${pendingBack.fileName} — upload front`
                      : waitingCard
                        ? `Pairs with front: ${waitingCard.pair.front?.fileName}`
                        : side === "front"
                          ? "Scanned front JPG/PNG/PDF"
                          : "Scanned back JPG/PNG/PDF"}
                  </p>
                </div>
              );
            })}
          </div>
          <input ref={frontSideRef} type="file" accept=".pdf,image/jpeg,image/png"
            className="hidden" aria-label="Front side file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void addSeparateFront(f);
              e.target.value = "";
            }} />
          <input ref={backSideRef} type="file" accept=".pdf,image/jpeg,image/png"
            className="hidden" aria-label="Back side file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void addSeparateBack(f);
              e.target.value = "";
            }} />
          {pendingBack && (
            <p className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800 ring-1 ring-teal-200 dark:bg-teal-500/10 dark:text-teal-200 dark:ring-teal-500/30">
              Back side ready: {pendingBack.fileName} — upload the front to pair them.
              <button type="button" onClick={() => setPendingBack(null)}
                className="ml-auto inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-extrabold text-rose-600 ring-1 ring-rose-200 transition hover:bg-rose-50 dark:bg-white/10 dark:ring-rose-500/30">
                <X size={12} /> Remove back
              </button>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void loadDummies()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-indigo-700 ring-1 ring-indigo-200 transition hover:bg-indigo-50 dark:bg-white/10 dark:text-indigo-200 dark:ring-white/15">
            <Sparkles size={14} /> Load dummy samples
          </button>
          <button type="button" onClick={() => void loadDummySeparate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-teal-700 ring-1 ring-teal-200 transition hover:bg-teal-50 dark:bg-white/10 dark:text-teal-200 dark:ring-white/15">
            <ImageUp size={14} /> Dummy front + back images
          </button>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {cards.length} card{cards.length === 1 ? "" : "s"} · {layout.sheetCount} A4 sheet{layout.sheetCount === 1 ? "" : "s"}
          </span>
          {busy && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-300">
              <Loader2 size={14} className="animate-spin" /> {busy}
            </span>
          )}
        </div>

        {message && (
          <p className="lam-rise rounded-2xl bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800 ring-1 ring-teal-200 dark:bg-teal-500/10 dark:text-teal-200 dark:ring-teal-500/30">
            {message}
          </p>
        )}

        {passwordAsk && (
          <div className="lam-rise rounded-3xl bg-amber-50 p-4 ring-1 ring-amber-300 dark:bg-amber-500/10 dark:ring-amber-500/40">
            <p className="flex items-center gap-2 text-sm font-black text-amber-900 dark:text-amber-100">
              <KeyRound size={16} /> Password needed — {passwordAsk.fileName}
            </p>
            <p className="mt-1 text-xs font-semibold text-amber-800 dark:text-amber-200">
              {passwordAsk.why === "filename-wrong"
                ? "File name was tried as password — it was wrong. Type the correct password (Aadhaar: first 4 letters of name + birth year)."
                : passwordAsk.why === "typed-wrong"
                  ? "That password was wrong. Please type it again."
                  : "This PDF is password protected. Type the password (Aadhaar: first 4 letters of name + birth year)."}
            </p>
            <div className="mt-3 flex gap-2">
              <input autoFocus value={passwordText}
                onChange={(e) => setPasswordText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && passwordText) {
                    passwordAsk.resolve(passwordText); setPasswordAsk(null);
                  }
                }}
                placeholder="Password" type="text" autoComplete="off"
                className="min-w-0 flex-1 rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 outline-none focus:border-amber-500 dark:border-amber-500/40 dark:bg-slate-900 dark:text-white" />
              <button type="button" disabled={!passwordText}
                onClick={() => { passwordAsk.resolve(passwordText); setPasswordAsk(null); }}
                className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-extrabold text-white transition hover:bg-amber-400 disabled:opacity-40">
                Open
              </button>
              <button type="button"
                onClick={() => { passwordAsk.resolve(null); setPasswordAsk(null); }}
                className="rounded-xl bg-white px-3 py-2 text-sm font-extrabold text-slate-600 ring-1 ring-slate-200 dark:bg-white/10 dark:text-slate-200">
                Skip
              </button>
            </div>
            <p className="mt-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              Password is used only to open this file. It is never saved.
            </p>
          </div>
        )}

        {pagePick && (
          <div className="lam-rise rounded-3xl bg-indigo-50 p-4 ring-1 ring-indigo-300 dark:bg-indigo-500/10 dark:ring-indigo-500/40">
            <p className="text-sm font-black text-indigo-900 dark:text-indigo-100">
              {pagePick.title} has {pagePick.pages.length} pages — pick the page for this side
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {pagePick.pages.map((pg, i) => (
                <button key={i} type="button"
                  onClick={() => { pagePick.resolve(i); setPagePick(null); }}
                  className="group w-28 overflow-hidden rounded-xl bg-white ring-1 ring-indigo-200 transition hover:ring-2 hover:ring-indigo-500 dark:bg-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={pg.src} alt={`Page ${i + 1}`} className="h-36 w-full object-contain" />
                  <span className="block py-1 text-[11px] font-extrabold text-indigo-700 dark:text-indigo-200">
                    Page {i + 1}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {cards.map((card, idx) => {
          const preset = presetById(card.typeId);
          const isStrip = preset.layout === "strip" || card.separate;
          const page = card.pages[card.frontPage] || card.pages[0];
          const aspect = page ? (card.frontCrop.w * page.w) / Math.max(1, card.frontCrop.h * page.h) : 1.6;
          const sideH = sideHeightMm(preset,
            preset.rotatePortrait && page && page.h > page.w ? 1 / aspect : aspect);
          return (
            <article key={card.id}
              className="lam-rise rounded-3xl bg-white/90 p-3 shadow-sm ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10"
              style={{ animationDelay: `${idx * 60}ms` }}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-black text-white">
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black text-slate-800 dark:text-white">{card.fileName}</p>
                  <p className="truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {card.detectedLabel}
                  </p>
                </div>
                <button type="button" aria-label="Remove card"
                  onClick={() => setCards((prev) => prev.filter((c) => c.id !== card.id))}
                  className="rounded-lg p-1.5 text-rose-500 transition hover:bg-rose-50 dark:hover:bg-rose-500/10">
                  <Trash2 size={16} />
                </button>
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {CARD_PRESETS.map((p) => (
                  <button key={p.id} type="button"
                    onClick={() => void changeType(card, p.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold transition ${
                      card.typeId === p.id && !card.customName
                        ? "bg-indigo-600 text-white shadow"
                        : "bg-slate-100 text-slate-600 hover:bg-indigo-100 hover:text-indigo-700 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-indigo-500/20"}`}>
                    {p.label}
                  </button>
                ))}
                {card.customName && (
                  <span className="rounded-full bg-teal-600 px-2.5 py-1 text-[11px] font-extrabold text-white">
                    {card.customName}
                  </span>
                )}
              </div>

              <p className="mt-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {preset.hint} Final size:{" "}
                <strong className="text-slate-700 dark:text-slate-200">
                  {`${sizeLabel(preset.sideWmm, sideH)} per side`}
                </strong>
              </p>

              {card.separate && (
                <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {(["front", "back"] as const).map((side) => {
                    const info = card.pair[side];
                    return (
                      <div key={side}
                        className="flex items-center gap-1.5 rounded-2xl bg-teal-50 px-2.5 py-1.5 ring-1 ring-teal-100 dark:bg-teal-500/10 dark:ring-teal-500/20">
                        <span className="shrink-0 rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">
                          {side}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-teal-900 dark:text-teal-100"
                          title={info?.fileName}>
                          {info ? info.fileName : "No back yet — upload back above"}
                        </span>
                        <button type="button"
                          onClick={() => {
                            replaceTargetRef.current = { cardId: card.id, side };
                            replaceSideRef.current?.click();
                          }}
                          className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-teal-700 ring-1 ring-teal-200 transition hover:bg-teal-100 dark:bg-white/10 dark:text-teal-200 dark:ring-teal-500/30">
                          {info ? "Replace" : "Upload"}
                        </button>
                        {info && (
                          <button type="button" aria-label={`Remove ${side} side`}
                            onClick={() => removeSide(card, side)}
                            className="shrink-0 rounded-full bg-white p-1 text-rose-500 ring-1 ring-rose-200 transition hover:bg-rose-50 dark:bg-white/10 dark:ring-rose-500/30">
                            <X size={11} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {card.typeId !== "voter" && (
                  <Toggle label="Border" on={card.border}
                    onClick={() => patchCard(card.id, { border: !card.border })} />
                )}
                {isStrip && (
                  <Toggle label={card.orientation === "vertical" ? "Vertical" : "Horizontal"}
                    on={card.orientation === "vertical"}
                    onClick={() => patchCard(card.id, {
                      orientation: card.orientation === "vertical" ? "horizontal" : "vertical",
                    })} />
                )}
                {isStrip && card.backPage === null && (
                  <>
                    <Toggle label="Mirror back" on={card.mirrorBack}
                      onClick={() => patchCard(card.id, { mirrorBack: !card.mirrorBack, blankBack: false })} />
                    <Toggle label="Blank back" on={card.blankBack}
                      onClick={() => patchCard(card.id, { blankBack: !card.blankBack, mirrorBack: false })} />
                    <SmallButton onClick={() => {
                      backTargetRef.current = card.id;
                      backFileRef.current?.click();
                    }}>
                      <Plus size={13} /> Add back file
                    </SmallButton>
                  </>
                )}
                <SmallButton onClick={() => setCropOpenId(cropOpenId === card.id ? null : card.id)}>
                  <ScanLine size={13} /> Adjust crop
                </SmallButton>
                {(card.offsetMm.x !== 0 || card.offsetMm.y !== 0) && (
                  <SmallButton onClick={() => patchCard(card.id, { offsetMm: { x: 0, y: 0 } })}>
                    <Move size={13} /> Reset position
                    ({card.offsetMm.x > 0 ? "+" : ""}{card.offsetMm.x},
                    {card.offsetMm.y > 0 ? "+" : ""}{card.offsetMm.y} mm)
                  </SmallButton>
                )}
                <SmallButton onClick={() => setSaveForm({
                  cardId: card.id,
                  name: card.customName || "",
                  keywords: "",
                })}>
                  <Save size={13} /> Save as preset
                </SmallButton>
                <span className="mx-1 hidden h-5 w-px bg-slate-200 dark:bg-white/10 sm:block" />
                {preset.pvc !== "none" && (
                  <SmallButton onClick={() => void downloadPvc(card, "front")}>
                    <Download size={13} /> PVC JPG{preset.pvc === "single" ? "" : " Front"}
                  </SmallButton>
                )}
                {preset.pvc !== "none" && preset.pvc !== "single" &&
                  (card.backPage !== null || card.mirrorBack) && isStrip && (
                  <SmallButton onClick={() => void downloadPvc(card, "back")}>
                    <Download size={13} /> PVC JPG Back
                  </SmallButton>
                )}
              </div>

              {saveForm?.cardId === card.id && (
                <div className="lam-rise mt-3 rounded-2xl bg-teal-50 p-3 ring-1 ring-teal-200 dark:bg-teal-500/10 dark:ring-teal-500/30">
                  <p className="text-xs font-black text-teal-900 dark:text-teal-100">
                    Save this crop as a preset — next matching file will use it automatically.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <input value={saveForm.name} placeholder="Preset name (e.g. Aadhaar)"
                      onChange={(e) => setSaveForm({ ...saveForm, name: e.target.value })}
                      className="min-w-40 flex-1 rounded-xl border border-teal-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 outline-none dark:border-teal-500/40 dark:bg-slate-900 dark:text-white" />
                    <input value={saveForm.keywords}
                      placeholder="Match words, comma separated (optional)"
                      onChange={(e) => setSaveForm({ ...saveForm, keywords: e.target.value })}
                      className="min-w-40 flex-1 rounded-xl border border-teal-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 outline-none dark:border-teal-500/40 dark:bg-slate-900 dark:text-white" />
                    <button type="button" onClick={savePreset} disabled={!saveForm.name.trim()}
                      className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-4 py-2 text-sm font-extrabold text-white transition hover:bg-teal-500 disabled:opacity-40">
                      <Check size={15} /> Save preset
                    </button>
                    <button type="button" onClick={() => setSaveForm(null)}
                      className="rounded-xl bg-white px-3 py-2 text-sm font-extrabold text-slate-600 ring-1 ring-slate-200 dark:bg-white/10 dark:text-slate-200">
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {cropOpenId === card.id && (
                <CropEditor card={card} onChange={(patch) => patchCard(card.id, patch)}
                  onClose={() => setCropOpenId(null)} />
              )}
            </article>
          );
        })}

        <input ref={backFileRef} type="file" accept=".pdf,image/jpeg,image/png" className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file && backTargetRef.current) void addBackFile(backTargetRef.current, file);
            e.target.value = "";
          }} />
        <input ref={replaceSideRef} type="file" accept=".pdf,image/jpeg,image/png"
          className="hidden" aria-label="Replace side file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            const target = replaceTargetRef.current;
            if (file && target) void replaceSideFile(target.cardId, target.side, file);
            e.target.value = "";
          }} />

        {presets.length > 0 && (
          <div className="rounded-3xl bg-white/80 p-3 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10">
            <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <Layers size={14} /> Saved presets (this computer)
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <span key={p.id}
                  className="inline-flex items-center gap-1 rounded-full bg-teal-50 py-1 pl-3 pr-1 text-xs font-extrabold text-teal-800 ring-1 ring-teal-200 dark:bg-teal-500/10 dark:text-teal-200 dark:ring-teal-500/30">
                  {p.name}
                  <button type="button" aria-label={`Delete preset ${p.name}`}
                    onClick={() => persistPresets(removeCustomPreset(presets, p.id))}
                    className="rounded-full p-0.5 text-teal-600 transition hover:bg-teal-100 hover:text-rose-500 dark:hover:bg-teal-500/20">
                    <X size={13} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Right: A4 sheet preview + output */}
      <aside className="flex min-h-0 flex-1 flex-col gap-3 border-t border-slate-200/70 p-3 dark:border-white/10 sm:p-4 lg:border-l lg:border-t-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-sm font-black text-slate-800 dark:text-white">
            A4 sheet preview
          </h2>
          {layout.sheetCount > 1 && (
            <div className="flex gap-1">
              {Array.from({ length: layout.sheetCount }, (_, i) => (
                <button key={i} type="button" onClick={() => setSheetIdx(i)}
                  className={`h-7 w-7 rounded-lg text-xs font-extrabold transition ${
                    sheetIdx === i ? "bg-indigo-600 text-white"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-white/10 dark:text-slate-200"}`}>
                  {i + 1}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center overflow-hidden rounded-xl ring-1 ring-slate-200 dark:ring-white/15"
            role="group" aria-label="Preview zoom">
            <button type="button" aria-label="Zoom out" title="Zoom out (−)"
              onClick={() => applyZoom(stepPreviewZoom(previewZoom, -1), { x: 0, y: -panelSize.h * 0.3 })}
              className="bg-white px-2 py-1.5 text-slate-600 transition hover:bg-indigo-50 dark:bg-white/10 dark:text-slate-200">
              <Minus size={14} />
            </button>
            <button type="button" onClick={resetPreviewZoom}
              title="Fit whole A4 sheet in the panel (0)"
              className="min-w-14 bg-white px-1 py-1.5 text-[11px] font-extrabold text-slate-700 transition hover:bg-indigo-50 dark:bg-white/10 dark:text-slate-100">
              {Math.round(previewZoom * 100)}%
            </button>
            <button type="button" aria-label="Zoom in" title="Zoom in (+)"
              onClick={() => applyZoom(stepPreviewZoom(previewZoom, 1), { x: 0, y: -panelSize.h * 0.3 })}
              className="bg-white px-2 py-1.5 text-slate-600 transition hover:bg-indigo-50 dark:bg-white/10 dark:text-slate-200">
              <Plus size={14} />
            </button>
            <button type="button" onClick={resetPreviewZoom}
              title="Fit whole A4 sheet in the panel"
              className={`px-2.5 py-1.5 text-[11px] font-extrabold transition ${
                previewZoom === 1 ? "bg-indigo-600 text-white"
                  : "bg-white text-slate-600 hover:bg-indigo-50 dark:bg-white/10 dark:text-slate-200"}`}>
              Fit
            </button>
          </div>
          <button type="button" onClick={() => setCutMarks(!cutMarks)} aria-pressed={cutMarks}
            title="Light cutting marks at the card corners, in preview and print"
            className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold transition ${
              cutMarks ? "bg-indigo-600 text-white"
                : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-indigo-50 dark:bg-white/10 dark:text-slate-200 dark:ring-white/15"}`}>
            <Scissors size={13} /> Cut marks {cutMarks ? "ON" : "OFF"}
          </button>
          {cards.some((c) => presetById(c.typeId).pvc === "stretch-fit") && (
          <div className="flex overflow-hidden rounded-xl ring-1 ring-slate-200 dark:ring-white/15">
            {(["stretch", "fit"] as const).map((mode) => (
              <button key={mode} type="button" onClick={() => setPvcMode(mode)}
                className={`px-2.5 py-1.5 text-[11px] font-extrabold capitalize transition ${
                  pvcMode === mode ? "bg-indigo-600 text-white"
                    : "bg-white text-slate-600 dark:bg-white/10 dark:text-slate-200"}`}>
                PVC {mode}
              </button>
            ))}
          </div>
          )}
        </div>

        <div ref={viewportRef} tabIndex={0}
          aria-label="A4 sheet preview. Mouse wheel zooms, drag empty area to pan when zoomed, plus and minus keys zoom, 0 fits the sheet."
          title="Mouse wheel: zoom · drag empty area: pan · double-click: zoom in/out"
          className={`relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
            previewZoom > 1 ? (panning ? "cursor-grabbing" : "cursor-grab") : ""}`}
          onPointerDown={startPan}
          onPointerMove={movePan}
          onPointerUp={endPan}
          onPointerCancel={endPan}
          onKeyDown={previewKeyDown}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest("[data-placement]")) return;
            const r = viewportRef.current?.getBoundingClientRect();
            const cursor = r ? { x: e.clientX - r.left - r.width / 2,
              y: e.clientY - r.top - r.height / 2 } : { x: 0, y: 0 };
            applyZoom(previewZoom > 1 ? 1 : 2, cursor);
          }}>
          <div ref={sheetRef}
            className="relative shrink-0 overflow-hidden rounded-md bg-white shadow-xl ring-1 ring-slate-300 dark:ring-white/20"
            style={{
              width: fitSheetPx(panelSize.w, panelSize.h).w || "min(100%, calc((100dvh - 260px) * 210 / 297))",
              height: fitSheetPx(panelSize.w, panelSize.h).h || undefined,
              aspectRatio: "210 / 297",
              transform: `translate(${previewPan.x}px, ${previewPan.y}px) scale(${previewZoom})`,
            }}
            onPointerMove={moveSheetDrag}
            onPointerUp={endSheetDrag}
            onPointerCancel={endSheetDrag}>
            {cards.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
                <Layers className="text-slate-300 dark:text-slate-600" size={44} />
                <p className="text-sm font-bold text-slate-400">
                  Upload an ID card file —<br />the print sheet will appear here.
                </p>
              </div>
            )}
            {sheetPlacements.map((pl, i) => (
              <SheetPlacement key={`${pl.cardId}-${pl.side}-${i}`} pl={pl}
                card={cards.find((c) => c.id === pl.cardId)}
                url={sideUrls[`${pl.cardId}:${pl.side}`]}
                selected={selectedId === pl.cardId}
                dragging={draggingId === pl.cardId}
                onPointerDown={startSheetDrag(pl.cardId)}
                onKeyDown={nudgeSelected(pl.cardId)}
                onFocus={() => setSelectedId(pl.cardId)} />
            ))}
            {/* Pair borders, single centre fold line, light cut marks */}
            <svg className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox={`0 0 ${A4.wMm} ${A4.hMm}`} preserveAspectRatio="none" aria-hidden>
              {cardBoxes(sheetPlacements).map((box) => {
                const card = cards.find((c) => c.id === box.cardId);
                return card?.border ? (
                  <rect key={`b-${box.cardId}`} x={box.xMm} y={box.yMm}
                    width={box.wMm} height={box.hMm} fill="none"
                    stroke="#111827" strokeWidth={0.35} />
                ) : null;
              })}
              {foldLines(sheetPlacements).map((line) => (
                <line key={`f-${line.cardId}`}
                  x1={line.xMm} y1={line.yMm}
                  x2={line.xMm} y2={line.yMm + line.lengthMm}
                  stroke="rgba(71,85,105,0.8)" strokeWidth={0.35}
                  strokeDasharray="1.4 1.1" />
              ))}
              {cutMarks && cutMarkSegments(sheetPlacements).map((seg, i) => (
                <line key={`c-${i}`}
                  x1={seg.x1Mm} y1={seg.y1Mm} x2={seg.x2Mm} y2={seg.y2Mm}
                  stroke="rgba(148,163,184,0.9)" strokeWidth={0.25} />
              ))}
              {draggingId && (
                <>
                  <line x1={A4.wMm / 2} y1={0} x2={A4.wMm / 2} y2={A4.hMm}
                    stroke="rgba(99,102,241,0.35)" strokeWidth={0.25}
                    strokeDasharray="2 2" />
                  <line x1={0} y1={A4.hMm / 2} x2={A4.wMm} y2={A4.hMm / 2}
                    stroke="rgba(99,102,241,0.2)" strokeWidth={0.25}
                    strokeDasharray="2 2" />
                </>
              )}
            </svg>
          </div>
        </div>

        <p className="rounded-2xl bg-indigo-50 px-3 py-2 text-center text-xs font-bold text-indigo-800 ring-1 ring-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-200 dark:ring-indigo-500/30">
          Drag front/back to position (pair stays fitted, centre line = fold). Mouse wheel zooms the preview, drag empty area to pan — zoom never changes print size.
          Print at <strong>100% / Actual size</strong> — never “Fit to page”, or the card size will change.
        </p>

        <div className="flex gap-2">
          <button type="button" disabled={!cards.length || Boolean(busy)}
            onClick={() => void printSheets()}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-black text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:opacity-40">
            <Printer size={17} /> Print sheet
          </button>
          <button type="button" disabled={!cards.length || Boolean(busy)}
            onClick={() => void downloadPdf()}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-teal-600 px-4 py-3 text-sm font-black text-white shadow-lg shadow-teal-600/25 transition hover:bg-teal-500 disabled:opacity-40">
            <Download size={17} /> Download PDF
          </button>
        </div>
      </aside>
    </div>
  );
}

function Toggle({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold transition ${
        on ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300"}`}>
      <span className={`h-2 w-2 rounded-full ${on ? "bg-emerald-300" : "bg-slate-300 dark:bg-slate-500"}`} />
      {label}
    </button>
  );
}

function SmallButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-extrabold text-slate-600 transition hover:bg-indigo-100 hover:text-indigo-700 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-indigo-500/20">
      {children}
    </button>
  );
}

function SheetPlacement({ pl, card, url, selected, dragging, onPointerDown, onKeyDown, onFocus }: {
  pl: Placement; card?: Card; url?: string;
  selected?: boolean; dragging?: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  onFocus?: () => void;
}) {
  if (!card) return null;
  const style: React.CSSProperties = {
    left: `${(pl.xMm / A4.wMm) * 100}%`,
    top: `${(pl.yMm / A4.hMm) * 100}%`,
    width: `${(pl.wMm / A4.wMm) * 100}%`,
    height: `${(pl.hMm / A4.hMm) * 100}%`,
  };
  return (
    <div role="button" tabIndex={0} data-placement="true"
      aria-label={`${pl.side} of ${card.fileName} — drag to move, arrow keys nudge`}
      title="Drag to move · arrow keys nudge (Shift = fine)"
      className={`group absolute touch-none select-none overflow-hidden bg-white outline-none ${
        dragging ? "cursor-grabbing" : "cursor-grab"}`}
      style={{
        ...style,
        boxShadow: selected
          ? "0 0 0 2px rgba(99,102,241,0.9), 0 10px 24px rgba(15,23,42,0.18)"
          : undefined,
        zIndex: dragging ? 5 : undefined,
      }}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onFocus={onFocus}>
      {card.blankBack && pl.side === "back" ? (
        <div className="flex h-full items-center justify-center text-[10px] font-bold text-slate-300">
          blank back
        </div>
      ) : url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={`${pl.side} of ${card.fileName}`} draggable={false}
          className={`h-full w-full ${
            !card.separate && presetById(card.typeId).extract === "full-page" &&
            presetById(card.typeId).fillMode === "contain"
              ? "object-contain" : "object-fill"}`}
          style={pl.rotateDeg ? { transform: `rotate(${pl.rotateDeg}deg) scale(${pl.hMm / pl.wMm})` } : undefined} />
      ) : (
        <div className="flex h-full items-center justify-center bg-slate-50">
          <Loader2 size={16} className="animate-spin text-slate-300" />
        </div>
      )}
      <span className={`pointer-events-none absolute left-1 top-1 rounded-full bg-indigo-600/90 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-white transition ${
        selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
        {pl.side === "strip" ? "Front + Back" : pl.side} · drag
      </span>
    </div>
  );
}

/* Inline crop editor: drag the box, drag corners, auto-trim, reset. */
function CropEditor({ card, onChange, onClose }: {
  card: Card;
  onChange: (patch: Partial<Card>) => void;
  onClose: () => void;
}) {
  const [side, setSide] = useState<"front" | "back">("front");
  const boxRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ mode: string; startX: number; startY: number; rect: Rect } | null>(null);
  const hasBack = card.backPage !== null;
  const pageIdx = side === "back" && card.backPage !== null ? card.backPage : card.frontPage;
  const page = card.pages[pageIdx] || card.pages[0];
  const rect = side === "back" ? card.backCrop : card.frontCrop;

  const setRect = (next: Rect) => {
    const clamped = clampRect(next);
    onChange(side === "back" ? { backCrop: clamped } : { frontCrop: clamped });
  };

  const onPointerDown = (mode: string) => (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ mode, startX: e.clientX, startY: e.clientY, rect: { ...rect } });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const box = boxRef.current;
    if (!drag || !box) return;
    const bounds = box.getBoundingClientRect();
    const dx = (e.clientX - drag.startX) / bounds.width;
    const dy = (e.clientY - drag.startY) / bounds.height;
    const r = { ...drag.rect };
    if (drag.mode === "move") { r.x += dx; r.y += dy; }
    if (drag.mode.includes("e")) r.w += dx;
    if (drag.mode.includes("s")) r.h += dy;
    if (drag.mode.includes("w")) { r.x += dx; r.w -= dx; }
    if (drag.mode.includes("n")) { r.y += dy; r.h -= dy; }
    setRect(r);
  };

  // Photoshop-style handles: 4 corners + 4 edge midpoints.
  const corners: { mode: string; style: React.CSSProperties }[] = [
    { mode: "nw", style: { left: 0, top: 0, cursor: "nwse-resize" } },
    { mode: "n", style: { left: "50%", top: 0, cursor: "ns-resize" } },
    { mode: "ne", style: { left: "100%", top: 0, cursor: "nesw-resize" } },
    { mode: "e", style: { left: "100%", top: "50%", cursor: "ew-resize" } },
    { mode: "se", style: { left: "100%", top: "100%", cursor: "nwse-resize" } },
    { mode: "s", style: { left: "50%", top: "100%", cursor: "ns-resize" } },
    { mode: "sw", style: { left: 0, top: "100%", cursor: "nesw-resize" } },
    { mode: "w", style: { left: 0, top: "50%", cursor: "ew-resize" } },
  ];

  return (
    <div className="lam-rise mt-3 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 inline-flex items-center gap-1 text-xs font-black text-slate-700 dark:text-slate-200">
          <ArrowLeftRight size={13} /> Adjust crop
        </span>
        {(["front", "back"] as const).map((s) => (
          <button key={s} type="button" disabled={s === "back" && !hasBack}
            onClick={() => setSide(s)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold capitalize transition disabled:opacity-30 ${
              side === s ? "bg-indigo-600 text-white"
                : "bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-white/10 dark:text-slate-200"}`}>
            {s}
          </button>
        ))}
        <SmallButton onClick={() => void trimPage(page, { x: 0, y: 0, w: 1, h: 1 },
          cropAspectForPreset(presetById(card.typeId), page.w / page.h)).then(setRect)}>
          <Wand2 size={13} /> Auto crop
        </SmallButton>
        <SmallButton onClick={() => setRect({ x: 0, y: 0, w: 1, h: 1 })}>
          <RotateCw size={13} /> Full page
        </SmallButton>
        <button type="button" onClick={onClose}
          className="ml-auto rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-extrabold text-white transition hover:bg-indigo-500">
          Done ✓
        </button>
      </div>
      <div ref={boxRef}
        className="relative mx-auto w-fit max-w-full touch-none select-none overflow-hidden rounded-xl bg-white ring-1 ring-slate-200 dark:ring-white/10"
        onPointerMove={onPointerMove}
        onPointerUp={() => setDrag(null)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={page.src} alt={`${side} page`} draggable={false}
          className="max-h-[46dvh] w-auto max-w-full object-contain" />
        <div className="absolute cursor-move border-2 border-indigo-500"
          style={{
            left: `${rect.x * 100}%`, top: `${rect.y * 100}%`,
            width: `${rect.w * 100}%`, height: `${rect.h * 100}%`,
            // Dim everything outside the crop, Photoshop style.
            boxShadow: "0 0 0 9999px rgba(15,23,42,0.45)",
          }}
          onPointerDown={onPointerDown("move")}>
          {/* Rule-of-thirds grid inside the crop */}
          {[1, 2].map((i) => (
            <span key={`v${i}`} className="pointer-events-none absolute top-0 h-full w-px bg-white/50"
              style={{ left: `${(i / 3) * 100}%` }} />
          ))}
          {[1, 2].map((i) => (
            <span key={`h${i}`} className="pointer-events-none absolute left-0 h-px w-full bg-white/50"
              style={{ top: `${(i / 3) * 100}%` }} />
          ))}
          {corners.map((c) => (
            <span key={c.mode}
              className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-indigo-600 shadow"
              style={{ ...c.style, transform: "translate(-50%,-50%)" }}
              onPointerDown={onPointerDown(c.mode)} />
          ))}
        </div>
      </div>
      <p className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
        <Crop size={12} /> Drag inside to move, drag corners/edges to resize — like Photoshop crop. Free size, nothing is squashed.
      </p>
    </div>
  );
}
