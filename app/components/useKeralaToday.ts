"use client";

import { useEffect, useState } from "react";
import { msUntilNextKeralaMidnight, todayInKerala } from "@/lib/kerala-date";

/**
 * Kerala today (YYYY-MM-DD), computed in the BROWSER at mount and kept
 * live: recomputes on visibilitychange (tab/phone wake), on an hourly
 * interval, and on a timer to the next Asia/Kolkata midnight — so a page
 * left open overnight drops yesterday's items and updates
 * "ഇന്ന് അവസാനിക്കും" labels without a manual refresh, even if the HTML
 * or API payload it started from was cached/stale.
 */
export function useKeralaToday(): string {
  const [today, setToday] = useState(() => todayInKerala());

  useEffect(() => {
    let midnightTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => setToday(todayInKerala());
    const armMidnight = () => {
      midnightTimer = setTimeout(() => {
        refresh();
        armMidnight();
      }, msUntilNextKeralaMidnight());
    };
    refresh();
    armMidnight();
    const hourly = setInterval(refresh, 60 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refresh);
    return () => {
      if (midnightTimer) clearTimeout(midnightTimer);
      clearInterval(hourly);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  return today;
}

/**
 * A ticking "now" (ms epoch) for relative-time / stale labels: updates
 * every minute and on visibilitychange/focus, so "2 മണിക്കൂർ മുമ്പ്" never
 * stays frozen on a long-open or cached page.
 */
export function useNowTick(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    refresh();
    const timer = setInterval(refresh, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refresh);
    };
  }, [intervalMs]);

  return now;
}
