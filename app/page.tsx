"use client";

import BackToTop from "./components/BackToTop";
import HangingBulbToggle from "./components/HangingBulbToggle";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowRight, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock, Copy, FileText, ListChecks, Mail, MapPin, MessageCircle, Navigation, Phone, Search, ShieldCheck, X, Sparkles } from "lucide-react";
import { CENTRE_CONTACT_DEFAULTS, BOOKING_DEFAULTS, mergeContact, mergeBooking, telHref, whatsappHref, mapLinks, fillTemplate, type CentreContact, type BookingSettings } from "./lib/homepage-contact";
import { supabase } from "@/lib/supabase";
import { SERVICE_CATALOG } from "@/app/dashboard/tools/serviceDocumentCatalog";
import { DEFAULT_MANAGED_SERVICES } from "@/app/dashboard/lib/defaultServices";
import { CATEGORY_ORDER, categoryLabel, isServiceHidden, normalizeServiceKey, serviceCategory } from "@/lib/homepage-services";

const normalizeKey = normalizeServiceKey;
import styles from "./home.module.css";
import BrandLoader from "./BrandLoader";
import HeroAurora from "./HeroAurora";
import { FestivalBadge, FestivalCardDecor, FestivalConfetti, FestivalGarland, FestivalSparkles, useFestivalState } from "./FestivalCelebration";
import InteractiveFestivalParticles from "./InteractiveFestivalParticles";
import HomeNotices from "./components/HomeNotices";
import HomeJobs from "./components/HomeJobs";
import HomeNews from "./components/HomeNews";
import HomeRates from "./components/HomeRates";
import FreeApiHome from "./components/FreeApiHome";
import VisitorsCounter from "./components/VisitorsCounter";
import HomeTravelDesk from "./components/HomeTravelDesk";
import { toPng } from "html-to-image";
import { Printer } from "lucide-react";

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
type HomepagePoster = { id: string; title: string; subtitle: string; image: string; serviceName: string; apply: boolean; official?: boolean };
type HomepageSettings = {
  contact: CentreContact;
  booking: BookingSettings;
  theme: { primary: string; accent: string; background: string };
  posters: HomepagePoster[];
  /* Admin setting: hide the whole poster section (default shown).
     When hidden, sections below move up — no blank gap. */
  showPosters: boolean;
  serviceConfigs: Record<string, { fields: string[]; documents: string[] }>;
  hiddenServices: string[];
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

/* Malayalam service names from the document catalogue, for display +
   Malayalam search. Exact normalized-name match only. */
const CATALOG_ML = new Map(SERVICE_CATALOG.map(item => [normalizeKey(item.name), item.ml]));
const serviceNameMl = (name: string) => CATALOG_ML.get(normalizeKey(name)) || "";

/* Popular services shown first (existing catalogue names only). */
const POPULAR_SERVICES = [
  "Aadhaar online Demographic Update", "PAN Card Application", "Passport Application",
  "Income Certificate", "Ration Card Services", "Driving Licence Application",
  "Birth Certificate", "Voter ID Registration", "Electricity Bill Payment",
  "Scholarship Application (E-Grantz)", "PSC Exam Application", "Marriage Registration (Common)",
];


const maskName = (name: string) => {
  const value = String(name || "").trim();
  if (!value) return "—";
  const chars = Array.from(value);
  if (chars.length <= 2) return chars[0] + "*".repeat(Math.max(1, chars.length - 1));
  return chars.slice(0, 2).join("") + "*".repeat(Math.max(2, chars.length - 4)) + chars.slice(-2).join("");
};
const defaultFeaturedServices: HomepagePoster[] = [
  { id: "poster-aadhaar", title: "ആധാർ സേവനങ്ങൾ", subtitle: "Update • Correction • Enrolment — എല്ലാം ഇവിടെ ചെയ്യാം", image: "/demo-posters/aadhaar-update.svg", serviceName: "Aadhaar Services", apply: true },
  { id: "poster-pan", title: "PAN കാർഡ് സേവനം", subtitle: "New PAN • Correction • Reprint — വേഗത്തിൽ ലഭിക്കും", image: "/demo-posters/pan-card.svg", serviceName: "PAN Card Service", apply: true },
  { id: "poster-passport", title: "പാസ്‌പോർട്ട് സേവനങ്ങൾ", subtitle: "New Passport • Renewal • Support — സഹായം ഉറപ്പ്", image: "/demo-posters/passport.svg", serviceName: "Passport Services", apply: true },
];

/* Services marquee strip (animation round 2): popular services, decorative. */
const MARQUEE_SERVICES: { label: string; category: string }[] = [
  { label: "ആധാർ സേവനങ്ങൾ", category: "Aadhaar" }, { label: "PAN കാർഡ്", category: "PAN" },
  { label: "പാസ്‌പോർട്ട്", category: "Passport" }, { label: "സർട്ടിഫിക്കറ്റുകൾ", category: "Certificates" },
  { label: "റേഷൻ കാർഡ്", category: "Ration" }, { label: "ഡ്രൈവിംഗ് ലൈസൻസ്", category: "Driving / Vehicle" },
  { label: "സ്കോളർഷിപ്പ്", category: "Education / Exam" }, { label: "ബിൽ പേയ്‌മെന്റ്", category: "Bill / Recharge" },
  { label: "PSC അപേക്ഷകൾ", category: "Education / Exam" }, { label: "വോട്ടർ ID", category: "Govt / Welfare" },
];

const maskMobile = (mobile: string) => {
  const digits = String(mobile || "").replace(/\D/g, "");
  if (!digits) return "—";
  const local = digits.slice(-10);
  if (local.length <= 4) return "*".repeat(Math.max(0, local.length - 2)) + local.slice(-2);
  return local.slice(0, 2) + "*".repeat(Math.max(4, local.length - 4)) + local.slice(-2);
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
  // Instant first paint: built-in catalogue renders immediately; the
  // fetched centre list replaces it when it arrives (never blocks).
  const [services, setServices] = useState<ServiceItem[]>(() =>
    DEFAULT_MANAGED_SERVICES.map(s => ({ id: s.id, name: s.name, portalUrl: s.portalUrl || "" }))
  );
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [showAllFiltered, setShowAllFiltered] = useState(false);
  // Collapsed by default (Irfan, 2026-12-30): the full list only
  // appears on click / search / category, so the homepage stays short.
  const [servicesExpanded, setServicesExpanded] = useState(false);
  const [documentListService, setDocumentListService] = useState<ServiceItem | null>(null);
  const [documentActionMessage, setDocumentActionMessage] = useState("");
  const documentShareRef = useRef<HTMLDivElement>(null);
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
  const [officialPosters, setOfficialPosters] = useState<HomepagePoster[]>([]);
  const [featuredPaused, setFeaturedPaused] = useState(false);
  const [tvPosters, setTvPosters] = useState<HomepagePoster[]>([]);
  const posterViewportRef = useRef<HTMLDivElement>(null);
  const posterInViewRef = useRef(true);
  const posterTouchXRef = useRef<number | null>(null);
  const posterResumeTimerRef = useRef<number | null>(null);
  const [copiedNumber, setCopiedNumber] = useState(false);
  const [activeBar, setActiveBar] = useState(0);
  const [serviceCount, setServiceCount] = useState(0);
  // Hanging-bulb Light/Dark (Irfan, 2026-12-30): pull-only toggle.
  // Same html.dark class + localStorage "theme" key as the dashboard,
  // so the choice carries across homepage <-> dashboard and reloads
  // (pre-paint script in app/layout.tsx, ThemeManager reapplies palette).
  const [isDarkMode, setIsDarkMode] = useState(false);
  useEffect(() => {
    setIsDarkMode(document.documentElement.classList.contains("dark"));
  }, []);
  const toggleBulbTheme = () => {
    setIsDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem("theme", next ? "dark" : "light");
      } catch { /* storage unavailable: mode still applies this visit */ }
      return next;
    });
  };
  const heroRef = useRef<HTMLElement>(null);
  const festivalState = useFestivalState();
  const activeFestival = festivalState.active;
  const scrollProgressRef = useRef<HTMLSpanElement>(null);
  const marqueeRef = useRef<HTMLDivElement>(null);
  const [homepageSettings, setHomepageSettings] = useState<HomepageSettings>({
    contact: { ...CENTRE_CONTACT_DEFAULTS },
    booking: { ...BOOKING_DEFAULTS },
    theme: { primary: "#0b4fd6", accent: "#06b6d4", background: "#f7faff" },
    posters: [],
    showPosters: true,
    serviceConfigs: {},
    hiddenServices: [],
  });

  const contact = mergeContact(homepageSettings.contact);
  const booking = mergeBooking(homepageSettings.booking);
  const enquiryMessage = "അക്ഷയ സെന്റർ പൂക്കിപ്പറമ്പ്, എനിക്ക് ഒരു സേവനത്തെക്കുറിച്ച് അറിയണം.";
  const whatsappLink = whatsappHref(contact.whatsapp || contact.mobile, enquiryMessage);
  const callLink = telHref(contact.mobile);
  const maps = mapLinks(contact);
  // Poster precedence: staff-set posters first (centre's own notices), then TV ads,
  // then the official Akshaya Kerala service posters fetched server-side
  // via /api/official-posters. With no staff posters the official set
  // replaces the built-in defaults; if the official feed is unavailable
  // the defaults keep the carousel working exactly as before.
  const featuredServices: HomepagePoster[] = (() => {
    const staff = homepageSettings.posters;
    const tv = tvPosters.filter(item => !staff.some(home => home.id === item.id || home.image === item.image));
    const centre = [...staff, ...tv];
    if (!officialPosters.length) return centre.length ? centre : defaultFeaturedServices;
    if (!centre.length) return officialPosters;
    const seen = new Set(centre.map(item => item.image));
    return [...centre, ...officialPosters.filter(item => !seen.has(item.image))];
  })();
  const posterCount = featuredServices.length;
  const activePosterIndex = posterCount ? ((featuredIndex % posterCount) + posterCount) % posterCount : 0;
  // Circular offset from the centre poster: 0 = centre, -1 = left peek,
  // +1 = right peek, anything further is hidden behind/outside. Wrapping
  // the offset (instead of a linear track) keeps prev/next visible on
  // both sides even with only 3 posters, and the poster that wraps
  // crosses behind the centre one, so the loop has no visible jump.
  const posterOffset = (index: number) => {
    if (posterCount < 2) return 0;
    let offset = index - activePosterIndex;
    if (offset > posterCount / 2) offset -= posterCount;
    if (offset < -posterCount / 2) offset += posterCount;
    return offset;
  };
  const goToPoster = (index: number) => {
    if (posterCount) setFeaturedIndex(((index % posterCount) + posterCount) % posterCount);
  };

  useEffect(() => {
    let cancelled = false;
    // This browser's saved list (centre PC) applies instantly.
    try {
      const local = JSON.parse(localStorage.getItem("managedServices") || "[]");
      if (Array.isArray(local) && local.length) {
        const list = local.filter((item: ServiceItem) => serviceName(item));
        if (list.length) setServices(list);
      }
    } catch {}
    // Homepage settings and the central service list load IN PARALLEL
    // and independently, each with a timeout: a slow/failed API
    // (e.g. preview env) can never block or empty the services
    // section, which already shows the built-in catalogue.
    const fetchJson = async (url: string) => {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(url + " " + response.status);
        return payload;
      } finally {
        window.clearTimeout(timer);
      }
    };
    fetchJson("/api/homepage-settings")
      .then(payload => {
        if (cancelled) return;
        const savedSettings = payload?.homepageSettings;
        if (savedSettings) {
          setHomepageSettings(prev => ({
            ...prev,
            ...savedSettings,
            contact: mergeContact(savedSettings.contact),
            booking: mergeBooking(savedSettings.booking),
            theme: { ...prev.theme, ...(savedSettings.theme || {}) },
            posters: Array.isArray(savedSettings.posters) ? savedSettings.posters : [],
            showPosters: savedSettings.showPosters !== false,
            serviceConfigs: savedSettings.serviceConfigs || {},
            hiddenServices: Array.isArray(savedSettings.hiddenServices) ? savedSettings.hiddenServices : [],
          }));
        }
      })
      .catch(() => {});
    fetchJson("/api/admin-settings")
      .then(payload => {
        if (cancelled) return;
        const central = payload?.data?.managedServices;
        if (Array.isArray(central) && central.length) {
          const list = central.filter((item: ServiceItem) => serviceName(item));
          if (list.length) setServices(list);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Services stopped in Settings -> Homepage Services never appear
  // on the customer homepage (list, search, counts, marquee).
  const visibleCatalog = useMemo(
    () => services.filter(s => !isServiceHidden(serviceName(s), homepageSettings.hiddenServices)),
    [services, homepageSettings.hiddenServices]
  );

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    visibleCatalog.forEach(s => {
      const category = serviceCategory(serviceName(s));
      counts.set(category, (counts.get(category) || 0) + 1);
    });
    return CATEGORY_ORDER
      .filter(category => counts.has(category))
      .map(category => ({ category, count: counts.get(category) || 0 }));
  }, [visibleCatalog]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qKey = normalizeKey(search);
    return visibleCatalog.filter(s => {
      const name = serviceName(s);
      const category = serviceCategory(name);
      const matchesCategory = !selectedCategory || category === selectedCategory;
      const matchesSearch = !q
        || name.toLowerCase().includes(q)
        || serviceNameMl(name).includes(search.trim())
        || categoryLabel(category).includes(search.trim())
        || (qKey.length > 1 && normalizeKey(name).includes(qKey));
      return matchesCategory && matchesSearch;
    });
  }, [visibleCatalog, search, selectedCategory]);

  const isFiltering = Boolean(search.trim() || selectedCategory);
  const visibleServices = useMemo(() => {
    if (isFiltering || showAllFiltered) return filtered;
    const popular = POPULAR_SERVICES
      .map(name => visibleCatalog.find(s => normalizeKey(serviceName(s)) === normalizeKey(name)))
      .filter((s): s is ServiceItem => Boolean(s));
    const rest = visibleCatalog.filter(s => !popular.includes(s));
    return [...popular, ...rest].slice(0, 12);
  }, [visibleCatalog, filtered, isFiltering, showAllFiltered]);

  // Official Akshaya Kerala posters (server-cached, see
  // app/api/official-posters). Any failure simply leaves the
  // staff/default posters in place.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/official-posters")
      .then(response => (response.ok ? response.json() : null))
      .then(data => {
        if (cancelled || !Array.isArray(data?.posters)) return;
        const posters = data.posters
          .filter((item: any) => item && typeof item.image === "string" && typeof item.title === "string")
          .map((item: any) => ({
            id: String(item.id || item.image),
            title: String(item.title),
            subtitle: "",
            image: String(item.image),
            serviceName: String(item.serviceName || item.title),
            apply: true,
            official: true,
          }));
        if (posters.length) setOfficialPosters(posters);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);


  // Reveal-on-scroll is handled site-wide by RevealManager
  // (app/components/RevealManager.tsx): fade-up, once-only, replay
  // on refresh, admin intensity Off / reduced-motion safe.

  // Count-up for the verified catalogue size in the hero stats strip.
  useEffect(() => {
    const target = visibleCatalog.length;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.animIntensity === "off") {
      setServiceCount(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 1600);
      setServiceCount(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [visibleCatalog.length]);

  // Hero parallax: orbs/chips drift with mouse (desktop) and scroll.
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (document.documentElement.dataset.animIntensity === "off") return;
    const strength = document.documentElement.dataset.animIntensity === "soft" ? 0.5 : 1;
    let raf = 0;
    const fine = window.matchMedia("(pointer: fine)").matches;
    const onMove = (e: MouseEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = hero.getBoundingClientRect();
        hero.style.setProperty("--par-x", String(((e.clientX - r.left) / r.width - 0.5) * 2 * strength));
        hero.style.setProperty("--par-y", String(((e.clientY - r.top) / r.height - 0.5) * 2 * strength));
      });
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        hero.style.setProperty("--scroll-p", String(Math.min(1, window.scrollY / 500) * strength));
      });
    };
    if (fine) hero.addEventListener("mousemove", onMove);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      cancelAnimationFrame(raf);
      hero.removeEventListener("mousemove", onMove);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Animation round 2: gradient scroll-progress bar (rAF-throttled,
  // direct style write, no re-render). Functional, so kept for
  // reduced-motion too — it only mirrors the scroll position.
  useEffect(() => {
    const bar = scrollProgressRef.current;
    if (!bar) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
        bar.style.transform = `scaleX(${ratio})`;
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  // Animation round 2: pause the services marquee while it is offscreen
  // or the tab is hidden (saves battery on customer phones).
  useEffect(() => {
    const el = marqueeRef.current;
    if (!el) return;
    let inView = true;
    const sync = () => { el.dataset.paused = String(!inView || document.hidden); };
    const observer = "IntersectionObserver" in window
      ? new IntersectionObserver(entries => { inView = entries[0]?.isIntersecting ?? true; sync(); }, { threshold: 0.05 })
      : null;
    observer?.observe(el);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => { observer?.disconnect(); document.removeEventListener("visibilitychange", sync); };
  }, []);

  // Animation round 2: magnetic primary CTA — desktop fine-pointer only,
  // springs back on leave. Uses the CSS `translate` property so it
  // composes with the existing heroRise/pulse `transform` animations.
  function handleMagneticMove(e: React.MouseEvent<HTMLAnchorElement>) {
    // Desktop mouse only: skip touch-only devices (coarse pointer, no fine).
    if (window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(any-pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) * 0.32;
    const dy = (e.clientY - (r.top + r.height / 2)) * 0.42;
    el.style.setProperty("--mag-x", `${Math.max(-16, Math.min(16, dx)).toFixed(1)}px`);
    el.style.setProperty("--mag-y", `${Math.max(-10, Math.min(10, dy)).toFixed(1)}px`);
  }
  function handleMagneticLeave(e: React.MouseEvent<HTMLAnchorElement>) {
    e.currentTarget.style.setProperty("--mag-x", "0px");
    e.currentTarget.style.setProperty("--mag-y", "0px");
  }

  // Animation round 2: cursor spotlight position for service cards
  // (combines with the existing colour-flood ::after).
  function handleCardSpotlight(e: React.MouseEvent<HTMLElement>) {
    // Desktop mouse only: skip touch-only devices (coarse pointer, no fine).
    if (window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(any-pointer: fine)").matches) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--spot-x", `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
    el.style.setProperty("--spot-y", `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
  }

  // KSEB-style poster carousel: autoplay every 4s, infinite loop.
  // Paused on hover/focus/touch (featuredPaused), while the section is
  // off-screen, and while the tab is hidden. No autoplay at all for
  // reduced-motion users. Depending on featuredIndex resets the 4s
  // timer after any manual navigation (arrow/dot/side-click/swipe).
  useEffect(() => {
    const el = posterViewportRef.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(entries => {
      posterInViewRef.current = entries[0]?.isIntersecting ?? true;
    }, { threshold: 0.15 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadTVPosters = async () => {
      try {
        const response = await fetch("/api/tv-public-playlist?for=homepage", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        if (cancelled) return;
        const items = Array.isArray(data?.advertisements) ? data.advertisements : [];
        setTvPosters(items.map((item: any) => ({
          id: "tv-" + String(item.id),
          title: String(item.title || "Akshaya Pookiparamb Notice"),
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
    if (!homepageSettings.showPosters || featuredPaused || featuredServices.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (document.documentElement.dataset.animIntensity === "off") return; // admin Animation Off = calm homepage
    const timer = window.setInterval(() => {
      if (document.hidden || !posterInViewRef.current) return;
      setFeaturedIndex(current => (current + 1) % featuredServices.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [homepageSettings.showPosters, featuredPaused, featuredServices.length, featuredIndex]);

  function pausePosters() {
    if (posterResumeTimerRef.current) window.clearTimeout(posterResumeTimerRef.current);
    setFeaturedPaused(true);
  }
  function resumePosters(delay = 0) {
    if (posterResumeTimerRef.current) window.clearTimeout(posterResumeTimerRef.current);
    if (delay > 0) {
      posterResumeTimerRef.current = window.setTimeout(() => setFeaturedPaused(false), delay);
    } else {
      setFeaturedPaused(false);
    }
  }
  function handlePosterTouchStart(e: React.TouchEvent) {
    pausePosters();
    posterTouchXRef.current = e.touches[0]?.clientX ?? null;
  }
  function handlePosterTouchEnd(e: React.TouchEvent) {
    const startX = posterTouchXRef.current;
    posterTouchXRef.current = null;
    const endX = e.changedTouches[0]?.clientX;
    if (startX !== null && endX !== undefined && Math.abs(endX - startX) > 42) {
      goToPoster(activePosterIndex + (endX < startX ? 1 : -1));
    }
    // Give the customer a few seconds to read after touching/swiping.
    resumePosters(3500);
  }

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
      const service = visibleCatalog.find(s => normalizeServiceKey(serviceName(s)) === targetKey);
      if (service) {
        openService(service);
        return;
      }

      // A custom service can exist in the poster/settings data before the
      // service list has refreshed on the homepage. Open the request form
      // directly instead of only scrolling to the service list.
      const partial = visibleCatalog.find(s => {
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

  function getDocumentList(name: string): string[] {
    const catalog = getCatalogDocuments(name);
    if (catalog?.length) return catalog;
    const configured = homepageSettings.serviceConfigs[name]?.documents;
    if (configured?.length) return configured;
    return getFlow(name).docs;
  }

  function getPortalUrl(service: ServiceItem): string {
    const raw = String(service.portalUrl || (service as any).websiteUrl || (service as any).externalUrl || (service as any).url || (service as any).link || "").trim();
    if (!raw) return "";
    try {
      const parsed = new URL(raw, window.location.origin);
      return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
    } catch { return ""; }
  }

  async function copyDocumentListImage() {
    const node = documentShareRef.current;
    if (!node) return;
    try {
      await document.fonts?.ready;
      const dataUrl = await toPng(node, { pixelRatio: 2, backgroundColor: "#ffffff", cacheBust: true, width: node.scrollWidth, height: node.scrollHeight });
      const blob = await fetch(dataUrl).then(response => response.blob());
      if (!navigator.clipboard?.write || !window.ClipboardItem) throw new Error("Image clipboard is not supported");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setDocumentActionMessage("ഡോക്യുമെന്റ് ലിസ്റ്റ് ചിത്രം ക്ലിപ്പ്ബോർഡിൽ കോപ്പിയായി. WhatsApp-ൽ പേസ്റ്റ് ചെയ്യാം.");
    } catch {
      setDocumentActionMessage("ചിത്രം കോപ്പി ചെയ്യാൻ കഴിഞ്ഞില്ല. Clipboard permission അനുവദിച്ച് വീണ്ടും ശ്രമിക്കുക.");
    }
  }

  function printDocumentList() {
    if (!documentListService) return;
    const name = serviceName(documentListService);
    const docs = getDocumentList(name);
    const popup = window.open("", "_blank", "width=900,height=700");
    if (!popup) { setDocumentActionMessage("Print window തുറക്കാൻ കഴിഞ്ഞില്ല. Pop-up അനുവദിക്കുക."); return; }
    const rows = docs.map((doc, index) => "<tr><td>" + (index + 1) + "</td><td>" + doc.replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c] || c)) + "</td><td>□</td></tr>").join("");
    popup.document.write("<!doctype html><html><head><meta charset='utf-8'><title>Document List</title><style>@page{size:A4 portrait;margin:18mm}body{font-family:Arial,'Noto Sans Malayalam',sans-serif;color:#10213f}h1{text-align:center;font-size:22px;color:#155eef}h2{text-align:center;font-size:17px;margin:8px 0 22px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #9aa9bd;padding:12px;text-align:left}th{background:#eaf2ff}td:first-child,td:last-child{text-align:center;width:55px}.center{text-align:center;margin-top:35px;color:#52637d;font-size:12px}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body><h1>Akshaya e Centre</h1><h2>" + name.replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c] || c)) + " — ആവശ്യമായ രേഖകൾ</h2><table><thead><tr><th>Sl. No.</th><th>Required Documents</th><th>✓</th></tr></thead><tbody>" + rows + "</tbody></table><p class='center'>POOKIPARAMB, MALAPPURAM</p><script>window.onload=function(){window.print();}</script></body></html>");
    popup.document.close();
  }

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
    if (!booking.enabled) { setSubmitError("ഓൺലൈൻ അപേക്ഷ ഇപ്പോൾ ലഭ്യമല്ല. ദയവായി WhatsApp-ലോ ഫോണിലോ ബന്ധപ്പെടുക."); return; }
    setSubmitError("");
    if (!audience) {
      setSubmitError("ദയവായി ആർക്കാണ് സേവനം എന്ന് തിരഞ്ഞെടുക്കുക.");
      return;
    }
    if (!String(form.name || "").trim()) {
      setSubmitError("ദയവായി പേര് നൽകുക.");
      return;
    }
    if (!String(form.mobile || "").trim()) {
      setSubmitError("ദയവായി മൊബൈൽ നമ്പർ നൽകുക.");
      return;
    }
    try {
      const response = await fetch("/api/customer-applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service: serviceName(selected), audience, customer: form }),
      });
      const result = await response.json();
      if (!response.ok || !result.success || !result.application?.applicationNumber) {
        console.error("Customer application submit failed:", result);
        throw new Error(result.error || result.diagnostic || "Application could not be saved.");
      }
      const saved = result.application as CustomerApplication;
      setApplicationNumber(saved.applicationNumber);
      setShowApplicationPopup(true);
    } catch (error) {
      console.error("[homepage] Application submit failed:", error);
      setSubmitError(error instanceof Error ? error.message : "അപേക്ഷ Save ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കുക.");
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
      const response = await fetch("/api/customer-applications?number=" + encodeURIComponent(number), { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Status lookup failed.");
      setStatusResult(result.application as CustomerApplication);
    } catch {
      setStatusMessage("Status പരിശോധിക്കാൻ ഇപ്പോൾ സാധിക്കുന്നില്ല. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കുക.");
    } finally {
      setStatusLoading(false);
    }
  }

  function openApplicationWhatsApp() {
    if (!selected || !flow || !applicationNumber) return;
    const head = fillTemplate(booking.whatsappTemplate, {
      applicationNumber,
      service: serviceName(selected),
      name: form.name || "",
      mobile: form.mobile || "",
      date: new Date().toLocaleDateString("en-IN"),
    });
    const lines = [head, "", "Upload ചെയ്യേണ്ട രേഖകൾ:",
      ...(flow.docs.length ? flow.docs.map(doc => "• " + doc) : ["ആവശ്യമായ രേഖകൾ കേന്ദ്രം സ്ഥിരീകരിക്കും"]),
      "", "മുകളിൽ പറഞ്ഞ ആവശ്യമായ രേഖകൾ WhatsApp-ൽ attach ചെയ്ത് അയയ്ക്കുക."].join("\n");
    window.open(whatsappHref(booking.sameAsEnquiry ? (contact.whatsapp || contact.mobile) : (booking.whatsapp || contact.whatsapp || contact.mobile), lines), "_blank", "noopener,noreferrer");
  }

  // Trust Blue pilot: map staff status text to the 3-step timeline.
  function statusStep(status: string): number {
    const t = String(status || "").toLowerCase();
    if (/(ready|complete|completed|delivered|done|റെഡി|പൂർത്തി)/.test(t)) return 3;
    if (/(pending|submitted|received|new|കാത്തിരി|ലഭിച്ചു)/.test(t)) return 1;
    return 2;
  }

  async function copyApplicationNumber() {
    try {
      await navigator.clipboard.writeText(applicationNumber);
      setCopiedNumber(true);
      window.setTimeout(() => setCopiedNumber(false), 2500);
    } catch {
      setCopiedNumber(false);
    }
  }

  function closeApplicationPopup() {
    setShowApplicationPopup(false);
  }

  return <main className={styles.page}>
    <BrandLoader />
    <HangingBulbToggle
      placement="home"
      isDark={isDarkMode}
      onPullToggle={toggleBulbTheme}
      label={isDarkMode ? "ബൾബ് താഴേക്ക് വലിച്ച് വിട്ടാൽ Light Mode വരും" : "ബൾബ് താഴേക്ക് വലിച്ച് വിട്ടാൽ Dark Mode ആകും"}
      title="ബൾബ് താഴേക്ക് വലിച്ച് വിടൂ · Pull the bulb down and release"
    />
    <div className={styles.scrollProgress} aria-hidden="true"><span ref={scrollProgressRef} /></div>
    <header className={styles.header}>
      <div className={styles.container + " " + styles.headerInner}>
        <Link href="/" className={styles.brand}><img src="/akshaya-pookiparamb-logo-violet.svg" alt="അക്ഷയ സെന്റർ പൂക്കിപ്പറമ്പ് ലോഗോ" className={styles.logo}/><div><strong>അക്ഷയ സെന്റർ പൂക്കിപ്പറമ്പ്</strong><span>ഡിജിറ്റൽ സേവന കേന്ദ്രം</span></div></Link>
        <nav className={styles.nav}><a href="#services">സേവനങ്ങൾ</a><a href="/print-station/customer" className={styles.printNavLink}><Printer size={15}/> <span className={styles.printNavFull}>മൊബൈലിൽ നിന്ന് പ്രിന്റ്</span><span className={styles.printNavShort}>പ്രിന്റ്</span></a><a href="#status">അപേക്ഷാ സ്റ്റാറ്റസ്</a><a href="#contact">ബന്ധപ്പെടുക</a><Link href="/login" className={styles.loginButton}>Official Login</Link></nav>
      </div>
    </header>

    <section className={styles.heroCompact} ref={heroRef}>
      <HeroAurora />
      <FestivalGarland active={activeFestival} />
      <FestivalSparkles active={activeFestival} />
      <InteractiveFestivalParticles state={festivalState} surface="home" />
      <FestivalConfetti active={activeFestival} surface="home" delayMs={1100} />
      <FestivalCardDecor state={festivalState} selector='[data-testid="service-card"]' placement="inside" />
      <span className={styles.heroOrb + " " + styles.heroOrbOne} aria-hidden="true" />
      <span className={styles.heroOrb + " " + styles.heroOrbTwo} aria-hidden="true" />
      <span className={styles.heroOrb + " " + styles.heroOrbThree} aria-hidden="true" />
      <span className={styles.heroRing} aria-hidden="true" />
      <span className={styles.heroChip + " " + styles.heroChipOne} aria-hidden="true"><FileText size={20}/></span>
      <span className={styles.heroChip + " " + styles.heroChipTwo} aria-hidden="true"><ShieldCheck size={20}/></span>
      <span className={styles.heroChip + " " + styles.heroChipThree} aria-hidden="true"><CheckCircle2 size={20}/></span>
      <span className={styles.heroChip + " " + styles.heroChipFour} aria-hidden="true"><Phone size={18}/></span>
      <span className={styles.heroChip + " " + styles.heroChipFive} aria-hidden="true"><MessageCircle size={18}/></span>
      <div className={styles.container}>
        <FestivalBadge active={activeFestival} />
        <span className={styles.eyebrow}><ShieldCheck size={15}/> ഡിജിറ്റൽ സേവന കേന്ദ്രം · പൂക്കിപ്പറമ്പ്</span>
        <h1>
          <span className={styles.heroWord} style={{ "--word-delay": "0.15s" } as CSSProperties}>സർക്കാർ</span>{" "}
          <span className={styles.heroWord} style={{ "--word-delay": "0.32s" } as CSSProperties}>സേവനങ്ങൾ</span>{" "}
          <span className={styles.heroWordAccent} style={{ "--word-delay": "0.52s" } as CSSProperties}>എളുപ്പത്തിൽ,</span>{" "}
          <span className={styles.heroWordAccent} style={{ "--word-delay": "0.72s" } as CSSProperties}>വേഗത്തിൽ</span>
        </h1>
        <p>സേവനം തിരഞ്ഞെടുത്ത് അപേക്ഷിക്കാം, അപേക്ഷ നമ്പർ ഉപയോഗിച്ച് status അറിയാം, ആവശ്യമായ രേഖകൾ WhatsApp വഴി അയയ്ക്കാം.</p>
        <p className={styles.heroIdentity}><strong>AKSHAYA POOKIPARAMB</strong> · പൂക്കിപ്പറമ്പ്, വാളക്കുളം, മലപ്പുറം · <a href={callLink}>📞 {contact.mobile}</a> · <a href={whatsappLink} target="_blank" rel="noopener noreferrer">WhatsApp {contact.whatsapp}</a></p>
        <div className={styles.heroActions}>
          <a href="#services" className={styles.primaryButton + " " + styles.magneticCta} onMouseMove={handleMagneticMove} onMouseLeave={handleMagneticLeave}><FileText size={19}/> സേവനത്തിന് അപേക്ഷിക്കൂ</a>
          <a href="#status" className={styles.secondaryButton}><ListChecks size={19}/> അപേക്ഷാ സ്റ്റാറ്റസ് അറിയൂ</a>
          <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className={styles.whatsappButton}><MessageCircle size={19}/> WhatsApp ബന്ധപ്പെടുക</a>
        </div>
        <div className={styles.trustRow}>
          <span><ShieldCheck size={15}/> വിശ്വസ്തമായ സേവനം</span>
          <span><CheckCircle2 size={15}/> രേഖകളുടെ ലിസ്റ്റ് ആദ്യം കാണാം</span>
          <span><Phone size={15}/> സംശയങ്ങൾക്ക് വിളിക്കാം</span>
        </div>
        <div className={styles.heroStats} aria-label="സേവന വിവരങ്ങൾ" data-reveal>
          <div><strong>{serviceCount}+</strong><span>സേവനങ്ങൾ</span></div>
          <div><strong>WhatsApp</strong><span>രേഖകൾ അയയ്ക്കാം</span></div>
          <div><strong>Online</strong><span>സ്റ്റാറ്റസ് അറിയാം</span></div>
        </div>
      </div>
    </section>

    <div className={styles.marquee} ref={marqueeRef} aria-label="ജനപ്രിയ സേവനങ്ങൾ">
      <div className={styles.marqueeTrack}>
        {[0, 1].map(copy => (
          <div className={styles.marqueeGroup} key={copy} aria-hidden={copy === 1 ? true : undefined}>
            {MARQUEE_SERVICES.filter(item => categories.some(c => c.category === item.category)).map(item => (
              <span className={styles.marqueeChip} key={item.label}><i aria-hidden="true">{iconFor(item.label)}</i>{item.label}</span>
            ))}
          </div>
        ))}
      </div>
    </div>

    <section id="services" className={styles.serviceSection}>
      <div className={styles.container}>
        <div className={styles.sectionHeading} data-reveal>
          <span>സേവനങ്ങൾ · All Services</span>
          <h2>ഒരു സേവനം തിരഞ്ഞെടുക്കൂ</h2>
          <p>പേര് Search ചെയ്യാം, വിഭാഗം തിരഞ്ഞെടുക്കാം, അല്ലെങ്കിൽ എല്ലാ സേവനങ്ങളും കാണൂ എന്ന് അമർത്താം. രേഖകളുടെ ലിസ്റ്റ് ആദ്യം കാണാം, എന്നിട്ട് അപേക്ഷിക്കാം.</p>
        </div>

        <div className={styles.servicesPanel}>
          <div className={styles.servicesSearch}>
            <Search size={20}/>
            <input
              data-testid="service-search"
              value={search}
              onChange={e => { setSearch(e.target.value); setShowAllFiltered(false); if (e.target.value.trim()) setServicesExpanded(true); }}
              placeholder="സേവനം തിരയുക… ഉദാ: ആധാർ, PAN, passport"
              aria-label="സേവനം തിരയുക"
            />
            {search && (
              <button type="button" aria-label="Search മായ്ക്കുക" onClick={() => setSearch("")}><X size={17}/></button>
            )}
          </div>

          <div className={styles.categoryChips} role="tablist" aria-label="സേവന വിഭാഗങ്ങൾ">
            <button
              type="button"
              role="tab"
              aria-selected={!selectedCategory}
              data-testid="category-chip-all"
              className={!selectedCategory ? styles.categoryChipActive : styles.categoryChip}
              onClick={() => { setSelectedCategory(""); setShowAllFiltered(false); setServicesExpanded(true); }}
            >
              {categoryLabel("")}<em>{visibleCatalog.length}</em>
            </button>
            {categories.map(({ category, count }) => (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={selectedCategory === category}
                data-testid={`category-chip-${category}`}
                className={selectedCategory === category ? styles.categoryChipActive : styles.categoryChip}
                onClick={() => { setSelectedCategory(selectedCategory === category ? "" : category); setShowAllFiltered(false); setServicesExpanded(true); }}
              >
                {categoryLabel(category)}<em>{count}</em>
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="toggle-services"
            aria-expanded={servicesExpanded}
            aria-controls="services-list-region"
            className={styles.servicesToggleBtn}
            onClick={() => setServicesExpanded(open => !open)}
          >
            {servicesExpanded ? "സേവനങ്ങൾ അടയ്ക്കൂ" : "എല്ലാ സേവനങ്ങളും കാണൂ"}
            <ChevronDown size={19} className={servicesExpanded ? styles.servicesToggleIconOpen : styles.servicesToggleIcon}/>
          </button>

          {servicesExpanded && (
          <div id="services-list-region" className={styles.servicesExpandRegion}>
          <div className={styles.servicesMeta} aria-live="polite">
            <strong data-testid="service-count">
              {isFiltering
                ? `${filtered.length} സേവനങ്ങൾ കണ്ടെത്തി`
                : showAllFiltered
                  ? `എല്ലാ ${visibleCatalog.length} സേവനങ്ങളും`
                  : "ജനപ്രിയ സേവനങ്ങൾ"}
            </strong>
            {isFiltering && (
              <button type="button" onClick={() => { setSearch(""); setSelectedCategory(""); }}>എല്ലാം കാണൂ</button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className={styles.servicesEmpty}>
              <span aria-hidden="true">🔍</span>
              <strong>സേവനം കണ്ടെത്താനായില്ല</strong>
              <p>മറ്റൊരു പേര് Search ചെയ്യൂ, അല്ലെങ്കിൽ WhatsApp-ൽ ചോദിക്കൂ — ഞങ്ങൾ സഹായിക്കാം.</p>
              <div>
                <button type="button" onClick={() => { setSearch(""); setSelectedCategory(""); }}>എല്ലാ സേവനങ്ങളും കാണൂ</button>
                <a href={whatsappLink} target="_blank" rel="noopener noreferrer"><MessageCircle size={16}/> WhatsApp</a>
              </div>
            </div>
          ) : (
            <div className={styles.servicesGrid}>
              {visibleServices.map((s, i) => {
                const name = serviceName(s);
                const nameMl = serviceNameMl(name);
                const category = serviceCategory(name);
                return (
                  <article
                    key={String(s.id || name) + "-" + i}
                    data-testid="service-card"
                    className={styles.serviceTile}
                    onMouseMove={handleCardSpotlight}
                    style={{ "--tile-delay": `${(i % 12) * 45}ms` } as CSSProperties}
                  >
                    <div className={styles.serviceTileTop}>
                      <span className={styles.serviceTileIcon} aria-hidden="true">{iconFor(name)}</span>
                      <span className={styles.serviceTileCategory}>{categoryLabel(category)}</span>
                    </div>
                    <h3>{nameMl || name}</h3>
                    {nameMl && <p className={styles.serviceTileEn}>{name}</p>}
                    <div className={styles.serviceTileActions}>
                      <button
                        type="button"
                        className={styles.serviceApplyBtn}
                        onClick={() => openService(s)}
                      >
                        അപേക്ഷിക്കൂ <ArrowRight size={15}/>
                      </button>
                      <button
                        type="button"
                        className={styles.serviceDocsBtn}
                        onClick={() => { setDocumentActionMessage(""); setDocumentListService(s); }}
                      >
                        <FileText size={15}/> രേഖകൾ
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {!isFiltering && !showAllFiltered && visibleCatalog.length > visibleServices.length && (
            <button
              type="button"
              data-testid="show-all-services"
              className={styles.showAllServicesBtn}
              onClick={() => setShowAllFiltered(true)}
            >
              എല്ലാ {visibleCatalog.length} സേവനങ്ങളും കാണൂ <ArrowRight size={17}/>
            </button>
          )}
          {!isFiltering && showAllFiltered && (
            <button
              type="button"
              className={styles.showAllServicesBtn}
              onClick={() => { setShowAllFiltered(false); document.getElementById("services")?.scrollIntoView({ behavior: "smooth" }); }}
            >
              ജനപ്രിയ സേവനങ്ങൾ മാത്രം കാണൂ
            </button>
          )}
          <button
            type="button"
            data-testid="collapse-services"
            aria-expanded={servicesExpanded}
            aria-controls="services-list-region"
            className={styles.servicesCollapseBtn}
            onClick={() => { setServicesExpanded(false); setShowAllFiltered(false); document.getElementById("services")?.scrollIntoView({ behavior: "smooth" }); }}
          >
            സേവനങ്ങൾ അടയ്ക്കൂ <ChevronDown size={17} className={styles.servicesToggleIconOpen}/>
          </button>
          </div>
          )}
        </div>
      </div>
    </section>

    <section className={styles.updatesSection}>
      <div className={styles.container}>
        <Link href="/smart-contacts" data-reveal style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:16,padding:"18px 22px",borderRadius:22,textDecoration:"none",color:"inherit",background:"#fff",border:"1px solid #dbe7f5",boxShadow:"0 10px 30px rgba(16,33,63,.08)"}}>
          <span style={{display:"flex",alignItems:"center",gap:14}}>
            <span style={{display:"grid",placeItems:"center",width:48,height:48,borderRadius:16,background:"linear-gradient(135deg,var(--home-primary),var(--home-accent))",color:"#fff",fontSize:22}}>☎</span>
            <span><strong style={{display:"block",fontSize:18}}>Smart Contacts</strong><small style={{display:"block",opacity:.72,marginTop:3}}>സർക്കാർ ഓഫീസുകൾ, പോലീസ് സ്റ്റേഷൻ, വില്ലേജ് ഓഫീസ്, അക്ഷയ കേന്ദ്രങ്ങൾ</small></span>
          </span>
          <span style={{fontWeight:800,color:"var(--home-primary)"}}>തിരയുക →</span>
        </Link>
        <HomeTravelDesk/>
      </div>
    </section>

    <section id="status" className={styles.statusSection}>
      <div className={styles.container}>
        <div className={styles.statusCard} data-reveal="pixel">
          <div className={styles.statusCopy}>
            <span className={styles.statusBadge}>അപേക്ഷാ സ്റ്റാറ്റസ്</span>
            <h2>അപേക്ഷയുടെ നിലവിലെ സ്ഥിതി അറിയാം</h2>
            <p>നിങ്ങൾക്ക് ലഭിച്ച 4 അക്ക അപേക്ഷ നമ്പർ നൽകൂ. സ്റ്റാഫ് update ചെയ്തിരിക്കുന്ന status ഇവിടെ കാണാം.</p>
            <div className={styles.statusSearch}>
              <input
                inputMode="numeric"
                maxLength={4}
                value={statusNumber}
                onChange={e => setStatusNumber(e.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder="4 അക്ക അപേക്ഷ നമ്പർ"
                onKeyDown={e => { if (e.key === "Enter") trackApplication(); }}
              />
              <button onClick={trackApplication} disabled={statusLoading}>
                {statusLoading ? "തിരയുന്നു..." : "Status നോക്കുക"}
              </button>
            </div>
            {statusMessage && <p className={styles.statusMessage}>{statusMessage}</p>}
            {statusResult && (
              <>
              <ol className={styles.statusTimeline} aria-label="അപേക്ഷയുടെ ഘട്ടം">
                {["അപേക്ഷ ലഭിച്ചു", "പ്രോസസ്സ് ചെയ്യുന്നു", "റെഡിയാണ്"].map((label, i) => (
                  <li key={label} data-done={statusStep(statusResult.status) >= i + 1} data-current={statusStep(statusResult.status) === i + 1}>{label}</li>
                ))}
              </ol>
              <div className={styles.statusResult}>
                <div><span>അപേക്ഷ നമ്പർ</span><strong>{statusResult.applicationNumber}</strong></div>
                <div><span>പേര്</span><strong>{maskName(statusResult.customer?.name || "")}</strong></div>
                <div><span>മൊബൈൽ</span><strong>{maskMobile(statusResult.customer?.mobile || "")}</strong></div>
                <div><span>സേവനം</span><strong>{statusResult.service}</strong></div>
                <div><span>നിലവിലെ സ്ഥിതി</span><strong className={styles.liveStatus}>{statusResult.status}</strong></div>
                {statusResult.note && (
                  <div className={styles.statusNote}>
                    <span>കുറിപ്പ് / Note</span>
                    <strong>{statusResult.note}</strong>
                  </div>
                )}
              </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>

    <HomeNotices />

    <HomeJobs />

    <HomeNews />

    <HomeRates />

    {/* Free-API cards (2027-01-01): PSC/deadlines/fuel/train/lottery/
        IFSC-RTO/holidays/mandi + weather warning. Placed low, after
        rates, in the final rearranged homepage order so customers
        meet services/status first; each card hides itself when off
        or data is stale. */}
    <FreeApiHome />

    {homepageSettings.showPosters && (
    <section className={styles.updatesSection} data-testid="homepage-posters-section">
      <div className={styles.container}>
        <div className={styles.updatesHeading} data-reveal>
          <div>
            <span><Sparkles size={13}/> സർക്കാർ സേവനങ്ങൾ <em className={styles.newChip}>NEW</em></span>
            <h2>പുതിയ സേവനങ്ങളും അറിയിപ്പുകളും</h2>
            <p>പുതിയതായി ലഭിക്കുന്ന സേവനങ്ങൾ ഇവിടെ കാണാം.</p>
          </div>
        </div>
        <div
          className={styles.posterViewport}
          data-reveal="pixel"
          data-reveal-threshold="early"
          ref={posterViewportRef}
          onMouseEnter={pausePosters}
          onMouseLeave={() => resumePosters()}
          onFocus={pausePosters}
          onBlur={() => resumePosters()}
          onTouchStart={handlePosterTouchStart}
          onTouchEnd={handlePosterTouchEnd}
        >
          {featuredServices.map((item, i) => {
            const offset = posterOffset(i);
            const position = offset === 0 ? "center" : offset === -1 ? "left" : offset === 1 ? "right" : "hidden";
            const isCenter = offset === 0;
            return (
              <article
                className={styles.servicePoster}
                data-active={isCenter}
                data-position={position}
                data-variant={i % 3}
                data-official={item.official ? "true" : undefined}
                key={item.id}
                aria-hidden={position === "hidden" ? true : undefined}
                role={!isCenter && position !== "hidden" ? "button" : undefined}
                tabIndex={!isCenter && position !== "hidden" ? 0 : undefined}
                aria-label={!isCenter && position !== "hidden" ? item.title : undefined}
                onClick={!isCenter && position !== "hidden" ? () => goToPoster(i) : undefined}
                onKeyDown={!isCenter && position !== "hidden" ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goToPoster(i); } } : undefined}
                style={{ "--poster-image": `url("${item.image}")`, "--poster-offset": offset } as CSSProperties}
              >
                {item.official && <span className={styles.posterBackdrop} aria-hidden="true" />}
                <img
                  src={item.image}
                  alt={isCenter ? item.title : ""}
                  draggable={false}
                  loading={isCenter ? "eager" : "lazy"}
                  decoding="async"
                  onError={item.official ? () => setOfficialPosters(current => current.filter(poster => poster.id !== item.id)) : undefined}
                />
                <span className={styles.posterOrb} aria-hidden="true" />
                <span className={styles.posterOrbSmall} aria-hidden="true" />
                {!item.id.startsWith("tv-") && (<div className={styles.posterOverlay}>
                  <div className={styles.posterCopy}>
                    <span className={styles.posterBadge}><Sparkles size={13}/> അക്ഷയ പൂക്കിപ്പറമ്പ്</span>
                    <h3>{item.title}</h3>
                    {!item.official && <p>{item.subtitle}</p>}
                    {item.apply !== false && isCenter && !isServiceHidden(item.serviceName, homepageSettings.hiddenServices) && <button type="button" onClick={() => applyFeatured(item)}>ഇപ്പോൾ അപേക്ഷിക്കൂ <ArrowRight size={16}/></button>}
                  </div>
                </div>)}
              </article>
            );
          })}
          {featuredServices.length > 1 && (
            <>
              <button type="button" className={styles.posterArrow} data-side="prev" aria-label="മുമ്പത്തെ പോസ്റ്റർ" onClick={() => goToPoster(activePosterIndex - 1)}><ChevronLeft size={20}/></button>
              <button type="button" className={styles.posterArrow} data-side="next" aria-label="അടുത്ത പോസ്റ്റർ" onClick={() => goToPoster(activePosterIndex + 1)}><ChevronRight size={20}/></button>
              <span className={styles.posterCounter} aria-hidden="true">{activePosterIndex + 1} / {featuredServices.length}</span>
              <div className={styles.posterProgress} aria-hidden="true">
                <span key={activePosterIndex} data-paused={featuredPaused} />
              </div>
            </>
          )}
        </div>
        {featuredServices.length > 1 && (
          <div className={styles.sliderDots}>
            {featuredServices.map((item, i) => <button key={item.id} aria-label={item.title} className={i === activePosterIndex ? styles.sliderDotActive : styles.sliderDot} onClick={() => goToPoster(i)} />)}
          </div>
        )}
      </div>
    </section>
    )}

    <section className={styles.updatesSection}>
      <div className={styles.container}>
        <div className={styles.sectionHeading} data-reveal><span>How it works</span><h2>എങ്ങനെ പ്രവർത്തിക്കുന്നു</h2><p>3 ലളിതമായ സ്റ്റെപ്പുകളിൽ നിങ്ങളുടെ അപേക്ഷ പൂർത്തിയാക്കാം.</p></div>
        <div className={styles.serviceGrid}>
          <div className={styles.serviceCard} data-reveal style={{ "--reveal-delay": "0ms" } as CSSProperties}><div className={styles.serviceEmoji}>1</div><div className={styles.serviceText}><h3>സേവനം തിരഞ്ഞെടുക്കൂ</h3><p>വേണ്ട സേവനം Search ചെയ്തോ ലിസ്റ്റിൽ നിന്നോ തിരഞ്ഞെടുക്കുക.</p></div></div>
          <div className={styles.serviceCard} data-reveal style={{ "--reveal-delay": "110ms" } as CSSProperties}><div className={styles.serviceEmoji}>2</div><div className={styles.serviceText}><h3>വിവരങ്ങൾ നൽകുക</h3><p>പേര്, മൊബൈൽ, വിലാസം പോലുള്ള വിവരങ്ങൾ പൂരിപ്പിച്ച് Submit ചെയ്യുക.</p></div></div>
          <div className={styles.serviceCard} data-reveal style={{ "--reveal-delay": "220ms" } as CSSProperties}><div className={styles.serviceEmoji}>3</div><div className={styles.serviceText}><h3>രേഖകൾ അയക്കുക</h3><p>അപേക്ഷ നമ്പർ ലഭിക്കും, ആവശ്യമായ രേഖകൾ WhatsApp വഴി അയക്കുക.</p></div></div>
        </div>
      </div>
    </section>


    {documentListService && (
      <div className={styles.modalOverlay} onMouseDown={e => { if (e.target === e.currentTarget) { setDocumentListService(null); setDocumentActionMessage(""); } }}>
        <div className={styles.documentListModal}>
          <div className={styles.documentListHeader}>
            <div>
              <span>Required Documents</span>
              <button type="button" className={styles.documentServiceTitle} onClick={() => { const url = getPortalUrl(documentListService); if (url) window.open(url, "_blank", "noopener,noreferrer"); else setDocumentActionMessage("ഈ സേവനത്തിന് വെബ്സൈറ്റ് ലിങ്ക് നൽകിയിട്ടില്ല."); }}>
                {serviceName(documentListService)} <ArrowRight size={17}/>
              </button>
              <p>ഈ സേവനത്തിന് ആവശ്യമായ രേഖകൾ</p>
            </div>
            <button type="button" className={styles.documentListClose} onClick={() => { setDocumentListService(null); setDocumentActionMessage(""); }} aria-label="Close"><X/></button>
          </div>
          <div className={styles.documentListBody}>
            <div className={styles.documentSharePreview} ref={documentShareRef}>
              <div className={styles.documentShareBrand}>AKSHAYA POOKIPARAMB</div>
              <h3>{serviceName(documentListService)}</h3>
              <p>ആവശ്യമായ രേഖകൾ / REQUIRED DOCUMENTS</p>
              <ol>{getDocumentList(serviceName(documentListService)).map((doc, index) => <li key={index}>{doc}</li>)}</ol>
              <div className={styles.documentShareFooter}>POOKIPARAMB · MALAPPURAM</div>
            </div>
            <div className={styles.documentListActions}>
              <button type="button" onClick={printDocumentList}><Printer size={19}/> Print</button>
              <button type="button" onClick={copyDocumentListImage}><MessageCircle size={19}/> WhatsApp</button>
            </div>
            {documentActionMessage && <p className={styles.documentActionMessage} role="status">{documentActionMessage}</p>}
          </div>
        </div>
      </div>
    )}

    <section id="contact" className={styles.infoSection}>
      <div className={styles.container}>
        <div className={styles.sectionHeading} data-reveal>
          <span>Contact · ബന്ധപ്പെടുക</span>
          <h2>അക്ഷയ സെന്റർ പൂക്കിപ്പറമ്പ്</h2>
          <p>വിളിക്കാം, WhatsApp ചെയ്യാം, അല്ലെങ്കിൽ നേരിട്ട് വരാം — location താഴെ map-ൽ കാണാം.</p>
        </div>
        <div className={styles.contactGrid}>
          <div className={styles.contactInfoCard} data-reveal>
            <div className={styles.points}>
              <div><Phone/><a href={callLink}>Mobile: {contact.mobile}</a></div>
              {contact.mobile2 && <div><Phone/><a href={telHref(contact.mobile2)}>Mobile 2: {contact.mobile2}</a></div>}
              <div><MessageCircle/><a href={whatsappLink} target="_blank" rel="noopener noreferrer">WhatsApp: {contact.whatsapp}</a></div>
              {contact.email && <div><Mail/><a href={"mailto:" + contact.email}>Email: {contact.email}</a></div>}
              <div><MapPin/><span>{contact.address}</span></div>
              <div><Clock/><span>{contact.hours}</span></div>
            </div>
            <div className={styles.contactActions}>
              <a href={callLink} className={styles.primaryButton}><Phone size={18}/> വിളിക്കുക</a>
              <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className={styles.whatsappButton}><MessageCircle size={18}/> WhatsApp</a>
              <a href={maps.directions} target="_blank" rel="noopener noreferrer" className={styles.secondaryButton}><Navigation size={18}/> Location തുറക്കുക</a>
            </div>
            {!booking.enabled && <p className={styles.bookingOffNote}>ഓൺലൈൻ അപേക്ഷ ഇപ്പോൾ ലഭ്യമല്ല — WhatsApp-ലോ ഫോണിലോ ബന്ധപ്പെടുക.</p>}
          </div>
          <div className={styles.mapCard} data-reveal="pixel">
            <iframe title="AKSHAYA POOKIPARAMB location map" src={maps.embed} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
            <a className={styles.mapOverlay} href={maps.directions} target="_blank" rel="noopener noreferrer" aria-label="Google Maps-ൽ location തുറക്കുക">
              <span><MapPin size={18}/> <strong>AKSHAYA POOKIPARAMB</strong><small>{contact.address}</small></span>
              <em><Navigation size={15}/> Directions</em>
            </a>
          </div>
        </div>
      </div>
    </section>

    <footer className={styles.footer}>
      <div className={styles.container + " " + styles.footerInner}>
        <p>© {new Date().getFullYear()} അക്ഷയ സെന്റർ പൂക്കിപ്പറമ്പ് · <a href={callLink}>{contact.mobile}</a> · WhatsApp <a href={whatsappLink} target="_blank" rel="noopener noreferrer">{contact.whatsapp}</a></p>
        <div className={styles.footerLinks}><a href="#services">സേവനങ്ങൾ</a><a href="/print-station/customer">മൊബൈലിൽ നിന്ന് പ്രിന്റ്</a><a href="/smart-contacts">Smart Contacts</a><a href="#status">അപേക്ഷാ സ്റ്റാറ്റസ്</a><a href={maps.directions} target="_blank" rel="noopener noreferrer">Location</a></div>
      </div>
      <div className={styles.container}>
        <VisitorsCounter />
      </div>
    </footer>

    <a href={whatsappLink} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp ൽ ബന്ധപ്പെടുക" style={{position:"fixed",right:18,bottom:96,zIndex:90,width:56,height:56,borderRadius:"50%",display:"grid",placeItems:"center",background:"#22c55e",color:"#fff",boxShadow:"0 14px 34px rgba(34,197,94,.4)"}}>
      <MessageCircle size={26}/>
    </a>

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
        <div className={styles.confetti} aria-hidden="true">
          {["#0b4fd6","#06b6d4","#0e9f6e","#7c3aed","#f59e0b","#ec4899"].flatMap((color, ci) =>
            [0, 1, 2].map(i => {
              const n = ci * 3 + i;
              const angle = (n / 18) * Math.PI * 2;
              return <span key={n} style={{ "--tx": `${Math.round(Math.cos(angle) * (90 + (n % 4) * 26))}px`, "--ty": `${Math.round(Math.sin(angle) * (70 + (n % 3) * 30) - 30)}px`, "--rot": `${n * 47}deg`, "--delay": `${(n % 6) * 35}ms`, background: color } as CSSProperties} />;
            })
          )}
        </div>
        <div className={styles.successIcon}><CheckCircle2 size={32}/></div>
        <span className={styles.popupEyebrow}>Application Submitted</span>
        <h2>നിങ്ങളുടെ അപേക്ഷ നമ്പർ</h2>
        <div className={styles.applicationNumber}>{applicationNumber}</div>
        <button type="button" className={styles.copyNumberButton} onClick={copyApplicationNumber}>
          {copiedNumber ? <><CheckCircle2 size={17}/> നമ്പർ കോപ്പിയായി</> : <><Copy size={17}/> അപേക്ഷ നമ്പർ കോപ്പി ചെയ്യുക</>}
        </button>
        <p>ഈ നമ്പർ സൂക്ഷിച്ച് വെക്കുക. അപേക്ഷയുടെ തുടർനടപടികൾക്കും status അറിയാനും ഇത് ആവശ്യമാണ്.</p>
        <div className={styles.applicationSummary}>
          <span>സേവനം</span><strong>{serviceName(selected)}</strong>
          <span>ആവശ്യമായ രേഖകൾ</span><strong>{flow.docs.length} എണ്ണം</strong>
        </div>
        <button className={styles.whatsappButton} onClick={openApplicationWhatsApp}><MessageCircle size={18}/> WhatsApp-ൽ രേഖകൾ Upload ചെയ്യുക</button>
        <small>WhatsApp തുറന്ന ശേഷം ആവശ്യമായ രേഖകൾ attach ചെയ്ത് അയയ്ക്കുക. അപേക്ഷ നമ്പറും സേവന വിവരവും മെസ്സേജിൽ സ്വയം വരും.</small>
        <button className={styles.popupCloseButton} onClick={closeApplicationPopup}>പിന്നീട് Upload ചെയ്യാം</button>
      </div>
    </div>}

    <BackToTop />
    <nav className={styles.mobileActionBar} aria-label="വേഗത്തിലുള്ള സേവനങ്ങൾ">
      <span className={styles.barIndicator} aria-hidden="true" style={{ transform: `translateX(calc(${activeBar} * (100% + 6px)))` }} />
      <a href="#services" data-active={activeBar === 0} onClick={() => setActiveBar(0)}><FileText size={20}/> സേവനങ്ങൾ</a>
      <a href="#status" data-active={activeBar === 1} onClick={() => setActiveBar(1)}><ListChecks size={20}/> സ്റ്റാറ്റസ്</a>
      <a href={whatsappLink} target="_blank" rel="noopener noreferrer" data-whatsapp="true" data-active={activeBar === 2} onClick={() => setActiveBar(2)}><MessageCircle size={20}/> WhatsApp</a>
      <a href={callLink} data-active={activeBar === 3} onClick={() => setActiveBar(3)}><Phone size={20}/> വിളിക്കുക</a>
    </nav>
  </main>;
}
