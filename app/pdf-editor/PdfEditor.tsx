"use client";
/* AKSHAYA POOKIPARAMB PDF Editor (staff tool).
   Modelled on the reference editor Irfan showed us, built our own way:
   pdf.js renders, pdf-lib writes, Malayalam via embedded Noto Sans
   Malayalam. Files are processed entirely in this browser — nothing
   is uploaded to any server or external service. */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Upload, Type, Eraser, Image as ImageIcon, PenLine, Shapes, Highlighter,
  Undo2, Redo2, Download, Printer, ZoomIn, ZoomOut, Search, Replace,
  Plus, Trash2, ChevronUp, ChevronDown, RotateCw, Link2, FormInput,
  Maximize, MoveHorizontal,
  MousePointer2, FileText, X, Check, ShieldCheck, Sparkles, ArrowLeft, Loader2,
} from "lucide-react";
import Link from "next/link";
import { EditItem, EditorPage, ExistingField, hasMalayalam, uid } from "./types";
import { screenFitZoom } from "@/lib/screen-fit";

type Tool = "select" | "text" | "whiteout" | "image" | "sign" | "shape" |
  "highlight" | "underline" | "strikeout" | "draw" | "note" | "link" | "field";

interface TextItem { str: string; x: number; y: number; w: number; h: number; fontSize: number; fontName?: string; garbled?: boolean }

const ML_FONT_STACK = "'PdfEditorMalayalam', 'Noto Sans Malayalam', 'Nirmala UI', sans-serif";

/* Malayalam in many Kerala government PDFs uses legacy 8-bit fonts
   (ML-TT, ISM, FML, Manorama...) whose text layer extracts as Latin
   gibberish or private-use codes, and even proper Unicode extracts in
   visual (shaped) order. Editing that string as-is produces garbage,
   so detect it and offer a clean retype over a white cover instead. */
export function isGarbledText(str: string, fontName = ""): boolean {
  if (/[\uE000-\uF8FF\uFFFD]/.test(str)) return true; // private-use / replacement
  if (/(^|[^a-z])(ml[-_ ]?tt|ism|fml|manorama|matweb|mlw|revathi|karthika|malayalam[-_ ]?(legacy|old))/i.test(fontName)) return true;
  // Visual-order Unicode: a word starting with a pre-base vowel sign
  // (െ േ ൈ) or a bare virama/conjunct fragment is not logical order.
  if (/(^|\s)[\u0D46\u0D47\u0D48\u0D4D]/.test(str)) return true;
  if (/(^|\s)\u0D4D\u0D30/.test(str)) return true;
  // Legacy-encoded Malayalam often surfaces as ASCII soup with
  // backslashes/carets/tildes inside words.
  if (/[\\^~`]/.test(str) && !/https?:|www\./.test(str)) return true;
  return false;
}
interface Snapshot { pages: EditorPage[]; edits: EditItem[]; formValues: Record<string, string> }

const TOOLS: { id: Tool; label: string; icon: React.ElementType; hint: string }[] = [
  { id: "select", label: "Edit text", icon: MousePointer2, hint: "Click any text on the page to edit it. Click an added item to move or delete it." },
  { id: "text", label: "Add text", icon: Type, hint: "Click on the page to add text. Malayalam & English supported." },
  { id: "whiteout", label: "Whiteout", icon: Eraser, hint: "Drag a box over an area to cover it." },
  { id: "image", label: "Image", icon: ImageIcon, hint: "Choose an image, then click on the page to place it." },
  { id: "sign", label: "Sign", icon: PenLine, hint: "Draw your signature, then click on the page to place it." },
  { id: "shape", label: "Shapes", icon: Shapes, hint: "Drag on the page to draw the shape." },
  { id: "highlight", label: "Highlight", icon: Highlighter, hint: "Drag over text to highlight / underline / strike out." },
  { id: "note", label: "Note", icon: FileText, hint: "Click on the page to add a note." },
  { id: "link", label: "Link", icon: Link2, hint: "Drag a box over an area to make it a link." },
  { id: "field", label: "Form field", icon: FormInput, hint: "Click on the page to place a new form field." },
];

/* pdf.js is a large chunk (library + 1.3MB worker). Loading it only
   after a file is attached made the first open feel stuck, so it is
   preloaded as soon as the tool page opens and cached for the session. */
let pdfjsPromise: Promise<any> | null = null;
function loadPdfjs(): Promise<any> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url
      ).toString();
      return pdfjs;
    });
  }
  return pdfjsPromise;
}
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
const idleYield = () => new Promise<void>((r) => {
  const ric = (window as any).requestIdleCallback as undefined | ((cb: () => void, o?: any) => void);
  if (ric) ric(() => r(), { timeout: 300 }); else setTimeout(r, 30);
});

export default function PdfEditor() {
  const [fileName, setFileName] = useState("");
  const [pages, setPages] = useState<EditorPage[]>([]);
  const [edits, setEdits] = useState<EditItem[]>([]);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [existingFields, setExistingFields] = useState<ExistingField[]>([]);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [current, setCurrent] = useState(0);
  const [tool, setTool] = useState<Tool>("select");
  const [zoom, setZoom] = useState(1);
  const [fitMode, setFitMode] = useState<"page" | "width" | null>("page");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [compress, setCompress] = useState(false);
  const [showFind, setShowFind] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [showSign, setShowSign] = useState(false);
  const [inlineEdit, setInlineEdit] = useState<{ id: string; value: string } | null>(null);
  /* Loading overlay: shown the moment a file is attached, with a
     spinning circle + stage message, until the first page is painted
     in the editor. Then it disappears on its own. */
  const [loading, setLoading] = useState<{ ml: string; en: string; detail?: string } | null>(null);
  const [passwordAsk, setPasswordAsk] = useState<{ wrong: boolean } | null>(null);
  const [passwordValue, setPasswordValue] = useState("");
  const [, setTextVersion] = useState(0);

  // tool options
  const [optSize, setOptSize] = useState(14);
  const [optColor, setOptColor] = useState("#111827");
  const [optBold, setOptBold] = useState(false);
  const [optItalic, setOptItalic] = useState(false);
  const [optFont, setOptFont] = useState("Helvetica");
  const [optShape, setOptShape] = useState<EditItem["shape"]>("rect");
  const [optFill, setOptFill] = useState(false);
  const [optAnnot, setOptAnnot] = useState<"highlight" | "underline" | "strikeout" | "draw">("highlight");
  const [optUrl, setOptUrl] = useState("https://");
  const [optFieldKind, setOptFieldKind] = useState<NonNullable<EditItem["fieldKind"]>>("text");
  const [optFieldName, setOptFieldName] = useState("field");
  const [optFieldOptions, setOptFieldOptions] = useState("Yes,No");

  const originalBytes = useRef<ArrayBuffer | null>(null);
  const pdfDoc = useRef<any>(null);
  const textItems = useRef<Record<number, TextItem[]>>({});
  const pendingImage = useRef<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<any>(null);
  const [dragBox, setDragBox] = useState<any>(null);
  const loadGen = useRef(0);
  const pendingPasswordFile = useRef<File | null>(null);
  const firstPaintDone = useRef(false);
  const history = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const [, forceHist] = useState(0);

  const page = pages[current];
  const scale = zoom;
  const dispW = page ? (page.rotate % 180 === 0 ? page.width : page.height) : 595;
  const dispH = page ? (page.rotate % 180 === 0 ? page.height : page.width) : 842;

  /* Load Noto Sans Malayalam for the preview so edited/added
     Malayalam shapes correctly even on PCs without a Malayalam font. */
  useEffect(() => {
    // Preload pdf.js + worker in the background while staff pick a file,
    // so attaching a PDF does not wait for the library download/parse.
    const t = setTimeout(() => { loadPdfjs().catch(() => {}); }, 250);
    try {
      const reg = new FontFace("PdfEditorMalayalam", "url(/fonts/NotoSansMalayalam-Regular.ttf)", { weight: "400 600" });
      const bold = new FontFace("PdfEditorMalayalam", "url(/fonts/NotoSansMalayalam-Bold.ttf)", { weight: "700 900" });
      reg.load().then((f) => document.fonts.add(f)).catch(() => {});
      bold.load().then((f) => document.fonts.add(f)).catch(() => {});
    } catch { /* system Malayalam font fallback */ }
    return () => clearTimeout(t);
  }, []);

  /* Fit page / fit width: scale from the real scroll container.
     clientWidth/Height are layout px (unaffected by the site
     screen-fit CSS zoom), so the full page fits at any centre
     screen size instead of the old fixed 115% + 78vh panel that
     cut the page bottom off. */
  const applyFit = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !page || !fitMode) return;
    const cw = Math.max(200, el.clientWidth - 40);
    const ch = Math.max(200, el.clientHeight - 40);
    const z = fitMode === "page" ? Math.min(cw / dispW, ch / dispH) : cw / dispW;
    setZoom(Math.min(2.5, Math.max(0.25, z)));
  }, [page, fitMode, dispW, dispH]);
  useEffect(() => { applyFit(); }, [applyFit, fileName]);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => applyFit());
    ro.observe(el);
    return () => ro.disconnect();
  }, [applyFit, fileName]);
  /* Ctrl+wheel zoom over the page. */
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      if (!ev.ctrlKey) return;
      ev.preventDefault();
      setFitMode(null);
      setZoom((z) => Math.min(2.5, Math.max(0.25, z + (ev.deltaY < 0 ? 0.1 : -0.1))));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [fileName]);
  const selected = edits.find((e) => e.id === selectedId) || null;

  const snapshot = useCallback((): Snapshot => ({
    pages: JSON.parse(JSON.stringify(pages)),
    edits: JSON.parse(JSON.stringify(edits)),
    formValues: { ...formValues },
  }), [pages, edits, formValues]);

  const commit = useCallback((next: Partial<Snapshot>) => {
    history.current.push(snapshot());
    if (history.current.length > 60) history.current.shift();
    future.current = [];
    if (next.pages) setPages(next.pages);
    if (next.edits) setEdits(next.edits);
    if (next.formValues) setFormValues(next.formValues);
    forceHist((n) => n + 1);
  }, [snapshot]);

  const undo = () => {
    const prev = history.current.pop();
    if (!prev) return;
    future.current.push(snapshot());
    setPages(prev.pages); setEdits(prev.edits); setFormValues(prev.formValues);
    setSelectedId(null); forceHist((n) => n + 1);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    history.current.push(snapshot());
    setPages(next.pages); setEdits(next.edits); setFormValues(next.formValues);
    setSelectedId(null); forceHist((n) => n + 1);
  };

  /* ---------- loading ----------
     Fast path (Irfan 2026-12-31): the edit page must appear quickly.
     Old code extracted text from EVERY page, parsed the whole file
     again with pdf-lib for form fields, and rendered every thumbnail
     (PNG) before the screen became usable — on a many-page or scanned
     PDF the upload screen just sat there with no spinner.
     Now: spinner immediately, first page first (size + text), editor
     opens, and text/thumbnails/form fields for the rest load in the
     background with yields so the page never freezes. */
  const extractText = async (doc: any, srcIndex: number, pageHeight: number): Promise<TextItem[]> => {
    const pg = await doc.getPage(srcIndex + 1);
    const tc = await pg.getTextContent();
    return tc.items
      .filter((it: any) => "str" in it && it.str.trim())
      .map((it: any) => {
        const fs = Math.hypot(it.transform[2], it.transform[3]) || it.height || 12;
        const fontName = `${it.fontName || ""} ${tc.styles?.[it.fontName]?.fontFamily || ""}`;
        return {
          str: it.str,
          x: it.transform[4],
          y: pageHeight - it.transform[5] - fs,
          w: it.width || it.str.length * fs * 0.55,
          h: fs * 1.25,
          fontSize: Math.round(fs * 10) / 10,
          fontName,
          garbled: isGarbledText(it.str, fontName),
        };
      });
  };

  const ensureText = useCallback(async (srcIndex: number) => {
    const doc = pdfDoc.current;
    if (!doc || textItems.current[srcIndex]) return;
    const gen = loadGen.current;
    try {
      const pg = await doc.getPage(srcIndex + 1);
      const vp = pg.getViewport({ scale: 1 });
      const items = await extractText(doc, srcIndex, vp.height);
      if (gen !== loadGen.current) return;
      textItems.current[srcIndex] = items;
      setTextVersion((n) => n + 1);
    } catch { /* text layer optional for this page */ }
  }, []);

  const ensureAllText = useCallback(async () => {
    const doc = pdfDoc.current;
    if (!doc) return;
    for (let i = 0; i < doc.numPages; i++) {
      if (!textItems.current[i]) await ensureText(i);
    }
  }, [ensureText]);

  /* Background work after the editor is already usable: remaining
     pages' text, form fields, thumbnails (JPEG, one by one with
     idle yields, current page's neighbours first). */
  const loadInBackground = (gen: number, doc: any, buf: ArrayBuffer, pgs: EditorPage[]) => {
    (async () => {
      // form fields via pdf-lib (full re-parse — keep it off the fast path)
      try {
        const { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown } = await import("pdf-lib");
        const lib = await PDFDocument.load(buf.slice(0), { ignoreEncryption: true });
        const fields: ExistingField[] = [];
        const libPages = lib.getPages();
        for (const f of lib.getForm().getFields()) {
          const widgets = (f as any).acroField?.getWidgets?.() || [];
          for (const w of widgets) {
            const rect = w.getRectangle();
            const pref = w.P?.();
            const srcIndex = libPages.findIndex((pg) => pref && pg.ref === pref);
            const idx = srcIndex >= 0 ? srcIndex : 0;
            const ph = pgs[idx]?.height || 842;
            fields.push({
              name: f.getName(),
              kind: f instanceof PDFTextField ? "text" : f instanceof PDFCheckBox ? "checkbox" : f instanceof PDFDropdown ? "dropdown" : "other",
              srcIndex: idx,
              x: rect.x, y: ph - rect.y - rect.height, w: rect.width, h: rect.height,
              value: f instanceof PDFTextField ? (f.getText() || "") : f instanceof PDFCheckBox ? String(f.isChecked()) : f instanceof PDFDropdown ? (f.getSelected()[0] || "") : "",
              options: f instanceof PDFDropdown ? f.getOptions() : undefined,
            });
          }
        }
        if (gen === loadGen.current && fields.length) {
          setExistingFields(fields);
          setFormValues(Object.fromEntries(fields.map((f) => [f.name, f.value])));
        }
      } catch { /* no form */ }
    })();
    (async () => {
      const order = Array.from({ length: doc.numPages }, (_, i) => i)
        .sort((a, b) => Math.abs(a - 0) - Math.abs(b - 0));
      for (const i of order) {
        if (gen !== loadGen.current) return;
        if (!textItems.current[i]) await ensureText(i);
        await idleYield();
      }
      if (gen !== loadGen.current) return;
      const garbledCount = Object.values(textItems.current).flat().filter((t) => t.garbled).length;
      if (garbledCount) {
        setStatus(`${doc.numPages} page(s) loaded. Some Malayalam text uses an old font — click it and retype in Malayalam.`);
      }
    })();
    (async () => {
      for (let i = 1; i <= doc.numPages; i++) {
        if (gen !== loadGen.current) return;
        try {
          const pg = await doc.getPage(i);
          const vp = pg.getViewport({ scale: 0.18 });
          const c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(vp.width));
          c.height = Math.max(1, Math.round(vp.height));
          await pg.render({ canvas: c, viewport: vp } as any).promise;
          if (gen !== loadGen.current) return;
          const url = c.toDataURL("image/jpeg", 0.72);
          setThumbs((prev) => ({ ...prev, [i - 1]: url }));
        } catch { /* thumbnail optional */ }
        await idleYield();
      }
    })();
  };

  const loadFile = async (file: File, password?: string) => {
    const gen = ++loadGen.current;
    firstPaintDone.current = false;
    setBusy(true);
    setPasswordAsk(null);
    setLoading({ ml: "PDF തുറക്കുന്നു…", en: "Opening PDF…", detail: file.name });
    setStatus("Opening PDF…");
    await nextFrame(); // let the spinner paint before any heavy work
    try {
      const buf = await file.arrayBuffer();
      if (gen !== loadGen.current) return;
      originalBytes.current = buf;
      const pdfjs = await loadPdfjs();
      let doc: any;
      try {
        doc = await pdfjs.getDocument({ data: buf.slice(0), password: password || undefined }).promise;
      } catch (err: any) {
        if (err?.name === "PasswordException" || /password/i.test(String(err?.message || ""))) {
          pendingPasswordFile.current = file;
          setLoading(null);
          setPasswordValue("");
          setPasswordAsk({ wrong: Boolean(password) });
          setStatus(password
            ? "Password തെറ്റാണ്. വീണ്ടും ശ്രമിക്കൂ. / Wrong password — please try again."
            : "ഈ PDF-ന് password ഉണ്ട്. / This PDF is password-protected.");
          return;
        }
        throw err;
      }
      if (gen !== loadGen.current) return;
      pdfDoc.current = doc;
      setLoading({
        ml: "Edit page ready ആക്കുന്നു…", en: "Preparing edit page…",
        detail: `${file.name} · ${doc.numPages} page(s)`,
      });
      await nextFrame();
      // First page first: size + text, so click-edit works immediately.
      const first = await doc.getPage(1);
      const firstVp = first.getViewport({ scale: 1 });
      const pgs: EditorPage[] = Array.from({ length: doc.numPages }, (_, i) => ({
        id: uid(), srcIndex: i, width: firstVp.width, height: firstVp.height, rotate: 0,
      }));
      textItems.current = {};
      try { textItems.current[0] = await extractText(doc, 0, firstVp.height); } catch { /* scanned */ }
      if (gen !== loadGen.current) return;
      setExistingFields([]); setFormValues({});
      setThumbs({});
      setPages(pgs); setEdits([]); setCurrent(0); setSelectedId(null);
      history.current = []; future.current = [];
      setFitMode("page");
      setFileName(file.name);
      setStatus(`${doc.numPages} page(s) loaded. Click any text to edit it.`);
      // Correct any pages whose size differs from page 1, in background.
      (async () => {
        const fixed = [...pgs];
        let changed = false;
        for (let i = 2; i <= doc.numPages; i++) {
          if (gen !== loadGen.current) return;
          try {
            const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
            if (Math.abs(vp.width - fixed[i - 1].width) > 1 || Math.abs(vp.height - fixed[i - 1].height) > 1) {
              fixed[i - 1] = { ...fixed[i - 1], width: vp.width, height: vp.height };
              changed = true;
            }
          } catch { /* keep page-1 size */ }
        }
        if (changed && gen === loadGen.current) setPages(fixed);
      })();
      loadInBackground(gen, doc, buf, pgs);
      // Safety: never leave the spinner up if first paint somehow stalls.
      setTimeout(() => { if (gen === loadGen.current) setLoading(null); }, 15000);
    } catch (err) {
      console.error(err);
      setLoading(null);
      setStatus("ഈ PDF തുറക്കാൻ കഴിഞ്ഞില്ല. File കേടായതാകാം. / Could not open this PDF — it may be damaged.");
    } finally { setBusy(false); }
  };

  /* ---------- rendering current page ---------- */
  useEffect(() => {
    let cancelled = false;
    let task: any = null;
    (async () => {
      if (!pdfDoc.current || !page || page.srcIndex === null || !canvasRef.current) return;
      const pg = await pdfDoc.current.getPage(page.srcIndex + 1);
      if (cancelled || !canvasRef.current) return;
      /* Bitmap resolution follows the on-screen size: CSS layout px
         x screen-fit zoom x devicePixelRatio (capped), so the page
         is sharp and the canvas CSS box always equals the page box. */
      const renderScale = Math.min(3, scale * screenFitZoom() * (window.devicePixelRatio || 1) * 1.15);
      const vp = pg.getViewport({ scale: renderScale, rotation: (pg.rotate + page.rotate) % 360 });
      const c = canvasRef.current;
      c.width = Math.max(1, Math.round(vp.width));
      c.height = Math.max(1, Math.round(vp.height));
      task = pg.render({ canvas: c, viewport: vp } as any);
      try {
        await task.promise;
        if (!cancelled && !firstPaintDone.current) {
          firstPaintDone.current = true;
          setLoading(null); // edit page is ready — spinner goes away on its own
        }
      } catch { /* cancelled render */ }
    })();
    return () => { cancelled = true; try { task?.cancel(); } catch { /* noop */ } };
  }, [page, scale, fileName]);

  /* Text layer for the page being viewed, loaded on demand. */
  useEffect(() => {
    if (page && page.srcIndex !== null) ensureText(page.srcIndex);
  }, [page, ensureText]);

  /* ---------- pointer interactions on the page overlay ---------- */
  const toPage = (ev: React.PointerEvent) => {
    /* getBoundingClientRect is in visual px (site screen-fit CSS
       zoom applied); dividing by zoom alone put every click/drag
       ~15-20% off on centre screens. Work from the rect centre and
       undo the page rotation instead — exact at any zoom. */
    const r = overlayRef.current!.getBoundingClientRect();
    const fit = screenFitZoom();
    let dx = (ev.clientX - (r.left + r.width / 2)) / fit;
    let dy = (ev.clientY - (r.top + r.height / 2)) / fit;
    const rot = ((page?.rotate || 0) % 360 + 360) % 360;
    if (rot === 90) [dx, dy] = [dy, -dx];
    else if (rot === 180) [dx, dy] = [-dx, -dy];
    else if (rot === 270) [dx, dy] = [-dy, dx];
    return {
      x: dx / scale + (page ? page.width / 2 : 0),
      y: dy / scale + (page ? page.height / 2 : 0),
    };
  };

  const addEdit = (e: Omit<EditItem, "id" | "pageId">) => {
    if (!page) return;
    const item: EditItem = { ...e, id: uid(), pageId: page.id };
    commit({ edits: [...edits, item] });
    setSelectedId(item.id);
    return item;
  };

  const updateEdit = (id: string, patch: Partial<EditItem>, record = true) => {
    const next = edits.map((e) => (e.id === id ? { ...e, ...patch } : e));
    if (record) commit({ edits: next }); else setEdits(next);
  };

  const onTextItemClick = (t: TextItem) => {
    if (tool !== "select" || !page) return;
    const existing = edits.find(
      (e) => e.pageId === page.id && e.cover && Math.abs(e.x - t.x) < 2 && Math.abs(e.y - t.y) < 2
    );
    if (existing) { setSelectedId(existing.id); setInlineEdit({ id: existing.id, value: existing.text || "" }); return; }
    if (t.garbled) {
      /* Legacy-font Malayalam: the extracted string is garbage, so
         cover the original and let staff retype it cleanly in
         Malayalam (Noto font) at the same place and size. */
      const item = addEdit({
        type: "text", x: t.x, y: t.y, w: Math.max(t.w, 60), h: t.h,
        text: "", fontSize: t.fontSize, fontFamily: optFont, color: optColor,
        bold: optBold, italic: optItalic, cover: true, coverColor: "#ffffff",
      });
      if (item) {
        setInlineEdit({ id: item.id, value: "" });
        setStatus("Old-font Malayalam — type the text again in Malayalam here. It will replace the original.");
      }
      return;
    }
    const item = addEdit({
      type: "text", x: t.x, y: t.y, w: Math.max(t.w, 30), h: t.h,
      text: t.str, fontSize: t.fontSize, fontFamily: optFont, color: optColor,
      bold: optBold, italic: optItalic, cover: true, coverColor: "#ffffff",
    });
    if (item) setInlineEdit({ id: item.id, value: t.str });
  };

  const onOverlayDown = (ev: React.PointerEvent) => {
    if (!page || inlineEdit) return;
    const p = toPage(ev);
    if (tool === "text" || tool === "note") {
      const item = addEdit({
        type: tool === "note" ? "note" : "text",
        x: p.x, y: p.y, w: 220, h: optSize * 1.4,
        text: tool === "note" ? "Note" : "Type here",
        fontSize: optSize, fontFamily: optFont, color: optColor, bold: optBold, italic: optItalic,
      });
      if (item) setInlineEdit({ id: item.id, value: item.text || "" });
      return;
    }
    if ((tool === "image" || tool === "sign") && pendingImage.current) {
      addEdit({ type: "image", x: p.x, y: p.y, w: 180, h: tool === "sign" ? 70 : 140, imageData: pendingImage.current });
      pendingImage.current = null;
      setTool("select");
      return;
    }
    if (tool === "field") {
      addEdit({
        type: "field", x: p.x, y: p.y,
        w: optFieldKind === "checkbox" ? 18 : 200, h: optFieldKind === "checkbox" ? 18 : 24,
        fieldKind: optFieldKind, fieldName: optFieldName || "field", fieldOptions: optFieldOptions,
      });
      return;
    }
    if (["whiteout", "shape", "highlight", "underline", "strikeout", "link"].includes(tool) ||
        (tool === "highlight" && optAnnot === "draw")) {
      dragRef.current = { kind: "box", start: p, points: [p] };
      setDragBox({ x: p.x, y: p.y, w: 0, h: 0 });
      (ev.target as HTMLElement).setPointerCapture?.(ev.pointerId);
      return;
    }
    if (tool === "select") setSelectedId(null);
  };

  const onOverlayMove = (ev: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const p = toPage(ev);
    if (d.kind === "box") {
      d.points.push(p);
      setDragBox({
        x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y),
        w: Math.abs(p.x - d.start.x), h: Math.abs(p.y - d.start.y),
        rawW: p.x - d.start.x, rawH: p.y - d.start.y, start: d.start, points: d.points,
      });
    } else if (d.kind === "move") {
      updateEdit(d.id, { x: d.orig.x + (p.x - d.start.x), y: d.orig.y + (p.y - d.start.y) }, false);
    }
  };

  const onOverlayUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (d.kind === "move") { commit({ edits }); return; }
    const b = dragBox;
    setDragBox(null);
    if (!b || (b.w < 4 && b.h < 4 && optAnnot !== "draw")) return;
    if (tool === "whiteout") {
      addEdit({ type: "whiteout", x: b.x, y: b.y, w: b.w, h: b.h, coverColor: "#ffffff" });
    } else if (tool === "shape") {
      addEdit({
        type: "shape", shape: optShape, fill: optFill, color: optColor, strokeWidth: 2,
        x: optShape === "line" || optShape === "arrow" ? b.start.x : b.x,
        y: optShape === "line" || optShape === "arrow" ? b.start.y : b.y,
        w: optShape === "line" || optShape === "arrow" ? b.rawW : b.w,
        h: optShape === "line" || optShape === "arrow" ? b.rawH : b.h,
      });
    } else if (tool === "link") {
      addEdit({ type: "link", x: b.x, y: b.y, w: b.w, h: Math.max(b.h, 14), url: optUrl });
    } else if (tool === "highlight") {
      if (optAnnot === "draw") {
        const pts = b.points as { x: number; y: number }[];
        const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
        addEdit({
          type: "draw", points: pts, color: optColor, strokeWidth: 2,
          x: Math.min(...xs), y: Math.min(...ys),
          w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys),
        });
      } else {
        addEdit({
          type: optAnnot, x: b.x, y: b.y, w: b.w, h: Math.max(b.h, 10),
          color: optAnnot === "highlight" ? "#fde047" : optColor,
        });
      }
    }
  };

  /* ---------- find & replace ---------- */
  const findCount = () => {
    if (!findText) return 0;
    let n = 0;
    for (const p of pages) {
      if (p.srcIndex === null) continue;
      for (const t of textItems.current[p.srcIndex] || []) if (t.str.includes(findText)) n++;
    }
    return n;
  };
  const replaceAll = async () => {
    if (!findText) return;
    setStatus("എല്ലാ page-ഉം പരിശോധിക്കുന്നു… / Checking all pages…");
    await ensureAllText();
    const next = [...edits];
    let n = 0;
    for (const p of pages) {
      if (p.srcIndex === null) continue;
      for (const t of textItems.current[p.srcIndex] || []) {
        if (!t.str.includes(findText)) continue;
        if (next.some((e) => e.pageId === p.id && e.cover && Math.abs(e.x - t.x) < 2 && Math.abs(e.y - t.y) < 2)) continue;
        next.push({
          id: uid(), pageId: p.id, type: "text", x: t.x, y: t.y,
          w: Math.max(t.w, 30), h: t.h, text: t.str.split(findText).join(replaceText),
          fontSize: t.fontSize, fontFamily: optFont, color: optColor, cover: true, coverColor: "#ffffff",
        });
        n++;
      }
    }
    if (n) { commit({ edits: next }); setStatus(`Replaced in ${n} place(s).`); }
    else setStatus("Nothing replaced — text not found or already edited.");
  };

  /* ---------- page operations ---------- */
  const movePage = (dir: -1 | 1) => {
    const j = current + dir;
    if (j < 0 || j >= pages.length) return;
    const next = [...pages];
    [next[current], next[j]] = [next[j], next[current]];
    commit({ pages: next }); setCurrent(j);
  };
  const insertBlank = () => {
    if (!page) return;
    const blank: EditorPage = { id: uid(), srcIndex: null, width: page.width, height: page.height, rotate: 0 };
    const next = [...pages.slice(0, current + 1), blank, ...pages.slice(current + 1)];
    commit({ pages: next }); setCurrent(current + 1);
  };
  const deletePage = () => {
    if (pages.length <= 1) { setStatus("A PDF must keep at least one page."); return; }
    const next = pages.filter((_, i) => i !== current);
    commit({ pages: next, edits: edits.filter((e) => e.pageId !== page.id) });
    setCurrent(Math.max(0, current - 1));
  };
  const rotatePage = () => {
    if (!page) return;
    commit({ pages: pages.map((p, i) => i === current ? { ...p, rotate: (p.rotate + 90) % 360 } : p) });
  };

  /* ---------- export ---------- */
  const buildBlob = async (): Promise<Blob> => {
    const { buildEditedPdf } = await import("./exportPdf");
    const fetchFont = async (name: string) => {
      try { const r = await fetch(`/fonts/${name}`); return r.ok ? await r.arrayBuffer() : null; }
      catch { return null; }
    };
    const [mlReg, mlBold] = await Promise.all([
      fetchFont("NotoSansMalayalam-Regular.ttf"),
      fetchFont("NotoSansMalayalam-Bold.ttf"),
    ]);
    if (!mlReg && edits.some((e) => hasMalayalam(e.text || ""))) {
      throw new Error("Malayalam font could not be loaded — check the connection and try again.");
    }
    const bytes = await buildEditedPdf({
      originalBytes: originalBytes.current!.slice(0),
      pages, edits, formValues, existingFields, compress,
      malayalamFontBytes: mlReg,
      malayalamBoldBytes: mlBold,
    });
    return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
      { type: "application/pdf" });
  };
  const download = async () => {
    setBusy(true);
    try {
      const blob = await buildBlob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fileName.replace(/\.pdf$/i, "") + "-edited.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setStatus("Edited PDF downloaded. No watermark, no limits.");
    } catch (err) { console.error(err); setStatus(err instanceof Error && err.message ? err.message : "Download failed — please try again."); }
    finally { setBusy(false); }
  };
  const printPdf = async () => {
    setBusy(true);
    try {
      const blob = await buildBlob();
      const url = URL.createObjectURL(blob);
      const w = window.open(url, "_blank");
      if (w) w.addEventListener("load", () => setTimeout(() => w.print(), 600));
    } catch { setStatus("Print failed — download the PDF and print it instead."); }
    finally { setBusy(false); }
  };

  const pickImage = (file: File, isSign = false) => {
    const reader = new FileReader();
    reader.onload = () => {
      pendingImage.current = String(reader.result);
      setTool(isSign ? "sign" : "image");
      setStatus(isSign ? "Click on the page to place the signature." : "Click on the page to place the image.");
    };
    reader.readAsDataURL(file);
  };

  const pageEdits = page ? edits.filter((e) => e.pageId === page.id) : [];
  const pageFields = page && page.srcIndex !== null
    ? existingFields.filter((f) => f.srcIndex === page.srcIndex) : [];
  const pageText = page && page.srcIndex !== null ? (textItems.current[page.srcIndex] || []) : [];
  const hint = TOOLS.find((t) => t.id === tool)?.hint || "";

  /* ---------- UI ---------- */
  const btn = "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition";
  const toolBtn = (active: boolean) =>
    `${btn} flex-col !gap-1 !px-2 !py-2 w-[4.4rem] text-center ${
      active
        ? "bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-500/30"
        : "bg-white/70 text-slate-700 hover:bg-white dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20"
    }`;


  const loadingOverlay = loading && (
    <div data-testid="pdf-loading" role="status" aria-live="polite"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
      <div className="flex w-full max-w-sm flex-col items-center rounded-3xl bg-white px-8 py-9 text-center shadow-2xl dark:bg-slate-800">
        <Loader2 size={52} className="animate-spin text-violet-600 dark:text-violet-300" />
        <p className="mt-5 text-lg font-black text-slate-900 dark:text-white">{loading.ml}</p>
        <p className="mt-1 text-sm font-semibold text-slate-500 dark:text-slate-300">{loading.en}</p>
        {loading.detail && <p className="mt-3 max-w-full truncate text-xs font-semibold text-violet-700 dark:text-violet-300">{loading.detail}</p>}
        <div className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-violet-100 dark:bg-slate-700">
          <div className="h-full w-1/3 animate-pulse rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500" />
        </div>
      </div>
    </div>
  );
  const passwordPrompt = passwordAsk && (
    <div data-testid="pdf-password" className="fixed inset-0 z-[71] flex items-center justify-center bg-slate-950/55 p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-800">
        <h3 className="text-base font-black text-slate-900 dark:text-white">Password വേണം / Password needed</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-300">
          {passwordAsk.wrong
            ? "Password തെറ്റാണ്. വീണ്ടും അടിക്കൂ. / Wrong password — please try again."
            : "ഈ PDF password protected ആണ്. Password അടിക്കൂ. / This PDF is password-protected. Enter the password."}
        </p>
        <input type="password" autoFocus value={passwordValue}
          onChange={(e) => setPasswordValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && pendingPasswordFile.current) loadFile(pendingPasswordFile.current, passwordValue);
          }}
          placeholder="Password"
          className="mt-4 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm dark:border-slate-600 dark:bg-slate-900" />
        <div className="mt-4 flex gap-2">
          <button className="flex-1 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-sm font-black text-white"
            onClick={() => pendingPasswordFile.current && loadFile(pendingPasswordFile.current, passwordValue)}>
            തുറക്കൂ / Open
          </button>
          <button className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200"
            onClick={() => { setPasswordAsk(null); pendingPasswordFile.current = null; }}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );

  if (!fileName) {
    return (
      <div className="flex h-full min-h-[100dvh] w-full flex-col overflow-auto p-4 sm:p-6">
        <div className="flex flex-1 flex-col overflow-hidden rounded-3xl bg-gradient-to-br from-[#17102e] via-[#2a1650] to-[#4c1d95] p-8 text-white shadow-2xl">
          <Link href="/dashboard/tools-hub" className="mb-5 inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/20">
            <ArrowLeft size={15} /> Back to Tools
          </Link>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-amber-300">AKSHAYA POOKIPARAMB · Staff Tool</p>
          <h1 className="mt-2 text-3xl font-black">PDF Editor</h1>
          <p className="mt-2 max-w-xl text-sm text-violet-200">
            Edit text, sign, fill forms, annotate — right in your browser.
            Malayalam &amp; English text supported.
          </p>
          <label
            className="mt-6 flex flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-violet-300/50 bg-white/5 px-6 py-12 text-center transition hover:bg-white/10"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) loadFile(f); }}
          >
            <Upload size={40} className="text-amber-300" />
            <span className="mt-3 text-lg font-bold">Upload a PDF to edit</span>
            <span className="mt-1 text-sm text-violet-200">Click to browse, or drag &amp; drop a PDF file here</span>
            <span className="mt-4 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-2 text-sm font-black text-slate-900 shadow-lg">
              {busy ? "Opening…" : "Choose PDF"}
            </span>
            <input type="file" accept="application/pdf" className="hidden"
              onChange={(e) => e.target.files?.[0] && loadFile(e.target.files[0])} />
          </label>
          <p className="mt-5 flex items-center gap-2 text-xs text-violet-200">
            <ShieldCheck size={16} className="text-emerald-300" />
            Files are processed entirely in your browser — nothing is uploaded to a server.
            No watermark, no page limits.
          </p>
          {status && <p className="mt-3 text-sm font-semibold text-amber-200">{status}</p>}
        </div>
        {loadingOverlay}
        {passwordPrompt}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col p-3 sm:p-4">
      {loadingOverlay}
      {passwordPrompt}
      {/* header bar */}
      <div className="mb-3 flex shrink-0 flex-wrap items-center gap-2 rounded-2xl bg-gradient-to-r from-[#17102e] via-[#2a1650] to-[#4c1d95] px-4 py-3 text-white shadow-xl">
        <Link href="/dashboard/tools-hub" className={`${btn} bg-white/10 hover:bg-white/20`} title="Back to Tools">
          <ArrowLeft size={15} /> Back to Tools
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-base font-black">
            <Sparkles size={18} className="text-amber-300" /> PDF Editor
            <span className="hidden text-xs font-semibold text-violet-300 sm:inline">AKSHAYA POOKIPARAMB</span>
          </h1>
          <p className="truncate text-xs text-violet-200">{fileName} · page {current + 1} / {pages.length}</p>
        </div>
        <button className={`${btn} bg-white/10 hover:bg-white/20 disabled:opacity-40`} onClick={undo} disabled={!history.current.length}><Undo2 size={15} /> Undo</button>
        <button className={`${btn} bg-white/10 hover:bg-white/20 disabled:opacity-40`} onClick={redo} disabled={!future.current.length}><Redo2 size={15} /> Redo</button>
        <button className={`${btn} bg-white/10 hover:bg-white/20`} title="Zoom out" onClick={() => { setFitMode(null); setZoom((z) => Math.max(0.25, z - 0.15)); }}><ZoomOut size={15} /></button>
        <span className="min-w-11 text-center text-xs font-bold">{Math.round(zoom * 100)}%</span>
        <button className={`${btn} bg-white/10 hover:bg-white/20`} title="Zoom in" onClick={() => { setFitMode(null); setZoom((z) => Math.min(2.5, z + 0.15)); }}><ZoomIn size={15} /></button>
        <button className={`${btn} ${fitMode === "page" ? "bg-amber-400 text-slate-900" : "bg-white/10 hover:bg-white/20"}`} title="Fit whole page on screen" onClick={() => setFitMode("page")}><Maximize size={15} /> Fit page</button>
        <button className={`${btn} ${fitMode === "width" ? "bg-amber-400 text-slate-900" : "bg-white/10 hover:bg-white/20"}`} title="Fit page width" onClick={() => setFitMode("width")}><MoveHorizontal size={15} /> Fit width</button>
        <button className={`${btn} bg-white/10 hover:bg-white/20`} onClick={() => { setShowFind((s) => !s); ensureAllText(); }}><Search size={15} /> Find</button>
        <label className="flex items-center gap-1.5 text-xs font-semibold" title="Extra: save with object streams (may shrink the file)">
          <input type="checkbox" checked={compress} onChange={(e) => setCompress(e.target.checked)} /> Compress
        </label>
        <button className={`${btn} bg-white/10 hover:bg-white/20`} onClick={printPdf} disabled={busy}><Printer size={15} /> Print</button>
        <button className={`${btn} bg-gradient-to-r from-amber-400 to-orange-500 !px-4 !py-2 text-slate-900 shadow-lg hover:brightness-110`} onClick={download} disabled={busy}>
          <Download size={16} /> {busy ? "Working…" : "Apply & Download"}
        </button>
        <button className={`${btn} bg-white/10 hover:bg-white/20`} onClick={() => { loadGen.current++; setFileName(""); setPages([]); setEdits([]); setThumbs({}); setExistingFields([]); setFormValues({}); textItems.current = {}; pdfDoc.current = null; setLoading(null); setStatus(""); }}>
          <X size={15} /> New file
        </button>
      </div>

      {showFind && (
        <div className="mb-3 flex shrink-0 flex-wrap items-center gap-2 rounded-2xl bg-white p-3 shadow dark:bg-slate-800">
          <Search size={16} className="text-violet-600" />
          <input value={findText} onChange={(e) => setFindText(e.target.value)} placeholder="Find"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-900" />
          <span className="text-xs font-semibold text-slate-500">{findText ? `${findCount()} found` : ""}</span>
          <Replace size={16} className="text-violet-600" />
          <input value={replaceText} onChange={(e) => setReplaceText(e.target.value)} placeholder="Replace with"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-900" />
          <button className={`${btn} bg-violet-600 text-white hover:bg-violet-700`} onClick={replaceAll}>Replace all</button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-3">
        {/* tools */}
        <div className="flex w-[5.2rem] shrink-0 flex-col items-center gap-1.5 overflow-y-auto rounded-2xl bg-slate-100/80 p-2 shadow-inner dark:bg-slate-800/80">
          {TOOLS.map((t) => (
            <button key={t.id} className={toolBtn(tool === t.id)}
              onClick={() => {
                if (t.id === "sign") { setShowSign(true); return; }
                if (t.id === "image") { document.getElementById("pdf-editor-image-input")?.click(); return; }
                setTool(t.id);
              }}>
              <t.icon size={19} /> {t.label}
            </button>
          ))}
          <input id="pdf-editor-image-input" type="file" accept="image/png,image/jpeg" className="hidden"
            onChange={(e) => e.target.files?.[0] && pickImage(e.target.files[0])} />
        </div>

        {/* page thumbnails + page ops */}
        <div className="hidden min-h-0 w-28 shrink-0 flex-col gap-2 md:flex">
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto rounded-2xl bg-slate-100/80 p-2 dark:bg-slate-800/80">
            {pages.map((p, i) => (
              <button key={p.id} onClick={() => setCurrent(i)}
                className={`block w-full overflow-hidden rounded-lg border-2 bg-white ${i === current ? "border-violet-600 shadow-lg" : "border-transparent opacity-80 hover:opacity-100"}`}>
                {p.srcIndex !== null && thumbs[p.srcIndex]
                  ? <img src={thumbs[p.srcIndex]} alt={`Page ${i + 1}`} className="w-full" style={{ transform: `rotate(${p.rotate}deg)` }} />
                  : <div className="flex h-24 items-center justify-center text-xs font-bold text-slate-400">Blank</div>}
                <span className="block bg-slate-900/80 py-0.5 text-[11px] font-bold text-white">{i + 1}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button className={`${btn} justify-center bg-white shadow dark:bg-slate-800`} onClick={() => movePage(-1)} title="Move page up"><ChevronUp size={15} /></button>
            <button className={`${btn} justify-center bg-white shadow dark:bg-slate-800`} onClick={() => movePage(1)} title="Move page down"><ChevronDown size={15} /></button>
            <button className={`${btn} justify-center whitespace-nowrap bg-white shadow dark:bg-slate-800`} onClick={insertBlank} title="Insert blank page after"><Plus size={15} /> Page</button>
            <button className={`${btn} justify-center bg-white shadow dark:bg-slate-800`} onClick={rotatePage} title="Rotate page (extra)"><RotateCw size={15} /></button>
            <button className={`${btn} col-span-2 justify-center whitespace-nowrap bg-rose-50 text-rose-700 shadow dark:bg-rose-950`} onClick={deletePage}><Trash2 size={15} /> Delete page</button>
          </div>
        </div>

        {/* canvas */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto rounded-2xl bg-slate-200/70 dark:bg-slate-900/70">
          <div className="flex min-h-full min-w-full p-4">
          {page && (
            <div className="relative m-auto shrink-0 bg-white shadow-2xl"
              style={{ width: dispW * scale, height: dispH * scale }}>
            <div className="absolute left-1/2 top-1/2"
              style={{
                width: page.width * scale, height: page.height * scale,
                transform: `translate(-50%, -50%) rotate(${page.rotate}deg)`,
              }}>
              {page.srcIndex !== null
                ? <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
                : <div className="absolute inset-0 flex items-center justify-center text-sm font-bold text-slate-300">Blank page</div>}
              <div ref={overlayRef} className="absolute inset-0 touch-none"
                style={{ cursor: tool === "select" ? "default" : "crosshair" }}
                onPointerDown={onOverlayDown} onPointerMove={onOverlayMove} onPointerUp={onOverlayUp}>
                {/* clickable original text */}
                {tool === "select" && pageText.map((t, i) => (
                  <div key={i}
                    title={t.garbled ? "Old-font Malayalam — click and retype in Malayalam" : "Click to edit this text"}
                    onClick={(e) => { e.stopPropagation(); onTextItemClick(t); }}
                    className={`absolute rounded-sm hover:outline hover:outline-1 ${
                      t.garbled
                        ? "bg-amber-400/15 outline-dashed outline-1 outline-amber-500/70 hover:bg-amber-400/30 hover:outline-amber-600"
                        : "hover:bg-violet-400/25 hover:outline-violet-500"
                    }`}
                    style={{
                      left: t.x * scale,
                      top: (t.y - t.fontSize * 0.18) * scale,
                      width: Math.max(t.w, 14) * scale,
                      height: Math.max(t.h, t.fontSize * 1.45) * scale,
                      cursor: "text",
                    }} />
                ))}
                {/* existing form fields */}
                {pageFields.map((f) => (
                  <div key={f.name} className="absolute" style={{ left: f.x * scale, top: f.y * scale, width: f.w * scale, height: f.h * scale }}>
                    {f.kind === "checkbox" ? (
                      <input type="checkbox" className="h-full w-full accent-violet-600"
                        checked={formValues[f.name] === "true"}
                        onChange={(e) => commit({ formValues: { ...formValues, [f.name]: String(e.target.checked) } })} />
                    ) : f.kind === "dropdown" ? (
                      <select className="h-full w-full rounded border border-violet-400 bg-violet-50/80 px-1 text-xs"
                        value={formValues[f.name] || ""}
                        onChange={(e) => commit({ formValues: { ...formValues, [f.name]: e.target.value } })}>
                        <option value="">—</option>
                        {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : (
                      <input className="h-full w-full rounded border border-violet-400 bg-violet-50/80 px-1 text-xs"
                        value={formValues[f.name] || ""} placeholder={f.name}
                        onChange={(e) => setFormValues({ ...formValues, [f.name]: e.target.value })}
                        onBlur={() => commit({ formValues })} />
                    )}
                  </div>
                ))}
                {/* edits */}
                {pageEdits.map((e) => (
                  <EditView key={e.id} e={e} scale={scale} selected={e.id === selectedId}
                    onSelect={(ev) => {
                      ev.stopPropagation();
                      setSelectedId(e.id);
                      const p = toPage(ev as any);
                      dragRef.current = { kind: "move", id: e.id, start: p, orig: { x: e.x, y: e.y } };
                    }}
                    onDouble={() => { if (e.type === "text" || e.type === "note") setInlineEdit({ id: e.id, value: e.text || "" }); }} />
                ))}
                {dragBox && (
                  <div className="pointer-events-none absolute border-2 border-dashed border-violet-600 bg-violet-400/20"
                    style={{ left: dragBox.x * scale, top: dragBox.y * scale, width: dragBox.w * scale, height: dragBox.h * scale }} />
                )}
                {inlineEdit && (() => {
                  const e = edits.find((x) => x.id === inlineEdit.id);
                  if (!e) return null;
                  return (
                    <div className="absolute z-20 flex items-start gap-1"
                      style={{ left: e.x * scale, top: e.y * scale }}>
                      <textarea autoFocus value={inlineEdit.value} rows={2} lang="ml" dir="auto"
                        placeholder="ഇവിടെ ടൈപ്പ് ചെയ്യൂ / Type here"
                        onFocus={(ev) => { if (ev.target.value === "Type here" || ev.target.value === "Note") ev.target.select(); }}
                        onChange={(ev) => setInlineEdit({ id: e.id, value: ev.target.value })}
                        onKeyDown={(ev) => {
                          if (ev.key === "Enter" && !ev.shiftKey) {
                            ev.preventDefault();
                            updateEdit(e.id, { text: inlineEdit.value, w: Math.max(e.w, inlineEdit.value.length * (e.fontSize || 14) * 0.55) });
                            setInlineEdit(null);
                          }
                          if (ev.key === "Escape") {
                            // Cancelling an empty retype removes the cover again.
                            if (!inlineEdit.value && !e.text) {
                              commit({ edits: edits.filter((x) => x.id !== e.id) });
                              setSelectedId(null);
                            }
                            setInlineEdit(null);
                          }
                        }}
                        className="rounded border-2 border-violet-600 bg-white px-1 shadow-xl outline-none"
                        style={{
                          fontSize: Math.max((e.fontSize || 14) * scale, 13),
                          width: Math.max(e.w * scale, 220),
                          fontFamily: ML_FONT_STACK,
                          fontWeight: e.bold ? 700 : 400,
                          lineHeight: 1.35,
                        }} />
                      <button className="rounded-full bg-emerald-600 p-1.5 text-white shadow"
                        onClick={() => { updateEdit(e.id, { text: inlineEdit.value }); setInlineEdit(null); }}>
                        <Check size={14} />
                      </button>
                    </div>
                  );
                })()}
              </div>
            </div>
            </div>
          )}
          </div>
        </div>
          <p className="mt-2 shrink-0 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">{hint}</p>
          {status && <p className="mt-1 shrink-0 text-center text-xs font-bold text-violet-700 dark:text-violet-300">{status}</p>}
        </div>

        {/* options panel */}
        <div className="hidden min-h-0 w-56 shrink-0 space-y-3 overflow-y-auto lg:block">
          <div className="rounded-2xl bg-white p-3 shadow dark:bg-slate-800">
            <h3 className="mb-2 text-xs font-black uppercase tracking-wider text-slate-500">Options</h3>
            {(tool === "text" || tool === "select" || tool === "note") && (
              <div className="space-y-2 text-xs font-semibold">
                <label className="block">Font
                  <select value={optFont} onChange={(e) => setOptFont(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-900">
                    <option>Helvetica</option><option>Times</option><option>Courier</option>
                  </select>
                </label>
                <p className="text-[11px] font-normal text-slate-400">Malayalam text automatically uses Noto Sans Malayalam.</p>
                <label className="block">Size
                  <input type="number" min={6} max={96} value={optSize}
                    onChange={(e) => setOptSize(Number(e.target.value) || 14)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-900" />
                </label>
                <div className="flex items-center gap-2">
                  <button className={`${btn} ${optBold ? "bg-violet-600 text-white" : "bg-slate-100 dark:bg-slate-700"}`} onClick={() => setOptBold(!optBold)}>B</button>
                  <button className={`${btn} italic ${optItalic ? "bg-violet-600 text-white" : "bg-slate-100 dark:bg-slate-700"}`} onClick={() => setOptItalic(!optItalic)}>I</button>
                  <input type="color" value={optColor} onChange={(e) => setOptColor(e.target.value)} className="h-8 w-10 cursor-pointer rounded" />
                </div>
              </div>
            )}
            {tool === "shape" && (
              <div className="space-y-2 text-xs font-semibold">
                <div className="flex flex-wrap gap-1">
                  {(["rect", "ellipse", "line", "arrow", "check", "cross"] as const).map((s) => (
                    <button key={s} onClick={() => setOptShape(s)}
                      className={`${btn} capitalize ${optShape === s ? "bg-violet-600 text-white" : "bg-slate-100 dark:bg-slate-700"}`}>{s}</button>
                  ))}
                </div>
                <label className="flex items-center gap-2"><input type="checkbox" checked={optFill} onChange={(e) => setOptFill(e.target.checked)} /> Fill</label>
                <input type="color" value={optColor} onChange={(e) => setOptColor(e.target.value)} className="h-8 w-10 cursor-pointer rounded" />
              </div>
            )}
            {tool === "highlight" && (
              <div className="flex flex-wrap gap-1 text-xs font-semibold">
                {(["highlight", "underline", "strikeout", "draw"] as const).map((s) => (
                  <button key={s} onClick={() => setOptAnnot(s)}
                    className={`${btn} capitalize ${optAnnot === s ? "bg-violet-600 text-white" : "bg-slate-100 dark:bg-slate-700"}`}>{s}</button>
                ))}
                <input type="color" value={optColor} onChange={(e) => setOptColor(e.target.value)} className="h-8 w-10 cursor-pointer rounded" />
              </div>
            )}
            {tool === "link" && (
              <label className="block text-xs font-semibold">URL
                <input value={optUrl} onChange={(e) => setOptUrl(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-900" />
              </label>
            )}
            {tool === "field" && (
              <div className="space-y-2 text-xs font-semibold">
                <label className="block">Field type
                  <select value={optFieldKind} onChange={(e) => setOptFieldKind(e.target.value as any)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-900">
                    <option value="text">Text field</option>
                    <option value="checkbox">Checkbox</option>
                    <option value="dropdown">Dropdown</option>
                    <option value="date">Date field</option>
                    <option value="signature">Signature field</option>
                  </select>
                </label>
                <label className="block">Field name
                  <input value={optFieldName} onChange={(e) => setOptFieldName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-900" />
                </label>
                {optFieldKind === "dropdown" && (
                  <label className="block">Options (comma separated)
                    <input value={optFieldOptions} onChange={(e) => setOptFieldOptions(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-900" />
                  </label>
                )}
              </div>
            )}
            {tool === "whiteout" && <p className="text-xs text-slate-500">Covers the area with white. The original content underneath is hidden, not removed from the file.</p>}
            {tool === "image" && <p className="text-xs text-slate-500">Choose an image, then click on the page to place it. Drag to move.</p>}
            {tool === "sign" && <p className="text-xs text-slate-500">Draw your signature, then click on the page to place it.</p>}
          </div>

          {selected && (
            <div className="rounded-2xl bg-white p-3 shadow dark:bg-slate-800">
              <h3 className="mb-2 text-xs font-black uppercase tracking-wider text-slate-500">Selected item</h3>
              {(selected.type === "text" || selected.type === "note") && (
                <div className="space-y-2 text-xs font-semibold">
                  <textarea value={selected.text || ""} rows={2} lang="ml" dir="auto"
                    style={{ fontFamily: ML_FONT_STACK }}
                    onChange={(e) => updateEdit(selected.id, { text: e.target.value }, false)}
                    onBlur={() => commit({ edits })}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-900" />
                  <label className="block">Size
                    <input type="number" min={6} max={96} value={selected.fontSize || 14}
                      onChange={(e) => updateEdit(selected.id, { fontSize: Number(e.target.value) || 14 })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-900" />
                  </label>
                  <div className="flex items-center gap-2">
                    <button className={`${btn} ${selected.bold ? "bg-violet-600 text-white" : "bg-slate-100 dark:bg-slate-700"}`}
                      onClick={() => updateEdit(selected.id, { bold: !selected.bold })}>B</button>
                    <button className={`${btn} italic ${selected.italic ? "bg-violet-600 text-white" : "bg-slate-100 dark:bg-slate-700"}`}
                      onClick={() => updateEdit(selected.id, { italic: !selected.italic })}>I</button>
                    <input type="color" value={selected.color || "#111827"}
                      onChange={(e) => updateEdit(selected.id, { color: e.target.value }, false)}
                      onBlur={() => commit({ edits })} className="h-8 w-10 cursor-pointer rounded" />
                  </div>
                </div>
              )}
              {(selected.type === "image" || selected.type === "field" || selected.type === "whiteout" || selected.type === "shape") && (
                <label className="block text-xs font-semibold">Width
                  <input type="range" min={20} max={page ? page.width : 600} value={selected.w}
                    onChange={(e) => {
                      const w = Number(e.target.value);
                      updateEdit(selected.id, { w, h: selected.h * (w / selected.w) }, false);
                    }}
                    onMouseUp={() => commit({ edits })} className="w-full accent-violet-600" />
                </label>
              )}
              <button className={`${btn} mt-2 w-full justify-center bg-rose-50 text-rose-700 dark:bg-rose-950`}
                onClick={() => { commit({ edits: edits.filter((e) => e.id !== selected.id) }); setSelectedId(null); }}>
                <Trash2 size={15} /> Delete item
              </button>
            </div>
          )}
          <p className="flex items-start gap-1.5 px-1 text-[11px] text-slate-400">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-500" />
            Processed entirely in this browser. Nothing is uploaded.
          </p>
        </div>
      </div>

      {showSign && (
        <SignaturePad
          onCancel={() => setShowSign(false)}
          onDone={(dataUrl) => {
            pendingImage.current = dataUrl;
            setShowSign(false);
            setTool("sign");
            setStatus("Click on the page to place the signature.");
          }}
        />
      )}
    </div>
  );
}

function EditView({ e, scale, selected, onSelect, onDouble }: {
  e: EditItem; scale: number; selected: boolean;
  onSelect: (ev: React.PointerEvent) => void; onDouble: () => void;
}) {
  const base: React.CSSProperties = {
    left: e.x * scale, top: e.y * scale, width: Math.abs(e.w) * scale, height: Math.abs(e.h) * scale,
    outline: selected ? "2px solid #7c3aed" : undefined, cursor: "move",
  };
  const common = {
    className: "absolute select-none",
    style: base,
    onPointerDown: onSelect,
    onDoubleClick: onDouble,
  };
  switch (e.type) {
    case "whiteout":
      return <div {...common} style={{ ...base, background: e.coverColor || "#fff" }} />;
    case "highlight":
      return <div {...common} style={{ ...base, background: e.color || "#fde047", opacity: 0.4 }} />;
    case "underline":
      return <div {...common} style={{ ...base, borderBottom: `2px solid ${e.color || "#111"}` }} />;
    case "strikeout":
      return <div {...common}><div style={{ position: "absolute", top: "50%", left: 0, right: 0, borderTop: `2px solid ${e.color || "#111"}` }} /></div>;
    case "text":
    case "note":
      return (
        <div {...common} style={{
          ...base, height: "auto", minHeight: Math.abs(e.h) * scale,
          background: e.cover ? (e.coverColor || "#fff") : e.type === "note" ? "#fef9c3" : "transparent",
          boxShadow: e.cover ? `0 0 0 ${Math.max(2, (e.fontSize || 14) * scale * 0.3)}px ${e.coverColor || "#fff"}` : undefined,
          color: e.color || "#111827",
          fontSize: (e.fontSize || 14) * scale,
          fontWeight: e.bold ? 700 : 400,
          fontStyle: e.italic ? "italic" : "normal",
          fontFamily: hasMalayalam(e.text || "")
            ? ML_FONT_STACK
            : e.fontFamily === "Times" ? `Georgia, serif, ${ML_FONT_STACK}` : e.fontFamily === "Courier" ? `monospace, ${ML_FONT_STACK}` : `system-ui, sans-serif, ${ML_FONT_STACK}`,
          lineHeight: 1.25, whiteSpace: "pre-wrap", wordBreak: "break-word",
        }}>{e.text}</div>
      );
    case "image":
      return <img {...common} src={e.imageData} alt="" draggable={false} />;
    case "field":
      return (
        <div {...common} style={{ ...base, border: "1.5px dashed #7c3aed", background: "rgba(124,58,237,0.08)" }}
          className="absolute flex items-center justify-center text-[10px] font-bold text-violet-700 select-none">
          {e.fieldKind}: {e.fieldName}
        </div>
      );
    case "link":
      return <div {...common} style={{ ...base, border: "1.5px dashed #0284c7", background: "rgba(2,132,199,0.10)" }} title={e.url} />;
    case "draw": {
      const pts = (e.points || []).map((p) => `${p.x * scale},${p.y * scale}`).join(" ");
      return (
        <svg className="absolute inset-0 h-full w-full" style={{ pointerEvents: "none" }}>
          <polyline points={pts} fill="none" stroke={e.color || "#111"} strokeWidth={2} />
        </svg>
      );
    }
    case "shape": {
      const c = e.color || "#111827";
      if (e.shape === "ellipse")
        return <div {...common} style={{ ...base, border: `2px solid ${c}`, borderRadius: "50%", background: e.fill ? c : "transparent" }} />;
      if (e.shape === "rect")
        return <div {...common} style={{ ...base, border: `2px solid ${c}`, background: e.fill ? c : "transparent" }} />;
      const x1 = e.x * scale, y1 = e.y * scale, x2 = (e.x + e.w) * scale, y2 = (e.y + e.h) * scale;
      return (
        <svg className="absolute inset-0 h-full w-full" style={{ pointerEvents: "none" }}>
          {e.shape === "check" ? (
            <polyline fill="none" stroke={c} strokeWidth={3}
              points={`${x1},${y1 + Math.abs(e.h) * scale * 0.55} ${x1 + Math.abs(e.w) * scale * 0.38},${y1 + Math.abs(e.h) * scale} ${x1 + Math.abs(e.w) * scale},${y1}`} />
          ) : e.shape === "cross" ? (
            <>
              <line x1={x1} y1={y1} x2={x1 + Math.abs(e.w) * scale} y2={y1 + Math.abs(e.h) * scale} stroke={c} strokeWidth={3} />
              <line x1={x1} y1={y1 + Math.abs(e.h) * scale} x2={x1 + Math.abs(e.w) * scale} y2={y1} stroke={c} strokeWidth={3} />
            </>
          ) : (
            <>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={c} strokeWidth={2.5} />
              {e.shape === "arrow" && <circle cx={x2} cy={y2} r={4} fill={c} />}
            </>
          )}
        </svg>
      );
    }
    default:
      return null;
  }
}

function SignaturePad({ onDone, onCancel }: { onDone: (d: string) => void; onCancel: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const pos = (ev: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: (ev.clientX - r.left) * (ref.current!.width / r.width), y: (ev.clientY - r.top) * (ref.current!.height / r.height) };
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="max-h-[calc(100dvh-1rem)] w-full max-w-lg overflow-hidden rounded-3xl bg-white p-5 shadow-2xl dark:bg-slate-800">
        <h3 className="text-base font-black">Draw your signature</h3>
        <canvas ref={ref} width={640} height={240}
          className="mt-3 w-full touch-none rounded-2xl border-2 border-dashed border-violet-300 bg-white"
          onPointerDown={(ev) => {
            drawing.current = true;
            const ctx = ref.current!.getContext("2d")!;
            const p = pos(ev); ctx.beginPath(); ctx.moveTo(p.x, p.y);
            ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.strokeStyle = "#1e1b4b";
          }}
          onPointerMove={(ev) => {
            if (!drawing.current) return;
            const ctx = ref.current!.getContext("2d")!;
            const p = pos(ev); ctx.lineTo(p.x, p.y); ctx.stroke();
          }}
          onPointerUp={() => { drawing.current = false; }} />
        <div className="mt-4 flex justify-end gap-2">
          <button className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-bold dark:bg-slate-700"
            onClick={() => ref.current!.getContext("2d")!.clearRect(0, 0, 640, 240)}>Clear</button>
          <button className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-bold dark:bg-slate-700" onClick={onCancel}>Cancel</button>
          <button className="rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-sm font-black text-white"
            onClick={() => onDone(ref.current!.toDataURL("image/png"))}>Add to page</button>
        </div>
      </div>
    </div>
  );
}
