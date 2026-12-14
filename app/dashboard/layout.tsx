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
  Users,
  Award,
  UserCheck,
  Share2,
  ShieldAlert,
  LogOut,
  Pin,
  Rocket,
  X,
  Sun,
  Moon,
  Home,
  ClipboardList,
  Smartphone,
  Menu,
  ChevronRight,
  Tv2,
  ContactRound,
  Printer,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { clearLoginSession, getLocalDateKey } from "@/lib/session-date";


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
    name: "Application Forms",
    path: "/dashboard/application-forms",
    icon: FileText,
    section: "Main",
    permissionKey: "Application Forms",
  },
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
    path: "/dashboard/print-station",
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
  const [sidebarPinned, setSidebarPinned] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [railScrollIndex, setRailScrollIndex] = useState(0);

  // Theme State
  const [isDarkMode, setIsDarkMode] = useState(false);const hideTimer = useRef<NodeJS.Timeout | null>(null);
  
  const openSidebar = () => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
    }
    setSidebarOpen(true);
  };

  // Sidebar visibility changes only when the top arrow is clicked.
  // Moving the pointer away must never auto-hide the open sidebar.
  const closeSidebar = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
  };

  const toggleSidebarArrow = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    const nextOpen = !sidebarOpen;
    setSidebarPinned(nextOpen);
    setSidebarOpen(nextOpen);
    const pinKey = `sidebar_pinned_${currentUser.username.toLowerCase()}`;
    localStorage.setItem(pinKey, String(nextOpen));
  };

  // Use a single navigation handler for every sidebar entry. Closing the mobile
  // drawer must not prevent the selected route from loading.
  const navigateFromSidebar = (path: string) => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setSidebarOpen(false);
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

      if (savedPin !== null) {
        const pinned = savedPin === "true";
        setSidebarPinned(pinned);
        setSidebarOpen(pinned);
      }

      if (role === "admin") {
        setAllowedMenus(allMenuItems);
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

      const filteredMenus = allMenuItems.filter((menu) => {
        if (menu.permissionKey === "Feature Permissions") {
          return false;
        }

        // Smart Contacts is a shared read-only directory for every staff role.
        if (menu.permissionKey === "Smart Contacts") return true;

        const permission = permissions.find(
          (p: any) => p.featureName === menu.permissionKey
        );

        if (!permission) return false;

        if (role === "accountant") {
          return Boolean(permission.accountantAccess);
        }

        if (role === "online_staff" || role === "online staff" || role === "onlinestaff") {
          return Boolean(permission.onlineStaffAccess);
        }

        return Boolean(permission.staffAccess);
      });

      setAllowedMenus(filteredMenus);

      const allowed =
        pathname === "/dashboard" ||
        pathname === "/dashboard/affidavit-writer" ||
        filteredMenus.some((m) => m.path === pathname);

      if (!allowed) {
        router.replace("/dashboard");
      }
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

  useEffect(() => {
    const writerMode = pathname === "/dashboard/affidavit-writer";
    document.body.classList.toggle("affidavit-writer-mode", writerMode);
    return () => document.body.classList.remove("affidavit-writer-mode");
  }, [pathname]);

  // Keep mobile drawer behavior separate from desktop hover behavior.
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setSidebarOpen(sidebarPinned);
      }
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [sidebarPinned]);

  // Theme Toggle Function
  const toggleTheme = () => {
    if (isDarkMode) {
      setIsDarkMode(false);
      localStorage.setItem("theme", "light");
      document.documentElement.classList.remove("dark");
    } else {
      setIsDarkMode(true);
      localStorage.setItem("theme", "dark");
      document.documentElement.classList.add("dark");
    }
  };

  const togglePinSidebar = () => {
    const newValue = !sidebarPinned;
    setSidebarPinned(newValue);
    setSidebarOpen(newValue);
    const pinKey = `sidebar_pinned_${currentUser.username.toLowerCase()}`;
    localStorage.setItem(pinKey, String(newValue));
  };

  const handleLogout = () => {
    // Persist the shared QR attendance logout time when a QR entry exists.
    // keepalive lets the request finish while the dashboard navigates away.
    fetch("/api/attendance", { method: "PATCH", keepalive: true }).catch(() => {});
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

    localStorage.removeItem("loggedInUser");
    localStorage.removeItem("loginSessionDate");
    router.push("/login");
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
      <div
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        aria-hidden="true"
      >        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-indigo-400/10 blur-3xl" />        <div className="absolute right-0 top-0 h-96 w-96 rounded-full bg-teal-500/10 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-amber-400/10 blur-3xl" />
      </div>

      <style jsx global>{`
        body.affidavit-writer-mode .dashboard-sidebar-shell,
        body.affidavit-writer-mode [aria-label="Collapsed navigation"],
        body.affidavit-writer-mode button[aria-label="Collapse and unpin sidebar"],
        body.affidavit-writer-mode button[aria-label="Expand and pin sidebar"],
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
            ? "-translate-x-6 opacity-0 pointer-events-none scale-90"
            : "translate-x-0 opacity-100 scale-100"
        }`}
        aria-label="Collapsed navigation"
      >
        <div
          className="relative flex h-[min(calc(100vh-120px),720px)] min-h-[500px] w-[58px] flex-col items-center justify-start overflow-hidden rounded-[30px] border border-white/50 bg-white/35 p-2 shadow-[0_18px_55px_rgba(15,23,42,0.14)] backdrop-blur-xl backdrop-saturate-150 dark:border-white/10 dark:bg-slate-950/35"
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
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-8 rounded-t-[30px] bg-gradient-to-b from-white/70 to-transparent dark:from-slate-950/70" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-14 rounded-b-[30px] bg-gradient-to-t from-white/70 to-transparent dark:from-slate-950/70" />

          <div
            className={`absolute left-2 right-2 top-10 overflow-hidden ${settingsMenu ? "bottom-[140px]" : "bottom-[92px]"}`}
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
                  className={`group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/70 bg-white/55 shadow-[0_8px_20px_rgba(15,23,42,0.10)] backdrop-blur-md transition-all duration-300 hover:scale-110 hover:shadow-xl active:scale-95 dark:border-white/10 dark:bg-slate-900/50 ${
                    isActive(item.path)
                      ? "ring-2 ring-indigo-400/70 ring-offset-2 ring-offset-white dark:ring-offset-slate-950"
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
              className={`group absolute bottom-[96px] z-30 flex h-10 w-10 items-center justify-center rounded-2xl border border-white/70 bg-white/55 shadow-[0_8px_20px_rgba(15,23,42,0.10)] backdrop-blur-md transition-all duration-300 hover:scale-110 hover:shadow-xl active:scale-95 dark:border-white/10 dark:bg-slate-900/50 ${
                isActive(settingsMenu.path) ? "ring-2 ring-indigo-400/70 ring-offset-2 ring-offset-white dark:ring-offset-slate-950" : ""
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
            className="group absolute bottom-[52px] z-30 flex h-9 w-9 items-center justify-center rounded-xl border border-white/70 bg-white/70 text-slate-700 shadow-[0_8px_20px_rgba(15,23,42,0.10)] backdrop-blur-md transition-all duration-300 hover:scale-110 hover:bg-rose-500 hover:text-white hover:shadow-xl dark:border-white/10 dark:bg-slate-900/55 dark:text-slate-200 dark:hover:bg-rose-500"
          >
            <LogOut size={17} strokeWidth={2.2} />
            <span className="pointer-events-none absolute left-12 whitespace-nowrap rounded-lg bg-slate-950 px-2.5 py-1.5 text-[11px] font-semibold text-white opacity-0 shadow-xl transition-opacity duration-200 group-hover:opacity-100">
              Log out
            </span>
          </button>

          <div
            aria-label="Akshaya logo"
            title="Akshaya Pookiparamba"
            className="absolute bottom-2 z-30 flex h-10 w-10 items-center justify-center rounded-full border border-white/80 bg-white shadow-lg shadow-indigo-500/20"
          >
            <img
              src="/akshaya-logo.png"
              alt="Akshaya Pookiparamba"
              className="h-8 w-8 rounded-full object-contain"
            />
          </div>
        </div>
      </div>

      {/* The arrow stays at the sidebar's top edge; click to pin/open or collapse/unpin. */}
      <button
        type="button"
        aria-label={sidebarOpen ? "Collapse and unpin sidebar" : "Expand and pin sidebar"}
        title={sidebarOpen ? "Collapse sidebar" : "Open sidebar"}
        onClick={toggleSidebarArrow}
        className={`fixed top-[22px] z-[70] flex h-7 w-7 items-center justify-center rounded-full border border-white/80 bg-[#171923] text-white shadow-lg transition-[left,transform,background-color] duration-500 ease-[cubic-bezier(.22,1,.36,1)] hover:bg-indigo-600 active:scale-90 ${sidebarOpen ? "left-[270px] rotate-180 md:left-[278px]" : "left-[43px] md:left-[43px]"}`}
      >
        <ChevronRight size={15} strokeWidth={2.8} className="transition-transform duration-300" />
      </button>

      <div className="dashboard-surface dashboard-depth relative flex h-screen w-full overflow-hidden bg-[#f4f8ff] dark:bg-[#071225] text-slate-800 dark:text-slate-100 font-sans">
        <aside
          className={`
            fixed inset-y-3 left-3
            z-50
            h-[calc(100vh-24px)] w-[min(86vw,272px)]
            bg-[#071a3a]/95 dark:bg-[#061126]/95
            text-slate-300
            flex flex-col justify-between p-4
            rounded-[28px] border border-white/10
            shadow-[0_24px_80px_rgba(15,23,42,0.28)]
            backdrop-blur-2xl
            transition-transform duration-300
            md:relative md:inset-auto md:left-auto md:z-auto md:h-full md:min-h-screen md:shrink-0 md:overflow-hidden md:rounded-none md:border-0 md:p-0 md:shadow-[8px_0_30px_rgba(25,70,140,0.08)] md:backdrop-blur-xl             md:bg-[#f8fbff]/95 md:dark:bg-[#0d1b34]/95 md:transition-[width] md:duration-300 dashboard-sidebar-shell
            ${
              sidebarOpen
                ? "translate-x-0 md:w-[296px]"
                : "-translate-x-[calc(100%+12px)] md:w-0 md:translate-x-0"
            }
          `}
        >
          <div className={`flex flex-col flex-1 overflow-hidden md:min-w-[296px] md:transition-transform md:duration-500 md:ease-[cubic-bezier(.22,1,.36,1)] ${sidebarOpen ? "md:translate-x-0" : "md:-translate-x-8"}`} >
            <div className="dashboard-sidebar-brand mb-5 flex shrink-0 items-start justify-between px-2">
              <div className="flex items-center gap-3">
                <div className="dashboard-sidebar-logo flex h-11 w-11 items-center justify-center overflow-hidden rounded-2xl border border-indigo-200/60 bg-white shadow-lg shadow-indigo-500/20">
                  <img src="/akshaya-logo.png" alt="Akshaya Pookiparamba" className="h-full w-full object-contain p-1" />
                </div>
                <div>
                  <h1 className="text-xl font-black tracking-tight text-white md:text-slate-900 md:dark:text-white">
                    Smart Akshaya
                  </h1>
                  <p className="text-xs text-slate-400">
                    Akshaya Pookiparamba
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {/* Theme Toggle Button Inside Sidebar Header */}
                <button
                  onClick={toggleTheme}
                  title={isDarkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white transition"
                >
                  {isDarkMode ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} />}
                </button>

                <button
                  onClick={togglePinSidebar}
                  title={
                    sidebarPinned
                      ? "Unpin Sidebar"
                      : "Pin Sidebar"
                  }
                  className={`rounded p-1 transition ${
                    sidebarPinned
                      ? "text-amber-300"
                      : "text-slate-500 hover:text-white"
                  }`}
                >
                  <Pin size={16} />
                </button>
              </div>
            </div>

            <nav
              className="flex-1 space-y-5 overflow-y-auto pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              style={{ msOverflowStyle: "none" }}
            >
              {sections.map((sectionName) => {
                const sectionItems = allowedMenus.filter(
                  (item) =>
                    item.section === sectionName &&
                    item.permissionKey !== "Settings"
                );

                if (sectionItems.length === 0) return null;

                return (
                  <div key={sectionName}>
                    <p className="mb-2 px-2 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500 md:text-slate-600 md:dark:text-slate-400">
                      {sectionName}
                    </p>

                    <ul className="space-y-1">
                      {sectionItems.map((item) => {
                        const IconComponent = item.icon;

                        return (
                          <li
                            key={item.path}
                            onClick={() => navigateFromSidebar(item.path)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                navigateFromSidebar(item.path);
                              }
                            }}
                            className={`dashboard-nav-item group flex cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition-all duration-200 ${
                              isActive(item.path)
                                ? "bg-gradient-to-r from-indigo-600 to-teal-500 text-white shadow-lg shadow-indigo-900/25"
                                : "text-slate-600 hover:bg-indigo-100/70 hover:text-indigo-800 hover:translate-x-0.5 md:dark:text-slate-300 md:dark:hover:bg-white/[0.07] md:dark:hover:text-white"
                            }`}
                          >
                            <IconComponent size={18} />
                            <span>{item.name}</span>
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
              className={`mb-2 flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition-all duration-200 ${
                isActive(settingsMenu.path)
                  ? "bg-gradient-to-r from-slate-700 to-slate-500 text-white shadow-lg"
                  : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 md:dark:text-slate-300 md:dark:hover:bg-white/[0.07] md:dark:hover:text-white"
              }`}
            >
              <Settings2 size={18} />
              <span>Settings</span>
            </button>
          )}

          <div className="flex shrink-0 items-center justify-between border-t border-white/10 pt-4 mt-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-teal-500 text-sm font-black uppercase text-white shadow-lg shadow-indigo-900/30">
                {userInitial}
              </div>

              <div>
  <p className="max-w-[9rem] truncate text-sm font-semibold text-slate-800 dark:text-white">
  {currentUser.username}
  </p>
  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
  {displayRole}
  </p>
              </div>
            </div>

            <button
              onClick={handleLogout}
  aria-label={`Log out ${currentUser.username}`}
  title="Log out"
  className="cursor-pointer rounded-xl p-2 text-slate-600 transition-all hover:bg-rose-500/10 hover:text-rose-500 dark:text-slate-400 dark:hover:text-rose-400"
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
          onClick={openSidebar}
          className="fixed left-3 top-3 z-30 flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-[#071a3a]/95 text-white shadow-xl backdrop-blur-xl transition active:scale-95 md:hidden"
        >
          <Menu size={21} />
        </button>
        <main
          className={`
            dashboard-content relative z-10 flex-1 min-w-0 min-h-screen overflow-y-auto overflow-x-hidden bg-transparent premium-enter
            p-3 pt-16 sm:p-4 sm:pt-16 lg:p-5 xl:p-6 transition-[padding] duration-300
            md:pl-5
            ${sidebarOpen ? "md:ml-0" : "md:ml-[54px]"}
          `}
        >
          {children}
        </main>
      </div>
    </>
  );
}
