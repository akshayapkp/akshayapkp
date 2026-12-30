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
  Globe,
  Rocket,
  CheckCircle2,
  Sparkles,
  LayoutGrid,
  Printer,
  ClipboardList,
  Clock,
  CalendarDays,
  RefreshCw,
  IndianRupee,
  ShieldCheck,
  Plus,
} from "lucide-react";
import { fullMalayalamDateLabel } from "@/lib/malayalam-calendar";
import {
  staffTotals,
  attendanceDays,
  todayKey,
  normStaff,
  isWorkingDay,
} from "./staff-performance/reporting";
import styles from "./dashboard-home.module.css";
import HairlineLines from "./components/HairlineLines";
import MalayalamCalendar from "./components/MalayalamCalendar";
import DraggableEmblem3D from "./components/DraggableEmblem3D";
import { AnimationToggle, FestivalConfetti, FestivalGarland, FestivalDismissButton, FestivalThemeToggle, useFestivalState } from "../FestivalCelebration";
import InteractiveFestivalParticles from "../InteractiveFestivalParticles";
import {
  activeBellNotices,
  bellBadgeCount,
  bellDateLabel,
  bellDaysLeft,
  bellNoticesFromResponse,
  todayInKerala,
  BELL_NOTICE_CAP,
  type BellNotice,
} from "@/lib/notices-bell";
import { visibleAnnouncements } from "@/lib/quick-hub";
import { loadHubData } from "@/lib/quick-hub-store";
import {
  creditBillRef,
  creditCustomerName,
  creditMobile,
  creditStaffDisplayName,
  creditStaffValues,
  isEmptyShellCreditBill,
  isOutstandingCreditBill,
} from "@/lib/credit-bills";
import {
  CREDIT_ACCESS_KEY,
  CREDIT_ACCESS_ROW_ID,
  canViewAllStaffCredits,
  mergePermissions,
} from "@/lib/feature-permissions";
import { useFeatureAccess } from "@/app/components/FeatureGate";
import { DEFAULT_MANAGED_SERVICES } from "./lib/defaultServices";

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
  const [clockTime, setClockTime] = useState("");
  const [malayalamDate, setMalayalamDate] = useState("");

  /* Malayalam (Kollavarsham) date for the hero chip — same converter the
     MalayalamCalendar popup uses, dynamically imported so it never weighs
     down dashboard load; failure simply hides the chip. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mod = await import("kollavarsham");
        const kv = new mod.Kollavarsham({
          system: "SuryaSiddhanta",
          latitude: 10.0,
          longitude: 76.3,
        });
        const [y, m, d] = todayInKerala().split("-").map(Number);
        const r = kv.fromGregorianDate(new Date(Date.UTC(y, m - 1, d, 6, 0)));
        const masaMl = String(r.mlMasaName || "").trim();
        if (!cancelled && masaMl && r.date) {
          setMalayalamDate(
            fullMalayalamDateLabel({ year: r.year, masaMl, day: r.date })
          );
        }
      } catch {
        /* chip stays hidden */
      }
    })();
    return () => { cancelled = true; };
  }, []);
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
        setUpdateItems(messages.length ? messages : ["Akshaya Pookiparamb has received a new update."]);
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
  // Admin, or a role granted "Credit — View All Staff Credits & Verify"
  // in Feature Permissions, sees every staff member's credits.
  const [canViewAllCredits, setCanViewAllCredits] = useState(false);
  const [showAllCreditBills, setShowAllCreditBills] = useState(false);

  // Every tool opens as a standalone full page (no popup/modal).
  const [showServiceDirectory, setShowServiceDirectory] = useState(false);
  // Release details are discovered automatically from GitHub commits.

  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  /* Notices toggle also controls the bell + notices panel here. */
  const canSeeNotices = useFeatureAccess("Notices") === true;
  const canSeePortal = useFeatureAccess("Portal Websites") === true;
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

  const [announcements, setAnnouncements] = useState<any[]>([]);

  // Bell popup: homepage notices (Instinct daily list) for staff, each with
  // its official-website link (staff dashboard only; homepage never shows
  // links). A failed/401 fetch leaves this empty and the popup still shows
  // staff announcements.
  const [bellNotices, setBellNotices] = useState<BellNotice[]>([]);
  const refreshBellNotices = async () => {
    try {
      const res = await fetch("/api/notices/staff", { cache: "no-store" });
      const data = res.ok ? await res.json().catch(() => null) : null;
      setBellNotices(bellNoticesFromResponse(res.ok, data));
    } catch {
      setBellNotices([]);
    }
  };
  // Staff announcements from Quick Hub: synced list (every centre
  // computer), filtered to this staff member. Targeted announcements
  // store staff names, so match against username AND name values.
  const refreshAnnouncements = async () => {
    try {
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
      const userValues = [user.username, user.name, user.fullName, user.displayName, user.staffName]
        .map((v: unknown) => String(v ?? "").trim()).filter(Boolean);
      const hiddenIds = JSON.parse(
        localStorage.getItem(`hidden_notifications_${user.username || "Admin User"}`) || "[]"
      );
      const { data } = await loadHubData();
      setAnnouncements(
        visibleAnnouncements(data.announcements, userValues, hiddenIds, todayInKerala())
      );
    } catch {
      // Keep whatever is already shown; never crash the bell.
    }
  };
  useEffect(() => {
    refreshBellNotices();
    refreshAnnouncements();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const bellToday = todayInKerala();
  const activeNotices = activeBellNotices(bellNotices, bellToday);
  const bellCount = bellBadgeCount(activeNotices.length, announcements.length);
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

// Quick Access directory: this browser's managed services first. A fresh
// browser/preview has no local list yet, so fall back to the shared
// (central) service list, and only if that is empty too, to the built-in
// defaults. A non-empty local list is always respected as-is (staff
// edits/deletions/order never overwritten or resurrected).
const toDirectory = (list: any[]) =>
  list
    .filter((service: any) => service?.portalUrl && String(service.portalUrl).trim() !== "")
    .map((service: any) => ({
      id: service.id,
      title: service.name,
      url: service.portalUrl,
      note: String(service.portalUrl).replace(/^https?:\/\//, ""),
    }));

let loadedServices: any[] = [];
try {
  const parsedServices = JSON.parse(localStorage.getItem("managedServices") || "[]");
  if (Array.isArray(parsedServices)) loadedServices = parsedServices;
} catch (err) {
  console.error("Error loading managedServices:", err);
}

if (loadedServices.length > 0) {
  setServiceDirectory(toDirectory(loadedServices));
} else {
  void (async () => {
    try {
      const response = await fetch("/api/admin-settings", { cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      const central = payload?.data?.managedServices;
      if (response.ok && Array.isArray(central) && central.length > 0) {
        // Cache the shared list so Service Entry etc. work on this
        // browser too; local was empty, so nothing is overwritten.
        try { localStorage.setItem("managedServices", JSON.stringify(central)); } catch {}
        setServiceDirectory(toDirectory(central));
        return;
      }
    } catch {
      // Shared list unreachable: fall through to built-in defaults.
    }
    setServiceDirectory(toDirectory(DEFAULT_MANAGED_SERVICES as any[]));
  })();
}
    };

    loadDashboardData();

    const updateDateTime = () => {
      const now = new Date();
      setTodayDate(
        now.toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" })
      );
      setClockTime(
        now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true })
      );
    };

    updateDateTime();
    const timer = setInterval(updateDateTime, 1000);

    void (async () => {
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

          // Remove the three old demo credit bills and any empty-shell
          // phantom records (owedAmount only, no customer/mobile/bill
          // number/service/staff details) from this browser and the
          // shared Supabase store so they do not return after refresh.
          // The phantom showed only in the admin popup, because admin
          // sees all staff credits while staff see only their own.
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
              (bill: any) => !isOldDemoCreditBill(bill) && !isEmptyShellCreditBill(bill)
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
                    (bill: any) => !isOldDemoCreditBill(bill) && !isEmptyShellCreditBill(bill)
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
          // Resolve the all-staff credit grant before filtering:
          // Feature Permissions row + the older Credit Details
          // accountant toggle, with the local cache as fallback.
          let viewAllCredits = isAdminUser;
          if (!isAdminUser) {
            try {
              const [permRow, legacyRow] = await Promise.all([
                supabase.from("feature_permissions").select("permissions").eq("id", 1).maybeSingle(),
                supabase.from("feature_permissions").select("permissions").eq("id", CREDIT_ACCESS_ROW_ID).maybeSingle(),
              ]);
              const legacy = legacyRow.data?.permissions as any;
              viewAllCredits = canViewAllStaffCredits(
                mergePermissions(permRow.data?.permissions),
                parsed.role,
                legacy?.storageKey === CREDIT_ACCESS_KEY && legacy?.data?.accountantCanViewAll === true
              );
            } catch {
              try {
                viewAllCredits = canViewAllStaffCredits(
                  mergePermissions(JSON.parse(localStorage.getItem("role_feature_permissions") || "[]")),
                  parsed.role
                );
              } catch { viewAllCredits = false; }
            }
          }
          setCanViewAllCredits(viewAllCredits);
          const loggedInUserValues = [
            parsed.username,
            parsed.name,
            parsed.fullName,
            parsed.displayName,
            parsed.staffName,
          ].map(normalizeStaffValue).filter(Boolean);

          if (Array.isArray(savedCreditBills)) {
            const outstandingCredits = savedCreditBills
              .filter((bill: any) => isOutstandingCreditBill(bill))
              .filter((bill: any) => {
                if (viewAllCredits) return true;
                const billStaffValues = creditStaffValues(bill)
                  .map(normalizeStaffValue).filter(Boolean);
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
            // that have not yet been verified. Admin / granted roles see all staff credits.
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

        // Staff announcements load via refreshAnnouncements() above
        // (synced Quick Hub list, name+username targeting).
      } catch (err) {}
    }

    })();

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
    const identity = (item: any) => creditBillRef(item) || [creditCustomerName(item), creditMobile(item), item?.date || item?.dateTime || '', creditStaffDisplayName(item)].join('|');
    const creditIdsToVerify = new Set(pendingCreditBills.map(identity));
    const verifiedAt = new Date().toISOString();
    try {
      const { data: centralRow, error: readError } = await supabase.from('feature_permissions').select('permissions').eq('id', CENTRAL_STORAGE_ROW_ID).maybeSingle();
      if (readError) throw readError;
      const centralPermissions = (centralRow?.permissions || {}) as any;
      const remoteBills = centralPermissions?.data?.smart_akshaya_bills;
      if (Array.isArray(remoteBills)) {
        const updatedRemoteBills = remoteBills.filter((item: any) => !isEmptyShellCreditBill(item)).map((item: any) => creditIdsToVerify.has(identity(item)) ? { ...item, creditVerified: true, creditVerifiedAt: verifiedAt, creditVerifiedBy: currentUser.username } : item);
        const { error: writeError } = await supabase.from('feature_permissions').update({ permissions: { ...centralPermissions, data: { ...(centralPermissions.data || {}), smart_akshaya_bills: updatedRemoteBills } }, updated_at: verifiedAt }).eq('id', CENTRAL_STORAGE_ROW_ID);
        if (writeError) throw writeError;
      }
      const localBills = JSON.parse(localStorage.getItem('smart_akshaya_bills') || '[]');
      if (Array.isArray(localBills)) {
        const updatedLocalBills = localBills.filter((item: any) => !isEmptyShellCreditBill(item)).map((item: any) => creditIdsToVerify.has(identity(item)) ? { ...item, creditVerified: true, creditVerifiedAt: verifiedAt, creditVerifiedBy: currentUser.username } : item);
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

  /* Dashboard rework (2026-12-29): Latest Billed Entry is also a panel on
     the home now, so load it once on mount through the exact same
     read-only path the header popup uses. */
  useEffect(() => {
    void refreshLatestEntry("ALL");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pendingCreditTotal = pendingCreditBills.reduce(
    (sum: number, bill: any) => sum + (Number(bill?.owedAmount) || 0),
    0
  );

  /* Today's Staff Performance + attendance + analysis (2026-12-29).
     Same data sources and shared math as the Staff Performance page:
     performanceRecords + staff_attendance_logs merged with the shared
     QR attendance from /api/attendance (cloud first), staffTotals /
     attendanceDays from staff-performance/reporting. Permission model
     matches that page: admin sees every staff member, a staff login
     sees only their own row. No bonus/salary figures here. */
  const [perfRecords, setPerfRecords] = useState<any[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<any[]>([]);
  const [staffUniverse, setStaffUniverse] = useState<string[]>([]);
  const [holidayList, setHolidayList] = useState<{ date: string }[]>([]);

  useEffect(() => {
    const records = readLocalArray("performanceRecords");
    const localLogs = readLocalArray("staff_attendance_logs");
    setPerfRecords(records);
    setAttendanceLogs(localLogs);
    try {
      const holidays = JSON.parse(localStorage.getItem("holidays") || "[]");
      setHolidayList(Array.isArray(holidays) ? holidays : []);
    } catch { setHolidayList([]); }

    const names = new Map<string, string>();
    const addName = (raw: unknown) => {
      const name = String(raw ?? "").trim().replace(/\s+/g, " ");
      if (name && normStaff(name) !== "all") names.set(normStaff(name), name);
    };
    for (const key of ["staff_members", "users", "akshaya_staffs", "smart_akshaya_staff"]) {
      for (const staff of readLocalArray(key)) addName(staff?.name || staff?.staffName || staff?.username);
    }
    for (const r of records) addName(r?.staffName || r?.staff);
    for (const l of localLogs) addName(l?.staffName || l?.staff);
    setStaffUniverse([...names.values()].sort((a, b) => a.localeCompare(b)));

    let cancelled = false;
    /* QR marks made on staff phones should appear here without a reload:
       refresh every 60 s and whenever the dashboard regains focus. */
    const loadAttendance = () => {
      fetch("/api/attendance", { cache: "no-store" })
        .then(async (response) => (response.ok ? response.json() : null))
        .then((payload) => {
          if (cancelled || !Array.isArray(payload?.attendance)) return;
          setAttendanceLogs([...payload.attendance, ...readLocalArray("staff_attendance_logs")]);
          setStaffUniverse((prev) => {
            const merged = new Map(prev.map((n) => [normStaff(n), n]));
            for (const l of payload.attendance) {
              const name = String(l?.staffName || l?.staff || "").trim().replace(/\s+/g, " ");
              if (name && !merged.has(normStaff(name))) merged.set(normStaff(name), name);
            }
            return [...merged.values()].sort((a, b) => a.localeCompare(b));
          });
        })
        .catch(() => { /* local logs remain, same fallback as Staff Performance page */ });
    };
    loadAttendance();
    const refreshTimer = setInterval(loadAttendance, 60000);
    const onFocus = () => loadAttendance();
    const onVisibility = () => { if (document.visibilityState === "visible") loadAttendance(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      clearInterval(refreshTimer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const perfToday = todayKey();
  const perfYesterday = todayKey(new Date(Date.now() - 86400000));
  const perfMonthStart = `${perfToday.slice(0, 7)}-01`;
  const visibleStaffNames = isAdmin
    ? staffUniverse
    : staffUniverse.filter((n) => normStaff(n) === normStaff(currentUser.username));
  const ownDisplayName =
    visibleStaffNames[0] || currentUser.username;
  const scopedStaffNames = isAdmin ? visibleStaffNames : [ownDisplayName];

  const todayByStaff = new Map(
    staffTotals(perfRecords, perfToday, perfToday).map((t) => [normStaff(t.staffName), t])
  );
  const attendanceToday = new Map(
    attendanceDays(attendanceLogs, perfToday, perfToday, holidayList).map((d) => [normStaff(d.staffName), d])
  );
  const todayIsWorkingDay = isWorkingDay(perfToday, holidayList);

  const scopedTotals = (from: string, to: string) => {
    const rows = staffTotals(perfRecords, from, to).filter(
      (t) => isAdmin || normStaff(t.staffName) === normStaff(currentUser.username)
    );
    return {
      bills: rows.reduce((sum, t) => sum + t.bills, 0),
      services: rows.reduce((sum, t) => sum + t.services, 0),
      serviceCharge: rows.reduce((sum, t) => sum + t.serviceCharge, 0),
      totalAmount: rows.reduce((sum, t) => sum + t.totalAmount, 0),
      rows,
    };
  };
  const analysisToday = scopedTotals(perfToday, perfToday);
  const analysisYesterday = scopedTotals(perfYesterday, perfYesterday);
  const analysisMonth = scopedTotals(perfMonthStart, perfToday);
  const topStaffToday = [...analysisToday.rows].sort(
    (a, b) => b.serviceCharge - a.serviceCharge || b.totalAmount - a.totalAmount
  )[0];
  const changeLabel = (today: number, yesterday: number) => {
    if (yesterday === 0) return today > 0 ? "▲ new" : "—";
    const pct = ((today - yesterday) / Math.abs(yesterday)) * 100;
    if (Math.abs(pct) < 0.05) return "■ 0%";
    return `${pct > 0 ? "▲" : "▼"} ${Math.abs(pct).toFixed(0)}%`;
  };

  const quickActions = [
    { label: "New Service Entry", sub: "Bill a customer", href: "/dashboard/service-entry", icon: Plus },
    { label: "Billed Services", sub: "Today's bills", href: "/dashboard/billed-services", icon: ClipboardList },
    { label: "Tools", sub: "All 19 tools", href: "/dashboard/tools-hub", icon: LayoutGrid },
    { label: "Print Station", sub: "Print jobs", href: "/print-station-admin", icon: Printer },
    { label: "Portal Websites", sub: "Govt portals", href: "/portal-websites", icon: Globe },
  ];
  return (
    <div className={`${styles.root} relative min-h-full overflow-x-hidden bg-transparent p-2 sm:p-3 lg:p-4 xl:p-5`}>
      {showCreditVerificationPopup && pendingCreditBills.length > 0 && (
        <div className='fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-md'>
          <section role='dialog' aria-modal='true' aria-labelledby='staff-credit-title' className='premium-enter relative w-full max-w-md overflow-hidden rounded-[26px] border border-white/80 bg-white/95 shadow-[0_30px_80px_rgba(15,23,42,0.32)]'>
            <header className='relative bg-gradient-to-br from-indigo-600 via-teal-600 to-amber-500 px-5 py-5 pr-14 text-white'>
              <button type='button' aria-label='Close credit verification' title='Close' onClick={() => setShowCreditVerificationPopup(false)} className='absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/15 text-xl font-bold text-white transition hover:bg-white/25'>×</button>
              <p className='text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/75'>{canViewAllCredits ? 'All Staff Credit Summary' : 'Staff Credit Summary'}</p>
              <h2 id='staff-credit-title' className='mt-1 text-xl font-black tracking-tight'>{canViewAllCredits ? 'All Staff Credit List' : 'Your Credit List'}</h2>
              <p className='mt-1 text-xs font-medium text-white/85'>{canViewAllCredits ? 'All staff' : currentUser.username} · {pendingCreditBills.length} pending credit bill{pendingCreditBills.length === 1 ? '' : 's'}</p>
            </header>
            <div className='max-h-[58vh] space-y-3 overflow-y-auto p-4 sm:p-5'>
              {pendingCreditBills.slice(0, showAllCreditBills ? pendingCreditBills.length : 3).map((bill: any, index: number) => {
                const billKey = creditBillRef(bill) || [creditCustomerName(bill), creditMobile(bill), bill?.date || bill?.dateTime || '', index].join('|');
                const isAdminView = canViewAllCredits;
                const staffName = creditStaffDisplayName(bill);
                const billDate = bill?.date || (bill?.dateTime ? String(bill.dateTime).slice(0, 10) : '') || (bill?.createdAt ? String(bill.createdAt).slice(0, 10) : '');
                return (
                  <article key={billKey} className='rounded-2xl border border-slate-200 bg-white p-4 shadow-sm'>
                    <div className='flex items-start justify-between gap-3'>
                      <div className='min-w-0'>
                        <h3 className='truncate text-sm font-black text-slate-800'>{creditCustomerName(bill) || 'Customer'}</h3>
                        <p className='mt-1 text-xs text-slate-500'>{creditMobile(bill) || 'No mobile number'}</p>
                        {creditBillRef(bill) && <p className='mt-1 text-[11px] text-slate-400'>Bill: {creditBillRef(bill)}</p>}
                        {isAdminView && <p className='mt-1 text-[11px] font-bold text-indigo-600'>Staff: {staffName || 'Not recorded'}</p>}
                      </div>
                      <p className='shrink-0 text-base font-black text-rose-600'>₹{Number(bill?.owedAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                    </div>
                    {billDate && <p className='mt-2 border-t border-slate-100 pt-2 text-[11px] font-semibold text-slate-500'>{billDate}</p>}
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
            <MalayalamCalendar buttonClassName={styles.iconButton} />
            {canSeeNotices && (<div className="relative" ref={notificationRef}>
              <button
                type="button"
                ref={notificationButtonRef}
                onClick={() => {
                  const nextOpen = !isNotificationsOpen;
                  setIsNotificationsOpen(nextOpen);
                  if (nextOpen) { refreshBellNotices(); refreshAnnouncements(); }
                }}
                className={`${styles.iconButton} relative shrink-0`}
                aria-label={bellCount > 0 ? `അറിയിപ്പുകൾ (${bellCount})` : "അറിയിപ്പുകൾ"}
                title="അറിയിപ്പുകൾ"
              >
                <Bell size={19} aria-hidden="true" />
                {bellCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[1.15rem] h-[1.15rem] px-1 flex items-center justify-center bg-rose-500 text-white text-[10px] font-extrabold leading-none rounded-full ring-2 ring-white">
                    {bellCount > 99 ? "99+" : bellCount}
                  </span>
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
                    <h4 className="font-bold text-slate-800 text-sm">അറിയിപ്പുകൾ</h4>
                    <p className="text-xs text-slate-500">
                      {activeNotices.length} സജീവ അറിയിപ്പുകൾ
                      {announcements.length > 0 ? ` · ${announcements.length} unread message(s)` : ""}
                    </p>
                  </div>
                </div>
                <div className="max-h-[min(32rem,calc(100vh-10rem))] overflow-y-auto">
                  {activeNotices.length > 0 && (
                    <div className="divide-y divide-slate-50">
                      {activeNotices.slice(0, BELL_NOTICE_CAP).map((notice, index) => {
                        const left = bellDaysLeft(notice, bellToday);
                        const urgency =
                          left !== null && left <= 1
                            ? "bg-rose-50 text-rose-600"
                            : left !== null && left <= 7
                              ? "bg-amber-50 text-amber-700"
                              : "bg-violet-50 text-violet-700";
                        return (
                          <div key={`${notice.title}-${index}`} className="p-4 hover:bg-slate-50/80 transition flex items-start gap-3">
                            <div className={`p-2.5 rounded-xl shrink-0 ${urgency}`}>
                              <Megaphone size={18} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-sm font-bold text-slate-800 leading-snug">{notice.title}</p>
                                {notice.tag && (
                                  <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                                    {notice.tag}
                                  </span>
                                )}
                              </div>
                              <p className={`text-xs font-semibold mt-1 ${left !== null && left <= 1 ? "text-rose-600" : "text-slate-500"}`}>
                                {bellDateLabel(notice, bellToday)}
                              </p>
                              {notice.link && (
                                <a
                                  href={notice.link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-2.5 py-1.5 text-[11px] font-extrabold text-violet-700 transition hover:bg-violet-100"
                                >
                                  ഔദ്യോഗിക വെബ്സൈറ്റ് തുറക്കുക
                                  <ExternalLink size={12} aria-hidden="true" />
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {activeNotices.length > BELL_NOTICE_CAP && (
                        <p className="px-4 py-2 text-center text-[11px] font-semibold text-slate-400">
                          +{activeNotices.length - BELL_NOTICE_CAP} അറിയിപ്പുകൾ കൂടി
                        </p>
                      )}
                    </div>
                  )}
                  {announcements.length > 0 && (
                    <div className="divide-y divide-slate-50 border-t border-slate-100">
                      <p className="px-4 pt-3 pb-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-400">
                        Staff messages
                      </p>
                      {announcements.map((item) => (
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
                      ))}
                    </div>
                  )}
                  {activeNotices.length === 0 && announcements.length === 0 && (
                    <div className="p-8 text-center text-slate-400 text-sm">No new notifications.</div>
                  )}
                </div>
                <div className="p-3 border-t border-slate-100 bg-white">
                  <button
                    type="button"
                    onClick={() => {
                      setIsNotificationsOpen(false);
                      router.push("/dashboard/notices");
                    }}
                    className="w-full rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:brightness-110"
                  >
                    എല്ലാ അറിയിപ്പുകളും കാണൂ
                  </button>
                </div>
              </div>,
              document.body
            )}
            </div>)}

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
            {canSeePortal && (<button type="button" onClick={() => router.push("/portal-websites")} className="relative flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-violet-200 bg-gradient-to-br from-violet-600 to-fuchsia-600 px-2.5 text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md" aria-label="Portal Websites" title="Portal Websites — all essential websites & documents"><Globe size={19} /><span className="hidden text-[11px] font-extrabold xl:inline">Portals</span></button>)}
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
            <h3 className={`${styles.welcomeTitle} text-2xl font-black tracking-tight sm:text-[2rem] sm:leading-tight`}>Welcome back, {currentUser.username}!</h3>
            <p className={styles.greetingLine} aria-hidden="true">
              <span key={greetingIndex} className={styles.greetingWord}>{greetingWords[greetingIndex % greetingWords.length]}</span>
            </p>
            <div className={styles.heroChips}>
              {clockTime && (
                <span className={styles.heroChip}><Clock size={13} aria-hidden="true" /> {clockTime}</span>
              )}
              {malayalamDate && (
                <span className={styles.heroChip}><CalendarDays size={13} aria-hidden="true" /> {malayalamDate}</span>
              )}
              {activeFestival && (
                <span className={styles.heroChip}>
                  {activeFestival.festival.icon} {activeFestival.festival.greetingEn}
                </span>
              )}
              <span className={styles.heroChip}>
                <FileText size={13} aria-hidden="true" /> {todayEntriesCount} entries · ₹{totalCashCollection.toFixed(2)} collected
              </span>
            </div>
          </div>
          <div className="absolute bottom-3 right-4 z-10 hidden min-w-[150px] rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-right backdrop-blur-xl sm:block">
            <p className="text-[10px] opacity-80 uppercase font-semibold">Logged in as</p>
            <p className="text-xs font-bold">{displayRoleTitle}</p>
          </div>
        </div>

        {/* Quick actions — shortcuts only; the full tools list lives on
            the Tools page (sidebar "Tools"). */}
        <nav aria-label="Quick actions" className={`${styles.quickStrip} ${styles.rise}`} style={{ "--delay": "110ms" } as React.CSSProperties}>
          {quickActions.map((action) => (
            <a key={action.href} href={action.href} className={styles.quickAction}>
              <span className={styles.quickIcon} aria-hidden="true"><action.icon size={19} /></span>
              <span className="min-w-0">
                <span className={styles.quickLabel}>{action.label}</span>
                <span className={styles.quickSub}>{action.sub}</span>
              </span>
              <ArrowUpRight size={15} className={styles.quickArrow} aria-hidden="true" />
            </a>
          ))}
        </nav>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className={`${styles.statCard} ${styles.rise} group flex min-h-[104px] items-center justify-between gap-2 p-3`} style={{ "--delay": "140ms" } as React.CSSProperties}>
            <div>
              <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">Today's Entries</p>
              <p className="mt-1 text-[26px] font-black leading-none"><CountUpValue value={todayEntriesCount} /></p>
              <p className={styles.statSub}>Bills recorded</p>
            </div>
            <div className={`${styles.statIcon} bg-emerald-50 p-2 text-emerald-600`}>
              <FileText size={19} />
            </div>
          </div>

          <div className={`${styles.statCard} ${styles.rise} group flex min-h-[104px] items-center justify-between gap-2 p-3`} style={{ "--delay": "210ms" } as React.CSSProperties}>
            <div>
              <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">Completed Today</p>
              <p className="mt-1 text-[26px] font-black leading-none"><CountUpValue value={completedTodayCount} /></p>
              <p className={styles.statSub}>Finished &amp; billed</p>
            </div>
            <div className={`${styles.statIcon} bg-blue-50 p-2 text-blue-600`}>
              <Wallet size={22} />
            </div>
          </div>

          <div className={`${styles.statCard} ${styles.rise} group flex min-h-[104px] items-center justify-between gap-2 p-3`} style={{ "--delay": "280ms" } as React.CSSProperties}>
            <div>
              <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500">Total Cash Collection</p>
              <p className="mt-1 text-[26px] font-black leading-none"><CountUpValue value={totalCashCollection} decimals={2} prefix="₹" /></p>
              <p className={styles.statSub}>Collection so far</p>
            </div>
            <div className={`${styles.statIcon} bg-rose-50 p-2 text-rose-600`}>
              <DollarSign size={22} />
            </div>
          </div>

          <button
            type="button"
            aria-expanded={showWalletDetails}
            onClick={() => setShowWalletDetails(!showWalletDetails)}
            className={`${styles.statCard} ${styles.rise} group flex min-h-[104px] w-full cursor-pointer items-center justify-between gap-2 p-3 text-left`}
            style={{ "--delay": "350ms" } as React.CSSProperties}
          >
            <div>
              <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500 flex items-center gap-1">
                Net Wallet Balance {showWalletDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </p>
              <p className={`mt-1 text-[26px] font-black leading-none ${netWalletBalance < 0 ? "text-rose-600" : "text-emerald-600"}`}>
                <CountUpValue value={netWalletBalance} decimals={2} prefix="₹" />
              </p>
              <p className={styles.statSub}>{wallets.length} wallet{wallets.length === 1 ? "" : "s"} · tap for details</p>
            </div>
            <div className={`${styles.statIcon} bg-fuchsia-50 p-2 text-fuchsia-600`}>
              <Wallet size={22} />
            </div>
          </button>
        </div>

        {/* ===== Today's Staff Performance + attendance + analysis =====
            Same records/math as the Staff Performance page; admin sees
            every staff member, staff login sees only their own row. */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <section className={`${styles.panel} ${styles.bentoPanel} lg:col-span-7`} data-reveal aria-label="Today's staff performance">
            <div className={styles.panelHead}>
              <span className={styles.panelIcon} aria-hidden="true"><ClipboardList size={19} /></span>
              <div className="min-w-0 flex-1">
                <h4 className={styles.panelTitle}>{isAdmin ? "Today's Staff Performance" : "Your Performance Today"}</h4>
                <p className={styles.panelSub}>Entries, service charge, received &amp; attendance</p>
              </div>
              <a href="/dashboard/staff-performance" className={styles.openLink}>Open <ArrowUpRight size={14} /></a>
            </div>
            {scopedStaffNames.length === 0 ? (
              <div className={styles.emptyState}>
                <ClipboardList size={22} aria-hidden="true" />
                <p>No staff records yet today.</p>
                <a href="/dashboard/staff-performance" className={styles.emptyLink}>Open Staff Performance</a>
              </div>
            ) : (
              <ul className={styles.staffList}>
                {scopedStaffNames.map((name) => {
                  const t = todayByStaff.get(normStaff(name));
                  const att = attendanceToday.get(normStaff(name));
                  return (
                    <li key={name}>
                      <a href="/dashboard/staff-performance" className={styles.staffRow}>
                        <span className={styles.staffAvatar} aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
                        <span className="min-w-0 flex-1">
                          <span className={styles.staffName}>{name}</span>
                          <span className={styles.staffMeta}>
                            {t ? `${t.bills} bill${t.bills === 1 ? "" : "s"} · ${t.services} service${t.services === 1 ? "" : "s"}` : "No entries today"}
                          </span>
                        </span>
                        <span className={styles.staffFigure}>
                          <span className={styles.miniLabel}>Service Charge</span>
                          <span className={styles.staffMoney}>₹{(t?.serviceCharge || 0).toFixed(2)}</span>
                        </span>
                        <span className={styles.staffFigure}>
                          <span className={styles.miniLabel}>Received</span>
                          <span className={styles.staffMoney}>₹{((t?.cash || 0) + (t?.upi || 0)).toFixed(2)}</span>
                          <span className={styles.staffMeta}>Total ₹{(t?.totalAmount || 0).toFixed(2)}</span>
                        </span>
                        {att ? (
                          att.lateMinutes > 0 ? (
                            <span className={`${styles.attChip} ${styles.attLate}`}>Late {att.lateMinutes} min<span className={styles.attSub}>in {att.loginTime}</span></span>
                          ) : (
                            <span className={`${styles.attChip} ${styles.attPresent}`}>Present<span className={styles.attSub}>in {att.loginTime}</span></span>
                          )
                        ) : todayIsWorkingDay ? (
                          <span className={`${styles.attChip} ${styles.attAbsent}`}>Absent</span>
                        ) : (
                          <span className={`${styles.attChip} ${styles.attOff}`}>Not marked</span>
                        )}
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className={`${styles.panel} ${styles.bentoPanel} lg:col-span-5`} data-reveal aria-label="Performance analysis">
            <div className={styles.panelHead}>
              <span className={styles.panelIcon} aria-hidden="true"><Sparkles size={19} /></span>
              <div className="min-w-0 flex-1">
                <h4 className={styles.panelTitle}>Performance Analysis</h4>
                <p className={styles.panelSub}>{isAdmin ? "Centre" : "Your work"} · today vs yesterday</p>
              </div>
              <a href="/dashboard/staff-performance" className={styles.openLink}>Open <ArrowUpRight size={14} /></a>
            </div>
            <div className={styles.analysisGrid}>
              {[
                { label: "Entries (bills)", today: analysisToday.bills, yesterday: analysisYesterday.bills, money: false },
                { label: "Service Charge", today: analysisToday.serviceCharge, yesterday: analysisYesterday.serviceCharge, money: true },
                { label: "Total Amount", today: analysisToday.totalAmount, yesterday: analysisYesterday.totalAmount, money: true },
              ].map((row) => (
                <div key={row.label} className={styles.analysisCard}>
                  <p className={styles.miniLabel}>{row.label}</p>
                  <p className={styles.analysisValue}>{row.money ? `₹${row.today.toFixed(2)}` : row.today}</p>
                  <p className={styles.analysisMeta}>
                    Yesterday {row.money ? `₹${row.yesterday.toFixed(2)}` : row.yesterday}
                    <span className={row.today >= row.yesterday ? styles.changeUp : styles.changeDown}>
                      {changeLabel(row.today, row.yesterday)}
                    </span>
                  </p>
                </div>
              ))}
            </div>
            <ul className={styles.rowList}>
              <li className={styles.rowItem}>
                <span className={styles.summaryLabel}>Month to date · entries</span>
                <span className={styles.summaryValue}>{analysisMonth.bills} bills · {analysisMonth.services} services</span>
              </li>
              <li className={styles.rowItem}>
                <span className={styles.summaryLabel}>Month to date · service charge</span>
                <span className={styles.summaryValue}>₹{analysisMonth.serviceCharge.toFixed(2)}</span>
              </li>
              <li className={styles.rowItem}>
                <span className={styles.summaryLabel}>Month to date · total amount</span>
                <span className={styles.summaryValue}>₹{analysisMonth.totalAmount.toFixed(2)}</span>
              </li>
              <li className={styles.rowItem}>
                <span className={styles.summaryLabel}>{isAdmin ? "Top staff today" : "Your service charge today"}</span>
                <span className={styles.summaryValue}>
                  {topStaffToday
                    ? isAdmin
                      ? `${topStaffToday.staffName} · ₹${topStaffToday.serviceCharge.toFixed(2)}`
                      : `₹${topStaffToday.serviceCharge.toFixed(2)}`
                    : "No entries yet"}
                </span>
              </li>
            </ul>
          </section>
        </div>

        {/* ===== Bento panels (dashboard rework 2026-12-29) =====
            Every figure below is the same state/calculation the dashboard
            already used — presentation only, no new data sources. */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Latest Billed Entry — same data + staff filter as the header popup */}
          <section className={`${styles.panel} ${styles.bentoPanel} lg:col-span-5`} data-reveal aria-label="Latest billed entry">
            <div className={styles.panelHead}>
              <span className={styles.panelIcon} aria-hidden="true"><History size={19} /></span>
              <div className="min-w-0 flex-1">
                <h4 className={styles.panelTitle}>Latest Billed Entry</h4>
                <p className={styles.panelSub}>Most recent bill{latestEntryStaff === "ALL" ? " from all staff" : ` by ${latestEntryStaff}`}</p>
              </div>
              <button type="button" onClick={() => void refreshLatestEntry(latestEntryStaff)} className={styles.ghostButton} aria-label="Refresh latest entry" title="Refresh">
                <RefreshCw size={14} className={latestEntryLoading ? styles.spinning : undefined} />
              </button>
            </div>
            <select
              value={latestEntryStaff}
              onChange={(e) => void handleLatestEntryStaffChange(e.target.value)}
              className={styles.selectInput}
              aria-label="Filter latest entry by staff"
            >
              <option value="ALL">All Staff — Latest Entry</option>
              {latestEntryStaffList.map((staff) => (
                <option key={staff} value={staff}>{staff}</option>
              ))}
            </select>
            {latestEntryLoading && !latestEntry ? (
              <div className={styles.emptyState}>Loading latest entry…</div>
            ) : latestEntry ? (
              <div className={styles.innerCard}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className={styles.miniLabel}>Staff</p>
                    <p className="truncate text-sm font-bold">{latestEntry.staffName}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={styles.miniLabel}>Total</p>
                    <p className={styles.bigMoney}>₹{latestEntry.totalAmount.toFixed(2)}</p>
                  </div>
                </div>
                <div className="mt-3">
                  <p className={styles.miniLabel}>Service</p>
                  <p className="text-sm font-semibold">{latestEntry.serviceName}</p>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <p className={styles.miniLabel}>Customer</p>
                    <p className="truncate text-xs font-semibold">{latestEntry.customerName}</p>
                  </div>
                  <div className="min-w-0">
                    <p className={styles.miniLabel}>Mobile</p>
                    <p className="truncate text-xs font-semibold">{latestEntry.phone}</p>
                  </div>
                  <div className={styles.miniBox}>
                    <p className={styles.miniLabel}>Paid</p>
                    <p className="text-sm font-bold text-emerald-600">₹{latestEntry.totalPaid.toFixed(2)}</p>
                  </div>
                  <div className={styles.miniBox}>
                    <p className={styles.miniLabel}>Balance</p>
                    <p className={`text-sm font-bold ${latestEntry.balance > 0 ? "text-rose-600" : "text-emerald-600"}`}>₹{latestEntry.balance.toFixed(2)}</p>
                  </div>
                </div>
                <p className={`${styles.mutedText} mt-3 text-[11px]`}>{latestEntry.dateTime}</p>
              </div>
            ) : (
              <div className={styles.emptyState}>
                <History size={22} aria-hidden="true" />
                <p>No billed entries yet.</p>
                <a href="/dashboard/service-entry" className={styles.emptyLink}>Create the first entry</a>
              </div>
            )}
          </section>

          {/* Notices — same active notices + staff announcements as the bell */}
          {canSeeNotices && (<section className={`${styles.panel} ${styles.bentoPanel} lg:col-span-4`} data-reveal aria-label="Notices">
            <div className={styles.panelHead}>
              <span className={styles.panelIcon} aria-hidden="true"><Megaphone size={19} /></span>
              <div className="min-w-0 flex-1">
                <h4 className={styles.panelTitle}>അറിയിപ്പുകൾ</h4>
                <p className={styles.panelSub}>{activeNotices.length} active{announcements.length > 0 ? ` · ${announcements.length} staff message${announcements.length === 1 ? "" : "s"}` : ""}</p>
              </div>
              {bellCount > 0 && <span className={styles.countBadge}>{bellCount > 99 ? "99+" : bellCount}</span>}
            </div>
            {activeNotices.length === 0 && announcements.length === 0 ? (
              <div className={styles.emptyState}>
                <CheckCircle2 size={22} aria-hidden="true" />
                <p>No new notifications. All clear!</p>
              </div>
            ) : (
              <ul className={styles.rowList}>
                {activeNotices.slice(0, 4).map((notice, index) => {
                  const left = bellDaysLeft(notice, bellToday);
                  return (
                    <li key={`${notice.title}-${index}`} className={styles.rowItem}>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-bold leading-snug">{notice.title}</p>
                        <p className={`mt-0.5 text-[11px] font-semibold ${left !== null && left <= 1 ? "text-rose-600" : styles.mutedText}`}>
                          {bellDateLabel(notice, bellToday)}
                        </p>
                      </div>
                      {notice.link && (
                        <a href={notice.link} target="_blank" rel="noopener noreferrer" className={styles.ghostButton} aria-label={`Open official website for ${notice.title}`} title="ഔദ്യോഗിക വെബ്സൈറ്റ് തുറക്കുക">
                          <ExternalLink size={14} />
                        </a>
                      )}
                    </li>
                  );
                })}
                {announcements.slice(0, 3).map((item) => (
                  <li key={item.id} className={styles.rowItem}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-bold">{item.title}</p>
                      {item.content && <p className={`${styles.mutedText} mt-0.5 line-clamp-2 text-[11px]`}>{item.content}</p>}
                    </div>
                    <span className={`${styles.mutedText} shrink-0 text-[10px]`}>{item.date}</span>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => router.push("/dashboard/notices")} className={styles.panelFooterButton}>
              എല്ലാ അറിയിപ്പുകളും കാണൂ
            </button>
          </section>)}

          {/* Pending credit — same list + verify flow as the credit popup */}
          <section className={`${styles.panel} ${styles.bentoPanel} lg:col-span-3`} data-reveal aria-label="Pending credit">
            <div className={styles.panelHead}>
              <span className={styles.panelIcon} aria-hidden="true"><ShieldCheck size={19} /></span>
              <div className="min-w-0 flex-1">
                <h4 className={styles.panelTitle}>{canViewAllCredits ? "All Staff Credit" : "Your Credit"}</h4>
                <p className={styles.panelSub}>{pendingCreditBills.length} pending bill{pendingCreditBills.length === 1 ? "" : "s"}</p>
              </div>
            </div>
            {pendingCreditBills.length === 0 ? (
              <div className={styles.emptyState}>
                <CheckCircle2 size={22} aria-hidden="true" />
                <p>No pending credits. Clean book!</p>
              </div>
            ) : (
              <>
                <p className={`${styles.bigMoney} ${styles.creditTotal}`}>₹{pendingCreditTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                <ul className={styles.rowList}>
                  {pendingCreditBills.slice(0, showAllCreditBills ? pendingCreditBills.length : 3).map((bill: any, index: number) => (
                    <li key={creditBillRef(bill) || index} className={styles.rowItem}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-bold">{creditCustomerName(bill) || "Customer"}</p>
                        {canViewAllCredits && <p className={`${styles.mutedText} truncate text-[11px]`}>Staff: {creditStaffDisplayName(bill) || "Not recorded"}</p>}
                      </div>
                      <span className="shrink-0 text-[13px] font-black text-rose-600">
                        ₹{Number(bill?.owedAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </li>
                  ))}
                </ul>
                {pendingCreditBills.length > 3 && (
                  <button type="button" onClick={() => setShowAllCreditBills((v) => !v)} aria-expanded={showAllCreditBills} className={styles.textButton}>
                    {showAllCreditBills ? "Show less" : `Show all ${pendingCreditBills.length} credits`}
                  </button>
                )}
                {creditVerifyMessage && <p role="status" className="mt-2 rounded-xl bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-800">{creditVerifyMessage}</p>}
                {areStaffCreditsVerified ? (
                  <div role="status" className={styles.verifiedBox}><CheckCircle2 size={18} /> Credit Verified</div>
                ) : (
                  <button type="button" onClick={() => void verifyTodaysCredits()} className={styles.primaryButton}>Verify All Credits</button>
                )}
              </>
            )}
          </section>

          {/* Wallets — always visible now; the Net Wallet stat card and
              this header toggle the opening-balance detail. */}
          <section className={`${styles.panel} ${styles.bentoPanel} lg:col-span-7`} data-reveal aria-label="Wallet balances">
            <div className={styles.panelHead}>
              <span className={styles.panelIcon} aria-hidden="true"><Wallet size={19} /></span>
              <div className="min-w-0 flex-1">
                <h4 className={styles.panelTitle}>Wallet Balances</h4>
                <p className={styles.panelSub}>Net <span className={netWalletBalance < 0 ? "font-black text-rose-600" : "font-black text-emerald-600"}>₹{netWalletBalance.toFixed(2)}</span> across {wallets.length} wallet{wallets.length === 1 ? "" : "s"}</p>
              </div>
              <button type="button" onClick={() => setShowWalletDetails(!showWalletDetails)} aria-expanded={showWalletDetails} className={styles.ghostButton} title={showWalletDetails ? "Hide opening balances" : "Show opening balances"}>
                {showWalletDetails ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
            </div>
            {wallets.length === 0 ? (
              <div className={styles.emptyState}>
                <Wallet size={22} aria-hidden="true" />
                <p>No wallets set up yet.</p>
                <a href="/dashboard/wallet-management" className={styles.emptyLink}>Open Wallet Management</a>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {wallets.map((w) => (
                  <div key={w.id} className={styles.walletCard}>
                    <span className={styles.miniLabel}>{w.name}</span>
                    <span className={`mt-1 block text-lg font-black ${w.currentBalance < 0 ? "text-rose-500" : "text-emerald-600"}`}>
                      ₹{w.currentBalance.toFixed(2)}
                    </span>
                    {showWalletDetails && (
                      <span className={`${styles.mutedText} mt-1 block text-[11px]`}>
                        Opening ₹{w.openingBalance.toFixed(2)}
                        {w.lastUpdated ? <><br />Updated {String(w.lastUpdated).slice(0, 10)}</> : null}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Centre pulse — the same headline figures, one glance */}
          <section className={`${styles.panel} ${styles.bentoPanel} lg:col-span-5`} data-reveal aria-label="Centre summary">
            <div className={styles.panelHead}>
              <span className={styles.panelIcon} aria-hidden="true"><IndianRupee size={19} /></span>
              <div className="min-w-0 flex-1">
                <h4 className={styles.panelTitle}>Centre at a Glance</h4>
                <p className={styles.panelSub}>{todayDate}</p>
              </div>
            </div>
            <ul className={styles.rowList}>
              <li className={styles.rowItem}><span className={styles.summaryLabel}>Entries recorded</span><span className={styles.summaryValue}>{todayEntriesCount}</span></li>
              <li className={styles.rowItem}><span className={styles.summaryLabel}>Completed</span><span className={styles.summaryValue}>{completedTodayCount}</span></li>
              <li className={styles.rowItem}><span className={styles.summaryLabel}>Cash collection</span><span className={styles.summaryValue}>₹{totalCashCollection.toFixed(2)}</span></li>
              <li className={styles.rowItem}><span className={styles.summaryLabel}>Net wallet balance</span><span className={`${styles.summaryValue} ${netWalletBalance < 0 ? "text-rose-600" : "text-emerald-600"}`}>₹{netWalletBalance.toFixed(2)}</span></li>
              <li className={styles.rowItem}><span className={styles.summaryLabel}>Pending credit</span><span className={`${styles.summaryValue} ${pendingCreditTotal > 0 ? "text-rose-600" : ""}`}>₹{pendingCreditTotal.toFixed(2)}</span></li>
              <li className={styles.rowItem}><span className={styles.summaryLabel}>Active notices</span><span className={styles.summaryValue}>{activeNotices.length}</span></li>
            </ul>
          </section>
        </div>

        {/* Quick Launch Tools moved to their own Tools page
            (/dashboard/tools-hub, sidebar "Tools") on 2026-12-29. */}
        <div className={`${styles.panel} p-4 sm:p-5`} data-reveal>
          <div
            onClick={() => setShowServiceDirectory(!showServiceDirectory)}
            className="flex items-center justify-between cursor-pointer select-none"
          >
            <div className="flex items-center gap-3">
              <span className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest bg-indigo-50 px-3 py-1 rounded-full">
                Service Directory
              </span>
              <h4 className={styles.panelTitle}>Quickly Access Any Service</h4>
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
                  className={styles.searchInput}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {filteredServices.length === 0 ? (
                  <div className={`${styles.emptyState} col-span-full`}>No services with URLs found matching your search.</div>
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
                        <p className="text-sm font-semibold truncate">{service.title}</p>
                        <p className={`${styles.mutedText} text-[10px] mt-0.5 truncate`}>{service.note}</p>
                      </div>
                      <ArrowUpRight size={16} className="text-slate-400 shrink-0 group-hover:text-indigo-600 transition" />
                    </a>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <footer className={styles.dashFooter}>
          <span>AKSHAYA POOKIPARAMB · Staff Dashboard</span>
          <span aria-hidden="true">✦</span>
          <a href="/dashboard/tools-hub">Tools</a>
          <a href="/dashboard/service-entry">Service Entry</a>
          <a href="/dashboard/notices">അറിയിപ്പുകൾ</a>
        </footer>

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
