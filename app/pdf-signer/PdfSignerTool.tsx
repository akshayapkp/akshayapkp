"use client";

/* PDF Signer — place photo & signature on PDF pages (UTI PAN form
   preset or any PDF), fully in-browser. Reference form:
   akshayaapp.com/pdf_signer, plus draw/type signature, text/date
   stamps, zoom, print and share. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FileSignature, Upload, ImagePlus, PenLine, Type, CalendarDays,
  Undo2, Redo2, Copy, ClipboardPaste, Trash2, Download, Printer,
  Share2, ZoomIn, ZoomOut, Maximize, ChevronLeft, ChevronRight,
  ShieldCheck, Loader2, X, Check,
} from "lucide-react";
import styles from "./pdf-signer.module.css";
import CreatorModal from "./CreatorModals";
import {
  type SignerMode, type SignerPage, type PlacedElement, type PreparedItem,
  type ElementKind, SIZE_TARGETS, uid, sortImageFiles, isPdfFile, isImageFile,
  imagePageSize, todayStamp, defaultPlacement, utiPreset, clampElement,
  elementOrder, loadImage, fileToDataUrl, exportOriginalPdf, exportRasterPdf,
  signedFileName,
} from "./signerCore";

const KIND_LABEL: Record<ElementKind, string> = {
  photo: "Photo", sign: "Signature", text: "Text", date: "Date",
};

export default function PdfSignerTool() {
  const [mode, setMode] = useState<SignerMode>("uti");
  const [pages, setPages] = useState<SignerPage[]>([]);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [elements, setElements] = useState<PlacedElement[]>([]);
  const [prepared, setPrepared] = useState<PreparedItem[]>([]);
  const [pageIdx, setPageIdx] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [fitZoom, setFitZoom] = useState(true);
  const [sizeIdx, setSizeIdx] = useState(0);
  const [customKb, setCustomKb] = useState("300");
  const [creator, setCreator] = useState<"photo" | "sign" | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const clipboardRef = useRef<PlacedElement | null>(null);
  const historyRef = useRef<{ past: PlacedElement[][]; future: PlacedElement[][] }>({ past: [], future: [] });
  const [, setHistTick] = useState(0);
  const dragRef = useRef<{
    mode: string; id: string; startX: number; startY: number;
    orig: PlacedElement; centreX: number; centreY: number;
  } | null>(null);

  const page = pages[pageIdx] || null;
  const selected = elements.find((e) => e.id === selectedId) || null;
  const pageElements = useMemo(
    () => (page ? elements.filter((e) => e.pageId === page.id).sort(elementOrder) : []),
    [elements, page]
  );
  const targetBytes = sizeIdx === SIZE_TARGETS.length - 1
    ? Math.max(20, Number(customKb) || 300) * 1024
    : SIZE_TARGETS[sizeIdx].bytes;

  /* ---------- history ---------- */
  const commit = useCallback((next: PlacedElement[]) => {
    historyRef.current.past.push(elements);
    if (historyRef.current.past.length > 60) historyRef.current.past.shift();
    historyRef.current.future = [];
    setElements(next);
    setHistTick((t) => t + 1);
  }, [elements]);

  const undo = useCallback(() => {
    const h = historyRef.current;
    const prev = h.past.pop();
    if (!prev) return;
    h.future.push(elements);
    setElements(prev);
    setSelectedId(null);
    setHistTick((t) => t + 1);
  }, [elements]);

  const redo = useCallback(() => {
    const h = historyRef.current;
    const next = h.future.pop();
    if (!next) return;
    h.past.push(elements);
    setElements(next);
    setSelectedId(null);
    setHistTick((t) => t + 1);
  }, [elements]);

  /* ---------- file loading ---------- */
  const loadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    setBusy("Files വായിക്കുന്നു…");
    setError("");
    try {
      const pdfs = files.filter(isPdfFile);
      const images = sortImageFiles(files.filter(isImageFile));
      const skipped = files.length - pdfs.length - images.length;
      const newPages: SignerPage[] = [];
      const names: string[] = [];

      const pdfjs = pdfs.length ? await import("pdfjs-dist") : null;
      if (pdfjs) {
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url
        ).toString();
      }
      for (const file of pdfs) {
        const bytes = await file.arrayBuffer();
        const doc = await pdfjs!.getDocument({ data: bytes.slice(0) }).promise;
        names.push(file.name);
        for (let i = 0; i < doc.numPages; i++) {
          const p = await doc.getPage(i + 1);
          const viewport = p.getViewport({ scale: 2 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          await p.render({ canvas, viewport } as never).promise;
          const renderDataUrl = canvas.toDataURL("image/jpeg", 0.92);
          const thumb = document.createElement("canvas");
          const ts = 180 / canvas.width;
          thumb.width = 180;
          thumb.height = Math.round(canvas.height * ts);
          thumb.getContext("2d")!.drawImage(canvas, 0, 0, thumb.width, thumb.height);
          const pt = p.getViewport({ scale: 1 });
          newPages.push({
            id: uid("page"), kind: "pdf", fileName: file.name,
            pdfBytes: bytes, srcIndex: i,
            renderDataUrl, thumbDataUrl: thumb.toDataURL("image/jpeg", 0.8),
            width: pt.width, height: pt.height,
          });
        }
      }
      for (const file of images) {
        const dataUrl = await fileToDataUrl(file);
        const img = await loadImage(dataUrl);
        const size = imagePageSize(img.naturalWidth, img.naturalHeight);
        names.push(file.name);
        newPages.push({
          id: uid("page"), kind: "image", fileName: file.name,
          renderDataUrl: dataUrl, thumbDataUrl: dataUrl,
          width: size.width, height: size.height,
        });
      }
      if (!newPages.length) {
        setError("PDF അല്ലെങ്കിൽ JPG/PNG/WEBP image തിരഞ്ഞെടുക്കൂ.");
        return;
      }
      setPages((prev) => [...prev, ...newPages]);
      setFileNames((prev) => [...prev, ...names]);
      if (!pages.length) setPageIdx(0);
      setNotice(`${newPages.length} page(s) added${skipped ? ` · ${skipped} file(s) skipped` : ""}.`);
    } catch {
      setError("ആ file വായിക്കാൻ കഴിഞ്ഞില്ല. PDF കേടായതാണോ എന്ന് നോക്കൂ.");
    } finally {
      setBusy("");
    }
  };

  /* ---------- placement ---------- */
  const placePrepared = useCallback((item: PreparedItem, targetPage?: SignerPage, at?: { x: number; y: number; w: number; h: number }) => {
    const pg = targetPage || page;
    if (!pg) return null;
    const pos = at || defaultPlacement(item.kind, item.aspect, pg);
    const el: PlacedElement = {
      id: uid(item.kind), pageId: pg.id, kind: item.kind,
      ...pos, rotation: 0, dataUrl: item.dataUrl, z: Date.now(),
    };
    return el;
  }, [page]);

  const applyUtiPreset = useCallback((photo?: PreparedItem, sign?: PreparedItem, base: PlacedElement[] = elements) => {
    if (mode !== "uti" || !pages.length) return base;
    const slots = utiPreset(pages[0]);
    let next = [...base];
    const addSlot = (key: string, item?: PreparedItem) => {
      if (!item) return;
      const slot = slots.find((s) => s.key === key);
      if (!slot) return;
      const pg = pages[slot.pageIndex];
      if (!pg) return;
      const el = placePrepared(item, pg, { x: slot.x, y: slot.y, w: slot.w, h: slot.h });
      if (el) next = [...next, el];
    };
    if (photo) { addSlot("photoLeft", photo); addSlot("photoRight", photo); }
    if (sign) { addSlot("signAcross", sign); addSlot("signPage2", sign); }
    return next;
  }, [mode, pages, elements, placePrepared]);

  const onCreatorDone = (item: PreparedItem) => {
    setCreator(null);
    setPrepared((prev) => [item, ...prev]);
    if (!page) {
      setNotice(`${KIND_LABEL[item.kind]} ready — ആദ്യം PDF/image ചേർക്കൂ, എന്നിട്ട് READY TO USE-ൽ നിന്ന് click ചെയ്യൂ.`);
      return;
    }
    if (mode === "uti") {
      const next = applyUtiPreset(item.kind === "photo" ? item : undefined, item.kind === "sign" ? item : undefined);
      commit(next);
      setNotice(item.kind === "photo"
        ? "Photo രണ്ട് box-ലും വെച്ചു. Drag ചെയ്ത് exact സ്ഥാനത്തേക്ക് നീക്കാം."
        : "Signature photo-യുടെ മുകളിലും page 2-ലും വെച്ചു. Drag ചെയ്ത് നീക്കാം.");
    } else {
      const el = placePrepared(item);
      if (el) { commit([...elements, el]); setSelectedId(el.id); }
    }
  };

  const addText = (kind: "text" | "date") => {
    if (!page) return;
    const pos = defaultPlacement(kind, 4, page);
    const el: PlacedElement = {
      id: uid(kind), pageId: page.id, kind, ...pos,
      w: kind === "date" ? 120 : 220, h: 30, rotation: 0,
      text: kind === "date" ? todayStamp() : "Text ഇവിടെ എഴുതൂ",
      fontSize: 14, color: "#111827", bold: kind === "date", z: Date.now(),
    };
    commit([...elements, el]);
    setSelectedId(el.id);
  };

  const updateElement = (id: string, patch: Partial<PlacedElement>, record = true) => {
    const next = elements.map((e) => (e.id === id ? clampElement({ ...e, ...patch }, page || e as never) : e));
    if (record) commit(next); else setElements(next);
  };

  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    commit(elements.filter((e) => e.id !== selectedId));
    setSelectedId(null);
  }, [commit, elements, selectedId]);

  const copySelected = useCallback(() => {
    if (selected) { clipboardRef.current = { ...selected }; setNotice("Copied — മറ്റൊരു page-ലേക്ക് പോയി Paste ചെയ്യാം (Ctrl+V)."); }
  }, [selected]);

  const pasteClipboard = useCallback(() => {
    const src = clipboardRef.current;
    if (!src || !page) return;
    const el: PlacedElement = {
      ...src, id: uid(src.kind), pageId: page.id,
      x: src.x + 14, y: src.y + 14, z: Date.now(),
    };
    commit([...elements, clampElement(el, page)]);
    setSelectedId(el.id);
  }, [commit, elements, page]);

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") { copySelected(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") { e.preventDefault(); pasteClipboard(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && selectedId) { e.preventDefault(); deleteSelected(); }
      else if (e.key === "Escape") setSelectedId(null);
      else if (selected && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        updateElement(selected.id, { x: selected.x + dx, y: selected.y + dy });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo, redo, copySelected, pasteClipboard, deleteSelected, selected, selectedId, elements]);

  /* ---------- fit zoom ---------- */
  const scale = useMemo(() => {
    if (!page) return 1;
    return zoom;
  }, [page, zoom]);

  const fitToWidth = useCallback(() => {
    const wrap = canvasWrapRef.current;
    if (!wrap || !page) return;
    const avail = wrap.clientWidth - 48;
    setZoom(Math.max(0.25, Math.min(1.15, avail / page.width)));
    setFitZoom(true);
  }, [page]);

  useEffect(() => { if (fitZoom) fitToWidth(); }, [pageIdx, pages.length, fitZoom, fitToWidth]);
  useEffect(() => {
    const onResize = () => { if (fitZoom) fitToWidth(); };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [fitZoom, fitToWidth]);

  /* ---------- element dragging ---------- */
  const startDrag = (mode: string, el: PlacedElement) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedId(el.id);
    const sheet = (e.currentTarget as HTMLElement).closest("[data-sheet]") as HTMLElement | null;
    const rect = sheet?.getBoundingClientRect();
    dragRef.current = {
      mode, id: el.id, startX: e.clientX, startY: e.clientY, orig: { ...el },
      centreX: rect ? rect.left + (el.x + el.w / 2) * scale : e.clientX,
      centreY: rect ? rect.top + (el.y + el.h / 2) * scale : e.clientY,
    };
    historyRef.current.past.push(elements);
    historyRef.current.future = [];
  };

  const onDragMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !page) return;
    const dx = (e.clientX - drag.startX) / scale;
    const dy = (e.clientY - drag.startY) / scale;
    const o = drag.orig;
    let patch: Partial<PlacedElement> = {};
    if (drag.mode === "move") {
      patch = { x: o.x + dx, y: o.y + dy };
    } else if (drag.mode === "rotate") {
      const ang = Math.atan2(e.clientY - drag.centreY, e.clientX - drag.centreX) * 180 / Math.PI + 90;
      let rot = ((ang % 360) + 360) % 360;
      if (rot > 180) rot -= 360;
      if (e.shiftKey) rot = Math.round(rot / 15) * 15;
      patch = { rotation: Math.round(rot * 10) / 10 };
    } else {
      // corner resize; keep aspect unless Shift (stretch)
      let w = o.w + (drag.mode.includes("e") ? dx : -dx);
      let h = o.h + (drag.mode.includes("s") ? dy : -dy);
      w = Math.max(14, w);
      if (!e.shiftKey && o.h > 0) h = w * (o.h / o.w);
      h = Math.max(10, h);
      patch = {
        w, h,
        x: drag.mode.includes("w") ? o.x + o.w - w : o.x,
        y: drag.mode.includes("n") ? o.y + o.h - h : o.y,
      };
    }
    setElements((prev) => prev.map((el) => (el.id === drag.id ? clampElement({ ...el, ...patch }, page) : el)));
  };

  const endDrag = () => { dragRef.current = null; setHistTick((t) => t + 1); };

  /* ---------- UTI badges ---------- */
  const utiNeeds = useMemo(() => {
    if (mode !== "uti" || !pages.length) return [] as string[];
    const needs: string[] = [];
    const onPage = (i: number, kind: ElementKind) =>
      pages[i] && elements.some((e) => e.pageId === pages[i].id && e.kind === kind);
    if (!onPage(0, "photo")) needs.push("Page 1: Photo + sign needed");
    else if (!onPage(0, "sign")) needs.push("Page 1: Sign needed");
    if (pages[1] && !onPage(1, "sign")) needs.push("Page 2: Sign needed");
    return needs;
  }, [mode, pages, elements]);

  /* ---------- export ---------- */
  const buildPdf = async (): Promise<Uint8Array> => {
    if (targetBytes === null) return exportOriginalPdf(pages, elements);
    const { bytes, underTarget } = await exportRasterPdf(pages, elements, targetBytes);
    if (!underTarget) {
      setNotice(`ഏറ്റവും ചെറിയ size ${Math.round(bytes.length / 1024)} KB ആണ് — target-ൽ താഴെ എത്തിയില്ല.`);
    }
    return bytes;
  };

  const download = async () => {
    if (!pages.length) return;
    setBusy("Signed PDF ഉണ്ടാക്കുന്നു…");
    setError("");
    try {
      const bytes = await buildPdf();
      const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = signedFileName(fileNames[0] || "document.pdf");
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setNotice(`Downloaded ${a.download} (${Math.round(bytes.length / 1024)} KB).`);
    } catch {
      setError("PDF ഉണ്ടാക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ.");
    } finally { setBusy(""); }
  };

  const printPdf = async () => {
    if (!pages.length) return;
    setBusy("Print തയ്യാറാക്കുന്നു…");
    try {
      const bytes = await buildPdf();
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const win = window.open(url, "_blank");
      if (!win) setError("Print window തുറക്കാൻ കഴിഞ്ഞില്ല — popup allow ചെയ്യൂ, അല്ലെങ്കിൽ Download ചെയ്ത് print ചെയ്യൂ.");
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setError("Print തയ്യാറാക്കാൻ കഴിഞ്ഞില്ല.");
    } finally { setBusy(""); }
  };

  const sharePdf = async () => {
    if (!pages.length) return;
    setBusy("Share തയ്യാറാക്കുന്നു…");
    try {
      const bytes = await buildPdf();
      const file = new File([bytes as BlobPart], signedFileName(fileNames[0] || "document.pdf"), { type: "application/pdf" });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: file.name });
      } else {
        setNotice("ഈ browser-ൽ direct share ഇല്ല — Download ചെയ്ത് WhatsApp-ൽ അയക്കൂ.");
      }
    } catch {
      /* user cancelled share */
    } finally { setBusy(""); }
  };

  const clearAll = () => {
    setPages([]); setFileNames([]); setElements([]); setPageIdx(0);
    setSelectedId(null); setNotice("");
    historyRef.current = { past: [], future: [] };
  };

  return (
    <div className={styles.root}>
      <div className={styles.shell}>
        <section className={styles.hero}>
          <div>
            <h2><FileSignature size={26} /> PDF Signer</h2>
            <p>
              Place photo &amp; signature on PDF pages — UTI PAN form അല്ലെങ്കിൽ ഏത് PDF-ലും.
              <br />
              <ShieldCheck size={14} style={{ verticalAlign: -2 }} /> എല്ലാം ഈ computer-ൽ തന്നെ നടക്കും, file ഒന്നും upload ആകില്ല.
            </p>
          </div>
          <div className={styles.heroActions}>
            <div className={styles.chips} role="group" aria-label="PDF type">
              <button type="button" className={mode === "uti" ? styles.chipActive : styles.chip}
                style={mode === "uti" ? { background: "#fff", color: "#6d28d9" } : undefined}
                onClick={() => setMode("uti")}>UTI PAN form</button>
              <button type="button" className={mode === "others" ? styles.chipActive : styles.chip}
                style={mode === "others" ? { background: "#fff", color: "#6d28d9" } : undefined}
                onClick={() => setMode("others")}>Others</button>
            </div>
          </div>
        </section>

        {error && <p className={styles.error}>{error}</p>}
        {notice && <p className={styles.warn}>{notice}</p>}
        {busy && <p className={styles.warn}><Loader2 size={15} style={{ verticalAlign: -2 }} /> {busy}</p>}

        <section className={styles.card}>
          <div className={styles.rowFlex} style={{ justifyContent: "space-between" }}>
            <div className={styles.rowFlex}>
              <button type="button" className={styles.btnPrimary} onClick={() => fileRef.current?.click()}>
                <Upload size={16} /> Choose PDF / Images
              </button>
              {fileNames.length > 0 && (
                <span className={styles.fileChip}>
                  {fileNames[0]}{fileNames.length > 1 ? ` +${fileNames.length - 1} more` : ""}
                  <span className={styles.badge}>{pages.length} added</span>
                  <button type="button" className={styles.iconBtn} style={{ width: 28, height: 28 }}
                    onClick={clearAll} aria-label="Remove all files"><X size={14} /></button>
                </span>
              )}
              {utiNeeds.map((n) => <span key={n} className={`${styles.badge} ${styles.badgeNeed}`}>{n}</span>)}
            </div>
            <div className={styles.rowFlex}>
              <label className={styles.label} style={{ margin: 0 }} htmlFor="size-target">File size</label>
              <select id="size-target" className={styles.select} value={sizeIdx}
                onChange={(e) => setSizeIdx(Number(e.target.value))}>
                {SIZE_TARGETS.map((s, i) => <option key={s.label} value={i}>{s.label}</option>)}
              </select>
              {sizeIdx === SIZE_TARGETS.length - 1 && (
                <span className={styles.rowFlex}>
                  <input className={styles.input} style={{ width: 90 }} inputMode="numeric" value={customKb}
                    onChange={(e) => setCustomKb(e.target.value.replace(/[^\d]/g, ""))} aria-label="Custom size in KB" />
                  <span className={styles.muted}>KB</span>
                </span>
              )}
              <button type="button" className={styles.btnPrimary} disabled={!pages.length || !!busy} onClick={() => void download()}>
                <Download size={16} /> Download signed PDF
              </button>
              <button type="button" className={styles.btn} disabled={!pages.length || !!busy} onClick={() => void printPdf()}>
                <Printer size={16} /> Print
              </button>
              <button type="button" className={styles.btn} disabled={!pages.length || !!busy} onClick={() => void sharePdf()}>
                <Share2 size={16} /> Share / WhatsApp
              </button>
            </div>
          </div>
          {targetBytes !== null && (
            <p className={styles.warn} style={{ marginTop: 12 }}>
              ⚠ Size കുറയ്ക്കുമ്പോൾ pages image ആയി മാറും — PDF-ലെ text select ചെയ്യാൻ കഴിയില്ല.
              Original size-ൽ text selectable ആയി തന്നെ നിലനിൽക്കും.
            </p>
          )}

          {!pages.length && (
            <div
              className={`${styles.dropzone} ${dragOver ? styles.dropDrag : ""}`}
              style={{ marginTop: 16 }}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); void loadFiles(e.dataTransfer.files); }}
            >
              <Upload size={38} />
              <h3>PDF അല്ലെങ്കിൽ images ഇവിടെ drop ചെയ്യൂ</h3>
              <p className={styles.muted}>
                ഒന്നിലധികം PDF-ഉം images-ഉം ചേർക്കാം. Images filename order-ൽ pages ആകും.
                {mode === "uti" ? " UTI PAN form ആണെങ്കിൽ photo/sign box-കളിൽ താനേ വെക്കും." : ""}
              </p>
            </div>
          )}

          {pages.length > 0 && (
            <div className={styles.thumbs} style={{ marginTop: 14 }} aria-label="Pages">
              {pages.map((p, i) => (
                <button key={p.id} type="button"
                  className={`${styles.thumb} ${i === pageIdx ? styles.thumbActive : ""}`}
                  onClick={() => { setPageIdx(i); setSelectedId(null); }}>
                  <img src={p.thumbDataUrl} alt={`Page ${i + 1}`} />
                  Page {i + 1}
                  {mode === "uti" && i < 2 && (
                    <span className={`${styles.badge} ${styles.badgeNeed}`} style={{ display: "block", marginTop: 3, whiteSpace: "normal", fontSize: 10, lineHeight: 1.3 }}>
                      {i === 0 ? "Photo + sign" : "Sign"}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </section>

        {page && (
          <div className={styles.editorGrid}>
            <section className={styles.card}>
              <div className={styles.toolbar}>
                <button type="button" className={`${styles.toolBtn} ${styles.toolBtnPrimary}`} onClick={() => setCreator("photo")}>
                  <ImagePlus size={16} /> Photo
                </button>
                <button type="button" className={`${styles.toolBtn} ${styles.toolBtnPrimary}`} onClick={() => setCreator("sign")}>
                  <PenLine size={16} /> Sign
                </button>
                <button type="button" className={styles.toolBtn} onClick={() => addText("text")}><Type size={16} /> Text</button>
                <button type="button" className={styles.toolBtn} onClick={() => addText("date")}><CalendarDays size={16} /> Date</button>
                <span className={styles.toolSep} />
                <button type="button" className={styles.toolBtn} disabled={!historyRef.current.past.length} onClick={undo} title="Undo (Ctrl+Z)"><Undo2 size={16} /></button>
                <button type="button" className={styles.toolBtn} disabled={!historyRef.current.future.length} onClick={redo} title="Redo (Ctrl+Y)"><Redo2 size={16} /></button>
                <button type="button" className={styles.toolBtn} disabled={!selected} onClick={copySelected} title="Copy (Ctrl+C)"><Copy size={16} /></button>
                <button type="button" className={styles.toolBtn} disabled={!clipboardRef.current} onClick={pasteClipboard} title="Paste (Ctrl+V)"><ClipboardPaste size={16} /></button>
                <button type="button" className={styles.toolBtn} disabled={!selected} onClick={deleteSelected} title="Delete (Del)"><Trash2 size={16} /></button>
                <span className={styles.toolSep} />
                <button type="button" className={styles.toolBtn} disabled={pageIdx === 0}
                  onClick={() => { setPageIdx(pageIdx - 1); setSelectedId(null); }} aria-label="Previous page"><ChevronLeft size={16} /></button>
                <span className={styles.muted} style={{ fontWeight: 850 }}>{pageIdx + 1} / {pages.length}</span>
                <button type="button" className={styles.toolBtn} disabled={pageIdx >= pages.length - 1}
                  onClick={() => { setPageIdx(pageIdx + 1); setSelectedId(null); }} aria-label="Next page"><ChevronRight size={16} /></button>
                <span className={styles.toolSep} />
                <button type="button" className={styles.toolBtn} aria-label="Zoom out"
                  onClick={() => { setFitZoom(false); setZoom((z) => Math.max(0.25, z - 0.15)); }}><ZoomOut size={16} /></button>
                <span className={styles.muted} style={{ fontWeight: 850, minWidth: 46, textAlign: "center" }}>{Math.round(scale * 100)}%</span>
                <button type="button" className={styles.toolBtn} aria-label="Zoom in"
                  onClick={() => { setFitZoom(false); setZoom((z) => Math.min(2.5, z + 0.15)); }}><ZoomIn size={16} /></button>
                <button type="button" className={styles.toolBtn} onClick={fitToWidth}><Maximize size={15} /> Fit</button>
                <span style={{ flex: 1 }} />
                <button type="button" className={styles.btnPrimary} onClick={() => void download()}>
                  <Check size={16} /> Done — Download
                </button>
              </div>

              <div ref={canvasWrapRef} className={styles.canvasWrap}
                onPointerMove={onDragMove} onPointerUp={endDrag}>
                <div
                  data-sheet
                  className={styles.pageSheet}
                  style={{ width: page.width * scale, height: page.height * scale }}
                  onPointerDown={() => setSelectedId(null)}
                >
                  <img className={styles.pageImg} src={page.renderDataUrl} alt={`Page ${pageIdx + 1}`} draggable={false} />
                  {pageElements.map((el) => {
                    const isSel = el.id === selectedId;
                    return (
                      <div
                        key={el.id}
                        className={`${styles.el} ${isSel ? styles.elSelected : ""}`}
                        style={{
                          left: el.x * scale, top: el.y * scale,
                          width: el.w * scale, height: el.h * scale,
                          transform: `rotate(${el.rotation}deg)`,
                          zIndex: el.kind === "sign" ? 30 : el.kind === "photo" ? 10 : 20,
                        }}
                        onPointerDown={startDrag("move", el)}
                        role="button"
                        aria-label={`${KIND_LABEL[el.kind]} on page ${pageIdx + 1}`}
                      >
                        {el.dataUrl
                          ? <img src={el.dataUrl} alt={KIND_LABEL[el.kind]} draggable={false} />
                          : (
                            <div className={styles.elText} style={{
                              fontSize: (el.fontSize || 14) * scale,
                              color: el.color || "#111827",
                              fontWeight: el.bold ? 800 : 500,
                            }}>{el.text}</div>
                          )}
                        {isSel && (
                          <>
                            <div className={styles.rotateStem} style={{ left: "50%", top: -26, height: 26 }} />
                            <div className={`${styles.handle} ${styles.handleRotate}`}
                              style={{ left: "50%", top: -30 }} title="Drag to rotate (Shift = 15°)"
                              onPointerDown={startDrag("rotate", el)} />
                            {(["nw", "ne", "sw", "se"] as const).map((corner) => (
                              <div key={corner} className={styles.handle}
                                style={{
                                  left: corner.includes("w") ? 0 : "100%",
                                  top: corner.includes("n") ? 0 : "100%",
                                  cursor: corner === "nw" || corner === "se" ? "nwse-resize" : "nesw-resize",
                                }}
                                title="Drag to resize (Shift = stretch)"
                                onPointerDown={startDrag(corner, el)} />
                            ))}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            <aside className={styles.sidePanel}>
              <div className={styles.sideCard}>
                <h4>On this page</h4>
                {pageElements.length === 0
                  ? <p className={styles.muted}>ഈ page-ൽ ഒന്നും വെച്ചിട്ടില്ല.</p>
                  : (
                    <div className={styles.chips}>
                      {pageElements.map((el) => (
                        <button key={el.id} type="button"
                          className={`${styles.onPageChip} ${el.id === selectedId ? styles.onPageChipActive : ""}`}
                          onClick={() => setSelectedId(el.id)}>
                          {KIND_LABEL[el.kind]}
                        </button>
                      ))}
                    </div>
                  )}
                {selected && (selected.kind === "text" || selected.kind === "date") && (
                  <div style={{ marginTop: 12, display: "grid", gap: 9 }}>
                    <label className={styles.label} htmlFor="el-text" style={{ margin: 0 }}>
                      {selected.kind === "date" ? "Date" : "Text"}
                    </label>
                    <textarea id="el-text" className={styles.textarea} rows={2} value={selected.text || ""}
                      onChange={(e) => updateElement(selected.id, { text: e.target.value }, false)}
                      onBlur={() => commit(elements)} />
                    <div className={styles.sliderRow}>
                      <span>Font size</span>
                      <input type="range" min={8} max={42} value={selected.fontSize || 14} className={styles.range}
                        aria-label="Font size"
                        onChange={(e) => updateElement(selected.id, { fontSize: Number(e.target.value) }, false)}
                        onPointerUp={() => commit(elements)} />
                      <output>{selected.fontSize || 14}</output>
                    </div>
                    <div className={styles.rowFlex}>
                      <span className={styles.label} style={{ margin: 0 }}>Colour</span>
                      {["#111827", "#0a1c6e", "#b91c1c"].map((c) => (
                        <button key={c} type="button" aria-label={`Text colour ${c}`}
                          className={`${styles.swatch} ${selected.color === c ? styles.swatchActive : ""}`}
                          style={{ background: c }} onClick={() => updateElement(selected.id, { color: c })} />
                      ))}
                      <button type="button" className={selected.bold ? styles.chipActive : styles.chip}
                        onClick={() => updateElement(selected.id, { bold: !selected.bold })}>Bold</button>
                    </div>
                  </div>
                )}
                {selected && (
                  <div style={{ marginTop: 12 }}>
                    <div className={styles.sliderRow}>
                      <span>Rotate</span>
                      <input type="range" min={-45} max={45} value={Math.max(-45, Math.min(45, selected.rotation))}
                        className={styles.range} aria-label="Rotate"
                        onChange={(e) => updateElement(selected.id, { rotation: Number(e.target.value) }, false)}
                        onPointerUp={() => commit(elements)} />
                      <output>{Math.round(selected.rotation)}°</output>
                    </div>
                    <div className={styles.rowFlex}>
                      <button type="button" className={styles.btn} onClick={copySelected}><Copy size={14} /> Copy</button>
                      <button type="button" className={styles.btn} onClick={deleteSelected}><Trash2 size={14} /> Delete</button>
                    </div>
                  </div>
                )}
              </div>

              <div className={styles.sideCard}>
                <h4>Ready to use</h4>
                {prepared.length === 0
                  ? <p className={styles.muted}>Photo / Sign ഉണ്ടാക്കിയാൽ ഇവിടെ വരും. Click ചെയ്താൽ ഈ page-ൽ വെക്കാം.</p>
                  : (
                    <div className={styles.readyGrid}>
                      {prepared.map((item) => (
                        <button key={item.id} type="button" className={styles.readyItem}
                          title="Click to place on this page"
                          onClick={() => {
                            if (mode === "uti") {
                              commit(applyUtiPreset(item.kind === "photo" ? item : undefined, item.kind === "sign" ? item : undefined));
                            } else {
                              const el = placePrepared(item);
                              if (el) { commit([...elements, el]); setSelectedId(el.id); }
                            }
                          }}>
                          <img src={item.dataUrl} alt={item.label} />
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
              </div>

              <div className={styles.sideCard}>
                <h4>Tips</h4>
                <ul className={styles.tips}>
                  <li>Drag ചെയ്ത് നീക്കാം, മൂലകൾ വലിച്ച് size മാറ്റാം</li>
                  <li>മുകളിലെ round handle വലിച്ചാൽ rotate (Shift = 15°)</li>
                  <li>Shift + resize = stretch</li>
                  <li>Ctrl+C / Ctrl+V — മറ്റൊരു page-ലേക്ക് copy</li>
                  <li>Arrow keys = ചെറിയ നീക്കം, Del = delete</li>
                  <li>Ctrl+Z = undo, Esc = deselect</li>
                  <li>Signature എപ്പോഴും photo-യുടെ മുകളിൽ വരും</li>
                </ul>
              </div>
            </aside>
          </div>
        )}

        <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp"
          multiple hidden
          onChange={(e) => { if (e.target.files) void loadFiles(e.target.files); e.target.value = ""; }} />
      </div>

      {creator && (
        <CreatorModal kind={creator} onClose={() => setCreator(null)} onDone={onCreatorDone} />
      )}
    </div>
  );
}
