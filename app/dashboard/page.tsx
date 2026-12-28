"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { toPng } from "html-to-image";
import { SERVICE_CATALOG } from "./tools/serviceDocumentCatalog";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  FileText,
  Wallet,
  Search,
  DollarSign,
  ArrowUpRight,
  Bell,
  History,
  Megaphone,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Settings,
  GripHorizontal,
  Save,
  ClipboardCheck,
  Rocket,
  CheckCircle2,
  Sparkles,
  Calculator,
  Camera,
  IdCard,
  Languages,
  Ruler,
  ScanText,
  PenLine,
  Files,
  UserCheck,
  GraduationCap,
  Banknote,
  ContactRound,
  FileType2,
  FileUser,
  BadgeCheck,
  LayoutGrid,
  Crop,
} from "lucide-react";
import styles from "./dashboard-home.module.css";
import HairlineLines from "./components/HairlineLines";
import DraggableEmblem3D from "./components/DraggableEmblem3D";
import { AnimationToggle, FestivalConfetti, FestivalGarland, FestivalDismissButton, FestivalThemeToggle, useFestivalState } from "../FestivalCelebration";
import InteractiveFestivalParticles from "../InteractiveFestivalParticles";

interface WalletItem {
  id: string;
  name: string;
  openingBalance: number;
  currentBalance: number;
  lastUpdated: string;
}

interface ServiceItem {
  id?: string;
  title?: string;
  name?: string;
  serviceName?: string;
  url?: string;
  webUrl?: string;
  link?: string;
  note?: string;
}

interface QuickLinkItem {
  id: number | string;
  name: string;
  url: string;
  bgColor: string;
  isInternal: boolean;
  /** ISO date (YYYY-MM-DD) the tool/feature was added. Drives the "NEW" ribbon for ~21 days. */
  addedOn?: string;
}

/** A tool keeps its "NEW" ribbon for 21 days after its addedOn date. */
const isRecentlyAdded = (addedOn?: string) => {
  if (!addedOn) return false;
  const added = new Date(addedOn).getTime();
  if (!Number.isFinite(added)) return false;
  const days = (Date.now() - added) / (1000 * 60 * 60 * 24);
  return days >= 0 && days <= 21;
};

const CENTRAL_STORAGE_ROW_ID = 999999;
const CENTRAL_STORAGE_KEY = "__smart_akshaya_shared_storage__";

interface LatestEntry {
  billId: string;
  staffName: string;
  customerName: string;
  phone: string;
  serviceName: string;
  totalAmount: number;
  totalPaid: number;
  balance: number;
  dateTime: string;
  timestamp: string;
}

const parseArray = (value: any): any[] => {
  if (!Array.isArray(value)) return [];
  return value;
};

const readLocalArray = (key: string): any[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const loadCentralDashboardStore = async (): Promise<Record<string, any[]> | null> => {
  try {
    // Central storage is only a shared-sync layer. The dashboard must never
    // crash or open the Next.js error overlay when the row is unavailable,
    // blocked by RLS, or temporarily unreachable. Local storage remains the
    // safe fallback inside refreshLatestEntry().
    const { data, error } = await supabase
      .from("feature_permissions")
      .select("id, permissions")
      .eq("id", CENTRAL_STORAGE_ROW_ID)
      .limit(1);

    if (error || !Array.isArray(data) || data.length === 0) {
      return null;
    }

    const payload = data[0]?.permissions;
    if (!payload || typeof payload !== "object") return null;
    if (payload.storageKey && payload.storageKey !== CENTRAL_STORAGE_KEY) return null;

    return payload.data && typeof payload.data === "object"
      ? payload.data as Record<string, any[]>
      : null;
  } catch {
    // Never surface a central-storage read problem to the UI.
    return null;
  }
};



/* Distinct 3D icon per Quick Launch tool (previously every card showed the
   same file icon). Falls back to FileText for staff-added external links. */
function toolIconFor(tool: QuickLinkItem) {
  const url = String(tool.url || "");
  const name = tool.name.toLowerCase();
  if (url === "/sslc-percentage" || name.includes("sslc")) return GraduationCap;
  if (url === "/photo-studio" || name.includes("photo")) return Camera;
  if (url === "/calculator" || name.includes("calculator")) return Calculator;
  if (url === "/cash-counter" || name.includes("cash")) return Banknote;
  if (url === "/passport-size" || name.includes("passport")) return IdCard;
  if (url === "/translator" || name.includes("translator")) return Languages;
  if (url === "/document-auto-crop" || name.includes("auto crop")) return Crop;
  if (url === "/pdf-editor" || name.includes("pdf")) return FileType2;
  if (url === "/converter" || name.includes("converter")) return Ruler;
  if (url === "/image-to-text" || name.includes("image")) return ScanText;
  if (url === "/resume-builder" || name.includes("resume")) return FileUser;
  if (url === "/dashboard/customer-forms" || name.includes("customer forms")) return ContactRound;
  if (url === "/affidavit-writer" || url === "/application-writer" || name.includes("affidavit") || name.includes("writer")) return PenLine;
  if (url === "/aadhaar-enrollment") return BadgeCheck;
  if (url === "/service-document-generator" || name.includes("document generator")) return Files;
  if (url === "/aadhaar-name-check" || name.includes("name check")) return UserCheck;
  if (name.includes("aadhaar")) return BadgeCheck;
  if (url === "/status-center" || name === "status") return ClipboardCheck;
  return Globe;
}

/* Mouse-follow 3D tilt for tool cards: writes rotation + light position
   into CSS variables consumed by dashboard-home.module.css. */
function handleToolTilt(event: React.MouseEvent<HTMLAnchorElement>) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const el = event.currentTarget;
  const rect = el.getBoundingClientRect();
  const px = (event.clientX - rect.left) / rect.width;
  const py = (event.clientY - rect.top) / rect.height;
  el.style.setProperty("--ry", `${((px - 0.5) * 13).toFixed(2)}deg`);
  el.style.setProperty("--rx", `${((0.5 - py) * 11).toFixed(2)}deg`);
  el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
  el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
}

function resetToolTilt(event: React.MouseEvent<HTMLAnchorElement>) {
  const el = event.currentTarget;
  el.style.setProperty("--rx", "0deg");
  el.style.setProperty("--ry", "0deg");
}

/* Animation round 2: stat count-up. Animates from the previously shown
   value to the new one and always lands on the EXACT final value
   (aria-label carries the exact figure; the moving digits are
   aria-hidden). Reduced-motion / hidden tab: value shown instantly. */
function CountUpValue({ value, decimals = 0, prefix = "" }: { value: number; decimals?: number; prefix?: string }) {
  const [display, setDisplay] = useState(0);
  const shownRef = useRef(0);
  useEffect(() => {
    const from = shownRef.current;
    if (from === value) { setDisplay(value); return; }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) {
      shownRef.current = value;
      setDisplay(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 1100);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = t >= 1 ? value : from + (value - from) * eased;
      shownRef.current = current;
      setDisplay(current);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <span className={styles.countUp} aria-label={`${prefix}${value.toFixed(decimals)}`}>
      <span aria-hidden="true">{prefix}{display.toFixed(decimals)}</span>
    </span>
  );
}

/* Animation round 2: rotating Malayalam greeting in the welcome banner. */
const GREETING_WORDS = ["സ്വാഗതം", "ശുഭദിനം", "നല്ലൊരു ദിവസം ആകട്ടെ", "സേവനം തുടങ്ങാം"];

export default function DashboardPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [currentUser, setCurrentUser] = useState({
    username: "Admin User",
    role: "admin",
  });

  const [wallets, setWallets] = useState<WalletItem[]>([]);
  const [showWalletDetails, setShowWalletDetails] = useState(false);
  const [todayEntriesCount, setTodayEntriesCount] = useState(0);
  const [completedTodayCount, setCompletedTodayCount] = useState(0);
  const [totalCashCollection, setTotalCashCollection] = useState(0);

  const [showCreditVerificationPopup, setShowCreditVerificationPopup] = useState(false);
  const [creditVerifyMessage, setCreditVerifyMessage] = useState("");
  const [greetingIndex, setGreetingIndex] = useState(0);
  // Automatic festival theme layer (app/lib/festivals.ts; ?festival=onam etc).
  const festivalState = useFestivalState();
  const activeFestival = festivalState.active;
  const greetingWords = activeFestival
    ? [`${activeFestival.festival.icon} ${activeFestival.festival.greetingEn} · ${activeFestival.festival.greetingMl}`, ...GREETING_WORDS]
    : GREETING_WORDS;

  // Rotate the Malayalam greeting; paused while tab hidden, and static
  // (first word) for reduced-motion users.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setGreetingIndex(i => (i + 1) % greetingWords.length);
    }, 3000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [greetingWords.length]);
  const [todayDate, setTodayDate] = useState("");
  const [showUpdateBubble, setShowUpdateBubble] = useState(false);
  useEffect(() => {
    let active = true;

    const checkForAppUpdates = async () => {
      try {
        const acceptedSha = localStorage.getItem("smart_akshaya_app_version") || "";
        const updateUrl = new URL("/api/app-updates", window.location.origin);
        if (acceptedSha) updateUrl.searchParams.set("since", acceptedSha);
        const response = await fetch(updateUrl.toString(), { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        if (!active || !data?.success || !data?.hasUpdate || !data?.latestSha) return;

        const savedVersion = localStorage.getItem("smart_akshaya_app_version") || "";
        if (savedVersion === data.latestSha) return;

        const messages = Array.isArray(data.updates)
          ? data.updates
              .map((item: any) => String(item?.message || "").trim())
              .filter(Boolean)
          : [];

        setUpdateVersion(String(data.version || data.latestSha.slice(0, 7)));
        setUpdateCommit(String(data.latestSha));
        setUpdateItems(messages.length ? messages : ["Akshaya PKP has received a new update."]);
        setShowUpdateBubble(true);
      } catch {
        // An unavailable release check must never affect normal dashboard use.
      }
    };

    void checkForAppUpdates();
    return () => { active = false; };
  }, []);

  const [updateVersion, setUpdateVersion] = useState("Checking...");
  const [updateCommit, setUpdateCommit] = useState("");
  const [updateItems, setUpdateItems] = useState<string[]>([]);

  // Pending credit summary shown in the credit-verification popup for the
  // currently logged-in staff/accountant.
  const [pendingCreditBills, setPendingCreditBills] = useState<any[]>([]);
  const [showAllCreditBills, setShowAllCreditBills] = useState(false);

  // Every tool opens as a standalone full page (no popup/modal).
  const [showServiceDirectory, setShowServiceDirectory] = useState(false);
  const [isCustomizing, setIsCustomizing] = useState(false);
  const draggedItemIndex = useRef<number | null>(null);
  const draggedOverItemIndex = useRef<number | null>(null);

  // Release details are discovered automatically from GitHub commits.
  const [isDocumentListOpen, setIsDocumentListOpen] = useState(false);
  const [documentSearch, setDocumentSearch] = useState("");
  const [selectedDocumentService, setSelectedDocumentService] = useState<(typeof SERVICE_CATALOG)[number] | null>(null);
  const [documentLanguage, setDocumentLanguage] = useState<"en" | "ml">("en");
  const [expandedDocumentService, setExpandedDocumentService] = useState<string | null>(null);
  const documentPrintRef = useRef<HTMLDivElement>(null);

  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);
  const notificationButtonRef = useRef<HTMLButtonElement>(null);
  const [notificationPopupPosition, setNotificationPopupPosition] = useState({ top: 0, left: 0 });

  const [isLatestEntryOpen, setIsLatestEntryOpen] = useState(false);
  const [latestEntry, setLatestEntry] = useState<LatestEntry | null>(null);
  const [latestEntryStaff, setLatestEntryStaff] = useState("ALL");
  const [latestEntryStaffList, setLatestEntryStaffList] = useState<string[]>([]);
  const [latestEntryLoading, setLatestEntryLoading] = useState(false);
  const latestEntryRef = useRef<HTMLDivElement>(null);
  const latestEntryButtonRef = useRef<HTMLButtonElement>(null);
  const [latestEntryPopupPosition, setLatestEntryPopupPosition] = useState({ top: 0, left: 0 });

  // Latest Billed Entry visibility follows the Feature Permissions page.
  // The two permissions are independent: Accountant Access controls Accountant/
  // Account Staff users, while Staff Access controls Staff users.
  const [latestEntryPermission, setLatestEntryPermission] = useState({
    accountantAccess: true,
    staffAccess: true,
  });

  const STATUS_QUICK_LINK: QuickLinkItem = {
    id: 12,
    name: "Status",
    url: "/status-center",
    bgColor: "from-blue-600 to-cyan-600",
    isInternal: true,
  };

  const [quickLinks, setQuickLinks] = useState<QuickLinkItem[]>([
    {
      id: 1,
      name: "SSLC Percentage",
      url: "/sslc-percentage",
      bgColor: "from-purple-500 to-purple-600",
      isInternal: true,
    },
    {
      id: "photo-studio",
      name: "Photo Studio",
      url: "/photo-studio",
      bgColor: "from-blue-600 to-teal-600",
      isInternal: true,
    },
    {
      id: 7,
      name: "Passport Size",
      url: "/passport-size",
      bgColor: "from-rose-500 to-pink-600",
      isInternal: true,
    },
    {
      id: 8,
      name: "Translator",
      url: "/translator",
      bgColor: "from-blue-600 to-cyan-600",
      isInternal: true,
    },
    {
      id: 9,
      name: "Converter Tool",
      url: "/converter",
      bgColor: "from-emerald-500 to-green-700",
      isInternal: true,
    },
    {
      id: 10,
      name: "Image To Text",
      url: "/image-to-text",
      bgColor: "from-orange-500 to-red-600",
      isInternal: true,
    },
    {
  id: 11,
  name: "Resume Builder",
  url: "/resume-builder",
  bgColor: "from-cyan-500 to-blue-600",
  isInternal: true,
},
    {
      id: "customer-forms",
      name: "Customer Forms",
      url: "/dashboard/customer-forms",
      bgColor: "from-violet-600 to-fuchsia-600",
      isInternal: true,
    },
    {
      id: "affidavit-form-writer",
      name: "Affidavit & Form Writer",
      url: "/affidavit-writer",
      bgColor: "from-sky-600 to-blue-700",
      isInternal: true,
    },
    {
      id: "application-writer",
      name: "Application Writer",
      url: "/application-writer",
      bgColor: "from-sky-500 to-violet-600",
      isInternal: true,
    },
    {
      id: "aadhaar-enrollment",
      name: "Aadhaar Enrollment",
      url: "/aadhaar-enrollment",
      bgColor: "from-orange-500 to-red-600",
      isInternal: true,
    },
    {
      id: "service-document-generator",
      name: "Service Document Generator",
      url: "/service-document-generator",
      bgColor: "from-cyan-500 to-blue-700",
      isInternal: true,
      addedOn: "2026-11-25",
    },
    {
      id: "aadhaar-name-change-check",
      name: "Aadhaar Name Check",
      url: "/aadhaar-name-check",
      bgColor: "from-blue-600 to-violet-700",
      isInternal: true,
      addedOn: "2026-11-25",
    },
    {
      id: "pdf-editor",
      name: "PDF Editor",
      url: "/pdf-editor",
      bgColor: "from-violet-600 to-fuchsia-600",
      isInternal: true,
    },
    {
      id: "document-auto-crop",
      name: "Document Auto Crop",
      url: "/document-auto-crop",
      bgColor: "from-indigo-600 to-fuchsia-600",
      isInternal: true,
    },
  ]);

  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [serviceDirectory, setServiceDirectory] = useState<ServiceItem[]>([]);

  const router = useRouter();

  useEffect(() => {
const loadDashboardData = () => {
  try {
    const savedWallets = localStorage.getItem("managedWallets");

    if (savedWallets) {
      const parsedWallets = JSON.parse(savedWallets);

      setWallets(
        parsedWallets.map((wallet: any) => ({
          ...wallet,
          openingBalance: Number(wallet.openingBalance || 0),
          currentBalance: Number(wallet.currentBalance || 0),
        }))
      );
    } else {
      setWallets([]);
    }
  } catch (err) {
    console.error("Wallet load failed:", err);
    setWallets([]);
  }
      const savedBills = localStorage.getItem("savedBills");
      if (savedBills) {
        try {
          const bills = JSON.parse(savedBills);
          setTodayEntriesCount(bills.length);
          setCompletedTodayCount(bills.length);
          const totalCash = bills.reduce(
            (acc: number, curr: any) =>
              acc + (Number(curr.totalAmount) || Number(curr.amount) || 0),
            0
          );
          setTotalCashCollection(totalCash);
        } catch (e) {}
      }

      const savedQuickLinksOrder = localStorage.getItem("dashboard_quick_links_order");
      let baseTools = quickLinks;
      if (savedQuickLinksOrder) {
        try {
          const parsedOrder = JSON.parse(savedQuickLinksOrder);
          if (Array.isArray(parsedOrder) && parsedOrder.length > 0) {
            // Preserve the user's saved order, but merge in any tools added
            // in a newer version so new dashboard cards never disappear.
            // Migrate older saved layouts: Crop & Resize + PSC Creator now open one Photo Studio.
            const normalizedOrder: any[] = [];
            let photoStudioAdded = false;
            // Every tool is now a standalone full-page route; rewrite
            // old saved popup/modal ids so staff layouts keep working.
            const FULL_PAGE_ROUTES: Record<string, string> = {
              "sslc-modal": "/sslc-percentage",
              "photo-studio-modal": "/photo-studio",
              "calculator-modal": "/calculator",
              "cash-counter-modal": "/cash-counter",
              "passport-size-modal": "/passport-size",
              "translator-modal": "/translator",
              "pdf-toolkit-modal": "/pdf-editor",
              "/pdf-tool": "/pdf-editor",
              "/tools/pdf-toolkit": "/pdf-editor",
              "converter-modal": "/converter",
              "image-to-text-modal": "/image-to-text",
              "resume-builder-modal": "/resume-builder",
              "income-affidavit-modal": "/dashboard/customer-forms",
              "/income-affidavit": "/dashboard/customer-forms",
              "/income-update": "/dashboard/customer-forms",
              "customer-forms-modal": "/dashboard/customer-forms",
              "service-document-generator-modal": "/service-document-generator",
              "aadhaar-name-check-modal": "/aadhaar-name-check",
              "status-center": "/status-center",
              "/tools/photo-studio": "/photo-studio",
              "/tools/passport-size": "/passport-size",
              "/tools/translator": "/translator",
              "/tools/image-to-text": "/image-to-text",
              "/tools/service-document-generator": "/service-document-generator",
              "/tools/aadhaar-name-change": "/aadhaar-name-check",
              "/tools/aadhaar-gazette": "/aadhaar-enrollment",
              "aadhaar-gazette-modal": "/aadhaar-enrollment",
              "/dashboard/pdf-editor": "/pdf-editor",
              "/dashboard/resume-builder": "/resume-builder",
            };
            const seenUrls = new Set<string>();
            for (const item of parsedOrder) {
              const legacyUrl = String(item?.url || "");
              const legacyName = String(item?.name || "").toLowerCase();
              const isRemovedQuickTool =
                item?.isInternal !== false &&
                (
                  legacyUrl === "calculator-modal" ||
                  legacyUrl === "cash-counter-modal" ||
                  legacyUrl === "/document-creator" ||
                  legacyUrl === "document-creator" ||
                  legacyName === "calculator" ||
                  legacyName === "cash counter" ||
                  legacyName === "document creator"
                );
              if (isRemovedQuickTool) continue;
              const isLegacyPhotoTool =
                legacyUrl === "crop-resize-modal" ||
                legacyUrl === "psc-modal" ||
                legacyName === "crop & resize" ||
                legacyName === "psc creator";
              if (isLegacyPhotoTool) {
                if (!photoStudioAdded && !seenUrls.has("/photo-studio")) {
                  normalizedOrder.push({
                    id: "photo-studio",
                    name: "Photo Studio",
                    url: "/photo-studio",
                    bgColor: "from-blue-600 to-teal-600",
                    isInternal: true,
                  });
                  seenUrls.add("/photo-studio");
                  photoStudioAdded = true;
                }
                continue;
              }
              // Saved-layout migration: every tool is a full-page route now.
              // Retired tiles repoint to their replacements (PDF Tool ->
              // PDF Editor, Income Affidavit/Update + old Customer Forms
              // modal -> Customer Forms, Aadhaar Gazette -> Enrollment),
              // and duplicates created by repointing are dropped.
              const pushMigrated = (name: string, url: string) => {
                if (seenUrls.has(url)) return;
                seenUrls.add(url);
                normalizedOrder.push({ ...item, name, url, isInternal: true });
              };
              if (legacyUrl === "customer-forms-modal" || legacyUrl === "/dashboard/customer-forms" || legacyName === "customer forms") {
                pushMigrated("Customer Forms", "/dashboard/customer-forms"); continue;
              }
              if (legacyUrl === "income-affidavit-modal" || legacyUrl === "/income-affidavit" || legacyUrl === "/income-update" || legacyName === "income affidavit" || legacyName === "income update") {
                pushMigrated("Customer Forms", "/dashboard/customer-forms"); continue;
              }
              if (legacyUrl === "pdf-toolkit-modal" || legacyUrl === "/pdf-tool" || legacyUrl === "/tools/pdf-toolkit" || legacyUrl === "/dashboard/pdf-editor" || legacyUrl === "/pdf-editor" || legacyName === "pdf tool" || legacyName === "pdf editor") {
                pushMigrated("PDF Editor", "/pdf-editor"); continue;
              }
              if (legacyUrl === "aadhaar-gazette-modal" || legacyUrl === "/tools/aadhaar-gazette" || legacyUrl === "/aadhaar-enrollment" || legacyName === "aadhaar gazette" || legacyName === "aadhaar enrollment") {
                pushMigrated("Aadhaar Enrollment", "/aadhaar-enrollment"); continue;
              }
              if (legacyUrl === "/dashboard/affidavit-writer" || legacyUrl === "/affidavit-writer" || legacyName === "affidavit & form writer") {
                pushMigrated("Affidavit & Form Writer", "/affidavit-writer"); continue;
              }
              if (legacyUrl === "/application-writer" || legacyName === "application writer") {
                pushMigrated("Application Writer", "/application-writer"); continue;
              }
              if (legacyUrl === "resume-builder-modal" || legacyUrl === "/dashboard/resume-builder" || legacyName === "resume builder") {
                pushMigrated("Resume Builder", "/resume-builder"); continue;
              }
              const legacyNameRoutes: Record<string, string> = {
                "sslc percentage": "/sslc-percentage",
                "percentage calculator": "/sslc-percentage",
                "photo studio": "/photo-studio",
                "passport size": "/passport-size",
                "translator": "/translator",
                "converter tool": "/converter",
                "image to text": "/image-to-text",
                "service document generator": "/service-document-generator",
                "aadhaar name check": "/aadhaar-name-check",
                "status": "/status-center",
              };
              const migratedUrl = FULL_PAGE_ROUTES[legacyUrl] || (item?.isInternal !== false ? legacyNameRoutes[legacyName] : undefined);
              const nextItem = migratedUrl ? { ...item, url: migratedUrl, isInternal: true } : item;
              const nextUrl = String(nextItem?.url || "");
              if (nextUrl.startsWith("/") && seenUrls.has(nextUrl)) continue;
              if (nextUrl) seenUrls.add(nextUrl);
              normalizedOrder.push(nextItem);
            }
            const savedKeys = new Set(
              normalizedOrder.map((item: any) => String(item?.url || item?.id || ""))
            );
            const savedIds = new Set(normalizedOrder.map((item: any) => String(item?.id || "")));
            const newlyAddedTools = quickLinks.filter(
              (item: any) => !savedKeys.has(String(item?.url || "")) && !savedIds.has(String(item?.id || ""))
            );
            baseTools = [...normalizedOrder, ...newlyAddedTools];
          }
        } catch (e) {}
      }

      // Keep the Status Center card available even when an older
      // saved dashboard layout does not contain it yet.
      if (!baseTools.some((item: any) => String(item?.url || "") === "/status-center")) {
        baseTools = [...baseTools, STATUS_QUICK_LINK];
      }

      const customHubLinks = localStorage.getItem("hub_quick_links");
      if (customHubLinks) {
        try {
          const parsedCustom = JSON.parse(customHubLinks);
          const formattedCustom = parsedCustom.map((item: any) => ({
            id: item.id || Date.now() + Math.random(),
            name: item.name || "External Tool",
            url: item.url || "#",
            bgColor: "from-indigo-500 to-violet-600",
            isInternal: false,
          }));
          setQuickLinks([...baseTools, ...formattedCustom]);
        } catch (e) {
          setQuickLinks(baseTools);
        }
      } else {
        setQuickLinks(baseTools);
      }

// REPLACE ONLY THIS BLOCK

let loadedServices: any[] = [];

const savedManagedServices = localStorage.getItem("managedServices");

if (savedManagedServices) {
  try {
    const parsedServices = JSON.parse(savedManagedServices);

    if (Array.isArray(parsedServices)) {
      loadedServices = parsedServices;
    }
  } catch (err) {
    console.error("Error loading managedServices:", err);
  }
}

const filteredWithUrls = loadedServices
  .filter(
    (service: any) =>
      service.portalUrl &&
      service.portalUrl.trim() !== ""
  )
  .map((service: any) => ({
    id: service.id,
    title: service.name,
    url: service.portalUrl,
    note: service.portalUrl.replace(/^https?:\/\//, ""),
  }));

setServiceDirectory(filteredWithUrls);
    };

    loadDashboardData();

    const updateDateTime = () => {
      const now = new Date();
      setTodayDate(
        now.toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" })
      );
    };

    updateDateTime();
    const timer = setInterval(updateDateTime, 1000);

    const storedUser = localStorage.getItem("loggedInUser");
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        setCurrentUser({
          username: parsed.username || "Admin User",
          role: parsed.role || "staff",
        });

        // Restore the credit-verification overview. Only pending credit
        // bills belonging to the logged-in user are shown. Different versions
        // of the billing data used different staff identity field names, so
        // compare all known identity fields without changing the stored data.
        try {          let savedCreditBills = JSON.parse(
            localStorage.getItem("smart_akshaya_bills") || "[]"
          );

          // Remove the three old demo credit bills from this browser and
          // the shared Supabase store so they do not return after refresh.
          const isOldDemoCreditBill = (bill: any) => {
            const name = String(bill?.customerName ?? "").trim().toLowerCase();
            const mobile = String(bill?.mobileNumber ?? "").replace(/\D/g, "");
            const owed = Number(bill?.owedAmount ?? 0);
            const staffValues = [
              bill?.staffName,
              bill?.staff,
              bill?.staffUsername,
              bill?.username,
              bill?.createdBy,
              bill?.employeeName,
            ]
              .map((value) =>
                typeof value === "object"
                  ? [
                      value?.username,
                      value?.name,
                      value?.fullName,
                      value?.displayName,
                      value?.staffName,
                    ]
                      .filter(Boolean)
                      .join(" ")
                  : String(value ?? "")
              )
              .join(" ")
              .trim()
              .toLowerCase();

            // Legacy demo credit records that were used while testing the
            // Sahla staff dashboard. These are removed once from both local
            // and shared storage; newly created real credits are untouched.
            const legacyDemo =
              name === "irfan" &&
              mobile === "8589868773" &&
              [50, 1700, 167].includes(owed);

            const screenshotDemo =
              name === "irfan" &&
              owed === 2150 &&
              staffValues.includes("sahla") &&
              (mobile === "8589868773" ||
                mobile === "8589888773" ||
                !mobile);

            return legacyDemo || screenshotDemo;
          };

          if (Array.isArray(savedCreditBills)) {
            const cleanedLocalCreditBills = savedCreditBills.filter(
              (bill: any) => !isOldDemoCreditBill(bill)
            );

            if (cleanedLocalCreditBills.length !== savedCreditBills.length) {
              savedCreditBills = cleanedLocalCreditBills;
              localStorage.setItem(
                "smart_akshaya_bills",
                JSON.stringify(cleanedLocalCreditBills)
              );
            }

            void (async () => {
              try {
                const { data: centralRow, error: centralReadError } = await supabase
                  .from("feature_permissions")
                  .select("permissions")
                  .eq("id", CENTRAL_STORAGE_ROW_ID)
                  .maybeSingle();

                const centralPermissions = centralRow?.permissions as any;
                const remoteBills = centralPermissions?.data?.smart_akshaya_bills;

                if (!centralReadError && Array.isArray(remoteBills)) {
                  const cleanedRemoteBills = remoteBills.filter(
                    (bill: any) => !isOldDemoCreditBill(bill)
                  );

                  if (cleanedRemoteBills.length !== remoteBills.length) {
                    await supabase
                      .from("feature_permissions")
                      .update({
                        permissions: {
                          ...centralPermissions,
                          data: {
                            ...(centralPermissions.data || {}),
                            smart_akshaya_bills: cleanedRemoteBills,
                          },
                        },
                        updated_at: new Date().toISOString(),
                      })
                      .eq("id", CENTRAL_STORAGE_ROW_ID);
                  }
                }
              } catch (cleanupError) {
                console.warn("Demo credit cleanup could not update shared storage:", cleanupError);
              }
            })();
          }

          const normalizeStaffValue = (value: unknown) =>
            String(value ?? "")
              .trim()
              .replace(/\\s+/g, " ")
              .toLowerCase();

          const isAdminUser = String(parsed.role || "").trim().toLowerCase() === "admin";
          const loggedInUserValues = [
            parsed.username,
            parsed.name,
            parsed.fullName,
            parsed.displayName,
            parsed.staffName,
          ].map(normalizeStaffValue).filter(Boolean);

          if (Array.isArray(savedCreditBills)) {
            const outstandingCredits = savedCreditBills
              .filter((bill: any) => Number(bill?.owedAmount || 0) > 0)
              .filter((bill: any) => {
                if (isAdminUser) return true;
                const billStaffValues = [
                  bill?.staffName, bill?.staff, bill?.staffUsername,
                  bill?.username, bill?.createdBy, bill?.employeeName,
                ].flatMap((value) => {
                  if (value && typeof value === "object") {
                    return [value.username, value.name, value.fullName, value.displayName, value.staffName]
                      .map(normalizeStaffValue).filter(Boolean);
                  }
                  return [normalizeStaffValue(value)].filter(Boolean);
                });
                return billStaffValues.some((billStaff: string) => loggedInUserValues.includes(billStaff));
              })
              .sort((a: any, b: any) => {
                const aTime = new Date(a?.dateTime || a?.date || a?.createdAt || 0).getTime();
                const bTime = new Date(b?.dateTime || b?.date || b?.createdAt || 0).getTime();
                return Number.isFinite(aTime) && Number.isFinite(bTime) ? bTime - aTime : 0;
              });

            setPendingCreditBills(outstandingCredits);
            setShowAllCreditBills(false);
            setCreditVerifyMessage("");
            // Show the popup only when this account has outstanding credits
            // that have not yet been verified. Admin sees all staff credits.
            if (outstandingCredits.some((bill: any) => bill?.creditVerified !== true)) {
              setShowCreditVerificationPopup(true);
            } else {
              setShowCreditVerificationPopup(false);
            }
          } else {
            setPendingCreditBills([]);
            setShowCreditVerificationPopup(false);
          }
        } catch {
          setPendingCreditBills([]);
        }

        // Attendance is handled by the office QR flow; dashboard popup is for credit verification only.

        const savedAnnouncements = localStorage.getItem("hub_announcements");
        if (savedAnnouncements) {
          const parsedAnnouncements = JSON.parse(savedAnnouncements);
          const username = parsed.username || "Admin User";
          const hiddenKey = `hidden_notifications_${username}`;
          const hiddenIds = JSON.parse(localStorage.getItem(hiddenKey) || "[]");
          const filtered = parsedAnnouncements.filter((item: any) => {
            if (hiddenIds.includes(item.id)) return false;
            if (item.targetAll) return true;
            return item.selectedStaff?.includes(username);
          });
          setAnnouncements(filtered);
        }
      } catch (err) {}
    }

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;

      if (notificationRef.current && !notificationRef.current.contains(target)) {
        setIsNotificationsOpen(false);
      }

      if (latestEntryRef.current && !latestEntryRef.current.contains(target)) {
        const insideLatestPopup = (target as HTMLElement)?.closest?.("[data-latest-entry-popup]");
        if (!insideLatestPopup) setIsLatestEntryOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
  if (!isNotificationsOpen) return;

  const updateNotificationPopupPosition = () => {
    const button = notificationButtonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const popupWidth = Math.min(384, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.right - popupWidth, window.innerWidth - popupWidth - 12));
    setNotificationPopupPosition({ top: rect.bottom + 8, left });
  };

  updateNotificationPopupPosition();
  window.addEventListener("resize", updateNotificationPopupPosition);
  window.addEventListener("scroll", updateNotificationPopupPosition, true);
  return () => {
    window.removeEventListener("resize", updateNotificationPopupPosition);
    window.removeEventListener("scroll", updateNotificationPopupPosition, true);
  };
  }, [isNotificationsOpen]);

  useEffect(() => {
  if (!isLatestEntryOpen) return;


    const updateLatestEntryPopupPosition = () => {
      const button = latestEntryButtonRef.current;
      if (!button) return;

      const rect = button.getBoundingClientRect();
      const popupWidth = Math.min(416, window.innerWidth - 24);
      const sidePadding = 12;

      const left = Math.max(sidePadding, Math.min(rect.right - popupWidth, window.innerWidth - popupWidth - sidePadding));

      // Keep the popup clearly below the topbar so the trigger icon remains visible.
      const top = rect.bottom + 14;
      setLatestEntryPopupPosition({ top, left });
    };

    const frame = window.requestAnimationFrame(updateLatestEntryPopupPosition);
    window.addEventListener("resize", updateLatestEntryPopupPosition);
    window.addEventListener("scroll", updateLatestEntryPopupPosition, true);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updateLatestEntryPopupPosition);
      window.removeEventListener("scroll", updateLatestEntryPopupPosition, true);
    };
  }, [isLatestEntryOpen]);

  const refreshLatestEntry = async (requestedStaff = latestEntryStaff) => {
    setLatestEntryLoading(true);

    try {
      const localPerformance = readLocalArray("performanceRecords");
      const localServices = readLocalArray("serviceEntries");
      const localDeleted = new Set(readLocalArray("deletedBillIds").map(String));

      let remoteStore: Record<string, any[]> | null = null;
      try {
        remoteStore = await loadCentralDashboardStore();
      } catch {
        remoteStore = null;
      }

      const performanceRecords = parseArray(remoteStore?.performanceRecords).length
        ? parseArray(remoteStore?.performanceRecords)
        : localPerformance;

      const serviceEntries = parseArray(remoteStore?.serviceEntries).length
        ? parseArray(remoteStore?.serviceEntries)
        : localServices;

      const mergedPerformance = new Map<string, any>();

      [...performanceRecords, ...localPerformance].forEach((record: any, index: number) => {
        if (!record || typeof record !== "object") return;

        const key = String(
          record.billId ||
          record.id ||
          `${record.staffName || "staff"}-${record.timestamp || record.date || index}`
        );

        if (!mergedPerformance.has(key)) {
          mergedPerformance.set(key, record);
        }
      });

      const mergedServices = new Map<string, any>();
      [...serviceEntries, ...localServices].forEach((entry: any, index: number) => {
        if (!entry || typeof entry !== "object") return;

        const key = String(
          entry.id ||
          `${entry.billId || "bill"}-${entry.serviceName || entry.service || "service"}-${index}`
        );

        if (!mergedServices.has(key)) {
          mergedServices.set(key, entry);
        }
      });

      const allServices = Array.from(mergedServices.values());

      const staffNames = Array.from(
        new Set(
          Array.from(mergedPerformance.values())
            .map((record: any) => String(record.staffName || record.staff || "").trim())
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b));

      setLatestEntryStaffList(staffNames);

      const candidates = Array.from(mergedPerformance.values())
        .filter((record: any) => {
          const billKey = String(record.billId || record.id || "").trim();
          if (billKey && localDeleted.has(billKey)) return false;

          const staffName = String(record.staffName || record.staff || "").trim();
          return requestedStaff === "ALL" || staffName === requestedStaff;
        })
        .sort((a: any, b: any) => {
          const aTime = new Date(a.timestamp || a.createdAt || a.dateTime || a.date || 0).getTime();
          const bTime = new Date(b.timestamp || b.createdAt || b.dateTime || b.date || 0).getTime();
          return bTime - aTime;
        });

      const latest = candidates[0];

      if (!latest) {
        setLatestEntry(null);
        return;
      }

      const billId = String(latest.billId || latest.id || "").trim();

      const billServices = allServices.filter(
        (entry: any) =>
          String(entry.billId || entry.billID || entry.invoiceId || "").trim() === billId
      );

      const uniqueServiceNames = Array.from(
        new Set(
          billServices
            .map((entry: any) => String(entry.serviceName || entry.service || entry.name || "").trim())
            .filter(Boolean)
        )
      );

      const serviceName =
        uniqueServiceNames.length > 0
          ? uniqueServiceNames.join(" + ")
          : String(latest.serviceName || latest.service || "Service");

      const calculatedServiceTotal = billServices.reduce(
        (sum: number, entry: any) =>
          sum + (Number(entry.totalAmount) || Number(entry.total) || 0),
        0
      );

      setLatestEntry({
        billId,
        staffName: String(latest.staffName || latest.staff || "Admin"),
        customerName: String(latest.customerName || latest.name || "Walk-in"),
        phone: String(latest.phone || latest.customerPhone || latest.mobile || "-"),
        serviceName,
        totalAmount: Number(latest.totalAmount) || calculatedServiceTotal || 0,
        totalPaid: Number(latest.totalPaid ?? latest.paidAmount ?? latest.receivedAmount) || 0,
        balance: Number(latest.balance ?? latest.owedAmount ?? latest.pendingAmount) || 0,
        dateTime: String(latest.dateTime || latest.date || latest.timestamp || "-"),
        timestamp: String(latest.timestamp || latest.createdAt || latest.dateTime || latest.date || ""),
      });
    } catch (error) {
      console.error("Failed to load latest billed entry:", error);
      setLatestEntry(null);
    } finally {
      setLatestEntryLoading(false);
    }
  };

  const handleLatestEntryToggle = async () => {
    const nextOpen = !isLatestEntryOpen;
    setIsLatestEntryOpen(nextOpen);

    if (nextOpen) {
      await refreshLatestEntry("ALL");
    }
  };

  const handleLatestEntryStaffChange = async (staff: string) => {
    setLatestEntryStaff(staff);
    await refreshLatestEntry(staff);
  };

  const handleClearAllNotifications = () => {
    const username = currentUser.username;
    const hiddenKey = `hidden_notifications_${username}`;
    const hiddenIds = announcements.map((item) => item.id);
    localStorage.setItem(hiddenKey, JSON.stringify(hiddenIds));
    setAnnouncements([]);
  };

  const handleDragSort = () => {
    if (draggedItemIndex.current !== null && draggedOverItemIndex.current !== null) {
      const newQuickLinks = [...quickLinks];
      const draggedItemContent = newQuickLinks[draggedItemIndex.current];
      newQuickLinks.splice(draggedItemIndex.current, 1);
      newQuickLinks.splice(draggedOverItemIndex.current, 0, draggedItemContent);
      draggedItemIndex.current = null;
      draggedOverItemIndex.current = null;
      setQuickLinks(newQuickLinks);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const loadLatestEntryPermission = async () => {
      try {
        const { data, error } = await supabase
          .from("feature_permissions")
          .select("permissions")
          .eq("id", 1)
          .maybeSingle();

        if (error || !data?.permissions || cancelled) return;

        const permissions = Array.isArray(data.permissions)
          ? data.permissions
          : [];

        const latestPermission = permissions.find(
          (item: any) =>
            item?.featureName === "Latest Billed Entry" ||
            String(item?.id) === "17"
        );

        if (latestPermission) {
          setLatestEntryPermission({
            accountantAccess: latestPermission.accountantAccess !== false,
            staffAccess: latestPermission.staffAccess !== false,
          });
        }
      } catch {
        // Keep the existing default access if permissions cannot be read.
      }
    };

    loadLatestEntryPermission();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveLayout = () => {
    localStorage.setItem("dashboard_quick_links_order", JSON.stringify(quickLinks));
    setIsCustomizing(false);
  };

  const netWalletBalance = wallets.reduce((acc, curr) => acc + curr.currentBalance, 0);
  const isAdmin = currentUser.role.toLowerCase().trim() === "admin";
  const normalizedRole = currentUser.role.toLowerCase().trim();
  const isAccountantRole =
    normalizedRole === "accountant" ||
    normalizedRole === "account" ||
    normalizedRole === "accounts" ||
    normalizedRole === "account staff" ||
    normalizedRole === "accounts staff" ||
    normalizedRole.includes("accountant") ||
    normalizedRole.includes("account staff") ||
    normalizedRole.includes("accounts staff");

  // Keep the Latest Billed Entry trigger visible in the dashboard header.
  // Its popup/data loading remains unchanged.
  const canViewLatestEntry = true;

  const displayRoleTitle = isAdmin ? "Admin User" : `${currentUser.username} User`;

  const filteredServices = serviceDirectory.filter(
    (s) =>
      (s.title && s.title.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (s.note && s.note.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const verifyTodaysCredits = async () => {
    const identity = (item: any) => String(item?.id || item?.billNumber || [item?.customerName, item?.mobileNumber, item?.date, item?.staffName].join('|'));
    const creditIdsToVerify = new Set(pendingCreditBills.map(identity));
    const verifiedAt = new Date().toISOString();
    try {
      const { data: centralRow, error: readError } = await supabase.from('feature_permissions').select('permissions').eq('id', CENTRAL_STORAGE_ROW_ID).maybeSingle();
      if (readError) throw readError;
      const centralPermissions = (centralRow?.permissions || {}) as any;
      const remoteBills = centralPermissions?.data?.smart_akshaya_bills;
      if (Array.isArray(remoteBills)) {
        const updatedRemoteBills = remoteBills.map((item: any) => creditIdsToVerify.has(identity(item)) ? { ...item, creditVerified: true, creditVerifiedAt: verifiedAt, creditVerifiedBy: currentUser.username } : item);
        const { error: writeError } = await supabase.from('feature_permissions').update({ permissions: { ...centralPermissions, data: { ...(centralPermissions.data || {}), smart_akshaya_bills: updatedRemoteBills } }, updated_at: verifiedAt }).eq('id', CENTRAL_STORAGE_ROW_ID);
        if (writeError) throw writeError;
      }
      const localBills = JSON.parse(localStorage.getItem('smart_akshaya_bills') || '[]');
      if (Array.isArray(localBills)) {
        const updatedLocalBills = localBills.map((item: any) => creditIdsToVerify.has(identity(item)) ? { ...item, creditVerified: true, creditVerifiedAt: verifiedAt, creditVerifiedBy: currentUser.username } : item);
        localStorage.setItem('smart_akshaya_bills', JSON.stringify(updatedLocalBills));
      }
      setPendingCreditBills((items) => items.map((item: any) => ({ ...item, creditVerified: true, creditVerifiedAt: verifiedAt, creditVerifiedBy: currentUser.username })));
      setCreditVerifyMessage('');
    } catch (error) {
      console.error('Credit verification could not be saved:', error);
      setCreditVerifyMessage('Verification could not be saved. Please try again.');
    }
  };
  const areStaffCreditsVerified = pendingCreditBills.length > 0 && pendingCreditBills.every((bill: any) => bill?.creditVerified === true);
  return (
    <div className={`${styles.root} relative min-h-full overflow-x-hidden bg-transparent p-2 sm:p-3 lg:p-4 xl:p-5`}>
      {showCreditVerificationPopup && pendingCreditBills.length > 0 && (
        <div className='fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-md'>
          <section role='dialog' aria-modal='true' aria-labelledby='staff-credit-title' className='premium-enter relative w-full max-w-md overflow-hidden rounded-[26px] border border-white/80 bg-white/95 shadow-[0_30px_80px_rgba(15,23,42,0.32)]'>
            <header className='relative bg-gradient-to-br from-indigo-600 via-teal-600 to-amber-500 px-5 py-5 pr-14 text-white'>
              <button type='button' aria-label='Close credit verification' title='Close' onClick={() => setShowCreditVerificationPopup(false)} className='absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/15 text-xl font-bold text-white transition hover:bg-white/25'>×</button>
              <p className='text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/75'>{String(currentUser.role).toLowerCase() === 'admin' ? 'All Staff Credit Summary' : 'Staff Credit Summary'}</p>
              <h2 id='staff-credit-title' className='mt-1 text-xl font-black tracking-tight'>{String(currentUser.role).toLowerCase() === 'admin' ? 'All Staff Credit List' : 'Your Credit List'}</h2>
              <p className='mt-1 text-xs font-medium text-white/85'>{String(currentUser.role).toLowerCase() === 'admin' ? 'All staff' : currentUser.username} · {pendingCreditBills.length} pending credit bill{pendingCreditBills.length === 1 ? '' : 's'}</p>
            </header>
            <div className='max-h-[58vh] space-y-3 overflow-y-auto p-4 sm:p-5'>
              {pendingCreditBills.slice(0, showAllCreditBills ? pendingCreditBills.length : 3).map((bill: any, index: number) => {
                const billKey = String(bill?.id || bill?.billNumber || [bill?.customerName, bill?.mobileNumber, bill?.date, index].join('|'));
                return (
                  <article key={billKey} className='rounded-2xl border border-slate-200 bg-white p-4 shadow-sm'>
                    <div className='flex items-start justify-between gap-3'>
                      <div className='min-w-0'>
                        <h3 className='truncate text-sm font-black text-slate-800'>{bill?.customerName || 'Customer'}</h3>
                        <p className='mt-1 text-xs text-slate-500'>{bill?.mobileNumber || bill?.customerPhone || 'No mobile number'}</p>
                        {bill?.billNumber && <p className='mt-1 text-[11px] text-slate-400'>Bill: {bill.billNumber}</p>}
                      </div>
                      <p className='shrink-0 text-base font-black text-rose-600'>₹{Number(bill?.owedAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                    </div>
                    <p className='mt-2 border-t border-slate-100 pt-2 text-[11px] font-semibold text-slate-500'>{bill?.date || 'Today'}</p>
                  </article>
                );
              })}
              {pendingCreditBills.length > 3 && (
                <button
                  type='button'
                  onClick={() => setShowAllCreditBills((value) => !value)}
                  aria-expanded={showAllCreditBills}
                  className='mx-auto flex items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-50'
                >
                  {showAllCreditBills ? 'Show less' : `Show all ${pendingCreditBills.length} credits`}
                  <span aria-hidden='true' className='text-base leading-none'>{showAllCreditBills ? '⌃' : '⌄'}</span>
                </button>
              )}
              {creditVerifyMessage && <p role='status' className='rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800'>{creditVerifyMessage}</p>}
              <div className='pt-1'>
                {areStaffCreditsVerified ? (
                  <div role='status' className='flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm font-black text-emerald-700'><CheckCircle2 size={22} className='text-emerald-600' /> Credit Verified</div>
                ) : (
                  <button type='button' onClick={() => void verifyTodaysCredits()} className='flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-teal-600 to-emerald-600 px-5 py-4 text-sm font-black text-white shadow-[0_12px_28px_rgba(13,148,136,0.25)] transition hover:-translate-y-0.5'>Verify All Credits</button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
      {showUpdateBubble && typeof document !== "undefined" && createPortal((
        <div role="dialog" aria-label="New update available" className="premium-enter pointer-events-auto fixed bottom-6 right-6 z-[2147483000] w-[18rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[22px] border border-white/70 bg-white/95 shadow-[0_24px_60px_rgba(15,23,42,0.32)] backdrop-blur-xl">
          <div className="flex items-center gap-3 bg-gradient-to-br from-indigo-600 via-teal-600 to-amber-500 px-4 py-4 text-white">
            <div className="premium-tilt flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
              <Rocket size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="flex items-center gap-1 text-sm font-black">
                New Update Available <Sparkles size={13} className="text-amber-200" />
              </h3>
              <p className="text-[10px] font-medium text-indigo-50/90">Version {updateVersion}</p>
            </div>
          </div>

          <div className="p-4">
            <p className="mb-2 text-[9px] font-black uppercase tracking-[0.14em] text-slate-400">What&apos;s new</p>
            <ul className="mb-4 space-y-1.5">
              {updateItems.map((item, index) => (
                <li key={`${index}-${item}`} className="flex items-start gap-2 text-[11px] leading-4 text-slate-600">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-teal-600" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <button
              onClick={() => {
                localStorage.setItem("smart_akshaya_app_version", updateCommit);
                setShowUpdateBubble(false);
                window.location.reload();
              }}
              className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-teal-600 py-2.5 text-xs font-black text-white shadow-md transition hover:-translate-y-0.5 hover:shadow-lg"
            >
              Update Now
            </button>
          </div>
        </div>
      ), document.body)}

      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className={`${styles.orb} absolute -left-24 -top-24 h-80 w-80 rounded-full bg-fuchsia-500/15 blur-3xl`} />
        <div className={`${styles.orb} ${styles.orbTwo} absolute right-0 top-1/4 h-96 w-96 rounded-full bg-violet-500/15 blur-3xl`} />
        <div className={`${styles.orb} ${styles.orbThree} absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-amber-400/15 blur-3xl`} />
      </div>

      <div className="dashboard-page-frame relative z-[100] isolate mx-auto w-full max-w-[1600px] space-y-2.5 pb-5">
        <div className={`${styles.topbar} ${styles.rise} relative flex items-center justify-between px-4 py-2 mb-0`}>
          <div className="flex items-center gap-3">
            <span className={styles.brandChip} aria-hidden="true">
              <img src="/akshaya-pookiparamb-logo-violet.svg" alt="" />
            </span>
            <div>
              <h2 className={`${styles.gradientTitle} text-lg font-black leading-tight`}>Dashboard</h2>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">AKSHAYA POOKIPARAMB</p>
            </div>
          </div>

          <div className="flex items-center gap-2" style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0, position: "relative", zIndex: 50, visibility: "visible", opacity: 1 }}>
            <div className="relative" ref={notificationRef}>
              <button
                type="button"
                ref={notificationButtonRef}
                onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
                className={`${styles.iconButton} relative shrink-0`}
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell size={19} aria-hidden="true" />
                {announcements.length > 0 && (
                  <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-rose-500 rounded-full ring-2 ring-white"></span>
                )}
              </button>

            {isNotificationsOpen && typeof document !== "undefined" &&
              createPortal(
              <div
                className="fixed z-[2147483647] w-[min(24rem,calc(100vw-1.5rem))] max-h-[calc(100vh-1.5rem)] overflow-y-auto overflow-x-hidden bg-white rounded-2xl shadow-[0_18px_45px_rgba(15,23,42,0.18)] border border-slate-100 animate-in fade-in slide-in-from-top-2"
                style={{ top: notificationPopupPosition.top, left: notificationPopupPosition.left }}
                onMouseDown={(event) => event.stopPropagation()}
              >
                <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-white">
                  <div>
                    <h4 className="font-bold text-slate-800 text-sm">Notifications</h4>
                    <p className="text-xs text-slate-500">{announcements.length} unread message(s)</p>
                  </div>
                  {announcements.length > 0 && (
                    <button
                      onClick={handleClearAllNotifications}
                      className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 flex items-center gap-1 bg-emerald-50 px-2.5 py-1 rounded-md transition"
                    >
                      Clear All
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-50">
                  {announcements.length === 0 ? (                    <div className="p-8 text-center text-slate-400 text-sm">No new notifications.</div>
                  ) : (
                    announcements.map((item) => (
                      <div key={item.id} className="p-4 hover:bg-slate-50/80 transition flex items-start gap-3 relative">
                        <span className="absolute top-4 left-3 w-2 h-2 bg-emerald-500 rounded-full mt-1"></span>
                        <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl shrink-0 ml-2">
                          <Megaphone size={18} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-baseline">
                            <p className="text-sm font-bold text-slate-800 truncate">{item.title}</p>
                            <span className="text-[10px] text-slate-400 shrink-0">{item.date}</span>
                          </div>
                          {item.subtitle && <p className="text-xs font-semibold text-slate-600 mt-0.5">{item.subtitle}</p>}
                          <p className="text-xs text-slate-500 mt-1">{item.content}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>,
              document.body
            )}
            </div>

            {canViewLatestEntry && (
            <div className="relative z-[20]" ref={latestEntryRef}>
              <button
                type="button"
                ref={latestEntryButtonRef}
                onClick={handleLatestEntryToggle}
                className={`${styles.primaryIconButton} relative shrink-0 ${isLatestEntryOpen ? "ring-2 ring-amber-300" : ""}`}
                aria-label="Latest billed entry"
                title="Latest billed entry"
              >
                <FileText size={20} strokeWidth={2.5} aria-hidden="true" style={{ color: "#ffffff", stroke: "#ffffff" }} />
              </button>
            </div>
            )}
            <button type="button" onClick={() => { setIsDocumentListOpen(true); setSelectedDocumentService(null); setDocumentSearch(""); }} className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-white text-sky-700 shadow-sm hover:bg-sky-50" aria-label="Website document list" title="Website Document List"><Globe size={19} /></button>
          </div>
        </div>
        {isDocumentListOpen && typeof document !== "undefined" && createPortal(
          <div className="fixed inset-0 z-[2147483000] flex items-center justify-center bg-slate-950/45 p-3" onMouseDown={(event) => { if (event.target === event.currentTarget) { setIsDocumentListOpen(false); setExpandedDocumentService(null); } }}>
            <section className="w-full max-w-lg max-h-[82vh] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
              <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <div><h3 className="text-sm font-extrabold text-slate-800">Website Services</h3><p className="mt-0.5 text-[11px] text-slate-500">Select a service to view required documents.</p></div>
                <div className="flex items-center gap-2">
                  <div className="flex rounded-full border border-slate-200 bg-slate-50 p-0.5">
                    <button type="button" onClick={() => setDocumentLanguage("en")} className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${documentLanguage==="en"?"bg-emerald-600 text-white":"text-slate-500"}`}>EN</button>
                    <button type="button" onClick={() => setDocumentLanguage("ml")} className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${documentLanguage==="ml"?"bg-emerald-600 text-white":"text-slate-500"}`}>ML</button>
                  </div>
                  <button type="button" onClick={() => {setIsDocumentListOpen(false);setExpandedDocumentService(null);}} className="rounded-lg px-2 py-1 text-lg text-slate-400 hover:bg-slate-100" aria-label="Close">×</button>
                </div>
              </header>
              <div className="p-3">
                <input value={documentSearch} onChange={(event) => setDocumentSearch(event.target.value)} placeholder="Search services..." className="mb-2 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-800 outline-none focus:border-emerald-400" autoFocus />
                <div className="max-h-[64vh] overflow-y-auto rounded-xl border border-slate-100">
                  {SERVICE_CATALOG.filter((service) => (service.name + " " + service.ml).toLowerCase().includes(documentSearch.toLowerCase())).map((service) => {
                    const expanded=expandedDocumentService===service.name;
                    const normalizeServiceName=(value:string)=>value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"").trim();
                    const serviceKey=normalizeServiceName(service.name);
                    const matched=serviceDirectory.find((item)=>normalizeServiceName(item.title||item.name||item.serviceName||"")===serviceKey);
                    const rawServiceUrl=matched?.url||matched?.webUrl||matched?.link;
                    const serviceUrl=rawServiceUrl && (rawServiceUrl.trim().toLowerCase().startsWith("https://") || rawServiceUrl.trim().toLowerCase().startsWith("http://")) ? rawServiceUrl.trim() : undefined;
                    const title=documentLanguage==="ml"?service.ml:service.name;
                    const docs=service.docs.map((item,index)=>({label:documentLanguage==="ml"?item.ml:item.en,index:index+1}));
                    return <article key={service.name} className="border-b border-slate-100 last:border-b-0">
                      <div role="button" tabIndex={0} onClick={() => setExpandedDocumentService(expanded?null:service.name)} onKeyDown={(event) => { if(event.key==="Enter"||event.key===" "){event.preventDefault();setExpandedDocumentService(expanded?null:service.name);} }} aria-expanded={expanded} className="flex min-h-12 cursor-pointer items-center gap-2 px-3 py-2 hover:bg-emerald-50/60">
                        <div className="min-w-0 flex-1 py-1 text-left">
                          {serviceUrl ? <a href={serviceUrl} target="_self" rel="noopener noreferrer" onClick={(event)=>event.stopPropagation()} className="block truncate text-xs font-extrabold text-slate-800 hover:text-emerald-700 hover:underline">{title}</a> : <span className="block truncate text-xs font-extrabold text-slate-800">{title}</span>}
                          <span className="mt-0.5 block truncate text-[10px] text-slate-400">{documentLanguage==="ml"?service.name:service.ml}</span>
                        </div>
                        {serviceUrl ? <a href={serviceUrl} target="_self" rel="noopener noreferrer" onClick={(event)=>event.stopPropagation()} title="Open service website" className="shrink-0 rounded-md p-2 text-emerald-700 hover:bg-emerald-50"><ExternalLink size={15}/></a> : null}
                      </div>
                      {expanded && <div className="border-t border-emerald-100 bg-white px-3 pb-3 pt-2">
                        <div className="cursor-pointer rounded-lg px-1 py-1" onClick={() => setExpandedDocumentService(null)} title="Click to hide documents">
                          <h4 className="text-sm font-extrabold uppercase text-emerald-700">{title}</h4>
                        </div>
                        <ol className="mt-2 space-y-1.5">
                          {docs.map((doc)=><li key={doc.index} className="flex gap-2 rounded-md px-1 py-1 text-xs text-slate-700"><span className="font-bold text-emerald-700">{doc.index}.</span><span className="font-medium">{doc.label}</span></li>)}
                        </ol>
                        {!docs.length && <p className="mt-2 text-xs text-slate-500">{documentLanguage==="ml"?"രേഖകളുടെ വിവരങ്ങൾക്ക് സെന്ററുമായി ബന്ധപ്പെടുക.":"Please contact the service centre for document requirements."}</p>}
                        <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-3">
                          <button type="button" onClick={() => { const titleText=service.name; const docRows=service.docs.map((d,i)=>`<tr><td>${i+1}</td><td>${documentLanguage==="ml"?d.ml:d.en}</td></tr>`).join(""); const pageTitle=documentLanguage==="ml"?service.ml:service.name; const w=window.open("","_blank"); if(!w){alert("Please allow pop-ups to print.");return;} w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Document List</title><style>@page{size:A4;margin:15mm}body{font-family:Arial,'Noto Sans Malayalam',sans-serif;color:#18345b}.head{text-align:center;border-bottom:2px solid #168f75;padding-bottom:12px}.head img{height:60px;object-fit:contain}.head h1{color:#087c67;margin:4px 0}.head p{margin:4px;font-size:12px}h2{text-align:center;color:#087c67;font-size:18px;margin-top:22px}table{width:100%;border-collapse:collapse;margin-top:15px}td,th{border:1px solid #777;padding:9px;text-align:left}th{background:#e8f5f1}</style></head><body><div class="head"><img src="/akshaya-logo.png"><h1>Akshaya e Centre</h1><b>POOKIPARAMB</b><p>POOKIPARAMB, MALAPPURAM<br>9037296582 | 9447906582</p></div><h2>${pageTitle}</h2><table><thead><tr><th style="width:45px">#</th><th>Documents Required</th></tr></thead><tbody>${docRows}</tbody></table></body></html>`);w.document.close();w.focus();window.setTimeout(()=>w.print(),500); }} className="rounded-lg bg-indigo-600 px-3 py-2 text-[11px] font-bold text-white">Print A4</button>
                          <button type="button" onClick={async () => { try { const titleText=documentLanguage==="ml"?service.ml:service.name; const node=document.getElementById("akshaya-document-share-card"); if(!node) return; const titleNode=node.querySelector("[data-share-title]"); if(titleNode) titleNode.textContent=titleText; const listNode=node.querySelector("[data-share-documents]"); if(listNode) listNode.innerHTML=service.docs.map((d,i)=>`<div style="display:flex;gap:12px;padding:10px 0;border-bottom:1px solid #dbeafe"><b style="color:#087c67">${i+1}.</b><span>${(documentLanguage==="ml"?d.ml:d.en).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]||c))}</span></div>`).join(""); const dataUrl=await toPng(node,{pixelRatio:2,backgroundColor:"#fff",cacheBust:true}); const blob=await fetch(dataUrl).then(r=>r.blob()); if(!navigator.clipboard?.write||typeof ClipboardItem==="undefined") throw new Error("Image clipboard unavailable"); await navigator.clipboard.write([new ClipboardItem({"image/png":blob})]); alert("Akshaya document list image copied. Open WhatsApp and paste it."); } catch(error) { console.error(error); alert("Image copy failed. Please allow clipboard permission and try again."); } }} className="rounded-lg bg-emerald-600 px-3 py-2 text-[11px] font-bold text-white">WhatsApp</button>
                        </div>
                      </div>}
                    </article>;
                  })}
                </div>
              </div>
              <div id="akshaya-document-share-card" style={{position:"fixed",left:"-12000px",top:0,width:"720px",padding:"36px",background:"#ffffff",color:"#18345b",fontFamily:"Arial,'Noto Sans Malayalam',sans-serif",zIndex:-1}}>
                <div style={{display:"flex",alignItems:"center",gap:"20px",borderBottom:"3px solid #168f75",paddingBottom:"18px"}}>
                  <img src="/akshaya-logo.png" alt="" style={{width:"88px",height:"88px",objectFit:"contain"}}/>
                  <div style={{flex:1,textAlign:"center"}}><div style={{fontSize:"30px",fontWeight:900,color:"#087c67"}}>Akshaya e Centre</div><div style={{fontSize:"20px",fontWeight:800}}>POOKIPARAMB</div><div style={{fontSize:"15px"}}>POOKIPARAMB, MALAPPURAM</div><div style={{fontSize:"15px",fontWeight:700}}>9037296582 | 9447906582</div></div>
                </div>
                <h2 data-share-title style={{fontSize:"24px",fontWeight:900,color:"#087c67",textAlign:"center",margin:"26px 0"}}></h2>
                <div style={{fontSize:"18px",fontWeight:800,marginBottom:"10px"}}>DOCUMENTS REQUIRED</div>
                <div data-share-documents style={{fontSize:"19px"}}></div>
              </div>
            </section>
          </div>, document.body
        )}

        <div className={`${styles.welcome} ${styles.rise} relative overflow-hidden px-5 py-4 text-white sm:px-6 sm:py-5`} style={{ "--delay": "70ms" } as React.CSSProperties}>
          <span className={styles.heroRing} aria-hidden="true" />
          <span className={`${styles.heroOrb} ${styles.heroOrbA}`} aria-hidden="true" />
          <span className={`${styles.heroOrb} ${styles.heroOrbB}`} aria-hidden="true" />
          <span className={`${styles.heroOrb} ${styles.heroOrbC}`} aria-hidden="true" />
          <HairlineLines />
          <FestivalGarland active={activeFestival} small />
          <FestivalConfetti active={activeFestival} surface="dashboard" delayMs={700} />
          <InteractiveFestivalParticles state={festivalState} surface="dashboard" />
          <FestivalThemeToggle />
          <AnimationToggle state={festivalState} surface="dashboard" />
          <FestivalDismissButton active={activeFestival} style={{ position: "absolute", top: 10, right: 12, zIndex: 21 }} />
          <DraggableEmblem3D />
          <div className="relative z-10 pr-2 sm:pr-52">
            <p className="mb-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-blue-200">{todayDate}</p>
            <h3 className={`${styles.welcomeTitle} text-xl font-black tracking-tight sm:text-2xl`}>Welcome back, {currentUser.username}!</h3>
            <p className={styles.greetingLine} aria-hidden="true">
              <span key={greetingIndex} className={styles.greetingWord}>{greetingWords[greetingIndex % greetingWords.length]}</span>
            </p>
          </div>
          <div className="absolute bottom-3 right-4 z-10 hidden min-w-[150px] rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-right backdrop-blur-xl sm:block">
            <p className="text-[10px] opacity-80 uppercase font-semibold">Logged in as</p>
            <p className="text-xs font-bold">{displayRoleTitle}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className={`${styles.statCard} ${styles.rise} group flex h-[78px] items-center justify-between gap-2 p-3`} style={{ "--delay": "140ms" } as React.CSSProperties}>
            <div>
              <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">Today's Entries</p>
              <p className="mt-0.5 text-lg font-bold leading-none"><CountUpValue value={todayEntriesCount} /></p>
            </div>
            <div className={`${styles.statIcon} bg-emerald-50 p-2 text-emerald-600`}>
              <FileText size={19} />
            </div>
          </div>

          <div className={`${styles.statCard} ${styles.rise} group flex h-[78px] items-center justify-between gap-2 p-3`} style={{ "--delay": "210ms" } as React.CSSProperties}>
            <div>
              <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">Completed Today</p>
              <p className="mt-0.5 text-lg font-bold leading-none"><CountUpValue value={completedTodayCount} /></p>
            </div>
            <div className={`${styles.statIcon} bg-blue-50 p-2 text-blue-600`}>
              <Wallet size={22} />
            </div>
          </div>

          <div className={`${styles.statCard} ${styles.rise} group flex h-[78px] items-center justify-between gap-2 p-3`} style={{ "--delay": "280ms" } as React.CSSProperties}>
            <div>
              <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">Total Cash Collection</p>
              <p className="mt-0.5 text-lg font-bold leading-none"><CountUpValue value={totalCashCollection} decimals={2} prefix="₹" /></p>
            </div>
            <div className={`${styles.statIcon} bg-rose-50 p-2 text-rose-600`}>
              <DollarSign size={22} />
            </div>
          </div>

          <button
            type="button"
            aria-expanded={showWalletDetails}
            onClick={() => setShowWalletDetails(!showWalletDetails)}
            className={`${styles.statCard} ${styles.rise} group flex h-[78px] w-full cursor-pointer items-center justify-between gap-2 p-3 text-left`}
            style={{ "--delay": "350ms" } as React.CSSProperties}
          >
            <div>
              <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500 flex items-center gap-1">
                Net Wallet Balance {showWalletDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </p>
              <p className={`mt-0.5 text-lg font-bold leading-none ${netWalletBalance < 0 ? "text-rose-600" : "text-emerald-600"}`}>
                <CountUpValue value={netWalletBalance} decimals={2} prefix="₹" />
              </p>
            </div>
            <div className={`${styles.statIcon} bg-fuchsia-50 p-2 text-fuchsia-600`}>
              <Wallet size={22} />
            </div>
          </button>
        </div>

        {showWalletDetails && (
          <div className={`${styles.panel} ${styles.rise} p-5`}>
            <h4 className="font-bold text-slate-800 text-sm mb-4 flex items-center gap-2">
              <Wallet size={16} className="text-fuchsia-600" /> Individual Wallet Balances
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {wallets.map((w) => (
                <div key={w.id} className="bg-white p-4 rounded-xl border border-slate-100 shadow-xs flex flex-col justify-between">
                  <span className="text-xs font-bold text-slate-500 uppercase">{w.name}</span>
                  <span className={`text-lg font-black mt-2 ${w.currentBalance < 0 ? "text-rose-500" : "text-emerald-600"}`}>
                    ₹{w.currentBalance.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className={`${styles.panel} p-4 sm:p-5`} data-reveal>
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-3">
              <span className={styles.panelIcon} aria-hidden="true"><LayoutGrid size={20} /></span>
              <div>
              <h4 className="font-bold text-slate-800 dark:text-white">Quick Launch Tools</h4>
              <p className="text-xs text-slate-400">
                {isCustomizing ? "Drag and drop cards using your mouse to rearrange" : "Frequently used utilities"}
              </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {!isCustomizing ? (
                <button
                  onClick={() => setIsCustomizing(true)}
                  className={`${styles.actionButton} flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20`}
                >
                  <Settings size={14} />
                  Customize Layout
                </button>
              ) : (
                <button
                  onClick={handleSaveLayout}
                  className={`${styles.actionButton} flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 shadow-md`}
                >
                  <Save size={14} />
                  Save Layout
                </button>
              )}
            </div>
          </div>

          <div className={`${styles.toolGrid} grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5`}>
            {quickLinks.map((tool, index) => {
              // Every internal tool is a standalone full-page route;
              // tiles simply follow their href.
              const showNewBadge = isRecentlyAdded(tool.addedOn);
              return (
                <div
                  key={`${tool.id}-${index}`}
                  draggable={isCustomizing}
                  onDragStart={() => (draggedItemIndex.current = index)}
                  onDragEnter={() => (draggedOverItemIndex.current = index)}
                  onDragEnd={handleDragSort}
                  onDragOver={(e) => e.preventDefault()}
                  className={`${styles.toolWrap} relative flex flex-col ${isCustomizing ? "cursor-grab active:cursor-grabbing" : ""}`}
                  style={{ "--delay": `${480 + index * 55}ms` } as React.CSSProperties}
                >
                  {showNewBadge && (
                    <span className="pointer-events-none absolute -right-1.5 -top-1.5 z-10 rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-900 shadow-[0_4px_12px_rgba(245,158,11,0.4)]">
                      New
                    </span>
                  )}
                  <a
                    href={isCustomizing ? undefined : tool.url}
                    onClick={(e) => {
                      if (isCustomizing) e.preventDefault();
                    }}
                    target={tool.isInternal ? "_self" : "_blank"}
                    rel="noopener noreferrer"
                    onMouseMove={isCustomizing ? undefined : handleToolTilt}
                    onMouseLeave={resetToolTilt}
                    className={`${styles.toolCard} flex h-[7.6rem] flex-col justify-between p-3.5 bg-gradient-to-br ${
                      tool.bgColor || "from-indigo-500 to-violet-600"
                    } text-white ${
                      isCustomizing ? "ring-2 ring-blue-400 ring-offset-2 opacity-95" : ""
                    }`}
                    style={{ animationDelay: `${(index % 10) * 45}ms` }}
                  >
                    <div className="relative z-10 flex justify-between items-start">
                      <span className={styles.iconChip} aria-hidden="true" style={{ "--icon-delay": `${index * 0.37}s` } as React.CSSProperties}>
                        {React.createElement(toolIconFor(tool), { size: 22, strokeWidth: 2.2 })}
                      </span>
                      {isCustomizing ? (
                        <GripHorizontal size={20} className="text-white/80" />
                      ) : (
                        !tool.isInternal && <ExternalLink size={16} className="opacity-75" />
                      )}
                    </div>
                    <div className={`${styles.toolText} relative z-10`}>
                      <span className="text-sm font-bold block leading-tight line-clamp-2">{tool.name}</span>
      <span className="text-xs opacity-80">{tool.isInternal ? "Internal Tool" : "External Link"}</span>
                    </div>
                    {!isCustomizing && (
                      <ArrowUpRight size={18} className={`${styles.toolArrow} absolute bottom-3 right-3 z-10`} aria-hidden="true" />
                    )}
                  </a>
                </div>
              );
            })}
          </div>
        </div>

        <div className={`${styles.panel} p-4 sm:p-5`} data-reveal>
          <div
            onClick={() => setShowServiceDirectory(!showServiceDirectory)}
            className="flex items-center justify-between cursor-pointer select-none"
          >
            <div className="flex items-center gap-3">
              <span className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest bg-indigo-50 px-3 py-1 rounded-full">
                Service Directory
              </span>
              <h4 className="text-base font-bold text-slate-800">Quickly Access Any Service</h4>
            </div>
            <button className="p-2 bg-slate-50 hover:bg-slate-100 rounded-full text-slate-600 transition">
              {showServiceDirectory ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </button>
          </div>

          {showServiceDirectory && (
            <div className="mt-6 pt-6 border-t border-slate-100 flex flex-col items-center text-center animate-in fade-in slide-in-from-top-2">
              <div className="relative w-full max-w-lg mb-6">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  type="text"
                  placeholder="Search for a service..."
                  className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm transition"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {filteredServices.length === 0 ? (
                  <div className="col-span-full py-8 text-slate-400 text-sm">No services with URLs found matching your search.</div>
                ) : (
                  filteredServices.map((service, index) => (
                    <a
                      key={index}
                      href={service.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${styles.serviceCard} group flex items-center gap-3 p-4 text-left`}
                    >
                      <span className={styles.serviceIcon} aria-hidden="true"><Globe size={18} /></span>
                      <div className="min-w-0 flex-1 pr-2">
                        <p className="text-sm font-semibold text-slate-700 truncate group-hover:text-blue-600 transition">{service.title}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5 truncate">{service.note}</p>
                      </div>
                      <ArrowUpRight size={16} className="text-slate-400 shrink-0 group-hover:text-indigo-600 transition" />
                    </a>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

      {canViewLatestEntry && isLatestEntryOpen && typeof document !== "undefined" &&
        createPortal(
          <div
            data-latest-entry-popup
            className="fixed z-[999999] w-[min(26rem,calc(100vw-1.5rem))] max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl border border-slate-100 bg-white shadow-2xl animate-in fade-in slide-in-from-top-2"
            style={{
              top: latestEntryPopupPosition.top,
              left: latestEntryPopupPosition.left,
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="border-b border-slate-100 bg-slate-50/60 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-800">Latest Billed Entry</h4>
                  <p className="mt-0.5 text-xs text-slate-500">Latest bill from all staff</p>
                </div>
                <History size={18} className="shrink-0 text-indigo-600" />
              </div>

              <select
                value={latestEntryStaff}
                onChange={(e) => void handleLatestEntryStaffChange(e.target.value)}
                className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              >
                <option value="ALL">All Staff — Latest Entry</option>
                {latestEntryStaffList.map((staff) => (
                  <option key={staff} value={staff}>
                    {staff}
                  </option>
                ))}
              </select>
            </div>

            {latestEntryLoading ? (
              <div className="p-8 text-center text-sm text-slate-400">
                Loading latest entry...
              </div>
            ) : latestEntry ? (
              <div className="p-4">
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-500">Staff</p>
                      <p className="truncate text-sm font-bold text-slate-800">{latestEntry.staffName}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total</p>
                      <p className="text-lg font-black text-indigo-700">₹{latestEntry.totalAmount.toFixed(2)}</p>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Service</p>
                      <p className="text-sm font-semibold text-slate-700">{latestEntry.serviceName}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Customer</p>
                        <p className="truncate text-xs font-semibold text-slate-700">{latestEntry.customerName}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Mobile</p>
                        <p className="truncate text-xs font-semibold text-slate-700">{latestEntry.phone}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-slate-100 bg-white p-2.5">
                        <p className="text-[10px] text-slate-400">Paid</p>
                        <p className="text-sm font-bold text-emerald-600">₹{latestEntry.totalPaid.toFixed(2)}</p>
                      </div>
                      <div className="rounded-xl border border-slate-100 bg-white p-2.5">
                        <p className="text-[10px] text-slate-400">Balance</p>
                        <p className={`text-sm font-bold ${latestEntry.balance > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                          ₹{latestEntry.balance.toFixed(2)}
                        </p>
                      </div>
                    </div>

                    <div className="pt-1 text-[10px] text-slate-400">{latestEntry.dateTime}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-sm text-slate-400">No billed entries found.</div>
            )}
          </div>,
          document.body
        )}
      </div>
    </div>
  );
}
