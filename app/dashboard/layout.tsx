"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  FilePlus,
  Receipt,
  Settings,
  Settings2,
  Wallet,
  FileSpreadsheet,
  History,
  TrendingDown,
  CreditCard,
  Award,
  UserCheck,
  Share2,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  ClipboardList,
  Smartphone,
  Menu,
  ChevronRight,
  Tv2,
  ContactRound,
  Printer,
  LayoutGrid,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import shell from "./dashboard-shell.module.css";
import PettyService from "./components/PettyService";
import StaffAssistant from "./components/StaffAssistant";
import {
  hasFeatureAccess,
  mergePermissions,
  permissionForPath,
} from "@/lib/feature-permissions";
import {
  clearLoginSession,
  getLocalDateKey,
  getMillisecondsUntilNextMidnight,
  isSessionFromPreviousDay,
} from "@/lib/session-date";


/* Rising-bubble backdrop: deterministic layout, varied size/depth/speed so
   the background feels alive with parallax. Pure CSS animation. */
const BUBBLES = [
  { x: "4%", size: 54, dur: "26s", delay: "-4s", drift: "46px", alpha: 0.65, blur: "0px" },
  { x: "11%", size: 26, dur: "19s", delay: "-11s", drift: "-34px", alpha: 0.8, blur: "0px" },
  { x: "18%", size: 88, dur: "34s", delay: "-19s", drift: "58px", alpha: 0.4, blur: "2px" },
  { x: "26%", size: 34, dur: "22s", delay: "-7s", drift: "-44px", alpha: 0.75, blur: "0px" },
  { x: "34%", size: 18, dur: "16s", delay: "-2s", drift: "30px", alpha: 0.85, blur: "0px" },
  { x: "42%", size: 64, dur: "29s", delay: "-23s", drift: "-52px", alpha: 0.5, blur: "1px" },
  { x: "50%", size: 28, dur: "20s", delay: "-14s", drift: "40px", alpha: 0.8, blur: "0px" },
  { x: "57%", size: 96, dur: "38s", delay: "-9s", drift: "-60px", alpha: 0.34, blur: "3px" },
  { x: "64%", size: 38, dur: "23s", delay: "-17s", drift: "48px", alpha: 0.72, blur: "0px" },
  { x: "71%", size: 20, dur: "17s", delay: "-6s", drift: "-30px", alpha: 0.85, blur: "0px" },
  { x: "78%", size: 58, dur: "27s", delay: "-25s", drift: "54px", alpha: 0.55, blur: "1px" },
  { x: "85%", size: 30, dur: "21s", delay: "-12s", drift: "-42px", alpha: 0.78, blur: "0px" },
  { x: "91%", size: 76, dur: "32s", delay: "-28s", drift: "50px", alpha: 0.42, blur: "2px" },
  { x: "96%", size: 24, dur: "18s", delay: "-3s", drift: "-36px", alpha: 0.82, blur: "0px" },
  { x: "8%", size: 16, dur: "15s", delay: "-9s", drift: "26px", alpha: 0.9, blur: "0px" },
  { x: "47%", size: 44, dur: "25s", delay: "-20s", drift: "-48px", alpha: 0.62, blur: "0px" },
  { x: "68%", size: 15, dur: "14s", delay: "-5s", drift: "24px", alpha: 0.9, blur: "0px" },
  { x: "88%", size: 42, dur: "24s", delay: "-16s", drift: "-46px", alpha: 0.66, blur: "0px" },
];

interface MenuItem {
  name: string;
  path: string;
  icon: any;
  section: string;
  permissionKey: string;
}

const allMenuItems: MenuItem[] = [
  {
    name: "Dashboard",
    path: "/dashboard",
    icon: LayoutDashboard,
    section: "Main",
    permissionKey: "Dashboard",
  },
  {
    // Quick Launch Tools live on their own page (2026-12-29).
    // "Tools" is in Feature Permissions since 2026-12-29, defaulting
    // ON for every role (it was visible to everyone before), so
    // nobody loses it until admin unticks it.
    name: "Tools",
    path: "/dashboard/tools-hub",
    icon: LayoutGrid,
    section: "Main",
    permissionKey: "Tools",
  },
  {
    name: "Application Forms",
    path: "/dashboard/application-forms",
    icon: FileText,
    section: "Main",
    permissionKey: "Application Forms",
  },
  // അറിയിപ്പുകൾ (notices) has no sidebar entry: staff reach it from the
  // dashboard Bell popup, which links to the full /dashboard/notices page.
  {
    name: "Service Entry",
    path: "/dashboard/service-entry",
    icon: FilePlus,
    section: "Services",
    permissionKey: "Service Entry",
  },
  {
    name: "Billed Services",
    path: "/dashboard/billed-services",
    icon: FileSpreadsheet,
    section: "Services",
    permissionKey: "Billed Services",
  },
  {
    name: "Saved Bills",
    path: "/dashboard/saved-bills",
    icon: Receipt,
    section: "Services",
    permissionKey: "Saved Bills",
  },
  {
  name: "Work Status",
  path: "/dashboard/work-status",
  icon: ClipboardList,
  section: "Services",
  permissionKey: "Work Status",
},
  {
    name: "App Services",
    path: "/dashboard/app-services",
    icon: Smartphone,
    section: "Services",
    permissionKey: "App Services",
  },
  {
    name: "Wallet Management",
    path: "/dashboard/wallet-management",
    icon: Wallet,
    section: "Wallets",
    permissionKey: "Wallet Management",
  },
  {
    name: "Transaction History",
    path: "/dashboard/transaction-history",
    icon: History,
    section: "Finance",
    permissionKey: "Transaction History",
  },
  {
    name: "Expenses",
    path: "/dashboard/expenses",
    icon: TrendingDown,
    section: "Finance",
    permissionKey: "Expenses",
  },
  {
    name: "Credit Details",
    path: "/dashboard/credit-details",
    icon: CreditCard,
    section: "Finance",
    permissionKey: "Credit Details",
  },
  {
    name: "Service Management",
    path: "/dashboard/service-management",
    icon: Settings,
    section: "System",
    permissionKey: "Service Management",
  },

  {
    name: "Staff Performance",
    path: "/dashboard/staff-performance",
    icon: Award,
    section: "System",
    permissionKey: "Staff Performance",
  },
  {
    name: "Customer Details",
    path: "/dashboard/customer-details",
    icon: UserCheck,
    section: "System",
    permissionKey: "Customer Details",
  },
  {
    name: "Smart Contacts",
    path: "/dashboard/smart-contacts",
    icon: ContactRound,
    section: "Main",
    permissionKey: "Smart Contacts",
  },
  {
    name: "Quick Hub",
    path: "/dashboard/quick-hub",
    icon: Share2,
    section: "System",
    permissionKey: "Quick Hub",
  },

  {
    name: "TV Advertisement",
    path: "/dashboard/tv-advertisement-upload",
    icon: Tv2,
    section: "System",
    permissionKey: "TV Advertisement Management",
  },
  {
    name: "Print Station",
    path: "/print-station-admin",
    icon: Printer,
    section: "System",
    permissionKey: "Print Station",
  },
  {
    name: "Settings",
    path: "/dashboard/settings",
    icon: Settings2,
    section: "System",
    permissionKey: "Settings",
  },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const [currentUser, setCurrentUser] = useState({
    username: "Admin User",
    role: "admin",
  });

  const [allowedMenus, setAllowedMenus] = useState<MenuItem[]>([]);
  const [accessDeniedFeature, setAccessDeniedFeature] = useState<string | null>(null);
  const [sidebarPinned, setSidebarPinned] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [railScrollIndex, setRailScrollIndex] = useState(0);
  // Animation round 2: sliding sidebar active indicator (measured pill
  // that glides to the active menu item; falls back to the static
  // .navActive background until measured / when Settings is active).
  const navRef = useRef<HTMLElement | null>(null);
  const loggingOutRef = useRef(false);
  const [navIndicator, setNavIndicator] = useState<{ top: number; height: number } | null>(null);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
        if (!active || !sidebarOpen) { setNavIndicator(null); return; }
        const navRect = nav.getBoundingClientRect();
        const rect = active.getBoundingClientRect();
        if (rect.height === 0) { setNavIndicator(null); return; }
        setNavIndicator({ top: rect.top - navRect.top + nav.scrollTop, height: rect.height });
      });
    };
    measure();
    const observer = "ResizeObserver" in window ? new ResizeObserver(measure) : null;
    observer?.observe(nav);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [pathname, sidebarOpen, allowedMenus]);

  // Theme State
  const [isDarkMode, setIsDarkMode] = useState(false);


  const openSidebar = () => setSidebarOpen(true);

  /* One clear sidebar model (round 2 fix):
     - Desktop: sidebarOpen = expanded; collapsed shows the icon rail.
       The choice is remembered per user and defaults to expanded.
     - Mobile: sidebarOpen = drawer over the content.
     Navigating must NEVER collapse the desktop sidebar (that was the old
     bug: every menu click closed it while the pin state stayed "open"). */
  const setDesktopSidebar = (open: boolean) => {
    setSidebarPinned(open);
    setSidebarOpen(open);
    const pinKey = `sidebar_pinned_${currentUser.username.toLowerCase()}`;
    localStorage.setItem(pinKey, String(open));
  };

  const toggleSidebarArrow = () => setDesktopSidebar(!sidebarOpen);

  const navigateFromSidebar = (path: string) => {
    if (window.innerWidth < 768) setSidebarOpen(false);
    if (pathname !== path) {
      router.push(path);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const expireSession = () => {
      clearLoginSession();
      localStorage.removeItem("akshayaLastActivity");
      fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(() => {});
      router.replace("/login");
    };

    const handleCrossTabLogout = (event: StorageEvent) => {
      if (event.key === "loggedInUser" && !event.newValue) router.replace("/login");
    };

    window.addEventListener("storage", handleCrossTabLogout);

    const loadLayout = async () => {
      // A login from a previous day is over, even if the cookie somehow
      // survived: expire fully (server cookie included) and re-login.
      if (isSessionFromPreviousDay()) {
        expireSession();
        return;
      }
      // Verify the signed HttpOnly session cookie before rendering protected pages.
      try {
        const sessionResponse = await fetch("/api/auth/session", { cache: "no-store" });
        if (!sessionResponse.ok) {
          expireSession();
          return;
        }
        const session = await sessionResponse.json();
        localStorage.setItem("loggedInUser", JSON.stringify({ username: session.username, role: session.role }));
        if (!localStorage.getItem("loginSessionDate")) localStorage.setItem("loginSessionDate", getLocalDateKey());
        if (!localStorage.getItem("akshayaLastActivity")) localStorage.setItem("akshayaLastActivity", String(Date.now()));
      } catch {
        expireSession();
        return;
      }

      // Theme Loader from LocalStorage
      const savedTheme = localStorage.getItem("theme");
      if (savedTheme === "dark") {
        setIsDarkMode(true);
        document.documentElement.classList.add("dark");
      } else {
        setIsDarkMode(false);
        document.documentElement.classList.remove("dark");
      }

      const storedUser = JSON.parse(
        localStorage.getItem("loggedInUser") || "{}"      );

      const username = (storedUser.username || "User").trim();
      const role = (storedUser.role || "staff").toLowerCase();

      setCurrentUser({
        username,        role,      });

      const pinKey = `sidebar_pinned_${username.toLowerCase()}`;
      const savedPin = localStorage.getItem(pinKey);
      const desktopPref = savedPin === null ? true : savedPin === "true";
      setSidebarPinned(desktopPref);
      setSidebarOpen(window.innerWidth >= 768 ? desktopPref : false);

      if (role === "admin") {
        setAllowedMenus(allMenuItems);
        setAccessDeniedFeature(null);
        return;
      }

      let permissions: any[] = [];

      try {
        // IMPORTANT: permissions are now loaded from Supabase instead of
        // relying on the local browser's localStorage.
        const { data, error } = await supabase
          .from("feature_permissions")
          .select("permissions")
          .eq("id", 1)
          .maybeSingle();

        if (error) throw error;

        if (Array.isArray(data?.permissions)) {
          permissions = data.permissions;
          // Keep a local cache only as a temporary offline fallback.
          localStorage.setItem(
            "role_feature_permissions",
            JSON.stringify(permissions)
          );
        }
      } catch (error) {
        console.error("Error loading central feature permissions:", error);

        try {
          permissions = JSON.parse(
            localStorage.getItem("role_feature_permissions") || "[]"
          );
        } catch {
          permissions = [];
        }
      }

      if (cancelled) return;

      // Merge onto the catalog so new permission keys (Tools, Smart
      // Contacts, Print Station, all-staff credit) default to each
      // role's previous visibility until admin changes a tick.
      const mergedPermissions = mergePermissions(permissions);

      const filteredMenus = allMenuItems.filter((menu) =>
        hasFeatureAccess(mergedPermissions, menu.permissionKey, role)
      );

      setAllowedMenus(filteredMenus);

      // Direct-URL enforcement, not just hiding: a gated page opened
      // by link shows a clear message instead of its content.
      // Smart Contacts is never gated (public page; its toggle only
      // controls the sidebar link) and the dashboard home always
      // opens as the landing page — see permissionForPath.
      const gatedFeature = permissionForPath(pathname);
      setAccessDeniedFeature(
        gatedFeature && !hasFeatureAccess(mergedPermissions, gatedFeature, role)
          ? gatedFeature
          : null
      );
    };

    loadLayout();

    return () => {
      cancelled = true;
      window.removeEventListener("storage", handleCrossTabLogout);
    };
  }, [pathname, router]);


  useEffect(() => {
    const IDLE_LIMIT_MS = 60 * 60 * 1000;
    let lastWrite = 0;
    const readLastActivity = () => Number(localStorage.getItem("akshayaLastActivity") || "0");
    const markActivity = () => {
      const now = Date.now();
      if (now - lastWrite < 5000) return;
      lastWrite = now;
      localStorage.setItem("akshayaLastActivity", String(now));
    };
    const expireIfIdle = () => {
      const lastActivity = readLastActivity();
      if (!lastActivity) {
        localStorage.setItem("akshayaLastActivity", String(Date.now()));
        return;
      }
      if (Date.now() - lastActivity >= IDLE_LIMIT_MS) {
        clearLoginSession();
        localStorage.removeItem("akshayaLastActivity");
        fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(() => {});
        router.replace("/login");
      }
    };
    const activityEvents: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "touchstart", "scroll", "click"];
    activityEvents.forEach(event => window.addEventListener(event, markActivity, { passive: true }));
    const timer = window.setInterval(expireIfIdle, 15000);
    const onStorage = (event: StorageEvent) => {
      if (event.key === "akshayaLastActivity") expireIfIdle();
    };
    window.addEventListener("storage", onStorage);
    expireIfIdle();
    return () => {
      activityEvents.forEach(event => window.removeEventListener(event, markActivity));
      window.clearInterval(timer);
      window.removeEventListener("storage", onStorage);
    };
  }, [router]);

  // Automatic logout at 12 AM IST while the dashboard stays open, and
  // on wake-up (visibility/focus) if the tab slept across midnight.
  // The server token also expires at IST midnight, so APIs stop too.
  useEffect(() => {
    let expired = false;
    const expireForNewDay = () => {
      if (expired) return;
      expired = true;
      clearLoginSession();
      localStorage.removeItem("akshayaLastActivity");
      fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(() => {});
      router.replace("/login");
    };
    const checkDayRollover = () => {
      if (isSessionFromPreviousDay()) expireForNewDay();
    };
    const midnightTimer = window.setTimeout(expireForNewDay, getMillisecondsUntilNextMidnight());
    const onVisible = () => {
      if (document.visibilityState === "visible") checkDayRollover();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", checkDayRollover);
    return () => {
      window.clearTimeout(midnightTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", checkDayRollover);
    };
  }, [router]);

  useEffect(() => {
    const writerMode = pathname === "/dashboard/affidavit-writer";
    document.body.classList.toggle("affidavit-writer-mode", writerMode);
    return () => document.body.classList.remove("affidavit-writer-mode");
  }, [pathname]);

  // Keep mobile drawer behavior separate from desktop hover behavior.
  // Only react when crossing the mobile/desktop breakpoint, so resizing
  // within one mode never fights the user's toggle.
  const wasDesktopRef = useRef<boolean | null>(null);
  useEffect(() => {
    const handleResize = () => {
      const isDesktop = window.innerWidth >= 768;
      if (wasDesktopRef.current === null) {
        wasDesktopRef.current = isDesktop;
        return;
      }
      if (isDesktop !== wasDesktopRef.current) {
        wasDesktopRef.current = isDesktop;
        setSidebarOpen(isDesktop ? sidebarPinned : false);
      }
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [sidebarPinned]);

  // Theme toggle: html.dark class + localStorage, applied before paint on
  // reload by the inline script in app/layout.tsx (no flash, persists).
  const toggleTheme = () => {
    setIsDarkMode((prev) => {
      const next = !prev;
      localStorage.setItem("theme", next ? "dark" : "light");
      document.documentElement.classList.toggle("dark", next);
      return next;
    });
  };

  const handleLogout = async () => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    // Persist the shared QR attendance logout time when a QR entry exists.
    // Await it (short timeout) BEFORE killing the session cookie, since
    // the attendance API needs the logged-in session; a slow network
    // must not block logout itself.
    try {
      await Promise.race([
        fetch("/api/attendance", { method: "PATCH", keepalive: true }).catch(() => {}),
        new Promise((resolve) => window.setTimeout(resolve, 2500)),
      ]);
    } catch {}
    try {
      const logs = JSON.parse(
        localStorage.getItem("staff_attendance_logs") || "[]"
      );
      const today = new Date().toISOString().split("T")[0];
      const index = logs.findIndex((log: any) => {
        const logDate = new Date(log.timestamp)
          .toISOString()
          .split("T")[0];
        return (
          log.staffName?.toLowerCase() ===
            currentUser.username.toLowerCase() &&
          logDate === today
        );
      });

      if (index !== -1) {
        logs[index].logoutTime = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        localStorage.setItem(
          "staff_attendance_logs",
          JSON.stringify(logs)
        );
      }
    } catch (err) {
      console.error("Error saving logout time", err);
    }

    // Kill the HttpOnly server session cookie — this was missing, so
    // /login saw a still-valid cookie and bounced back to the
    // dashboard ("logout aavunnilla"). Await it so the login form
    // really stays; keepalive + timeout keep logout unblockable.
    try {
      await Promise.race([
        fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(() => {}),
        new Promise((resolve) => window.setTimeout(resolve, 3000)),
      ]);
    } catch {}
    clearLoginSession();
    localStorage.removeItem("akshayaLastActivity");
    router.replace("/login");
  };

  const isActive = (path: string) => pathname === path;
  const settingsMenu = allowedMenus.find((item) => item.permissionKey === "Settings");

  const displayRole =
    currentUser.role.charAt(0).toUpperCase() +
    currentUser.role.slice(1);

  const userInitial = currentUser.username.charAt(0).toUpperCase();

  const sections = [
    "Main",
    "Services",
    "Wallets",
    "Finance",
    "System",
  ];

  return (
    <>
      {/* Living background: rising bubbles across the whole dashboard */}
      <div className={shell.bubbles} aria-hidden="true">
        {BUBBLES.map((b, i) => (
          <span
            key={i}
            className={shell.bubble}
            style={
              {
                "--x": b.x,
                "--size": `${b.size}px`,
                "--dur": b.dur,
                "--delay": b.delay,
                "--drift": b.drift,
                "--alpha": b.alpha,
                "--blur": b.blur,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <style jsx global>{`
        body.affidavit-writer-mode #dashboard-sidebar,
        body.affidavit-writer-mode [aria-label="Collapsed navigation"],
        body.affidavit-writer-mode button[aria-label="Collapse sidebar"],
        body.affidavit-writer-mode button[aria-label="Expand sidebar"],
        body.affidavit-writer-mode button[aria-label="Open navigation"],
        body.affidavit-writer-mode button[aria-label="Close navigation"] {
          display: none !important;
        }
        body.affidavit-writer-mode .dashboard-surface {
          height: 100dvh !important;
          min-height: 100dvh !important;
        }
        body.affidavit-writer-mode .dashboard-content {
          height: 100dvh !important;
          min-height: 100dvh !important;
          padding: 0 !important;
          margin: 0 !important;
          overflow: hidden !important;
        }
        @keyframes sidebarArrow {
          0%, 100% { transform: translateX(-1px); opacity: .75; }
          50% { transform: translateX(2px); opacity: 1; }
        }
      `}</style>

      {/* Collapsed desktop navigation rail — locked until the blue expand button is clicked */}
      <div
        className={`fixed left-2 top-1/2 z-50 hidden -translate-y-1/2 md:flex md:flex-col md:items-center transition-all duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${
          sidebarOpen
            ? "-translate-x-6 opacity-0 pointer-events-none scale-90 invisible"
            : "translate-x-0 opacity-100 scale-100 visible"
        }`}
        aria-label="Collapsed navigation"
        aria-hidden={sidebarOpen}
      >
        <div
          className={`${shell.rail} relative flex h-[min(calc(100vh-120px),720px)] min-h-[500px] w-[58px] flex-col items-center justify-start overflow-hidden rounded-[30px] p-2`}
          onWheel={(event) => {
            if (allowedMenus.length <= 1) return;
            event.preventDefault();
            const direction = event.deltaY > 0 ? 1 : -1;
            const visibleSlots = 7;
            const maxIndex = Math.max(0, allowedMenus.length - visibleSlots);
            setRailScrollIndex((current) =>
              Math.max(0, Math.min(maxIndex, current + direction))
            );
          }}
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-8 rounded-t-[30px] bg-gradient-to-b from-[#171233]/90 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-14 rounded-b-[30px] bg-gradient-to-t from-[#08061a]/90 to-transparent" />

          <div
            className={`absolute left-2 right-2 top-10 overflow-hidden ${settingsMenu ? "bottom-[192px]" : "bottom-[144px]"}`}
          >
            <div
              className="flex flex-col items-center gap-2 transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] will-change-transform"
              style={{ transform: `translateY(-${railScrollIndex * 48}px)` }}
            >
            {allowedMenus.map((item, index) => {
              const IconComponent = item.icon;
              const gradients = [
                "from-blue-500 to-cyan-400",
                "from-violet-500 to-fuchsia-500",
                "from-emerald-500 to-teal-400",
                "from-orange-500 to-amber-400",
                "from-pink-500 to-rose-400",
                "from-indigo-500 to-blue-500",
                "from-cyan-500 to-sky-400",
                "from-purple-500 to-indigo-500",
                "from-lime-500 to-emerald-500",
                "from-red-500 to-orange-400",
              ];
              const gradient = gradients[index % gradients.length];

              return (
                <button
                  key={item.path}
                  type="button"
                  title={item.name}
                  aria-label={item.name}
                  onClick={() => navigateFromSidebar(item.path)}
                  tabIndex={sidebarOpen ? -1 : 0}
                  className={`${shell.railButton} group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/10 shadow-[0_8px_20px_rgba(0,0,0,0.35)] backdrop-blur-md active:scale-95 ${
                    isActive(item.path)
                      ? "ring-2 ring-amber-300/90 ring-offset-2 ring-offset-[#120b33]"
                      : ""
                  }`}
                >
                  <span className={`absolute inset-[3px] rounded-[14px] bg-gradient-to-br ${gradient} opacity-95 transition-all duration-300 group-hover:inset-[2px] group-hover:rotate-6`} />
                  <IconComponent size={17} className="relative z-10 text-white drop-shadow-sm" strokeWidth={2.2} />
                  <span className="pointer-events-none absolute left-12 whitespace-nowrap rounded-lg bg-slate-950 px-2.5 py-1.5 text-[11px] font-semibold text-white opacity-0 shadow-xl transition-opacity duration-200 group-hover:opacity-100">
                    {item.name}
                  </span>
                </button>
              );
              })}
            </div>
          </div>

          {settingsMenu && (
            <button
              type="button"
              title="Settings"
              aria-label="Settings"
              onClick={() => navigateFromSidebar(settingsMenu.path)}
              tabIndex={sidebarOpen ? -1 : 0}
              className={`${shell.railButton} group absolute bottom-[148px] z-30 flex h-10 w-10 items-center justify-center rounded-2xl border border-white/25 bg-white/10 shadow-[0_8px_20px_rgba(0,0,0,0.35)] backdrop-blur-md active:scale-95 ${
                isActive(settingsMenu.path) ? "ring-2 ring-amber-300/90 ring-offset-2 ring-offset-[#120b33]" : ""
              }`}
            >
              <span className="absolute inset-[3px] rounded-[14px] bg-gradient-to-br from-slate-600 to-slate-400 opacity-95" />
              <Settings2 size={17} className="relative z-10 text-white drop-shadow-sm" strokeWidth={2.2} />
              <span className="pointer-events-none absolute left-12 whitespace-nowrap rounded-lg bg-slate-950 px-2.5 py-1.5 text-[11px] font-semibold text-white opacity-0 shadow-xl transition-opacity duration-200 group-hover:opacity-100">
                Settings
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            aria-label="Log out"
            tabIndex={sidebarOpen ? -1 : 0}
            className={`${shell.railButton} group absolute bottom-[104px] z-30 flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-white/10 text-slate-200 shadow-[0_8px_20px_rgba(0,0,0,0.35)] backdrop-blur-md hover:bg-rose-500 hover:text-white`}
          >
            <LogOut size={17} strokeWidth={2.2} />
            <span className="pointer-events-none absolute left-12 whitespace-nowrap rounded-lg bg-slate-950 px-2.5 py-1.5 text-[11px] font-semibold text-white opacity-0 shadow-xl transition-opacity duration-200 group-hover:opacity-100">
              Log out
            </span>
          </button>

          {/* Expand + theme stay reachable while collapsed */}
          <button
            type="button"
            onClick={toggleSidebarArrow}
            tabIndex={sidebarOpen ? -1 : 0}
            aria-label="Expand sidebar"
            aria-expanded={sidebarOpen}
            aria-controls="dashboard-sidebar"
            title="Expand sidebar"
            className={`${shell.railButton} group absolute bottom-[60px] z-30 flex h-9 w-9 items-center justify-center rounded-xl border border-amber-300/50 bg-white/10 text-amber-200 shadow-[0_8px_20px_rgba(0,0,0,0.35)] backdrop-blur-md hover:bg-violet-600 hover:text-white`}
          >
            <PanelLeftOpen size={17} strokeWidth={2.2} />
            <span className="pointer-events-none absolute left-12 whitespace-nowrap rounded-lg bg-slate-950 px-2.5 py-1.5 text-[11px] font-semibold text-white opacity-0 shadow-xl transition-opacity duration-200 group-hover:opacity-100">
              Expand sidebar
            </span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            tabIndex={sidebarOpen ? -1 : 0}
            aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
            aria-pressed={isDarkMode}
            title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
            className={`${shell.railButton} group absolute bottom-[16px] z-30 flex h-9 w-9 items-center justify-center rounded-xl border border-amber-300/50 bg-white/10 text-amber-200 shadow-[0_8px_20px_rgba(0,0,0,0.35)] backdrop-blur-md hover:bg-violet-600 hover:text-white`}
          >
            {isDarkMode ? <Sun size={17} strokeWidth={2.2} /> : <Moon size={17} strokeWidth={2.2} />}
            <span className="pointer-events-none absolute left-12 whitespace-nowrap rounded-lg bg-slate-950 px-2.5 py-1.5 text-[11px] font-semibold text-white opacity-0 shadow-xl transition-opacity duration-200 group-hover:opacity-100">
              {isDarkMode ? "Light mode" : "Dark mode"}
            </span>
          </button>
        </div>
      </div>

      {/* The arrow stays at the sidebar's top edge; click to pin/open or collapse/unpin. */}
      <button
        type="button"
        aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
        aria-expanded={sidebarOpen}
        aria-controls="dashboard-sidebar"
        title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
        onClick={toggleSidebarArrow}
        className={`${shell.toggleArrow} fixed top-[22px] z-[70] hidden h-8 w-8 items-center justify-center rounded-full active:scale-90 md:flex ${sidebarOpen ? "left-[280px] rotate-180" : "left-[52px]"}`}
      >
        <ChevronRight size={15} strokeWidth={2.8} className="transition-transform duration-300" />
      </button>

      <div className={`${shell.surface} dashboard-surface relative flex h-screen w-full overflow-hidden font-sans`}>
        <aside
          id="dashboard-sidebar"
          aria-label="Dashboard navigation"
          className={`
            ${shell.aside} ${sidebarOpen ? shell.asideOpen : shell.asideClosed}
            fixed inset-y-3 left-3
            z-50
            h-[calc(100vh-24px)] w-[min(86vw,288px)]
            flex flex-col justify-between p-4
            rounded-[28px]
            md:relative md:inset-auto md:left-auto md:z-20 md:h-full md:min-h-screen md:shrink-0 md:overflow-hidden md:rounded-none
            ${
              sidebarOpen
                ? "translate-x-0 md:w-[296px]"
                : "-translate-x-[calc(100%+12px)] md:w-0 md:translate-x-0 md:p-0 md:border-r-0"
            }
          `}
        >
          <div className="flex flex-col flex-1 overflow-hidden md:min-w-[264px]">
            <div className="mb-4 flex shrink-0 items-start justify-between px-1 pt-1">
              <div className="flex items-center gap-3">
                <div className={`${shell.brandLogo} flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl`}>
                  <img src="/akshaya-pookiparamb-logo-violet.svg" alt="AKSHAYA POOKIPARAMB" className="h-full w-full object-contain p-1" />
                </div>
                <div>
                  <h1 className={`${shell.brandName} text-[17px] font-black leading-tight tracking-tight`}>
                    AKSHAYA
                  </h1>
                  <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-200/90">
                    Pookiparamb
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
                  aria-pressed={isDarkMode}
                  title={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
                  className={shell.iconButton}
                >
                  {isDarkMode ? <Sun size={16} className="text-amber-300" /> : <Moon size={16} />}
                </button>
                <button
                  type="button"
                  onClick={() => (window.innerWidth >= 768 ? setDesktopSidebar(false) : setSidebarOpen(false))}
                  aria-label="Collapse sidebar"
                  aria-expanded={sidebarOpen}
                  aria-controls="dashboard-sidebar"
                  title="Collapse sidebar"
                  className={shell.iconButton}
                >
                  <PanelLeftClose size={16} />
                </button>
              </div>
            </div>

            <nav
              ref={navRef}
              data-indicator={navIndicator ? "true" : undefined}
              className={`${shell.navList} flex-1 space-y-3 overflow-y-auto pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
              style={{ msOverflowStyle: "none" }}
            >
              {navIndicator && (
                <span
                  aria-hidden="true"
                  className={shell.navIndicator}
                  style={{ transform: `translateY(${navIndicator.top}px)`, height: navIndicator.height }}
                />
              )}
              {sections.map((sectionName) => {
                const sectionItems = allowedMenus.filter(
                  (item) =>
                    item.section === sectionName &&
                    item.permissionKey !== "Settings"
                );

                if (sectionItems.length === 0) return null;

                return (
                  <div key={sectionName}>
                    <p className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-[0.22em] text-violet-300/60">
                      {sectionName}
                    </p>

                    <ul className="space-y-1">
                      {sectionItems.map((item) => {
                        const IconComponent = item.icon;

                        return (
                          <li key={item.path}>
                            <button
                              type="button"
                              onClick={() => navigateFromSidebar(item.path)}
                              aria-current={isActive(item.path) ? "page" : undefined}
                              className={`${shell.navItem} ${isActive(item.path) ? shell.navActive : ""} group flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-2 text-left text-sm font-semibold`}
                            >
                              <IconComponent size={18} />
                              <span>{item.name}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </nav>
          </div>

          {settingsMenu && (
            <button
              type="button"
              onClick={() => navigateFromSidebar(settingsMenu.path)}
              aria-current={isActive(settingsMenu.path) ? "page" : undefined}
              className={`${shell.navItem} ${isActive(settingsMenu.path) ? shell.navActive : ""} mb-2 mt-3 flex w-full items-center gap-3 rounded-2xl px-3.5 py-2 text-left text-sm font-semibold`}
            >
              <Settings2 size={18} />
              <span>Settings</span>
            </button>
          )}

          <div className="flex shrink-0 items-center justify-between border-t border-amber-300/20 pt-4 mt-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-amber-300/50 bg-gradient-to-br from-violet-600 to-fuchsia-600 text-sm font-black uppercase text-white shadow-lg shadow-violet-950/50">
                {userInitial}
              </div>

              <div>
  <p className="max-w-[9rem] truncate text-sm font-semibold text-white">
  {currentUser.username}
  </p>
  <p className="text-xs font-medium text-violet-300/80">
  {displayRole}
  </p>
              </div>
            </div>

            <button
              onClick={handleLogout}
  aria-label={`Log out ${currentUser.username}`}
  title="Log out"
  className="cursor-pointer rounded-xl p-2 text-violet-200/80 transition-all hover:bg-rose-500/20 hover:text-rose-300"
  >
  <LogOut size={18} />            </button>
          </div>
        </aside>

        {/* Mobile navigation */}
        {sidebarOpen && (
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}            className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-[2px] md:hidden"
          />
        )}

        <button
          type="button"
          aria-label="Open navigation"
          aria-expanded={sidebarOpen}
          aria-controls="dashboard-sidebar"
          onClick={openSidebar}
          className="fixed left-3 top-3 z-30 flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-300/50 bg-[#171233]/95 text-amber-200 shadow-xl backdrop-blur-xl transition active:scale-95 md:hidden"
        >
          <Menu size={21} />
        </button>
        <main
          className={`
            dashboard-content relative z-10 flex-1 min-w-0 min-h-screen overflow-y-auto overflow-x-hidden bg-transparent premium-enter
            p-3 pt-16 sm:p-4 sm:pt-16 lg:p-5 xl:p-6 transition-[margin,padding] duration-[380ms] ease-[cubic-bezier(.22,1,.36,1)]
            md:pl-5
            ${sidebarOpen ? "md:ml-0" : "md:ml-[76px]"}
          `}
        >
          {accessDeniedFeature ? (
            <div className="mx-auto mt-10 max-w-lg rounded-[28px] border border-rose-200 bg-white/95 p-8 text-center shadow-xl dark:border-rose-900 dark:bg-slate-900/95">
              <p className="text-4xl" aria-hidden="true">🔒</p>
              <h2 className="mt-3 text-xl font-black text-slate-800 dark:text-slate-100">No access to {accessDeniedFeature}</h2>
              <p className="mt-2 text-sm font-medium leading-6 text-slate-500 dark:text-slate-400">
                Admin has not enabled {accessDeniedFeature} for your role in Feature Permissions.
                Please ask admin if you need this page.
              </p>
              <button type="button" onClick={() => router.push("/dashboard")}
                className="mt-5 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-3 text-sm font-black text-white shadow-lg shadow-cyan-500/25 transition hover:-translate-y-0.5">
                Back to Dashboard
              </button>
            </div>
          ) : children}
        </main>
      </div>
      {/* Petty Service quick entry: floating round button on every staff
          page (this layout never wraps the public homepage). */}
      <PettyService positionClass="left-6 md:left-[320px]" />
      <StaffAssistant />
    </>
  );
}
