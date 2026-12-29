"use client";

/* Standalone full-page PDF Editor (no dashboard sidebar), like the other
   full-page tools. Staff-login gated the same way as the dashboard layout:
   a same-day login session is required, otherwise back to /login. */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import PdfEditor from "./PdfEditor";
import PettyService from "@/app/dashboard/components/PettyService";
import { NoAccessScreen, usePathGate } from "@/app/components/FeatureGate";
import StaffAssistant from "@/app/dashboard/components/StaffAssistant";
import {
  clearLoginSession,
  getMillisecondsUntilNextMidnight,
  isSessionFromToday,
} from "@/lib/session-date";

export default function PdfEditorPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const gate = usePathGate(); // Feature Permissions direct-URL gate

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

    // Match the dashboard theme choice (html.dark, persisted).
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
    return <NoAccessScreen feature={gate.deniedFeature} backHref="/dashboard/tools-hub" backLabel="Back to Tools" />;
  }

  if (!ready || gate.checking) {
    return (
      <main className="flex h-[100dvh] items-center justify-center bg-[#17102e] text-sm font-semibold text-violet-200">
        Opening PDF Editor…
      </main>
    );
  }

  return (
    <main className="h-[100dvh] w-full overflow-auto bg-gradient-to-br from-violet-50 via-white to-amber-50 dark:from-[#120b24] dark:via-[#17102e] dark:to-[#1e1238]">
      <PdfEditor />
      <PettyService />
      <StaffAssistant />
    </main>
  );
}
