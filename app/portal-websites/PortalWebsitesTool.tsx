"use client";

/* Portal Websites — every essential centre website in one place.
   Portal -> its services -> document checklist -> Print / WhatsApp,
   with the exact same output as the retired Service Document
   Generator (serviceDocumentOutput module; WhatsApp click copies
   straight to the clipboard, no preview, just a green tick).
   Checklist add/remove works like the old tool: staff can add a
   document (catalogue search or typed new) or remove one for THIS
   print only — the master list is untouched. Master mode edits portals,
   links, services and documents; edits sync to all centre PCs via
   /api/portal-websites (akshaya_shared_records), with this PC's
   localStorage as an offline cache/fallback. */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check, Copy, ExternalLink, FileText, Globe, Link2, Pencil, Plus, Printer,
  RotateCcw, Search, Settings2, Share2, Star, Trash2, X,
} from "lucide-react";
import { confirmPopup } from "@/lib/components/AppPopup";
import {
  DocumentShareCard, copyDocumentImage, printDocumentList, type DocumentDraft,
} from "../dashboard/tools/serviceDocumentOutput";
import {
  OTHER_PORTAL_ID, PORTAL_CATEGORIES, sanitizePortalMaster, seedPortalMaster,
  type Portal, type PortalMaster, type PortalService,
} from "./portalMaster";
import { rankServices } from "./portalSearch";
import { useUserPreferences } from "@/app/components/useUserPreferences";
import type { PortalFavourites } from "@/lib/user-preferences";

const LS_MASTER = "portalWebsitesMaster";
const LS_FAV = "portalWebsitesFavourites";
const LS_RECENT = "portalWebsitesRecent";
const uid = (p: string) =>
  `${p}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Date.now()}`;

/* masterOnly (Settings > Portal Websites — Master): ONLY the master
   editor — add/edit/delete portals, services and documents. No
   document checklist, print or WhatsApp column; that customer work
   stays in the full Portal Websites tool on the dashboard. */
export default function PortalWebsitesTool({ masterOnly = false }: { masterOnly?: boolean }) {
  const [master, setMaster] = useState<PortalMaster>(() => seedPortalMaster());
  const [source, setSource] = useState<"seed" | "shared" | "local">("seed");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "local-only">("idle");
  const [portalId, setPortalId] = useState<string>("edistrict");
  const [portalQuery, setPortalQuery] = useState("");
  const [category, setCategory] = useState<string>("All");
  const [globalQuery, setGlobalQuery] = useState("");
  const [serviceQuery, setServiceQuery] = useState("");
  const [language, setLanguage] = useState<"en" | "ml">("en");
  const [drafts, setDrafts] = useState<DocumentDraft[]>([]);
  const [activeServiceId, setActiveServiceId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [toast, setToast] = useState("");
  const [waState, setWaState] = useState<"idle" | "copying" | "copied">("idle");
  const [masterMode, setMasterMode] = useState(masterOnly);
  const [favourites, setFavourites] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const [portalForm, setPortalForm] = useState<Portal | null>(null);
  const [serviceForm, setServiceForm] = useState<(PortalService & { docsText: string }) | null>(null);
  const [newDoc, setNewDoc] = useState({ en: "", ml: "" });
  /* Ad-hoc checklist add/remove (old Service Document Generator model):
     extraDocs = documents added for this print only, removedDocs =
     default documents taken out of this print list. Neither touches
     the master list; both clear when the service leaves the list. */
  const [docQuery, setDocQuery] = useState("");
  const [docOpen, setDocOpen] = useState(false);
  const [extraDocs, setExtraDocs] = useState<Record<string, { en: string; ml: string }[]>>({});
  const [removedDocs, setRemovedDocs] = useState<Record<string, string[]>>({});
  /* Favourites are per login (Area 10); recent stays per-computer. */
  const prefs = useUserPreferences();
  const favAppliedRef = useRef(false);
  const shareRef = useRef<HTMLDivElement>(null);
  const globalSearchRef = useRef<HTMLInputElement>(null);
  const saveTimer = useRef<number | null>(null);

  const toastMsg = (s: string) => {
    setToast(s);
    window.setTimeout(() => setToast(""), 2200);
  };

  /* Load: shared record first, then this PC's cache, then seed. */
  useEffect(() => {
    try {
      setFavourites(JSON.parse(localStorage.getItem(LS_FAV) || "[]"));
      setRecent(JSON.parse(localStorage.getItem(LS_RECENT) || "[]"));
    } catch { /* ignore */ }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/portal-websites", { cache: "no-store" });
        const body = await res.json().catch(() => null);
        const shared = res.ok ? sanitizePortalMaster(body?.data) : null;
        if (!cancelled && shared) {
          setMaster(shared);
          setSource("shared");
          localStorage.setItem(LS_MASTER, JSON.stringify(shared));
          return;
        }
        throw new Error("no shared master");
      } catch {
        try {
          const local = sanitizePortalMaster(JSON.parse(localStorage.getItem(LS_MASTER) || "null"));
          if (!cancelled && local) {
            setMaster(local);
            setSource("local");
          }
        } catch { /* seed stays */ }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        globalSearchRef.current?.focus();
        globalSearchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    const closeDocPicker = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("[data-document-picker]")) setDocOpen(false);
    };
    document.addEventListener("mousedown", closeDocPicker);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", closeDocPicker);
    };
  }, []);

  /* Every master edit: update UI, cache on this PC, sync to shared record. */
  function updateMaster(next: PortalMaster, message?: string) {
    setMaster(next);
    try { localStorage.setItem(LS_MASTER, JSON.stringify(next)); } catch { /* ignore */ }
    if (message) toastMsg(message);
    setSaveState("saving");
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/portal-websites", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data: next }),
        });
        if (!res.ok) throw new Error(String(res.status));
        setSaveState("saved");
        setSource("shared");
      } catch {
        setSaveState("local-only");
      }
    }, 500);
  }

  const portal = master.portals.find((p) => p.id === portalId) || master.portals[0];
  const servicesOf = (pid: string) => master.services.filter((s) => s.portalId === pid);
  const ds = (s: { name: string; ml: string }) => (language === "ml" && s.ml ? s.ml : s.name);
  const dd = (d: { en: string; ml: string }) => (language === "ml" && d.ml ? d.ml : d.en);

  const visiblePortals = useMemo(() => {
    const q = portalQuery.trim().toLowerCase();
    const rank = (p: Portal) =>
      favourites.includes(p.id) ? 0 : recent.includes(p.id) ? 1 : 2;
    return master.portals
      .filter((p) => category === "All" || p.category === category)
      .filter(
        (p) =>
          !q ||
          (p.name + " " + p.ml + " " + p.url + " " + p.note).toLowerCase().includes(q)
      )
      .slice()
      .sort((a, b) => rank(a) - rank(b) || recent.indexOf(a.id) - recent.indexOf(b.id));
  }, [master.portals, portalQuery, category, favourites, recent]);

  const portalServices = useMemo(() => {
    // Name matches first (exact/start/contains), then document matches.
    return rankServices(servicesOf(portal.id), serviceQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [master.services, portal.id, serviceQuery]);

  const globalResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    // Ranked: exact/name-start/name-contains before document matches,
    // so "income" puts INCOME CERTIFICATE on top.
    return rankServices(master.services, q, 12);
  }, [master.services, globalQuery]);

  const activeService = master.services.find((s) => s.id === activeServiceId) || null;
  const activeDraft = drafts.find((d) => d.id === activeServiceId) || null;

  const docKey = (d: { en: string; ml: string }) => d.en + "|" + d.ml;
  /* Every unique document in the master list — the old tool's
     "Add Document (from catalogue)" search pool. */
  const allDocs = useMemo(() => {
    const seen = new Set<string>();
    return master.services.flatMap((s) => s.docs).filter((d) => {
      const k = d.en + "|" + d.ml;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [master.services]);
  const docResults = useMemo(() => {
    const q = docQuery.trim().toLowerCase();
    return (q ? allDocs.filter((d) => (d.en + " " + d.ml).toLowerCase().includes(q)) : allDocs).slice(0, 30);
  }, [allDocs, docQuery]);
  /* Checklist rows for the active service: its default documents
     (minus ones removed for this print) plus documents added for
     this print. Draft documents = the ticked rows = print/WhatsApp. */
  const activeExtras = activeService ? extraDocs[activeService.id] || [] : [];
  const activeRemoved = activeService ? removedDocs[activeService.id] || [] : [];
  const checklistRows = activeService
    ? [
        ...activeService.docs
          .filter((d) => !activeRemoved.includes(docKey(d)))
          .map((doc) => ({ doc, added: false })),
        ...activeExtras.map((doc) => ({ doc, added: true })),
      ]
    : [];
  const removedRows = activeService
    ? activeService.docs.filter((d) => activeRemoved.includes(docKey(d)))
    : [];

  function rememberRecent(pid: string) {
    setRecent((prev) => {
      const next = [pid, ...prev.filter((x) => x !== pid)].slice(0, 6);
      try { localStorage.setItem(LS_RECENT, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }
  function selectPortal(pid: string) {
    setPortalId(pid);
    setServiceQuery("");
    rememberRecent(pid);
  }
  /* Login's starred portals replace this PC's cache when they arrive. */
  useEffect(() => {
    if (!prefs.ready || favAppliedRef.current) return;
    favAppliedRef.current = true;
    const saved = prefs.get<PortalFavourites>("portalFavourites");
    if (saved) {
      setFavourites(saved.ids);
      try { localStorage.setItem(LS_FAV, JSON.stringify(saved.ids)); } catch { /* ignore */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.ready]);

  function toggleFavourite(pid: string) {
    setFavourites((prev) => {
      const next = prev.includes(pid) ? prev.filter((x) => x !== pid) : [pid, ...prev];
      try { localStorage.setItem(LS_FAV, JSON.stringify(next)); } catch { /* ignore */ }
      void prefs.save("portalFavourites", { ids: next });
      return next;
    });
  }
  function openWebsite(p: Portal) {
    if (!p.url) {
      toastMsg("No link added yet — add it in Master mode");
      if (masterMode) setPortalForm({ ...p });
      return;
    }
    rememberRecent(p.id);
    window.open(p.url, "_blank", "noopener,noreferrer");
  }
  async function copyLink(p: Portal) {
    if (!p.url) return toastMsg("No link added yet");
    try {
      await navigator.clipboard.writeText(p.url);
      toastMsg("Link copied");
    } catch {
      toastMsg("Copy failed — allow clipboard permission");
    }
  }

  function chooseService(s: PortalService) {
    setActiveServiceId(s.id);
    if (masterOnly) return; // master editor only — no checklist draft
    setDocQuery("");
    setDocOpen(false);
    setDrafts((prev) =>
      prev.some((d) => d.id === s.id)
        ? prev
        : [...prev, { id: s.id, service: { name: s.name, ml: s.ml }, documents: [...s.docs] }]
    );
  }
  function jumpToService(s: PortalService) {
    selectPortal(s.portalId);
    chooseService(s);
    setGlobalQuery("");
  }
  function toggleDoc(doc: { en: string; ml: string }) {
    if (!activeDraft) return;
    const has = activeDraft.documents.some((d) => d.en === doc.en && d.ml === doc.ml);
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === activeDraft.id
          ? { ...d, documents: has ? d.documents.filter((x) => !(x.en === doc.en && x.ml === doc.ml)) : [...d.documents, doc] }
          : d
      )
    );
  }
  function setAllDocs(all: boolean) {
    if (!activeService || !activeDraft) return;
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === activeDraft.id
          ? { ...d, documents: all ? checklistRows.map((r) => r.doc) : [] }
          : d
      )
    );
  }
  /* Add a document to this print only (old tool model): a catalogue
     document keeps its English + Malayalam names; a typed new one is
     used as typed in both languages, exactly like the old tool. */
  function addAdHocDocument(doc: { en: string; ml: string }) {
    if (!activeService || !activeDraft) return;
    const sid = activeService.id;
    const isDefault = activeService.docs.some((d) => docKey(d) === docKey(doc));
    if (!isDefault && !activeExtras.some((d) => docKey(d) === docKey(doc))) {
      setExtraDocs((prev) => ({ ...prev, [sid]: [...(prev[sid] || []), doc] }));
    }
    if (activeRemoved.includes(docKey(doc))) {
      setRemovedDocs((prev) => ({ ...prev, [sid]: (prev[sid] || []).filter((k) => k !== docKey(doc)) }));
    }
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === sid && !d.documents.some((x) => docKey(x) === docKey(doc))
          ? { ...d, documents: [...d.documents, doc] }
          : d
      )
    );
    setDocQuery("");
    setDocOpen(false);
    toastMsg("Document added");
  }
  function addTypedDocument() {
    const value = docQuery.trim();
    if (!activeService || !value) return;
    const known = allDocs.find(
      (d) => d.en.trim().toLowerCase() === value.toLowerCase() || d.ml.trim() === value
    );
    addAdHocDocument(known || { en: value, ml: value });
  }
  /* X on a row: take the document out of this print list entirely
     (old tool behaviour). Default documents can be restored from
     the "Removed" chips or Reset; added ones can be re-added above. */
  function removeDocRow(doc: { en: string; ml: string }, added: boolean) {
    if (!activeService || !activeDraft) return;
    const sid = activeService.id;
    if (added) {
      setExtraDocs((prev) => ({ ...prev, [sid]: (prev[sid] || []).filter((d) => docKey(d) !== docKey(doc)) }));
    } else {
      setRemovedDocs((prev) => ({ ...prev, [sid]: [...(prev[sid] || []), docKey(doc)] }));
    }
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === sid ? { ...d, documents: d.documents.filter((x) => docKey(x) !== docKey(doc)) } : d
      )
    );
  }
  function restoreDoc(doc: { en: string; ml: string }) {
    if (!activeService) return;
    const sid = activeService.id;
    setRemovedDocs((prev) => ({ ...prev, [sid]: (prev[sid] || []).filter((k) => k !== docKey(doc)) }));
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === sid && !d.documents.some((x) => docKey(x) === docKey(doc))
          ? { ...d, documents: [...d.documents, doc] }
          : d
      )
    );
  }
  /* Back to the service's default list: added documents dropped,
     removed/unticked defaults ticked again, in default order. */
  function resetChecklist() {
    if (!activeService || !activeDraft) return;
    const sid = activeService.id;
    setExtraDocs((prev) => ({ ...prev, [sid]: [] }));
    setRemovedDocs((prev) => ({ ...prev, [sid]: [] }));
    setDrafts((prev) =>
      prev.map((d) => (d.id === sid ? { ...d, documents: [...activeService.docs] } : d))
    );
    setDocQuery("");
    setDocOpen(false);
  }
  function clearChecklistState(sid?: string) {
    if (!sid) {
      setExtraDocs({});
      setRemovedDocs({});
      return;
    }
    setExtraDocs((prev) => ({ ...prev, [sid]: [] }));
    setRemovedDocs((prev) => ({ ...prev, [sid]: [] }));
  }

  /* ---- Master edits ---- */
  function savePortalForm() {
    if (!portalForm || !portalForm.name.trim()) return;
    const url = portalForm.url.trim();
    if (url && !/^https?:\/\/[^\s]+$/i.test(url)) return toastMsg("Link must start with https://");
    const clean = { ...portalForm, name: portalForm.name.trim(), url };
    const exists = master.portals.some((p) => p.id === clean.id);
    updateMaster(
      { ...master, portals: exists ? master.portals.map((p) => (p.id === clean.id ? clean : p)) : [...master.portals, clean] },
      exists ? "Portal updated" : "Portal added"
    );
    setPortalId(clean.id);
    setPortalForm(null);
  }
  async function deletePortal(p: Portal) {
    if (p.id === OTHER_PORTAL_ID) return;
    if (!await confirmPopup(`Delete portal "${p.name}"? Its services move to Other Services.`, { danger: true })) return;
    updateMaster(
      {
        ...master,
        portals: master.portals.filter((x) => x.id !== p.id),
        services: master.services.map((s) => (s.portalId === p.id ? { ...s, portalId: OTHER_PORTAL_ID } : s)),
      },
      "Portal deleted"
    );
    setPortalId(OTHER_PORTAL_ID);
  }
  function saveServiceForm() {
    if (!serviceForm || !serviceForm.name.trim()) return;
    const docs = serviceForm.docsText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [en, ml] = line.split("|").map((x) => x.trim());
        return { en: en || ml || "", ml: ml || en || "" };
      });
    const clean: PortalService = {
      id: serviceForm.id, name: serviceForm.name.trim(), ml: serviceForm.ml.trim(),
      docs, portalId: serviceForm.portalId, custom: serviceForm.custom,
    };
    const exists = master.services.some((s) => s.id === clean.id);
    updateMaster(
      { ...master, services: exists ? master.services.map((s) => (s.id === clean.id ? clean : s)) : [...master.services, clean] },
      exists ? "Service updated" : "Service added"
    );
    setDrafts((prev) => prev.map((d) => (d.id === clean.id ? { id: clean.id, service: { name: clean.name, ml: clean.ml }, documents: [...clean.docs] } : d)));
    clearChecklistState(clean.id);
    setPortalId(clean.portalId);
    setServiceForm(null);
  }
  async function deleteService(s: PortalService) {
    if (!await confirmPopup(`Delete service "${s.name}" and its document list?`, { danger: true })) return;
    updateMaster({ ...master, services: master.services.filter((x) => x.id !== s.id) }, "Service deleted");
    setDrafts((prev) => prev.filter((d) => d.id !== s.id));
    clearChecklistState(s.id);
    if (activeServiceId === s.id) setActiveServiceId(null);
  }
  function addDocumentToActive() {
    if (!activeService || (!newDoc.en.trim() && !newDoc.ml.trim())) return;
    const doc = { en: newDoc.en.trim() || newDoc.ml.trim(), ml: newDoc.ml.trim() || newDoc.en.trim() };
    const updated = { ...activeService, docs: [...activeService.docs, doc] };
    updateMaster(
      { ...master, services: master.services.map((s) => (s.id === updated.id ? updated : s)) },
      "Document added to service"
    );
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === updated.id && !d.documents.some((x) => docKey(x) === docKey(doc))
          ? { ...d, documents: [...d.documents, doc] }
          : d
      )
    );
    /* It is a default document now — drop any ad-hoc copy/removal. */
    setExtraDocs((prev) => ({ ...prev, [updated.id]: (prev[updated.id] || []).filter((d) => docKey(d) !== docKey(doc)) }));
    setRemovedDocs((prev) => ({ ...prev, [updated.id]: (prev[updated.id] || []).filter((k) => k !== docKey(doc)) }));
    setNewDoc({ en: "", ml: "" });
  }
  async function resetToSeed() {
    if (!await confirmPopup("Reset portals & services to the built-in list? Master edits will be lost.", { danger: true })) return;
    updateMaster(seedPortalMaster(), "Reset to built-in list");
    setDrafts([]);
    clearChecklistState();
    setActiveServiceId(null);
  }

  const inputCls =
    "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-white/10 dark:bg-white/5 dark:text-white";
  const labelCls = "mb-1 block text-[11px] font-extrabold uppercase tracking-wide text-slate-500";

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#f3f0fb] text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <DocumentShareCard drafts={drafts} language={language} cardRef={shareRef} />

      {/* Header strip */}
      <div className="shrink-0 bg-gradient-to-r from-[#241047] via-violet-800 to-fuchsia-700 px-4 py-3 text-white shadow-lg sm:px-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30">
            <Globe size={22} />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-black leading-tight sm:text-lg">{masterOnly ? "Portal Websites — Master Settings" : "Portal Websites"}</h2>
            <p className="text-[11px] font-semibold text-violet-200">
              {master.portals.length} portals · {master.services.length} services{masterOnly ? " · edit portals, links, services & documents here — changes sync to all centre PCs" : " · AKSHAYA POOKIPARAMB"}
            </p>
          </div>
          {!masterOnly && (<div className="relative order-3 w-full sm:order-none sm:w-auto sm:flex-1 sm:max-w-md sm:mx-auto">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-violet-300" />
            <input
              ref={globalSearchRef}
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder="Search any service or document…  (Ctrl+K)"
              className="w-full rounded-xl border border-white/25 bg-white/10 py-2.5 pl-10 pr-3 text-sm font-semibold text-white outline-none placeholder:text-violet-200 focus:bg-white/20"
            />
            {globalResults.length > 0 && (
              <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-80 overflow-auto rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-800 shadow-2xl">
                {globalResults.map((s) => (
                  <button key={s.id} onClick={() => jumpToService(s)} className="block w-full rounded-xl px-3 py-2 text-left hover:bg-violet-50">
                    <span className="block truncate text-xs font-extrabold">{ds(s)}</span>
                    <span className="block truncate text-[10px] font-semibold text-slate-400">
                      {master.portals.find((p) => p.id === s.portalId)?.name} · {s.docs.length} documents
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>)}
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-[10px] font-bold text-violet-200 lg:block">
              {saveState === "saving" && "Saving…"}
              {saveState === "saved" && "Saved — synced to all PCs ✓"}
              {saveState === "local-only" && "Saved on this PC only (sync failed)"}
              {saveState === "idle" && (source === "shared" ? "Synced list" : source === "local" ? "This PC's list" : "Built-in list")}
            </span>
            <div className="flex rounded-full border border-white/25 bg-white/10 p-0.5">
              <button onClick={() => setLanguage("en")} className={`rounded-full px-3 py-1 text-[11px] font-bold ${language === "en" ? "bg-white text-violet-800" : "text-white"}`}>EN</button>
              <button onClick={() => setLanguage("ml")} className={`rounded-full px-3 py-1 text-[11px] font-bold ${language === "ml" ? "bg-white text-violet-800" : "text-white"}`}>മലയാളം</button>
            </div>
            {masterOnly ? (
              <span className="flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2 text-xs font-extrabold text-slate-900 shadow"><Settings2 size={14} /> Master Settings</span>
            ) : (
            <button
              onClick={() => setMasterMode((v) => !v)}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold shadow ${masterMode ? "bg-amber-400 text-slate-900" : "bg-white text-violet-800"}`}
            >
              <Settings2 size={14} /> {masterMode ? "Master ON" : "Master / Edit"}
            </button>)}
          </div>
        </div>
      </div>

      <div className={`grid min-h-0 flex-1 gap-3 overflow-auto p-3 sm:p-4 xl:overflow-hidden ${masterOnly ? "xl:grid-cols-[360px_minmax(0,1fr)]" : "xl:grid-cols-[320px_minmax(0,1fr)_390px]"}`}>
        {/* Portals column */}
        <section className="flex min-h-0 flex-col rounded-[24px] border border-violet-100 bg-white shadow-sm dark:border-white/10 dark:bg-slate-900">
          <div className="shrink-0 border-b border-slate-100 p-3 dark:border-white/10">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-violet-500" />
              <input value={portalQuery} onChange={(e) => setPortalQuery(e.target.value)} placeholder="Search portals…" className={`${inputCls} pl-10`} />
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {["All", ...PORTAL_CATEGORIES].map((c) => (
                <button key={c} onClick={() => setCategory(c)} className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold ${category === c ? "bg-violet-600 text-white" : "bg-violet-50 text-violet-700 dark:bg-white/10 dark:text-violet-200"}`}>
                  {c}
                </button>
              ))}
            </div>
            {masterMode && (
              <div className="mt-2 flex gap-2">
                <button
                  onClick={() => setPortalForm({ id: uid("portal"), name: "", ml: "", url: "", category: "Kerala Govt", note: "", color: "from-violet-500 to-fuchsia-700" })}
                  className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-violet-600 px-3 py-2 text-xs font-extrabold text-white"
                >
                  <Plus size={14} /> Add Portal
                </button>
                <button onClick={resetToSeed} title="Reset to built-in list" className="flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-500 dark:border-white/10">
                  <RotateCcw size={13} /> Reset
                </button>
              </div>
            )}
          </div>
          <div className="min-h-0 flex-1 space-y-1.5 overflow-auto p-2">
            {visiblePortals.map((p) => {
              const count = servicesOf(p.id).length;
              const active = p.id === portal.id;
              return (
                <div
                  key={p.id}
                  onClick={() => selectPortal(p.id)}
                  className={`group flex cursor-pointer items-center gap-2.5 rounded-2xl border p-2.5 transition ${active ? "border-violet-300 bg-[var(--staff-surface)] shadow-sm dark:border-violet-400/50 dark:bg-violet-500/15" : "border-transparent hover:bg-slate-50 dark:hover:bg-white/5"}`}
                >
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${p.color} text-sm font-black text-white shadow`}>
                    {p.name.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase() || "•"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-extrabold">{language === "ml" && p.ml ? p.ml : p.name}</span>
                    <span className="block truncate text-[10px] font-semibold text-slate-400">
                      {p.url ? p.url.replace(/^https?:\/\//, "").replace(/\/$/, "") : "No link yet — add in Master"}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-500 dark:bg-white/10 dark:text-slate-300">{count}</span>
                  <button
                    onClick={(e) => { e.stopPropagation(); toggleFavourite(p.id); }}
                    title="Favourite"
                    className={favourites.includes(p.id) ? "shrink-0 text-amber-500" : "shrink-0 text-slate-300 hover:text-amber-400"}
                  >
                    <Star size={15} fill={favourites.includes(p.id) ? "currentColor" : "none"} />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); openWebsite(p); }}
                    title="Open website (new tab)"
                    className="shrink-0 rounded-lg bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15"
                  >
                    <ExternalLink size={14} />
                  </button>
                </div>
              );
            })}
            {!visiblePortals.length && <p className="p-4 text-center text-xs text-slate-400">No portals match.</p>}
          </div>
        </section>

        {/* Services column */}
        <section className="flex min-h-0 flex-col rounded-[24px] border border-violet-100 bg-white shadow-sm dark:border-white/10 dark:bg-slate-900">
          <div className={`shrink-0 rounded-t-[24px] bg-gradient-to-r ${portal.color} px-4 py-3.5 text-white`}>
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => openWebsite(portal)} title="Open website (new tab)" className="min-w-0 text-left">
                <span className="block truncate text-lg font-black leading-tight hover:underline">
                  {language === "ml" && portal.ml ? portal.ml : portal.name}
                </span>
                <span className="block truncate text-[11px] font-semibold text-white/85">
                  {portal.url || "No link added yet"} {portal.note ? `· ${portal.note}` : ""}
                </span>
              </button>
              <span className="ml-auto flex shrink-0 items-center gap-1.5">
                <button onClick={() => toggleFavourite(portal.id)} title="Favourite" className="rounded-xl bg-white/15 p-2 ring-1 ring-white/30 hover:bg-white/25">
                  <Star size={15} fill={favourites.includes(portal.id) ? "#fbbf24" : "none"} className={favourites.includes(portal.id) ? "text-amber-400" : ""} />
                </button>
                <button onClick={() => copyLink(portal)} title="Copy link" className="rounded-xl bg-white/15 p-2 ring-1 ring-white/30 hover:bg-white/25"><Copy size={15} /></button>
                {masterMode && (
                  <>
                    <button onClick={() => setPortalForm({ ...portal })} title="Edit portal / add link" className="rounded-xl bg-white/15 p-2 ring-1 ring-white/30 hover:bg-white/25"><Pencil size={15} /></button>
                    {portal.id !== OTHER_PORTAL_ID && (
                      <button onClick={() => deletePortal(portal)} title="Delete portal" className="rounded-xl bg-white/15 p-2 ring-1 ring-white/30 hover:bg-rose-500/60"><Trash2 size={15} /></button>
                    )}
                  </>
                )}
                <button onClick={() => openWebsite(portal)} className="flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-black text-slate-800 shadow hover:-translate-y-0.5 transition">
                  <ExternalLink size={14} /> Open Website
                </button>
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 border-b border-slate-100 p-3 dark:border-white/10">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-violet-500" />
              <input value={serviceQuery} onChange={(e) => setServiceQuery(e.target.value)} placeholder={`Search ${servicesOf(portal.id).length} services in ${portal.name}…`} className={`${inputCls} pl-10`} />
            </div>
            {masterMode && (
              <button
                onClick={() => setServiceForm({ id: uid("svc"), name: "", ml: "", docs: [], docsText: "", portalId: portal.id, custom: true })}
                className="flex shrink-0 items-center gap-1 rounded-xl bg-violet-600 px-3 py-2.5 text-xs font-extrabold text-white"
              >
                <Plus size={14} /> Add Service
              </button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-3">
            {portalServices.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {portalServices.map((s) => {
                  const inList = drafts.some((d) => d.id === s.id);
                  const isActive = s.id === activeServiceId;
                  return (
                    <div
                      key={s.id}
                      onClick={() => chooseService(s)}
                      className={`cursor-pointer rounded-2xl border p-3 transition hover:-translate-y-0.5 hover:shadow-md ${isActive ? "border-violet-400 bg-[var(--staff-surface)] shadow dark:bg-violet-500/15" : "border-slate-200 bg-white dark:border-white/10 dark:bg-white/5"}`}
                    >
                      <div className="flex items-start gap-2">
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${inList ? "bg-emerald-500 text-white" : "bg-violet-50 text-violet-600 dark:bg-white/10"}`}>
                          {inList ? <Check size={16} /> : <FileText size={16} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-extrabold leading-snug">{ds(s)}</span>
                          <span className="mt-0.5 block truncate text-[10px] font-semibold text-slate-400">
                            {language === "ml" ? s.name : s.ml}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-extrabold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                          {s.docs.length} docs
                        </span>
                      </div>
                      {masterMode && (
                        <div className="mt-2 flex justify-end gap-1 border-t border-slate-100 pt-2 dark:border-white/10">
                          <button
                            onClick={(e) => { e.stopPropagation(); setServiceForm({ ...s, docsText: s.docs.map((d) => `${d.en} | ${d.ml}`).join("\n") }); }}
                            className="flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-extrabold text-slate-600 dark:bg-white/10 dark:text-slate-200"
                          >
                            <Pencil size={11} /> Edit / Move
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); deleteService(s); }}
                            className="flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-extrabold text-rose-600 dark:bg-rose-500/15"
                          >
                            <Trash2 size={11} /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex h-full min-h-40 flex-col items-center justify-center text-center text-sm text-slate-400">
                <Globe size={36} className="mb-2 text-violet-300" />
                <p>{serviceQuery ? "No services match your search." : "No services under this portal yet."}</p>
                {masterMode && !serviceQuery && <p className="mt-1 text-xs">Use “Add Service”, or move a service here from another portal.</p>}
              </div>
            )}
          </div>
        </section>

        {/* Document list column — full tool only, never in Master Settings */}
        {!masterOnly && (<section className="flex min-h-0 flex-col rounded-[24px] border border-violet-100 bg-white shadow-sm dark:border-white/10 dark:bg-slate-900">
          <div className="flex shrink-0 items-center gap-2 border-b border-slate-100 p-3 dark:border-white/10">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.13em] text-violet-600">Documents Required</h3>
            <span className="rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-extrabold text-violet-700 dark:bg-white/10">
              {drafts.filter((d) => d.documents.length).length} service(s)
            </span>
            <span className="ml-auto flex gap-1.5">
              <button
                onClick={() => printDocumentList(drafts, language, note, toastMsg)}
                disabled={!drafts.some((d) => d.service && d.documents.length)}
                className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-white disabled:opacity-40"
              >
                <Printer size={14} /> Print A4
              </button>
              <button
                onClick={async () => {
                  if (waState === "copying") return;
                  setWaState("copying");
                  const ok = await copyDocumentImage(shareRef.current, drafts, toastMsg);
                  setWaState(ok ? "copied" : "idle");
                  if (ok) window.setTimeout(() => setWaState("idle"), 2600);
                }}
                disabled={!drafts.some((d) => d.service && d.documents.length)}
                title="Copy image — paste into WhatsApp"
                className={`flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-extrabold text-white transition disabled:opacity-40 ${waState === "copied" ? "bg-emerald-500" : "bg-violet-500"}`}
              >
                {waState === "copied" ? (
                  <><Check size={14} strokeWidth={3.5} /> Copied ✓</>
                ) : waState === "copying" ? (
                  <><Share2 size={14} className="animate-pulse" /> Copying…</>
                ) : (
                  <><Share2 size={14} /> WhatsApp</>
                )}
              </button>
            </span>
          </div>

          <div className="min-h-0 flex-1 overflow-auto p-3">
            {!drafts.length ? (
              <div className="flex h-full min-h-40 flex-col items-center justify-center text-center text-sm text-slate-400">
                <FileText size={38} className="mb-2 text-violet-300" />
                <p>Select a service to see its documents.</p>
                <p className="mt-1 text-xs">Then Print, or WhatsApp-copy the list for the customer.</p>
              </div>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {drafts.map((d) => (
                    <span
                      key={d.id}
                      onClick={() => setActiveServiceId(d.id)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${d.id === activeServiceId ? "border-violet-400 bg-violet-600 text-white" : "border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"}`}
                    >
                      {d.service ? ds(d.service) : ""} · {d.documents.length}
                      <button
                        onClick={(e) => { e.stopPropagation(); setDrafts((prev) => prev.filter((x) => x.id !== d.id)); clearChecklistState(d.id); if (activeServiceId === d.id) setActiveServiceId(null); }}
                        title="Remove service"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                  <button onClick={() => { setDrafts([]); clearChecklistState(); setActiveServiceId(null); setNote(""); }} className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-[11px] font-bold text-slate-400">
                    <RotateCcw size={11} /> Clear
                  </button>
                </div>

                {activeService && activeDraft ? (
                  <>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h4 className="min-w-0 text-[13px] font-black uppercase leading-snug">{ds(activeService)}</h4>
                      <span className="flex shrink-0 gap-1">
                        <button onClick={() => setAllDocs(true)} className="rounded-lg bg-emerald-50 px-2 py-1 text-[10px] font-extrabold text-emerald-700 dark:bg-emerald-500/15">Select all</button>
                        <button onClick={() => setAllDocs(false)} className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-extrabold text-slate-500 dark:bg-white/10">None</button>
                        <button onClick={resetChecklist} title="Back to this service's default documents" className="flex items-center gap-0.5 rounded-lg bg-violet-50 px-2 py-1 text-[10px] font-extrabold text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"><RotateCcw size={10} /> Reset</button>
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {checklistRows.map(({ doc, added }, i) => {
                        const checked = activeDraft.documents.some((d) => d.en === doc.en && d.ml === doc.ml);
                        return (
                          <div
                            key={docKey(doc)}
                            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${checked ? "border-sky-200 bg-[var(--staff-surface)] text-slate-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-white" : "border-slate-200 bg-white text-slate-400 dark:border-white/10 dark:bg-white/5"}`}
                          >
                            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                              <input type="checkbox" checked={checked} onChange={() => toggleDoc(doc)} className="h-4 w-4 shrink-0 accent-violet-600" />
                              <span className="w-5 shrink-0 text-slate-400">{i + 1}.</span>
                              <span className="min-w-0 flex-1">{dd(doc)}</span>
                              {added && (
                                <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">Added</span>
                              )}
                              {checked && <Check size={14} className="shrink-0 text-emerald-600" />}
                            </label>
                            <button
                              onClick={() => removeDocRow(doc, added)}
                              title="Remove from this print list"
                              className="shrink-0 rounded-md p-0.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-500/15"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        );
                      })}
                      {!checklistRows.length && !removedRows.length && (
                        <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                          No documents listed for this service yet. Add one below{masterMode ? ", or permanently in the Master box" : ""}.
                        </p>
                      )}
                    </div>
                    {removedRows.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-extrabold uppercase tracking-wide text-slate-400">Removed:</span>
                        {removedRows.map((doc) => (
                          <button
                            key={docKey(doc)}
                            onClick={() => restoreDoc(doc)}
                            title="Put back in the list"
                            className="inline-flex items-center gap-1 rounded-full border border-dashed border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-500 line-through hover:no-underline dark:border-rose-500/30 dark:bg-rose-500/10"
                          >
                            {dd(doc)} <Plus size={10} />
                          </button>
                        ))}
                      </div>
                    )}
                    {/* Ad-hoc add for this print (old tool model) — does
                        not change the master list. */}
                    <div className="mt-3" data-document-picker>
                      <label className="mb-1.5 block text-xs font-extrabold">
                        Add Document{" "}
                        <span className="font-normal text-slate-400">(for this customer only — list stays unchanged)</span>
                      </label>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                        <input
                          value={docQuery}
                          onFocus={() => setDocOpen(true)}
                          onClick={() => setDocOpen(true)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addTypedDocument();
                            }
                          }}
                          onChange={(e) => {
                            setDocQuery(e.target.value);
                            setDocOpen(true);
                          }}
                          placeholder="Search documents or type a new document…"
                          className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 text-sm outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100 dark:border-white/10 dark:bg-white/5 dark:text-white"
                        />
                        {docOpen && (
                          <div className="absolute left-0 right-0 top-[calc(100%+5px)] z-50 max-h-56 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-2xl dark:border-white/10 dark:bg-slate-900">
                            {docResults.map((doc) => {
                              const inList = checklistRows.some((r) => docKey(r.doc) === docKey(doc));
                              return (
                                <button
                                  key={docKey(doc)}
                                  onClick={() => addAdHocDocument(doc)}
                                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-semibold hover:bg-violet-50 dark:hover:bg-white/5"
                                >
                                  <span className="min-w-0 flex-1 truncate">{dd(doc)}</span>
                                  {inList && <span className="shrink-0 text-[10px] font-extrabold text-emerald-600">in list ✓</span>}
                                </button>
                              );
                            })}
                            {!docResults.length && (
                              <p className="px-3 py-2.5 text-xs text-slate-400">No matching document in the list.</p>
                            )}
                            {docQuery.trim() &&
                              !allDocs.some(
                                (d) =>
                                  d.en.trim().toLowerCase() === docQuery.trim().toLowerCase() ||
                                  d.ml.trim() === docQuery.trim()
                              ) && (
                                <button
                                  onClick={addTypedDocument}
                                  className="mt-1 block w-full rounded-lg border-t border-slate-100 bg-emerald-50 px-3 py-2.5 text-left text-xs font-extrabold text-emerald-700 hover:bg-emerald-100 dark:border-white/10 dark:bg-emerald-500/10 dark:text-emerald-300"
                                >
                                  + Add “{docQuery.trim()}” as new document
                                </button>
                              )}
                          </div>
                        )}
                      </div>
                    </div>
                    {masterMode && (
                      <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                        <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-300">Add missing document to this service</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <input value={newDoc.en} onChange={(e) => setNewDoc({ ...newDoc, en: e.target.value })} placeholder="Document (English)" className={inputCls} />
                          <input value={newDoc.ml} onChange={(e) => setNewDoc({ ...newDoc, ml: e.target.value })} placeholder="രേഖ (മലയാളം)" className={inputCls} />
                        </div>
                        <button onClick={addDocumentToActive} className="mt-2 flex w-full items-center justify-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-extrabold text-white">
                          <Plus size={14} /> Add Document
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-center text-xs text-slate-400">Pick a service above to tick its documents.</p>
                )}

                <label className={`${labelCls} mt-4`}>Note (optional)</label>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Additional note for print…" className={`${inputCls} resize-none`} />
                <p className="mt-2 flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                  <Link2 size={11} /> WhatsApp button copies the list image — open WhatsApp and paste (Ctrl+V).
                </p>
              </>
            )}
          </div>
        </section>)}

      </div>

      {/* Portal form */}
      {portalForm && (
        <div className="fixed inset-0 z-[10010] flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) setPortalForm(null); }}>
          <section className="w-full max-w-md rounded-[24px] bg-white p-5 shadow-2xl dark:bg-slate-900">
            <h3 className="mb-4 text-base font-black">{master.portals.some((p) => p.id === portalForm.id) ? "Edit Portal" : "Add Portal"}</h3>
            <div className="space-y-3">
              <div><label className={labelCls}>Portal name (English)</label>
                <input autoFocus value={portalForm.name} onChange={(e) => setPortalForm({ ...portalForm, name: e.target.value })} placeholder="e.g. eDistrict Kerala" className={inputCls} /></div>
              <div><label className={labelCls}>പേര് (മലയാളം)</label>
                <input value={portalForm.ml} onChange={(e) => setPortalForm({ ...portalForm, ml: e.target.value })} placeholder="ഇ-ഡിസ്ട്രിക്ട് കേരള" className={inputCls} /></div>
              <div><label className={labelCls}>Website link</label>
                <input value={portalForm.url} onChange={(e) => setPortalForm({ ...portalForm, url: e.target.value })} placeholder="https://…" className={inputCls} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={labelCls}>Category</label>
                  <select value={portalForm.category} onChange={(e) => setPortalForm({ ...portalForm, category: e.target.value })} className={inputCls}>
                    {PORTAL_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </select></div>
                <div><label className={labelCls}>Colour</label>
                  <select value={portalForm.color} onChange={(e) => setPortalForm({ ...portalForm, color: e.target.value })} className={inputCls}>
                    <option value="from-violet-500 to-fuchsia-700">Violet</option>
                    <option value="from-sky-500 to-blue-700">Blue</option>
                    <option value="from-emerald-500 to-green-700">Green</option>
                    <option value="from-orange-500 to-rose-600">Orange</option>
                    <option value="from-amber-500 to-orange-700">Amber</option>
                    <option value="from-slate-600 to-slate-900">Slate</option>
                    <option value="from-pink-500 to-rose-600">Pink</option>
                    <option value="from-teal-500 to-emerald-700">Teal</option>
                  </select></div>
              </div>
              <div><label className={labelCls}>Note</label>
                <input value={portalForm.note} onChange={(e) => setPortalForm({ ...portalForm, note: e.target.value })} placeholder="What is this portal for?" className={inputCls} /></div>
            </div>
            <div className="mt-5 flex gap-2">
              <button onClick={() => setPortalForm(null)} className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-extrabold text-slate-500 dark:border-white/10">Cancel</button>
              <button onClick={savePortalForm} className="flex-1 rounded-xl bg-violet-600 px-3 py-2.5 text-xs font-extrabold text-white">Save Portal</button>
            </div>
          </section>
        </div>
      )}

      {/* Service form */}
      {serviceForm && (
        <div className="fixed inset-0 z-[10010] flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) setServiceForm(null); }}>
          <section className="max-h-[92vh] w-full max-w-lg overflow-auto rounded-[24px] bg-white p-5 shadow-2xl dark:bg-slate-900">
            <h3 className="mb-4 text-base font-black">{master.services.some((s) => s.id === serviceForm.id) ? "Edit Service" : "Add Service"}</h3>
            <div className="space-y-3">
              <div><label className={labelCls}>Service name (English)</label>
                <input autoFocus value={serviceForm.name} onChange={(e) => setServiceForm({ ...serviceForm, name: e.target.value })} placeholder="e.g. INCOME CERTIFICATE" className={inputCls} /></div>
              <div><label className={labelCls}>സേവനം (മലയാളം)</label>
                <input value={serviceForm.ml} onChange={(e) => setServiceForm({ ...serviceForm, ml: e.target.value })} placeholder="വരുമാന സർട്ടിഫിക്കറ്റ്" className={inputCls} /></div>
              <div><label className={labelCls}>Portal</label>
                <select value={serviceForm.portalId} onChange={(e) => setServiceForm({ ...serviceForm, portalId: e.target.value })} className={inputCls}>
                  {master.portals.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select></div>
              <div>
                <label className={labelCls}>Documents — one per line: English | മലയാളം</label>
                <textarea value={serviceForm.docsText} onChange={(e) => setServiceForm({ ...serviceForm, docsText: e.target.value })} rows={8} placeholder={"AADHAAR CARD | ആധാർ കാർഡ്\nRATION CARD | റേഷൻ കാർഡ്"} className={`${inputCls} resize-y font-mono text-xs`} />
              </div>
            </div>
            <div className="mt-5 flex gap-2">
              <button onClick={() => setServiceForm(null)} className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-extrabold text-slate-500 dark:border-white/10">Cancel</button>
              <button onClick={saveServiceForm} className="flex-1 rounded-xl bg-violet-600 px-3 py-2.5 text-xs font-extrabold text-white">Save Service</button>
            </div>
          </section>
        </div>
      )}

      {toast && (
        <div className="fixed left-1/2 top-5 z-[10020] flex -translate-x-1/2 items-center gap-2 rounded-full bg-emerald-600 py-2.5 pl-3 pr-4 text-xs font-extrabold text-white shadow-xl">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-emerald-600">
            <Check size={13} strokeWidth={3.5} />
          </span>
          {toast}
        </div>
      )}
    </div>
  );
}
