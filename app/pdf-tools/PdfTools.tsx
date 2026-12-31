"use client";

/**
 * PDF Tools — reference layout (akshayaonline pdf_tool): pastel
 * gradient, left "Choose Tool" panel, right pale workspace.
 * 9 modes, everything processed locally in the browser.
 * No history, no library, no server save.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown, ArrowUp, CheckCircle2, Crop, Download, FileArchive,
  FileImage, FilePlus2, FileText, Layers, Loader2, LockOpen,
  Maximize2, Merge, Scissors, ShieldCheck, Shuffle, SlidersHorizontal,
  Trash2, UploadCloud, X,
} from "lucide-react";
import {
  baseName, chunkPages, formatKB, formatSize, parsePageRanges, safeFileName,
} from "@/lib/pdf-jpg-tools/core";
import {
  compressPdf, cropPdf, extractPages, imagesToPdf, makeZip, maybeCompress,
  mergeFiles, pageThumbnails, pdfPageCount, pdfThumbnail, pdfToImagesZip,
  resizeToA4, unlockPdf, type CompressOptions, type PageCrop,
} from "@/lib/pdf-jpg-tools/pdf";
import { downloadBlob, downloadBytes } from "@/lib/pdf-jpg-tools/image";
import CropEditor from "./CropEditor";

type Mode =
  | "compress" | "merge" | "split" | "rearrange" | "crop"
  | "resize" | "image2pdf" | "pdf2image" | "unlock";

const MODES: Array<{ id: Mode; label: string; icon: typeof FileText; hint: string }> = [
  { id: "compress", label: "Compress PDF", icon: SlidersHorizontal, hint: "Shrink PDFs to an exact target size" },
  { id: "merge", label: "Merge PDFs", icon: Merge, hint: "Join PDFs and images into one file" },
  { id: "split", label: "Split PDF", icon: Scissors, hint: "Split by page ranges into a ZIP" },
  { id: "rearrange", label: "Rearrange PDF Pages", icon: Shuffle, hint: "Drag page thumbnails into order" },
  { id: "crop", label: "Crop PDF", icon: Crop, hint: "Crop box per page, placed on white A4" },
  { id: "resize", label: "Resize PDF to A4", icon: Maximize2, hint: "Fit every page onto A4" },
  { id: "image2pdf", label: "Image to PDF", icon: FilePlus2, hint: "Turn images into a PDF" },
  { id: "pdf2image", label: "PDF to Image (JPG/PNG)", icon: FileImage, hint: "Every page as an image, zipped" },
  { id: "unlock", label: "Unlock PDF", icon: LockOpen, hint: "Remove a known password, in-browser" },
];

interface ToolFile {
  id: string;
  file: File;
  name: string;
  size: number;
  bytes: Uint8Array;
  isPdf: boolean;
  thumb: string | null;
  pages: number | null;
  status: "idle" | "working" | "done" | "error";
  progress: string;
  result: { bytes: Uint8Array; note: string } | null;
  error: string;
}

const uid = () => Math.random().toString(36).slice(2, 10);
const isPdfFile = (f: File) =>
  f.type === "application/pdf" || /\.pdf$/i.test(f.name);
const isImageFile = (f: File) =>
  f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name);

const ACCEPT: Record<Mode, string> = {
  compress: "application/pdf,.pdf",
  merge: "application/pdf,.pdf,image/*",
  split: "application/pdf,.pdf",
  rearrange: "application/pdf,.pdf",
  crop: "application/pdf,.pdf",
  resize: "application/pdf,.pdf",
  image2pdf: "image/*",
  pdf2image: "application/pdf,.pdf",
  unlock: "application/pdf,.pdf",
};
const MULTI: Record<Mode, boolean> = {
  compress: true, merge: true, split: false, rearrange: false, crop: false,
  resize: true, image2pdf: true, pdf2image: false, unlock: false,
};

function RearrangeGrid({
thumbs, order, busy, onOrder, onSave,
}: {
thumbs: string[];
order: number[];
busy: string;
onOrder: (next: number[]) => void;
onSave: () => void;
}) {
const dragPage = useRef<number | null>(null);
const move = (pos: number, dir: -1 | 1) => {
  const next = [...order];
  const j = pos + dir;
  if (j < 0 || j >= next.length) return;
  [next[pos], next[j]] = [next[j], next[pos]];
  onOrder(next);
};
return (
  <div>
    <p className="mb-3 text-[13px] font-bold text-slate-500">
      Drag pages into the right order (or use the arrows), then save.
    </p>
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-6">
      {order.map((pageIdx, pos) => (
        <div
          key={`${pageIdx}-${pos}`}
          draggable
          onDragStart={() => { dragPage.current = pos; }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const from = dragPage.current;
            if (from === null || from === pos) return;
            const next = [...order];
            const [moved] = next.splice(from, 1);
            next.splice(pos, 0, moved);
            onOrder(next);
            dragPage.current = null;
          }}
          className="group cursor-grab rounded-2xl bg-white p-2 shadow-sm ring-1 ring-slate-200 transition hover:ring-indigo-300 active:cursor-grabbing"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbs[pageIdx]} alt={`Page ${pageIdx + 1}`} className="mx-auto h-32 w-full rounded-lg object-contain bg-slate-50" draggable={false} />
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-[11px] font-extrabold text-slate-500">
              #{pos + 1} · p.{pageIdx + 1}
            </span>
            <span className="flex gap-0.5">
              <button
                type="button" aria-label="Move earlier"
                className="rounded-md bg-slate-100 p-1 text-slate-600 hover:bg-indigo-100 disabled:opacity-30"
                disabled={pos === 0}
onClick={() => move(pos, -1)}
              >
                <ArrowUp size={12} />
              </button>
              <button
                type="button" aria-label="Move later"
                className="rounded-md bg-slate-100 p-1 text-slate-600 hover:bg-indigo-100 disabled:opacity-30"
                disabled={pos === order.length - 1}
onClick={() => move(pos, 1)}
              >
                <ArrowDown size={12} />
              </button>
            </span>
          </div>
        </div>
      ))}
    </div>
    <button
      type="button"
      className="mt-4 flex w-full max-w-sm items-center justify-center gap-2 rounded-full bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 px-5 py-3 text-sm font-black text-white shadow-lg shadow-indigo-300/50 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
      disabled={!!busy || !order.length}
      onClick={onSave}
    >
      {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
      Save Rearranged PDF
    </button>
  </div>
  );
}

export default function PdfTools() {
  const [mode, setMode] = useState<Mode>("compress");
  const [files, setFiles] = useState<ToolFile[]>([]);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  // Compress settings (shared by Compress + "Compress output" options)
  const [level, setLevel] = useState(60);
  const [useTarget, setUseTarget] = useState(false);
  const [targetKB, setTargetKB] = useState("");
  const [preserveText, setPreserveText] = useState(false);
  const [compressOutput, setCompressOutput] = useState(false);

  // Mode options
  const [mergeRearrange, setMergeRearrange] = useState(false);
  const [splitKind, setSplitKind] = useState<"ranges" | "every" | "chunk">("ranges");
  const [splitRanges, setSplitRanges] = useState("");
  const [splitEvery, setSplitEvery] = useState(2);
  const [keepOnlyCropped, setKeepOnlyCropped] = useState(false);
  const [keepLarger, setKeepLarger] = useState(false);
  const [imgPageSize, setImgPageSize] = useState("A4");
  const [imgLandscape, setImgLandscape] = useState(false);
  const [imgMargin, setImgMargin] = useState(10);
  const [outFormat, setOutFormat] = useState<"jpg" | "png">("jpg");
  const [outDpi, setOutDpi] = useState(200);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Rearrange / crop working state
  const [pageThumbs, setPageThumbs] = useState<string[]>([]);
  const [pageOrder, setPageOrder] = useState<number[]>([]);
  const [mergedStage, setMergedStage] = useState<Uint8Array | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [crops, setCrops] = useState<Array<PageCrop | null>>([]);
  const [rotations, setRotations] = useState<number[]>([]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 4200);
  }, []);

  const compressOpts = useCallback((): CompressOptions => ({
    mode: useTarget && Number(targetKB) > 0 ? "target" : "level",
    level,
    targetKB: Number(targetKB) || 0,
    preserveText,
  }), [useTarget, targetKB, level, preserveText]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setFiles([]);
    setPageThumbs([]);
    setPageOrder([]);
    setMergedStage(null);
    setCrops([]);
    setRotations([]);
    setCompressOutput(false);
    setBusy("");
  };

  const patchFile = useCallback((id: string, patch: Partial<ToolFile>) => {
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }, []);

  const runCompress = useCallback(
    async (list: ToolFile[]) => {
      let total = 0;
      let done = 0;
      for (const item of list) {
        patchFile(item.id, { status: "working", progress: "Starting…", error: "" });
        try {
          const res = await compressPdf(item.bytes, compressOpts(), (msg) =>
            patchFile(item.id, { progress: msg }),
          );
          total += res.bytes.length;
          done++;
          patchFile(item.id, {
            status: "done",
            progress: "",
            result: { bytes: res.bytes, note: res.note },
          });
        } catch (err) {
          patchFile(item.id, {
            status: "error",
            progress: "",
            error:
              err instanceof Error && /password/i.test(err.message)
                ? "This PDF is password-protected. Unlock it first (Unlock PDF tool)."
                : "Could not compress this PDF. It may be damaged or protected.",
          });
        }
      }
      if (done) showToast(`Compressed ${done} file(s) to ${formatKB(total)} total.`);
    },
    [compressOpts, patchFile, showToast],
  );

  const addFiles = useCallback(
    async (incoming: FileList | File[]) => {
      const list = Array.from(incoming).filter((f) =>
        mode === "merge"
          ? isPdfFile(f) || isImageFile(f)
          : mode === "image2pdf"
            ? isImageFile(f)
            : isPdfFile(f),
      );
      if (!list.length) {
        showToast(
          mode === "image2pdf"
            ? "Please choose image files (JPG, PNG, WebP…)."
            : "Please choose PDF files.",
        );
        return;
      }
      const picked = MULTI[mode] ? list : list.slice(0, 1);
      const made: ToolFile[] = [];
      for (const file of picked) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const pdf = isPdfFile(file);
        made.push({
          id: uid(),
          file,
          name: file.name,
          size: file.size,
          bytes,
          isPdf: pdf,
          thumb: pdf ? await pdfThumbnail(bytes) : URL.createObjectURL(file),
          pages: null,
          status: "idle",
          progress: "",
          result: null,
          error: "",
        });
      }
      if (MULTI[mode]) {
        setFiles((prev) => [...prev, ...made]);
      } else {
        setFiles(made);
        setPageThumbs([]);
        setPageOrder([]);
        setMergedStage(null);
        setCrops([]);
        setRotations([]);
      }
      // Page counts (best effort; protected PDFs report later)
      for (const item of made) {
        if (item.isPdf) {
          pdfPageCount(item.bytes)
            .then((n) => patchFile(item.id, { pages: n }))
            .catch(() => patchFile(item.id, { pages: null }));
        }
      }
      if (mode === "compress") {
        void runCompress(made);
      } else if (mode === "rearrange" && made[0]) {
        setBusy("Loading page thumbnails…");
        try {
          const thumbs = await pageThumbnails(made[0].bytes, 240, (d, t) =>
            setBusy(`Loading page ${d} of ${t}…`),
          );
          setPageThumbs(thumbs.map((t) => t.thumb));
          setPageOrder(thumbs.map((_, i) => i));
        } catch {
          showToast("Could not open this PDF. It may be password-protected — unlock it first.");
        } finally {
          setBusy("");
        }
      } else if (mode === "crop" && made[0]) {
        setCropOpen(true); // reference: editor opens automatically
      }
    },
    [mode, patchFile, runCompress, showToast],
  );

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.files || []);
      if (items.length) void addFiles(items);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  const removeFile = (id: string) =>
    setFiles((prev) => prev.filter((f) => f.id !== id));
  const moveFile = (index: number, dir: -1 | 1) =>
    setFiles((prev) => {
      const next = [...prev];
      const j = index + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[index], next[j]] = [next[j], next[index]];
      return next;
    });

  const first = files[0];
  const splitPreview = useMemo(() => {
    if (!first?.pages) return null;
    if (splitKind === "ranges") return parsePageRanges(splitRanges || `1-${first.pages}`, first.pages);
    if (splitKind === "every") return { groups: chunkPages(first.pages, 1), error: null };
    return { groups: chunkPages(first.pages, splitEvery), error: null };
  }, [first, splitKind, splitRanges, splitEvery]);

  /* ---------------- actions ---------------- */

  const finishDownload = async (
    bytes: Uint8Array,
    filename: string,
    successMsg: string,
  ) => {
    let out = bytes;
    if (compressOutput && mode !== "compress") {
      setBusy("Compressing output…");
      out = await maybeCompress(bytes, true, compressOpts(), setBusy);
    }
    downloadBytes(out, filename);
    showToast(successMsg);
  };

  const doMerge = async () => {
    if (files.length < 1) return;
    setBusy("Merging…");
    try {
      const merged = await mergeFiles(
        files.map((f) => ({ name: f.name, bytes: f.bytes, isPdf: f.isPdf, file: f.file })),
      );
      if (mergeRearrange) {
        setMergedStage(merged);
        setBusy("Loading merged pages…");
        const thumbs = await pageThumbnails(merged, 240, (d, t) =>
          setBusy(`Loading page ${d} of ${t}…`),
        );
        setPageThumbs(thumbs.map((t) => t.thumb));
        setPageOrder(thumbs.map((_, i) => i));
        showToast("Merged. Drag pages into order, then save.");
      } else {
        await finishDownload(merged, "merged.pdf", "Merged PDF downloaded.");
      }
    } catch {
      showToast("Merge failed. A file may be password-protected — unlock it first.");
    } finally {
      setBusy("");
    }
  };

  const doSaveRearranged = async (source: Uint8Array, filename: string) => {
    setBusy("Saving rearranged PDF…");
    try {
      const [out] = await extractPages(source, [pageOrder]);
      await finishDownload(out, filename, "Rearranged PDF downloaded.");
      if (mergedStage) setMergedStage(null);
    } catch {
      showToast("Could not save. Please try again.");
    } finally {
      setBusy("");
    }
  };

  const doSplit = async () => {
    if (!first || !splitPreview || splitPreview.error) return;
    setBusy("Splitting…");
    try {
      let parts = await extractPages(first.bytes, splitPreview.groups);
      if (compressOutput) {
        const done: Uint8Array[] = [];
        for (let i = 0; i < parts.length; i++) {
          setBusy(`Compressing part ${i + 1} of ${parts.length}…`);
          done.push(await maybeCompress(parts[i], true, compressOpts(), setBusy));
        }
        parts = done;
      }
      const base = safeFileName(baseName(first.name));
      const entries = parts.map((bytes, i) => {
        const g = splitPreview.groups[i];
        const label =
          g.length === 1 ? `page-${g[0] + 1}` : `pages-${g[0] + 1}-${g[g.length - 1] + 1}`;
        return { name: `${base}-${label}.pdf`, bytes };
      });
      const zip = await makeZip(entries);
      downloadBlob(zip, `${base}-split.zip`);
      showToast(`Split into ${entries.length} PDF(s) — ZIP downloaded.`);
    } catch {
      showToast("Split failed. The PDF may be password-protected.");
    } finally {
      setBusy("");
    }
  };

  const doCrop = async () => {
    if (!first) return;
    setBusy("Cropping…");
    try {
      const out = await cropPdf(first.bytes, crops, rotations, keepOnlyCropped, setBusy);
      await finishDownload(
        out,
        `${safeFileName(baseName(first.name))}-cropped.pdf`,
        "Cropped PDF downloaded.",
      );
    } catch {
      showToast("Crop failed. The PDF may be password-protected.");
    } finally {
      setBusy("");
    }
  };

  const doResize = async () => {
    if (!files.length) return;
    setBusy("Resizing to A4…");
    try {
      for (const f of files) {
        const out = await resizeToA4(f.bytes, keepLarger);
        const final = compressOutput
          ? await maybeCompress(out, true, compressOpts(), setBusy)
          : out;
        downloadBytes(final, `${safeFileName(baseName(f.name))}-A4.pdf`);
      }
      showToast(`Resized ${files.length} file(s) to A4.`);
    } catch {
      showToast("Resize failed. A file may be password-protected.");
    } finally {
      setBusy("");
    }
  };

  const doImage2Pdf = async () => {
    if (!files.length) return;
    setBusy("Creating PDF…");
    try {
      const out = await imagesToPdf(
        files.map((f) => f.file),
        imgPageSize,
        imgLandscape,
        imgMargin,
        setBusy,
      );
      await finishDownload(out, "images.pdf", "PDF created and downloaded.");
    } catch {
      showToast("Could not create the PDF from these images.");
    } finally {
      setBusy("");
    }
  };

  const doPdf2Image = async () => {
    if (!first) return;
    setBusy("Converting pages…");
    try {
      const { blob, count } = await pdfToImagesZip(
        first.bytes,
        safeFileName(baseName(first.name)),
        outFormat,
        outDpi,
        compressOutput,
        setBusy,
      );
      downloadBlob(blob, `${safeFileName(baseName(first.name))}-images.zip`);
      showToast(`Converted ${count} page(s) to ${outFormat.toUpperCase()} — ZIP downloaded.`);
    } catch {
      showToast("Conversion failed. The PDF may be password-protected.");
    } finally {
      setBusy("");
    }
  };

  const doUnlock = async () => {
    if (!first) return;
    setBusy("Unlocking in your browser…");
    try {
      const res = await unlockPdf(first.bytes, unlockPassword, setBusy);
      downloadBytes(res.bytes, `${safeFileName(baseName(first.name))}-unlocked.pdf`);
      showToast(res.note);
      patchFile(first.id, { status: "done", result: { bytes: res.bytes, note: res.note } });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Unlock failed.");
    } finally {
      setBusy("");
    }
  };

  /* ---------------- small UI pieces ---------------- */

  const primaryBtn =
    "flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 px-5 py-3 text-sm font-black text-white shadow-lg shadow-indigo-300/50 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45";
  const chip = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
      active
        ? "bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow"
        : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-indigo-300"
    }`;
  const checkRow =
    "flex cursor-pointer items-start gap-2.5 rounded-2xl bg-white/80 px-3.5 py-3 text-[13px] font-bold text-slate-700 ring-1 ring-slate-200/80 transition hover:ring-indigo-300";

  const compressControls = (withPreserve: boolean) => (
    <div className="space-y-3">
      <div>
        <div className="mb-1.5 flex items-center justify-between text-[13px] font-extrabold text-slate-700">
          <span>Compression level</span>
          <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-indigo-700">{level}%</span>
        </div>
        <input
          type="range" min={0} max={100} value={level}
          onChange={(e) => { setLevel(Number(e.target.value)); setUseTarget(false); }}
          className="w-full accent-violet-600"
          aria-label="Compression level"
        />
        <div className="flex justify-between text-[10px] font-bold text-slate-400">
          <span>Best quality</span><span>Smallest file</span>
        </div>
      </div>
      <div>
        <label className="mb-1.5 block text-[13px] font-extrabold text-slate-700">
          Target size <span className="font-semibold text-slate-400">(exact fit)</span>
        </label>
        <div className="flex items-center gap-2">
          <input
            type="number" min={8} inputMode="numeric" placeholder="Auto-fit"
            value={targetKB}
            onChange={(e) => { setTargetKB(e.target.value); setUseTarget(!!e.target.value); }}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-200"
          />
          <span className="text-sm font-extrabold text-slate-500">KB</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[100, 200, 500].map((kb) => (
            <button
              key={kb} type="button"
              className={chip(useTarget && targetKB === String(kb))}
              onClick={() => { setTargetKB(String(kb)); setUseTarget(true); }}
            >
              {kb} KB
            </button>
          ))}
          <button
            type="button"
            className={chip(!useTarget)}
            onClick={() => setUseTarget(false)}
          >
            Slider
          </button>
        </div>
        {useTarget && Number(targetKB) > 0 && (
          <p className="mt-2 text-[11px] font-semibold leading-snug text-indigo-600">
            The finished PDF will land just under {targetKB} KB — as close to it as possible.
          </p>
        )}
      </div>
      {withPreserve && (
        <label className={checkRow}>
          <input
            type="checkbox" checked={preserveText}
            onChange={(e) => setPreserveText(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-violet-600"
          />
          <span>
            Preserve text quality (clean background)
            <span className="block text-[11px] font-semibold text-slate-400">
              Keeps text selectable when the size allows; otherwise clean white-background pages.
            </span>
          </span>
        </label>
      )}
    </div>
  );

  const compressOutputToggle = (
    <div className="space-y-3">
      <label className={checkRow}>
        <input
          type="checkbox" checked={compressOutput}
          onChange={(e) => setCompressOutput(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-violet-600"
        />
        <span>Compress output</span>
      </label>
      {compressOutput && (
        <div className="rounded-2xl bg-indigo-50/70 p-3 ring-1 ring-indigo-100">
          {compressControls(false)}
        </div>
      )}
    </div>
  );

  const activeMode = MODES.find((m) => m.id === mode)!;

  return (
    <div className="h-full overflow-y-auto bg-gradient-to-br from-sky-100 via-indigo-50 to-emerald-50 text-slate-800 lg:overflow-hidden">
      <div className="mx-auto flex min-h-full w-full max-w-[1800px] flex-col px-4 py-4 sm:px-6 lg:h-full lg:min-h-0">
        <div className="mb-3 flex shrink-0 flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-slate-900">PDF Tools</h1>
            <p className="text-[13px] font-semibold text-slate-500">
              {activeMode.hint} · AKSHAYA POOKIPARAMB staff tool
            </p>
          </div>
          <p className="flex items-center gap-1.5 rounded-full bg-emerald-100/80 px-3.5 py-1.5 text-xs font-extrabold text-emerald-700 ring-1 ring-emerald-200">
            <ShieldCheck size={14} />
            Your files are secure — processed locally in your browser, never uploaded.
          </p>
        </div>

        <div className="grid flex-1 gap-4 lg:min-h-0 lg:grid-cols-[400px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
          {/* ---------- left panel ---------- */}
          <aside className="rounded-[26px] bg-white/85 p-6 shadow-xl shadow-indigo-200/40 ring-1 ring-white backdrop-blur lg:h-full lg:min-h-0 lg:overflow-y-auto">
            <label className="mb-2 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">
              Choose Tool
            </label>
            <div className="relative">
              <select
                value={mode}
                onChange={(e) => switchMode(e.target.value as Mode)}
                className="w-full appearance-none rounded-2xl border border-indigo-200 bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-3.5 text-sm font-black text-white shadow-lg shadow-indigo-300/50 outline-none"
                aria-label="Choose tool"
              >
                {MODES.map((m) => (
                  <option key={m.id} value={m.id} className="bg-white font-bold text-slate-800">
                    {m.label}
                  </option>
                ))}
              </select>
              <activeMode.icon size={18} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-white/90" />
            </div>

            <div className="mt-5 space-y-4">
              {mode === "compress" && (
                <>
                  {compressControls(true)}
                  <button
                    type="button" className={primaryBtn}
                    disabled={!files.length || files.some((f) => f.status === "working")}
                    onClick={() => void runCompress(files)}
                  >
                    {files.some((f) => f.status === "working")
                      ? <Loader2 size={16} className="animate-spin" />
                      : <SlidersHorizontal size={16} />}
                    Compress {useTarget && targetKB ? `to ${targetKB} KB` : "again"}
                  </button>
                  <p className="text-[11px] font-semibold leading-snug text-slate-400">
                    Files compress automatically when added. Change the level or target and press Compress again.
                  </p>
                </>
              )}

              {mode === "merge" && (
                <>
                  <label className={checkRow}>
                    <input
                      type="checkbox" checked={mergeRearrange}
                      onChange={(e) => setMergeRearrange(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-violet-600"
                    />
                    <span>
                      Rearrange after merging
                      <span className="block text-[11px] font-semibold text-slate-400">
                        Drag the merged pages into order before saving.
                      </span>
                    </span>
                  </label>
                  {compressOutputToggle}
                  <button type="button" className={primaryBtn} disabled={!files.length || !!busy} onClick={() => void doMerge()}>
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <Merge size={16} />}
                    Merge &amp; Download
                  </button>
                </>
              )}

              {mode === "split" && (
                <>
                  <div className="space-y-2">
                    {([
                      ["ranges", "Page ranges", "e.g. 1-3, 5, 7-9 — each range becomes one PDF"],
                      ["every", "Every page separate", "One PDF per page"],
                      ["chunk", "Every N pages", "Group pages into equal parts"],
                    ] as const).map(([id, label, hint]) => (
                      <label key={id} className={checkRow}>
                        <input
                          type="radio" name="split-kind" checked={splitKind === id}
                          onChange={() => setSplitKind(id)}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-violet-600"
                        />
                        <span>{label}<span className="block text-[11px] font-semibold text-slate-400">{hint}</span></span>
                      </label>
                    ))}
                  </div>
                  {splitKind === "ranges" && (
                    <div>
                      <input
                        value={splitRanges}
                        onChange={(e) => setSplitRanges(e.target.value)}
                        placeholder={first?.pages ? `1-${first.pages}` : "1-3, 5"}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-200"
                        aria-label="Page ranges"
                      />
                      {first?.pages ? (
                        <p className={`mt-1.5 text-[11px] font-bold ${splitPreview?.error ? "text-rose-500" : "text-slate-400"}`}>
                          {splitPreview?.error ||
                            `${first.pages} pages → ${splitPreview?.groups.length || 0} file(s) in the ZIP`}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-[11px] font-semibold text-slate-400">Add a PDF to see its page count.</p>
                      )}
                    </div>
                  )}
                  {splitKind === "chunk" && (
                    <label className="flex items-center gap-3 text-[13px] font-extrabold text-slate-700">
                      Pages per file
                      <input
                        type="number" min={1} max={500} value={splitEvery}
                        onChange={(e) => setSplitEvery(Math.max(1, Number(e.target.value) || 1))}
                        className="w-24 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold outline-none focus:border-indigo-400"
                      />
                    </label>
                  )}
                  {compressOutputToggle}
                  <button
                    type="button" className={primaryBtn}
                    disabled={!first || !!busy || !!splitPreview?.error}
                    onClick={() => void doSplit()}
                  >
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <FileArchive size={16} />}
                    Split &amp; Download (ZIP)
                  </button>
                </>
              )}

              {mode === "rearrange" && (
                <>
                  {compressOutputToggle}
                  <p className="text-[12px] font-semibold leading-snug text-slate-400">
                    Add a PDF, drag its page thumbnails into order in the workspace, then save.
                  </p>
                </>
              )}

              {mode === "crop" && (
                <>
                  <label className={checkRow}>
                    <input
                      type="checkbox" checked={keepOnlyCropped}
                      onChange={(e) => setKeepOnlyCropped(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-violet-600"
                    />
                    <span>
                      Keep only cropped area (remove white margins)
                      <span className="block text-[11px] font-semibold text-slate-400">
                        Off: each crop is placed on a white A4 sheet, ready to print directly.
                      </span>
                    </span>
                  </label>
                  {first && (
                    <button
                      type="button"
                      className="w-full rounded-full bg-white px-5 py-3 text-sm font-black text-indigo-700 ring-2 ring-indigo-200 transition hover:ring-indigo-400"
                      onClick={() => setCropOpen(true)}
                    >
                      <Crop size={15} className="mr-1.5 inline" />
                      Open crop editor
                      {crops.some(Boolean) ? ` (${crops.filter(Boolean).length} page(s) cropped)` : ""}
                    </button>
                  )}
                  {compressOutputToggle}
                  <button type="button" className={primaryBtn} disabled={!first || !!busy} onClick={() => void doCrop()}>
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <Crop size={16} />}
                    Crop &amp; Download
                  </button>
                </>
              )}

              {mode === "resize" && (
                <>
                  <label className={checkRow}>
                    <input
                      type="checkbox" checked={keepLarger}
                      onChange={(e) => setKeepLarger(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-violet-600"
                    />
                    <span>Keep original page size if larger than A4</span>
                  </label>
                  {compressOutputToggle}
                  <button type="button" className={primaryBtn} disabled={!files.length || !!busy} onClick={() => void doResize()}>
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <Maximize2 size={16} />}
                    Resize to A4 &amp; Download
                  </button>
                </>
              )}

              {mode === "image2pdf" && (
                <>
                  <div>
                    <label className="mb-1.5 block text-[13px] font-extrabold text-slate-700">Page size</label>
                    <select
                      value={imgPageSize}
                      onChange={(e) => setImgPageSize(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold outline-none focus:border-indigo-400"
                    >
                      {["A4", "A3", "A5", "Legal", "Letter", "Passport", "4x6", "5x7", "Original"].map((s) => (
                        <option key={s} value={s}>
                          {s === "Passport" ? "Passport 35×45 mm" : s === "4x6" ? "4×6 in" : s === "5x7" ? "5×7 in" : s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-2">
                    {([["Portrait", false], ["Landscape", true]] as const).map(([label, land]) => (
                      <button
                        key={label} type="button"
                        className={`${chip(imgLandscape === land)} flex-1 !py-2.5`}
                        onClick={() => setImgLandscape(land)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-3 text-[13px] font-extrabold text-slate-700">
                    Margin
                    <input
                      type="number" min={0} max={60} value={imgMargin}
                      onChange={(e) => setImgMargin(Math.max(0, Number(e.target.value) || 0))}
                      className="w-24 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold outline-none focus:border-indigo-400"
                    />
                    mm
                  </label>
                  {compressOutputToggle}
                  <button type="button" className={primaryBtn} disabled={!files.length || !!busy} onClick={() => void doImage2Pdf()}>
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <FilePlus2 size={16} />}
                    Create PDF &amp; Download
                  </button>
                </>
              )}

              {mode === "pdf2image" && (
                <>
                  <div>
                    <label className="mb-1.5 block text-[13px] font-extrabold text-slate-700">Image format</label>
                    <div className="flex gap-2">
                      {(["jpg", "png"] as const).map((f) => (
                        <button
                          key={f} type="button"
                          className={`${chip(outFormat === f)} flex-1 !py-2.5 uppercase`}
                          onClick={() => setOutFormat(f)}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[13px] font-extrabold text-slate-700">Quality (DPI)</label>
                    <div className="flex gap-2">
                      {[150, 200, 300].map((d) => (
                        <button
                          key={d} type="button"
                          className={`${chip(outDpi === d)} flex-1 !py-2.5`}
                          onClick={() => setOutDpi(d)}
                        >
                          {d} DPI
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className={checkRow}>
                    <input
                      type="checkbox" checked={compressOutput}
                      onChange={(e) => setCompressOutput(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-violet-600"
                    />
                    <span>
                      Compress output
                      <span className="block text-[11px] font-semibold text-slate-400">
                        Smaller JPG files (PNG stays lossless).
                      </span>
                    </span>
                  </label>
                  <button type="button" className={primaryBtn} disabled={!first || !!busy} onClick={() => void doPdf2Image()}>
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <FileArchive size={16} />}
                    Convert &amp; Download (ZIP)
                  </button>
                </>
              )}

              {mode === "unlock" && (
                <>
                  <div>
                    <label className="mb-1.5 block text-[13px] font-extrabold text-slate-700">
                      PDF password
                    </label>
                    <div className="flex gap-2">
                      <input
                        type={showPassword ? "text" : "password"}
                        value={unlockPassword}
                        onChange={(e) => setUnlockPassword(e.target.value)}
                        placeholder="Password of this PDF"
                        autoComplete="off"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-200"
                      />
                      <button type="button" className={chip(showPassword)} onClick={() => setShowPassword((v) => !v)}>
                        {showPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                    <p className="mt-2 text-[11px] font-semibold leading-snug text-slate-400">
                      Only remove a password you know and are allowed to remove.
                      The password and file stay in this browser — nothing is sent to any server.
                    </p>
                  </div>
                  <button type="button" className={primaryBtn} disabled={!first || !!busy} onClick={() => void doUnlock()}>
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <LockOpen size={16} />}
                    Unlock &amp; Download
                  </button>
                </>
              )}
            </div>
          </aside>

          {/* ---------- workspace ---------- */}
          <section
            className={`flex min-h-[560px] flex-col rounded-[26px] bg-cyan-50/70 p-5 shadow-inner ring-1 transition lg:h-full lg:min-h-0 lg:overflow-y-auto ${
              dragOver ? "ring-4 ring-sky-400" : "ring-white/70"
            }`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void addFiles(e.dataTransfer.files);
            }}
          >
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT[mode]}
              multiple={MULTI[mode]}
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void addFiles(e.target.files);
                e.target.value = "";
              }}
            />

            {busy && (
              <p className="mb-4 flex items-center gap-2 rounded-2xl bg-white/90 px-4 py-3 text-[13px] font-extrabold text-indigo-700 ring-1 ring-indigo-100">
                <Loader2 size={15} className="animate-spin" /> {busy}
              </p>
            )}

            {mode === "rearrange" && first && pageThumbs.length > 0 ? (
              <RearrangeGrid
                thumbs={pageThumbs} order={pageOrder} busy={busy}
                onOrder={setPageOrder}
                onSave={() => void doSaveRearranged(first.bytes, `${safeFileName(baseName(first.name))}-rearranged.pdf`)}
              />
            ) : mode === "merge" && mergedStage && pageThumbs.length > 0 ? (
              <RearrangeGrid
                thumbs={pageThumbs} order={pageOrder} busy={busy}
                onOrder={setPageOrder}
                onSave={() => void doSaveRearranged(mergedStage, "merged.pdf")}
              />
            ) : files.length === 0 ? (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="flex min-h-[500px] w-full flex-1 flex-col items-center justify-center gap-3 rounded-[22px] border-[3px] border-dashed border-sky-300 bg-white/50 px-6 text-center transition hover:border-indigo-400 hover:bg-white/80 lg:min-h-0"
              >
                <span className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-violet-600 text-white shadow-xl shadow-indigo-300/60">
                  <UploadCloud size={36} />
                </span>
                <span className="text-lg font-black text-slate-800">
                  {mode === "image2pdf"
                    ? "Drop images here, or click to choose"
                    : mode === "merge"
                      ? "Drop PDFs and images here, or click to choose"
                      : MULTI[mode]
                        ? "Drop PDF files here, or click to choose"
                        : "Drop a PDF here, or click to choose"}
                </span>
                <span className="text-[13px] font-semibold text-slate-500">
                  You can also paste with Ctrl+V. Files never leave this computer.
                </span>
                <span className="rounded-full bg-gradient-to-r from-blue-600 to-violet-600 px-6 py-2.5 text-sm font-black text-white shadow">
                  Choose files
                </span>
              </button>
            ) : (
              <>
                <div className="grid flex-1 content-start gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {files.map((f, index) => {
                    const savedPct =
                      f.result && f.size > 0
                        ? Math.round((1 - f.result.bytes.length / f.size) * 100)
                        : null;
                    return (
                      <article
                        key={f.id}
                        className="relative overflow-hidden rounded-[20px] bg-white shadow-md shadow-slate-300/40 ring-1 ring-slate-200/80 transition hover:shadow-lg"
                      >
                        <button
                          type="button" aria-label={`Remove ${f.name}`}
                          onClick={() => removeFile(f.id)}
                          className="absolute right-2.5 top-2.5 z-10 rounded-full bg-slate-900/70 p-1.5 text-white transition hover:bg-rose-600"
                        >
                          <X size={13} />
                        </button>
                        <div className="flex h-52 items-center justify-center bg-gradient-to-b from-slate-50 to-slate-100 p-3">
                          {f.thumb ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={f.thumb} alt="" className="max-h-full max-w-full rounded-md object-contain shadow" />
                          ) : (
                            <FileText size={54} className="text-indigo-300" />
                          )}
                        </div>
                        <div className="space-y-1.5 p-4">
                          <p className="truncate text-[13px] font-extrabold text-slate-800" title={f.name}>
                            {f.name}
                          </p>
                          <p className="text-xs font-bold text-slate-500">
                            Size: {formatKB(f.size)}
                            {f.pages ? ` · ${f.pages} page${f.pages === 1 ? "" : "s"}` : ""}
                            {!f.isPdf ? " · image" : ""}
                          </p>

                          {f.status === "working" && (
                            <p className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-600">
                              <Loader2 size={13} className="animate-spin" /> {f.progress || "Working…"}
                            </p>
                          )}
                          {f.status === "error" && (
                            <p className="text-xs font-bold leading-snug text-rose-600">{f.error}</p>
                          )}
                          {f.result && (
                            <div className="rounded-xl bg-emerald-50 px-3 py-2 ring-1 ring-emerald-100">
                              <p className="flex flex-wrap items-center gap-2 text-[13px] font-black text-emerald-800">
                                New: {formatKB(f.result.bytes.length)}
                                {savedPct !== null && savedPct > 0 && (
                                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-black text-white">
                                    -{savedPct}% Saved
                                  </span>
                                )}
                                {savedPct !== null && savedPct <= 0 && (
                                  <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-black text-slate-600">
                                    original size kept
                                  </span>
                                )}
                              </p>
                              <p className="mt-0.5 text-[11px] font-semibold leading-snug text-emerald-700">
                                {f.result.note}
                              </p>
                            </div>
                          )}

                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {f.result && (
                              <button
                                type="button"
                                className="flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-black text-indigo-700 ring-2 ring-indigo-200 transition hover:bg-indigo-600 hover:text-white hover:ring-indigo-600"
                                onClick={() =>
                                  downloadBytes(
                                    f.result!.bytes,
                                    mode === "unlock"
                                      ? `${safeFileName(baseName(f.name))}-unlocked.pdf`
                                      : `${safeFileName(baseName(f.name))}-compressed.pdf`,
                                  )
                                }
                              >
                                <Download size={13} /> Download
                              </button>
                            )}
                            {(mode === "merge" || mode === "image2pdf") && files.length > 1 && (
                              <>
                                <button
                                  type="button" aria-label="Move earlier" disabled={index === 0}
                                  onClick={() => moveFile(index, -1)}
                                  className="rounded-full bg-slate-100 p-2 text-slate-600 transition hover:bg-indigo-100 disabled:opacity-30"
                                >
                                  <ArrowUp size={13} />
                                </button>
                                <button
                                  type="button" aria-label="Move later" disabled={index === files.length - 1}
                                  onClick={() => moveFile(index, 1)}
                                  className="rounded-full bg-slate-100 p-2 text-slate-600 transition hover:bg-indigo-100 disabled:opacity-30"
                                >
                                  <ArrowDown size={13} />
                                </button>
                                <span className="self-center text-[11px] font-extrabold text-slate-400">
                                  #{index + 1}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}

                  {MULTI[mode] && (
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="flex min-h-[280px] flex-col items-center justify-center gap-2 rounded-[20px] border-[3px] border-dashed border-sky-300 bg-white/50 text-sm font-black text-sky-700 transition hover:border-indigo-400 hover:bg-white/80"
                    >
                      <FilePlus2 size={30} />
                      + Add files
                    </button>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {MULTI[mode] && (
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="rounded-full bg-gradient-to-r from-blue-600 to-violet-600 px-5 py-2.5 text-[13px] font-black text-white shadow transition hover:brightness-110"
                    >
                      + Add files
                    </button>
                  )}
                  {mode === "compress" && files.some((f) => f.result) && (
                    <button
                      type="button"
                      className="flex items-center gap-1.5 rounded-full bg-emerald-600 px-5 py-2.5 text-[13px] font-black text-white shadow transition hover:brightness-110"
                      onClick={() =>
                        files.forEach((f) => {
                          if (f.result) {
                            downloadBytes(
                              f.result.bytes,
                              `${safeFileName(baseName(f.name))}-compressed.pdf`,
                            );
                          }
                        })
                      }
                    >
                      <Download size={14} /> Download all
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setFiles([]);
                      setPageThumbs([]);
                      setPageOrder([]);
                      setMergedStage(null);
                      setCrops([]);
                      setRotations([]);
                    }}
                    className="flex items-center gap-1.5 rounded-full bg-rose-600 px-5 py-2.5 text-[13px] font-black text-white shadow transition hover:brightness-110"
                  >
                    <Trash2 size={14} /> Delete All
                  </button>
                  <span className="ml-auto flex items-center gap-1.5 text-xs font-bold text-slate-500">
                    <Layers size={14} />
                    {files.length} file(s) · {formatSize(files.reduce((n, f) => n + f.size, 0))} total
                  </span>
                </div>

                {mode === "crop" && first && (
                  <p className="mt-4 flex items-center gap-2 rounded-2xl bg-white/90 px-4 py-3 text-[13px] font-bold text-slate-600 ring-1 ring-slate-200">
                    <CheckCircle2 size={15} className="shrink-0 text-emerald-500" />
                    {crops.some(Boolean)
                      ? `Crop box set on ${crops.filter(Boolean).length} page(s). Press Crop & Download, or reopen the editor to adjust.`
                      : "No crop box yet — open the crop editor and draw a box on each page."}
                  </p>
                )}
                {mode === "split" && first?.pages && splitPreview && !splitPreview.error && (
                  <p className="mt-4 rounded-2xl bg-white/90 px-4 py-3 text-[13px] font-bold text-slate-600 ring-1 ring-slate-200">
                    Will create {splitPreview.groups.length} PDF(s):{" "}
                    {splitPreview.groups
                      .map((g) => (g.length === 1 ? `p.${g[0] + 1}` : `p.${g[0] + 1}–${g[g.length - 1] + 1}`))
                      .join(", ")}
                  </p>
                )}
              </>
            )}

            <p className="mt-auto shrink-0 pt-5 text-center text-[11px] font-semibold leading-relaxed text-slate-400">
              All processing happens in your browser — including Unlock, which never sends
              your file or password to a server. Nothing is saved here after you leave this page.
            </p>
          </section>
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-[60] max-w-[92vw] -translate-x-1/2 rounded-full bg-slate-900 px-5 py-3 text-center text-[13px] font-extrabold text-white shadow-2xl">
          {toast}
        </div>
      )}

      {cropOpen && first && (
        <CropEditor
          bytes={first.bytes}
          initialCrops={crops}
          initialRotations={rotations}
          onClose={() => setCropOpen(false)}
          onDone={(nextCrops, nextRotations) => {
            setCrops(nextCrops);
            setRotations(nextRotations);
            setCropOpen(false);
            showToast(
              nextCrops.some(Boolean)
                ? `Crop ready on ${nextCrops.filter(Boolean).length} page(s). Press Crop & Download.`
                : "No crop box drawn — pages will be kept full.",
            );
          }}
        />
      )}
    </div>
  );
}
