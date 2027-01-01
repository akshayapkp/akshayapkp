"use client";

import { confirmPopup } from "@/lib/components/AppPopup";
import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { gateLocalStoreForEpoch, mergeGatedStore, writeSharedStoreToLocal } from "@/app/dashboard/lib/freshStart";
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
  ClipboardList,
  Clock,
  CalendarDays,
  RefreshCw,
  IndianRupee,
  ShieldCheck,
  Pencil,
  Plus,
  GripVertical,
  X,
  Check,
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
import VisitorsCard from "./components/VisitorsCard";
import FreeApiStaff from "./components/FreeApiStaff";
import { useKeralaToday } from "@/app/components/useKeralaToday";
import { FestivalConfetti, FestivalGarland, FestivalDismissButton, FestivalThemeToggle, useFestivalState } from "../FestivalCelebration";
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
import {
  MAX_DASHBOARD_CARDS, dashboardCardTargets, dashboardCardsForUser,
  dashboardCardsOrDefault, isExternalCardHref, moveDashboardCard,
  normalizeDashboardCardHref, personalCardsKey,
  reorderVisibleDashboardCards, visibleAnnouncements,
  visibleDashboardCards, withPersonalDashboardCards,
  type DashboardCard, type HubData,
} from "@/lib/quick-hub";
import { loadHubData, readLocalHubData, saveHubData } from "@/lib/quick-hub-store";
import { featureIcon } from "@/app/components/feature-icons";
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
import {
  finalizeBillingStore, mergeBillingArrays,
} from "./lib/billingLedger";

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
  const notificationRef = useRef<HTMLDivElement>(null);
  const notificationButtonRef = useRef<HTMLButtonElement>(null);
  const [notificationPopupPosition, setNotificationPopupPosition] = useState({ top: 0, left: 0 });

  const [latestEntry, setLatestEntry] = useState<LatestEntry | null>(null);
  const [latestEntryStaff, setLatestEntryStaff] = useState("ALL");
  const [latestEntryStaffList, setLatestEntryStaffList] = useState<string[]>([]);
  const [latestEntryLoading, setLatestEntryLoading] = useState(false);

  // Latest Billed Entry visibility follows the Feature Permissions page.
  // The two permissions are independent: Accountant Access controls Accountant/
  // Account Staff users, while Staff Access controls Staff users.
  const [latestEntryPermission, setLatestEntryPermission] = useState({
    accountantAccess: true,
    staffAccess: true,
  });

  const [announcements, setAnnouncements] = useState<any[]>([]);

  /* Dashboard quick boxes (Addition 6): admin common list + personal
     per-login list, synced via Quick Hub row. Staff arrange/add only
     their own panel; admin chooses Common vs My panel. Extras wrap
     to rows below the quick row, above the stats. Drag = pointer
     events on the grip handle (mouse + touch), live reorder with
     FLIP animation for the other boxes, order saved on drop.
     Dashboard sections/widgets below stay in fixed order on purpose:
     they are unequal-span money/staff panels, dragging them would
     break the layout — quick boxes are the draggable layer. */
  const [hubData, setHubData] = useState<HubData | null>(null);
  const [hubSyncOk, setHubSyncOk] = useState(false);
  const [cardPermissions, setCardPermissions] = useState(() => mergePermissions([]));
  const [cardRole, setCardRole] = useState("staff");
  const [cardUsername, setCardUsername] = useState("");
  const [cardScope, setCardScope] = useState<"common" | "personal">("personal");
  const [arrangeMode, setArrangeMode] = useState(false);
  const [cardNotice, setCardNotice] = useState("");
  const [cardPickerOpen, setCardPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerMode, setPickerMode] = useState<"internal" | "external">("internal");
  const [pickerExtName, setPickerExtName] = useState("");
  const [pickerExtUrl, setPickerExtUrl] = useState("");
  const [pickerError, setPickerError] = useState("");
  const scopeInitRef = useRef(false);
  const arrangeRef = useRef(false);
  arrangeRef.current = arrangeMode;

  const applyHubData = (
    data: HubData,
    permissions: ReturnType<typeof mergePermissions>,
    role: string,
    username: string,
  ) => {
    setHubData(data);
    setCardPermissions(permissions);
    setCardRole(role);
    setCardUsername(username);
    if (!scopeInitRef.current) {
      scopeInitRef.current = true;
      const isAdminUser = role.trim().toLowerCase() === "admin";
      const hasPersonal =
        data.personalDashboardCards?.[personalCardsKey(username)] !== undefined;
      setCardScope(isAdminUser && !hasPersonal ? "common" : "personal");
    }
  };

  const refreshDashboardCards = async () => {
    if (arrangeRef.current) return; // never clobber an in-progress arrange
    try {
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
      const role = String(user.role || "staff");
      const username = String(user.username || "");
      const localPermissions = mergePermissions(
        JSON.parse(localStorage.getItem("role_feature_permissions") || "[]")
      );
      applyHubData(readLocalHubData(), localPermissions, role, username);
      const [hub, permRow] = await Promise.all([
        loadHubData(),
        supabase.from("feature_permissions").select("permissions").eq("id", 1).maybeSingle(),
      ]);
      setHubSyncOk(hub.synced);
      applyHubData(
        hub.data,
        permRow.error ? localPermissions : mergePermissions(permRow.data?.permissions),
        role,
        username,
      );
    } catch {
      try {
        const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
        applyHubData(
          readLocalHubData(),
          mergePermissions(JSON.parse(localStorage.getItem("role_feature_permissions") || "[]")),
          String(user.role || "staff"),
          String(user.username || ""),
        );
      } catch {
        setHubData({ announcements: [], quickLinks: [] });
      }
    }
  };
  useEffect(() => {
    void refreshDashboardCards();
    const onFocus = () => { void refreshDashboardCards(); refreshAnnouncements(); };
    const onVisibility = () => { if (document.visibilityState === "visible") onFocus(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isCardAdmin = cardRole.trim().toLowerCase() === "admin";
  const effectiveCardScope = isCardAdmin ? cardScope : "personal";
  /* Full list for the scope being viewed/edited (personal starts
     from effective cards; first save creates the personal copy). */
  const scopeCards: DashboardCard[] = !hubData
    ? []
    : effectiveCardScope === "common"
      ? dashboardCardsOrDefault(hubData)
      : dashboardCardsForUser(hubData, cardUsername).cards;
  const dashboardCards: DashboardCard[] | null = !hubData
    ? null
    : visibleDashboardCards(scopeCards, cardPermissions, cardRole);
  const cardsCustomized = !!hubData && (
    effectiveCardScope === "common"
      ? hubData.dashboardCards !== undefined
      : hubData.personalDashboardCards?.[personalCardsKey(cardUsername)] !== undefined
  );

  const saveScopeCards = async (nextFull: DashboardCard[], message: string) => {
    if (!hubData) return;
    const next = effectiveCardScope === "common"
      ? { ...hubData, dashboardCards: nextFull }
      : withPersonalDashboardCards(hubData, cardUsername, nextFull);
    setHubData(next);
    const synced = await saveHubData(next, hubSyncOk);
    setHubSyncOk(synced);
    setCardNotice(
      synced
        ? `${message}${effectiveCardScope === "personal" ? " Only your panel changed." : " Shows on every centre computer."}`
        : `${message} Saved on this computer only — sync will retry.`,
    );
    window.setTimeout(() => setCardNotice(""), 4200);
  };

  /* Drag state: pointer-driven, live reorder of the visible list. */
  const [dragCardId, setDragCardId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [dragOrder, setDragOrder] = useState<DashboardCard[] | null>(null);
  const dragRef = useRef<{
    id: string; startX: number; startY: number; moved: boolean;
  } | null>(null);
  const cardElRefs = useRef(new Map<string, HTMLDivElement>());
  const flipRectsRef = useRef<Map<string, DOMRect> | null>(null);
  const displayCards = dragOrder ?? dashboardCards;

  /* FLIP: after a live reorder, glide non-dragged boxes from their
     old positions to the new ones. */
  useLayoutEffect(() => {
    const prev = flipRectsRef.current;
    flipRectsRef.current = null;
    if (!prev) return;
    cardElRefs.current.forEach((el, id) => {
      if (id === dragRef.current?.id) return;
      const before = prev.get(id);
      if (!before) return;
      const now = el.getBoundingClientRect();
      const dx = before.left - now.left;
      const dy = before.top - now.top;
      if (dx || dy) {
        el.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }],
          { duration: 340, easing: "cubic-bezier(.22,1.45,.36,1)" } /* spring out of the way */,
        );
      }
    });
  }, [dragOrder, dashboardCards]);

  const captureCardRects = () => {
    const rects = new Map<string, DOMRect>();
    cardElRefs.current.forEach((el, id) => rects.set(id, el.getBoundingClientRect()));
    return rects;
  };

  const onCardDragStart = (card: DashboardCard) => (e: React.PointerEvent) => {
    if (!arrangeMode || !dashboardCards) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { id: card.id, startX: e.clientX, startY: e.clientY, moved: false };
    setDragCardId(card.id);
    setDragOffset({ x: 0, y: 0 });
    setDragOrder(dashboardCards);
  };
  const onCardDragMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !dragOrder) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    setDragOffset({ x: dx, y: dy });
    /* Live reorder: when the dragged centre enters another box,
       swap into its slot (FLIP animates the rest). */
    const draggedEl = cardElRefs.current.get(drag.id);
    if (!draggedEl) return;
    const rect = draggedEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const from = dragOrder.findIndex((c) => c.id === drag.id);
    let to = -1;
    dragOrder.forEach((c, i) => {
      if (c.id === drag.id) return;
      const el = cardElRefs.current.get(c.id);
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) to = i;
    });
    if (to >= 0 && from >= 0 && to !== from) {
      flipRectsRef.current = captureCardRects();
      const next = [...dragOrder];
      const [movedCard] = next.splice(from, 1);
      next.splice(to, 0, movedCard);
      setDragOrder(next);
      /* Keep the dragged box under the pointer after its slot
         moves: shift origin/offset by the slot delta. */
      const before = flipRectsRef.current.get(drag.id);
      const offsetAtSwap = { x: dx, y: dy };
      requestAnimationFrame(() => {
        const el = cardElRefs.current.get(drag.id);
        if (el && before && dragRef.current) {
          const now = el.getBoundingClientRect();
          const slotDx = now.left - before.left;
          const slotDy = now.top - before.top;
          dragRef.current.startX += slotDx;
          dragRef.current.startY += slotDy;
          setDragOffset({ x: offsetAtSwap.x - slotDx, y: offsetAtSwap.y - slotDy });
        }
      });
    }
  };
  const [droppingCardId, setDroppingCardId] = useState<string | null>(null);
  const onCardDragEnd = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.moved && dragOrder) {
      const nextFull = reorderVisibleDashboardCards(
        scopeCards,
        dragOrder.map((c) => c.id),
      );
      void saveScopeCards(nextFull, "Box order saved.");
      /* Snap to grid: spring the dropped box from the pointer
         offset into its slot, then release the drag order. */
      setDroppingCardId(drag.id);
      setDragCardId(null);
      setDragOffset({ x: 0, y: 0 });
      window.setTimeout(() => {
        setDroppingCardId(null);
        setDragOrder(null);
      }, 340);
      return;
    }
    setDragCardId(null);
    setDragOffset({ x: 0, y: 0 });
    setDragOrder(null);
  };
  const moveCardByKeyboard = (card: DashboardCard, direction: -1 | 1) => {
    if (!dashboardCards) return;
    const nextVisible = moveDashboardCard(dashboardCards, card.id, direction);
    if (nextVisible === dashboardCards) return;
    flipRectsRef.current = captureCardRects();
    void saveScopeCards(
      reorderVisibleDashboardCards(scopeCards, nextVisible.map((c) => c.id)),
      "Box order saved.",
    );
  };
  const removeDashboardCard = async (card: DashboardCard) => {
    if (!await confirmPopup(`Remove "${card.label}" from ${effectiveCardScope === "personal" ? "your panel" : "everyone's dashboard"}?`)) return;
    void saveScopeCards(scopeCards.filter((c) => c.id !== card.id), "Box removed.");
  };
  const addDashboardCard = (card: DashboardCard) => {
    if (scopeCards.some((c) => c.href === card.href)) {
      setPickerError("That box is already on the dashboard.");
      return;
    }
    if (scopeCards.length >= MAX_DASHBOARD_CARDS) {
      setPickerError(`Maximum ${MAX_DASHBOARD_CARDS} boxes. Remove one first.`);
      return;
    }
    setCardPickerOpen(false);
    setPickerError("");
    void saveScopeCards([...scopeCards, card], `"${card.label}" added.`);
  };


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
  const bellToday = useKeralaToday();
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

    };
    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      clearInterval(timer);
    };
  }, []);

  // Same anchored-popup model as the calendar: right below the bell,
  // zoom-compensated, Esc/outside-click close.
  useLayoutEffect(() => {
  if (!isNotificationsOpen) return;

  const updateNotificationPopupPosition = () => {
    const button = notificationButtonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    // Screen-fit CSS zoom: rect is visual px, fixed top/left inside
    // the zoomed tree render scaled again — divide by zoom to anchor.
    const zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
    const popupWidth = Math.min(384, window.innerWidth - 24) * zoom;
    const left = Math.max(12, Math.min(rect.right - popupWidth, window.innerWidth - popupWidth - 12));
    setNotificationPopupPosition({ top: (rect.bottom + 8) / zoom, left: left / zoom });
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") setIsNotificationsOpen(false);
  };
  updateNotificationPopupPosition();
  // Header settles/shrinks a few px just after opening; re-anchor so
  // the popup stays exactly under the bell (8px gap, right-aligned).
  const settleTimers = [120, 400].map(ms => window.setTimeout(updateNotificationPopupPosition, ms));
  window.addEventListener("resize", updateNotificationPopupPosition);
  window.addEventListener("scroll", updateNotificationPopupPosition, true);
  document.addEventListener("keydown", onKey);
  return () => {
    settleTimers.forEach(timer => window.clearTimeout(timer));
    window.removeEventListener("resize", updateNotificationPopupPosition);
    window.removeEventListener("scroll", updateNotificationPopupPosition, true);
    document.removeEventListener("keydown", onKey);
  };
  }, [isNotificationsOpen]);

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

      // Fresh Start gate: if Admin cleared accounts centrally since
      // this PC last synced, drop its pre-clear rows and mirror the
      // cleared store into localStorage (empties included) so the
      // dashboard, wallet and credit reads on this PC start at zero.
      let gatedPerformance = localPerformance;
      let gatedServices = localServices;
      if (remoteStore) {
        const localStore: Record<string, any[]> = {};
        for (const key of ["managedServices", "managedWallets", "walletTransactions", "managedCustomers", "savedBillsList", "serviceEntries", "smart_akshaya_bills", "performanceRecords", "billedServicesData", "deletedBillIds", "billNumberRegistry", "billingTombstones", "freshStartEpoch"]) {
          localStore[key] = readLocalArray(key);
        }
        const gate = gateLocalStoreForEpoch(remoteStore, localStore);
        if (gate.isNewer) {
          // Finalize the mirror too: tombstoned/superseded rows must
          // not be written back into this PC's localStorage. Tombstones
          // union by strength (mergeGatedStore alone is local-wins).
          const mirror = mergeGatedStore(remoteStore, gate.local);
          mirror.billingTombstones = mergeBillingArrays(
            parseArray(remoteStore.billingTombstones),
            readLocalArray("billingTombstones"), "billingTombstones");
          writeSharedStoreToLocal(finalizeBillingStore(mirror));
          gatedPerformance = Array.isArray(gate.local.performanceRecords) ? gate.local.performanceRecords : [];
          gatedServices = Array.isArray(gate.local.serviceEntries) ? gate.local.serviceEntries : [];
        }
      }

      // Finalized merge of the GATED local rows: deleted/tombstoned/
      // superseded edit-settle rows never show as the latest entry,
      // and pre-clear rows never reappear after a Fresh Start.
      const finalized = finalizeBillingStore({
        performanceRecords: mergeBillingArrays(
          parseArray(remoteStore?.performanceRecords), gatedPerformance,
          "performanceRecords", { localWins: false }),
        serviceEntries: mergeBillingArrays(
          parseArray(remoteStore?.serviceEntries), gatedServices,
          "serviceEntries", { localWins: false }),
        deletedBillIds: [
          ...parseArray(remoteStore?.deletedBillIds),
          ...readLocalArray("deletedBillIds"),
        ],
        billingTombstones: mergeBillingArrays(
          parseArray(remoteStore?.billingTombstones),
          readLocalArray("billingTombstones"), "billingTombstones"),
      });
      const performanceRecords = finalized.performanceRecords || [];
      const serviceEntries = finalized.serviceEntries || [];

      const mergedPerformance = new Map<string, any>();

      performanceRecords.forEach((record: any, index: number) => {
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
      serviceEntries.forEach((entry: any, index: number) => {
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

  /* Top strip cards come from Quick Hub (admin-customized, synced,
     permission-filtered above). Defaults = the original five. */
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

          <div data-testid="dashboard-topbar-cluster" className="flex items-center gap-1.5 rounded-2xl border border-violet-200/70 bg-white/70 p-1 shadow-sm backdrop-blur dark:border-white/10 dark:bg-white/5" style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0, position: "relative", zIndex: 50, visibility: "visible", opacity: 1 }}>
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
                data-testid="notification-bell"
                aria-haspopup="dialog"
                aria-expanded={isNotificationsOpen}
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
                data-testid="notification-popup"
                role="dialog"
                aria-label="അറിയിപ്പുകൾ"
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

          </div>
        </div>
        <div className={`${styles.welcome} ${styles.rise} relative overflow-hidden px-5 py-4 text-white sm:px-6 sm:py-5`} style={{ "--delay": "70ms" } as React.CSSProperties}>
          <span className={styles.heroRing} aria-hidden="true" />
          <span className="pointer-events-none absolute inset-0" data-parallax="0.03" aria-hidden="true"><span className={`${styles.heroOrb} ${styles.heroOrbA}`} /></span>
          <span className="pointer-events-none absolute inset-0" data-parallax="0.055" aria-hidden="true"><span className={`${styles.heroOrb} ${styles.heroOrbB}`} /></span>
          <span className="pointer-events-none absolute inset-0" data-parallax="0.08" aria-hidden="true"><span className={`${styles.heroOrb} ${styles.heroOrbC}`} /></span>
          <HairlineLines />
          <FestivalGarland active={activeFestival} small />
          <FestivalConfetti active={activeFestival} surface="dashboard" delayMs={700} />
          <InteractiveFestivalParticles state={festivalState} surface="dashboard" />
          {/* Festival Auto/Off stays here. The floating Animation
              ON/OFF pill was removed from the dashboard (2026-12-30):
              fixed at bottom-left it sat over the sidebar and covered
              Settings/user area. Homepage keeps its own pill. */}
          <FestivalThemeToggle />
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

        {/* Visitors Count card (2026-12-31): today + now online,
            opens the full Visitors page. Feature-Permissions gated
            inside the component. */}
        <VisitorsCard />

        {/* Free-API staff widgets (2027-01-01): Portal Health,
            Deadline Radar, UIDAI alerts — hide when off/no data. */}
        <FreeApiStaff />

        {/* Quick boxes — favourite tools/pages + outside links.
            Extras wrap to rows below, above the stats. Arrange mode:
            drag boxes (others spring out of the way, snap to grid
            on drop), add/remove boxes. Staff = own panel only;
            admin chooses Common vs My panel. Also editable in
            Quick Hub → Dashboard Cards. */}
        {dashboardCards !== null && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {cardNotice && (
              <span role="status" className="mr-auto rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-black text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                {cardNotice}
              </span>
            )}
            {arrangeMode && isCardAdmin && (
              <span className="flex overflow-hidden rounded-full border border-violet-200 bg-white/80 text-[11px] font-black dark:border-white/15 dark:bg-white/10" role="tablist" aria-label="Box scope">
                <button type="button" onClick={() => setCardScope("common")} aria-pressed={cardScope === "common"}
                  className={`px-3 py-1.5 transition ${cardScope === "common" ? "bg-violet-600 text-white" : "text-violet-700 dark:text-violet-200"}`}>
                  Common — everyone
                </button>
                <button type="button" onClick={() => setCardScope("personal")} aria-pressed={cardScope === "personal"}
                  className={`px-3 py-1.5 transition ${cardScope === "personal" ? "bg-violet-600 text-white" : "text-violet-700 dark:text-violet-200"}`}>
                  My panel only
                </button>
              </span>
            )}
            {arrangeMode && !isCardAdmin && (
              <span className="rounded-full bg-violet-50 px-3 py-1.5 text-[11px] font-black text-violet-700 dark:bg-violet-950 dark:text-violet-200">
                My panel only — others unaffected
              </span>
            )}
            <button type="button" onClick={() => setArrangeMode((v) => !v)} aria-pressed={arrangeMode}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-black shadow-sm backdrop-blur transition hover:-translate-y-0.5 ${
                arrangeMode
                  ? "border-emerald-500 bg-emerald-600 text-white"
                  : "border-violet-200 bg-white/80 text-violet-700 dark:border-white/15 dark:bg-white/10 dark:text-violet-200"
              }`}>
              {arrangeMode ? <Check size={11} aria-hidden="true" /> : <GripVertical size={11} aria-hidden="true" />}
              {arrangeMode ? "Done arranging" : isCardAdmin ? "Arrange boxes" : "Arrange my boxes"}
              {!arrangeMode && !cardsCustomized ? " (original five)" : ""}
            </button>
            <a href="/dashboard/quick-hub?tab=cards"
              className="inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-white/80 px-3 py-1.5 text-[11px] font-black text-violet-700 shadow-sm backdrop-blur transition hover:-translate-y-0.5 hover:bg-violet-50 dark:border-white/15 dark:bg-white/10 dark:text-violet-200">
              <Pencil size={11} aria-hidden="true" /> Quick Hub
            </a>
          </div>
        )}
        {arrangeMode && (
          <p className="text-right text-[11px] font-bold text-slate-500 dark:text-slate-400">
            Drag a box by its grip — others spring out of the way. Order saves on drop
            {effectiveCardScope === "personal" ? " to your panel only." : " for everyone."}
          </p>
        )}
        {dashboardCards === null ? (
          <div aria-hidden="true" className={`${styles.quickStrip} ${styles.rise}`} style={{ "--delay": "110ms" } as React.CSSProperties}>
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className={`${styles.quickAction} animate-pulse opacity-50`}>
                <span className={styles.quickIcon} />
                <span className="min-w-0">
                  <span className={styles.quickLabel}>Loading…</span>
                  <span className={styles.quickSub}>Quick boxes</span>
                </span>
              </span>
            ))}
          </div>
        ) : (
          <>
            {(displayCards?.length ?? 0) === 0 && !arrangeMode && (
              <p className="rounded-2xl border border-dashed border-violet-300 bg-white/70 px-4 py-3 text-center text-xs font-bold text-slate-500 backdrop-blur dark:border-white/20 dark:bg-white/5 dark:text-slate-300">
                No quick boxes for your login. Tap “Arrange my boxes” to add favourites.
              </p>
            )}
            <nav aria-label="Quick actions" className={`${styles.quickStrip} ${styles.rise}`}
              style={{
                "--delay": "110ms",
                "--quick-cols": Math.min(Math.max((displayCards?.length ?? 0) + (arrangeMode ? 1 : 0), 1), 5),
              } as React.CSSProperties}>
              {(displayCards ?? []).map((card) => {
                const Icon = featureIcon(card.icon);
                const external = isExternalCardHref(card.href);
                const dragging = dragCardId === card.id;
                const dropping = droppingCardId === card.id;
                return (
                  <div key={card.id}
                    ref={(el) => {
                      if (el) cardElRefs.current.set(card.id, el);
                      else cardElRefs.current.delete(card.id);
                    }}
                    className="relative"
                    style={{
                      transform: dragging
                        ? `translate(${dragOffset.x}px, ${dragOffset.y}px) scale(1.05) rotate(-1deg)`
                        : undefined,
                      transition: dropping
                        ? "transform 340ms cubic-bezier(.22,1.45,.36,1)"
                        : undefined,
                      zIndex: dragging || dropping ? 30 : undefined,
                      filter: dragging ? "drop-shadow(0 24px 34px rgba(60,20,120,.35))" : undefined,
                    }}>
                    <a href={arrangeMode ? undefined : card.href} className={`${styles.quickAction} h-full ${arrangeMode ? "ring-2 ring-violet-300/70 dark:ring-violet-500/50" : ""}`}
                      onClick={(e) => { if (arrangeMode) e.preventDefault(); }}
                      {...(!arrangeMode && external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      title={external ? `${card.label} — opens in a new tab` : card.label}>
                      <span className={styles.quickIcon} aria-hidden="true"><Icon size={19} /></span>
                      <span className="min-w-0">
                        <span className={styles.quickLabel}>{card.label}</span>
                        <span className={styles.quickSub}>{card.sub || (external ? "Opens new tab" : "Open")}</span>
                      </span>
                      {!arrangeMode && (external
                        ? <ExternalLink size={14} className={styles.quickArrow} aria-hidden="true" />
                        : <ArrowUpRight size={15} className={styles.quickArrow} aria-hidden="true" />)}
                    </a>
                    {arrangeMode && (
                      <>
                        <button type="button"
                          aria-label={`Drag ${card.label} to rearrange. Arrow keys move it too.`}
                          title="Drag to rearrange"
                          onPointerDown={onCardDragStart(card)}
                          onPointerMove={onCardDragMove}
                          onPointerUp={onCardDragEnd}
                          onPointerCancel={onCardDragEnd}
                          onKeyDown={(e) => {
                            if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                              e.preventDefault(); moveCardByKeyboard(card, -1);
                            } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                              e.preventDefault(); moveCardByKeyboard(card, 1);
                            }
                          }}
                          className="absolute -left-1.5 -top-1.5 z-20 flex h-7 w-7 cursor-grab touch-none items-center justify-center rounded-full border border-violet-200 bg-white text-violet-600 shadow-md transition hover:scale-110 active:cursor-grabbing dark:border-white/20 dark:bg-slate-800 dark:text-violet-300">
                          <GripVertical size={14} />
                        </button>
                        <button type="button"
                          aria-label={`Remove ${card.label}`}
                          title="Remove box"
                          onClick={() => removeDashboardCard(card)}
                          className="absolute -right-1.5 -top-1.5 z-20 flex h-7 w-7 items-center justify-center rounded-full border border-rose-200 bg-white text-rose-500 shadow-md transition hover:scale-110 hover:bg-rose-50 dark:border-white/20 dark:bg-slate-800">
                          <X size={14} />
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
              {arrangeMode && (
                <button type="button" onClick={() => { setCardPickerOpen(true); setPickerError(""); }}
                  className="flex min-h-[68px] items-center justify-center gap-2 rounded-[20px] border-2 border-dashed border-violet-300 bg-violet-50/60 px-4 py-3 text-sm font-black text-violet-700 transition hover:-translate-y-0.5 hover:bg-violet-100/70 dark:border-violet-500/50 dark:bg-violet-950/40 dark:text-violet-200">
                  <Plus size={18} aria-hidden="true" /> Add box
                </button>
              )}
            </nav>
          </>
        )}

        {/* Add-box picker: favourite tools/pages or outside link */}
        {cardPickerOpen && (
          <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md"
            role="dialog" aria-modal="true" aria-label="Add dashboard box">
            <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/80 bg-white/95 p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900/95">
              <button type="button" onClick={() => setCardPickerOpen(false)} aria-label="Close"
                className="absolute right-4 top-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X size={20} />
              </button>
              <h3 className="mb-1 text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">Add a quick box</h3>
              <p className="mb-4 text-xs font-semibold text-slate-500 dark:text-slate-400">
                {effectiveCardScope === "personal"
                  ? "Adds to your panel only — nobody else's dashboard changes."
                  : "Adds to the common dashboard for everyone."}
              </p>
              <div className="mb-4 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setPickerMode("internal")}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-black transition ${pickerMode === "internal" ? "border-violet-600 bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-200" : "border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400"}`}>
                  Favourite tool / page
                </button>
                <button type="button" onClick={() => setPickerMode("external")}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-black transition ${pickerMode === "external" ? "border-sky-600 bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-200" : "border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400"}`}>
                  Outside link (https)
                </button>
              </div>
              {pickerMode === "internal" ? (
                <>
                  <div className="relative mb-2">
                    <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input value={pickerSearch} onChange={(e) => setPickerSearch(e.target.value)}
                      placeholder="Search tools and pages…" aria-label="Search tools and pages"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-9 pr-3 text-sm font-semibold text-slate-800 outline-none focus:border-violet-400 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100" />
                  </div>
                  <div className="max-h-72 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-1.5 dark:border-slate-700 dark:bg-slate-800/60">
                    {dashboardCardTargets()
                      .filter((t) => {
                        const q = pickerSearch.trim().toLowerCase();
                        return !q || `${t.label} ${t.href} ${t.group}`.toLowerCase().includes(q);
                      })
                      .map((target) => {
                        const Icon = featureIcon(target.icon);
                        const already = scopeCards.some((c) => c.href === target.href);
                        return (
                          <button key={target.href} type="button" disabled={already}
                            onClick={() => addDashboardCard({
                              id: `card-${Date.now()}`,
                              label: target.label, sub: target.sub, href: target.href,
                              icon: target.icon,
                              ...(target.permissionName ? { permissionName: target.permissionName } : {}),
                            })}
                            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-45 dark:hover:bg-slate-800">
                            <Icon size={16} className="shrink-0 text-violet-600 dark:text-violet-300" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-bold text-slate-700 dark:text-slate-200">{target.label}</span>
                              <span className="block truncate text-[11px] text-slate-400">{target.group} · {target.href}</span>
                            </span>
                            <span className="shrink-0 text-[11px] font-black text-violet-600 dark:text-violet-300">
                              {already ? "Added ✓" : "+ Add"}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </>
              ) : (
                <form className="space-y-3" onSubmit={(e) => {
                  e.preventDefault();
                  const href = normalizeDashboardCardHref(pickerExtUrl);
                  if (!pickerExtName.trim()) { setPickerError("Give the box a name."); return; }
                  if (!href || !isExternalCardHref(href)) {
                    setPickerError("Paste a full https website address, e.g. https://example.gov.in");
                    return;
                  }
                  addDashboardCard({
                    id: `card-${Date.now()}`, label: pickerExtName.trim(),
                    sub: "Opens new tab", href, icon: "globe",
                  });
                }}>
                  <input value={pickerExtName} onChange={(e) => setPickerExtName(e.target.value)}
                    placeholder="Box name, e.g. Scholarship Apply" aria-label="Box name"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-sky-400 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100" />
                  <input value={pickerExtUrl} onChange={(e) => setPickerExtUrl(e.target.value)}
                    placeholder="https://example.gov.in" aria-label="Website address"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-sky-400 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100" />
                  <button type="submit"
                    className="w-full rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 px-4 py-2.5 text-xs font-black text-white shadow-lg transition hover:-translate-y-0.5">
                    Add outside link box
                  </button>
                </form>
              )}
              {pickerError && (
                <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300">{pickerError}</p>
              )}
            </div>
          </div>
        )}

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

      </div>
    </div>
  );
}
