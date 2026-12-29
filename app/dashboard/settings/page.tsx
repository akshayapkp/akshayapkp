"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { deleteHomepagePoster, uploadHomepagePoster } from "@/lib/homepage-poster-storage";
import { ArrowLeft, ImagePlus, Palette, Save, Settings2, Trash2, Upload, X, UsersRound, ShieldCheck, Home, LayoutGrid, FileCog, MonitorPlay, ScanLine } from "lucide-react";
import { useRouter } from "next/navigation";
import AppearanceStudio from "./AppearanceStudio";
import { CENTRE_CONTACT_DEFAULTS, BOOKING_DEFAULTS, mergeContact, mergeBooking } from "@/app/lib/homepage-contact";
import {
  DEFAULT_APPEARANCE,
  HOME_DEFAULT_TEMPLATE,
  STAFF_DEFAULT_TEMPLATE,
  dispatchAppearance,
  normalizeAppearance,
  resolvePalette,
  type AppearanceSettings,
  type CustomTheme,
} from "@/lib/appearance-themes";

const ROW_ID = 999999;
const HOMEPAGE_ROW_ID = 999998;
const STORAGE_KEY = "__smart_akshaya_shared_storage__";

type ServiceItem = { id?: string; name?: string; title?: string; serviceName?: string };
type Poster = { id: string; title: string; subtitle: string; image: string; storagePath?: string; serviceName: string; apply: boolean };
type ServiceConfig = { fields: string[]; documents: string[] };

const FIELD_OPTIONS = [
  ["name","പേര്"],["mobile","മൊബൈൽ നമ്പർ"],["address","വിലാസം"],["dob","ജനന തീയതി"],
  ["aadhaar","ആധാർ നമ്പർ"],["parentName","രക്ഷിതാവിന്റെ പേര്"]
] as const;

const DEFAULT_SETTINGS = {
  contact: { ...CENTRE_CONTACT_DEFAULTS },
  booking: { ...BOOKING_DEFAULTS },
  theme: { primary: "#155eef", accent: "#06b6d4", background: "#f7fbff" },
  appearance: DEFAULT_APPEARANCE as AppearanceSettings,
  posters: [] as Poster[],
  serviceConfigs: {} as Record<string, ServiceConfig>,
};

function serviceName(s: ServiceItem) {
  return String(s.name || s.title || s.serviceName || "").trim();
}

export default function SettingsPage() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [tab, setTab] = useState<"overview"|"home"|"posters"|"forms"|"appearance">("overview");
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [selectedService, setSelectedService] = useState("");
  const [newDoc, setNewDoc] = useState("");
  const [poster, setPoster] = useState({ title:"", subtitle:"", serviceName:"", image:"", apply:true });
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [showNewService, setShowNewService] = useState(false);
  const [newServiceName, setNewServiceName] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedAppearance, setSavedAppearance] = useState<AppearanceSettings>(DEFAULT_APPEARANCE);
  const savedAppearanceRef = useRef(savedAppearance);
  savedAppearanceRef.current = savedAppearance;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [message, setMessage] = useState("");

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
    const admin = String(user.role || "").toLowerCase() === "admin";
    setIsAdmin(admin);
    setAuthChecked(true);
    if (!admin) { router.replace("/dashboard"); return; }

    (async () => {
      try {
        const response = await fetch("/api/homepage-settings", { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) {
          const diagnostic = payload.diagnostic ? JSON.stringify(payload.diagnostic) : "";
          throw new Error([payload.error || "Homepage settings load failed.", diagnostic].filter(Boolean).join(" "));
        }
        const saved = payload.homepageSettings || {};
        const appearance = normalizeAppearance(saved);
        setSavedAppearance(appearance);
        setSettings({
          ...DEFAULT_SETTINGS,
          ...saved,
          contact: mergeContact(saved.contact),
          booking: mergeBooking(saved.booking),
          theme: { ...DEFAULT_SETTINGS.theme, ...(saved.theme || {}) },
          appearance,
          posters: Array.isArray(saved.posters) ? saved.posters : [],
          serviceConfigs: saved.serviceConfigs || {},
        });
        const serviceResponse = await fetch("/api/admin-settings", { cache: "no-store" });
        const servicePayload = await serviceResponse.json();
        if (!serviceResponse.ok) {
          const diagnostic = servicePayload.diagnostic ? JSON.stringify(servicePayload.diagnostic) : "";
          throw new Error([servicePayload.error || "Settings load failed.", diagnostic].filter(Boolean).join(" "));
        }
        const serviceData = servicePayload.data || {};
        const managed = Array.isArray(serviceData.managedServices) ? serviceData.managedServices : [];
        if (managed.length) setServices(managed.filter((s: ServiceItem) => serviceName(s)));
        else {
          const local = JSON.parse(localStorage.getItem("managedServices") || "[]");
          setServices(Array.isArray(local) ? local.filter((s: ServiceItem) => serviceName(s)) : []);
        }
      } catch (e) {
        console.error(e);
        setMessage("Settings load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
      }
    })();
  }, [router]);

  const selectedConfig = settings.serviceConfigs[selectedService] || { fields:["name","mobile","address"], documents:[] };

  async function saveSettings(next = settings) {
    // Keep the legacy homepage theme fields in sync with the chosen
    // homepage template so older code keeps reading the right colours.
    const appearance = normalizeAppearance({ appearance: next.appearance });
    const homePalette = resolvePalette(appearance.home, appearance.customThemes);
    next = {
      ...next,
      appearance,
      theme: {
        primary: homePalette.primary,
        accent: homePalette.accent,
        background: homePalette.background,
      },
    };
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/homepage-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ homepageSettings: next }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        const diagnostic = result.diagnostic ? JSON.stringify(result.diagnostic) : "";
        throw new Error([result.error || "Homepage settings save failed.", diagnostic].filter(Boolean).join(" "));
      }
      localStorage.setItem("homepageSettings", JSON.stringify(next));
      setSettings(next);
      setSavedAppearance(appearance);
      dispatchAppearance(appearance);
      setMessage("Settings saved successfully.");
    } catch (e) {
      console.error(e); setMessage(e instanceof Error ? "Settings save ചെയ്യാൻ കഴിഞ്ഞില്ല: " + e.message : "Settings save ചെയ്യാൻ കഴിഞ്ഞില്ല.");
    } finally { setSaving(false); }
  }

  const appearanceDirty =
    JSON.stringify(settings.appearance) !== JSON.stringify(savedAppearance);

  function updateAppearance(surface: "home" | "staff", selection: AppearanceSettings["home"]) {
    const appearance = { ...settings.appearance, [surface]: selection };
    setSettings(s => ({ ...s, appearance }));
    dispatchAppearance(appearance, { preview: true });
  }

  /**
   * Save the My Themes library permanently right away. This is separate
   * from applying a theme (card click + Save Settings): it writes only
   * the library (plus a safe default fallback if a deleted theme was in
   * use) on top of the latest saved record, so an unsaved preview or
   * unsaved contact edits are never silently saved along with it.
   * Discard preview therefore never deletes a saved library theme.
   */
  async function saveCustomThemes(nextThemes: CustomTheme[]) {
    try {
      const getResponse = await fetch("/api/homepage-settings", { cache: "no-store" });
      const payload = await getResponse.json();
      if (!getResponse.ok) throw new Error(payload.error || "Settings load failed.");
      const base = payload.homepageSettings && typeof payload.homepageSettings === "object"
        ? payload.homepageSettings
        : settingsRef.current;
      const baseAppearance = normalizeAppearance(base);
      const fallbackSelection = (selection: AppearanceSettings["home"], defaultTemplate: string) =>
        selection.template.startsWith("custom:") &&
        !nextThemes.some(t => `custom:${t.id}` === selection.template)
          ? { ...selection, template: defaultTemplate }
          : selection;
      const newSavedAppearance: AppearanceSettings = {
        home: fallbackSelection(baseAppearance.home, HOME_DEFAULT_TEMPLATE),
        staff: fallbackSelection(baseAppearance.staff, STAFF_DEFAULT_TEMPLATE),
        customThemes: nextThemes,
      };
      const homePalette = resolvePalette(newSavedAppearance.home, nextThemes);
      const next = {
        ...base,
        appearance: newSavedAppearance,
        theme: {
          primary: homePalette.primary,
          accent: homePalette.accent,
          background: homePalette.background,
        },
      };
      const putResponse = await fetch("/api/homepage-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ homepageSettings: next }),
      });
      const result = await putResponse.json();
      if (!putResponse.ok || !result.success) {
        throw new Error(result.error || "Theme save failed.");
      }
      localStorage.setItem("homepageSettings", JSON.stringify(next));
      setSavedAppearance(newSavedAppearance);
      const current = settingsRef.current.appearance;
      const previewAppearance: AppearanceSettings = {
        home: fallbackSelection(current.home, HOME_DEFAULT_TEMPLATE),
        staff: fallbackSelection(current.staff, STAFF_DEFAULT_TEMPLATE),
        customThemes: nextThemes,
      };
      setSettings(s => ({ ...s, appearance: previewAppearance }));
      const selectionsDirty =
        JSON.stringify([previewAppearance.home, previewAppearance.staff]) !==
        JSON.stringify([newSavedAppearance.home, newSavedAppearance.staff]);
      dispatchAppearance(previewAppearance, { preview: selectionsDirty });

      const removed = baseAppearance.customThemes.filter(
        t => !nextThemes.some(n => n.id === t.id),
      );
      const fellBack: string[] = [];
      if (newSavedAppearance.home.template !== baseAppearance.home.template) fellBack.push("Homepage");
      if (newSavedAppearance.staff.template !== baseAppearance.staff.template) fellBack.push("Staff Dashboard");
      if (previewAppearance.home.template !== current.home.template && !fellBack.includes("Homepage")) fellBack.push("Homepage preview");
      if (previewAppearance.staff.template !== current.staff.template && !fellBack.includes("Staff Dashboard")) fellBack.push("Staff preview");
      let message: string;
      if (removed.length) {
        message = `"${removed[0].name}" theme delete ചെയ്തു.` +
          (fellBack.length
            ? ` അത് ഉപയോഗിച്ചിരുന്ന ${fellBack.join(" + ")} default theme-ലേക്ക് സുരക്ഷിതമായി മാറ്റി.`
            : "");
      } else {
        message = "Theme My Themes-ൽ save ചെയ്തു ✓ Apply ചെയ്യാൻ താഴെ card click ചെയ്ത് Save Settings അമർത്തുക.";
      }
      setMessage(message);
      return { ok: true, message };
    } catch (e) {
      console.error(e);
      return {
        ok: false,
        message: "Theme save ചെയ്യാൻ കഴിഞ്ഞില്ല" + (e instanceof Error ? ": " + e.message : "."),
      };
    }
  }

  useEffect(() => {
    if (tab !== "appearance" && appearanceDirty) {
      dispatchAppearance(savedAppearance);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    return () => {
      // Leaving Settings without saving: drop the preview.
      dispatchAppearance(savedAppearanceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateContact(key: keyof typeof settings.contact, value: string) {
    setSettings(s => ({ ...s, contact: { ...s.contact, [key]: value } }));
  }

  async function handlePosterFile(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setMessage("Image file മാത്രം upload ചെയ്യുക.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setMessage("Poster image 8 MB-ൽ താഴെയായിരിക്കണം.");
      return;
    }
    setPosterFile(file);
    setPoster(p => ({ ...p, image: URL.createObjectURL(file) }));
    setMessage("Poster selected. Add Poster അമർത്തുമ്പോൾ Storage-ലേക്ക് upload ചെയ്യും.");
  }

  async function addCustomService() {
    const name = newServiceName.trim();
    if (!name) { setMessage("പുതിയ service name നൽകുക."); return; }
    try {
      const readResponse = await fetch("/api/admin-settings", { cache: "no-store" });
      const readPayload = await readResponse.json();
      if (!readResponse.ok) throw new Error(readPayload.error || "Settings load failed.");
      const current = Array.isArray(readPayload.data?.managedServices) ? readPayload.data.managedServices : [];
      const existing = current.find((s: ServiceItem) => serviceName(s).toLowerCase() === name.toLowerCase());
      if (existing) {
        setServices(current.filter((s: ServiceItem) => serviceName(s)));
        setPoster(p => ({ ...p, serviceName: serviceName(existing) }));
        setShowNewService(false); setNewServiceName(""); setMessage("ഈ service ഇതിനകം ഉണ്ട്."); return;
      }
      const created = { id: "custom-" + Date.now(), name, title: name };
      const saveResponse = await fetch("/api/admin-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: { managedServices: [created, ...current] } }),
      });
      const savePayload = await saveResponse.json();
      if (!saveResponse.ok || !savePayload.success) throw new Error(savePayload.error || "Settings save failed.");
      setServices([created, ...current].filter((s: ServiceItem) => serviceName(s)));
      setPoster(p => ({ ...p, serviceName: name }));
      setShowNewService(false); setNewServiceName(""); setMessage("പുതിയ service ചേർത്തു. ഇനി Service Forms-ൽ fields/documents set ചെയ്യാം.");
    } catch (e) { console.error(e); setMessage(e instanceof Error ? "പുതിയ service save ചെയ്യാൻ കഴിഞ്ഞില്ല: " + e.message : "പുതിയ service save ചെയ്യാൻ കഴിഞ്ഞില്ല."); }
  }

  async function addPoster() {
    if (!poster.title.trim() || !posterFile) {
      setMessage("Poster title, image എന്നിവ നൽകുക.");
      return;
    }

    setSaving(true);
    setMessage("Poster Storage-ലേക്ക് upload ചെയ്യുന്നു...");
    try {
      const uploaded = await uploadHomepagePoster(posterFile);
      const nextPoster: Poster = {
        ...poster,
        id: crypto.randomUUID(),
        title: poster.title.trim(),
        subtitle: poster.subtitle.trim(),
        image: uploaded.publicUrl,
        storagePath: uploaded.storagePath,
        serviceName: poster.serviceName,
        apply: poster.apply,
      };
      const nextSettings = { ...settings, posters: [nextPoster, ...settings.posters] };
      setPoster({ title:"", subtitle:"", serviceName:"", image:"", apply:true });
      setPosterFile(null);
      await saveSettings(nextSettings);
    } catch (e) {
      console.error(e);
      setMessage("Poster upload ചെയ്യാൻ കഴിഞ്ഞില്ല. Supabase Storage bucket/policy setup പരിശോധിക്കുക.");
    } finally {
      setSaving(false);
    }
  }

  async function removePoster(p: Poster) {
    setSaving(true);
    setMessage("Poster remove ചെയ്യുന്നു...");
    try {
      if (p.storagePath) await deleteHomepagePoster(p.storagePath);
      const nextSettings = { ...settings, posters: settings.posters.filter(x => x.id !== p.id) };
      await saveSettings(nextSettings);
    } catch (e) {
      console.error(e);
      setMessage("Poster remove ചെയ്യാൻ കഴിഞ്ഞില്ല.");
    } finally {
      setSaving(false);
    }
  }

  function toggleField(field: string) {
    const current = selectedConfig.fields.includes(field);
    const fields = current ? selectedConfig.fields.filter(f => f !== field) : [...selectedConfig.fields, field];
    setSettings(s => ({ ...s, serviceConfigs: { ...s.serviceConfigs, [selectedService]: { ...selectedConfig, fields } } }));
  }

  function addDocument() {
    const doc = newDoc.trim();
    if (!selectedService || !doc) return;
    if (selectedConfig.documents.includes(doc)) return;
    setSettings(s => ({ ...s, serviceConfigs: { ...s.serviceConfigs, [selectedService]: { ...selectedConfig, documents: [...selectedConfig.documents, doc] } } }));
    setNewDoc("");
  }

  function removeDocument(doc: string) {
    setSettings(s => ({ ...s, serviceConfigs: { ...s.serviceConfigs, [selectedService]: { ...selectedConfig, documents: selectedConfig.documents.filter(d => d !== doc) } } }));
  }

  if (!authChecked || !isAdmin) return <main className="min-h-screen bg-slate-50 p-8" />;

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-cyan-50/40 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-[1450px]">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-cyan-50 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-cyan-700"><Settings2 size={13}/> Settings</div>
            <h1 className="mt-2 text-3xl font-black text-slate-900">Website & Service Settings</h1>
            <p className="mt-1 text-sm font-medium text-slate-500">Homepage, posters, service forms, contact details and theme — Admin only.</p>
          </div>
          {tab !== "overview" && <button onClick={() => setTab("overview")} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600"><ArrowLeft size={16}/> All Settings</button>}
        </div>

        <div className="w-full">
          {tab === "overview" ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {[
                ["home","Customer Homepage","Homepage, contact numbers, email, address","Homepage settings",Home,"cyan"],
                ["staff","Staff Management","Staff accounts, roles, salary and login","Open staff settings",UsersRound,"violet"],
                ["permissions","Feature Permissions","Staff / Accountant feature access","Open access settings",ShieldCheck,"amber"],
                ["posters","Posters & Notices","Homepage posters and new service notices","Manage posters",ImagePlus,"pink"],
                ["forms","Service Forms","Customer fields and required documents","Manage service forms",FileCog,"blue"],
                ["appearance","Appearance","Homepage + staff dashboard colour themes & animation","Open Theme Studio",Palette,"emerald"],
                ["tv","TV Management","Office TV slideshow, advertisements, poster validity and auto-delete","Manage TV display",MonitorPlay,"indigo"],
                ["smartscan","Smart Scan & Print Station","Customer scan tools and admin print workflow","Open Smart Scan",ScanLine,"sky"],
              ].map(([key,title,desc,sub,Icon,tone]) => (
                <button
                  key={String(key)}
                  type="button"
                  onClick={() => {
                    if (key === "smartscan") router.push("/print-station-admin");
                    else if (key === "tv") router.push("/dashboard/settings/tv-management");
                    else if (key === "staff") router.push("/dashboard/staff-management");
                    else if (key === "permissions") router.push("/dashboard/feature-permissions");
                    else setTab(key as any);
                  }}
                  className="group flex min-h-[190px] w-full flex-col rounded-3xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:-translate-y-1 hover:border-cyan-200 hover:shadow-xl"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="rounded-2xl bg-slate-100 p-3 text-slate-700 transition group-hover:bg-cyan-50 group-hover:text-cyan-700"><Icon size={22}/></div>
                    <span className="rounded-full bg-slate-50 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400">Settings</span>
                  </div>
                  <h2 className="mt-5 text-lg font-black text-slate-900">{String(title)}</h2>
                  <p className="mt-1 min-h-10 flex-1 text-xs font-medium leading-5 text-slate-500">{String(desc)}</p>
                  <div className="mt-4 flex items-center gap-2 text-xs font-black text-cyan-700">{String(sub)} <span className="transition group-hover:translate-x-1">→</span></div>
                </button>
              ))}
            </div>
          ) : (
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">

            {tab==="home" && (
              <div>
                <h2 className="text-xl font-black text-slate-900">Customer Homepage</h2>
                <p className="mt-1 text-sm text-slate-500">Homepage-ൽ കാണിക്കേണ്ട contact details ഇവിടെ update ചെയ്യാം.</p>
                <div className="mt-6 grid gap-4 md:grid-cols-2">
                  {[
                    ["mobile","Mobile Number (വിളിക്കാൻ)","9447906582"],["whatsapp","Enquiry WhatsApp Number (ചോദ്യങ്ങൾക്ക്)","9037296582"],["mobile2","Mobile Number 2 (optional)","+91 98XXXXXXXX"],["email","Email ID","example@email.com"],["address","Address","അക്ഷയ സെന്റർ, പൂക്കിപ്പറമ്പ്"],["hours","Working Hours","തിങ്കൾ – ശനി: 9:30 AM – 6:30 PM"],["mapQuery","Map Search / Place Name","Akshaya Centre Pookiparamb"],["mapUrl","Google Maps Link (optional)","https://maps.app.goo.gl/..."],["latitude","Latitude (optional)","10.xxxxxx"],["longitude","Longitude (optional)","76.xxxxxx"]
                  ].map(([key,label,placeholder]) => (
                    <label key={key} className="block">
                      <span className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-500">{label}</span>
                      <input value={(settings.contact as any)[key] || ""} onChange={e => updateContact(key as any,e.target.value)} placeholder={placeholder} className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm font-semibold outline-none focus:border-cyan-400 focus:bg-white"/>
                    </label>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-5 text-slate-500">Mobile/WhatsApp number homepage-ലെ call button, WhatsApp icon, contact, footer എന്നിവിടങ്ങളിലെല്ലാം ഉപയോഗിക്കും. Map-ന് Google Maps link അല്ലെങ്കിൽ latitude/longitude കൊടുത്താൽ exact pin കിട്ടും; ഇല്ലെങ്കിൽ place name search ഉപയോഗിക്കും.</p>
                <div className="mt-7 rounded-3xl border border-slate-200 bg-slate-50 p-5">
                  <label className="flex cursor-pointer items-center justify-between gap-4">
                    <span><b className="block text-sm text-slate-900">Online Booking / Application</b><small className="text-xs text-slate-500">Off ആക്കിയാൽ customer-ന് homepage-ൽ നിന്ന് അപേക്ഷ submit ചെയ്യാൻ പറ്റില്ല.</small></span>
                    <input type="checkbox" checked={settings.booking.enabled} onChange={e=>setSettings(s=>({...s,booking:{...s.booking,enabled:e.target.checked}}))} className="h-5 w-5"/>
                  </label>
                  <label className="mt-5 flex cursor-pointer items-center justify-between gap-4">
                    <span><b className="block text-sm text-slate-900">Booking-ഉം Enquiry-യും ഒരേ WhatsApp number</b><small className="text-xs text-slate-500">On ആണെങ്കിൽ മുകളിലെ Enquiry WhatsApp number-ലേക്ക് തന്നെ booking message വരും.</small></span>
                    <input type="checkbox" checked={settings.booking.sameAsEnquiry} onChange={e=>setSettings(s=>({...s,booking:{...s.booking,sameAsEnquiry:e.target.checked}}))} className="h-5 w-5"/>
                  </label>
                  {!settings.booking.sameAsEnquiry && (
                    <label className="mt-4 block">
                      <span className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-500">Booking WhatsApp Number (അപേക്ഷകൾ വരേണ്ട നമ്പർ)</span>
                      <input value={settings.booking.whatsapp} onChange={e=>setSettings(s=>({...s,booking:{...s.booking,whatsapp:e.target.value}}))} placeholder="9037296582" className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-sm font-semibold outline-none focus:border-cyan-400"/>
                      <small className="mt-2 block text-xs text-slate-500">Customer service book ചെയ്ത് submit ചെയ്യുമ്പോൾ വിവരങ്ങൾ ഈ number-ലേക്ക് WhatsApp message ആയി പോകും. Floating WhatsApp icon Enquiry number-ലേക്ക് തന്നെ പോകും.</small>
                    </label>
                  )}
                  <label className="mt-5 block">
                    <span className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-500">WhatsApp Booking Message Template</span>
                    <textarea value={settings.booking.whatsappTemplate} onChange={e=>setSettings(s=>({...s,booking:{...s.booking,whatsappTemplate:e.target.value}}))} rows={7} className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-sm font-semibold outline-none focus:border-cyan-400"/>
                    <small className="mt-2 block text-xs text-slate-500">{"{applicationNumber} {service} {name} {mobile} {date}"} എന്നിവ automatic ആയി നിറയും. രേഖകളുടെ list താഴെ ചേരും.</small>
                  </label>
                </div>
              </div>
            )}

            {tab==="posters" && (
              <div>
                <h2 className="text-xl font-black text-slate-900">New Services & Notices</h2>
                <p className="mt-1 text-sm text-slate-500">Poster upload ചെയ്ത് ഏത് service-ലേക്ക് Apply button പോകണം എന്ന് തിരഞ്ഞെടുക്കാം.</p>
                <div className="mt-6 grid gap-4 md:grid-cols-2">
                  <input value={poster.title} onChange={e=>setPoster(p=>({...p,title:e.target.value}))} placeholder="Poster title (ഉദാ: Scholarship)" className="rounded-2xl border p-3.5"/>
                  <input value={poster.subtitle} onChange={e=>setPoster(p=>({...p,subtitle:e.target.value}))} placeholder="Short description" className="rounded-2xl border p-3.5"/>
                  <div className="md:col-span-2 space-y-2"><div className="flex gap-2"><select value={poster.serviceName} onChange={e=>setPoster(p=>({...p,serviceName:e.target.value}))} className="min-w-0 flex-1 rounded-2xl border p-3.5"><option value="">Service select ചെയ്യുക (optional)</option>{services.map(s=><option key={serviceName(s)} value={serviceName(s)}>{serviceName(s)}</option>)}</select><button type="button" onClick={()=>setShowNewService(v=>!v)} className="rounded-2xl border border-cyan-200 bg-cyan-50 px-4 text-xs font-black text-cyan-700">＋ New Service</button></div>{showNewService && <div className="flex gap-2 rounded-2xl border border-cyan-100 bg-cyan-50/60 p-3"><input value={newServiceName} onChange={e=>setNewServiceName(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();addCustomService();}}} placeholder="പുതിയ service name" className="min-w-0 flex-1 rounded-xl border bg-white px-3 py-2.5"/><button type="button" onClick={addCustomService} className="rounded-xl bg-cyan-600 px-4 font-black text-white">Add</button></div>}</div>
                  <label className="md:col-span-2 flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-cyan-200 bg-cyan-50/50 p-8 text-sm font-black text-cyan-700">
                    <ImagePlus size={20}/> {poster.image ? "Poster selected ✓" : "Poster image upload ചെയ്യുക"}
                    <input type="file" accept="image/*" className="hidden" onChange={e=>handlePosterFile(e.target.files?.[0])}/>
                  </label>
                  {poster.image && <img src={poster.image} alt="Poster preview" className="max-h-64 w-full rounded-2xl object-contain bg-slate-100 md:col-span-2"/>}
                  <button onClick={addPoster} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 font-black text-white"><ImagePlus size={17}/> Add Poster</button>
                </div>
                <div className="mt-8 space-y-3">
                  {settings.posters.map(p=>(
                    <div key={p.id} className="flex flex-col gap-3 rounded-2xl border p-3 sm:flex-row sm:items-center">
                      <img src={p.image} alt={p.title} className="h-20 w-32 rounded-xl object-cover bg-slate-100"/>
                      <div className="min-w-0 flex-1"><b className="block truncate">{p.title}</b><span className="text-xs text-slate-500">{p.serviceName || "No Apply service"}</span></div>
                      <button onClick={()=>void removePoster(p)} className="rounded-xl p-2 text-rose-600 hover:bg-rose-50"><Trash2 size={17}/></button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab==="forms" && (
              <div>
                <h2 className="text-xl font-black text-slate-900">Service Request Form</h2>
                <p className="mt-1 text-sm text-slate-500">ഓരോ service-ക്കും customer form-ൽ വേണ്ട വിവരങ്ങളും ആവശ്യമായ രേഖകളും set ചെയ്യാം.</p>
                <select value={selectedService} onChange={e=>setSelectedService(e.target.value)} className="mt-6 w-full rounded-2xl border p-3.5">
                  <option value="">Service select ചെയ്യുക</option>
                  {services.map(s=><option key={serviceName(s)} value={serviceName(s)}>{serviceName(s)}</option>)}
                </select>
                {selectedService && (
                  <div className="mt-5 space-y-6">
                    <div>
                      <h3 className="font-black text-slate-800">Customer Information</h3>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {FIELD_OPTIONS.map(([key,label])=>(
                          <label key={key} className="flex cursor-pointer items-center gap-3 rounded-xl border bg-slate-50 px-4 py-3">
                            <input type="checkbox" checked={selectedConfig.fields.includes(key)} onChange={()=>toggleField(key)} className="h-4 w-4"/>
                            <span className="text-sm font-bold">{label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <div>
                      <h3 className="font-black text-slate-800">Required Documents</h3>
                      <div className="mt-3 flex gap-2">
                        <input value={newDoc} onChange={e=>setNewDoc(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();addDocument();}}} placeholder="ഉദാ: Aadhaar copy, Photo..." className="flex-1 rounded-xl border p-3"/>
                        <button onClick={addDocument} className="rounded-xl bg-cyan-600 px-5 font-black text-white">Add</button>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {selectedConfig.documents.map(doc=><span key={doc} className="inline-flex items-center gap-2 rounded-full bg-cyan-50 px-3 py-2 text-xs font-bold text-cyan-800">{doc}<button onClick={()=>removeDocument(doc)}><X size={13}/></button></span>)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab==="appearance" && (
              <div>
                <h2 className="text-xl font-black text-slate-900">Appearance Theme Studio</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Customer Homepage-നും Staff Dashboard-നും വെവ്വേറെ colour template-ഉം animation-ഉം.
                  Card click ചെയ്താൽ preview കാണാം — <b>Save Settings</b> അമർത്തിയാൽ മാത്രം apply permanent ആകും.
                  സ്വന്തം theme ഉണ്ടാക്കാൻ <b>My Themes</b> ഉപയോഗിക്കൂ.
                </p>
                {appearanceDirty && (
                  <div className="mt-4 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] font-bold text-amber-800">
                    <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500" />
                    Preview മാത്രമാണ് കാണുന്നത് — permanent ആക്കാൻ താഴെ Save Settings അമർത്തുക.
                    <button
                      type="button"
                      className="ml-auto rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-black text-amber-700"
                      onClick={() => {
                        setSettings(s => ({ ...s, appearance: savedAppearance }));
                        dispatchAppearance(savedAppearance);
                      }}
                    >
                      Discard preview
                    </button>
                  </div>
                )}
                <div className="mt-6">
                  <AppearanceStudio
                    appearance={settings.appearance}
                    onSelectionChange={updateAppearance}
                    onSaveCustomThemes={saveCustomThemes}
                  />
                </div>
              </div>
            )}

            <div className="mt-8 flex items-center justify-between gap-4 border-t pt-5">
              {message ? <p className="text-sm font-bold text-cyan-700">{message}</p> : appearanceDirty && tab === "appearance" ? <p className="flex items-center gap-2 text-sm font-bold text-amber-600"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500" />Unsaved theme preview</p> : <span/>}
              <button disabled={saving} onClick={()=>saveSettings()} className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-cyan-500 px-6 py-3.5 text-sm font-black text-white shadow-lg disabled:opacity-60"><Save size={17}/>{saving ? "Saving..." : "Save Settings"}</button>
            </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
