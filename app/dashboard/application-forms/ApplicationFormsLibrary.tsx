"use client";

/* Application Forms Library — upgraded 2026-12-30.
 * Blank government form PDFs from the connected Google Drive folder:
 * search, department chips, favourites, recently used (this computer),
 * preview, one-click print, download. Listing stays server-side
 * (/api/google-drive/forms); no Drive key ever reaches the browser.
 * Upload / delete / Drive connect are admin-only.
 * Favourites + view mode are per login (Area 10, /api/user-preferences)
 * with localStorage as instant-paint cache; recently-used stays
 * per-computer by design (it reflects this PC's counter work). */

import { showPopup, confirmPopup } from "@/lib/components/AppPopup";
import { useCallback, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Search, RefreshCw, FileText, UploadCloud, LayoutDashboard, Printer,
  Download, X, ChevronDown, Clock3, Star, FolderOpen,
  LoaderCircle, Trash2, LayoutGrid, List, Copy,
  Check, Eye, TriangleAlert, History, Sparkles,
} from "lucide-react";
import FormPdfViewer from "./FormPdfViewer";
import {
  ALL_DEPARTMENTS, ALL_OFFICES, DEPARTMENT_ML, FORM_DEPARTMENTS,
  departmentCounts, departmentForForm, favouriteForms, filterAndSortForms,
  formDownloadUrl, formPrintUrl, isPdfForm, prettyFormDate,
  prettyFormSize, recentlyUsedForms, recordFormUse,
  type ApplicationFormFile, type FormSortMode, type FormUsage,
} from "@/lib/application-forms-core";
import { useUserPreferences } from "@/app/components/useUserPreferences";
import type { ApplicationFormFavourites } from "@/lib/user-preferences";

type DriveFile = ApplicationFormFile;
const STAR_KEY = "applicationFormStarredIds";
const USAGE_KEY = "applicationFormUsage";
const VIEW_KEY = "applicationFormViewMode";

const loadJson = <T,>(key: string, fallback: T): T => {
  try { return JSON.parse(localStorage.getItem(key) || "") as T; } catch { return fallback; }
};

/* masterOnly (Settings > Application Forms — Master Settings):
   ONLY upload / connect Drive / manage (delete) forms. No search,
   preview, print or download library — that stays on the dashboard
   Application Forms page. Upload/connect/delete stay admin-only. */
export function ApplicationFormsLibrary({ masterOnly = false }: { masterOnly?: boolean }) {
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState(ALL_DEPARTMENTS);
  const [office, setOffice] = useState(ALL_OFFICES);
  const [sortMode, setSortMode] = useState<FormSortMode>("latest");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [starredIds, setStarredIds] = useState<string[]>([]);
  const [usage, setUsage] = useState<FormUsage>({});
  const [selected, setSelected] = useState<DriveFile | null>(null);
  const [copiedId, setCopiedId] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [printingId, setPrintingId] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [formName, setFormName] = useState("");
  const [formDepartment, setFormDepartment] = useState("");
  const [formOffice, setFormOffice] = useState("");
  const [formFile, setFormFile] = useState<File | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const prefs = useUserPreferences();
  const prefsAppliedRef = useRef(false);

  useEffect(() => {
    const user = loadJson<{ role?: string }>("loggedInUser", {});
    setIsAdmin(String(user.role || "").toLowerCase() === "admin");
    setStarredIds(loadJson<string[]>(STAR_KEY, []));
    setUsage(loadJson<FormUsage>(USAGE_KEY, {}));
    if (localStorage.getItem(VIEW_KEY) === "list") setViewMode("list");
  }, []);

  /* Per-login favourites/view replace the per-computer cache once the
     server answer lands (own panel only — never anyone else's). */
  useEffect(() => {
    if (!prefs.ready || prefsAppliedRef.current) return;
    prefsAppliedRef.current = true;
    const saved = prefs.get<ApplicationFormFavourites>("applicationFormFavourites");
    if (saved) {
      setStarredIds(saved.starredIds);
      setViewMode(saved.viewMode);
      try {
        localStorage.setItem(STAR_KEY, JSON.stringify(saved.starredIds));
        localStorage.setItem(VIEW_KEY, saved.viewMode);
      } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.ready]);

  /* Keyboard: "/" jumps to search from anywhere on the page. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(target.tagName)) {
        e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!uploadOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [uploadOpen]);

  const loadFiles = useCallback(async () => {
    setLoading(true); setNotice("");
    try {
      const response = await fetch("/api/google-drive/forms", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      const saved = loadJson<DriveFile[]>("managedApplicationFiles", []);
      if (data?.setupNeeded) {
        setSetupNeeded(true);
        setFiles(saved);
        setNotice(data.error || "Application Forms Drive setup is not complete on the server yet.");
        return;
      }
      setSetupNeeded(false);
      if (!response.ok) throw new Error(data?.error || "Google Drive request failed");
      const drive: DriveFile[] = (data.files ?? []).map((f: DriveFile) => ({ ...f, department: departmentForForm(f) }));
      const merged = drive.map((f) => {
        const local = saved.find((x) => x.id === f.id);
        return local ? { ...f, isPinned: local.isPinned, department: local.department || f.department, office: local.office } : f;
      });
      const extras = saved.filter((x) => !drive.some((f) => f.id === x.id));
      setFiles([...extras, ...merged]);
    } catch (e) {
      console.error(e);
      setFiles(loadJson<DriveFile[]>("managedApplicationFiles", []));
      setNotice("Google Drive-ൽ നിന്ന് refresh ചെയ്യാനായില്ല. ലഭ്യമായ saved list ആണ് കാണിക്കുന്നത്. (Could not refresh from Drive — showing the saved list.)");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void loadFiles(); }, [loadFiles]);

  const counts = useMemo(() => departmentCounts(files, search), [files, search]);
  const offices = useMemo(() => {
    const names = files
      .filter((f) => department === ALL_DEPARTMENTS || departmentForForm(f) === department)
      .map((f) => f.office).filter((v): v is string => Boolean(v));
    return [ALL_OFFICES, ...Array.from(new Set(names)).sort()];
  }, [files, department]);
  const visible = useMemo(
    () => filterAndSortForms(files, { search, department, office, sort: sortMode, starredIds, usage }),
    [files, search, department, office, sortMode, starredIds, usage]
  );
  const favourites = useMemo(() => favouriteForms(files, starredIds), [files, starredIds]);
  const recent = useMemo(() => recentlyUsedForms(files, usage), [files, usage]);
  const showQuickRows = !search && department === ALL_DEPARTMENTS && sortMode !== "starred" && !loading;

  const markUsed = (file: DriveFile) => {
    setUsage((current) => {
      const next = recordFormUse(current, file.id);
      try { localStorage.setItem(USAGE_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  };
  const toggleStar = (file: DriveFile) => {
    setStarredIds((current) => {
      const next = current.includes(file.id) ? current.filter((id) => id !== file.id) : [...current, file.id];
      try { localStorage.setItem(STAR_KEY, JSON.stringify(next)); } catch {}
      void prefs.save("applicationFormFavourites", { starredIds: next, viewMode });
      return next;
    });
  };
  const openFile = (f: DriveFile) => { setSelected(f); };
  const saveLocal = (next: DriveFile[]) => {
    setFiles(next);
    try { localStorage.setItem("managedApplicationFiles", JSON.stringify(next)); } catch {}
  };
  const copyName = async (f: DriveFile) => {
    try { await navigator.clipboard.writeText(f.name.replace(/\.pdf$/i, "")); setCopiedId(f.id); setTimeout(() => setCopiedId(""), 1500); } catch {}
  };
  const download = (f: DriveFile) => { markUsed(f); window.open(formDownloadUrl(f), "_blank", "noopener,noreferrer"); };

  /* One-click print: fetch the PDF through the staff server route and
     open the printer dialog. Same flow as before, now per-card too. */
  const printFile = async (file: DriveFile) => {
    if (printingId) return;
    setPrintingId(file.id); markUsed(file);
    let objectUrl = ""; let frame: HTMLIFrameElement | null = null;
    let printTimer: number | undefined; let resetTimer: number | undefined;
    let didPrint = false; let cleaned = false;
    const cleanup = (revoke = true) => {
      if (cleaned) return; cleaned = true;
      if (printTimer !== undefined) window.clearTimeout(printTimer);
      if (resetTimer !== undefined) window.clearTimeout(resetTimer);
      frame?.remove(); frame = null;
      if (revoke && objectUrl) URL.revokeObjectURL(objectUrl);
      setPrintingId("");
    };
    const triggerPrint = () => {
      if (didPrint || !frame?.contentWindow) return;
      didPrint = true;
      try { frame.contentWindow.focus(); frame.contentWindow.print(); }
      catch { if (objectUrl) window.open(objectUrl, "_blank"); }
      resetTimer = window.setTimeout(() => cleanup(false), 2500);
    };
    try {
      const response = await fetch(formPrintUrl(file), { cache: "no-store" });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || "Could not prepare the PDF for printing.");
      }
      const blob = await response.blob();
      objectUrl = URL.createObjectURL(blob);
      frame = document.createElement("iframe");
      frame.title = "Print application form";
      frame.setAttribute("aria-hidden", "true");
      frame.style.cssText = "position:fixed;left:0;bottom:0;width:1px;height:1px;border:0;opacity:0.01";
      frame.onload = () => { window.setTimeout(triggerPrint, 250); };
      frame.src = objectUrl;
      document.body.appendChild(frame);
      printTimer = window.setTimeout(triggerPrint, 1200);
      resetTimer = window.setTimeout(() => { if (!didPrint) cleanup(); }, 12000);
    } catch (error) {
      cleanup();
      void showPopup(error instanceof Error ? error.message : "Could not prepare the PDF for printing.");
    }
  };

  const applyFileNameDefaults = (name: string) => {
    setFormDepartment(departmentForForm({ name }));
    const n = name.toLowerCase();
    setFormOffice(/online|e service|e seva|portal|website/.test(n) ? "Online Services"
      : /general|office order|office use|internal/.test(n) ? "General Office" : "Common Application Forms");
  };
  const pickUploadFile = (file: File | null) => {
    setFormFile(file);
    if (file) {
      const name = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();
      setFormName(name); applyFileNameDefaults(name);
    }
  };
  const handleUpload = async () => {
    if (!formDepartment || !formOffice || !formName.trim() || !formFile) {
      setNotice("Department, Office, Form name, PDF file എന്നിവ എല്ലാം നൽകണം."); return;
    }
    if (formFile.type !== "application/pdf" && !formFile.name.toLowerCase().endsWith(".pdf")) { setNotice("PDF ഫയൽ മാത്രം തിരഞ്ഞെടുക്കുക."); return; }
    if (formFile.size > 5 * 1024 * 1024) { setNotice("ഫയലിന്റെ പരമാവധി വലുപ്പം 5 MB ആണ്."); return; }
    setUploading(true); setNotice("");
    try {
      const body = new FormData();
      body.append("file", formFile); body.append("name", formName.trim());
      body.append("department", formDepartment); body.append("office", formOffice);
      const response = await fetch("/api/google-drive/upload", { method: "POST", body });
      const result = await response.json();
      if (response.status === 401 && result.authorizeUrl) {
        setNotice(result.error || "Google Drive connect ചെയ്യണം.");
        window.location.href = result.authorizeUrl; return;
      }
      if (!response.ok) throw new Error(result.error || "Upload failed");
      const uploaded = result.file as DriveFile;
      saveLocal([{ ...uploaded, department: formDepartment, office: formOffice }, ...files.filter((f) => f.id !== uploaded.id)]);
      setSelected(uploaded); setUploadOpen(false);
      setFormFile(null); setFormName(""); setFormDepartment(""); setFormOffice("");
      setNotice("PDF Google Drive-ലേക്ക് വിജയകരമായി upload ചെയ്തു.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Upload ചെയ്യാൻ കഴിഞ്ഞില്ല.");
    } finally { setUploading(false); }
  };
  const handleDelete = async (target?: DriveFile) => {
    const victim = target || selected;
    if (!victim || !isAdmin || deleting) return;
    if (!await confirmPopup(`Delete "${victim.name}" from Google Drive? This cannot be undone from this page.`)) return;
    setDeleting(true); setNotice("");
    try {
      const response = await fetch("/api/google-drive/delete", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId: victim.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not delete document.");
      saveLocal(files.filter((file) => file.id !== victim.id));
      if (selected?.id === victim.id) setSelected(null); setNotice("Document deleted from Google Drive.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not delete document.");
    } finally { setDeleting(false); }
  };

  const starBtn = (file: DriveFile) => (
    <button onClick={(e) => { e.stopPropagation(); toggleStar(file); }}
      title={starredIds.includes(file.id) ? "Remove from Favourites" : "Add to Favourites"}
      aria-label={starredIds.includes(file.id) ? "Remove from Favourites" : "Add to Favourites"}
      className={`shrink-0 rounded-lg p-1.5 transition ${starredIds.includes(file.id) ? "text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950" : "text-slate-300 hover:bg-amber-50 hover:text-amber-500 dark:text-slate-600 dark:hover:bg-amber-950"}`}>
      <Star size={17} fill={starredIds.includes(file.id) ? "currentColor" : "none"} />
    </button>
  );

  const actionBtns = (file: DriveFile, compact = false) => (
    <div className="flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
      <button onClick={() => openFile(file)} className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-extrabold text-sky-700 transition hover:bg-sky-100 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-300 dark:hover:bg-sky-900"><Eye size={13} /> Preview</button>
      <button onClick={() => void printFile(file)} disabled={printingId === file.id} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white transition hover:bg-emerald-500 disabled:opacity-60"><Printer size={13} /> {printingId === file.id ? "Preparing…" : "Print"}</button>
      <button onClick={() => download(file)} className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white transition hover:brightness-110"><Download size={13} />{compact ? "" : " Download"}</button>
      <button onClick={() => void copyName(file)} title="Copy form name" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-bold text-slate-500 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700">{copiedId === file.id ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}</button>
    </div>
  );

  const formCard = (file: DriveFile) => {
    const dept = departmentForForm(file);
    const active = selected?.id === file.id;
    if (viewMode === "list") return (
      <div key={file.id} onClick={() => openFile(file)}
        className={`flex cursor-pointer flex-wrap items-center gap-3 rounded-2xl border p-3 transition hover:-translate-y-px hover:shadow-md ${active ? "border-sky-400 bg-sky-50 shadow-sm dark:border-sky-600 dark:bg-sky-950/60" : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"}`}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-50 to-rose-100 text-rose-500 dark:from-rose-950 dark:to-rose-900"><FileText size={21} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-slate-800 dark:text-slate-100">{file.name}</span>
          <span className="mt-0.5 block truncate text-[11px] text-slate-500 dark:text-slate-400">{dept} · {DEPARTMENT_ML[dept] || ""}{file.office ? ` · ${file.office}` : ""}{file.size ? ` · ${prettyFormSize(file.size)}` : ""}{prettyFormDate(file.modifiedTime) ? ` · ${prettyFormDate(file.modifiedTime)}` : ""}</span>
        </span>
        {starBtn(file)}{actionBtns(file, true)}
      </div>
    );
    return (
      <div key={file.id} onClick={() => openFile(file)}
        className={`flex cursor-pointer flex-col gap-2.5 rounded-2xl border p-3.5 transition hover:-translate-y-0.5 hover:shadow-lg ${active ? "border-sky-400 bg-sky-50 shadow-md dark:border-sky-600 dark:bg-sky-950/60" : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"}`}>
        <div className="flex items-start gap-2.5">
          {file.thumbnailLink
            ? <img src={file.thumbnailLink} alt="" className="h-14 w-11 shrink-0 rounded-lg border border-slate-200 bg-white object-cover object-top dark:border-slate-700" />
            : <span className="flex h-14 w-11 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-rose-50 to-rose-100 text-rose-500 dark:from-rose-950 dark:to-rose-900"><FileText size={24} /></span>}
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-[13px] font-bold leading-4 text-slate-800 dark:text-slate-100">{file.name}</span>
            <span className="mt-1 inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">{dept} · {DEPARTMENT_ML[dept] || ""}</span>
          </span>
          {starBtn(file)}
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {isPdfForm(file) ? "PDF" : "Document"}{file.size ? ` · ${prettyFormSize(file.size)}` : ""}{prettyFormDate(file.modifiedTime) ? ` · ${prettyFormDate(file.modifiedTime)}` : ""}{file.office ? ` · ${file.office}` : ""}
        </p>
        <div className="mt-auto">{actionBtns(file)}</div>
      </div>
    );
  };

  const quickRow = (title: string, ml: string, icon: ReactNode, list: DriveFile[]) => list.length > 0 && (
    <div className="rounded-2xl border border-slate-200 bg-white/80 p-3 dark:border-slate-700 dark:bg-slate-900/80">
      <div className="mb-2 flex items-center gap-2 text-xs font-black text-slate-700 dark:text-slate-200">{icon} {title} <span className="font-bold text-slate-400">· {ml}</span></div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {list.map((f) => (
          <button key={f.id} onClick={() => openFile(f)} title={f.name}
            className="flex w-44 shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 text-left transition hover:border-sky-300 hover:shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:hover:border-sky-700">
            <FileText size={17} className="shrink-0 text-rose-500" />
            <span className="line-clamp-2 text-[11px] font-bold leading-3.5 text-slate-700 dark:text-slate-200">{f.name}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const sortBtn = (mode: FormSortMode, label: string, icon: ReactNode) => (
    <button onClick={() => setSortMode(mode)}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-extrabold transition ${sortMode === mode ? "border-transparent bg-gradient-to-r from-amber-400 to-orange-500 text-white shadow" : "border-slate-200 bg-white text-slate-600 hover:border-amber-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>
      {icon} {label}
    </button>
  );

  return (
    <main className="staff-fill -mt-6 bg-gradient-to-br from-sky-50 via-indigo-50/60 to-violet-50 p-2 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950 sm:p-3">
      <div className="staff-fill-main mx-auto flex w-full max-w-[1700px] flex-col gap-3">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-white/70 bg-white/85 px-4 py-3.5 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/85">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-gradient-to-br from-sky-500 via-indigo-600 to-violet-600 p-2.5 text-white shadow-md"><FolderOpen size={24} /></div>
            <div>
              <h1 className="text-lg font-black tracking-tight text-slate-900 dark:text-white sm:text-xl">
                {masterOnly ? "Application Forms — Master Settings" : "Application Forms"} <span className="ml-1 rounded-full bg-sky-100 px-2 py-0.5 align-middle text-[11px] font-extrabold text-sky-700 dark:bg-sky-950 dark:text-sky-300">{files.length} forms</span>
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">{masterOnly ? "Master settings മാത്രം — form PDF upload, Google Drive connect, delete. Search / preview / print dashboard-ലെ Application Forms page-ൽ." : "Blank government form PDFs — search, preview, print for customers · അപേക്ഷാ ഫോമുകൾ · AKSHAYA POOKIPARAMB"}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void loadFiles()} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-600 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh</button>
            {isAdmin && <>
              <a href="/api/google-drive/auth" className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-4 py-2.5 text-xs font-extrabold text-emerald-700 shadow-sm transition hover:bg-emerald-50 dark:border-emerald-900 dark:bg-slate-800 dark:text-emerald-300 dark:hover:bg-emerald-950">Connect Google Drive</a>
              <button onClick={() => { setNotice(""); setUploadOpen(true); }} className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2.5 text-xs font-extrabold text-white shadow transition hover:brightness-110"><UploadCloud size={15} /> Upload Form</button>
            </>}
            {masterOnly ? <a href="/dashboard/settings" className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-blue-500 to-violet-600 px-4 py-2.5 text-xs font-extrabold text-white shadow transition hover:brightness-110"><LayoutDashboard size={15} /> All Settings</a> : <a href="/dashboard" className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-blue-500 to-violet-600 px-4 py-2.5 text-xs font-extrabold text-white shadow transition hover:brightness-110"><LayoutDashboard size={15} /> Dashboard</a>}
          </div>
        </header>

        {notice && (
          <div role="status" className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-xs leading-5 ${setupNeeded ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200" : "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-200"}`}>
            <TriangleAlert size={15} className="mt-0.5 shrink-0" /><span>{notice}</span>
          </div>
        )}


        {masterOnly && (
          <section className="staff-fill-main flex flex-col rounded-3xl border border-white/70 bg-white/85 p-4 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/85 sm:p-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-black">
              <span className="rounded-full bg-sky-100 px-3 py-1.5 text-sky-700 dark:bg-sky-950 dark:text-sky-300">{files.length} forms in library</span>
              <span className={`rounded-full px-3 py-1.5 ${setupNeeded ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"}`}>
                {setupNeeded ? "Drive setup incomplete — Connect Google Drive / server setup വേണം" : "Google Drive connected ✓"}
              </span>
              {!isAdmin && <span className="rounded-full bg-rose-100 px-3 py-1.5 text-rose-700 dark:bg-rose-950 dark:text-rose-300">Admin only — upload / connect / delete admin-ന് മാത്രം</span>}
            </div>
            <p className="mt-3 text-xs leading-5 text-slate-500 dark:text-slate-400">
              പുതിയ form ചേർക്കാൻ മുകളിൽ <b>Upload Form</b>, Drive account മാറ്റാൻ <b>Connect Google Drive</b>.
              Form നീക്കാൻ താഴെ list-ൽ <b>Delete</b>. Customer-ന് form search ചെയ്ത് print എടുക്കുന്നത് dashboard-ലെ Application Forms page-ൽ നിന്നാണ് — ഇവിടെ അല്ല.
            </p>
            <div className="mt-4 flex flex-1 flex-col divide-y divide-slate-100 rounded-2xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
              {loading ? <p className="flex flex-1 items-center justify-center px-4 py-8 text-center text-sm font-bold text-slate-400">Loading forms…</p>
              : files.length ? files.map((f) => (
                <div key={f.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <FileText size={17} className="shrink-0 text-rose-500" />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[13px] text-slate-800 dark:text-slate-100">{f.name}</b>
                    <span className="text-[11px] text-slate-400">{departmentForForm(f)}{f.office ? ` · ${f.office}` : ""}{f.size ? ` · ${prettyFormSize(f.size)}` : ""}{prettyFormDate(f.modifiedTime) ? ` · ${prettyFormDate(f.modifiedTime)}` : ""}</span>
                  </span>
                  {isAdmin && <button onClick={() => void handleDelete(f)} disabled={deleting} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-extrabold text-rose-600 transition hover:bg-rose-100 disabled:opacity-60 dark:bg-rose-950 dark:text-rose-300"><Trash2 size={13} /> Delete</button>}
                </div>
              )) : <p className="flex flex-1 items-center justify-center px-4 py-8 text-center text-sm font-bold text-slate-400">No forms yet — Upload Form ഉപയോഗിച്ച് ആദ്യ form ചേർക്കൂ.</p>}
            </div>
          </section>
        )}

        {!masterOnly && (<>
        <div className="rounded-3xl border border-white/70 bg-white/85 p-3 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/85">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[260px] flex-1">
              <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Search form… e.g. income, ration, pension, വരുമാനം  ( press / )"
                className="w-full rounded-2xl border border-sky-200 bg-white py-3 pl-10 pr-9 text-sm text-slate-800 outline-none transition focus:border-sky-500 focus:ring-4 focus:ring-sky-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-sky-950" />
              {search && <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"><X size={15} /></button>}
            </label>
            <label className="relative">
              <select value={office} onChange={(e) => setOffice(e.target.value)} disabled={department === ALL_DEPARTMENTS}
                className="appearance-none rounded-2xl border border-sky-200 bg-white py-3 pl-3 pr-9 text-xs font-bold text-slate-700 outline-none focus:border-sky-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {(department === ALL_DEPARTMENTS ? [ALL_OFFICES] : offices).map((o) => <option key={o}>{o}</option>)}
              </select>
              <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
            </label>
            <div className="flex overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
              {([["grid", <LayoutGrid key="g" size={15} />], ["list", <List key="l" size={15} />]] as const).map(([mode, icon]) => (
                <button key={mode} aria-label={`${mode} view`} onClick={() => { setViewMode(mode); try { localStorage.setItem(VIEW_KEY, mode); } catch {} void prefs.save("applicationFormFavourites", { starredIds, viewMode: mode }); }}
                  className={`p-3 transition ${viewMode === mode ? "bg-sky-500 text-white" : "bg-white text-slate-500 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"}`}>{icon}</button>
              ))}
            </div>
          </div>
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
            {[ALL_DEPARTMENTS, ...FORM_DEPARTMENTS].map((d) => (
              <button key={d} onClick={() => { setDepartment(d); setOffice(ALL_OFFICES); }}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-extrabold transition ${department === d ? "border-transparent bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow" : "border-slate-200 bg-white text-slate-600 hover:border-sky-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-sky-700"}`}>
                {d === ALL_DEPARTMENTS ? "All" : `${d} · ${DEPARTMENT_ML[d] || ""}`}
                <span className={`ml-1.5 rounded-full px-1.5 py-px text-[10px] ${department === d ? "bg-white/25" : "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300"}`}>{counts[d] || 0}</span>
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-400">Sort:</span>
            {sortBtn("latest", "Newest", <Clock3 size={12} />)}
            {sortBtn("name", "Name A–Z", <Sparkles size={12} />)}
            {sortBtn("mostUsed", "Most used", <History size={12} />)}
            {sortBtn("starred", "Favourites", <Star size={12} />)}
            <span className="ml-auto text-[11px] font-bold text-slate-500 dark:text-slate-400">{visible.length} of {files.length} forms</span>
          </div>
        </div>

        {showQuickRows && (favourites.length > 0 || recent.length > 0) && (
          <div className="grid gap-3 xl:grid-cols-2">
            {quickRow("Favourites", "ഇഷ്ടപ്പെട്ടവ", <Star size={14} className="text-amber-500" fill="currentColor" />, favourites)}
            {quickRow("Recently used", "ഈ computer-ൽ അവസാനം ഉപയോഗിച്ചവ", <History size={14} className="text-sky-500" />, recent)}
          </div>
        )}

        <div className="staff-fill-main grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(480px,48%)]">
          <section className="flex min-w-0 flex-col">
            {loading ? (
              <div className={`grid gap-3 ${viewMode === "grid" ? "sm:grid-cols-2 2xl:grid-cols-3" : ""}`}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="animate-pulse rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                    <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="mt-3 h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800" />
                    <div className="mt-4 h-8 w-2/3 rounded-lg bg-slate-100 dark:bg-slate-800" />
                  </div>
                ))}
              </div>
            ) : visible.length ? (
              <div className={viewMode === "grid" ? "grid flex-1 gap-3 [grid-auto-rows:1fr] sm:grid-cols-2 2xl:grid-cols-3" : "flex flex-1 flex-col gap-2"}>
                {visible.map(formCard)}
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white/70 px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900/70">
                <FolderOpen size={40} className="text-slate-300 dark:text-slate-600" />
                <h2 className="mt-3 text-base font-black text-slate-700 dark:text-slate-200">
                  {setupNeeded ? "Forms setup complete ആയിട്ടില്ല" : files.length ? "No forms found · ഫോം കണ്ടെത്തിയില്ല" : "No forms yet · ഫോമുകൾ ഇല്ല"}
                </h2>
                <p className="mt-1 max-w-md text-xs leading-5 text-slate-500 dark:text-slate-400">
                  {setupNeeded
                    ? "Admin Vercel-ൽ Drive setup set ചെയ്ത് redeploy ചെയ്താൽ forms ഇവിടെ വരും. (Admin must finish the Drive setup in Vercel, then redeploy.)"
                    : files.length
                      ? "Try another search word, or clear the department filter. മറ്റൊരു വാക്ക് search ചെയ്യൂ, അല്ലെങ്കിൽ filter മാറ്റൂ."
                      : isAdmin ? "Upload the first form PDF with the Upload Form button above." : "Admin forms upload ചെയ്താൽ ഇവിടെ കാണാം. (Forms will appear here once admin uploads them.)"}
                </p>
                {(search || department !== ALL_DEPARTMENTS) && (
                  <button onClick={() => { setSearch(""); setDepartment(ALL_DEPARTMENTS); setOffice(ALL_OFFICES); }}
                    className="mt-4 rounded-full bg-gradient-to-r from-sky-500 to-indigo-600 px-4 py-2 text-xs font-extrabold text-white">Show all forms</button>
                )}
              </div>
            )}
          </section>

          <section className="sticky top-3 flex max-h-[calc(100dvh-24px)] min-h-[520px] flex-col overflow-hidden rounded-3xl border border-white/70 bg-white/90 p-3 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/90 sm:p-4">
            {selected ? <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-700">
                <div className="flex min-w-0 items-center gap-3">
                  {selected.thumbnailLink
                    ? <img src={selected.thumbnailLink} alt="" className="h-16 w-[52px] shrink-0 rounded-lg border border-slate-200 bg-white object-cover object-top dark:border-slate-700" />
                    : <span className="flex h-16 w-[52px] shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-500 dark:bg-rose-950"><FileText size={26} /></span>}
                  <div className="min-w-0">
                    <h2 className="line-clamp-2 text-sm font-extrabold text-slate-800 dark:text-slate-100">{selected.name}</h2>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {departmentForForm(selected)} · {DEPARTMENT_ML[departmentForForm(selected)] || ""}{selected.office ? ` · ${selected.office}` : ""}{selected.size ? ` · ${prettyFormSize(selected.size)}` : ""}{prettyFormDate(selected.modifiedTime) ? ` · ${prettyFormDate(selected.modifiedTime)}` : ""}
                    </p>
                  </div>
                  {starBtn(selected)}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => download(selected)} className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white transition hover:brightness-110"><Download size={14} /> Download</button>
                  <button onClick={() => void printFile(selected)} disabled={printingId === selected.id} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow transition hover:bg-emerald-500 disabled:opacity-60"><Printer size={14} /> {printingId === selected.id ? "Preparing…" : "Print PDF"}</button>
                  {isAdmin && <button onClick={() => void handleDelete()} disabled={deleting} className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-rose-500 disabled:opacity-60"><Trash2 size={14} /> {deleting ? "Deleting…" : "Delete"}</button>}
                </div>
              </div>
              <div className="mt-3 flex min-h-0 flex-1 flex-col">
                <FormPdfViewer key={selected.id} file={selected} />
              </div>
            </> : (
              <div className="flex flex-1 flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-slate-50 to-sky-50 px-6 text-center dark:from-slate-800 dark:to-sky-950">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-sky-600 shadow-sm dark:bg-slate-900 dark:text-sky-400"><FileText size={30} /></div>
                <h2 className="mt-4 text-lg font-black text-slate-800 dark:text-slate-100">Select a form · ഫോം തിരഞ്ഞെടുക്കൂ</h2>
                <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500 dark:text-slate-400">Click any form card to preview it here in large size, then Print or Download. Card-ലെ Print button അമർത്തിയാൽ നേരിട്ട് print-ഉം എടുക്കാം.</p>
              </div>
            )}
          </section>
        </div>
        <p className="pb-1 text-center text-[11px] text-slate-400 dark:text-slate-500">Favourites &amp; Recently used are saved on this computer only · ഈ computer-ൽ മാത്രം</p>
        </>)}
      </div>

      {uploadOpen && isAdmin && createPortal(
        <div className="fixed inset-0 z-[100] flex h-[100dvh] w-screen items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-white bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div><h2 className="text-base font-black text-slate-800 dark:text-slate-100">Upload Application Form</h2>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">PDF drag ചെയ്ത് ഇടുകയോ choose ചെയ്യുകയോ ചെയ്യാം.</p></div>
              <button onClick={() => setUploadOpen(false)} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={18} /></button>
            </div>
            <div className="mt-3 space-y-2.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">1. Department
                <select value={formDepartment} onChange={(e) => setFormDepartment(e.target.value)} className="mt-1 w-full rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm font-normal dark:border-slate-700 dark:bg-slate-800">
                  <option value="">Select department…</option>
                  {FORM_DEPARTMENTS.map((d) => <option key={d} value={d}>{d} · {DEPARTMENT_ML[d]}</option>)}
                </select></label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">2. Office
                <select value={formOffice} onChange={(e) => setFormOffice(e.target.value)} disabled={!formDepartment} className="mt-1 w-full rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm font-normal disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800">
                  <option value="">Select office…</option><option>Common Application Forms</option><option>General Office</option><option>Online Services</option>
                </select></label>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">Form name
                <input value={formName} onChange={(e) => { setFormName(e.target.value); if (e.target.value.trim()) applyFileNameDefaults(e.target.value); }}
                  placeholder="e.g. Income Certificate Application" className="mt-1 w-full rounded-xl border border-sky-200 px-3 py-2.5 text-sm font-normal dark:border-slate-700 dark:bg-slate-800" /></label>
              <label
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => { e.preventDefault(); setDragOver(false); pickUploadFile(e.dataTransfer.files?.[0] || null); }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-3 py-5 text-center transition ${dragOver ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-950" : "border-sky-200 bg-slate-50 hover:border-sky-300 dark:border-slate-700 dark:bg-slate-800"}`}>
                <UploadCloud size={26} className={dragOver ? "text-emerald-500" : "text-slate-400"} />
                <span className="mt-1.5 text-xs font-bold text-slate-600 dark:text-slate-200">{formFile ? formFile.name : "Drag PDF here, or click to choose"}</span>
                <span className="mt-1 text-[10px] text-slate-400">PDF only · max 5 MB</span>
                <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => pickUploadFile(e.target.files?.[0] || null)} />
              </label>
              <div className="rounded-xl bg-sky-50 px-3 py-2 text-[11px] leading-4 text-sky-800 dark:bg-sky-950 dark:text-sky-200">Google Drive connect ചെയ്ത ശേഷം PDF ഈ Application Forms ഫോൾഡറിലേക്ക് upload ചെയ്യും.</div>
              <div className="flex justify-end gap-2">
                <button onClick={() => setUploadOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">Cancel</button>
                <button onClick={() => void handleUpload()} disabled={uploading} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-60">
                  {uploading ? <LoaderCircle size={14} className="animate-spin" /> : <UploadCloud size={14} />} {uploading ? "Uploading…" : "Upload"}
                </button>
              </div>
            </div>
          </div>
        </div>, document.body)}
    </main>
  );
}

