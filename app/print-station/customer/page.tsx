"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { PDFDocument } from "pdf-lib";
import {
  detectDocumentCorners,
  autoColourRgba,
  enhanceRgba,
} from "@/app/document-auto-crop/documentCropCore";
import {
  warpPerspective,
  canvasToRgba,
  rgbaToCanvas,
  loadImageEl,
  imageToCanvas,
  computeFaceFraming,
} from "@/app/dashboard/lib/photoEnhance";
import { detectFaceBox } from "@/app/dashboard/lib/faceCentre";
import DocumentScanner from "./DocumentScanner";
import {
  A4_W_PX,
  A4_H_PX,
  MM_TO_PX,
  PASSPORT_SHEET_W_MM,
  PASSPORT_SHEET_H_MM,
  a4Amount,
  idCardSizeCm,
  idCopyAmount,
  idSheetRate,
  idSheetSlots,
  DEFAULT_PAYMENT_SETTINGS,
  miniAmount,
  miniBoxLabel,
  miniPerSheet,
  miniSheetSlots,
  normalizePaymentSettings,
  passportAmount,
  passportSheetSlots,
  a4ImageSheetGeometry,
  pvcAmount,
  selectPages,
  type IdLayout,
  type IdSize,
  type PageSelectionMode,
  type PaymentSettings,
  type PricingLike,
} from "@/lib/print-station-core";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Image as ImageIcon,
  FileText,
  FolderOpen,
  CloudUpload,
  Trash2,
  CheckCircle2,
  RotateCw,
  RotateCcw,
  Crop,
  ShieldCheck,
  Loader2,
  Move,
  FlipHorizontal,
  Eye,
  Grid3X3,
  ScanLine,
} from "lucide-react";

type Service = {
  id: string;
  name: string;
  price: number;
  unit?: string;
  group?: string;
};
type CardSide = "front" | "back";
type Doc = {
  id: string;
  file: File;
  pages: number;
  selected: number[];
  colour: "bw" | "colour";
  sides: "single" | "double";
  copies: number;
  rotate: number;
  filter: string;
  cardSide?: CardSide;
  fitToPage?: boolean;
  pageMode?: PageSelectionMode;
  pageRange?: string;
  meta?: { name?: string; date?: string; showNameDate?: boolean };
  background?: string;
  /** A4 image / card side that went through the auto-crop editor. */
  autoCropped?: boolean;
  /** Auto-crop editor already shown for this image (queue marker). */
  cropChecked?: boolean;
};
const defaults: Service[] = [
  { id: "a4", name: "A4", price: 0.8, unit: "page", group: "PRINT DOCUMENTS" },
  {
    id: "passport",
    name: "Passport Photo",
    price: 50,
    unit: "set",
    group: "PHOTOS & ID",
  },
  {
    id: "pvc",
    name: "PVC ID Card",
    price: 50,
    unit: "card",
    group: "PHOTOS & ID",
  },
  {
    id: "idcopy",
    name: "ID Card Copy",
    price: 5,
    unit: "sheet",
    group: "PHOTOS & ID",
  },
  {
    id: "mini",
    name: "Mini Print / Collage",
    price: 15,
    unit: "sheet",
    group: "PHOTOS & ID",
  },
];
const uid = () => Math.random().toString(36).slice(2, 11);
const SIZE_OPTIONS = [
  ["full", "Full"],
  ["1/2", "1/2"],
  ["1/3", "1/3"],
  ["1/4", "1/4"],
  ["1/6", "1/6"],
  ["1/8", "1/8"],
  ["1/9", "1/9"],
  ["1/12", "1/12"],
] as const;

export default function CustomerPrintPortal() {
  const [services, setServices] = useState<Service[]>(defaults),
    [locationName, setLocationName] = useState("AKSHAYA POOKIPARAMB"),
    [storage, setStorage] = useState(false),
    [configState, setConfigState] = useState<"loading" | "ok" | "error">(
      "loading",
    ),
    [pricing, setPricing] = useState<PricingLike>({ services: defaults }),
    [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(
      DEFAULT_PAYMENT_SETTINGS,
    ),
    [animOff, setAnimOff] = useState(false);
  const [step, setStep] = useState(0),
    [service, setService] = useState("a4"),
    [docs, setDocs] = useState<Doc[]>([]);
  const [pvcSide, setPvcSide] = useState<CardSide>("front"),
    [idLayout, setIdLayout] = useState<IdLayout>("side-by-side"),
    [idSize, setIdSize] = useState<IdSize>("big"),
    [idColour, setIdColour] = useState<"bw" | "colour">("bw"),
    [idCopies, setIdCopies] = useState(1),
    [pvcQty, setPvcQty] = useState(1),
    [pvcShape, setPvcShape] = useState<"sideways" | "upright">("sideways");
  const [passportPack, setPassportPack] = useState<"4" | "8">("4"),
    [passportDone, setPassportDone] = useState(false);
  const [uniform, setUniform] = useState(false),
    [scanner, setScanner] = useState<
      | { mode: "a4" }
      | { mode: "id"; side: CardSide }
      | null
    >(null),
    [editor, setEditor] = useState<string | null>(null),
    [passportEditorOpen, setPassportEditorOpen] = useState(false);
  const [sheetFit, setSheetFit] = useState<"fit" | "fill">("fit"),
    [cutLines, setCutLines] = useState(true),
    [sizeKey, setSizeKey] = useState("1/8"),
    [emptyMode, setEmptyMode] = useState<"blank" | "repeat">("blank"),
    [sheetIndex, setSheetIndex] = useState(0),
    [swapPick, setSwapPick] = useState<string | null>(null),
    [order, setOrder] = useState<string[]>([]);
  const [payment, setPayment] = useState("gpay"),
    [miniCopies, setMiniCopies] = useState(1),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [submitted, setSubmitted] = useState(false);
  const [customerName, setCustomerName] = useState(""),
    [customerMobile, setCustomerMobile] = useState(""),
    [showContact, setShowContact] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null),
    cameraRef = useRef<HTMLInputElement>(null),
    galleryRef = useRef<HTMLInputElement>(null);
  const loadConfig = React.useCallback(() => {
    setConfigState("loading");
    fetch("/api/print-station/customer/config", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "config");
        const svc = j.settings?.pricing?.services?.length
          ? j.settings.pricing.services
          : defaults;
        setServices(svc);
        setPricing({ ...(j.settings?.pricing || {}), services: svc });
        setLocationName(j.settings?.location?.name || "AKSHAYA POOKIPARAMB");
        const pay = normalizePaymentSettings(j.settings?.payment);
        setPaymentSettings(pay);
        setPayment((prev) =>
          prev === "gpay" && !pay.gpayEnabled
            ? "hand"
            : prev === "hand" && !pay.cashEnabled
              ? "gpay"
              : prev,
        );
        setStorage(!!j.storageConnected);
        setConfigState("ok");
      })
      .catch(() => setConfigState("error"));
  }, []);
  useEffect(() => {
    loadConfig();
    try {
      setAnimOff(localStorage.getItem("akshaya-animation") === "off");
    } catch {}
  }, [loadConfig]);
  useEffect(() => {
    if (service !== "mini") return;
    setOrder((prev) => {
      const ids = new Set(docs.map((d) => d.id));
      const kept = prev.filter((id) => ids.has(id));
      const extra = docs.map((d) => d.id).filter((id) => !kept.includes(id));
      return [...kept, ...extra];
    });
  }, [docs, service]);
  const selectedService = services.find((x) => x.id === service) || defaults[0];
  const isPvc = service === "pvc",
    isIdCopy = service === "idcopy",
    needsCardSides = isPvc || isIdCopy,
    isMini = service === "mini",
    isPassport = service === "passport",
    isA4 = service === "a4";

  function resetFlow(next: string) {
    setService(next);
    setDocs([]);
    setStep(1);
    setPvcSide("front");
    setIdLayout("side-by-side");
    setIdSize("big");
    setIdColour("bw");
    setIdCopies(1);
    setPvcQty(1);
    setPvcShape("sideways");
    setPassportPack("4");
    setPassportDone(false);
    setUniform(false);
    setSheetFit("fit");
    setCutLines(true);
    setMiniCopies(1);
    setSizeKey("1/8");
    setEmptyMode("blank");
    setSheetIndex(0);
    setMessage("");
    setSubmitted(false);
    setScanner(null);
  }

  async function addFiles(
    list: FileList | File[] | null,
    cardSide?: CardSide,
  ) {
    if (!list) return;
    const incoming = Array.from(list).filter(
      (f) =>
        f.size <= 50 * 1024 * 1024 &&
        (/^(application\/pdf|image\/(jpeg|png|webp))$/.test(f.type) ||
          f.name.toLowerCase().endsWith(".docx") ||
          f.name.toLowerCase().endsWith(".doc")),
    );
    if (!incoming.length) {
      setMessage("Choose supported files up to 50 MB.");
      return;
    }
    // Mini: a PDF's pages become photos on the collage sheet.
    let incomingFiles = incoming;
    if (isMini && incoming.some((f) => f.type === "application/pdf")) {
      incomingFiles = [];
      for (const file of incoming) {
        if (file.type !== "application/pdf") {
          incomingFiles.push(file);
          continue;
        }
        try {
          const pdfjs = await import("pdfjs-dist");
          pdfjs.GlobalWorkerOptions.workerSrc = new URL(
            "pdfjs-dist/build/pdf.worker.min.mjs",
            import.meta.url,
          ).toString();
          const pdf = await pdfjs.getDocument({
            data: await file.arrayBuffer(),
          }).promise;
          for (let n = 1; n <= Math.min(pdf.numPages, 20); n++) {
            const page = await pdf.getPage(n);
            const base = page.getViewport({ scale: 1 });
            const scale = Math.min(3, Math.max(1.5, 1654 / base.width));
            const viewport = page.getViewport({ scale });
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            const ctx = canvas.getContext("2d");
            if (!ctx) continue;
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvas, canvasContext: ctx, viewport })
              .promise;
            const blob = await new Promise<Blob | null>((res) =>
              canvas.toBlob(res, "image/jpeg", 0.92),
            );
            if (blob)
              incomingFiles.push(
                new File(
                  [blob],
                  file.name.replace(/\.pdf$/i, "") + `-page-${n}.jpg`,
                  { type: "image/jpeg" },
                ),
              );
          }
        } catch {
          setMessage("PDF തുറക്കാൻ കഴിഞ്ഞില്ല — photo ആയി അയക്കൂ.");
        }
      }
    }
    const next: Doc[] = [];
    for (const file of incomingFiles) {
      let pages = 1;
      if (file.type === "application/pdf") {
        try {
          pages = (
            await PDFDocument.load(await file.arrayBuffer())
          ).getPageCount();
        } catch {
          pages = 1;
        }
      }
      next.push({
        id: uid(),
        file,
        pages,
        selected: Array.from({ length: pages }, (_, i) => i + 1),
        colour: "bw",
        sides: "single",
        copies: Math.max(1, Math.floor(Number(pricing.minimumCopies) || 1)),
        fitToPage: true,
        pageMode: "all",
        pageRange: "",
        rotate: 0,
        filter:
          (cardSide || isA4) && file.type.startsWith("image/")
            ? "auto"
            : "original",
        ...(cardSide ? { cardSide } : {}),
      });
    }
    setMessage("Files added.");
    if (needsCardSides) {
      setDocs((v) => [...v.filter((d) => d.cardSide !== cardSide), ...next]);
      if (next[0] && /^image\//.test(next[0].file.type)) setEditor(next[0].id);
      return;
    }
    if (isPassport) {
      setDocs(next.slice(0, 1));
      setPassportEditorOpen(true);
      return;
    }
    setDocs((v) => [...v, ...next]);
    if (isA4) {
      const firstImage = next.find((d) => d.file.type.startsWith("image/"));
      if (firstImage) setEditor(firstImage.id);
    }
  }
  /** After an A4 image's auto-crop editor closes, open the next
   *  not-yet-edited A4 image so every photo is auto-cropped in turn. */
  function advanceA4Editor(currentId: string) {
    if (!isA4) {
      setEditor(null);
      return;
    }
    const nextDoc = docs.find(
      (d) =>
        d.id !== currentId &&
        d.file.type.startsWith("image/") &&
        !d.cropChecked,
    );
    setEditor(nextDoc ? nextDoc.id : null);
  }
  function patch(id: string, changes: Partial<Doc>) {
    setDocs((v) => v.map((d) => (d.id === id ? { ...d, ...changes } : d)));
  }
  function applyAll(changes: Partial<Doc>) {
    setDocs((v) => v.map((d) => ({ ...d, ...changes })));
  }
  function rotateDoc(id: string, direction: 1 | -1 = 1) {
    setDocs((v) =>
      v.map((d) =>
        d.id === id
          ? { ...d, rotate: (d.rotate + direction * 90 + 360) % 360 }
          : d,
      ),
    );
  }
  const pageTotal = docs.reduce((n, d) => n + d.selected.length * d.copies, 0);
  const miniSheets = isMini
    ? Math.max(1, Math.ceil(docs.length / miniPerSheet(sizeKey)))
    : 1;
  const amount = useMemo(() => {
    if (isIdCopy)
      return docs.some((d) => d.cardSide === "front")
        ? idCopyAmount(pricing, idColour, idCopies)
        : 0;
    if (isPvc)
      return docs.some((d) => d.cardSide === "front")
        ? pvcAmount(pricing, pvcQty)
        : 0;
    if (isPassport) return passportAmount(pricing, Number(passportPack));
    if (isMini) return miniAmount(pricing, miniSheets, miniCopies);
    return a4Amount(
      pricing,
      docs.map((d) => ({
        pages: d.selected.length,
        copies: d.copies,
        colour: d.colour,
      })),
    );
  }, [
    docs,
    pricing,
    selectedService,
    isIdCopy,
    isPvc,
    idColour,
    idCopies,
    pvcQty,
    isPassport,
    passportPack,
    isMini,
    miniSheets,
    miniCopies,
  ]);
  async function fileToCanvas(file: File): Promise<HTMLCanvasElement> {
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImageEl(url);
      return imageToCanvas(img, 2400);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /** One composed print-ready A4 sheet for ID Card Copy (300dpi):
      preview geometry = print geometry. */
  async function composeIdSheet(): Promise<File> {
    const front = docs.find((d) => d.cardSide === "front");
    const back = docs.find((d) => d.cardSide === "back");
    if (!front) throw new Error("Front side ആവശ്യമാണ്.");
    const canvas = document.createElement("canvas");
    canvas.width = A4_W_PX;
    canvas.height = A4_H_PX;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Sheet ഉണ്ടാക്കാൻ കഴിഞ്ഞില്ല.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (idColour === "bw") ctx.filter = "grayscale(1)";
    const slots = idSheetSlots(idLayout, idSize, !!back, MM_TO_PX);
    for (const slot of slots) {
      const doc = slot.side === "front" ? front : back;
      if (!doc) continue;
      const card = await fileToCanvas(doc.file);
      ctx.drawImage(card, slot.x, slot.y, slot.w, slot.h);
    }
    ctx.filter = "none";
    const blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob(
        (b) => (b ? res(b) : rej(new Error("Sheet save failed."))),
        "image/jpeg",
        0.92,
      ),
    );
    return new File([blob], "ID_Card_Copy_A4_Sheet.jpg", {
      type: "image/jpeg",
    });
  }

  /** Composed passport sheet in the staff Passport tool's exact print
      form: 31×41mm photos, 3mm margin, 2mm spacing, top-left on a
      6×4in sheet (pack 4 = left half only, right half blank for the
      next print), rotated clockwise to portrait like the staff tool's
      print/download sheet. Staff print it directly, no settings. */
  async function composePassportSheet(): Promise<File> {
    const doc = docs[0];
    if (!doc) throw new Error("Photo ആവശ്യമാണ്.");
    const landscape = document.createElement("canvas");
    landscape.width = Math.round(PASSPORT_SHEET_W_MM * MM_TO_PX);
    landscape.height = Math.round(PASSPORT_SHEET_H_MM * MM_TO_PX);
    const ctx = landscape.getContext("2d");
    if (!ctx) throw new Error("Sheet ഉണ്ടാക്കാൻ കഴിഞ്ഞില്ല.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, landscape.width, landscape.height);
    const photo = await fileToCanvas(doc.file);
    for (const slot of passportSheetSlots(Number(passportPack), MM_TO_PX)) {
      ctx.drawImage(photo, slot.x, slot.y, slot.w, slot.h);
      // Staff tool outline + dashed cutting guide in the spacing.
      ctx.strokeStyle = "#222222";
      ctx.lineWidth = Math.max(1, Math.round(0.15 * MM_TO_PX));
      ctx.strokeRect(slot.x, slot.y, slot.w, slot.h);
      const half = MM_TO_PX; // 1mm = half the 2mm spacing
      ctx.save();
      ctx.strokeStyle = "#343434";
      ctx.setLineDash([1.2 * MM_TO_PX, 0.8 * MM_TO_PX]);
      ctx.strokeRect(
        slot.x - half,
        slot.y - half,
        slot.w + 2 * half,
        slot.h + 2 * half,
      );
      ctx.restore();
    }
    const portrait = document.createElement("canvas");
    portrait.width = landscape.height;
    portrait.height = landscape.width;
    const pctx = portrait.getContext("2d");
    if (!pctx) throw new Error("Sheet ഉണ്ടാക്കാൻ കഴിഞ്ഞില്ല.");
    pctx.fillStyle = "#ffffff";
    pctx.fillRect(0, 0, portrait.width, portrait.height);
    pctx.translate(portrait.width, 0);
    pctx.rotate(Math.PI / 2);
    pctx.drawImage(landscape, 0, 0);
    const blob = await new Promise<Blob>((res, rej) =>
      portrait.toBlob(
        (b) => (b ? res(b) : rej(new Error("Sheet save failed."))),
        "image/jpeg",
        0.95,
      ),
    );
    return new File([blob], `Passport_Photos_Set_of_${passportPack}.jpg`, {
      type: "image/jpeg",
    });
  }

  /** Composed Mini Print / Collage A4 sheets (300dpi): preview geometry
      = print geometry, cut lines included, staff print directly. */
  async function composeMiniSheets(): Promise<File[]> {
    const ordered = order
      .map((id) => docs.find((d) => d.id === id))
      .filter((d): d is Doc => !!d);
    const per = miniPerSheet(sizeKey);
    const sheets = Math.max(1, Math.ceil(ordered.length / per));
    const slots = miniSheetSlots(sizeKey, MM_TO_PX);
    const files: File[] = [];
    for (let sheet = 0; sheet < sheets; sheet++) {
      let cells = ordered.slice(sheet * per, sheet * per + per);
      if (cells.length < per && emptyMode === "repeat" && ordered.length) {
        const fill: Doc[] = [];
        for (let i = 0; i < per - cells.length; i++)
          fill.push(ordered[i % ordered.length]);
        cells = [...cells, ...fill];
      }
      const canvas = document.createElement("canvas");
      canvas.width = A4_W_PX;
      canvas.height = A4_H_PX;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Sheet ഉണ്ടാക്കാൻ കഴിഞ്ഞില്ല.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const doc = cells[i];
        if (doc) {
          let img = await fileToCanvas(doc.file);
          if (doc.rotate) {
            const rotated = document.createElement("canvas");
            const swap = doc.rotate % 180 !== 0;
            rotated.width = swap ? img.height : img.width;
            rotated.height = swap ? img.width : img.height;
            const rctx = rotated.getContext("2d");
            if (rctx) {
              rctx.translate(rotated.width / 2, rotated.height / 2);
              rctx.rotate((doc.rotate * Math.PI) / 180);
              rctx.drawImage(img, -img.width / 2, -img.height / 2);
              img = rotated;
            }
          }
          ctx.save();
          ctx.beginPath();
          ctx.rect(slot.x, slot.y, slot.w, slot.h);
          ctx.clip();
          const scale =
            sheetFit === "fill"
              ? Math.max(slot.w / img.width, slot.h / img.height)
              : Math.min(slot.w / img.width, slot.h / img.height);
          const dw = img.width * scale;
          const dh = img.height * scale;
          ctx.drawImage(
            img,
            slot.x + (slot.w - dw) / 2,
            slot.y + (slot.h - dh) / 2,
            dw,
            dh,
          );
          ctx.restore();
        }
        if (cutLines) {
          ctx.save();
          ctx.strokeStyle = "#94a3b8";
          ctx.lineWidth = 2;
          ctx.setLineDash([14, 10]);
          ctx.strokeRect(slot.x, slot.y, slot.w, slot.h);
          ctx.restore();
        }
      }
      const blob = await new Promise<Blob>((res, rej) =>
        canvas.toBlob(
          (b) => (b ? res(b) : rej(new Error("Sheet save failed."))),
          "image/jpeg",
          0.92,
        ),
      );
      files.push(
        new File([blob], `Mini_Collage_Sheet_${sheet + 1}.jpg`, {
          type: "image/jpeg",
        }),
      );
    }
    return files;
  }

  /** Composed print-ready A4 sheet for an auto-cropped A4 image
   *  (Document Auto Crop form): landscape photo -> landscape sheet,
   *  fitted inside a 5mm margin, centred, never squashed. */
  async function composeA4ImageSheet(
    doc: Doc,
  ): Promise<{ file: File; orientation: "portrait" | "landscape" }> {
    const img = await fileToCanvas(doc.file);
    const geo = a4ImageSheetGeometry(
      img.width,
      img.height,
      5,
      doc.fitToPage !== false,
    );
    const canvas = document.createElement("canvas");
    canvas.width = geo.sheetW;
    canvas.height = geo.sheetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Sheet ഉണ്ടാക്കാൻ കഴിഞ്ഞില്ല.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (doc.colour === "bw") ctx.filter = "grayscale(1)";
    ctx.drawImage(img, geo.x, geo.y, geo.w, geo.h);
    ctx.filter = "none";
    const blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob(
        (b) => (b ? res(b) : rej(new Error("Sheet save failed."))),
        "image/jpeg",
        0.92,
      ),
    );
    return {
      file: new File(
        [blob],
        doc.file.name.replace(/\.[^.]+$/, "") + "_A4_Sheet.jpg",
        { type: "image/jpeg" },
      ),
      orientation: geo.orientation,
    };
  }

  async function submit() {
    if (busy || submitted) return;
    if (!docs.length) {
      setMessage("ആദ്യം file ചേർക്കൂ. (Please add files first.)");
      return;
    }
    if (needsCardSides && !docs.some((d) => d.cardSide === "front")) {
      setMessage("Front side photo ചേർക്കൂ. (Please add the Front side.)");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData();
      const minimumCopies = Math.max(
        1,
        Math.floor(Number(pricing.minimumCopies) || 1),
      );
      if (isIdCopy) {
        const sheet = await composeIdSheet();
        form.append("files", sheet);
        form.append(
          "documentOptions",
          JSON.stringify({
            fileName: sheet.name,
            cardSide: "front",
            composedSheet: true,
            hasBack: docs.some((d) => d.cardSide === "back"),
            idLayout,
            idSize,
            idSizeCm: idCardSizeCm(idLayout, idSize).label,
            colour: idColour,
            copies: Math.max(minimumCopies, idCopies),
            pages: [1],
            sides: "single",
          }),
        );
      } else if (isPassport) {
        const sheet = await composePassportSheet();
        form.append("files", sheet);
        form.append(
          "documentOptions",
          JSON.stringify({
            fileName: sheet.name,
            composedSheet: true,
            passportPack: Number(passportPack),
            passportBackground: docs[0]?.background || "original",
            colour: "colour",
            copies: 1,
            pages: [1],
            sides: "single",
            meta: docs[0]?.meta || null,
          }),
        );
      } else if (isMini) {
        const sheets = await composeMiniSheets();
        sheets.forEach((sheet, i) => {
          form.append("files", sheet);
          form.append(
            "documentOptions",
            JSON.stringify({
              fileName: sheet.name,
              composedSheet: true,
              colour: "colour",
              copies: miniCopies,
              pages: [1],
              sides: "single",
              sheets: sheets.length,
              miniCopies,
              miniPhotos: docs.length,
              sheetLayout: {
                fit: sheetFit,
                sizeKey,
                emptyMode,
                cutLines,
                sheets: sheets.length,
              },
              meta: null,
              serviceId: "mini",
              ...(i === 0 ? {} : {}),
            }),
          );
        });
      } else {
        const orderedDocs = docs;
        for (let i = 0; i < orderedDocs.length; i++) {
          const d = orderedDocs[i];
          const isA4Image = isA4 && d.file.type.startsWith("image/");
          const composed = isA4Image ? await composeA4ImageSheet(d) : null;
          const uploadFile = composed ? composed.file : d.file;
          form.append("files", uploadFile);
          const opt: Record<string, unknown> = {
            fileName: uploadFile.name,
            ...(isA4Image
              ? {
                  composedSheet: true,
                  autoCrop: !!d.cropChecked,
                  sheetOrientation: composed?.orientation,
                }
              : {}),
            cardSide: d.cardSide || null,
            pages: d.selected,
            pageSelection: d.pageMode || "all",
            colour: isPvc ? "colour" : d.colour,
            sides: d.sides,
            copies: Math.max(minimumCopies, d.copies),
            rotate: d.rotate,
            filter: d.filter,
            fitToPage: d.fitToPage !== false,
            meta: d.meta || null,
          };
          if (isPvc) {
            opt.pvcQuantity = pvcQty;
            opt.pvcShape = pvcShape;
          }
          form.append("documentOptions", JSON.stringify(opt));
        }
      }
      form.set("customerName", customerName.trim() || "Walk-in customer");
      form.set("mobile", customerMobile.trim());
      form.set("service", service);
      form.set("paymentMethod", payment);
      const r = await fetch("/api/print-station/customer/upload", {
        method: "POST",
        body: form,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Upload failed.");
      setSubmitted(true);
      setMessage(
        "ആകെ: ₹" +
          Number(j.amount ?? amount).toFixed(2) +
          " · " +
          (payment === "gpay" ? "Google Pay" : "Cash") +
          " — counter-ൽ print വാങ്ങുമ്പോൾ payment ഉറപ്പാക്കൂ.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Order അയക്കാൻ കഴിഞ്ഞില്ല.");
    } finally {
      setBusy(false);
    }
  }

  const grouped = ["PRINT DOCUMENTS", "PHOTOS & ID"];
  const card = "rounded-2xl border border-slate-200 bg-white shadow-sm";

  return (
    <main
      className={
        "min-h-screen bg-gradient-to-br from-violet-100 via-[#f7f4ff] to-amber-50 pb-36 text-[#1d1433]" +
        (animOff ? " ps-no-anim" : "")
      }
    >
      <style>{`
        @keyframes ps-rise{from{opacity:0;transform:translateY(18px) scale(.98)}to{opacity:1;transform:none}}
        @keyframes ps-pop{0%{opacity:0;transform:scale(.92)}70%{transform:scale(1.03)}100%{opacity:1;transform:scale(1)}}
        @keyframes ps-slide{from{opacity:0;transform:translateX(26px)}to{opacity:1;transform:none}}
        @keyframes ps-tick{0%{opacity:0;transform:scale(.4) rotate(-14deg)}70%{transform:scale(1.18) rotate(4deg)}100%{opacity:1;transform:scale(1)}}
        .ps-rise{animation:ps-rise .55s cubic-bezier(.22,1,.36,1) both}
        .ps-pop{animation:ps-pop .45s cubic-bezier(.22,1,.36,1) both}
        .ps-slide{animation:ps-slide .5s cubic-bezier(.22,1,.36,1) both}
        .ps-tick{animation:ps-tick .6s cubic-bezier(.22,1,.36,1) both}
        .ps-tile{transition:transform .25s ease,box-shadow .25s ease}
        .ps-tile:hover{transform:translateY(-3px);box-shadow:0 14px 30px rgba(109,40,217,.16)}
        .ps-tile:active{transform:scale(.97)}
        @media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important}}
        .ps-no-anim *{animation:none!important;transition:none!important}
      `}</style>
      {step === 0 && (
        <>
          <header className="sticky top-0 z-20 flex items-center justify-between border-b border-violet-100 bg-white/95 px-4 py-3 backdrop-blur">
            <div className="flex items-center gap-3">
              <img
                src="/akshaya-pookiparamb-logo-violet.svg"
                alt="AKSHAYA POOKIPARAMB"
                className="h-11 w-11 object-contain"
              />
              <div>
                <b className="block text-base leading-tight">
                  AKSHAYA POOKIPARAMB
                </b>
                <p className="text-xs text-slate-500">
                  അക്ഷയ പൂക്കിപ്പറമ്പ് · {locationName}
                </p>
              </div>
            </div>
            <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-black text-violet-900">
              PRINT STATION
            </span>
          </header>
          <div className="mx-auto max-w-3xl px-3 pt-4">
            <h1 className="text-xl font-black">എന്താണ് print ചെയ്യേണ്ടത്?</h1>
            <p className="text-sm text-slate-600">
              Choose a service · ഫോണിൽ നിന്ന് തന്നെ അയക്കാം
            </p>
            {configState === "error" && (
              <div className="mt-3 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                Print വിവരങ്ങൾ load ചെയ്യാൻ കഴിഞ്ഞില്ല. Internet പരിശോധിച്ച് വീണ്ടും
                ശ്രമിക്കൂ.
                <button
                  onClick={loadConfig}
                  className="ml-2 rounded-lg bg-rose-600 px-3 py-1 font-bold text-white"
                >
                  വീണ്ടും ശ്രമിക്കൂ
                </button>
              </div>
            )}
            {configState === "ok" && !storage && (
              <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                ഇപ്പോൾ online print ലഭ്യമല്ല — സെന്ററിൽ നേരിട്ട് പറയൂ. (Online printing
                is not available right now.)
              </p>
            )}
            {message && step === 0 && (
              <p
                role="status"
                className="mt-2 rounded-xl bg-white/80 p-3 text-sm"
              >
                {message}
              </p>
            )}
          </div>
          <div className="mx-auto max-w-3xl px-3 pt-5">
            {grouped.map((group) => (
              <section key={group} className="mb-5">
                <h2 className="mb-3 text-xs font-black tracking-wide text-slate-600">
                  {group === "PRINT DOCUMENTS"
                    ? "രേഖകൾ · Documents"
                    : "ഫോട്ടോ & ID · Photos & ID"}
                </h2>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {services
                    .filter(
                      (s) =>
                        ["a4", "passport", "pvc", "idcopy", "mini"].includes(
                          s.id,
                        ) &&
                        (s.group === group ||
                          (!s.group && group === "PRINT DOCUMENTS")),
                    )
                    .map((s, i) => (
                      <button
                        key={s.id}
                        onClick={() => resetFlow(s.id)}
                        style={{ animationDelay: `${i * 90}ms` }}
                        className="ps-rise ps-tile relative flex min-h-32 flex-col items-center justify-center rounded-3xl border border-violet-100 bg-white p-3 text-center shadow-sm"
                      >
                        <span className="mb-2 grid h-10 w-10 place-items-center rounded-xl bg-slate-50 text-slate-500">
                          <ServiceIcon id={s.id} />
                        </span>
                        <b className="text-sm">{serviceLabel(s.id, s.name)}</b>
                        <span className="mt-1 rounded-full bg-violet-50 px-2 py-1 text-[11px] font-bold text-violet-800">
                          {servicePriceLabel(s, pricing)}
                        </span>
                      </button>
                    ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}

      {step === 1 && isA4 && (
        <A4Upload
          docs={docs}
          setDocs={setDocs}
          uniform={uniform}
          setUniform={setUniform}
          addFiles={addFiles}
          setStep={setStep}
          selectedService={selectedService}
          inputRef={inputRef}
          cameraRef={cameraRef}
          galleryRef={galleryRef}
          setMessage={setMessage}
          pageTotal={pageTotal}
          onScan={() => setScanner({ mode: "a4" })}
        />
      )}

      {step === 1 && isIdCopy && (
        <>
          <TopBar
            title="ID Card Copy"
            tag="A4 sheet"
            back={() => setStep(0)}
            step={1}
          />
          <div className="mx-auto max-w-3xl space-y-3 px-4 pt-4">
            <IdSheetPreview
              docs={docs}
              layout={idLayout}
              size={idSize}
              colour={idColour}
              onPick={(side) => {
                setPvcSide(side);
                galleryRef.current?.click();
              }}
            />
            <p className="text-center text-xs font-bold text-slate-600">
              A4 sheet · ഓരോ card-ഉം {idCardSizeCm(idLayout, idSize).label} ·
              Print-ready
            </p>
            <input
              ref={cameraRef}
              hidden
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => addFiles(e.target.files, pvcSide)}
            />
            <input
              ref={galleryRef}
              hidden
              type="file"
              accept="image/*"
              onChange={(e) => addFiles(e.target.files, pvcSide)}
            />
            <div className="grid grid-cols-2 gap-2">
              {(["front", "back"] as CardSide[]).map((side) => {
                const d = docs.find((x) => x.cardSide === side);
                return (
                  <div
                    key={side}
                    className="rounded-2xl border border-violet-100 bg-white p-3"
                  >
                    <b className="text-sm">
                      {side === "front"
                        ? "Front · മുൻവശം"
                        : "Back · പിൻവശം (optional)"}
                    </b>
                    {d ? (
                      <div className="mt-2 flex gap-2">
                        <button
                          onClick={() => setEditor(d.id)}
                          className="flex-1 rounded-lg bg-violet-50 py-2 text-xs font-bold text-violet-800"
                        >
                          Crop ശരിയാക്കൂ
                        </button>
                        <button
                          onClick={() =>
                            setDocs((v) => v.filter((x) => x.id !== d.id))
                          }
                          className="rounded-lg bg-rose-50 px-3 text-rose-600"
                          aria-label={`Remove ${side}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ) : (
                      <div className="mt-2 space-y-2">
                        <button
                          onClick={() => {
                            setPvcSide(side);
                            setScanner({ mode: "id", side });
                          }}
                          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-green-600 to-green-500 py-2.5 text-sm font-black text-white shadow-sm active:scale-[.98]"
                        >
                          <span className="grid h-6 w-6 place-items-center rounded-md bg-white/25">
                            <ScanLine size={15} />
                          </span>
                          {side === "front"
                            ? "Front Scan ചെയ്യൂ"
                            : "Back Scan ചെയ്യൂ"}
                        </button>
                        <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => {
                            setPvcSide(side);
                            cameraRef.current?.click();
                          }}
                          className="rounded-lg bg-violet-600 py-2 text-xs font-bold text-white"
                        >
                          <Camera size={14} className="mr-1 inline" />
                          Camera
                        </button>
                        <button
                          onClick={() => {
                            setPvcSide(side);
                            galleryRef.current?.click();
                          }}
                          className="rounded-lg border border-violet-200 py-2 text-xs font-bold text-violet-800"
                        >
                          Gallery
                        </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className={card + " space-y-3 p-4"}>
              <div>
                <b className="text-sm">Colour</b>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setIdColour("bw")}
                    className={pill(idColour === "bw")}
                  >
                    Black & White · ₹{idSheetRate(pricing, "bw")}
                  </button>
                  <button
                    onClick={() => setIdColour("colour")}
                    className={pill(idColour === "colour")}
                  >
                    Colour · ₹{idSheetRate(pricing, "colour")}
                  </button>
                </div>
              </div>
              <div>
                <b className="text-sm">Layout</b>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      setIdLayout("side-by-side");
                      if (idSize === "biggest") setIdSize("big");
                    }}
                    className={pill(idLayout === "side-by-side")}
                  >
                    Side by side
                  </button>
                  <button
                    onClick={() => setIdLayout("one-below")}
                    className={pill(idLayout === "one-below")}
                  >
                    One below
                  </button>
                </div>
              </div>
              <div>
                <b className="text-sm">Size</b>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {(
                    [
                      ["real", "Real size"],
                      ["big", "Big"],
                      ["biggest", "Biggest"],
                    ] as [IdSize, string][]
                  )
                    .filter(
                      ([v]) => idLayout === "one-below" || v !== "biggest",
                    )
                    .map(([v, l]) => (
                      <button
                        key={v}
                        onClick={() => setIdSize(v)}
                        className={pill(idSize === v)}
                      >
                        {l}
                        <small className="block font-normal">
                          {idCardSizeCm(idLayout, v).label}
                        </small>
                      </button>
                    ))}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <b className="text-sm">Sheets · എത്ര sheet</b>
                <div className="flex items-center gap-4 rounded-xl border p-2">
                  <button
                    onClick={() => setIdCopies(Math.max(1, idCopies - 1))}
                    aria-label="Less sheets"
                  >
                    −
                  </button>
                  <b>{idCopies}</b>
                  <button
                    onClick={() => setIdCopies(Math.min(100, idCopies + 1))}
                    aria-label="More sheets"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
            {message && (
              <p role="status" className="rounded-xl bg-white p-3 text-sm">
                {message}
              </p>
            )}
          </div>
          <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-white p-3">
            <div className="mx-auto max-w-3xl">
              <button
                disabled={!docs.some((d) => d.cardSide === "front")}
                onClick={() => setStep(4)}
                className="w-full rounded-xl bg-violet-600 p-3 font-black text-white disabled:opacity-50"
              >
                തുടരൂ · Continue · ₹{amount.toFixed(2)}{" "}
                <ArrowRight className="ml-1 inline" size={17} />
              </button>
            </div>
          </div>
        </>
      )}

      {step === 1 && isPvc && (
        <>
          <TopBar
            title="PVC ID Card"
            tag="Plastic card"
            back={() => setStep(0)}
            step={1}
          />
          <div className="mx-auto max-w-3xl space-y-3 px-4 pt-4">
            <div className={card + " p-4"}>
              <b className="text-sm">എത്ര card? · Quantity</b>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {[1, 2].map((q) => (
                  <button
                    key={q}
                    onClick={() => setPvcQty(q)}
                    className={pill(pvcQty === q)}
                  >
                    {q} card{q > 1 ? "s" : ""} · ₹
                    {pvcAmount(pricing, q).toFixed(0)}
                  </button>
                ))}
              </div>
              <b className="mt-4 block text-sm">Card shape</b>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  onClick={() => setPvcShape("sideways")}
                  className={pill(pvcShape === "sideways")}
                >
                  Sideways · വിലങ്ങനെ
                </button>
                <button
                  onClick={() => setPvcShape("upright")}
                  className={pill(pvcShape === "upright")}
                >
                  Upright · നീളത്തിൽ
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-violet-50 p-2">
              <button
                onClick={() => setPvcSide("front")}
                className={pill(pvcSide === "front")}
              >
                Front · മുൻവശം
              </button>
              <button
                onClick={() => setPvcSide("back")}
                className={pill(pvcSide === "back")}
              >
                Back · പിൻവശം (optional)
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Pick
                title="Camera"
                sub="Card photo എടുക്കൂ"
                icon={<Camera />}
                onClick={() => cameraRef.current?.click()}
              />
              <Pick
                title="Gallery"
                sub="Photo തിരഞ്ഞെടുക്കൂ"
                icon={<ImageIcon />}
                onClick={() => galleryRef.current?.click()}
              />
            </div>
            <input
              ref={cameraRef}
              hidden
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => addFiles(e.target.files, pvcSide)}
            />
            <input
              ref={galleryRef}
              hidden
              type="file"
              accept="image/*"
              onChange={(e) => addFiles(e.target.files, pvcSide)}
            />
            <div className={card + " p-4"}>
              <b className="text-sm">നിങ്ങളുടെ card</b>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {(["front", "back"] as CardSide[]).map((side) => {
                  const d = docs.find((x) => x.cardSide === side);
                  return (
                    <div
                      key={side}
                      className="relative overflow-hidden rounded-xl border p-2 text-center"
                    >
                      {d ? (
                        <>
                          <span className="absolute left-1 top-1 z-10 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-black text-violet-900">
                            {side.toUpperCase()}
                          </span>
                          <button
                            onClick={() =>
                              setDocs((v) => v.filter((x) => x.id !== d.id))
                            }
                            className="absolute right-1 top-1 z-10 rounded-full bg-rose-100 p-1 text-rose-600"
                            aria-label={`Remove ${side}`}
                          >
                            <Trash2 size={13} />
                          </button>
                          <DocThumb doc={d} wide />
                          <button
                            onClick={() => setEditor(d.id)}
                            className="mt-2 w-full rounded-lg bg-violet-50 py-1.5 text-xs font-bold text-violet-800"
                          >
                            Crop ശരിയാക്കൂ
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => {
                            setPvcSide(side);
                            galleryRef.current?.click();
                          }}
                          className="flex h-28 w-full flex-col items-center justify-center gap-1 text-slate-400"
                        >
                          <Camera size={20} />
                          <span className="text-xs font-bold">
                            {side === "back"
                              ? "Back (optional)"
                              : "Front ചേർക്കൂ"}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            {message && (
              <p role="status" className="rounded-xl bg-white p-3 text-sm">
                {message}
              </p>
            )}
          </div>
          <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-white p-3">
            <div className="mx-auto max-w-3xl">
              <button
                disabled={!docs.some((d) => d.cardSide === "front")}
                onClick={() => setStep(4)}
                className="w-full rounded-xl bg-violet-600 p-3 font-black text-white disabled:opacity-50"
              >
                തുടരൂ · Continue · ₹{amount.toFixed(2)}{" "}
                <ArrowRight className="ml-1 inline" size={17} />
              </button>
            </div>
          </div>
        </>
      )}

      {step === 1 && isPassport && (
        <>
          <TopBar
            title="Passport Photo"
            tag={passportPack + " × 31×41mm"}
            back={() => setStep(0)}
            step={1}
          />
          <div className="mx-auto max-w-3xl space-y-4 px-4 pt-4">
            <div className={card + " p-4"}>
              <b className="text-sm">1. എത്ര photo? · Select pack</b>
              <p className="mt-1 text-xs font-semibold text-violet-700">
                6×4 inch paper-ൽ മാത്രം print ചെയ്യും
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {(["4", "8"] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPassportPack(p)}
                    className={pill(passportPack === p)}
                  >
                    Set of {p} Photos
                    <small className="block font-normal">
                      ₹{passportAmount(pricing, Number(p)).toFixed(2)}
                    </small>
                  </button>
                ))}
              </div>
            </div>
            <input
              ref={galleryRef}
              hidden
              type="file"
              accept="image/*"
              onChange={(e) => addFiles(e.target.files)}
            />
            <input
              ref={cameraRef}
              hidden
              type="file"
              accept="image/*"
              capture="user"
              onChange={(e) => addFiles(e.target.files)}
            />
            <button
              onClick={() => galleryRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-violet-600 p-4 font-black text-white"
            >
              <Camera size={18} />
              Photo എടുക്കൂ / Upload ചെയ്യൂ
            </button>
            <div className="grid grid-cols-2 gap-3">
              <Pick
                title="Camera"
                sub="Selfie / photo എടുക്കൂ"
                icon={<Camera />}
                onClick={() => cameraRef.current?.click()}
              />
              <Pick
                title="Gallery"
                sub="Photo തിരഞ്ഞെടുക്കൂ"
                icon={<ImageIcon />}
                onClick={() => galleryRef.current?.click()}
              />
            </div>
            {message && (
              <p role="status" className="rounded-xl bg-slate-100 p-3 text-sm">
                {message}
              </p>
            )}
          </div>
        </>
      )}

      {step === 1 && isMini && (
        <>
          <TopBar
            title="Mini Print / Collage"
            tag={docs.length + " photo(s)"}
            back={() => setStep(0)}
          />
          <div className="mx-auto max-w-3xl space-y-3 px-4 pt-8">
            <p className="text-sm font-semibold text-slate-600">
              ഒരുപാട് photo-കൾ ഒരു A4 sheet-ൽ ചെറുതായി print ചെയ്യാം · ₹
              {Number(selectedService.price).toFixed(0)}/sheet
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Pick
                title="Camera"
                sub="Photo എടുക്കൂ"
                icon={<Camera />}
                onClick={() => cameraRef.current?.click()}
              />
              <Pick
                title="Gallery & WhatsApp"
                sub="Photo-കൾ തിരഞ്ഞെടുക്കൂ"
                icon={<ImageIcon />}
                onClick={() => galleryRef.current?.click()}
              />
              <Pick
                title="PDF"
                sub="PDF page-കൾ sheet-ൽ"
                icon={<FileText />}
                onClick={() => galleryRef.current?.click()}
              />
            </div>
            <input
              ref={cameraRef}
              hidden
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => addFiles(e.target.files)}
            />
            <input
              ref={galleryRef}
              hidden
              type="file"
              accept="image/*,application/pdf"
              multiple
              onChange={(e) => addFiles(e.target.files)}
            />
            {docs.length > 0 && (
              <div className={card + " p-3"}>
                <b className="text-sm">{docs.length} photo തിരഞ്ഞെടുത്തു</b>
                <div className="mt-3 grid grid-cols-4 gap-2">
                  {docs.map((d) => (
                    <div key={d.id} className="relative">
                      <DocThumb doc={d} />
                      <button
                        onClick={() =>
                          setDocs((v) => v.filter((x) => x.id !== d.id))
                        }
                        className="absolute -right-1 -top-1 rounded-full bg-rose-500 p-1 text-white"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {message && (
              <p role="status" className="rounded-xl bg-slate-100 p-3 text-sm">
                {message}
              </p>
            )}
          </div>
          <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-white p-3">
            <div className="mx-auto max-w-3xl">
              <button
                disabled={!docs.length}
                onClick={() => setStep(2)}
                className="w-full rounded-xl bg-violet-600 p-3 font-black text-white disabled:opacity-50"
              >
                Sheet കാണൂ · Continue{" "}
                <ArrowRight className="ml-1 inline" size={17} />
              </button>
            </div>
          </div>
        </>
      )}

      {step === 2 && isMini && (
        <MiniSheetLayout
          docs={docs}
          order={order}
          setOrder={setOrder}
          sheetFit={sheetFit}
          setSheetFit={setSheetFit}
          sizeKey={sizeKey}
          setSizeKey={setSizeKey}
          emptyMode={emptyMode}
          setEmptyMode={setEmptyMode}
          sheetIndex={sheetIndex}
          setSheetIndex={setSheetIndex}
          swapPick={swapPick}
          setSwapPick={setSwapPick}
          setStep={setStep}
          setDocs={setDocs}
          rotateDoc={rotateDoc}
          galleryRef={galleryRef}
          miniCopies={miniCopies}
          setMiniCopies={setMiniCopies}
          cutLines={cutLines}
          setCutLines={setCutLines}
          amount={amount}
          sheetPrice={Number(selectedService.price) || 0}
        />
      )}
      {step === 2 && isMini && (
        <input
          ref={galleryRef}
          hidden
          type="file"
          accept="image/*,application/pdf"
          multiple
          onChange={(e) => addFiles(e.target.files)}
        />
      )}

      {step === 3 && isA4 && (
        <A4Review
          docs={docs}
          setDocs={setDocs}
          uniform={uniform}
          setUniform={setUniform}
          patch={patch}
          applyAll={applyAll}
          pageTotal={pageTotal}
          amount={amount}
          selectedService={selectedService}
          setStep={setStep}
          setEditor={setEditor}
          pricing={pricing}
        />
      )}

      {step === 4 && (
        <>
          <TopBar
            title="Order ഉറപ്പാക്കൂ"
            tag={serviceLabel(service, selectedService.name)}
            back={() => setStep(isA4 ? 3 : isMini ? 2 : 1)}
            step={3}
          />
          <div className="mx-auto max-w-3xl space-y-4 px-4 pt-5">
            {isIdCopy && (
              <section className={card + " p-4"}>
                <IdSheetPreview
                  docs={docs}
                  layout={idLayout}
                  size={idSize}
                  colour={idColour}
                />
                <p className="mt-2 text-center text-xs font-bold text-slate-600">
                  A4 sheet · {idCardSizeCm(idLayout, idSize).label} ·{" "}
                  {idColour === "bw" ? "Black & White" : "Colour"} · {idCopies}{" "}
                  sheet(s) — കാണുന്നതുതന്നെ print വരും
                </p>
              </section>
            )}
            {isPvc && (
              <section className={card + " p-4"}>
                <PvcPreview docs={docs} shape={pvcShape} />
                <p className="mt-2 text-center text-xs font-bold text-slate-600">
                  {pvcQty} PVC card(s)
                  {docs.some((d) => d.cardSide === "back")
                    ? " · Front & Back"
                    : " · Front only"}
                </p>
              </section>
            )}
            {isPassport && (
              <section className={card + " p-4"}>
                <PassportSheetPreview doc={docs[0]} pack={passportPack} />
              </section>
            )}
            {isMini && (
              <section className={card + " p-4"}>
                <MiniSheetPreview
                  docs={order
                    .map((id) => docs.find((d) => d.id === id))
                    .filter((d): d is Doc => !!d)}
                  sizeKey={sizeKey}
                  sheetFit={sheetFit}
                  emptyMode={emptyMode}
                  cutLines={cutLines}
                />
                <p className="mt-2 text-center text-xs font-bold text-slate-600">
                  {miniSheets} sheet(s) × {miniCopies} set(s) · {docs.length}{" "}
                  photo(s) · {sizeKey === "full" ? "Full" : sizeKey}/sheet —{" "}
                  കാണുന്നതുതന്നെ print വരും
                </p>
              </section>
            )}
            {isA4 && (
              <section className={card + " p-4"}>
                <div className="flex justify-between text-sm">
                  <span>Files</span>
                  <b>{docs.length}</b>
                </div>
                <div className="mt-2 flex justify-between text-sm">
                  <span>Pages</span>
                  <b>{pageTotal}</b>
                </div>
              </section>
            )}
            <section className={card + " p-4"}>
              {!showContact ? (
                <button
                  onClick={() => setShowContact(true)}
                  className="text-sm font-bold text-violet-700"
                >
                  + പേരും mobile-ഉം ചേർക്കൂ (optional)
                </button>
              ) : (
                <div className="space-y-2">
                  <b className="text-sm">പേരും mobile-ഉം (optional)</b>
                  <input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="നിങ്ങളുടെ പേര്"
                    maxLength={80}
                    className="w-full rounded-lg border p-2 text-sm"
                  />
                  <input
                    value={customerMobile}
                    onChange={(e) => setCustomerMobile(e.target.value)}
                    placeholder="Mobile number"
                    inputMode="tel"
                    maxLength={15}
                    className="w-full rounded-lg border p-2 text-sm"
                  />
                </div>
              )}
            </section>
            <section className={card + " ps-slide p-4"}>
              <h3 className="mb-3 font-black">Charge · എത്രയാകും?</h3>
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span>{serviceLabel(service, selectedService.name)}</span>
                  <b>₹{amount.toFixed(2)}</b>
                </div>
                <p className="text-xs text-slate-500">
                  {isA4
                    ? `${docs.length} file(s) · ${pageTotal} page(s)`
                    : isIdCopy
                      ? `${idCopies} sheet(s) · ${idColour === "bw" ? "Black & White" : "Colour"} · ${idCardSizeCm(idLayout, idSize).label}`
                      : isPvc
                        ? `${pvcQty} PVC card(s) · ${pvcShape === "upright" ? "Upright" : "Sideways"}`
                        : isPassport
                          ? `Set of ${passportPack} · 6×4 sheet`
                          : `${miniSheets} sheet(s) × ${miniCopies} set(s) · ${docs.length} photo(s) · Colour`}
                </p>
                <div className="flex justify-between border-t pt-2 text-lg">
                  <b>ആകെ · Total</b>
                  <b className="text-violet-800">₹{amount.toFixed(2)}</b>
                </div>
              </div>
            </section>
            <section className={card + " ps-slide p-4"}>
              <h3 className="mb-3 font-black">പണം എങ്ങനെ? · Payment</h3>
              <div className="grid grid-cols-2 gap-2">
                {paymentSettings.cashEnabled && (
                  <button
                    onClick={() => setPayment("hand")}
                    className={pill(payment === "hand") + " p-4 text-base"}
                  >
                    Cash
                    <span className="block text-xs font-semibold">
                      കയ്യിൽ കൊടുക്കാം
                    </span>
                  </button>
                )}
                {paymentSettings.gpayEnabled && (
                  <button
                    onClick={() => setPayment("gpay")}
                    className={pill(payment === "gpay") + " p-4 text-base"}
                  >
                    Google Pay
                    <span className="block text-xs font-semibold">
                      Phone-ൽ നിന്ന്
                    </span>
                  </button>
                )}
              </div>
              {payment === "gpay" && paymentSettings.gpayEnabled && (
                <div className="mt-3 rounded-xl bg-violet-50 p-3 text-sm">
                  {paymentSettings.gpayName && (
                    <p className="font-bold">{paymentSettings.gpayName}</p>
                  )}
                  {paymentSettings.gpayUpiId ? (
                    <p className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold">
                        {paymentSettings.gpayUpiId}
                      </span>
                      <button
                        onClick={() =>
                          navigator.clipboard?.writeText(
                            paymentSettings.gpayUpiId,
                          )
                        }
                        className="rounded-lg bg-white px-2 py-1 text-xs font-bold text-violet-800"
                      >
                        Copy
                      </button>
                    </p>
                  ) : (
                    <p className="text-slate-600">
                      Counter-ലെ Google Pay QR scan ചെയ്ത് ₹
                      {amount.toFixed(2)} അയക്കൂ.
                    </p>
                  )}
                  {paymentSettings.gpayNote && (
                    <p className="mt-1 text-xs text-slate-500">
                      {paymentSettings.gpayNote}
                    </p>
                  )}
                </div>
              )}
              <p className="mt-2 text-xs text-slate-500">
                Payment തിരഞ്ഞെടുത്ത് OK അമർത്തിയാൽ order കഴിഞ്ഞു. സെന്റർ
                ഉറപ്പാക്കുന്നതുവരെ payment pending ആയി രേഖപ്പെടും.
              </p>
            </section>
            <section className={card + " p-4"}>
              <div className="flex items-center gap-2 text-sm font-bold">
                <ShieldCheck className="text-emerald-600" /> സെന്ററിലേക്ക്
                സുരക്ഷിതമായി അയക്കും
              </div>
            </section>
            <button
              disabled={busy || submitted || configState !== "ok" || !storage}
              onClick={submit}
              className="w-full rounded-xl bg-gradient-to-r from-violet-400 to-violet-500 p-4 font-black text-white disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 className="mr-2 inline animate-spin" />
                  അയക്കുന്നു…
                </>
              ) : submitted ? (
                <>
                  <CheckCircle2 className="mr-2 inline" />
                  Order submitted
                </>
              ) : (
                `OK · Order അയക്കൂ · ₹${amount.toFixed(2)}`
              )}
            </button>
            {configState === "error" && (
              <p className="text-center text-sm text-rose-600">
                Print വിവരങ്ങൾ load ആയില്ല — internet പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കൂ.
                <button
                  onClick={loadConfig}
                  className="ml-2 font-bold underline"
                >
                  Retry
                </button>
              </p>
            )}
            {configState === "ok" && !storage && (
              <p className="text-center text-sm text-rose-600">
                ഇപ്പോൾ online print ലഭ്യമല്ല — സെന്ററിൽ നേരിട്ട് പറയൂ.
              </p>
            )}
            {message && (
              <p role="status" className="rounded-xl bg-slate-100 p-3 text-sm">
                {message}
              </p>
            )}
          </div>
        </>
      )}

      {scanner && (
        <DocumentScanner
          mode={scanner.mode}
          title={
            scanner.mode === "a4"
              ? "രേഖ Scan ചെയ്യൂ"
              : scanner.side === "front"
                ? "ID Front Scan"
                : "ID Back Scan"
          }
          completeFileName={
            scanner.mode === "id"
              ? scanner.side === "front"
                ? "ID_Front_Scan.jpg"
                : "ID_Back_Scan.jpg"
              : undefined
          }
          onClose={() => setScanner(null)}
          onFallbackCamera={() => {
            setScanner(null);
            window.setTimeout(() => cameraRef.current?.click(), 60);
          }}
          onComplete={(file) => {
            const current = scanner;
            setScanner(null);
            if (current.mode === "a4") {
              void addFiles([file]);
              setMessage("Scan PDF ചേർത്തു ✓");
            } else {
              setPvcSide(current.side);
              void addFiles([file], current.side);
            }
          }}
        />
      )}
      {editor && (
        <PhotoEditor
          doc={docs.find((d) => d.id === editor)!}
          close={() => {
            patch(editor, { cropChecked: true });
            advanceA4Editor(editor);
          }}
          skip={() => {
            patch(editor, { cropChecked: true });
            advanceA4Editor(editor);
          }}
          save={(changes) => {
            patch(editor, changes);
            advanceA4Editor(editor);
          }}
        />
      )}
      {passportEditorOpen && docs[0] && (
        <PassportEditor
          doc={docs[0]}
          close={() => {
            setPassportEditorOpen(false);
            if (!passportDone) setDocs([]);
          }}
          skip={() => {
            setPassportEditorOpen(false);
            setPassportDone(true);
            setStep(4);
          }}
          save={(changes) => {
            patch(docs[0].id, changes);
            setPassportEditorOpen(false);
            setPassportDone(true);
            setStep(4);
          }}
        />
      )}
      {step === 4 && submitted && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4">
          <div className="ps-pop w-full max-w-sm rounded-3xl bg-white p-6 text-center">
            <CheckCircle2 className="ps-tick mx-auto mb-3 text-emerald-600" size={56} />
            <h2 className="text-xl font-black">കഴിഞ്ഞു ✓ Order അയച്ചു</h2>
            <p className="my-3 text-sm text-slate-600">{message}</p>
            <button
              onClick={() => {
                setDocs([]);
                setStep(0);
                setSubmitted(false);
                setMessage("");
              }}
              className="w-full rounded-xl bg-violet-600 p-3 font-black"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function A4Upload({
  docs,
  setDocs,
  addFiles,
  setStep,
  selectedService,
  inputRef,
  cameraRef,
  galleryRef,
  setMessage,
  pageTotal,
  onScan,
}: {
  docs: Doc[];
  setDocs: React.Dispatch<React.SetStateAction<Doc[]>>;
  uniform: boolean;
  setUniform: (v: boolean) => void;
  addFiles: (l: FileList | File[] | null) => void;
  setStep: (n: number) => void;
  selectedService: Service;
  inputRef: React.RefObject<HTMLInputElement | null>;
  cameraRef: React.RefObject<HTMLInputElement | null>;
  galleryRef: React.RefObject<HTMLInputElement | null>;
  setMessage: (s: string) => void;
  pageTotal: number;
  onScan: () => void;
}) {
  return (
    <>
      <TopBar
        title="A4 Print"
        tag={selectedService.name}
        back={() => setStep(0)}
        step={1}
      />
      <div className="mx-auto max-w-3xl space-y-3 px-4 pt-4">
        <button
          onClick={onScan}
          className="flex w-full items-center gap-3 rounded-3xl bg-gradient-to-r from-green-700 via-green-600 to-green-500 p-4 text-left text-white shadow-lg shadow-green-600/25 active:scale-[.99]"
        >
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white text-green-700 shadow">
            <ScanLine size={30} />
          </span>
          <span className="min-w-0">
            <b className="block text-base">Scan Document · രേഖ scan ചെയ്യൂ</b>
            <small className="mt-0.5 block text-xs font-semibold text-green-50">
              Camera കാണിച്ചാൽ automatic ആയി capture ചെയ്ത് PDF ആക്കും ·
              പല page-ഉം ഒരുമിച്ച്
            </small>
          </span>
          <ArrowRight className="ml-auto shrink-0" size={20} />
        </button>
        <div className="grid grid-cols-2 gap-3">
          <Pick
            title="Camera"
            sub="രേഖയുടെ photo എടുക്കൂ"
            icon={<Camera />}
            onClick={() => cameraRef.current?.click()}
          />
          <Pick
            title="Gallery & WhatsApp"
            sub="Photos, screenshots"
            icon={<ImageIcon />}
            onClick={() => galleryRef.current?.click()}
          />
          <Pick
            title="PDF Documents"
            sub="Admit card, notes, bills"
            icon={<FileText />}
            onClick={() => inputRef.current?.click()}
          />
          <Pick
            title="All Files"
            sub="Device file explorer"
            icon={<FolderOpen />}
            onClick={() => inputRef.current?.click()}
          />
        </div>
        <input
          ref={cameraRef}
          hidden
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          onChange={(e) => addFiles(e.target.files)}
        />
        <input
          ref={galleryRef}
          hidden
          type="file"
          accept="image/*,application/pdf"
          multiple
          onChange={(e) => addFiles(e.target.files)}
        />
        <input
          ref={inputRef}
          hidden
          type="file"
          accept="application/pdf,image/*,.doc,.docx"
          multiple
          onChange={(e) => addFiles(e.target.files)}
        />
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            addFiles(e.dataTransfer.files);
          }}
          className="block cursor-pointer rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-7 text-center"
        >
          <CloudUpload className="mx-auto mb-2 text-violet-600" />
          <b className="text-sm">ഇവിടെ തൊട്ട് file തിരഞ്ഞെടുക്കൂ (ഓരോന്നും 50MB വരെ)</b>
          <p className="mt-1 text-xs font-semibold text-violet-700">
            Photo ആണെങ്കിൽ automatic crop + straighten + auto colour
            നടക്കും — corner ശരിയാക്കാം, PDF അതേപടി
          </p>
          <p className="mt-2 flex items-center justify-center gap-1 text-xs text-emerald-700">
            <ShieldCheck size={14} /> AKSHAYA POOKIPARAMB Google Drive-ലേക്ക്
            സുരക്ഷിതമായി അയക്കും
          </p>
        </label>
        {docs.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <b>{docs.length} document(s) selected</b>
            <p className="mt-1 text-xs text-slate-500">
              {pageTotal} total pages
            </p>
            {docs.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between border-t py-3 text-sm"
              >
                <span className="max-w-[75%] truncate font-semibold">
                  {d.file.name} · {d.pages} page(s)
                </span>
                <button
                  onClick={() => setDocs((v) => v.filter((x) => x.id !== d.id))}
                  className="text-rose-600"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-white p-3">
        <div className="mx-auto max-w-3xl">
          <button
            onClick={() =>
              docs.length ? setStep(3) : setMessage("ആദ്യം ഒരു file ചേർക്കൂ.")
            }
            disabled={!docs.length}
            className="w-full rounded-xl bg-violet-600 p-3 font-black text-white disabled:opacity-50"
          >
            അടുത്തത് · Next <ArrowRight className="ml-1 inline" size={17} />
          </button>
        </div>
      </div>
    </>
  );
}

function A4Review({
  docs,
  uniform,
  setUniform,
  patch,
  applyAll,
  pageTotal,
  amount,
  selectedService,
  setStep,
  setEditor,
  pricing,
}: {
  docs: Doc[];
  setDocs: React.Dispatch<React.SetStateAction<Doc[]>>;
  uniform: boolean;
  setUniform: (v: boolean) => void;
  patch: (id: string, c: Partial<Doc>) => void;
  applyAll: (c: Partial<Doc>) => void;
  pageTotal: number;
  amount: number;
  selectedService: Service;
  setStep: (n: number) => void;
  setEditor: (id: string | null) => void;
  pricing: PricingLike;
}) {
  const minimumCopies = Math.max(
    1,
    Math.floor(Number(pricing.minimumCopies) || 1),
  );
  return (
    <>
      <TopBar
        title="Print options"
        tag={selectedService.name}
        back={() => setStep(1)}
        step={2}
      />
      <div className="mx-auto max-w-3xl px-4 pt-5">
        <div className="mb-3 flex items-center justify-between">
          <b>Documents to Print ({docs.length})</b>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs">
            {pageTotal} Total Pages
          </span>
        </div>
        {docs.map((d) => (
          <article
            key={d.id}
            className="mb-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-3">
                <DocThumb doc={d} />
                <div className="min-w-0">
                  <b className="block truncate text-sm">{d.file.name}</b>
                  <small className="text-slate-500">
                    {(d.file.size / 1024).toFixed(1)} KB · {d.pages} page(s)
                  </small>
                </div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                onClick={() => patch(d.id, { colour: "bw" })}
                className={pill(d.colour === "bw")}
              >
                B&W
              </button>
              <button
                onClick={() => patch(d.id, { colour: "colour" })}
                className={pill(d.colour === "colour")}
              >
                Colour
              </button>
              <button
                onClick={() => patch(d.id, { sides: "single" })}
                className={pill(d.sides === "single")}
              >
                1 side
              </button>
              <button
                onClick={() => patch(d.id, { sides: "double" })}
                className={pill(d.sides === "double")}
              >
                2 sides
              </button>
            </div>
            <div className="mt-3 flex items-center justify-between">
              <small className="font-bold text-slate-500">COPIES</small>
              <div className="flex items-center gap-4 rounded-xl border p-2">
                <button
                  onClick={() =>
                    patch(d.id, {
                      copies: Math.max(minimumCopies, d.copies - 1),
                    })
                  }
                >
                  −
                </button>
                <b>{d.copies}</b>
                <button
                  onClick={() =>
                    patch(d.id, { copies: Math.min(100, d.copies + 1) })
                  }
                >
                  +
                </button>
              </div>
            </div>
            {d.pages > 1 && (
              <div className="mt-3">
                <small className="font-bold text-slate-500">
                  ഏതൊക്കെ page? · Pages ({d.selected.length} of {d.pages}{" "}
                  selected)
                </small>
                <div className="mt-1 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
                  {(
                    [
                      ["all", "All pages"],
                      ["odd", "Odd"],
                      ["even", "Even"],
                      ["custom", "Custom"],
                    ] as [PageSelectionMode, string][]
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      onClick={() =>
                        patch(d.id, {
                          pageMode: mode,
                          selected: selectPages(mode, d.pages, d.pageRange),
                        })
                      }
                      className={pill((d.pageMode || "all") === mode)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {d.pageMode === "custom" && (
                  <input
                    value={d.pageRange || ""}
                    onChange={(e) =>
                      patch(d.id, {
                        pageRange: e.target.value,
                        selected: selectPages(
                          "custom",
                          d.pages,
                          e.target.value,
                        ),
                      })
                    }
                    placeholder="ഉദാ: 1-3, 5, 8-10"
                    inputMode="numeric"
                    className="mt-2 w-full rounded-lg border p-2 text-sm"
                  />
                )}
              </div>
            )}
            <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                onClick={() => patch(d.id, { fitToPage: true })}
                className={pill(d.fitToPage !== false)}
              >
                Fit to page
              </button>
              <button
                onClick={() => patch(d.id, { fitToPage: false })}
                className={pill(d.fitToPage === false)}
              >
                Actual size
              </button>
            </div>
            {d.file.type.startsWith("image/") && (
              <button
                onClick={() => setEditor(d.id)}
                className="mt-3 rounded-xl border border-violet-300 bg-violet-50 px-3 py-2 text-xs font-bold"
              >
                <Crop size={14} className="mr-1 inline" /> Auto crop / Edit
                photo{d.autoCropped ? " ✓" : ""}
              </button>
            )}
          </article>
        ))}
        {uniform && (
          <div className="rounded-2xl border bg-white p-4">
            <b>Uniform settings</b>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                className={pill(false)}
                onClick={() => applyAll({ colour: "bw" })}
              >
                B&W all
              </button>
              <button
                className={pill(false)}
                onClick={() => applyAll({ colour: "colour" })}
              >
                Colour all
              </button>
            </div>
          </div>
        )}
        <div className="mb-2 mt-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
          <button onClick={() => setUniform(false)} className={pill(!uniform)}>
            Per file
          </button>
          <button onClick={() => setUniform(true)} className={pill(uniform)}>
            Uniform
          </button>
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-white p-3">
        <div className="mx-auto max-w-3xl">
          <button
            onClick={() => setStep(4)}
            className="w-full rounded-xl bg-violet-600 p-3 font-black text-white"
          >
            Order കാണൂ · ₹{amount.toFixed(2)}{" "}
            <ArrowRight className="ml-1 inline" size={17} />
          </button>
        </div>
      </div>
    </>
  );
}

function MiniSheetLayout({
  docs,
  order,
  setOrder,
  sheetFit,
  setSheetFit,
  sizeKey,
  setSizeKey,
  emptyMode,
  setEmptyMode,
  sheetIndex,
  setSheetIndex,
  swapPick,
  setSwapPick,
  setStep,
  setDocs,
  rotateDoc,
  galleryRef,
  miniCopies,
  setMiniCopies,
  cutLines,
  setCutLines,
  amount,
  sheetPrice,
}: {
  docs: Doc[];
  order: string[];
  setOrder: React.Dispatch<React.SetStateAction<string[]>>;
  sheetFit: "fit" | "fill";
  setSheetFit: (v: "fit" | "fill") => void;
  sizeKey: string;
  setSizeKey: (v: string) => void;
  emptyMode: "blank" | "repeat";
  setEmptyMode: (v: "blank" | "repeat") => void;
  sheetIndex: number;
  setSheetIndex: (n: number) => void;
  swapPick: string | null;
  setSwapPick: (id: string | null) => void;
  setStep: (n: number) => void;
  setDocs: React.Dispatch<React.SetStateAction<Doc[]>>;
  rotateDoc: (id: string, direction?: 1 | -1) => void;
  galleryRef: React.RefObject<HTMLInputElement | null>;
  miniCopies: number;
  setMiniCopies: (n: number) => void;
  cutLines: boolean;
  setCutLines: (v: boolean) => void;
  amount: number;
  sheetPrice: number;
}) {
  const replaceRef = useRef<HTMLInputElement>(null);
  const [replaceId, setReplaceId] = useState<string | null>(null);
  const per = miniPerSheet(sizeKey);
  const sheets = Math.max(1, Math.ceil(docs.length / per));
  const ordered = order
    .map((id) => docs.find((d) => d.id === id))
    .filter((d): d is Doc => !!d);
  const start = sheetIndex * per;
  let cells = ordered.slice(start, start + per);
  const emptyCount = Math.max(0, per - cells.length);
  if (emptyCount > 0 && emptyMode === "repeat" && ordered.length > 0) {
    const fill: Doc[] = [];
    for (let i = 0; i < emptyCount; i++) fill.push(ordered[i % ordered.length]);
    cells = [...cells, ...fill];
  }
  function swapClick(id: string) {
    if (swapPick === null) {
      setSwapPick(id);
      return;
    }
    if (swapPick === id) {
      setSwapPick(null);
      return;
    }
    setOrder((v) => {
      const a = v.indexOf(swapPick),
        b = v.indexOf(id);
      if (a < 0 || b < 0) return v;
      const n = [...v];
      [n[a], n[b]] = [n[b], n[a]];
      return n;
    });
    setSwapPick(null);
  }
  return (
    <>
      <TopBar
        title="Mini Print / Collage"
        tag={docs.length + " photo(s)"}
        back={() => setStep(1)}
      />
      <div className="mx-auto max-w-3xl px-4 pt-5">
        <div className="ps-pop relative mx-auto mb-4 aspect-[210/297] w-full max-w-[300px] rounded border border-slate-300 bg-white shadow-md">
          {miniSheetSlots(sizeKey, 1).map((slot, i) => (
            <div
              key={i}
              className={
                "absolute overflow-hidden rounded-sm " +
                (cells[i]
                  ? cutLines
                    ? "border border-dashed border-slate-400"
                    : ""
                  : "border border-dashed border-slate-300 bg-slate-50")
              }
              style={{
                left: `${(slot.x / 210) * 100}%`,
                top: `${(slot.y / 297) * 100}%`,
                width: `${(slot.w / 210) * 100}%`,
                height: `${(slot.h / 297) * 100}%`,
              }}
            >
              <span className="absolute left-1 top-1 z-10 rounded-full bg-white/90 px-1.5 text-[10px] font-black text-violet-900">
                {i + 1}
              </span>
              {cells[i] && (
                <img
                  src={URL.createObjectURL(cells[i].file)}
                  alt=""
                  className="h-full w-full"
                  style={{
                    objectFit: sheetFit === "fill" ? "cover" : "contain",
                    transform: "rotate(" + cells[i].rotate + "deg)",
                  }}
                />
              )}
            </div>
          ))}
        </div>
        <p className="mb-3 text-center text-xs font-bold text-slate-600">
          A4 sheet · {per} photo/sheet · ₹{sheetPrice.toFixed(0)}/sheet ·
          കാണുന്നതുതന്നെ print വരും
        </p>
        <div className="mb-4 rounded-2xl border border-violet-100 bg-white p-3">
          <b className="text-sm">
            Upload ചെയ്ത photo-കൾ · {ordered.length}
          </b>
          <p className="text-xs text-slate-500">
            രണ്ട് photo തൊട്ടാൽ സ്ഥാനം മാറും (1↔2) · ഓരോന്നും വെവ്വേറെ
            ഇടത്തോട്ടും വലത്തോട്ടും rotate ചെയ്യാം
          </p>
          <input
            ref={replaceRef}
            hidden
            type="file"
            accept="image/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file && replaceId) {
                setDocs((v) =>
                  v.map((d) =>
                    d.id === replaceId ? { ...d, file, rotate: 0 } : d,
                  ),
                );
              }
              setReplaceId(null);
              e.target.value = "";
            }}
          />
          <div className="mt-3 flex gap-3 overflow-x-auto pb-2">

            {ordered.map((d, i) => (
              <div
                key={d.id}
                className="flex shrink-0 flex-col items-center gap-1"
                draggable
                onDragStart={(e) =>
                  e.dataTransfer.setData("text/plain", d.id)
                }
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const fromId = e.dataTransfer.getData("text/plain");
                  if (!fromId || fromId === d.id) return;
                  setOrder((v) => {
                    const from = v.indexOf(fromId);
                    const to = v.indexOf(d.id);
                    if (from < 0 || to < 0) return v;
                    const next = [...v];
                    const [moved] = next.splice(from, 1);
                    next.splice(to, 0, moved);
                    return next;
                  });
                }}
              >
                <button
                  onClick={() => swapClick(d.id)}
                  className={
                    "relative h-16 w-14 overflow-hidden rounded-lg border-2 " +
                    (swapPick === d.id
                      ? "border-violet-500"
                      : "border-transparent")
                  }
                >
                  <img
                    src={URL.createObjectURL(d.file)}
                    alt=""
                    className="h-full w-full object-cover"
                    style={{ transform: "rotate(" + d.rotate + "deg)" }}
                  />
                  <span className="absolute left-0.5 top-0.5 rounded-full bg-white/90 px-1.5 text-[10px] font-black">
                    {i + 1}
                  </span>
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setDocs((v) => v.filter((x) => x.id !== d.id));
                    }}
                    className="absolute right-0.5 top-0.5 rounded-full bg-rose-500 p-0.5 text-white"
                  >
                    <Trash2 size={10} />
                  </span>
                </button>
                <div className="flex gap-1">
                  <button
                    onClick={() => rotateDoc(d.id, -1)}
                    className="rounded-full bg-violet-100 p-1.5 text-violet-800"
                    aria-label={`Rotate photo ${i + 1} left`}
                    title="Rotate left · ഇടത്തോട്ട്"
                  >
                    <RotateCcw size={13} />
                  </button>
                  <button
                    onClick={() => rotateDoc(d.id, 1)}
                    className="rounded-full bg-violet-100 p-1.5 text-violet-800"
                    aria-label={`Rotate photo ${i + 1} right`}
                    title="Rotate right · വലത്തോട്ട്"
                  >
                    <RotateCw size={13} />
                  </button>
                  <button
                    onClick={() => {
                      setReplaceId(d.id);
                      replaceRef.current?.click();
                    }}
                    className="rounded-full bg-slate-100 p-1.5 text-slate-600"
                    aria-label={`Replace photo ${i + 1}`}
                    title="Replace · മാറ്റൂ"
                  >
                    <ImageIcon size={13} />
                  </button>
                  <button
                    onClick={() =>
                      setDocs((v) => v.filter((x) => x.id !== d.id))
                    }
                    className="rounded-full bg-rose-100 p-1.5 text-rose-600"
                    aria-label={`Delete photo ${i + 1}`}
                    title="Delete · നീക്കൂ"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
            <button
              onClick={() => galleryRef.current?.click()}
              className="flex h-16 w-14 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-violet-300 bg-violet-50 text-violet-800"
              aria-label="Add more photos"
            >
              <span className="text-2xl font-black leading-none">+</span>
              <span className="text-[10px] font-bold">ചേർക്കൂ</span>
            </button>
          </div>
        </div>
        {sheets > 1 && (
          <div className="mb-3 flex items-center justify-center gap-3 text-sm font-bold">
            <button
              disabled={sheetIndex === 0}
              onClick={() => setSheetIndex(sheetIndex - 1)}
              className="rounded-full border px-3 py-1 disabled:opacity-30"
            >
              ◀
            </button>
            <span>
              Sheet {sheetIndex + 1} of {sheets}
            </span>
            <button
              disabled={sheetIndex === sheets - 1}
              onClick={() => setSheetIndex(sheetIndex + 1)}
              className="rounded-full border px-3 py-1 disabled:opacity-30"
            >
              ▶
            </button>
          </div>
        )}
        <div className="rounded-2xl border bg-white p-4">
          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => setSheetFit("fit")}
              className={pill(sheetFit === "fit")}
            >
              <Eye size={14} className="mr-1 inline" />
              Fit<small className="block font-normal">Full photo</small>
            </button>
            <button
              onClick={() => setSheetFit("fill")}
              className={pill(sheetFit === "fill")}
            >
              <Grid3X3 size={14} className="mr-1 inline" />
              Fill<small className="block font-normal">Gap ഇല്ലാതെ</small>
            </button>
            <button
              onClick={() => setCutLines(!cutLines)}
              className={pill(cutLines)}
            >
              Cut lines
              <small className="block font-normal">
                {cutLines ? "On" : "Off"}
              </small>
            </button>
          </div>
          <div className="mt-4 flex items-center justify-between">
            <b className="text-sm">Photo size · വലുപ്പം</b>
            <span className="text-xs text-slate-500">
              {per} box/sheet · ഓരോന്നും {miniBoxLabel(sizeKey)}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {SIZE_OPTIONS.map(([v, l]) => (
              <button
                key={v}
                onClick={() => {
                  setSizeKey(v);
                  setSheetIndex(0);
                }}
                className={pill(sizeKey === v)}
              >
                {l}
                <small className="block font-normal">
                  {miniBoxLabel(v)}
                </small>
              </button>
            ))}
          </div>
          {emptyCount > 0 && sheetIndex === sheets - 1 && (
            <>
              <p className="mt-3 text-xs font-bold text-slate-500">
                {emptyCount} empty box{emptyCount > 1 ? "es" : ""}
              </p>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <button
                  onClick={() => setEmptyMode("blank")}
                  className={pill(emptyMode === "blank")}
                >
                  Blank ആയി വിടൂ
                </button>
                <button
                  onClick={() => setEmptyMode("repeat")}
                  className={pill(emptyMode === "repeat")}
                >
                  Photo repeat ചെയ്യൂ
                </button>
              </div>
            </>
          )}
          <div className="mt-4 flex items-center justify-between">
            <b className="text-sm">എത്ര set? · Copies</b>
            <div className="flex items-center gap-4 rounded-xl border p-2">
              <button
                onClick={() => setMiniCopies(Math.max(1, miniCopies - 1))}
                aria-label="Less sets"
              >
                −
              </button>
              <b>{miniCopies}</b>
              <button
                onClick={() => setMiniCopies(Math.min(100, miniCopies + 1))}
                aria-label="More sets"
              >
                +
              </button>
            </div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            onClick={() => galleryRef.current?.click()}
            className="rounded-xl border p-3 text-sm font-bold"
          >
            + Photo ചേർക്കൂ
          </button>
          <button
            onClick={() => setStep(4)}
            className="rounded-xl bg-violet-600 p-3 text-sm font-black text-white"
          >
            തുടരൂ · ₹{amount.toFixed(2)} <ArrowRight className="ml-1 inline" size={16} />
          </button>
        </div>
      </div>
    </>
  );
}

function useObjectUrl(file?: File) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

/** True A4 portrait sheet preview: slot geometry is the same maths the
    composed 300dpi print image uses, scaled to the screen width. */
function IdSheetPreview({
  docs,
  layout,
  size,
  colour,
  onPick,
}: {
  docs: Doc[];
  layout: IdLayout;
  size: IdSize;
  colour: "bw" | "colour";
  onPick?: (side: CardSide) => void;
}) {
  const front = docs.find((d) => d.cardSide === "front");
  const back = docs.find((d) => d.cardSide === "back");
  const frontUrl = useObjectUrl(front?.file);
  const backUrl = useObjectUrl(back?.file);
  const hasBack = !!back;
  // Preview slots in mm, positioned as % of the A4 sheet.
  const slots = idSheetSlots(layout, size, hasBack, 1);
  const displaySlots = hasBack
    ? slots
    : [
        ...slots,
        // Ghost back slot so customers see where Back will go.
        ...(layout === "side-by-side"
          ? idSheetSlots(layout, size, true, 1).filter((x) => x.side === "back")
          : []),
      ];
  return (
    <div className="ps-pop mx-auto w-full max-w-[420px] rounded-md border border-slate-300 bg-white shadow-md">
      <div className="relative w-full" style={{ aspectRatio: "210 / 297" }}>
        {displaySlots.map((slot) => {
          const isFront = slot.side === "front";
          const url = isFront ? frontUrl : backUrl;
          const filled = isFront ? !!front : !!back;
          return (
            <button
              key={slot.side}
              type="button"
              disabled={!onPick}
              onClick={() => onPick?.(slot.side)}
              className={
                "absolute overflow-hidden rounded-[4%] text-center " +
                (filled
                  ? "border border-slate-300"
                  : "border-2 border-dashed border-violet-300 bg-violet-50/60")
              }
              style={{
                left: `${(slot.x / 210) * 100}%`,
                top: `${(slot.y / 297) * 100}%`,
                width: `${(slot.w / 210) * 100}%`,
                height: `${(slot.h / 297) * 100}%`,
              }}
            >
              {filled && url ? (
                <img
                  src={url}
                  alt={slot.side}
                  className="h-full w-full object-cover"
                  style={{
                    filter: colour === "bw" ? "grayscale(1)" : undefined,
                  }}
                />
              ) : (
                <span className="flex h-full flex-col items-center justify-center gap-1 text-violet-700">
                  <Camera size={18} />
                  <b className="text-xs">{isFront ? "Front" : "Back"}</b>
                  <small className="text-[10px]">
                    {isFront ? "മുൻവശം ചേർക്കൂ" : "പിൻവശം (optional)"}
                  </small>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PvcPreview({
  docs,
  shape,
}: {
  docs: Doc[];
  shape: "sideways" | "upright";
}) {
  const [side, setSide] = useState<CardSide>("front");
  const front = docs.find((d) => d.cardSide === "front");
  const back = docs.find((d) => d.cardSide === "back");
  const doc = side === "back" && back ? back : front;
  const url = useObjectUrl(doc?.file);
  return (
    <div className="text-center">
      <div
        className="mx-auto overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow"
        style={
          shape === "upright"
            ? { width: 190, height: 300 }
            : { width: 300, maxWidth: "100%", height: 190 }
        }
      >
        {url && (
          <img src={url} alt={side} className="h-full w-full object-cover" />
        )}
      </div>
      <p className="mt-2 text-xs font-bold text-slate-500">
        ATM card size · {side === "front" ? "Front" : "Back"} ·{" "}
        {shape === "upright" ? "Upright" : "Sideways"}
      </p>
      {back && (
        <button
          onClick={() => setSide(side === "front" ? "back" : "front")}
          className="mt-2 rounded-xl border border-violet-200 px-4 py-2 text-sm font-bold text-violet-800"
        >
          <RotateCw size={14} className="mr-1 inline" />
          {side === "front" ? "Back കാണൂ" : "Front കാണൂ"}
        </button>
      )}
    </div>
  );
}

function MiniSheetPreview({
  docs,
  sizeKey,
  sheetFit,
  emptyMode,
  cutLines,
}: {
  docs: Doc[];
  sizeKey: string;
  sheetFit: "fit" | "fill";
  emptyMode: "blank" | "repeat";
  cutLines: boolean;
}) {
  const per = miniPerSheet(sizeKey);
  let cells = docs.slice(0, per);
  if (cells.length < per && emptyMode === "repeat" && docs.length) {
    const fill: Doc[] = [];
    for (let i = 0; i < per - cells.length; i++) fill.push(docs[i % docs.length]);
    cells = [...cells, ...fill];
  }
  return (
    <div>
      <b className="text-sm">Mini Print / Collage sheet</b>
      <div className="ps-pop relative mx-auto mt-3 aspect-[210/297] w-full max-w-[280px] rounded border border-slate-300 bg-white shadow-sm">
        {miniSheetSlots(sizeKey, 1).map((slot, i) => (
          <MiniCell key={i} doc={cells[i]} slot={slot} sheetFit={sheetFit} cutLines={cutLines} />
        ))}
      </div>
    </div>
  );
}
function MiniCell({
  doc,
  slot,
  sheetFit,
  cutLines,
}: {
  doc?: Doc;
  slot: { x: number; y: number; w: number; h: number };
  sheetFit: "fit" | "fill";
  cutLines: boolean;
}) {
  const url = useObjectUrl(doc?.file);
  return (
    <div
      className={
        "absolute overflow-hidden bg-slate-50 " +
        (cutLines ? "border border-dashed border-slate-400" : "")
      }
      style={{
        left: `${(slot.x / 210) * 100}%`,
        top: `${(slot.y / 297) * 100}%`,
        width: `${(slot.w / 210) * 100}%`,
        height: `${(slot.h / 297) * 100}%`,
      }}
    >
      {doc && url && (
        <img
          src={url}
          alt=""
          className="h-full w-full"
          style={{
            objectFit: sheetFit === "fill" ? "cover" : "contain",
            transform: "rotate(" + doc.rotate + "deg)",
          }}
        />
      )}
    </div>
  );
}
function PassportSheetPreview({ doc, pack }: { doc?: Doc; pack: "4" | "8" }) {
  const count = Number(pack);
  const url = useObjectUrl(doc?.file);
  const slots = passportSheetSlots(count, 1);
  return (
    <div>
      <b className="text-sm">Passport photo sheet</b>
      <p className="mt-1 text-xs text-slate-600">
        6×4 inch sheet · 31×41mm photos · Set of {pack}
      </p>
      <div
        className="ps-pop relative mx-auto mt-3 w-full max-w-md rounded border border-slate-300 bg-white shadow-sm"
        style={{ aspectRatio: "152.4 / 101.6" }}
      >
        {slots.map((slot, i) => (
          <div
            key={i}
            className="absolute overflow-hidden border border-slate-300"
            style={{
              left: `${(slot.x / PASSPORT_SHEET_W_MM) * 100}%`,
              top: `${(slot.y / PASSPORT_SHEET_H_MM) * 100}%`,
              width: `${(slot.w / PASSPORT_SHEET_W_MM) * 100}%`,
              height: `${(slot.h / PASSPORT_SHEET_H_MM) * 100}%`,
            }}
          >
            {url && (
              <img src={url} alt="" className="h-full w-full object-cover" />
            )}
          </div>
        ))}
      </div>
      <p className="mt-2 text-center text-xs font-bold text-slate-500">
        {pack === "4"
          ? "4 photo ഒരു വശത്ത് — മറുവശം blank, അടുത്ത print-ന് ഉപയോഗിക്കാം"
          : "8 photo sheet മുഴുവൻ — കാണുന്നതുതന്നെ print വരും"}
      </p>
    </div>
  );
}

function serviceLabel(id: string, fallback: string) {
  const labels: Record<string, string> = {
    a4: "A4 Print",
    passport: "Passport Photo",
    pvc: "PVC ID Card",
    idcopy: "ID Card Copy",
    mini: "Mini Print / Collage",
  };
  return labels[id] || fallback;
}
function servicePriceLabel(s: Service, pricing: PricingLike) {
  if (s.id === "idcopy")
    return `B&W ₹${idSheetRate(pricing, "bw")} · Colour ₹${idSheetRate(pricing, "colour")}/sheet`;
  return `₹${Number(s.price).toFixed(Number(s.price) % 1 ? 2 : 0)}/${s.unit || "page"}`;
}
function ServiceIcon({ id }: { id: string }) {
  const cls = "text-violet-700";
  if (id === "passport") return <Camera size={25} className={cls} />;
  if (id === "pvc") return <CreditCardIcon />;
  if (id === "idcopy") return <IdCardIcon />;
  if (id === "mini") return <Grid3X3 size={25} className={cls} />;
  return <FileText size={25} className={cls} />;
}
function CreditCardIcon() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="text-violet-700"
      aria-hidden
    >
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <line x1="2" y1="10" x2="22" y2="10" />
    </svg>
  );
}
function IdCardIcon() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="text-violet-700"
      aria-hidden
    >
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <circle cx="8" cy="10" r="2" />
      <path d="M5 17c.6-1.6 1.7-2.4 3-2.4S10.4 15.4 11 17" />
      <line x1="14" y1="9" x2="19" y2="9" />
      <line x1="14" y1="13" x2="19" y2="13" />
    </svg>
  );
}
function StepDots({ current, total }: { current: number; total: number }) {
  return (
    <div
      className="flex items-center gap-1.5"
      aria-label={`Step ${current} of ${total}`}
    >
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={
            "h-2 rounded-full transition-all " +
            (i + 1 === current
              ? "w-6 bg-violet-600"
              : i + 1 < current
                ? "w-2 bg-violet-300"
                : "w-2 bg-slate-200")
          }
        />
      ))}
    </div>
  );
}
function pill(active: boolean) {
  return (
    "rounded-xl px-3 py-2 text-sm font-extrabold " +
    (active
      ? "border border-violet-500 bg-violet-50 text-violet-950"
      : "border border-transparent bg-slate-100 text-slate-500")
  );
}
function TopBar({
  title,
  tag,
  back,
  step,
  totalSteps = 3,
}: {
  title: string;
  tag: string;
  back: () => void;
  step?: number;
  totalSteps?: number;
}) {
  return (
    <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-violet-100 bg-white/95 px-4 py-3 backdrop-blur">
      <button
        onClick={back}
        className="shrink-0 rounded-full bg-violet-50 px-3 py-2 text-sm font-bold text-violet-900"
      >
        <ArrowLeft className="mr-1 inline" size={16} />
        പിന്നോട്ട്
      </button>
      <div className="min-w-0 text-center">
        <b className="block truncate text-sm">
          {title}{" "}
          <span className="rounded-full bg-violet-50 px-2 py-1 text-xs text-violet-800">
            {tag}
          </span>
        </b>
        {step ? (
          <div className="mt-1 flex justify-center">
            <StepDots current={step} total={totalSteps} />
          </div>
        ) : null}
      </div>
      <img
        src="/akshaya-pookiparamb-logo-violet.svg"
        alt="AKSHAYA POOKIPARAMB"
        className="h-9 w-9 shrink-0 object-contain"
      />
    </header>
  );
}
function Pick({
  title,
  sub,
  icon,
  onClick,
}: {
  title: string;
  sub: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-3 rounded-2xl border border-slate-200 p-3 text-left shadow-sm"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-700">
        {icon}
      </span>
      <span>
        <b className="block text-sm">{title}</b>
        <small className="text-xs text-slate-500">{sub}</small>
      </span>
    </button>
  );
}
function DocThumb({ doc, wide = false }: { doc: Doc; wide?: boolean }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(doc.file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [doc.file]);
  if (!url)
    return <div className="h-20 w-16 animate-pulse rounded-lg bg-slate-100" />;
  return doc.file.type === "application/pdf" ? (
    <iframe
      title={doc.file.name}
      src={url + "#page=1&toolbar=0&navpanes=0&view=FitH"}
      className="h-20 w-16 shrink-0 rounded-lg bg-slate-100"
    />
  ) : (
    <img
      src={url}
      alt={doc.file.name}
      className={
        (wide ? "h-24 w-full" : "h-20 w-16 shrink-0") +
        " rounded-lg object-cover bg-slate-100"
      }
      style={{ transform: "rotate(" + doc.rotate + "deg)" }}
    />
  );
}

function PhotoEditor({
  doc,
  close,
  skip,
  save,
}: {
  doc: Doc;
  close: () => void;
  skip: () => void;
  save: (v: Partial<Doc>) => void;
}) {
  type P = { x: number; y: number };
  const FILTERS = [
    ["auto", "Auto"],
    ["clean-colour", "Clean Color"],
    ["clean-grey", "Clean Grey"],
    ["crisp-bw", "Crisp B&W"],
    ["photo", "Photo"],
    ["original", "Original"],
  ] as const;
  const [corners, setCorners] = useState<P[]>([
    { x: 5, y: 5 },
    { x: 95, y: 5 },
    { x: 95, y: 95 },
    { x: 5, y: 95 },
  ]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [src, setSrc] = useState(""),
    [dims, setDims] = useState({ w: 0, h: 0 }),
    [active, setActive] = useState<number | null>(null),
    [turns, setTurns] = useState(0),
    [filter, setFilter] = useState<string>(doc.filter || "auto"),
    [detected, setDetected] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const isCard = !!doc.cardSide;

  useEffect(() => {
    const u = URL.createObjectURL(doc.file);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [doc.file]);

  const runAutoDetect = React.useCallback(async (url: string) => {
    try {
      const img = await loadImageEl(url);
      const small = imageToCanvas(img, 640);
      const rgba = canvasToRgba(small);
      const found = detectDocumentCorners(rgba.data, small.width, small.height);
      if (found) {
        setCorners(
          found.corners.map((c) => ({
            x: (c.x / small.width) * 100,
            y: (c.y / small.height) * 100,
          })),
        );
        setDetected(true);
      }
    } catch {
      /* manual corners remain */
    }
  }, []);

  useEffect(() => {
    if (src) void runAutoDetect(src);
  }, [src, runAutoDetect]);

  function point(e: React.PointerEvent) {
    if (active === null || !frame.current) return;
    const r = frame.current.getBoundingClientRect(),
      x = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)),
      y = Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100));
    if (active < 4) {
      setCorners((v) => v.map((p, i) => (i === active ? { x, y } : p)));
    } else {
      // Edge midpoint handle (like Document Auto Crop / reference demo):
      // dragging an edge moves both of its corners together.
      const edge = active - 4;
      setCorners((v) => {
        const a = v[edge];
        const b = v[(edge + 1) % 4];
        const dx = x - (a.x + b.x) / 2;
        const dy = y - (a.y + b.y) / 2;
        return v.map((p, i) =>
          i === edge || i === (edge + 1) % 4
            ? {
                x: Math.max(0, Math.min(100, p.x + dx)),
                y: Math.max(0, Math.min(100, p.y + dy)),
              }
            : p,
        );
      });
    }
  }

  async function applyFilterToCanvas(
    canvas: HTMLCanvasElement,
  ): Promise<HTMLCanvasElement> {
    if (filter === "original") return canvas;
    const rgba = canvasToRgba(canvas);
    if (filter === "auto" || filter === "clean-colour") {
      autoColourRgba(rgba.data, rgba.width, rgba.height, "normal");
    } else if (filter === "photo") {
      autoColourRgba(rgba.data, rgba.width, rgba.height, "light");
    } else if (filter === "clean-grey") {
      autoColourRgba(rgba.data, rgba.width, rgba.height, "normal");
      for (let i = 0; i < rgba.data.length; i += 4) {
        const g =
          0.299 * rgba.data[i] +
          0.587 * rgba.data[i + 1] +
          0.114 * rgba.data[i + 2];
        rgba.data[i] = rgba.data[i + 1] = rgba.data[i + 2] = g;
      }
    } else if (filter === "crisp-bw") {
      enhanceRgba(rgba.data, "xerox");
    }
    return rgbaToCanvas(rgba);
  }

  async function applyCrop(fullPhoto = false) {
    if (!src || !dims.w) return;
    setBusy(true);
    setError("");
    try {
      const image = await loadImageEl(src);
      // Rotate first (90° steps), capped for phone performance.
      const base = imageToCanvas(image, 2000);
      let source = base;
      if (turns % 4 !== 0) {
        const rotated = document.createElement("canvas");
        const swap = turns % 2 !== 0;
        rotated.width = swap ? base.height : base.width;
        rotated.height = swap ? base.width : base.height;
        const rctx = rotated.getContext("2d");
        if (!rctx) throw new Error("Editor unavailable.");
        rctx.translate(rotated.width / 2, rotated.height / 2);
        rctx.rotate((turns * Math.PI) / 2);
        rctx.drawImage(base, -base.width / 2, -base.height / 2);
        source = rotated;
      }
      let out: HTMLCanvasElement;
      if (fullPhoto) {
        out = source;
      } else {
        const w = source.width;
        const h = source.height;
        const pts = corners.map((p) => ({
          x: (p.x * w) / 100,
          y: (p.y * h) / 100,
        }));
        // Card sides are aspect-locked to the standard card ratio so the
        // sheet slot is filled exactly, with no distortion.
        let outW: number;
        let outH: number;
        if (isCard) {
          outW = 1012; // 85.6mm @300dpi
          outH = 638; // 54mm @300dpi
          const upright =
            Math.abs(pts[1].x - pts[0].x) < Math.abs(pts[3].y - pts[0].y);
          if (upright) [outW, outH] = [outH, outW];
        } else {
          outW = Math.max(
            50,
            Math.round(
              (Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) +
                Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y)) /
                2,
            ),
          );
          outH = Math.max(
            50,
            Math.round(
              (Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y) +
                Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y)) /
                2,
            ),
          );
        }
        const warped = warpPerspective(canvasToRgba(source), pts, outW, outH);
        if (!warped)
          throw new Error("Corner-കൾ ശരിയാക്കൂ. (Adjust the corners.)");
        out = rgbaToCanvas(warped);
      }
      out = await applyFilterToCanvas(out);
      const blob = await new Promise<Blob>((res, rej) =>
        out.toBlob(
          (b) => (b ? res(b) : rej(new Error("Save failed."))),
          "image/jpeg",
          0.92,
        ),
      );
      save({
        file: new File([blob], doc.file.name.replace(/\.[^.]+$/, "") + ".jpg", {
          type: "image/jpeg",
          lastModified: Date.now(),
        }),
        rotate: 0,
        filter,
        autoCropped: true,
        cropChecked: true,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Photo ശരിയാക്കാൻ കഴിഞ്ഞില്ല.");
      setBusy(false);
    }
  }

  const baseAspect = dims.w && dims.h ? dims.w / dims.h : 4 / 3;
  const aspect = turns % 2 !== 0 ? 1 / baseAspect : baseAspect;
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100">
      <header className="bg-white p-4 text-center font-black">
        {isCard
          ? `${doc.cardSide === "front" ? "Front" : "Back"} · Crop ശരിയാക്കൂ`
          : "Photo ശരിയാക്കൂ"}
        <p className="mt-1 text-xs font-semibold text-slate-500">
          {detected
            ? `${isCard ? "Card" : "രേഖ"}-യുടെ അരികുകൾ automatic ആയി കണ്ടെത്തി ✓ Corner വലിച്ച് ശരിയാക്കാം`
            : `Corner-കൾ ${isCard ? "card" : "രേഖ"}-യുടെ മൂലകളിലേക്ക് വലിക്കൂ`}
        </p>
      </header>
      <div className="flex min-h-0 flex-1 items-center justify-center bg-slate-900 p-3">
        <div
          ref={frame}
          className="relative touch-none overflow-hidden"
          style={{
            aspectRatio: `${aspect}`,
            width: `min(100%, calc((100dvh - 340px) * ${aspect}))`,
            maxWidth: 640,
          }}
          onPointerMove={point}
          onPointerUp={() => setActive(null)}
          onPointerCancel={() => setActive(null)}
        >
          <img
            src={src}
            alt="Crop preview"
            onLoad={(e) =>
              setDims({
                w: e.currentTarget.naturalWidth,
                h: e.currentTarget.naturalHeight,
              })
            }
            className="absolute object-cover"
            style={turns % 2 !== 0
              ? { width: `${baseAspect * 100}%`, height: `${100 / baseAspect}%`, left: `${(1 - baseAspect) * 50}%`, top: `${(1 - 1 / baseAspect) * 50}%`, transform: `rotate(${turns * 90}deg)` }
              : { inset: 0, width: "100%", height: "100%", transform: `rotate(${turns * 90}deg)` }}
          />
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <polygon
              points={corners.map((p) => p.x + "," + p.y).join(" ")}
              fill="rgba(124,58,237,.18)"
              stroke="#facc15"
              strokeWidth="0.7"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {corners.map((p, i) => {
            const next = corners[(i + 1) % 4];
            return (
              <button
                key={"edge-" + i}
                aria-label={"Move edge " + (i + 1)}
                onPointerDown={(e) => {
                  e.preventDefault();
                  setActive(i + 4);
                  (e.currentTarget as HTMLElement).setPointerCapture(
                    e.pointerId,
                  );
                }}
                className="absolute z-10 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-violet-700 bg-yellow-300 shadow"
                style={{
                  left: (p.x + next.x) / 2 + "%",
                  top: (p.y + next.y) / 2 + "%",
                }}
              />
            );
          })}
          {corners.map((p, i) => (
            <button
              key={i}
              aria-label={"Move corner " + (i + 1)}
              onPointerDown={(e) => {
                e.preventDefault();
                setActive(i);
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }}
              className="absolute z-10 h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-violet-700 bg-white/85 shadow"
              style={{ left: p.x + "%", top: p.y + "%" }}
            />
          ))}
        </div>
      </div>
      <div className="space-y-3 rounded-t-3xl bg-white p-4">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map(([value, label]) => (
            <button
              key={value}
              onClick={() => setFilter(value)}
              className={pill(filter === value) + " shrink-0"}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-4 gap-2">
          <button
            onClick={() => src && runAutoDetect(src)}
            className="rounded-xl border p-3 text-xs font-bold"
          >
            Auto edges
          </button>
          <button
            onClick={() => setTurns((t) => (t + 1) % 4)}
            className="rounded-xl border p-3 text-xs font-bold"
          >
            <RotateCw size={14} className="mr-1 inline" />
            Rotate
          </button>
          <button
            onClick={() => applyCrop(true)}
            disabled={busy}
            className="rounded-xl border p-3 text-xs font-bold"
          >
            Full photo
          </button>
          <button
            onClick={() => {
              setCorners([
                { x: 5, y: 5 },
                { x: 95, y: 5 },
                { x: 95, y: 95 },
                { x: 5, y: 95 },
              ]);
              setTurns(0);
              setDetected(false);
            }}
            className="rounded-xl border p-3 text-xs font-bold"
          >
            Reset
          </button>
        </div>
        <button
          disabled={busy || !dims.w}
          onClick={() => applyCrop(false)}
          className="w-full rounded-xl bg-violet-600 p-3 text-sm font-black text-white"
        >
          {busy ? "ശരിയാക്കുന്നു…" : "ശരിയാണ് · Looks good"}
        </button>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <button
          onClick={skip}
          className="w-full text-center text-xs font-bold text-violet-700"
        >
          Skip editing · സെന്ററിൽ ശരിയാക്കും
        </button>
        <button
          onClick={close}
          className="w-full rounded-xl border p-2 text-sm font-bold"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function PassportEditor({
  doc,
  close,
  skip,
  save,
}: {
  doc: Doc;
  close: () => void;
  skip: () => void;
  save: (v: Partial<Doc>) => void;
}) {
  const BACKGROUNDS = [
    ["original", "Keep original", ""],
    ["white", "Official White", "#ffffff"],
    ["blue", "Studio Blue", "#3b82c4"],
    ["grey", "Light Grey", "#e5e7eb"],
    ["cream", "Soft Cream", "#fdf6e3"],
    ["red", "Red", "#dc2626"],
    ["green", "Green", "#16a34a"],
    ["custom", "Custom colour", ""],
  ] as const;
  const [tab, setTab] = useState<"adjust" | "background" | "light" | "name">(
    "adjust",
  );
  const [zoom, setZoom] = useState(1),
    [tilt, setTilt] = useState(0),
    [mirror, setMirror] = useState(false),
    [guide, setGuide] = useState(true),
    [turns, setTurns] = useState(0),
    [pan, setPan] = useState({ x: 0, y: 0 });
  const [brightness, setBrightness] = useState(100),
    [contrast, setContrast] = useState(100),
    [warmth, setWarmth] = useState(0),
    [autoEnhance, setAutoEnhance] = useState(false);
  const [showNameDate, setShowNameDate] = useState(false),
    [name, setName] = useState(""),
    [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [src, setSrc] = useState(""),
    [cutout, setCutout] = useState(""),
    [background, setBackground] = useState("original"),
    [customColour, setCustomColour] = useState("#dbeafe"),
    [bgBusy, setBgBusy] = useState(false),
    [bgError, setBgError] = useState(""),
    [faceMsg, setFaceMsg] = useState(""),
    [busy, setBusy] = useState(false);
  const dragRef = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
    fit: number;
  } | null>(null);

  useEffect(() => {
    const u = URL.createObjectURL(doc.file);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [doc.file]);

  const bgColour =
    background === "custom"
      ? customColour
      : BACKGROUNDS.find(([v]) => v === background)?.[2] || "";
  const displaySrc = background !== "original" && cutout ? cutout : src;
  const cssFilter = `brightness(${brightness + (autoEnhance ? 6 : 0)}%) contrast(${
    contrast + (autoEnhance ? 6 : 0)
  }%) sepia(${Math.max(0, warmth) / 2}%) saturate(${100 + warmth / 2}%)`;
  const transform = `translate(${pan.x}px, ${pan.y}px) rotate(${
    turns * 90 + tilt
  }deg) scale(${zoom}) ${mirror ? "scaleX(-1)" : ""}`;

  async function chooseBackground(value: string) {
    setBackground(value);
    setBgError("");
    if (value === "original" || cutout) return;
    setBgBusy(true);
    try {
      // Same in-browser @imgly model as the staff Passport tool; the
      // photo never leaves this phone. First use downloads the model.
      const { removeBackground } = await import("@imgly/background-removal");
      const currentBlob = await (await fetch(src)).blob();
      const blob = await removeBackground(currentBlob);
      setCutout(URL.createObjectURL(blob));
    } catch {
      setBgError(
        "Background മാറ്റാൻ കഴിഞ്ഞില്ല — internet പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കൂ, അല്ലെങ്കിൽ Keep original തിരഞ്ഞെടുക്കൂ.",
      );
      setBackground("original");
    } finally {
      setBgBusy(false);
    }
  }

  async function faceCentre() {
    if (!src) return;
    setFaceMsg("മുഖം കണ്ടെത്തുന്നു… (Finding your face…)");
    try {
      const found = await detectFaceBox(src);
      if (!found) {
        setFaceMsg("മുഖം കണ്ടെത്താനായില്ല — വലിച്ച്/zoom ചെയ്ത് ശരിയാക്കൂ.");
        return;
      }
      const rect = computeFaceFraming(
        found.box,
        found.imgW,
        found.imgH,
        31 / 41,
      );
      const img = await loadImageEl(src);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(50, Math.round(rect.w));
      canvas.height = Math.max(50, Math.round(rect.h));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas");
      ctx.drawImage(
        img,
        rect.x,
        rect.y,
        rect.w,
        rect.h,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      const blob = await new Promise<Blob | null>((res) =>
        canvas.toBlob(res, "image/jpeg", 0.92),
      );
      if (!blob) throw new Error("canvas");
      setCutout("");
      setBackground("original");
      setSrc(URL.createObjectURL(blob));
      setPan({ x: 0, y: 0 });
      setZoom(1);
      setFaceMsg("മുഖം നടുക്കാക്കി ✓ (Face centred.)");
    } catch {
      setFaceMsg("Face centre ഇപ്പോൾ ലഭ്യമല്ല — വലിച്ച് ശരിയാക്കൂ.");
    }
  }

  async function finish() {
    setBusy(true);
    try {
      const image = await loadImageEl(displaySrc);
      // 31×41mm at 300dpi — the staff Passport tool's size, so the
      // sheet slot is filled exactly. Name/date strip sits inside the
      // bottom of the photo area, exactly as previewed.
      const outW = 366;
      const outH = 484;
      const stripH = showNameDate ? 64 : 0;
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Editor unavailable.");
      ctx.fillStyle = bgColour || "#ffffff";
      ctx.fillRect(0, 0, outW, outH);
      ctx.filter = cssFilter;
      const photoH = outH - stripH;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, outW, photoH);
      ctx.clip();
      ctx.translate(
        outW / 2 + pan.x * (outW / 220),
        photoH / 2 + pan.y * (outH / 291),
      );
      ctx.rotate(((turns * 90 + tilt) * Math.PI) / 180);
      ctx.scale(zoom * (mirror ? -1 : 1), zoom);
      const r = Math.max(
        outW / image.naturalWidth,
        photoH / image.naturalHeight,
      );
      const dw = image.naturalWidth * r;
      const dh = image.naturalHeight * r;
      ctx.drawImage(image, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
      ctx.filter = "none";
      if (showNameDate) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, photoH, outW, stripH);
        ctx.fillStyle = "#111827";
        ctx.textAlign = "center";
        ctx.font = "bold 24px sans-serif";
        ctx.fillText((name || "").slice(0, 40), outW / 2, photoH + 28);
        ctx.font = "18px sans-serif";
        ctx.fillText(date ? "DOP: " + date : "", outW / 2, photoH + 52);
      }
      const blob = await new Promise<Blob>((res, rej) =>
        canvas.toBlob(
          (b) => (b ? res(b) : rej(new Error("Save failed."))),
          "image/jpeg",
          0.92,
        ),
      );
      save({
        file: new File([blob], "passport-photo.jpg", { type: "image/jpeg" }),
        meta: { name, date, showNameDate },
        background,
      });
    } catch {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white">
      <header className="flex items-center justify-between border-b px-4 py-3">
        <button
          onClick={close}
          className="rounded-full bg-slate-100 p-2"
          aria-label="Back"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="text-center">
          <b className="text-sm">Passport photo</b>
          <p className="text-[11px] text-slate-500">
            31 × 41 mm · വലിച്ച് സ്ഥാനം ശരിയാക്കാം
          </p>
        </div>
        <span className="w-8" />
      </header>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto bg-slate-50 p-6">
        <div
          className="relative touch-none overflow-hidden rounded-lg border bg-white shadow"
          style={{ width: 220, height: 291, background: bgColour || "#fff" }}
          onPointerDown={(e) => {
            dragRef.current = {
              x: e.clientX,
              y: e.clientY,
              panX: pan.x,
              panY: pan.y,
              fit: parseFloat(getComputedStyle(document.documentElement).zoom) || 1,
            };
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const drag = dragRef.current;
            if (!drag) return;
            setPan({
              x: Math.max(-120, Math.min(120, drag.panX + (e.clientX - drag.x) / drag.fit)),
              y: Math.max(-120, Math.min(120, drag.panY + (e.clientY - drag.y) / drag.fit)),
            });
          }}
          onPointerUp={() => (dragRef.current = null)}
          onPointerCancel={() => (dragRef.current = null)}
        >
          <div
            className="absolute inset-x-0 top-0 overflow-hidden"
            style={{ height: showNameDate ? 291 - 34 : 291, filter: cssFilter }}
          >
            <img
              src={displaySrc}
              alt="Passport preview"
              draggable={false}
              className="h-full w-full object-cover"
              style={{ transform }}
            />
          </div>
          {bgBusy && (
            <div className="absolute inset-0 grid place-items-center bg-white/70 text-sm font-bold text-violet-900">
              <span>
                <Loader2 className="mr-2 inline animate-spin" size={18} />
                Background മാറ്റുന്നു…
              </span>
            </div>
          )}
          {guide && (
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <ellipse
                cx="50"
                cy="42"
                rx="26"
                ry="30"
                fill="none"
                stroke="#10b981"
                strokeDasharray="3 2"
                strokeWidth="1"
              />
              <line
                x1="5"
                y1="12"
                x2="95"
                y2="12"
                stroke="#f59e0b"
                strokeDasharray="2 2"
                strokeWidth="0.7"
              />
              <line
                x1="5"
                y1="42"
                x2="95"
                y2="42"
                stroke="#3b82f6"
                strokeDasharray="2 2"
                strokeWidth="0.7"
              />
              <line
                x1="50"
                y1="0"
                x2="50"
                y2="100"
                stroke="#94a3b8"
                strokeDasharray="2 3"
                strokeWidth="0.5"
              />
            </svg>
          )}
          {showNameDate && (
            <div
              className="absolute inset-x-0 bottom-0 bg-white py-1 text-center"
              style={{ height: 34 }}
            >
              <b className="block text-[11px] leading-tight">
                {name || "NAME"}
              </b>
              <span className="text-[9px] text-slate-500">DOP: {date}</span>
            </div>
          )}
        </div>
      </div>
      <div className="space-y-3 rounded-t-3xl border-t bg-white p-4">
        <div className="grid grid-cols-4 gap-2">
          {(
            [
              ["adjust", "Adjust"],
              ["background", "Background"],
              ["light", "Light"],
              ["name", "Name & date"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              onClick={() => setTab(value)}
              className={pill(tab === value)}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "adjust" && (
          <div className="space-y-3">
            <button
              onClick={faceCentre}
              className="w-full rounded-xl bg-violet-50 p-3 text-sm font-black text-violet-900"
            >
              AI Face Centre · മുഖം നടുക്കാക്കൂ
            </button>
            {faceMsg && (
              <p className="text-xs font-semibold text-slate-600">{faceMsg}</p>
            )}
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-500">
                <span>Zoom</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={3}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-500">
                <span>Tilt</span>
              </div>
              <input
                type="range"
                min={-15}
                max={15}
                step={1}
                value={tilt}
                onChange={(e) => setTilt(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <div className="grid grid-cols-4 gap-2">
              <button
                onClick={() => {
                  setZoom(1);
                  setTilt(0);
                  setPan({ x: 0, y: 0 });
                }}
                className="rounded-xl border p-2 text-xs font-bold"
              >
                Center
              </button>
              <button
                onClick={() => setTurns((t) => (t + 1) % 4)}
                className="rounded-xl border p-2 text-xs font-bold"
              >
                <RotateCw size={14} className="mr-1 inline" />
                Rotate
              </button>
              <button
                onClick={() => setMirror((m) => !m)}
                className={pill(mirror) + " p-2"}
              >
                <FlipHorizontal size={14} className="mr-1 inline" />
                Mirror
              </button>
              <button
                onClick={() => setGuide((g) => !g)}
                className={pill(guide) + " p-2"}
              >
                <Eye size={14} className="mr-1 inline" />
                Guide
              </button>
            </div>
          </div>
        )}
        {tab === "background" && (
          <div className="space-y-2">
            <div className="grid grid-cols-4 gap-2">
              {BACKGROUNDS.map(([value, label, colour]) => (
                <button
                  key={value}
                  onClick={() => chooseBackground(value)}
                  className={pill(background === value) + " p-2"}
                >
                  <span
                    className="mx-auto mb-1 block h-6 w-6 rounded-full border border-slate-300"
                    style={{
                      background:
                        colour ||
                        (value === "custom"
                          ? customColour
                          : "linear-gradient(135deg,#fda4af,#93c5fd)"),
                    }}
                  />
                  <span className="block text-[10px] leading-tight">
                    {label}
                  </span>
                </button>
              ))}
            </div>
            {background === "custom" && (
              <label className="flex items-center gap-3 text-sm font-bold">
                Colour തിരഞ്ഞെടുക്കൂ
                <input
                  type="color"
                  value={customColour}
                  onChange={(e) => setCustomColour(e.target.value)}
                  className="h-10 w-16"
                />
              </label>
            )}
            <p className="text-[11px] text-slate-500">
              Background മാത്രം മാറും — മുഖവും വസ്ത്രവും അതേപടി. ആദ്യ തവണ model download
              ചെയ്യാൻ കുറച്ച് സമയമെടുക്കും.
            </p>
            {bgError && <p className="text-sm text-rose-600">{bgError}</p>}
          </div>
        )}
        {tab === "light" && (
          <div className="space-y-3">
            <label className="flex items-center justify-between text-sm font-bold">
              Auto-enhance
              <input
                type="checkbox"
                checked={autoEnhance}
                onChange={(e) => setAutoEnhance(e.target.checked)}
                className="h-5 w-5 accent-violet-600"
              />
            </label>
            {(
              [
                ["Brightness", brightness, setBrightness, 60, 140],
                ["Contrast", contrast, setContrast, 60, 140],
                ["Warmth", warmth, setWarmth, -50, 50],
              ] as const
            ).map(([label, value, setter, min, max]) => (
              <div key={label}>
                <div className="flex justify-between text-xs font-bold text-slate-500">
                  <span>{label}</span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  value={value}
                  onChange={(e) => setter(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            ))}
            <button
              onClick={() => {
                setBrightness(100);
                setContrast(100);
                setWarmth(0);
                setAutoEnhance(false);
              }}
              className="rounded-xl border px-4 py-2 text-xs font-bold"
            >
              Reset light
            </button>
          </div>
        )}
        {tab === "name" && (
          <div className="space-y-2 rounded-xl bg-emerald-50 p-3">
            <div className="flex items-center justify-between">
              <div>
                <b className="text-sm">Name & date under the photo</b>
                <p className="text-[11px] text-slate-500">
                  SSC, UPSC, NEET, Police & Railway forms
                </p>
              </div>
              <button
                onClick={() => setShowNameDate((v) => !v)}
                className={
                  "h-6 w-11 rounded-full transition " +
                  (showNameDate ? "bg-emerald-500" : "bg-slate-300")
                }
                aria-label="Toggle name and date"
              >
                <span
                  className={
                    "block h-5 w-5 rounded-full bg-white transition " +
                    (showNameDate ? "translate-x-5" : "translate-x-0.5")
                  }
                />
              </button>
            </div>
            {showNameDate && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value.toUpperCase())}
                  placeholder="NAME"
                  maxLength={40}
                  className="rounded-lg border p-2 text-sm"
                />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="rounded-lg border p-2 text-sm"
                />
              </div>
            )}
          </div>
        )}
        <button
          disabled={busy || bgBusy}
          onClick={finish}
          className="w-full rounded-xl bg-violet-600 p-3 text-sm font-black text-white"
        >
          {busy ? "Save ചെയ്യുന്നു…" : "ശരിയാണ് · Looks good"}
        </button>
        <button
          onClick={skip}
          className="w-full text-center text-xs font-bold text-violet-700"
        >
          Skip editing · സെന്ററിൽ ശരിയാക്കും
        </button>
      </div>
    </div>
  );
}
