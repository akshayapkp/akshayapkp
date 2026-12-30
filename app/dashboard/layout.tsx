"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  Sun,
  Moon,
  Menu,
  X,
} from "lucide-react";
import { featureIcon } from "@/app/components/feature-icons";
import { sidebarFeatures } from "@/lib/site-features";
import { supabase } from "@/lib/supabase";
import shell from "./dashboard-shell.module.css";
import PettyService from "./components/PettyService";
import StaffAssistant from "./components/StaffAssistant";
import {
  deniedFeatureForPath,
  hasFeatureAccess,
  mergePermissions,
} from "@/lib/feature-permissions";
import {
  clearLoginSession,
  getLocalDateKey,
  getMillisecondsUntilNextMidnight,
  isSessionFromPreviousDay,
} from "@/lib/session-date";
import { useUserPreferences } from "@/app/components/useUserPreferences";
import type { SidebarPref, ThemeMode } from "@/lib/user-preferences";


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

/* Sidebar derived from the central feature registry
   (lib/site-features.ts): registering a sidebar item there adds it
   here AND creates its Feature Permissions toggle automatically. */
const allMenuItems: MenuItem[] = sidebarFeatures().map((item) => ({
  name: item.sidebar!.label,
  path: item.sidebar!.path,
  icon: featureIcon(item.icon),
  section: item.sidebar!.section,
  permissionKey: item.permissionName,
}));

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
  const prefs = useUserPreferences();
  const prefsAppliedRef = useRef(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [railTooltip, setRailTooltip] = useState<{ label: string; top: number } | null>(null);
  const showRailTooltip = (label: string, el: HTMLElement) => {
    const wrapper = el.closest<HTMLElement>('[aria-label="Collapsed navigation"]');
    if (!wrapper) return;
    // Rect difference, divided by the screen-fit CSS zoom factor
    // (rect width / layout width), so the tooltip lands on the
    // button at every zoom and rail scroll position.
    const wrapRect = wrapper.getBoundingClientRect();
    const btnRect = el.getBoundingClientRect();
    const scale = wrapper.offsetWidth ? wrapRect.width / wrapper.offsetWidth : 1;
    setRailTooltip({
      label,
      top: (btnRect.top + btnRect.height / 2 - wrapRect.top) / (scale || 1),
    });
  };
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
        if (active.offsetHeight === 0) { setNavIndicator(null); return; }
        // Use layout coordinates (offsetTop/offsetHeight), NOT
        // getBoundingClientRect: screen-fit applies CSS zoom to
        // <html>, so rect values are already zoom-scaled visual px.
        // Feeding those back into translateY/height inside the zoomed
        // tree scaled them a second time and the pill sat shifted up
        // (and shorter) on 1366/1536 centre screens. Offset values are
        // unzoomed layout px, exactly what the pill's CSS expects, at
        // every zoom factor. Accumulate up the offsetParent chain to
        // the nav (the pill's containing block).
        let top = 0;
        let node: HTMLElement | null = active;
        while (node && node !== nav) {
          top += node.offsetTop;
          node = node.offsetParent as HTMLElement | null;
        }
        setNavIndicator({ top, height: active.offsetHeight });
      });
    };
    measure();
    // Font swap can change row heights after first paint; re-measure.
    document.fonts?.ready.then(measure).catch(() => {});
    const observer = "ResizeObserver" in window ? new ResizeObserver(measure) : null;
    observer?.observe(nav);
    const activeNow = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (activeNow) observer?.observe(activeNow);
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
    void prefs.save("sidebar", { pinned: open });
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
      setAccessDeniedFeature(
        deniedFeatureForPath(mergedPermissions, pathname, role)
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
      const animation =
        localStorage.getItem("akshaya-animation") === "off" ? "off" : "on";
      void prefs.save("themeMode", { mode: next ? "dark" : "light", animation });
      return next;
    });
  };

  /* Apply the login's saved dark/light + sidebar over the local paint. */
  useEffect(() => {
    if (!prefs.ready || prefsAppliedRef.current) return;
    prefsAppliedRef.current = true;
    const theme = prefs.get<ThemeMode>("themeMode");
    if (theme) {
      const dark = theme.mode === "dark";
      setIsDarkMode(dark);
      document.documentElement.classList.toggle("dark", dark);
      try {
        localStorage.setItem("theme", theme.mode);
        localStorage.setItem("akshaya-animation", theme.animation);
      } catch { /* ignore */ }
      window.dispatchEvent(new Event("akshaya-festival-theme-change"));
    }
    const sidebar = prefs.get<SidebarPref>("sidebar");
    if (sidebar) {
      try {
        localStorage.setItem(
          `sidebar_pinned_${prefs.username.toLowerCase()}`,
          String(sidebar.pinned)
        );
      } catch { /* ignore */ }
      if (window.innerWidth >= 768) {
        setSidebarPinned(sidebar.pinned);
        setSidebarOpen(sidebar.pinned);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.ready]);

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
    // Mascot Buddy reacts to the real logout time on the login page
    // (early-out scold / after-close goodbye vs centre close time).
    try { sessionStorage.setItem("mascot-logout-at", String(Date.now())); } catch {}
    router.replace("/login");
  };

  const isActive = (path: string) => pathname === path;
  const settingsMenu = allowedMenus.find((item) => item.permissionKey === "Settings");
  // Collapsed rail scroll list excludes Settings (pinned below it).
  const railMenus = allowedMenus.filter((item) => item.permissionKey !== "Settings");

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

      {/* Collapsed desktop navigation rail. Redesign (2026-12-30):
          native scroll (wheel/keyboard/focus all work — the old
          wheel-hijack transform is gone), Settings pinned once at
          the bottom instead of duplicated in the scroll list, bigger
          44px icons, clear active ring + dot, and tooltips rendered
          outside the rail panel so overflow can never clip them
          (the old in-button tooltips were clipped by overflow-hidden
          and never visible). */}
      <div
        className={`fixed left-2 top-1/2 z-50 hidden -translate-y-1/2 md:block transition-all duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${
          sidebarOpen
            ? "-translate-x-6 opacity-0 pointer-events-none scale-90 invisible"
            : "translate-x-0 opacity-100 scale-100 visible"
        }`}
        aria-label="Collapsed navigation"
        aria-hidden={sidebarOpen}
      >
        <div
          className={`${shell.rail} relative flex h-[min(calc(100dvh-24px),760px)] w-[64px] flex-col items-center overflow-hidden rounded-[30px] px-2 py-3`}
        >
          <div
            className="flex min-h-0 w-full flex-1 flex-col items-center gap-2 overflow-y-auto overflow-x-hidden py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            style={{
              maskImage:
                "linear-gradient(180deg, transparent, black 14px, black calc(100% - 14px), transparent)",
              WebkitMaskImage:
                "linear-gradient(180deg, transparent, black 14px, black calc(100% - 14px), transparent)",
            }}
          >
            {railMenus.map((item, index) => {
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
              const active = isActive(item.path);
              return (
                <button
                  key={item.path}
                  type="button"
                  aria-label={item.name}
                  aria-current={active ? "page" : undefined}
                  onClick={() => navigateFromSidebar(item.path)}
                  onMouseEnter={(e) => showRailTooltip(item.name, e.currentTarget)}
                  onMouseLeave={() => setRailTooltip(null)}
                  onFocus={(e) => showRailTooltip(item.name, e.currentTarget)}
                  onBlur={() => setRailTooltip(null)}
                  tabIndex={sidebarOpen ? -1 : 0}
                  className={`${shell.railButton} relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border backdrop-blur-md active:scale-95 ${
                    active
                      ? "border-amber-300/90 shadow-[0_10px_24px_rgba(245,197,66,0.35)] ring-2 ring-amber-300/90 ring-offset-2 ring-offset-[#120b33]"
                      : "border-white/25 bg-white/10 shadow-[0_8px_20px_rgba(0,0,0,0.35)]"
                  }`}
                >
                  <span
                    className={`absolute inset-[3px] rounded-[14px] bg-gradient-to-br ${gradient} transition-all duration-300 ${
                      active ? "opacity-100" : "opacity-75"
                    }`}
                  />
                  <IconComponent size={19} className="relative z-10 text-white drop-shadow-sm" strokeWidth={2.2} />
                  {active && (
                    <span aria-hidden="true" className="absolute -left-[7px] top-1/2 z-10 h-5 w-[3px] -translate-y-1/2 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(245,197,66,0.9)]" />
                  )}
                </button>
              );
            })}
          </div>

          <div aria-hidden="true" className="my-2 h-px w-9 shrink-0 bg-gradient-to-r from-transparent via-amber-300/50 to-transparent" />

          {settingsMenu && (
            <button
              type="button"
              aria-label="Settings"
              aria-current={isActive(settingsMenu.path) ? "page" : undefined}
              onClick={() => navigateFromSidebar(settingsMenu.path)}
              onMouseEnter={(e) => showRailTooltip("Settings", e.currentTarget)}
              onMouseLeave={() => setRailTooltip(null)}
              onFocus={(e) => showRailTooltip("Settings", e.currentTarget)}
              onBlur={() => setRailTooltip(null)}
              tabIndex={sidebarOpen ? -1 : 0}
              className={`${shell.railButton} relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border backdrop-blur-md active:scale-95 ${
                isActive(settingsMenu.path)
                  ? "border-amber-300/90 ring-2 ring-amber-300/90 ring-offset-2 ring-offset-[#120b33]"
                  : "border-white/25 bg-white/10 shadow-[0_8px_20px_rgba(0,0,0,0.35)]"
              }`}
            >
              <span className="absolute inset-[3px] rounded-[14px] bg-gradient-to-br from-slate-500 to-slate-300 opacity-95" />
              <Settings2 size={19} className="relative z-10 text-white drop-shadow-sm" strokeWidth={2.2} />
              {isActive(settingsMenu.path) && (
                <span aria-hidden="true" className="absolute -left-[7px] top-1/2 z-10 h-5 w-[3px] -translate-y-1/2 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(245,197,66,0.9)]" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleLogout}
            aria-label="Log out"
            onMouseEnter={(e) => showRailTooltip("Log out", e.currentTarget)}
            onMouseLeave={() => setRailTooltip(null)}
            onFocus={(e) => showRailTooltip("Log out", e.currentTarget)}
            onBlur={() => setRailTooltip(null)}
            tabIndex={sidebarOpen ? -1 : 0}
            className={`${shell.railButton} mt-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/10 text-slate-200 shadow-[0_8px_20px_rgba(0,0,0,0.35)] backdrop-blur-md hover:bg-rose-500 hover:text-white`}
          >
            <LogOut size={17} strokeWidth={2.2} />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            tabIndex={sidebarOpen ? -1 : 0}
            aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
            aria-pressed={isDarkMode}
            onMouseEnter={(e) => showRailTooltip(isDarkMode ? "Light mode" : "Dark mode", e.currentTarget)}
            onMouseLeave={() => setRailTooltip(null)}
            onFocus={(e) => showRailTooltip(isDarkMode ? "Light mode" : "Dark mode", e.currentTarget)}
            onBlur={() => setRailTooltip(null)}
            className={`${shell.railButton} mt-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-300/50 bg-white/10 text-amber-200 shadow-[0_8px_20px_rgba(0,0,0,0.35)] backdrop-blur-md hover:bg-violet-600 hover:text-white`}
          >
            {isDarkMode ? <Sun size={17} strokeWidth={2.2} /> : <Moon size={17} strokeWidth={2.2} />}
          </button>
        </div>

        {/* Rail tooltip — sibling of the panel, never clipped. */}
        {railTooltip && !sidebarOpen && (
          <span
            role="tooltip"
            className="pointer-events-none absolute left-[calc(100%+12px)] z-[80] -translate-y-1/2 whitespace-nowrap rounded-xl border border-amber-300/40 bg-slate-950/95 px-3 py-1.5 text-xs font-bold text-white shadow-2xl backdrop-blur"
            style={{ top: railTooltip.top }}
          >
            {railTooltip.label}
          </span>
        )}
      </div>

      {/* THE one desktop collapse/expand control (2026-12-30): the
          duplicate PanelLeftClose beside the dark-mode toggle and
          the duplicate expand button inside the rail were removed.
          Mobile keeps its own drawer close (X) in the sidebar head. */}
      <button
        type="button"
        aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
        aria-expanded={sidebarOpen}
        aria-controls="dashboard-sidebar"
        title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
        onClick={toggleSidebarArrow}
        className={`${shell.toggleArrow} fixed top-[22px] z-[70] hidden h-9 w-9 items-center justify-center rounded-full active:scale-90 md:flex ${sidebarOpen ? "left-[278px]" : "left-[62px]"}`}
      >
        {sidebarOpen ? (
          <PanelLeftClose size={16} strokeWidth={2.4} />
        ) : (
          <PanelLeftOpen size={16} strokeWidth={2.4} />
        )}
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
            flex min-h-0 flex-col justify-between p-4
            rounded-[28px]
            md:relative md:inset-auto md:left-auto md:z-20 md:h-full md:min-h-screen md:shrink-0 md:overflow-hidden md:rounded-none
            ${
              sidebarOpen
                ? "translate-x-0 md:w-[296px]"
                : "-translate-x-[calc(100%+12px)] md:w-0 md:translate-x-0 md:p-0 md:border-r-0"
            }
          `}
        >
          <div className="flex min-h-0 flex-col flex-1 overflow-hidden md:min-w-[264px]">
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
                {/* Mobile drawer close only. Desktop collapse is the
                    single edge button (toggleArrow) — the duplicate
                    collapse beside the dark-mode toggle was removed. */}
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  aria-label="Close navigation"
                  title="Close navigation"
                  className={`${shell.iconButton} md:hidden`}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <nav
              ref={navRef}
              data-indicator={navIndicator ? "true" : undefined}
              className={`${shell.navList} min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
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
              className={`${shell.navItem} ${isActive(settingsMenu.path) ? shell.navActive : ""} mb-2 mt-3 flex w-full shrink-0 items-center gap-3 rounded-2xl px-3.5 py-2 text-left text-sm font-semibold`}
            >
              <Settings2 size={18} />
              <span>Settings</span>
            </button>
          )}

          <div className="flex shrink-0 items-center justify-between border-t border-amber-300/20 pt-3 mt-1">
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
      {/* Quick (Petty Service) entry: floating round button on every
          staff page. Sits clear of the sidebar edge and moves in
          when the sidebar collapses to the rail. */}
      <PettyService
        positionClass={sidebarOpen ? "left-6 md:left-[340px]" : "left-6 md:left-[104px]"}
      />
      <StaffAssistant />
    </>
  );
}
