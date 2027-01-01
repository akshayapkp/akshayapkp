"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { deleteHomepagePoster, uploadHomepagePoster } from "@/lib/homepage-poster-storage";
import { ArrowLeft, ImagePlus, Save, Search, Settings2, Trash2, X, ArrowRight, ShieldCheck } from "lucide-react";
import { DEFAULT_MANAGED_SERVICES } from "@/app/dashboard/lib/defaultServices";
import { CATEGORY_ORDER, categoryLabel, isServiceHidden, normalizeServiceKey, serviceCategory } from "@/lib/homepage-services";
import { featureIcon } from "@/app/components/feature-icons";
import { settingsCardFeatures } from "@/lib/site-features";
import { SERVICE_CATALOG } from "@/app/dashboard/tools/serviceDocumentCatalog";

/* Soft gradient + tint per Settings card tone (registry `tone`). */
const CARD_TONES: Record<string, { icon: string; chip: string; link: string; ring: string }> = {
  cyan: { icon: "from-cyan-500 to-blue-600", chip: "bg-cyan-50 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-300", link: "text-cyan-700 dark:text-cyan-300", ring: "hover:border-cyan-300 dark:hover:border-cyan-700" },
  violet: { icon: "from-violet-500 to-fuchsia-600", chip: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300", link: "text-violet-700 dark:text-violet-300", ring: "hover:border-violet-300 dark:hover:border-violet-700" },
  amber: { icon: "from-amber-500 to-orange-600", chip: "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300", link: "text-amber-700 dark:text-amber-300", ring: "hover:border-amber-300 dark:hover:border-amber-700" },
  pink: { icon: "from-pink-500 to-rose-600", chip: "bg-pink-50 text-pink-700 dark:bg-pink-950 dark:text-pink-300", link: "text-pink-700 dark:text-pink-300", ring: "hover:border-pink-300 dark:hover:border-pink-700" },
  blue: { icon: "from-blue-500 to-indigo-600", chip: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300", link: "text-blue-700 dark:text-blue-300", ring: "hover:border-blue-300 dark:hover:border-blue-700" },
  emerald: { icon: "from-emerald-500 to-teal-600", chip: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300", link: "text-emerald-700 dark:text-emerald-300", ring: "hover:border-emerald-300 dark:hover:border-emerald-700" },
  indigo: { icon: "from-indigo-500 to-violet-600", chip: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300", link: "text-indigo-700 dark:text-indigo-300", ring: "hover:border-indigo-300 dark:hover:border-indigo-700" },
  sky: { icon: "from-sky-500 to-cyan-600", chip: "bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300", link: "text-sky-700 dark:text-sky-300", ring: "hover:border-sky-300 dark:hover:border-sky-700" },
  teal: { icon: "from-teal-500 to-emerald-600", chip: "bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300", link: "text-teal-700 dark:text-teal-300", ring: "hover:border-teal-300 dark:hover:border-teal-700" },
  rose: { icon: "from-rose-500 to-pink-600", chip: "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300", link: "text-rose-700 dark:text-rose-300", ring: "hover:border-rose-300 dark:hover:border-rose-700" },
  red: { icon: "from-red-500 to-rose-600", chip: "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300", link: "text-red-700 dark:text-red-300", ring: "hover:border-red-300 dark:hover:border-red-700" },
  orange: { icon: "from-orange-500 to-amber-600", chip: "bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300", link: "text-orange-700 dark:text-orange-300", ring: "hover:border-orange-300 dark:hover:border-orange-700" },
};

/* Settings sections, in display order. Every settings surface in the
   site has a card here (registry `settingsCard`), so Settings is the
   one place for all configuration. */
const SETTINGS_GROUPS = ["Website", "Staff & Access", "Services & Print", "Accounts"] as const;
import { useRouter } from "next/navigation";
import AppearanceStudio from "./AppearanceStudio";
import PrefScopeToggle from "@/app/components/PrefScopeToggle";
import { useUserPreferences } from "@/app/components/useUserPreferences";
import type { PrefScope } from "@/lib/user-preferences";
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

/* Required Documents suggestions: common documents first, then every
   document already used in the service catalogue (English + Malayalam),
   then documents configured on other services. Typing filters in both
   languages; free typing + Add still works for a brand-new name. */
const COMMON_DOCUMENTS: { en: string; ml: string }[] = [
  { en: "Aadhaar Card", ml: "ആധാർ കാർഡ്" },
  { en: "Ration Card", ml: "റേഷൻ കാർഡ്" },
  { en: "Voter ID", ml: "വോട്ടർ ഐഡി" },
  { en: "PAN Card", ml: "പാൻ കാർഡ്" },
  { en: "Passport", ml: "പാസ്‌പോർട്ട്" },
  { en: "SSLC Certificate", ml: "എസ്.എസ്.എൽ.സി സർട്ടിഫിക്കറ്റ്" },
  { en: "Birth Certificate", ml: "ജനന സർട്ടിഫിക്കറ്റ്" },
  { en: "Income Certificate", ml: "വരുമാന സർട്ടിഫിക്കറ്റ്" },
  { en: "Caste Certificate", ml: "ജാതി സർട്ടിഫിക്കറ്റ്" },
  { en: "Residence Certificate", ml: "താമസ സർട്ടിഫിക്കറ്റ്" },
  { en: "Bank Passbook", ml: "ബാങ്ക് പാസ്‌ബുക്ക്" },
  { en: "Photo", ml: "ഫോട്ടോ" },
  { en: "Mobile Number", ml: "മൊബൈൽ നമ്പർ" },
  { en: "Land Tax Receipt", ml: "ഭൂനികുതി രസീത്" },
  { en: "Driving Licence", ml: "ഡ്രൈവിംഗ് ലൈസൻസ്" },
  { en: "Plus Two Certificate", ml: "പ്ലസ് ടു സർട്ടിഫിക്കറ്റ്" },
];

/* Forgiving match: case/space/punctuation ignored and doubled letters
   collapsed, so typing "adhaar" still finds "Aadhaar Card". */
function normalizeDocKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\u0D00-\u0D7F]+/g, "").replace(/(.)\1+/g, "$1");
}

const DEFAULT_SETTINGS = {
  contact: { ...CENTRE_CONTACT_DEFAULTS },
  booking: { ...BOOKING_DEFAULTS },
  theme: { primary: "#155eef", accent: "#06b6d4", background: "#f7fbff" },
  appearance: DEFAULT_APPEARANCE as AppearanceSettings,
  posters: [] as Poster[],
  /* Homepage poster carousel on/off for all visitors (Irfan
     2026-12-31). Default shown; OFF hides the whole poster section
     and the sections below move up with no blank gap. */
  showPosters: true,
  serviceConfigs: {} as Record<string, ServiceConfig>,
  hiddenServices: [] as string[],
};

function serviceName(s: ServiceItem) {
  return String(s.name || s.title || s.serviceName || "").trim();
}

export default function SettingsPage() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [tab, setTab] = useState<"overview"|"home"|"services"|"posters"|"forms"|"appearance">("overview");
  // Chatbot tool-control deep link: /dashboard/settings?tab=appearance
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("tab");
    if (wanted === "home" || wanted === "services" || wanted === "posters" || wanted === "forms" || wanted === "appearance")
      setTab(wanted);
  }, []);
  const [visibilitySearch, setVisibilitySearch] = useState("");
  const [visibilityCategory, setVisibilityCategory] = useState("");
  const [visibilityStatus, setVisibilityStatus] = useState<"all"|"on"|"off">("all");
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [selectedService, setSelectedService] = useState("");
  const [newDoc, setNewDoc] = useState("");
  const [docListOpen, setDocListOpen] = useState(false);
  const [docHighlight, setDocHighlight] = useState(0);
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
  /* Staff-theme scope (Area 10): admin chooses common-for-everyone or
     only-my-panel. Homepage theme is always common (customer surface). */
  const prefs = useUserPreferences();
  const [staffThemeScope, setStaffThemeScope] = useState<PrefScope>("common");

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
          showPosters: saved.showPosters !== false,
          serviceConfigs: saved.serviceConfigs || {},
          hiddenServices: Array.isArray(saved.hiddenServices) ? saved.hiddenServices : [],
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
          const localList = Array.isArray(local) ? local.filter((s: ServiceItem) => serviceName(s)) : [];
          // Same fallback as the customer homepage: built-in catalogue.
          setServices(localList.length ? localList : DEFAULT_MANAGED_SERVICES.map(s => ({ id: s.id, name: s.name })));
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
    const chosenAppearance = normalizeAppearance({ appearance: next.appearance });
    /* Only-my-panel: the staff selection goes to this admin login's
       own preference; the common record keeps the previous staff
       selection, so no other login changes. */
    const ownPanelStaff = staffThemeScope === "own";
    const appearance = ownPanelStaff
      ? { ...chosenAppearance, staff: savedAppearanceRef.current.staff }
      : chosenAppearance;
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
      if (ownPanelStaff) {
        await prefs.save("appearanceStaff", chosenAppearance.staff);
      }
      setSettings({ ...next, appearance: chosenAppearance });
      setSavedAppearance(chosenAppearance);
      dispatchAppearance(chosenAppearance);
      setMessage(
        ownPanelStaff
          ? "Settings saved — staff theme applied to ONLY your panel. Homepage theme is common for everyone."
          : "Settings saved successfully — staff theme is now the common default for everyone."
      );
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

  function toggleHomepageService(name: string, show: boolean) {
    setSettings(s => ({
      ...s,
      hiddenServices: show
        ? s.hiddenServices.filter(h => normalizeServiceKey(h) !== normalizeServiceKey(name))
        : [...s.hiddenServices.filter(h => normalizeServiceKey(h) !== normalizeServiceKey(name)), name],
    }));
  }

  function toggleField(field: string) {
    const current = selectedConfig.fields.includes(field);
    const fields = current ? selectedConfig.fields.filter(f => f !== field) : [...selectedConfig.fields, field];
    setSettings(s => ({ ...s, serviceConfigs: { ...s.serviceConfigs, [selectedService]: { ...selectedConfig, fields } } }));
  }

  const documentSuggestions = useMemo(() => {
    const pool = new Map<string, { en: string; ml: string }>();
    const push = (en: string, ml: string) => {
      const value = (ml || en).trim();
      if (!value) return;
      const key = normalizeDocKey(value);
      if (!pool.has(key)) pool.set(key, { en: en.trim(), ml: value });
    };
    COMMON_DOCUMENTS.forEach(d => push(d.en, d.ml));
    SERVICE_CATALOG.forEach(item => item.docs.forEach(d => push(d.en, d.ml)));
    Object.values(settings.serviceConfigs).forEach(cfg =>
      (cfg.documents || []).forEach(d => push(d, d)));
    const added = new Set(selectedConfig.documents.map(normalizeDocKey));
    const query = normalizeDocKey(newDoc);
    const all = [...pool.values()].filter(d => !added.has(normalizeDocKey(d.ml)));
    if (!query) return all.slice(0, 8);
    const starts = all.filter(d =>
      normalizeDocKey(d.en).startsWith(query) || normalizeDocKey(d.ml).startsWith(query));
    const contains = all.filter(d => !starts.includes(d) &&
      (normalizeDocKey(d.en).includes(query) || normalizeDocKey(d.ml).includes(query)));
    return [...starts, ...contains].slice(0, 10);
  }, [newDoc, settings.serviceConfigs, selectedConfig.documents]);

  function addDocument(docName?: string) {
    const doc = (docName ?? newDoc).trim();
    if (!selectedService || !doc) return;
    if (selectedConfig.documents.some(d => normalizeDocKey(d) === normalizeDocKey(doc))) {
      setMessage(`"${doc}" ഇതിനകം list-ൽ ഉണ്ട്.`);
      setNewDoc("");
      return;
    }
    setSettings(s => ({ ...s, serviceConfigs: { ...s.serviceConfigs, [selectedService]: { ...selectedConfig, documents: [...selectedConfig.documents, doc] } } }));
    setNewDoc("");
    setDocHighlight(0);
    setMessage("");
  }

  function removeDocument(doc: string) {
    setSettings(s => ({ ...s, serviceConfigs: { ...s.serviceConfigs, [selectedService]: { ...selectedConfig, documents: selectedConfig.documents.filter(d => d !== doc) } } }));
  }

  if (!authChecked || !isAdmin) return <main className="staff-fill bg-slate-50 p-8 dark:bg-slate-950" />;

  return (
    <main className="staff-fill bg-gradient-to-br from-slate-50 via-white to-cyan-50/60 p-4 dark:from-slate-950 dark:via-slate-900 dark:to-cyan-950/40 sm:p-6 lg:p-8">
      <div className="staff-fill-main mx-auto flex w-full max-w-[1450px] flex-col">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-cyan-50 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-cyan-700 dark:bg-cyan-950 dark:text-cyan-300"><Settings2 size={13}/> Settings</div>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-900 dark:text-white">Website & Service Settings</h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-medium text-slate-500 dark:text-slate-400">
              എല്ലാ settings-ഉം ഒരിടത്ത് — homepage, staff, QR, print, TV and more
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300"><ShieldCheck size={11}/> Admin only</span>
            </p>
          </div>
          {tab !== "overview" && <button onClick={() => setTab("overview")} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 shadow-sm transition hover:border-cyan-300 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-cyan-700 dark:hover:text-cyan-300"><ArrowLeft size={16}/> All Settings</button>}
        </div>

        <div className="flex w-full flex-1 flex-col">
          {tab === "overview" ? (
            <div className="flex flex-1 flex-col gap-9 [&>section:last-of-type]:flex [&>section:last-of-type]:flex-1 [&>section:last-of-type]:flex-col [&>section:last-of-type>div]:flex-1">
              {/* Cards derived from the central feature registry: a new
                  Settings section registered there appears here AND in
                  Feature Permissions automatically. */}
              {SETTINGS_GROUPS.map((group) => (
              <section key={group}>
                <h2 className="mb-4 flex items-center gap-3 text-sm font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {group}
                  <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-black text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                    {settingsCardFeatures().filter((f) => f.settingsCard!.group === group).length}
                  </span>
                </h2>
                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {settingsCardFeatures().filter((f) => f.settingsCard!.group === group).map((feature, cardIndex) => {
                const card = feature.settingsCard!;
                const tone = CARD_TONES[card.tone] || CARD_TONES.cyan;
                const Icon = featureIcon(feature.icon);
                return (
                <button
                  key={card.key}
                  type="button"
                  data-reveal
                  style={{ "--reveal-delay": `${Math.min(cardIndex, 8) * 60}ms` } as CSSProperties}
                  onClick={() => {
                    if (card.action.startsWith("route:")) router.push(card.action.slice("route:".length));
                    else setTab(card.action.slice("tab:".length) as any);
                  }}
                  className={`group relative flex min-h-[190px] w-full flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white/95 p-6 text-left shadow-[0_10px_30px_rgba(15,23,42,0.05)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_20px_45px_rgba(15,23,42,0.12)] dark:border-slate-700 dark:bg-slate-900/95 ${tone.ring}`}
                >
                  <span aria-hidden="true" className={`pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br ${tone.icon} opacity-[0.08] blur-2xl transition group-hover:opacity-[0.16]`} />
                  <div className="relative flex items-start justify-between gap-3">
                    <div className={`rounded-2xl bg-gradient-to-br ${tone.icon} p-3 text-white shadow-lg transition duration-300 group-hover:-rotate-6 group-hover:scale-110`}><Icon size={22} strokeWidth={2.2}/></div>
                    <span className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-wider ${tone.chip}`}>Settings</span>
                  </div>
                  <h2 className="relative mt-5 text-lg font-black tracking-tight text-slate-900 dark:text-white">{card.title}</h2>
                  <p className="relative mt-1 min-h-10 flex-1 text-xs font-medium leading-5 text-slate-500 dark:text-slate-400">{card.desc}</p>
                  <div className={`relative mt-4 flex items-center gap-2 text-xs font-black ${tone.link}`}>{card.sub} <ArrowRight size={14} className="transition group-hover:translate-x-1"/></div>
                </button>
                );
              })}
                </div>
              </section>
              ))}
            </div>
          ) : (
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-7 [&_h2]:dark:text-white [&_h3]:dark:text-slate-100 [&_p]:dark:text-slate-400 [&_input]:dark:border-slate-700 [&_input]:dark:bg-slate-800 [&_input]:dark:text-slate-100 [&_select]:dark:border-slate-700 [&_select]:dark:bg-slate-800 [&_select]:dark:text-slate-100 [&_textarea]:dark:border-slate-700 [&_textarea]:dark:bg-slate-800 [&_textarea]:dark:text-slate-100 [&_label]:dark:border-slate-700">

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
                    <span><b className="block text-sm text-slate-900">Homepage Posters കാണിക്കുക</b><small className="text-xs text-slate-500">Off ആക്കിയാൽ homepage-ലെ poster section മുഴുവൻ മറയും, താഴെയുള്ള ഭാഗം മുകളിലേക്ക് വരും (blank gap ഉണ്ടാവില്ല). എല്ലാ visitors-നും ബാധകം. മാറ്റിയ ശേഷം താഴെ Save Settings അമർത്തുക.</small></span>
                    <input type="checkbox" data-testid="homepage-posters-toggle" checked={settings.showPosters} onChange={e=>setSettings(s=>({...s,showPosters:e.target.checked}))} className="h-5 w-5 shrink-0"/>
                  </label>
                </div>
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

            {tab==="services" && (() => {
              const q = visibilitySearch.trim().toLowerCase();
              const rows = services
                .map(s => serviceName(s))
                .filter(Boolean)
                .filter(name => !visibilityCategory || serviceCategory(name) === visibilityCategory)
                .filter(name => !q || name.toLowerCase().includes(q) || categoryLabel(serviceCategory(name)).includes(visibilitySearch.trim()))
                .filter(name => visibilityStatus === "all" || isServiceHidden(name, settings.hiddenServices) === (visibilityStatus === "off"));
              const stoppedCount = services.filter(s => isServiceHidden(serviceName(s), settings.hiddenServices)).length;
              return (
              <div>
                <h2 className="text-xl font-black text-slate-900">Homepage Services</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Customer homepage-ൽ കാണിക്കേണ്ട സേവനങ്ങൾ ഇവിടെ ON/OFF ചെയ്യാം. OFF ആക്കിയ സേവനം homepage list-ലും search-ലും വരില്ല.
                  മാറ്റം വരുത്തിയ ശേഷം താഴെ <b>Save Settings</b> അമർത്തുക.
                </p>
                <div className="mt-4 flex flex-wrap gap-2 text-xs font-black">
                  <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">കാണിക്കുന്നു: {services.length - stoppedCount}</span>
                  <span className="rounded-full bg-rose-50 px-3 py-1.5 text-rose-700 dark:bg-rose-950 dark:text-rose-300">നിർത്തിയത്: {stoppedCount}</span>
                  <span className="rounded-full bg-slate-100 px-3 py-1.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">ആകെ: {services.length}</span>
                </div>
                {/* Sticky toolbar: search + category + Save stay reachable
                    while scrolling the long service list — Save is not
                    only at the very bottom any more. */}
                <div className="sticky top-3 z-20 mt-5 flex flex-col gap-3 rounded-3xl border border-teal-100 bg-white/95 p-3 shadow-lg shadow-teal-600/5 backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 sm:flex-row sm:items-center">
                  <label className="flex flex-1 items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
                    <Search size={17} className="shrink-0 text-slate-400"/>
                    <input
                      data-testid="homepage-service-search"
                      value={visibilitySearch}
                      onChange={e => setVisibilitySearch(e.target.value)}
                      placeholder="സേവനം തിരയുക… ഉദാ: PAN, ആധാർ"
                      className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none"
                    />
                  </label>
                  <select
                    data-testid="homepage-service-category"
                    value={visibilityCategory}
                    onChange={e => setVisibilityCategory(e.target.value)}
                    className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">എല്ലാ വിഭാഗങ്ങളും</option>
                    {CATEGORY_ORDER.map(category => (
                      <option key={category} value={category}>{categoryLabel(category)}</option>
                    ))}
                  </select>
                  <div className="flex shrink-0 overflow-hidden rounded-2xl border border-slate-200 text-xs font-black dark:border-slate-700" role="group" aria-label="ON OFF filter">
                    {([["all","എല്ലാം"],["on","ON"],["off","OFF"]] as const).map(([value,label]) => (
                      <button key={value} type="button" onClick={() => setVisibilityStatus(value)}
                        className={`px-3.5 py-3 transition ${visibilityStatus === value ? "bg-teal-600 text-white" : "bg-white text-slate-500 hover:bg-teal-50 dark:bg-slate-800 dark:text-slate-300"}`}>{label}</button>
                    ))}
                  </div>
                  <button type="button" disabled={saving} onClick={() => saveSettings()} data-testid="homepage-services-save"
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-teal-600 to-cyan-500 px-5 py-3 text-sm font-black text-white shadow-lg transition hover:brightness-110 disabled:opacity-60">
                    <Save size={16}/>{saving ? "Saving..." : "Save Settings"}
                  </button>
                </div>
                <p className="mt-3 text-xs font-bold text-slate-400">{rows.length} സേവനങ്ങൾ കാണിക്കുന്നു{visibilitySearch || visibilityCategory || visibilityStatus !== "all" ? " (filter ചെയ്തത്)" : ""} · ON/OFF മാറ്റിയ ശേഷം മുകളിലെ Save അമർത്തുക — scroll ചെയ്യുമ്പോഴും Save മുകളിൽ തന്നെ ഉണ്ടാകും.</p>
                <div className="mt-4 grid gap-2 xl:grid-cols-2">
                  {rows.map(name => {
                    const hidden = isServiceHidden(name, settings.hiddenServices);
                    return (
                      <div key={name} className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2 ${hidden ? "border-rose-100 bg-rose-50/60 dark:border-rose-900/50 dark:bg-rose-950/30" : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60"}`}>
                        <div className="min-w-0 flex-1">
                          <b className={`block truncate text-sm ${hidden ? "text-slate-400 line-through dark:text-slate-500" : "text-slate-800 dark:text-slate-100"}`}>{name}</b>
                          <span className="text-xs font-semibold text-slate-400">{categoryLabel(serviceCategory(name))}</span>
                        </div>
                        <span className={`hidden shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider sm:inline-block ${hidden ? "bg-rose-100 text-rose-700 dark:bg-rose-900 dark:text-rose-200" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-200"}`}>
                          {hidden ? "നിർത്തി · OFF" : "കാണിക്കുന്നു · ON"}
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={!hidden}
                          aria-label={`${name} homepage-ൽ കാണിക്കുക`}
                          data-testid="homepage-service-toggle"
                          data-service-name={name}
                          onClick={() => toggleHomepageService(name, hidden)}
                          className={`relative h-8 w-14 shrink-0 cursor-pointer rounded-full transition-colors ${hidden ? "bg-slate-300 dark:bg-slate-600" : "bg-emerald-500"}`}
                        >
                          <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${hidden ? "left-1" : "left-7"}`}/>
                        </button>
                      </div>
                    );
                  })}
                  {rows.length === 0 && (
                    <p className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm font-bold text-slate-400 dark:border-slate-700 xl:col-span-2">സേവനം കണ്ടെത്താനായില്ല.</p>
                  )}
                </div>
              </div>
              );
            })()}

            {tab==="posters" && (
              <div>
                <h2 className="text-xl font-black text-slate-900">New Services & Notices</h2>
                <p className="mt-1 text-sm text-slate-500">Poster upload ചെയ്ത് ഏത് service-ലേക്ക് Apply button പോകണം എന്ന് തിരഞ്ഞെടുക്കാം.</p>
                <div className="mt-5 rounded-3xl border border-slate-200 bg-slate-50 p-5">
                  <label className="flex cursor-pointer items-center justify-between gap-4">
                    <span><b className="block text-sm text-slate-900">Homepage Posters കാണിക്കുക</b><small className="text-xs text-slate-500">Off ആക്കിയാൽ homepage-ലെ poster section മുഴുവൻ മറയും, താഴെയുള്ള ഭാഗം മുകളിലേക്ക് വരും (blank gap ഉണ്ടാവില്ല). Posters delete ആവില്ല — On ആക്കിയാൽ തിരിച്ച് വരും. മാറ്റിയ ശേഷം താഴെ Save Settings അമർത്തുക.</small></span>
                    <input type="checkbox" data-testid="homepage-posters-toggle" checked={settings.showPosters} onChange={e=>setSettings(s=>({...s,showPosters:e.target.checked}))} className="h-5 w-5 shrink-0"/>
                  </label>
                </div>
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
                      <div className="relative mt-3 flex gap-2">
                        <input
                          value={newDoc}
                          data-testid="required-doc-input"
                          onChange={e=>{setNewDoc(e.target.value); setDocListOpen(true); setDocHighlight(0);}}
                          onFocus={()=>setDocListOpen(true)}
                          onBlur={()=>window.setTimeout(()=>setDocListOpen(false), 150)}
                          onKeyDown={e=>{
                            if(e.key==="ArrowDown"){e.preventDefault(); setDocListOpen(true); setDocHighlight(h=>Math.min(h+1, documentSuggestions.length-1));}
                            else if(e.key==="ArrowUp"){e.preventDefault(); setDocHighlight(h=>Math.max(h-1, 0));}
                            else if(e.key==="Enter"){e.preventDefault(); if(docListOpen && documentSuggestions[docHighlight] && newDoc.trim()) addDocument(documentSuggestions[docHighlight].ml); else addDocument();}
                            else if(e.key==="Escape"){setDocListOpen(false);}
                          }}
                          placeholder="Document type ചെയ്യൂ — list-ൽ നിന്ന് select ചെയ്യാം (ഉദാ: adhaar, റേഷൻ)"
                          className="min-w-0 flex-1 rounded-xl border p-3 text-sm font-semibold"
                        />
                        <button onClick={()=>addDocument()} className="shrink-0 rounded-xl bg-cyan-600 px-5 font-black text-white">Add</button>
                        {docListOpen && documentSuggestions.length > 0 && (
                          <div data-testid="required-doc-suggestions" className="absolute left-0 right-0 top-full z-30 mt-2 max-h-72 overflow-y-auto rounded-2xl border border-cyan-100 bg-white p-1.5 shadow-2xl dark:border-slate-700 dark:bg-slate-800">
                            {documentSuggestions.map((doc, i)=>(
                              <button
                                key={doc.ml}
                                type="button"
                                data-testid="required-doc-suggestion"
                                onMouseDown={e=>{e.preventDefault(); addDocument(doc.ml);}}
                                onMouseEnter={()=>setDocHighlight(i)}
                                className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition ${i===docHighlight ? "bg-cyan-600 text-white" : "text-slate-800 hover:bg-cyan-50 dark:text-slate-100 dark:hover:bg-slate-700"}`}
                              >
                                <span className="text-sm font-black">{doc.ml}</span>
                                <span className={`shrink-0 text-xs font-bold ${i===docHighlight ? "text-cyan-100" : "text-slate-400"}`}>{doc.en}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <p className="mt-2 text-xs font-semibold text-slate-400">List-ൽ click ചെയ്താൽ add ആകും. List-ൽ ഇല്ലാത്ത പുതിയ document ആണെങ്കിൽ type ചെയ്ത് Add അമർത്തുക. ശേഷം താഴെ Save Settings അമർത്തുക.</p>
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
                <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3">
                  <span className="text-[13px] font-black text-violet-900">
                    Staff Dashboard theme apply ചെയ്യേണ്ടത്:
                  </span>
                  <PrefScopeToggle
                    isAdmin
                    scope={staffThemeScope}
                    onChange={setStaffThemeScope}
                  />
                  <span className="text-xs font-semibold text-violet-700">
                    {staffThemeScope === "common"
                      ? "എല്ലാ staff-നും default ആകും (സ്വന്തം panel customize ചെയ്തവർക്ക് അവരുടേത് തന്നെ)."
                      : "നിങ്ങളുടെ admin panel-ന് മാത്രം. മറ്റാരുടെയും theme മാറില്ല."}
                    {" "}Homepage theme എപ്പോഴും എല്ലാവർക്കും common ആണ്.
                  </span>
                  {prefs.ready && prefs.own.appearanceStaff ? (
                    <button
                      type="button"
                      className="rounded-full border border-violet-300 bg-white px-3 py-1 text-xs font-black text-violet-700"
                      onClick={() => void prefs.reset("appearanceStaff")}
                    >
                      Remove my panel theme (use common)
                    </button>
                  ) : null}
                </div>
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
