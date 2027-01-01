"use client";

/* Standalone full-page Print Station (no dashboard sidebar, no popup),
   like /pdf-editor. Staff-login gated the same way; Live Jobs needs the
   "Print Station" permission, settings/Drive stay admin-only (enforced
   by the APIs). */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import PrintStationAdmin from "@/app/dashboard/print-station/PrintStationAdmin";
import PettyService from "@/app/dashboard/components/PettyService";
import { NoAccessScreen, usePathGate } from "@/app/components/FeatureGate";
import StaffAssistant from "@/app/dashboard/components/StaffAssistant";
import {
  clearLoginSession,
  getMillisecondsUntilNextMidnight,
  isSessionFromToday,
} from "@/lib/session-date";

export default function PrintStationAdminPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const gate = usePathGate(); // Feature Permissions direct-URL gate

  useEffect(() => {
    const expireSession = () => {
      clearLoginSession();
      localStorage.removeItem("akshayaLastActivity");
      fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(
        () => {},
      );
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
      getMillisecondsUntilNextMidnight(),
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
    return <NoAccessScreen feature={gate.deniedFeature} backHref="/dashboard" backLabel="Back to Dashboard" />;
  }

  if (!ready || gate.checking) {
    return (
      <main className="flex h-[100dvh] items-center justify-center bg-[#17102e] text-sm font-semibold text-violet-200">
        Opening Print Station…
      </main>
    );
  }

  return (
    <main className="tool-page-rise h-[100dvh] w-full overflow-auto">
      <PrintStationAdmin />
      <PettyService />
      <StaffAssistant />
    </main>
  );
}
