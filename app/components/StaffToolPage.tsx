"use client";

/* Shared standalone full-page shell for staff tools (Irfan's rule:
   every tool opens full page — no dashboard sidebar, no popup/modal).
   Same staff gate as /pdf-editor and /aadhaar-enrollment: same-day
   login session required, cross-tab logout honoured, Quick button
   present, back button to the dashboard. The tool itself receives
   onBack so its own close/back control returns to the dashboard. */

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import PettyService from "@/app/dashboard/components/PettyService";
import { NoAccessScreen, usePathGate } from "@/app/components/FeatureGate";
import StaffAssistant from "@/app/dashboard/components/StaffAssistant";
import {
  clearLoginSession,
  getMillisecondsUntilNextMidnight,
  isSessionFromToday,
} from "@/lib/session-date";

export default function StaffToolPage({
  title,
  backHref = "/dashboard",
  backLabel = "Dashboard",
  children,
}: {
  title: string;
  backHref?: string;
  backLabel?: string;
  children: (onBack: () => void) => ReactNode;
}) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  /* Feature Permissions direct-URL gate: this tool's own switch and
     the Tools master switch must be ON for the role. */
  const gate = usePathGate();

  useEffect(() => {
    const expireSession = () => {
      // Also kill the HttpOnly server cookie, not just localStorage,
      // or /login would bounce straight back in.
      clearLoginSession();
      localStorage.removeItem("akshayaLastActivity");
      fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(() => {});
      router.replace("/login");
    };

    let user: { username?: string } = {};
    try {
      user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
    } catch {
      user = {};
    }
    if (!isSessionFromToday() || !user.username) {
      expireSession();
      return;
    }

    if (localStorage.getItem("theme") === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }

    const midnightTimer = window.setTimeout(
      expireSession,
      getMillisecondsUntilNextMidnight()
    );
    const handleCrossTabLogout = (event: StorageEvent) => {
      if (event.key === "loggedInUser" && !event.newValue) {
        router.replace("/login");
      }
    };
    window.addEventListener("storage", handleCrossTabLogout);
    setReady(true);

    return () => {
      window.clearTimeout(midnightTimer);
      window.removeEventListener("storage", handleCrossTabLogout);
    };
  }, [router]);

  if (gate.deniedFeature) {
    return <NoAccessScreen feature={gate.deniedFeature} />;
  }

  if (!ready || gate.checking) {
    return (
      <main className="flex h-[100dvh] items-center justify-center bg-slate-100 dark:bg-slate-950" aria-busy="true" aria-label={`Opening ${title}`}>
        <div className="anim-tool-opening w-[min(560px,88vw)]">
          <div className="anim-skeleton mb-4 h-9 w-2/5" />
          <div className="anim-skeleton mb-3 h-28 w-full" />
          <div className="grid grid-cols-3 gap-3">
            <div className="anim-skeleton h-20" />
            <div className="anim-skeleton h-20" />
            <div className="anim-skeleton h-20" />
          </div>
          <p className="mt-4 text-center text-sm font-semibold text-slate-600 dark:text-slate-300">Opening {title}…</p>
        </div>
      </main>
    );
  }

  const onBack = () => router.push(backHref);

  return (
    <main className="flex h-[100dvh] w-full flex-col overflow-hidden bg-slate-100 dark:bg-slate-950">
      <header className="z-30 flex shrink-0 items-center gap-3 border-b border-slate-200 bg-white/95 px-3 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900/95 sm:px-4">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-200 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/20"
        >
          <ArrowLeft size={15} />
          {backLabel}
        </button>
        <h1 className="truncate text-sm font-black tracking-tight text-slate-800 dark:text-white sm:text-base">
          {title}
        </h1>
        <span className="ml-auto hidden text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400 sm:block">
          AKSHAYA POOKIPARAMB
        </span>
      </header>
      <div className="tool-page-rise staff-tool-stage min-h-0 flex-1">{children(onBack)}</div>
      <PettyService />
      <StaffAssistant />
    </main>
  );
}
