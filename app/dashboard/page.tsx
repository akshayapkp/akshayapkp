"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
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
  Settings,
  GripHorizontal,
  Save,
  ClipboardCheck,
  ScrollText,
  ArrowLeft,
  GraduationCap,
  Camera,
  Calculator,
  Banknote,
  ContactRound,
  Languages,
  FileType2,
  RefreshCcw,
  ScanText,
  FileUser,
  BadgeCheck,
  LayoutGrid,
  Globe,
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
}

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
  if (url === "/passport-size" || name.includes("passport")) return ContactRound;
  if (url === "/translator" || name.includes("translator")) return Languages;
  if (url === "/pdf-tool" || name.includes("pdf")) return FileType2;
  if (url === "/converter" || name.includes("converter")) return RefreshCcw;
  if (url === "/image-to-text" || name.includes("image")) return ScanText;
  if (url === "/resume-builder" || name.includes("resume")) return FileUser;
  if (url === "/income-affidavit" || name.includes("affidavit")) return ScrollText;
  if (url === "/aadhaar-enrollment") return BadgeCheck;
  if (url === "/service-document-generator" || name.includes("document generator")) return FileText;
  if (url === "/aadhaar-name-check" || name.includes("aadhaar")) return BadgeCheck;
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

  const [showAttendancePopup, setShowAttendancePopup] = useState(false);
  const [attendanceSaved, setAttendanceSaved] = useState(false);
  const [currentTime, setCurrentTime] = useState("");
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

  // Pending credit summary shown inside the attendance popup for the
  // currently logged-in staff/accountant.
  const [pendingCreditBills, setPendingCreditBills] = useState<any[]>([]);
  const [showAllPendingCredits, setShowAllPendingCredits] = useState(false);

  // Every tool opens as a standalone full page (no popup/modal).
  const [showServiceDirectory, setShowServiceDirectory] = useState(false);
  const [isCustomizing, setIsCustomizing] = useState(false);
  const draggedItemIndex = useRef<number | null>(null);
  const draggedOverItemIndex = useRef<number | null>(null);

  const currentVersion = "1.0.0";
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
      id: 5,
      name: "Calculator",
      url: "/calculator",
      bgColor: "from-amber-500 to-amber-600",
      isInternal: true,
    },
    {
      id: 6,
      name: "Cash Counter",
      url: "/cash-counter",
      bgColor: "from-emerald-500 to-emerald-600",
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
      id: "pdf-tool",
      name: "PDF Tool",
      url: "/pdf-tool",
      bgColor: "from-indigo-600 to-violet-700",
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
      id: "income-affidavit",
      name: "Customer Forms",
      url: "/dashboard/customer-forms",
      bgColor: "from-violet-600 to-fuchsia-600",
      isInternal: true,
    },
    {
      id: "aadhaar-gazette",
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
    },
    {
      id: "aadhaar-name-change-check",
      name: "Aadhaar Name Check",
      url: "/aadhaar-name-check",
      bgColor: "from-blue-600 to-violet-700",
      isInternal: true,
    },
    {
      id: "pdf-editor",
      name: "PDF Editor",
      url: "/pdf-editor",
      bgColor: "from-violet-600 to-fuchsia-600",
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
              "pdf-toolkit-modal": "/pdf-tool",
              "converter-modal": "/converter",
              "image-to-text-modal": "/image-to-text",
              "resume-builder-modal": "/resume-builder",
              "income-affidavit-modal": "/income-affidavit",
              "service-document-generator-modal": "/service-document-generator",
              "aadhaar-name-check-modal": "/aadhaar-name-check",
              "status-center": "/status-center",
              "/dashboard/pdf-editor": "/pdf-editor",
              "/dashboard/resume-builder": "/resume-builder",
            };
            const seenUrls = new Set<string>();
            for (const item of parsedOrder) {
              const legacyUrl = String(item?.url || "");
              const legacyName = String(item?.name || "").toLowerCase();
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
              // Aadhaar Gazette was rebuilt as Aadhaar Enrollment.
              if (legacyUrl === "aadhaar-gazette-modal") {
                if (!seenUrls.has("/aadhaar-enrollment")) {
                  normalizedOrder.push({ ...item, name: "Aadhaar Enrollment", url: "/aadhaar-enrollment" });
                  seenUrls.add("/aadhaar-enrollment");
                }
                continue;
              }
              const migratedUrl = FULL_PAGE_ROUTES[legacyUrl];
              const nextItem = migratedUrl ? { ...item, url: migratedUrl } : item;
              const nextUrl = String(nextItem?.url || "");
              if (nextUrl.startsWith("/") && seenUrls.has(nextUrl)) continue;
              if (nextUrl) seenUrls.add(nextUrl);
              normalizedOrder.push(nextItem);
            }
            const savedKeys = new Set(
              normalizedOrder.map((item: any) => String(item?.url || item?.id || ""))
            );
            const newlyAddedTools = quickLinks.filter(
              (item: any) => !savedKeys.has(String(item?.url || item?.id || ""))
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
      setCurrentTime(
        now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      );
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

        // Restore the attendance-time credit overview. Only pending credit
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
              .replace(/\s+/g, " ")
              .toLowerCase();

          const loggedInUserValues = [
            parsed.username,
            parsed.name,
            parsed.fullName,
            parsed.displayName,
            parsed.staffName,
          ]
            .map(normalizeStaffValue)
            .filter(Boolean);

          if (Array.isArray(savedCreditBills)) {
            const ownPendingCredits = savedCreditBills
              .filter((bill: any) => {
                if (Number(bill?.owedAmount || 0) <= 0) return false;

                const billStaffValues = [
                  bill?.staffName,
                  bill?.staff,
                  bill?.staffUsername,
                  bill?.username,
                  bill?.createdBy,
                  bill?.employeeName,
                ]
                  .map((value) => {
                    if (value && typeof value === "object") {
                      return [
                        value.username,
                        value.name,
                        value.fullName,
                        value.displayName,
                        value.staffName,
                      ]
                        .map(normalizeStaffValue)
                        .filter(Boolean);
                    }
                    return [normalizeStaffValue(value)].filter(Boolean);
                  })
                  .flat();
                return billStaffValues.some((billStaff: string) =>
                  loggedInUserValues.includes(billStaff)
                );
              })
              .sort((a: any, b: any) => {
                const aTime = new Date(
                  a?.dateTime || a?.date || a?.createdAt || 0
                ).getTime();
                const bTime = new Date(
                  b?.dateTime || b?.date || b?.createdAt || 0
                ).getTime();
                return Number.isFinite(aTime) && Number.isFinite(bTime)
                  ? bTime - aTime
                  : 0;
              });

            setPendingCreditBills(ownPendingCredits);
          } else {
            setPendingCreditBills([]);
          }
        } catch {
          setPendingCreditBills([]);
        }

        const logs = JSON.parse(localStorage.getItem("staff_attendance_logs") || "[]");
        const today = new Date().toISOString().split("T")[0];
        const alreadyMarked = logs.some(
          (log: any) =>
            log.staffName?.toLowerCase() === (parsed.username || "").toLowerCase() &&
            new Date(log.timestamp || log.date).toISOString().split("T")[0] === today
        );
        if (!alreadyMarked) setShowAttendancePopup(true);

        const savedVersion = localStorage.getItem("smart_akshaya_app_version") || "1.0.0";
        if (savedVersion !== currentVersion) setShowUpdateBubble(true);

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

  return (
    <div className={`${styles.root} relative min-h-full overflow-x-hidden bg-transparent p-2 sm:p-3 lg:p-4 xl:p-5`}>
      {showAttendancePopup && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl p-8 text-center">
            <h2 className="text-3xl font-bold text-slate-800 mb-2">Good Day 👋</h2>
            <p className="text-slate-500 mb-6">Please mark your attendance to continue.</p>
            <div className="space-y-4">
              <div className="bg-slate-100 rounded-xl p-4">
                <p className="text-xs text-slate-500 uppercase">Staff</p>
                <p className="text-xl font-bold text-slate-800">{currentUser.username}</p>
              </div>
              <div className="bg-slate-100 rounded-xl p-4">
                <p className="text-xs text-slate-500 uppercase">Today</p>
                <p className="font-semibold">{todayDate}</p>
              </div>
              <div className="bg-slate-100 rounded-xl p-4">
                <p className="text-xs text-slate-500 uppercase">Current Time</p>
                <p className="text-2xl font-bold text-blue-600">{currentTime}</p>
              </div>
            </div>

            {pendingCreditBills.length > 0 && (
              <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-left">
                <button
                  type="button"
                  onClick={() => setShowAllPendingCredits((open) => !open)}
                  className="flex w-full items-start justify-between gap-3 text-left"
                >
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-red-500">
                      Pending Credits
                    </p>
                    <p className="mt-1 text-sm font-bold text-slate-800">
                      {pendingCreditBills.length} customer{pendingCreditBills.length === 1 ? "" : "s"} • ₹
                      {pendingCreditBills
                        .reduce((sum, bill) => sum + Number(bill?.owedAmount || 0), 0)
                        .toLocaleString("en-IN", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{" "}
                      pending
                    </p>
                  </div>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-red-600 shadow-sm">
                    {showAllPendingCredits ? <ChevronUp size={19} /> : <ChevronDown size={19} />}
                  </span>
                </button>

                {showAllPendingCredits && (
                  <div className="mt-3 max-h-[32vh] space-y-2 overflow-y-auto border-t border-red-200/70 pt-3">
                    {pendingCreditBills.map((bill) => (
                      <div
                        key={String(bill?.id || bill?.billNumber || bill?.mobileNumber)}
                        className="flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2.5 shadow-sm"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-800">
                            {bill?.customerName || "Customer"}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {bill?.mobileNumber || bill?.customerPhone || ""}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-black text-red-600">
                          ₹{Number(bill?.owedAmount || 0).toLocaleString("en-IN", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {pendingCreditBills.length === 0 && (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-left">
                <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-600">
                  Pending Credits
                </p>
                <p className="mt-1 text-sm font-bold text-emerald-700">
                  No pending customer credit.
                </p>
              </div>
            )}

            {attendanceSaved ? (
              <div className="mt-8 flex flex-col items-center">
                <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center animate-bounce">                  <span className="text-5xl text-green-600">✓</span>
                </div>
                <h3 className="mt-5 text-2xl font-bold text-green-600">Attendance Marked Successfully</h3>
              </div>
            ) : (
              <button
                onClick={() => {
                  try {
                    const logs = JSON.parse(localStorage.getItem("staff_attendance_logs") || "[]");
                    const markedAt = new Date();
                    logs.push({
                      id: Date.now().toString(),
                      staffName: currentUser.username,
                      role: currentUser.role,
                      timestamp: markedAt.toISOString(),
                      loginTime: markedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                      // Office start 10:00; minutes past 10:00 count as late.
                      lateMinutes: Math.max(0, markedAt.getHours() * 60 + markedAt.getMinutes() - 600),
                    });
                    localStorage.setItem("staff_attendance_logs", JSON.stringify(logs));
                    setAttendanceSaved(true);
                    setTimeout(() => {
                      setShowAttendancePopup(false);
                      setAttendanceSaved(false);
                    }, 2000);
                  } catch (err) {}
                }}
                className="mt-8 w-full bg-blue-600 hover:bg-blue-700 text-white py-4 rounded-xl font-bold"
              >
                Mark Attendance
              </button>
            )}
          </div>
        </div>
      )}

      {showUpdateBubble && (
        <div className="fixed bottom-6 right-6 z-[9999] bg-blue-600 text-white rounded-2xl shadow-xl p-4 w-72">
          <h3 className="font-bold text-lg">🚀 New Version Available</h3>
          <p className="text-sm mt-2">Click below to update your application.</p>
          <button
            onClick={() => {
              localStorage.setItem("smart_akshaya_app_version", currentVersion);
              setShowUpdateBubble(false);
              window.location.reload();
            }}
            className="mt-4 w-full bg-white text-blue-600 font-bold py-2 rounded-xl"
          >
            Update Now
          </button>
        </div>
      )}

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
          </div>
        </div>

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

        <div className={`${styles.panel} ${styles.rise} p-4 sm:p-5`} style={{ "--delay": "420ms" } as React.CSSProperties}>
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

        <div className={`${styles.panel} ${styles.rise} p-4 sm:p-5`} style={{ "--delay": "560ms" } as React.CSSProperties}>
          <div 
            onClick={() => setShowServiceDirectory(!showServiceDirectory)}
            className="flex items-center justify-between cursor-pointer select-none"
          >
            <div className="flex items-center gap-3">
              <span className="text-[10px] font-bold text-blue-600 uppercase tracking-widest bg-blue-50 px-3 py-1 rounded-full">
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
                  className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-full focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm transition"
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
                      <ArrowUpRight size={16} className="text-slate-400 shrink-0 group-hover:text-blue-600 transition" />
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
                <History size={18} className="shrink-0 text-blue-600" />
              </div>

              <select
                value={latestEntryStaff}
                onChange={(e) => void handleLatestEntryStaffChange(e.target.value)}
                className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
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
                <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-blue-500">Staff</p>
                      <p className="truncate text-sm font-bold text-slate-800">{latestEntry.staffName}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total</p>
                      <p className="text-lg font-black text-blue-700">₹{latestEntry.totalAmount.toFixed(2)}</p>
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
