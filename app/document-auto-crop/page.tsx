"use client";

/* Standalone full-page Document Auto Crop tool (no dashboard sidebar,
   no popup/modal), like /pdf-editor and /aadhaar-enrollment.
   Staff-login gated the same way: a same-day login session is required,
   otherwise back to /login. All document processing is in-browser. */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import DocumentAutoCropTool from "./DocumentAutoCropTool";
import PettyService from "@/app/dashboard/components/PettyService";
import { NoAccessScreen, usePathGate } from "@/app/components/FeatureGate";
import StaffAssistant from "@/app/dashboard/components/StaffAssistant";
import {
  clearLoginSession,
  getMillisecondsUntilNextMidnight,
  isSessionFromToday,
} from "@/lib/session-date";

export default function DocumentAutoCropPage() {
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
      <main className="flex h-[100dvh] items-center justify-center bg-slate-100 text-sm font-semibold text-slate-600 dark:bg-slate-950 dark:text-slate-300">
        Opening Document Auto Crop…
      </main>
    );
  }

  return (
    <main className="h-[100dvh] w-full overflow-hidden bg-slate-100 dark:bg-slate-950">
      <DocumentAutoCropTool onBack={() => router.push("/dashboard/tools-hub")} />
      <PettyService />
      <StaffAssistant />
    </main>
  );
}
