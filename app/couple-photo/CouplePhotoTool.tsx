"use client";

/**
 * Couple Photo — two separate photos joined into one couple photo.
 * Everything runs in this browser: AI background removal (@imgly) and
 * face finding (MediaPipe) download their models once and are cached;
 * the photos themselves never leave the device. No history, no server.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Download,
  FlipHorizontal2,
  ImagePlus,
  Loader2,
  Printer,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { useBackgroundRemoval } from "@/app/dashboard/hooks/useBackgroundRemoval";
import { detectFaceBox } from "@/app/dashboard/lib/faceCentre";

/* ---------------------------------- types --------------------------------- */

type SizeKey = "3:2" | "4:3" | "square";
const SIZES: Record<SizeKey, { w: number; h: number; label: string }> = {
  "3:2": { w: 1800, h: 1200, label: '3:2 · 6×4" · 1800×1200' },
  "4:3": { w: 1200, h: 900, label: "4:3 · 1200×900" },
  square: { w: 1200, h: 1200, label: "Square · 1200×1200" },
};

const BG_SWATCHES: { name: string; hex: string }[] = [
  { name: "White", hex: "#ffffff" },
  { name: "Light blue", hex: "#dbeafe" },
  { name: "Sky blue", hex: "#7dd3fc" },
  { name: "Cream", hex: "#fef3c7" },
  { name: "Light grey", hex: "#e5e7eb" },
  { name: "Red", hex: "#dc2626" },
];

type PersonState = {
  /** centre of the person image, as a fraction of canvas width/height */
  cx: number;
  cy: number;
  /** person image height as a fraction of canvas height (1 = full height) */
  heightFrac: number;
  mirror: boolean;
  z: number;
  edge: number; // -5 (shrink edge in) .. +5 (grow edge out)
  softness: number; // 0..10
  status: string;
};

const defaultPerson = (side: 0 | 1): PersonState => ({
  cx: side === 0 ? 0.32 : 0.68,
  cy: 0.55,
  heightFrac: 1.05,
  mirror: false,
  z: side,
  edge: 0,
  softness: 0,
  status: "",
});

/* --------------------------- image processing ----------------------------- */

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read that photo."));
    img.src = src;
  });
}

/** Separable box blur over a single channel. */
function boxBlur(src: Float32Array, w: number, h: number, radius: number) {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const r = Math.max(1, Math.round(radius));
  for (let y = 0; y < h; y++) {
    let acc = 0;
    const row = y * w;
    for (let x = -r; x <= r; x++) acc += src[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc / (2 * r + 1);
      const xOut = Math.max(0, x - r);
      const xIn = Math.min(w - 1, x + r + 1);
      acc += src[row + xIn] - src[row + xOut];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / (2 * r + 1);
      const yOut = Math.max(0, y - r);
      const yIn = Math.min(h - 1, y + r + 1);
      acc += tmp[yIn * w + x] - tmp[yOut * w + x];
    }
  }
  return out;
}

/**
 * Build the drawable canvas for one person: optional sharpen (improve
 * quality) and edge cleanup. Edge in/out shifts the alpha threshold of a
 * blurred alpha mask (erode/dilate approximation); softness widens the
 * feather. Returns the source image itself when nothing needs doing.
 */
function buildPersonCanvas(
  img: HTMLImageElement,
  edge: number,
  softness: number,
  sharpen: boolean
): HTMLCanvasElement | HTMLImageElement {
  if (edge === 0 && softness === 0 && !sharpen) return img;
  const maxDim = 1400;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return img;
  if (sharpen) ctx.filter = "contrast(1.06) saturate(1.08) brightness(1.02)";
  ctx.drawImage(img, 0, 0, w, h);
  ctx.filter = "none";

  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;

  if (edge !== 0 || softness !== 0) {
    const alpha = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) alpha[i] = px[i * 4 + 3] / 255;
    const radius = 1.5 + softness * 0.9 + Math.abs(edge) * 0.8;
    const blurred = boxBlur(alpha, w, h, radius);
    // edge>0 grows the person (lower threshold), edge<0 eats the fringe.
    const threshold = 0.5 - edge * 0.07;
    const steepness = Math.max(1.2, 14 - softness * 1.25);
    for (let i = 0; i < w * h; i++) {
      const a = (blurred[i] - threshold) * steepness + 0.5;
      px[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, a)) * 255);
    }
  }

  if (sharpen) {
    // Unsharp-style 3x3 sharpen on RGB (alpha untouched).
    const copy = new Uint8ClampedArray(px);
    const amount = 0.55;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4;
        if (copy[i + 3] === 0) continue;
        for (let c = 0; c < 3; c++) {
          const centre = copy[i + c];
          const neighbours =
            copy[i - 4 + c] + copy[i + 4 + c] + copy[i - w * 4 + c] + copy[i + w * 4 + c];
          px[i + c] = centre + (centre * 4 - neighbours) * amount * 0.25;
        }
      }
    }
  }

  ctx.putImageData(data, 0, 0);
  return canvas;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/* ------------------------------ print sheet ------------------------------- */

type PaperKey = "A4" | "6x4" | "7x5";
const PAPERS: Record<PaperKey, { wMm: number; hMm: number; label: string }> = {
  A4: { wMm: 210, hMm: 297, label: "A4 (210×297 mm)" },
  "6x4": { wMm: 152.4, hMm: 101.6, label: '6×4" (152×102 mm)' },
  "7x5": { wMm: 177.8, hMm: 127, label: '7×5" (178×127 mm)' },
};

type SheetLayout = {
  paperW: number;
  paperH: number;
  photoW: number;
  photoH: number;
  turned: boolean;
  cols: number;
  rows: number;
  perSheet: number;
  sheets: number;
  margin: number;
  fits: boolean;
};

function layoutSheet(
  paper: PaperKey,
  photoWidthMm: number,
  aspect: number, // photo w/h
  copies: number,
  marginMm: number,
  direction: "auto" | "upright" | "turned"
): SheetLayout {
  const { wMm, hMm } = PAPERS[paper];
  const tryOrientation = (turned: boolean) => {
    // Photo width is the long side as printed upright; turned rotates it.
    const pw = turned ? photoWidthMm / aspect : photoWidthMm;
    const ph = turned ? photoWidthMm : photoWidthMm / aspect;
    const usableW = wMm - marginMm * 2;
    const usableH = hMm - marginMm * 2;
    const cols = Math.max(0, Math.floor((usableW + marginMm) / (pw + marginMm)));
    const rows = Math.max(0, Math.floor((usableH + marginMm) / (ph + marginMm)));
    return { pw, ph, cols, rows, per: cols * rows };
  };
  let turned = direction === "turned";
  let best = tryOrientation(turned);
  if (direction === "auto") {
    const other = tryOrientation(true);
    const upright = tryOrientation(false);
    if (other.per > upright.per) {
      turned = true;
      best = other;
    } else {
      turned = false;
      best = upright;
    }
  }
  const perSheet = Math.max(0, best.per);
  return {
    paperW: wMm,
    paperH: hMm,
    photoW: best.pw,
    photoH: best.ph,
    turned,
    cols: best.cols,
    rows: best.rows,
    perSheet,
    sheets: perSheet > 0 ? Math.ceil(copies / perSheet) : 0,
    margin: marginMm,
    fits: perSheet > 0,
  };
}

/* --------------------------------- tool ----------------------------------- */

export default function CouplePhotoTool() {
  const [sizeKey, setSizeKey] = useState<SizeKey>("3:2");
  const [bg, setBg] = useState("#7dd3fc");
  const [customBg, setCustomBg] = useState("#7dd3fc");
  const [improve, setImprove] = useState(true);
  const [selected, setSelected] = useState<0 | 1>(0);
  const [tab, setTab] = useState<"photo" | "sheet">("photo");
  const [sources, setSources] = useState<(string | null)[]>([null, null]);
  const [persons, setPersons] = useState<PersonState[]>([defaultPerson(0), defaultPerson(1)]);
  const [notice, setNotice] = useState("");

  const bgRemoval0 = useBackgroundRemoval(sources[0]);
  const bgRemoval1 = useBackgroundRemoval(sources[1]);
  const bgRemovals = [bgRemoval0, bgRemoval1];

  const size = SIZES[sizeKey];
  const previewRef = useRef<HTMLCanvasElement>(null);
  const sheetPreviewRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ person: 0 | 1; dx: number; dy: number } | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const personCanvasCacheRef = useRef<
    Map<string, HTMLCanvasElement | HTMLImageElement>
  >(new Map());
  const [, setRenderTick] = useState(0);

  /* print-sheet settings */
  const [paper, setPaper] = useState<PaperKey>("A4");
  const [photoWidthMm, setPhotoWidthMm] = useState(100);
  const [copies, setCopies] = useState(4);
  const [marginMm, setMarginMm] = useState(5);
  const [direction, setDirection] = useState<"auto" | "upright" | "turned">("auto");
  const [cutLines, setCutLines] = useState(true);
  const [sheetMade, setSheetMade] = useState(false);

  const sheet = useMemo(
    () => layoutSheet(paper, photoWidthMm, size.w / size.h, copies, marginMm, direction),
    [paper, photoWidthMm, size, copies, marginMm, direction]
  );

  const patchPerson = useCallback((index: 0 | 1, patch: Partial<PersonState>) => {
    setPersons((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  }, []);

  const getImage = useCallback(async (src: string) => {
    const cached = imageCacheRef.current.get(src);
    if (cached) return cached;
    const img = await loadImage(src);
    imageCacheRef.current.set(src, img);
    return img;
  }, []);

  /** Drawable (edge-cleaned / sharpened) canvas for a person, cached. */
  const personDrawable = useCallback(
    async (index: 0 | 1) => {
      const removal = bgRemovals[index];
      const src = removal.effectiveImage;
      if (!src) return null;
      const img = await getImage(src);
      const p = persons[index];
      const key = `${src}|${p.edge}|${p.softness}|${improve}`;
      const cached = personCanvasCacheRef.current.get(key);
      if (cached) return cached;
      const built = buildPersonCanvas(img, p.edge, p.softness, improve);
      if (personCanvasCacheRef.current.size > 24) personCanvasCacheRef.current.clear();
      personCanvasCacheRef.current.set(key, built);
      return built;
    },
    // bgRemovals identity changes each render; the fields read are listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sources, bgRemoval0.effectiveImage, bgRemoval1.effectiveImage, persons, improve, getImage]
  );

  const renderCouple = useCallback(
    async (canvas: HTMLCanvasElement, w: number, h: number, forExport = false) => {
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const order = ([0, 1] as const).slice().sort((a, b) => persons[a].z - persons[b].z);
      for (const index of order) {
        const drawable = await personDrawable(index);
        if (!drawable) continue;
        const p = persons[index];
        const iw = "naturalWidth" in drawable ? drawable.naturalWidth : drawable.width;
        const ih = "naturalHeight" in drawable ? drawable.naturalHeight : drawable.height;
        const ph = p.heightFrac * h;
        const pw = ph * (iw / ih);
        const x = p.cx * w - pw / 2;
        const y = p.cy * h - ph / 2;
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        if (p.mirror) {
          ctx.translate(x + pw, y);
          ctx.scale(-1, 1);
          ctx.drawImage(drawable, 0, 0, pw, ph);
        } else {
          ctx.drawImage(drawable, x, y, pw, ph);
        }
        ctx.restore();
        if (!forExport && index === selected && sources[index]) {
          ctx.save();
          ctx.strokeStyle = "rgba(37,99,235,0.9)";
          ctx.lineWidth = Math.max(2, w / 450);
          ctx.setLineDash([w / 90, w / 140]);
          ctx.strokeRect(x, y, pw, ph);
          ctx.restore();
        }
      }

      if (!sources[0] && !sources[1]) {
        ctx.fillStyle = "rgba(15,23,42,0.45)";
        ctx.font = `600 ${Math.round(h / 22)}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("Upload Person 1 and Person 2 photos", w / 2, h / 2);
      }
    },
    [bg, persons, personDrawable, selected, sources]
  );

  /* preview render (debounced a touch for slider drags) */
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      const canvas = previewRef.current;
      if (!canvas || cancelled) return;
      const previewW = 900;
      const previewH = Math.round((previewW * size.h) / size.w);
      void renderCouple(canvas, previewW, previewH);
    }, 30);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [renderCouple, size]);

  /* ------------------------------ upload flow ----------------------------- */

  const handleUpload = async (index: 0 | 1, file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice("Please choose a photo file (JPG or PNG).");
      return;
    }
    const url = URL.createObjectURL(file);
    setSelected(index);
    setSources((prev) => prev.map((s, i) => (i === index ? url : s)));
    patchPerson(index, { ...defaultPerson(index), z: persons[index].z, status: "Finding face…" });
    bgRemovals[index].setEnabled(true);

    // Face-aware first placement: face height ≈ 30% of photo height,
    // face centre at 32%/68% across and 36% down.
    try {
      const found = await detectFaceBox(url);
      if (!found) {
        patchPerson(index, {
          status: "Face not found — set the size and place by hand.",
        });
        return;
      }
      const { box, imgW, imgH } = found;
      const faceHFrac = box.height / imgH;
      const heightFrac = Math.min(1.7, Math.max(0.45, 0.3 / Math.max(faceHFrac, 0.01)));
      const aspect = imgW / imgH;
      const personWfrac = (heightFrac * size.h * aspect) / size.w;
      const faceCxFrac = (box.x + box.width / 2) / imgW;
      const faceCyFrac = (box.y + box.height / 2) / imgH;
      const targetFaceCx = index === 0 ? 0.32 : 0.68;
      const targetFaceCy = 0.36;
      patchPerson(index, {
        heightFrac,
        cx: targetFaceCx - (faceCxFrac - 0.5) * personWfrac,
        cy: targetFaceCy - (faceCyFrac - 0.5) * heightFrac,
        status: "Face found — removing background…",
      });
    } catch {
      patchPerson(index, {
        status: "Face finding could not run — set the size and place by hand.",
      });
    }
  };

  /* status line follows background-removal progress */
  useEffect(() => {
    ([0, 1] as const).forEach((index) => {
      const removal = bgRemovals[index];
      if (!sources[index]) return;
      if (removal.isProcessing) {
        const pct = removal.progress !== null ? ` ${removal.progress}%` : "";
        const msg = `Removing background…${pct}`;
        if (persons[index].status !== msg) patchPerson(index, { status: msg });
      } else if (removal.ready && !persons[index].status.startsWith("Ready")) {
        patchPerson(index, { status: "Ready — drag to move, scroll to resize." });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgRemoval0.isProcessing, bgRemoval0.progress, bgRemoval0.ready, bgRemoval1.isProcessing, bgRemoval1.progress, bgRemoval1.ready, sources]);

  const swapSides = () => {
    setPersons((prev) => [
      { ...prev[1], cx: prev[0].cx, z: prev[0].z },
      { ...prev[0], cx: prev[1].cx, z: prev[1].z },
    ]);
    setSources((prev) => [prev[1], prev[0]]);
    // Background-removal hooks are keyed by source, so each photo keeps
    // its already-removed result after the swap.
    bgRemoval0.setEnabled(Boolean(sources[1]));
    bgRemoval1.setEnabled(Boolean(sources[0]));
    setSelected((s) => (s === 0 ? 1 : 0));
  };

  /* --------------------------- preview gestures --------------------------- */

  const personBox = async (index: 0 | 1, w: number, h: number) => {
    const drawable = await personDrawable(index);
    if (!drawable) return null;
    const iw = "naturalWidth" in drawable ? drawable.naturalWidth : drawable.width;
    const ih = "naturalHeight" in drawable ? drawable.naturalHeight : drawable.height;
    const ph = persons[index].heightFrac * h;
    const pw = ph * (iw / ih);
    return {
      x: persons[index].cx * w - pw / 2,
      y: persons[index].cy * h - ph / 2,
      w: pw,
      h: ph,
    };
  };

  const canvasPoint = (e: React.PointerEvent | React.WheelEvent) => {
    const canvas = previewRef.current;
    if (!canvas) return { x: 0, y: 0, w: 1, h: 1 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
      w: canvas.width,
      h: canvas.height,
    };
  };

  const onPointerDown = async (e: React.PointerEvent) => {
    const pt = canvasPoint(e);
    const order = ([0, 1] as const).slice().sort((a, b) => persons[b].z - persons[a].z);
    for (const index of order) {
      if (!sources[index]) continue;
      const box = await personBox(index, pt.w, pt.h);
      if (box && pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h) {
        setSelected(index);
        dragRef.current = {
          person: index,
          dx: persons[index].cx - pt.x / pt.w,
          dy: persons[index].cy - pt.y / pt.h,
        };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pt = canvasPoint(e);
    patchPerson(drag.person, {
      cx: pt.x / pt.w + drag.dx,
      cy: pt.y / pt.h + drag.dy,
    });
  };

  /* wheel resize needs a non-passive listener to stop page scroll */
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      if (!sources[selected]) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.04 : 0.96;
      setPersons((prev) =>
        prev.map((p, i) =>
          i === selected
            ? { ...p, heightFrac: Math.min(2.2, Math.max(0.15, p.heightFrac * factor)) }
            : p
        )
      );
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [selected, sources, tab]);

  /* ------------------------------- downloads ------------------------------ */

  const exportCoupleCanvas = async () => {
    const canvas = document.createElement("canvas");
    await renderCouple(canvas, size.w, size.h, true);
    return canvas;
  };

  const downloadCouple = async (format: "png" | "jpg") => {
    if (!sources[0] && !sources[1]) {
      setNotice("Upload at least one photo first.");
      return;
    }
    const canvas = await exportCoupleCanvas();
    const blob = await canvasToBlob(
      canvas,
      format === "png" ? "image/png" : "image/jpeg",
      0.95
    );
    if (blob) {
      downloadBlob(blob, `couple-photo-${size.w}x${size.h}.${format}`);
      setNotice(`Downloaded ${size.w}×${size.h} ${format.toUpperCase()}.`);
    }
  };

  /* ------------------------------ sheet output ---------------------------- */

  const renderSheetCanvas = async (sheetIndex: number, dpi = 300) => {
    const mm = dpi / 25.4;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(sheet.paperW * mm);
    canvas.height = Math.round(sheet.paperH * mm);
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const couple = await exportCoupleCanvas();
    const startCopy = sheetIndex * sheet.perSheet;
    const countHere = Math.min(sheet.perSheet, copies - startCopy);
    // centre the grid on the paper
    const gridW = sheet.cols * sheet.photoW + (sheet.cols - 1) * sheet.margin;
    const gridH = sheet.rows * sheet.photoH + (sheet.rows - 1) * sheet.margin;
    const originX = (sheet.paperW - gridW) / 2;
    const originY = (sheet.paperH - gridH) / 2;

    for (let i = 0; i < countHere; i++) {
      const col = i % sheet.cols;
      const row = Math.floor(i / sheet.cols);
      const x = (originX + col * (sheet.photoW + sheet.margin)) * mm;
      const y = (originY + row * (sheet.photoH + sheet.margin)) * mm;
      const w = sheet.photoW * mm;
      const h = sheet.photoH * mm;
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      if (sheet.turned) {
        ctx.translate(x + w / 2, y + h / 2);
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(couple, -h / 2, -w / 2, h, w);
      } else {
        ctx.drawImage(couple, x, y, w, h);
      }
      ctx.restore();
      if (cutLines) {
        ctx.save();
        ctx.strokeStyle = "rgba(100,116,139,0.8)";
        ctx.lineWidth = Math.max(1, dpi / 150);
        ctx.setLineDash([dpi / 25, dpi / 40]);
        ctx.strokeRect(x, y, w, h);
        ctx.restore();
      }
    }
    return canvas;
  };

  const makeSheet = async () => {
    if (!sources[0] && !sources[1]) {
      setNotice("Upload at least one photo first.");
      return;
    }
    if (!sheet.fits) {
      setNotice("That photo width does not fit this paper with that margin. Reduce the width or margin.");
      return;
    }
    setSheetMade(true);
    setTab("sheet");
    // preview after the tab switch paints the canvas
    setTimeout(async () => {
      const preview = sheetPreviewRef.current;
      if (!preview) return;
      const full = await renderSheetCanvas(0, 110);
      preview.width = full.width;
      preview.height = full.height;
      preview.getContext("2d")?.drawImage(full, 0, 0);
      setRenderTick((t) => t + 1);
    }, 60);
  };

  const downloadSheetJpg = async () => {
    for (let s = 0; s < sheet.sheets; s++) {
      const canvas = await renderSheetCanvas(s);
      const blob = await canvasToBlob(canvas, "image/jpeg", 0.95);
      if (blob) downloadBlob(blob, `couple-print-sheet-${s + 1}-of-${sheet.sheets}.jpg`);
    }
    setNotice(`Downloaded ${sheet.sheets} sheet JPG${sheet.sheets > 1 ? "s" : ""} at 300 DPI.`);
  };

  const downloadSheetPdf = async () => {
    const { jsPDF } = await import("jspdf");
    const orientation = sheet.paperW > sheet.paperH ? "landscape" : "portrait";
    const pdf = new jsPDF({
      orientation,
      unit: "mm",
      format: [sheet.paperW, sheet.paperH],
    });
    for (let s = 0; s < sheet.sheets; s++) {
      if (s > 0) pdf.addPage([sheet.paperW, sheet.paperH], orientation);
      const canvas = await renderSheetCanvas(s);
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, sheet.paperW, sheet.paperH);
    }
    pdf.save("couple-print-sheet.pdf");
    setNotice(`Downloaded PDF — ${sheet.sheets} page${sheet.sheets > 1 ? "s" : ""}, exact paper size.`);
  };

  const printSheet = async () => {
    const images: string[] = [];
    for (let s = 0; s < sheet.sheets; s++) {
      const canvas = await renderSheetCanvas(s);
      images.push(canvas.toDataURL("image/jpeg", 0.95));
    }
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument;
    if (!doc) return;
    doc.open();
    doc.write(
      `<!doctype html><html><head><title>Couple photo print sheet</title><style>` +
        `@page { size: ${sheet.paperW}mm ${sheet.paperH}mm; margin: 0; }` +
        `html,body{margin:0;padding:0} img{display:block;width:${sheet.paperW}mm;height:${sheet.paperH}mm;page-break-after:always}` +
        `</style></head><body>` +
        images.map((src) => `<img src="${src}" />`).join("") +
        `</body></html>`
    );
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 2000);
    }, 350);
  };

  /* --------------------------------- render -------------------------------- */

  const person = persons[selected];
  const removal = bgRemovals[selected];
  const sizePercent = Math.round(person.heightFrac * 100);

  const cardClass =
    "rounded-2xl bg-white/95 p-3 shadow-lg shadow-blue-950/10 ring-1 ring-white/60";
  const labelClass = "text-[11px] font-extrabold uppercase tracking-wider text-slate-500";
  const inputClass =
    "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200";

  return (
    <div className="h-full overflow-y-auto bg-gradient-to-br from-sky-500 via-blue-600 to-indigo-800 lg:overflow-hidden">
      <div className="mx-auto grid w-full max-w-none gap-3 p-3 lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,1.05fr)_minmax(420px,0.95fr)]">
        {/* ------------------------------ preview ------------------------------ */}
        <section className="flex min-h-0 flex-col rounded-3xl bg-white/95 p-3 shadow-xl shadow-blue-950/20">
          <div className="mb-3 flex items-center gap-2">
            {(
              [
                ["photo", "Couple photo"],
                ["sheet", "Print sheet"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-full px-4 py-1.5 text-sm font-extrabold transition ${
                  tab === key
                    ? "bg-blue-600 text-white shadow"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
            <span className="ml-auto text-xs font-bold text-slate-500">
              {tab === "photo"
                ? `${size.w}×${size.h} px${sizeKey === "3:2" ? ' · 6×4" at 300 DPI' : ""}`
                : sheetMade
                  ? `Sheet 1 of ${sheet.sheets} · ${sheet.perSheet} per sheet`
                  : "Make the sheet in step 4"}
            </span>
          </div>

          {tab === "photo" ? (
            <>
              <canvas
                ref={previewRef}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={() => (dragRef.current = null)}
                className="w-full cursor-grab touch-none rounded-xl ring-1 ring-slate-200 active:cursor-grabbing"
              />
              <p className="mt-2 text-center text-xs font-semibold text-slate-500">
                Click a person to select · drag to move · mouse wheel to resize
              </p>
            </>
          ) : (
            <>
              {sheetMade ? (
                <canvas
                  ref={sheetPreviewRef}
                  className="mx-auto max-h-[58vh] w-auto max-w-full rounded-xl ring-1 ring-slate-200"
                />
              ) : (
                <div className="mx-auto flex aspect-[210/297] max-h-[58vh] w-full items-center justify-center rounded-xl bg-slate-50 text-sm font-semibold text-slate-400 ring-1 ring-slate-200">
                  Set the print options in step 4, then “Make the sheet”.
                </div>
              )}
              {sheetMade && (
                <p className="mt-2 text-center text-xs font-semibold text-slate-500">
                  {copies} cop{copies === 1 ? "y" : "ies"} · {sheet.cols}×{sheet.rows} per sheet ·{" "}
                  {sheet.sheets} sheet{sheet.sheets === 1 ? "" : "s"} · photo{" "}
                  {Math.round(sheet.photoW)}×{Math.round(sheet.photoH)} mm
                  {sheet.turned ? " (turned)" : ""}
                </p>
              )}
            </>
          )}

          <p className="mt-auto rounded-xl bg-blue-50 px-3 py-2 text-xs font-semibold leading-relaxed text-blue-900">
            🔒 Photos never leave this device. The AI models download once
            (about 10–30 MB) and are then cached in the browser. Nothing is
            saved to any server or history.
          </p>
          {notice && (
            <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
              {notice}
            </p>
          )}
        </section>

        {/* ------------------------------ controls ----------------------------- */}
        <div className="flex min-h-0 flex-col gap-3 lg:overflow-y-auto lg:pr-1">
          {/* 1 — two photos */}
          <section className={cardClass}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-slate-800">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs text-white">1</span>
              Two photos
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {([0, 1] as const).map((index) => (
                <div key={index}>
                  <label
                    className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed px-2 py-3 text-center transition ${
                      selected === index
                        ? "border-blue-500 bg-blue-50"
                        : "border-slate-300 bg-slate-50 hover:border-blue-300"
                    }`}
                    onClick={() => setSelected(index)}
                  >
                    {sources[index] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={bgRemovals[index].effectiveImage ?? sources[index] ?? undefined}
                        alt={`Person ${index + 1}`}
                        className="h-20 w-full rounded-lg object-contain"
                      />
                    ) : (
                      <ImagePlus className="text-blue-500" size={26} />
                    )}
                    <span className="text-xs font-extrabold text-slate-700">
                      Person {index + 1} ({index === 0 ? "left" : "right"})
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {sources[index] ? "Tap to change photo" : "Tap to upload"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleUpload(index, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {persons[index].status && (
                    <p className="mt-1 flex items-start gap-1 text-[11px] font-semibold leading-snug text-slate-500">
                      {bgRemovals[index].isProcessing && (
                        <Loader2 size={12} className="mt-0.5 shrink-0 animate-spin text-blue-500" />
                      )}
                      {persons[index].status}
                    </p>
                  )}
                  {bgRemovals[index].error && (
                    <p className="mt-1 text-[11px] font-bold leading-snug text-red-600">
                      {bgRemovals[index].error}{" "}
                      <button
                        type="button"
                        className="underline"
                        onClick={() => bgRemovals[index].retry()}
                      >
                        Retry
                      </button>
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-extrabold text-slate-700">
                <input
                  type="checkbox"
                  checked={improve}
                  onChange={(e) => setImprove(e.target.checked)}
                  className="h-4 w-4 accent-blue-600"
                />
                <Sparkles size={14} className="text-amber-500" />
                Improve quality (sharpen)
              </label>
              <button
                type="button"
                onClick={swapSides}
                disabled={!sources[0] && !sources[1]}
                className="ml-auto flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-extrabold text-slate-700 transition hover:bg-slate-200 disabled:opacity-40"
              >
                <ArrowLeftRight size={14} /> Swap left &amp; right
              </button>
            </div>

            {/* per-person adjustments */}
            <div className="mt-4 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <p className="mb-2 text-xs font-black text-slate-700">
                Adjust Person {selected + 1}
                {!sources[selected] && (
                  <span className="ml-2 font-semibold text-slate-400">
                    (upload a photo first)
                  </span>
                )}
              </p>
              <label className={labelClass}>
                Size — {sizePercent}%
                <input
                  type="range"
                  min={15}
                  max={220}
                  value={sizePercent}
                  disabled={!sources[selected]}
                  onChange={(e) =>
                    patchPerson(selected, { heightFrac: Number(e.target.value) / 100 })
                  }
                  className="mt-1 w-full accent-blue-600"
                />
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!sources[selected]}
                  onClick={() => patchPerson(selected, { mirror: !person.mirror })}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition disabled:opacity-40 ${
                    person.mirror
                      ? "bg-blue-600 text-white"
                      : "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100"
                  }`}
                >
                  <FlipHorizontal2 size={14} /> Mirror
                </button>
                <button
                  type="button"
                  disabled={!sources[selected]}
                  onClick={() => {
                    const other = selected === 0 ? 1 : 0;
                    patchPerson(selected, { z: persons[other].z + 1 });
                  }}
                  className="rounded-lg bg-white px-3 py-1.5 text-xs font-extrabold text-slate-700 ring-1 ring-slate-300 transition hover:bg-slate-100 disabled:opacity-40"
                >
                  Bring to front
                </button>
                <button
                  type="button"
                  disabled={!sources[selected]}
                  onClick={() =>
                    patchPerson(selected, {
                      cx: selected === 0 ? 0.32 : 0.68,
                      cy: 0.55,
                      heightFrac: 1.05,
                      mirror: false,
                    })
                  }
                  className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-extrabold text-slate-700 ring-1 ring-slate-300 transition hover:bg-slate-100 disabled:opacity-40"
                >
                  <RotateCcw size={14} /> Reset place
                </button>
                <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs font-extrabold text-slate-700">
                  <input
                    type="checkbox"
                    checked={removal.enabled}
                    disabled={!sources[selected]}
                    onChange={(e) => removal.setEnabled(e.target.checked)}
                    className="h-4 w-4 accent-blue-600"
                  />
                  Remove background
                </label>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className={labelClass}>
                  Clean up edge — in / out ({person.edge})
                  <input
                    type="range"
                    min={-5}
                    max={5}
                    step={1}
                    value={person.edge}
                    disabled={!sources[selected]}
                    onChange={(e) => patchPerson(selected, { edge: Number(e.target.value) })}
                    className="mt-1 w-full accent-blue-600"
                  />
                </label>
                <label className={labelClass}>
                  Edge softness ({person.softness})
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={1}
                    value={person.softness}
                    disabled={!sources[selected]}
                    onChange={(e) =>
                      patchPerson(selected, { softness: Number(e.target.value) })
                    }
                    className="mt-1 w-full accent-blue-600"
                  />
                </label>
              </div>
              <p className="mt-1 text-[11px] font-semibold text-slate-400">
                Edge “in” trims a colour fringe around the person; “out” keeps
                more hair. Softness feathers the cut edge.
              </p>
            </div>
          </section>

          {/* 2 — size & background */}
          <section className={cardClass}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-slate-800">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs text-white">2</span>
              Size &amp; background
            </h2>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(SIZES) as SizeKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSizeKey(key)}
                  className={`rounded-lg px-3 py-2 text-xs font-extrabold transition ${
                    sizeKey === key
                      ? "bg-blue-600 text-white shadow"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {SIZES[key].label}
                </button>
              ))}
            </div>
            <p className={`${labelClass} mt-4`}>Background colour</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {BG_SWATCHES.map((swatch) => (
                <button
                  key={swatch.hex}
                  type="button"
                  title={swatch.name}
                  aria-label={swatch.name}
                  onClick={() => {
                    setBg(swatch.hex);
                    setCustomBg(swatch.hex);
                  }}
                  className={`h-9 w-9 rounded-full ring-2 ring-offset-2 transition ${
                    bg === swatch.hex ? "ring-blue-600" : "ring-slate-300 hover:ring-blue-300"
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              ))}
              <label className="ml-1 flex items-center gap-2 text-xs font-extrabold text-slate-600">
                <input
                  type="color"
                  value={customBg}
                  onChange={(e) => {
                    setCustomBg(e.target.value);
                    setBg(e.target.value);
                  }}
                  className="h-9 w-11 cursor-pointer rounded-lg border border-slate-300 bg-white p-0.5"
                />
                Custom
              </label>
              <input
                type="text"
                value={customBg}
                aria-label="Custom background hex"
                onChange={(e) => {
                  const v = e.target.value.trim();
                  setCustomBg(v);
                  if (/^#[0-9a-fA-F]{6}$/.test(v)) setBg(v);
                }}
                className="w-24 rounded-lg border border-slate-300 px-2 py-2 text-xs font-bold uppercase text-slate-700 outline-none focus:border-blue-500"
              />
            </div>
          </section>

          {/* 3 — download */}
          <section className={cardClass}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-slate-800">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs text-white">3</span>
              Download couple photo
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => void downloadCouple("png")}
                className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-black text-white shadow transition hover:bg-blue-700"
              >
                <Download size={17} /> PNG · {size.w}×{size.h}
              </button>
              <button
                type="button"
                onClick={() => void downloadCouple("jpg")}
                className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-black text-white shadow transition hover:bg-indigo-700"
              >
                <Download size={17} /> JPG · {size.w}×{size.h}
              </button>
            </div>
          </section>

          {/* 4 — print sheet */}
          <section className={cardClass}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-slate-800">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs text-white">4</span>
              Print sheet
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <label className={labelClass}>
                Paper
                <select
                  value={paper}
                  onChange={(e) => {
                    setPaper(e.target.value as PaperKey);
                    setSheetMade(false);
                  }}
                  className={`${inputClass} mt-1`}
                >
                  {(Object.keys(PAPERS) as PaperKey[]).map((key) => (
                    <option key={key} value={key}>
                      {PAPERS[key].label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Direction
                <select
                  value={direction}
                  onChange={(e) => {
                    setDirection(e.target.value as typeof direction);
                    setSheetMade(false);
                  }}
                  className={`${inputClass} mt-1`}
                >
                  <option value="auto">Auto (fits most)</option>
                  <option value="upright">Upright</option>
                  <option value="turned">Turned sideways</option>
                </select>
              </label>
              <label className={labelClass}>
                Photo width (mm)
                <input
                  type="number"
                  min={30}
                  max={290}
                  value={photoWidthMm}
                  onChange={(e) => {
                    setPhotoWidthMm(Math.max(10, Number(e.target.value) || 10));
                    setSheetMade(false);
                  }}
                  className={`${inputClass} mt-1`}
                />
              </label>
              <label className={labelClass}>
                Copies
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={copies}
                  onChange={(e) => {
                    setCopies(Math.min(100, Math.max(1, Number(e.target.value) || 1)));
                    setSheetMade(false);
                  }}
                  className={`${inputClass} mt-1`}
                />
              </label>
              <label className={labelClass}>
                Margin / gap (mm)
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={marginMm}
                  onChange={(e) => {
                    setMarginMm(Math.min(30, Math.max(0, Number(e.target.value) || 0)));
                    setSheetMade(false);
                  }}
                  className={`${inputClass} mt-1`}
                />
              </label>
              <label className="flex cursor-pointer items-end gap-2 pb-2 text-xs font-extrabold text-slate-700">
                <input
                  type="checkbox"
                  checked={cutLines}
                  onChange={(e) => {
                    setCutLines(e.target.checked);
                    setSheetMade(false);
                  }}
                  className="h-4 w-4 accent-blue-600"
                />
                Draw cut lines
              </label>
            </div>

            <p className="mt-3 text-xs font-bold text-slate-600">
              {sheet.fits
                ? `Fits ${sheet.cols}×${sheet.rows} = ${sheet.perSheet} per sheet · ${sheet.sheets} sheet${sheet.sheets === 1 ? "" : "s"} for ${copies} cop${copies === 1 ? "y" : "ies"}${sheet.turned ? " · turned sideways" : ""}`
                : "⚠ This photo width does not fit the paper with that margin."}
            </p>

            <button
              type="button"
              onClick={() => void makeSheet()}
              className="mt-3 w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-black text-white shadow transition hover:bg-blue-700"
            >
              Make the sheet
            </button>
            {sheetMade && (
              <div className="mt-3 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => void downloadSheetPdf()}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-2 py-2.5 text-xs font-black text-white transition hover:bg-rose-700"
                >
                  <Download size={15} /> PDF
                </button>
                <button
                  type="button"
                  onClick={() => void downloadSheetJpg()}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-2 py-2.5 text-xs font-black text-white transition hover:bg-indigo-700"
                >
                  <Download size={15} /> JPG
                </button>
                <button
                  type="button"
                  onClick={() => void printSheet()}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2 py-2.5 text-xs font-black text-white transition hover:bg-emerald-700"
                >
                  <Printer size={15} /> Print
                </button>
              </div>
            )}
            <p className="mt-2 text-[11px] font-semibold text-slate-400">
              Print at 100% / “Actual size” so the photo width stays exact.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
