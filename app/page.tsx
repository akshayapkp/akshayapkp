"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Camera, CheckCircle2, FileText, MapPin, MessageCircle, Phone, Search, ShieldCheck, X, Sparkles } from "lucide-react";
import Tesseract from "tesseract.js";
import { supabase } from "@/lib/supabase";
import { SERVICE_CATALOG } from "@/app/dashboard/tools/serviceDocumentCatalog";
import styles from "./home.module.css";
import "./home-new.css";

type ServiceItem = {
  id?: string;
  name?: string;
  title?: string;
  serviceName?: string;
  wallet?: string;
  portalUrl?: string;
  note?: string;
};

type FieldKey = "name" | "mobile" | "address" | "dob" | "aadhaar" | "parentName";
type CustomerApplication = { applicationNumber: string; service: string; audience: string; customer: Record<string, string>; documentNames: string[]; submittedAt: string; status: string; note?: string; updatedAt?: string; };
type HomepagePoster = { id: string; title: string; subtitle: string; image: string; serviceName: string; apply: boolean };
type HomepageSettings = {
  contact: { email: string; mobile: string; mobile2: string; whatsapp: string; address: string };
  theme: { primary: string; accent: string; background: string };
  posters: HomepagePoster[];
  serviceConfigs: Record<string, { fields: string[]; documents: string[] }>;
};

const CENTRAL_STORAGE_ROW_ID = 999999;
const HOMEPAGE_SETTINGS_ROW_ID = 999998;
const CENTRAL_STORAGE_KEY = "__smart_akshaya_shared_storage__";

const iconFor = (name: string) => {
  const n = name.toLowerCase();
  if (n.includes("aadhaar") || n.includes("aadhar")) return "🪪";
  if (n.includes("pan")) return "💳";
  if (n.includes("passport")) return "🛂";
  if (n.includes("certificate")) return "📜";
  if (n.includes("ration")) return "🍚";
  if (n.includes("driving") || n.includes("licence") || n.includes("license")) return "🚘";
  if (n.includes("scholarship") || n.includes("exam") || n.includes("psc") || n.includes("neet") || n.includes("keam")) return "🎓";
  if (n.includes("bill") || n.includes("recharge")) return "💳";
  return "📄";
};

const serviceName = (s: ServiceItem) => String(s.name || s.title || s.serviceName || "").trim();

const serviceCategory = (name: string) => {
  const n = name.toLowerCase();
  if (n.includes("aadhaar") || n.includes("aadhar")) return "Aadhaar";
  if (n.includes("pan")) return "PAN";
  if (n.includes("passport")) return "Passport";
  if (n.includes("certificate") || n.includes("birth") || n.includes("death") || n.includes("income") || n.includes("caste") || n.includes("community") || n.includes("residence")) return "Certificates";
  if (n.includes("ration") || n.includes("food card")) return "Ration";
  if (n.includes("driving") || n.includes("licence") || n.includes("license") || n.includes("vehicle") || n.includes("rc")) return "Driving / Vehicle";
  if (n.includes("scholarship") || n.includes("exam") || n.includes("psc") || n.includes("neet") || n.includes("keam") || n.includes("education")) return "Education / Exam";
  if (n.includes("bill") || n.includes("recharge") || n.includes("utility") || n.includes("electricity")) return "Bill / Recharge";
  return "Other";
};

const defaultFeaturedServices = [
  { id: "demo-aadhaar", title: "Aadhaar Services", subtitle: "Update • Correction • Enrolment", image: "/demo-posters/aadhaar-update.svg", serviceName: "", apply: true },
  { id: "demo-pan", title: "PAN Card Service", subtitle: "New PAN • Correction • Reprint", image: "/demo-posters/pan-card.svg", serviceName: "", apply: true },
  { id: "demo-passport", title: "Passport Services", subtitle: "New Passport • Renewal • Support", image: "/demo-posters/passport.svg", serviceName: "", apply: true },
];

const maskMobile = (mobile: string) => {
  const digits = String(mobile || "").replace(/\D/g, "");
  if (!digits) return "—";
  const local = digits.slice(-10);
  const lastThree = local.slice(-3);
  return local.length >= 3 ? `+91 XXX XXX ${lastThree}` : `+91 XXX XXX ${lastThree}`;
};

function getFlow(name: string): { audiences: string[]; fields: FieldKey[]; docs: string[] } {
  const n = name.toLowerCase();
  if (n.includes("aadhaar")) {
    const child = n.includes("child") || n.includes("minor");
    return {
      audiences: child ? ["കുട്ടി"] : ["കുട്ടി", "മുതിർന്നവർ"],
      fields: ["name", "mobile", "address", "dob", "aadhaar", "parentName"],
      docs: ["ആധാർ കാർഡ് / ആധാർ എൻറോൾമെന്റ് വിവരങ്ങൾ", "വിലാസം തെളിയിക്കുന്ന രേഖ (ആവശ്യമായാൽ)", "കുട്ടിയാണെങ്കിൽ ജനന സർട്ടിഫിക്കറ്റ് / രക്ഷിതാവിന്റെ ആധാർ", "ബന്ധപ്പെട്ട supporting document"],
    };
  }
  if (n.includes("pan")) return {
    audiences: ["വ്യക്തി", "കുട്ടി / Minor"],
    fields: ["name", "mobile", "address", "dob", "aadhaar"],
    docs: ["ആധാർ കാർഡ്", "ജനന തീയതി തെളിയിക്കുന്ന രേഖ", "ഫോട്ടോ / supporting document (ആവശ്യമായാൽ)"],
  };
  if (n.includes("passport")) return {
    audiences: ["വ്യക്തി", "കുട്ടി / Minor"],
    fields: ["name", "mobile", "address", "dob"],
    docs: ["ആധാർ / തിരിച്ചറിയൽ രേഖ", "വിലാസം തെളിയിക്കുന്ന രേഖ", "ജനന തീയതി തെളിയിക്കുന്ന രേഖ", "പഴയ പാസ്‌പോർട്ട് (renewal ആണെങ്കിൽ)"],
  };
  if (n.includes("certificate")) return {
    audiences: ["വ്യക്തി", "കുട്ടി / Minor"],
    fields: ["name", "mobile", "address", "dob"],
    docs: ["ആധാർ / തിരിച്ചറിയൽ രേഖ", "വിലാസം തെളിയിക്കുന്ന രേഖ", "സേവനത്തിന് ആവശ്യമായ supporting document"],
  };
  if (n.includes("ration")) return {
    audiences: ["കുടുംബം", "വ്യക്തി"],
    fields: ["name", "mobile", "address"],
    docs: ["റേഷൻ കാർഡ്", "ആധാർ രേഖകൾ", "വിലാസം തെളിയിക്കുന്ന രേഖ", "ബന്ധപ്പെട്ട supporting document"],
  };
  return {
    audiences: ["വ്യക്തി", "കുട്ടി / Minor", "മറ്റുള്ളവർ"],
    fields: ["name", "mobile", "address"],
    docs: ["ആധാർ / തിരിച്ചറിയൽ രേഖ", "ആവശ്യമായ supporting document", "സേവനത്തിന് ബാധകമായ മറ്റ് രേഖകൾ"],
  };
}

export default function HomePage() {
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [showCategoryMenu, setShowCategoryMenu] = useState(false);
  const [showAllServices, setShowAllServices] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ServiceItem | null>(null);
  const [audience, setAudience] = useState("");
  const [form, setForm] = useState<Record<FieldKey, string>>({ name: "", mobile: "", address: "", dob: "", aadhaar: "", parentName: "" });
  const [applicationNumber, setApplicationNumber] = useState("");
  const [showApplicationPopup, setShowApplicationPopup] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [statusNumber, setStatusNumber] = useState("");
  const [statusResult, setStatusResult] = useState<CustomerApplication | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [featuredPaused, setFeaturedPaused] = useState(false);
  const [tvPosters, setTvPosters] = useState<HomepagePoster[]>([]);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptMessage, setReceiptMessage] = useState("");
  const [homepageSettings, setHomepageSettings] = useState<HomepageSettings>({
    contact: { email: "", mobile: "", mobile2: "", whatsapp: "", address: "" },
    theme: { primary: "#155eef", accent: "#06b6d4", background: "#f7fbff" },
    posters: [],
    serviceConfigs: {},
  });

  async function handleReceiptCamera(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setReceiptMessage("ദയവായി ക്യാമറയിൽ നിന്ന് ഒരു ഫോട്ടോ എടുക്കുക.");
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setReceiptMessage("ഫോട്ടോ 12 MB-ൽ താഴെയായിരിക്കണം.");
      return;
    }
    setReceiptBusy(true);
    setReceiptMessage("ഫോട്ടോ പ്രോസസ് ചെയ്യുന്നു...");
    try {
      const result = await Tesseract.recognize(file, "eng+mal");
      const text = String(result.data.text || "").trim();
      if (text.length < 2) throw new Error("ഫോട്ടോയിൽ നിന്ന് വായിക്കാവുന്ന ടെക്സ്റ്റ് കണ്ടെത്താനായില്ല.");
      const response = await fetch("/api/receipt-ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const saved = await response.json();
      if (!response.ok || !saved.success) throw new Error(saved.message || "ഫോട്ടോ സൂക്ഷിക്കാൻ കഴിഞ്ഞില്ല.");
      setReceiptMessage("ഫോട്ടോ ലഭിച്ചു. ടെക്സ്റ്റ് സ്റ്റാഫ് History-യിൽ സൂക്ഷിച്ചു.");
    } catch (error) {
      setReceiptMessage(error instanceof Error ? error.message : "പ്രോസസ് ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കുക.");
    } finally {
      setReceiptBusy(false);
    }
  }

  const normalizeWhatsAppNumber = (value: string) => {
    let digits = String(value || "").replace(/\D/g, "");
    if (digits.length === 10) digits = "91" + digits;
    else if (digits.length === 11 && digits.startsWith("0")) digits = "91" + digits.slice(1);
    return digits;
  };
  const whatsappNumber = normalizeWhatsAppNumber(homepageSettings.contact.whatsapp) || normalizeWhatsAppNumber(homepageSettings.contact.mobile) || normalizeWhatsAppNumber(process.env.NEXT_PUBLIC_AKSHAYA_WHATSAPP || "");
  const homepagePosters = homepageSettings.posters;
  const visibleFeaturedServices: HomepagePoster[] = [
    ...homepagePosters,
    ...tvPosters.filter(tv => !homepagePosters.some(home => home.id === tv.id)),
  ];
  const sliderItems = visibleFeaturedServices;

  useEffect(() => {
    let cancelled = false;
    async function loadServices() {
      setLoading(true);
      try {
        const local = typeof window !== "undefined" ? JSON.parse(localStorage.getItem("managedServices") || "[]") : [];
        const localList = Array.isArray(local) ? local : [];
        const homepageResponse = await fetch("/api/homepage-settings", { cache: "no-store" });
        const homepagePayload = await homepageResponse.json();
        if (!homepageResponse.ok) throw new Error(homepagePayload.error || "Homepage settings could not be loaded.");
        const savedSettings = homepagePayload.homepageSettings;
        if (savedSettings) {
          setHomepageSettings(prev => ({
            ...prev,
            ...savedSettings,
            contact: { ...prev.contact, ...(savedSettings.contact || {}) },
            theme: { ...prev.theme, ...(savedSettings.theme || {}) },
            posters: Array.isArray(savedSettings.posters) ? savedSettings.posters : [],
            serviceConfigs: savedSettings.serviceConfigs || {},
          }));
        }
        const serviceRow = await supabase.from("feature_permissions").select("permissions").eq("id", CENTRAL_STORAGE_ROW_ID).maybeSingle();
        const central = serviceRow.data?.permissions?.data?.managedServices;
        const list = Array.isArray(central) && central.length ? central : localList;
        if (!cancelled) setServices(list.filter((s: ServiceItem) => serviceName(s)));
      } catch {
        if (!cancelled) {
          try {
            const local = JSON.parse(localStorage.getItem("managedServices") || "[]");
            setServices(Array.isArray(local) ? local : []);
          } catch { setServices([]); }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadServices();
    return () => { cancelled = true; };
  }, []);

  const categories = useMemo(() => Array.from(new Set(services.map(s => serviceCategory(serviceName(s))))), [services]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter(s => {
      const matchesCategory = !selectedCategory || serviceCategory(serviceName(s)) === selectedCategory;
      const matchesSearch = !q || serviceName(s).toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [services, search, selectedCategory]);

  useEffect(() => {
    let cancelled = false;
    const loadTVPosters = async () => {
      try {
        const response = await fetch("/api/tv-public-playlist", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        if (cancelled) return;
        const items = Array.isArray(data?.advertisements) ? data.advertisements : [];
        setTvPosters(items.map((item: any) => ({
          id: "tv-" + String(item.id),
          title: String(item.title || "Akshaya PKP Notice"),
          subtitle: String(item.subtitle || ""),
          image: String(item.image_url || ""),
          serviceName: "",
          apply: false,
        })).filter((item: HomepagePoster) => item.image));
      } catch {
        // Keep regular homepage posters visible if the TV playlist is unavailable.
      }
    };
    void loadTVPosters();
    const refreshTimer = window.setInterval(() => void loadTVPosters(), 45000);
    return () => { cancelled = true; window.clearInterval(refreshTimer); };
  }, []);

  useEffect(() => {
    const count = sliderItems.length;
    setFeaturedIndex(current => count ? current % count : 0);
  }, [sliderItems.length]);

  useEffect(() => {
    if (featuredPaused || sliderItems.length < 2) return;
    const timer = window.setInterval(() => {
      setFeaturedIndex(current => (current + 1) % sliderItems.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [featuredPaused, sliderItems.length]);

  function normalizeServiceKey(value: string) {
    return value.toLowerCase().replace(/[^a-z0-9\u0D00-\u0D7F]+/g, "");
  }

  function getCatalogDocuments(name: string): string[] | null {
    const key = normalizeServiceKey(name);
    if (!key) return null;

    // Prefer exact English or Malayalam service-name matches to avoid showing
    // another service's documents when names are similar.
    const match = SERVICE_CATALOG.find(item =>
      normalizeServiceKey(item.name) === key ||
      normalizeServiceKey(item.ml) === key
    );
    if (!match) return null;
    return match.docs.map(doc => doc.ml).filter(Boolean);
  }

  function applyFeatured(item: HomepagePoster) {
    // First use the service explicitly linked to the poster. If it was renamed,
    // match it using a normalized key so "KTET", "K-TET", etc. still connect.
    const targetName = String(item.serviceName || item.title || "").trim();
    const targetKey = normalizeServiceKey(targetName);

    if (targetKey) {
      const service = services.find(s => normalizeServiceKey(serviceName(s)) === targetKey);
      if (service) {
        openService(service);
        return;
      }

      // A custom service can exist in the poster/settings data before the
      // service list has refreshed on the homepage. Open the request form
      // directly instead of only scrolling to the service list.
      const partial = services.find(s => {
        const key = normalizeServiceKey(serviceName(s));
        return key && (key.includes(targetKey) || targetKey.includes(key));
      });
      if (partial) {
        openService(partial);
        return;
      }

      const posterService: ServiceItem = {
        id: "poster-service-" + item.id,
        name: targetName,
        title: targetName,
      };
      openService(posterService);
      return;
    }

    document.getElementById("services")?.scrollIntoView({ behavior: "smooth" });
  }

  function getConfiguredFlow(name: string) {
    const fallback = getFlow(name);
    const config = homepageSettings.serviceConfigs[name];
    const catalogDocs = getCatalogDocuments(name);

    // The Service Document Generator catalogue is the single source of truth
    // for required documents on the customer homepage. Keep the homepage's
    // existing field/audience configuration, and use its old docs only when
    // the selected service is not present in the catalogue.
    const fields = config?.fields?.filter(Boolean) as FieldKey[] | undefined;
    const docs = catalogDocs && catalogDocs.length
      ? catalogDocs
      : (config?.documents?.length ? config.documents : fallback.docs);

    return {
      audiences: fallback.audiences,
      fields: fields?.length ? fields : fallback.fields,
      docs,
    };
  }

  const flow = selected ? getConfiguredFlow(serviceName(selected)) : null;

  function openService(s: ServiceItem) {
    setSelected(s);
    const f = getFlow(serviceName(s));
    setAudience(f.audiences[0] || "");
    setForm({ name: "", mobile: "", address: "", dob: "", aadhaar: "", parentName: "" });
  }

  function closeService() {
    setSelected(null);
  }

  function field(label: string, key: FieldKey, type = "text", placeholder = "") {
    if (!flow?.fields.includes(key)) return null;
    return <label className={styles.formField}><span>{label}</span><input type={type} value={form[key]} placeholder={placeholder} onChange={e => setForm(v => ({ ...v, [key]: e.target.value }))}/></label>;
  }

  async function submitApplication() {
    if (!selected || !flow) return;
    setSubmitError("");
    if (!audience) {
      setSubmitError("ദയവായി ആർക്കാണ് സേവനം എന്ന് തിരഞ്ഞെടുക്കുക.");
      return;
    }
    const missingFields = flow.fields.filter((key) => !String(form[key] || "").trim());
    if (missingFields.length > 0) {
      setSubmitError("ദയവായി ആവശ്യമായ എല്ലാ വിവരങ്ങളും പൂരിപ്പിക്കുക.");
      return;
    }
    try {
      const { data, error } = await supabase.from("feature_permissions").select("permissions").eq("id", CENTRAL_STORAGE_ROW_ID).maybeSingle();
      if (error) throw error;
      const permissions = data?.permissions && typeof data.permissions === "object" ? data.permissions : { storageKey: CENTRAL_STORAGE_KEY, data: {} };
      const stored = Array.isArray(permissions?.data?.customerApplications) ? permissions.data.customerApplications as CustomerApplication[] : [];
      const used = new Set(stored.map(a => String(a.applicationNumber).padStart(4, "0")));
      let next = 1;
      while (next <= 9999 && used.has(String(next).padStart(4, "0"))) next++;
      if (next > 9999) throw new Error("Application number limit reached.");
      const generated = String(next).padStart(4, "0");
      const application: CustomerApplication = {
        applicationNumber: generated,
        service: serviceName(selected),
        audience,
        customer: { ...form },
        documentNames: [],
        submittedAt: new Date().toISOString(),
        status: "Submitted",
      };
      const updatedApplications = [application, ...stored].slice(0, 5000);
      const updatedPermissions = {
        storageKey: permissions.storageKey || CENTRAL_STORAGE_KEY,
        data: { ...(permissions.data || {}), customerApplications: updatedApplications },
      };
      const { error: saveError } = await supabase.from("feature_permissions").upsert(
        { id: CENTRAL_STORAGE_ROW_ID, permissions: updatedPermissions, updated_at: new Date().toISOString() },
        { onConflict: "id" }
      );
      if (saveError) throw saveError;
      localStorage.setItem("akshaya_customer_applications", JSON.stringify(updatedApplications));
      setApplicationNumber(generated);
      setShowApplicationPopup(true);
    } catch {
      setSubmitError("അപേക്ഷ നമ്പർ സൃഷ്ടിക്കാൻ കഴിഞ്ഞില്ല. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും Submit ചെയ്യുക.");
    }
  }

  async function trackApplication() {
    const number = statusNumber.replace(/\D/g, "").slice(0, 4);
    setStatusResult(null);
    setStatusMessage("");
    if (number.length !== 4) {
      setStatusMessage("4 അക്ക അപേക്ഷ നമ്പർ നൽകുക.");
      return;
    }
    setStatusLoading(true);
    try {
      const { data, error } = await supabase.from("feature_permissions").select("permissions").eq("id", CENTRAL_STORAGE_ROW_ID).maybeSingle();
      if (error) throw error;
      const stored = Array.isArray(data?.permissions?.data?.customerApplications) ? data.permissions.data.customerApplications as CustomerApplication[] : [];
      const found = stored.find(a => String(a.applicationNumber).padStart(4, "0") === number);
      if (found) setStatusResult(found);
      else setStatusMessage("ഈ അപേക്ഷ നമ്പർ കണ്ടെത്താനായില്ല.");
    } catch {
      setStatusMessage("Status പരിശോധിക്കാൻ ഇപ്പോൾ സാധിക്കുന്നില്ല. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കുക.");
    } finally {
      setStatusLoading(false);
    }
  }

  function openApplicationWhatsApp() {
    if (!selected || !flow || !applicationNumber) return;
    const lines = [
      "അക്ഷയ സെന്റർ പൂക്കിപ്പറമ്പ്",
      "പുതിയ സേവന അപേക്ഷ",
      "--------------------",
      "അപേക്ഷ നമ്പർ: " + applicationNumber,
      "സേവനം: " + serviceName(selected),
      "ആർക്കായി: " + audience,
      form.name && "പേര്: " + form.name,
      form.mobile && "മൊബൈൽ: " + form.mobile,
      form.address && "വിലാസം: " + form.address,
      form.dob && "ജനന തീയതി: " + form.dob,
      form.aadhaar && "ആധാർ: " + form.aadhaar,
      form.parentName && "രക്ഷിതാവിന്റെ പേര്: " + form.parentName,
      "",
      "Upload ചെയ്യേണ്ട രേഖകൾ:",
      ...(flow.docs.length ? flow.docs.map(doc => "• " + doc) : ["ആവശ്യമായ രേഖകൾ കേന്ദ്രം സ്ഥിരീകരിക്കും"]),
      "",
      "മുകളിൽ പറഞ്ഞ ആവശ്യമായ രേഖകൾ WhatsApp-ൽ attach ചെയ്ത് അയയ്ക്കുക.",
    ].filter(Boolean).join("\n");
    window.open("https://wa.me/" + whatsappNumber + "?text=" + encodeURIComponent(lines), "_blank", "noopener,noreferrer");
  }

  function closeApplicationPopup() {
    setShowApplicationPopup(false);
  }

  return <main className={`${styles.page} nhRoot`} style={{ "--home-primary": homepageSettings.theme.primary, "--home-accent": homepageSettings.theme.accent, "--home-background": homepageSettings.theme.background } as any}>
    <header className="nhHeader">
      <div className="nhWrap"><nav className="nhNav nhGlass">
        <Link href="/" className="nhBrand"><img src="/akshaya-logo.png" alt="Akshaya"/><div><strong>അക്ഷയ സെന്റർ പൂക്കിപ്പറമ്പ്</strong><small>ഡിജിറ്റൽ സേവന കേന്ദ്രം</small></div></Link>
        <div className="nhLinks">
          <a href="#services">സേവനങ്ങൾ</a><a href="#status">അപേക്ഷാ സ്റ്റാറ്റസ്</a><a href="#contact">ബന്ധപ്പെടുക</a>
          <label className="nhCam" title="Receipt photo to text" style={{ cursor: receiptBusy ? "wait" : "pointer", opacity: receiptBusy ? 0.55 : 1 }}><Camera size={17}/><input type="file" accept="image/*" capture="environment" disabled={receiptBusy} onChange={e => { const file = e.target.files?.[0]; void handleReceiptCamera(file); e.currentTarget.value = ""; }} style={{ display: "none" }} aria-label="Receipt camera"/></label>
          <Link href="/login" className="nhBtn nhB1">Official Login</Link>
        </div>
      </nav></div>
    </header>

    <div className="nhWrap">
      <section className="nhHero">
        <div>
          <span className="nhTag"><Sparkles size={14}/> ഡിജിറ്റൽ സേവന കേന്ദ്രം</span>
          <h1>സർക്കാർ സേവനങ്ങൾ <em className="nhGrad">എളുപ്പത്തിൽ, വേഗത്തിൽ</em></h1>
          <p>സേവനം തിരഞ്ഞെടുത്ത് അപേക്ഷിക്കാം, അപേക്ഷ നമ്പർ ഉപയോഗിച്ച് status അറിയാം, ആവശ്യമായ രേഖകൾ WhatsApp വഴി അയയ്ക്കാം.</p>
          <div className="nhCta">
            <a href="#services" className="nhBtn nhB1">സേവനം തിരഞ്ഞെടുക്കൂ</a>
            <a href="#status" className="nhBtn nhB2">അപേക്ഷാ സ്റ്റാറ്റസ്</a>
            {whatsappNumber && <a href={"https://wa.me/" + whatsappNumber} target="_blank" rel="noopener noreferrer" className="nhBtn"><MessageCircle size={18}/> WhatsApp</a>}
          </div>
        </div>
        <div className="nhScene" aria-hidden="true">
          <div className="nhChip nhGlass nhChip1">✅ അപേക്ഷ ലഭിച്ചു</div>
          <div className="nhChip nhGlass nhChip2">🎟️ അപേക്ഷ നമ്പർ ലഭിക്കും</div>
          <div className="nhDeck">
            <div className="nhCard nhC1"><b>ആധാർ</b><i/><i/><i/></div>
            <div className="nhCard nhC2"><b>PAN</b><i/><i/><i/></div>
            <div className="nhCard nhC3"><b>Passport</b><i/><i/><i/></div>
          </div>
        </div>
      </section>
    </div>

    <section className="nhWrap nhSec">
      <h2>പുതിയ സേവനങ്ങളും അറിയിപ്പുകളും</h2>
      <p className="nhSub">പുതിയതായി ലഭിക്കുന്ന സേവനങ്ങൾ ഇവിടെ കാണാം.</p>
      {sliderItems.length > 0 ? (
        <>
          <div className="nhViewport" onMouseEnter={() => setFeaturedPaused(true)} onMouseLeave={() => setFeaturedPaused(false)}>
            <div className="nhTrack" style={{ transform: `translateX(-${featuredIndex * 100}%)` }}>
              {sliderItems.map((item) => (
                <div className={item.id.startsWith("tv-") ? "nhPoster nhTvPoster" : "nhPoster"} key={item.id}>
                  {item.id.startsWith("tv-") ? (
                    <>
                      <img className="nhTvPosterBg" src={item.image} alt="" aria-hidden="true" />
                      <img className="nhTvPosterFg" src={item.image} alt="Advertisement" />
                    </>
                  ) : (
                    <img src={item.image} alt={item.title} />
                  )}
                  {!item.id.startsWith("tv-") && (
                    <div className="nhOverlay">
                      <div><span>New Service</span><h3>{item.title}</h3><p>{item.subtitle}</p></div>
                      {item.apply !== false && <button type="button" className="nhBtn nhB1" onClick={() => applyFeatured(item)}>Apply Now <ArrowRight size={16}/></button>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="nhDots">
            {sliderItems.map((item, i) => <button key={item.id} aria-label={item.title} className={i === featuredIndex ? "on" : ""} onClick={() => setFeaturedIndex(i)} />)}
          </div>
        </>
      ) : (
        <div className="nhNoPosters" aria-live="polite">പുതിയ പോസ്റ്ററുകൾ ലഭ്യമല്ല.</div>
      )}
    </section>

    <section className="nhWrap nhSec">
      <h2>എങ്ങനെ പ്രവർത്തിക്കുന്നു</h2>
      <p className="nhSub">3 ലളിതമായ സ്റ്റെപ്പുകളിൽ നിങ്ങളുടെ അപേക്ഷ പൂർത്തിയാക്കാം.</p>
      <div className="nhSteps">
        <div className="nhStep nhGlass"><em>1</em><h3>സേവനം തിരഞ്ഞെടുക്കൂ</h3><p>വേണ്ട സേവനം Search ചെയ്തോ ലിസ്റ്റിൽ നിന്നോ തിരഞ്ഞെടുക്കുക.</p></div>
        <div className="nhStep nhGlass"><em>2</em><h3>വിവരങ്ങൾ നൽകുക</h3><p>പേര്, മൊബൈൽ, വിലാസം പോലുള്ള വിവരങ്ങൾ പൂരിപ്പിച്ച് Submit ചെയ്യുക.</p></div>
        <div className="nhStep nhGlass"><em>3</em><h3>രേഖകൾ അയക്കുക</h3><p>അപേക്ഷ നമ്പർ ലഭിക്കും, ആവശ്യമായ രേഖകൾ WhatsApp വഴി അയക്കുക.</p></div>
      </div>
    </section>

    <section id="services" className="nhWrap nhSec">
      <h2>ഒരു സേവനം തിരഞ്ഞെടുക്കൂ</h2>
      <p className="nhSub">നിങ്ങളുടെ ആവശ്യമായ സേവനം Search ചെയ്ത് തിരഞ്ഞെടുക്കാം.</p>
      <div className="nhTools">
        <div className="nhPick">
          <button
            type="button"
            onClick={() => setShowCategoryMenu(v => !v)}
          >
            <span>☰</span>
            <span>
              <small>Category</small>
              <strong>{selectedCategory || "Select Category"}</strong>
            </span>
          </button>
          {showCategoryMenu && (
            <div className="nhMenu nhGlass">
              <button type="button" onClick={() => { setSelectedCategory(""); setShowCategoryMenu(false); }}>All Categories</button>
              {categories.map(category => (
                <button key={category} type="button" onClick={() => { setSelectedCategory(category); setShowCategoryMenu(false); }}>
                  {category}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          className="nhAll"
          onClick={() => setShowAllServices(true)}
        >
          <span>☷</span>
          <span>
            <small>Service List</small>
            <strong>All Services</strong>
          </span>
        </button>

        <div className="nhSearch">
          <Search size={19}/>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="സേവനം തിരയുക... / Search service..."/>
        </div>
      </div>

      {!loading && (selectedCategory || search) && (
        <div className="nhGrid">
          {filtered.map((s, i) => (
            <button key={String(s.id || i)} onClick={() => openService(s)} className="nhSvc nhGlass">
              <div className="nhIc">{iconFor(serviceName(s))}</div>
              <div>
                <h3>{serviceName(s)}</h3>
                <p>സേവനത്തിന്റെ ആവശ്യകതകളും രേഖകളും കാണാൻ ക്ലിക്ക് ചെയ്യുക</p>
                <em>വിശദാംശങ്ങൾ കാണുക <ArrowRight size={14}/></em>
              </div>
            </button>
          ))}
        </div>
      )}
      {!loading && filtered.length === 0 && <div className="nhEmpty">സേവനം കണ്ടെത്താനായില്ല. മറ്റൊരു പേര് Search ചെയ്യൂ.</div>}
    </section>

    <section className="nhWrap nhSec">
      <Link href="/smart-contacts" className="nhGlass" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:16,padding:"18px 22px",borderRadius:22,textDecoration:"none",color:"inherit"}}>
        <div style={{display:"flex",alignItems:"center",gap:14}}>
          <span style={{display:"grid",placeItems:"center",width:48,height:48,borderRadius:16,background:"linear-gradient(135deg,#4f46e5,#0d9488)",color:"#fff",fontSize:22}}>☎</span>
          <span><strong style={{display:"block",fontSize:18}}>Smart Contacts</strong><small style={{display:"block",opacity:.72,marginTop:3}}>സർക്കാർ ഓഫീസുകൾ, പോലീസ് സ്റ്റേഷൻ, വില്ലേജ് ഓഫീസ്, അക്ഷയ കേന്ദ്രങ്ങൾ</small></span>
        </div>
        <span style={{fontWeight:800,color:"#4f46e5"}}>തിരയുക →</span>
      </Link>
    </section>

    <section id="status" className="nhWrap nhSec">
      <div className="nhStatus nhGlass">
        <span className="nhTag">അപേക്ഷാ സ്റ്റാറ്റസ്</span>
        <h2>അപേക്ഷയുടെ നിലവിലെ സ്ഥിതി അറിയാം</h2>
        <p className="nhSub">നിങ്ങൾക്ക് ലഭിച്ച 4 അക്ക അപേക്ഷ നമ്പർ നൽകൂ. സ്റ്റാഫ് update ചെയ്തിരിക്കുന്ന status ഇവിടെ കാണാം.</p>
        <div className="nhRow">
          <input
            inputMode="numeric"
            maxLength={4}
            value={statusNumber}
            onChange={e => setStatusNumber(e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="4 അക്ക അപേക്ഷ നമ്പർ"
            onKeyDown={e => { if (e.key === "Enter") trackApplication(); }}
          />
          <button type="button" className="nhBtn nhB1" onClick={trackApplication} disabled={statusLoading}>
            {statusLoading ? "തിരയുന്നു..." : "Status നോക്കുക"}
          </button>
        </div>
        {statusMessage && <p className="nhMsg">{statusMessage}</p>}
        {statusResult && (
          <div className="nhRes">
            <div><span>അപേക്ഷ നമ്പർ</span><strong>{statusResult.applicationNumber}</strong></div>
            <div><span>പേര്</span><strong>{statusResult.customer?.name || "—"}</strong></div>
            <div><span>മൊബൈൽ</span><strong>{maskMobile(statusResult.customer?.mobile || "")}</strong></div>
            <div><span>സേവനം</span><strong>{statusResult.service}</strong></div>
            <div><span>നിലവിലെ സ്ഥിതി</span><strong>{statusResult.status}</strong></div>
            {statusResult.note && (
              <div>
                <span>കുറിപ്പ് / Note</span>
                <strong>{statusResult.note}</strong>
              </div>
            )}
          </div>
        )}
      </div>
    </section>

    {showAllServices && (
      <div className={styles.modalOverlay} onMouseDown={e => { if (e.target === e.currentTarget) setShowAllServices(false); }}>
        <div className={styles.allServicesModal}>
          <div className={styles.allServicesModalHeader}>
            <div>
              <span>All Services</span>
              <h2>സേവനങ്ങളുടെ മുഴുവൻ ലിസ്റ്റ്</h2>
              <p>ഒരു service തിരഞ്ഞെടുക്കാൻ താഴെയുള്ള card ക്ലിക്ക് ചെയ്യുക.</p>
            </div>
            <button type="button" onClick={() => setShowAllServices(false)}><X/></button>
          </div>
          <div className={styles.allServicesModalBody}>
            {loading ? (
              <div className={styles.emptyState}>സേവനങ്ങളുടെ ലിസ്റ്റ് ലോഡ് ചെയ്യുന്നു...</div>
            ) : (
              <div className={styles.allServicesGrid}>
                {services.map((s, i) => (
                  <button
                    key={String(s.id || i)}
                    type="button"
                    className={`${styles.allServiceItem} premium-card`}
                    onClick={() => { setShowAllServices(false); openService(s); }}
                  >
                    <div className={styles.allServiceIcon}>{iconFor(serviceName(s))}</div>
                    <div>
                      <strong>{serviceName(s)}</strong>
                      <span>{serviceCategory(serviceName(s))}</span>
                    </div>
                    <ArrowRight size={16}/>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    )}

    <section id="contact" className="nhWrap nhSec">
      <div className="nhContact">
        <div>
          <h2>അക്ഷയ സെന്റർ പൂക്കിപ്പറമ്പ്</h2>
          <p className="nhSub">സേവനം സംബന്ധിച്ച സംശയങ്ങൾക്കായി ഞങ്ങളെ ബന്ധപ്പെടാം.</p>
          <div className="nhPts">
            {homepageSettings.contact.whatsapp && (
              <div>
                <MessageCircle/>
                <a href={"https://wa.me/" + whatsappNumber} target="_blank" rel="noopener noreferrer">WhatsApp: {homepageSettings.contact.whatsapp}</a>
              </div>
            )}
            {homepageSettings.contact.mobile && (
              <div>
                <Phone/>
                <a href={"tel:" + homepageSettings.contact.mobile.replace(/\D/g, "")}>Mobile: {homepageSettings.contact.mobile}</a>
              </div>
            )}
            {homepageSettings.contact.mobile2 && (
              <div>
                <Phone/>
                <a href={"tel:" + homepageSettings.contact.mobile2.replace(/\D/g, "")}>Mobile 2: {homepageSettings.contact.mobile2}</a>
              </div>
            )}
            {homepageSettings.contact.email && (
              <div>
                <FileText/>
                <a href={"mailto:" + homepageSettings.contact.email}>Email: {homepageSettings.contact.email}</a>
              </div>
            )}
            <div>
              <MapPin/>
              <span>{homepageSettings.contact.address || "പൂക്കിപ്പറമ്പ്, കേരളം"}</span>
            </div>
            <div>
              <FileText/>
              <span>ആവശ്യമായ രേഖകൾ സേവനം അനുസരിച്ച് മാറാം.</span>
            </div>
          </div>
        </div>
        <div className="nhBox nhGlass">
          <h3>നേരിട്ട് സഹായം വേണോ?</h3>
          <p>നിങ്ങളുടെ സേവനം തിരഞ്ഞെടുക്കൂ, വിവരങ്ങൾ നൽകൂ, തുടർന്ന് WhatsApp വഴി ഞങ്ങളുമായി ബന്ധപ്പെടൂ.</p>
          {whatsappNumber && <a href={"https://wa.me/" + whatsappNumber} target="_blank" rel="noopener noreferrer" className="nhBtn nhWa"><MessageCircle size={20}/> WhatsApp ബന്ധപ്പെടുക</a>}
        </div>
      </div>
    </section>

    <footer className="nhWrap">
      <p className="nhFoot">© {new Date().getFullYear()} അക്ഷയ സെന്റർ പൂക്കിപ്പറമ്പ് · എല്ലാ അവകാശങ്ങളും സംരക്ഷിതം</p>
    </footer>

    {whatsappNumber && <a href={"https://wa.me/" + whatsappNumber} target="_blank" rel="noopener noreferrer" className="nhFab" aria-label="WhatsApp ൽ ബന്ധപ്പെടുക">
      <MessageCircle size={26}/>
    </a>}

    {receiptMessage && <div role="status" aria-live="polite" style={{position:"fixed",right:14,bottom:14,zIndex:100,background:"#10213f",color:"#fff",padding:"11px 14px",borderRadius:12,maxWidth:320,fontSize:13,boxShadow:"0 10px 30px #10213f33"}}>{receiptBusy ? "ഫോട്ടോ പ്രോസസ് ചെയ്യുന്നു..." : receiptMessage}<button type="button" onClick={()=>setReceiptMessage("")} aria-label="Close" style={{marginLeft:10,color:"#fff",fontWeight:800}}>×</button></div>}
    {selected && flow && <div className={styles.modalOverlay} onMouseDown={e => { if (e.target === e.currentTarget) closeService(); }}>
      <div className={styles.serviceModal}>
        <div className={styles.modalHeader}><div><span>Service Request</span><h2>{serviceName(selected)}</h2></div><button onClick={closeService}><X/></button></div>
        <div className={styles.modalBody}>
          <div className={styles.modalSection}><h3>ആർക്കാണ് സേവനം?</h3><div className={styles.choiceGrid}>{flow.audiences.map(a => <button key={a} className={audience === a ? styles.choiceActive : styles.choice} onClick={() => setAudience(a)}>{a}</button>)}</div></div>
          <div className={styles.modalSection}><h3>ആവശ്യമായ രേഖകൾ</h3><div className={styles.documentList}>{flow.docs.map(d => <div key={d}><CheckCircle2 size={16}/><span>{d}</span></div>)}</div><small>കുറിപ്പ്: രേഖകളുടെ അന്തിമ ലിസ്റ്റ് സേവനത്തിന്റെ നിലവിലെ ആവശ്യകത അനുസരിച്ച് കേന്ദ്രം സ്ഥിരീകരിക്കും.</small></div>
          <div className={styles.modalSection}><h3>നിങ്ങളുടെ വിവരങ്ങൾ</h3><div className={styles.formGrid}>{field("പേര്","name","text","പൂർണ്ണ പേര്")}{field("മൊബൈൽ നമ്പർ","mobile","tel","10 അക്ക മൊബൈൽ നമ്പർ")}{field("വിലാസം","address","text","പൂർണ്ണ വിലാസം")}{field("ജനന തീയതി","dob","date")}{field("ആധാർ നമ്പർ","aadhaar","text","12 അക്ക ആധാർ നമ്പർ")}{field("രക്ഷിതാവിന്റെ പേര്","parentName","text","കുട്ടിയാണെങ്കിൽ")}</div></div>
        </div>
        <div className={styles.modalFooter}>{submitError && <span className={styles.submitError}>{submitError}</span>}<button className={styles.secondaryButton} onClick={closeService}>Cancel</button><button className={styles.primaryButton} onClick={submitApplication}><CheckCircle2 size={18}/> Submit അപേക്ഷ</button></div>
      </div>
    </div>}


    {showApplicationPopup && selected && flow && <div className={styles.modalOverlay} onMouseDown={e => { if (e.target === e.currentTarget) closeApplicationPopup(); }}>
      <div className={styles.applicationPopup}>
        <div className={styles.successIcon}><CheckCircle2 size={32}/></div>
        <span className={styles.popupEyebrow}>Application Submitted</span>
        <h2>നിങ്ങളുടെ അപേക്ഷ നമ്പർ</h2>
        <div className={styles.applicationNumber}>{applicationNumber}</div>
        <p>ഈ നമ്പർ സൂക്ഷിച്ച് വെക്കുക. അപേക്ഷയുടെ തുടർനടപടികൾക്കും status അറിയാനും ഇത് ആവശ്യമാണ്.</p>
        <div className={styles.applicationSummary}>
          <span>സേവനം</span><strong>{serviceName(selected)}</strong>
          <span>ആവശ്യമായ രേഖകൾ</span><strong>{flow.docs.length} എണ്ണം</strong>
        </div>
        <button className={styles.whatsappButton} onClick={openApplicationWhatsApp}><MessageCircle size={18}/> WhatsApp-ൽ രേഖകൾ Upload ചെയ്യുക</button>
        <small>WhatsApp തുറന്ന ശേഷം ആവശ്യമായ രേഖകൾ attach ചെയ്ത് അയയ്ക്കുക. അപേക്ഷ നമ്പറും സേവന വിവരവും മെസ്സേജിൽ സ്വയം വരും.</small>
        <button className={styles.popupCloseButton} onClick={closeApplicationPopup}>പിന്നീട് Upload ചെയ്യാം</button>
      </div>
    </div>}  </main>;
}
