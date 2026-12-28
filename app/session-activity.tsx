"use client";

/* Global staff-session watcher, mounted in the root layout so it runs
   on every page (customer homepage included):
   - Same day: visiting the homepage does NOT log staff out; the
     homepage Login button leads to /login, which auto-enters the
     dashboard while the server session is valid.
   - At/after 12 AM IST (midnight timer, or the tab regaining
     visibility/focus, or first opening the site next day): the
     session is cleared everywhere — server cookie included — so a
     fresh login is required that day. Redirect to /login only from
     protected staff pages; on the homepage / login page just clear
     silently so the next Login click shows the form. */

import { useEffect } from "react";
import {
  clearLoginSession,
  expireLoginSession,
  getLocalDateKey,
  getMillisecondsUntilNextMidnight,
  isProtectedStaffPath,
  isSessionFromPreviousDay,
} from "@/lib/session-date";

export default function SessionActivity() {
  useEffect(() => {
    let enabled = false;
    let lastWrite = 0;
    let alive = true;
    let expired = false;

    const expireForNewDay = () => {
      if (expired) return;
      expired = true;
      enabled = false;
      expireLoginSession();
      if (isProtectedStaffPath(window.location.pathname)) {
        window.location.replace("/login");
      }
    };

    const checkDayRollover = () => {
      if (isSessionFromPreviousDay()) expireForNewDay();
    };

    // First open on a new day: yesterday's stored login is over.
    checkDayRollover();

    if (!expired) {
      fetch("/api/auth/session", { cache: "no-store" })
        .then(response => (response.ok ? response.json() : null))
        .then(session => {
          if (!alive || expired) return;
          if (!session?.authenticated) {
            // Server says no session (logged out / new day / old token):
            // drop stale local login so nothing looks logged in.
            if (localStorage.getItem("loggedInUser")) {
              clearLoginSession();
              localStorage.removeItem("akshayaLastActivity");
            }
            return;
          }
          enabled = true;
          // Server only accepts today's token, so a missing local date
          // can safely be stamped today.
          if (!localStorage.getItem("loginSessionDate")) {
            localStorage.setItem("loginSessionDate", getLocalDateKey());
          }
          if (!localStorage.getItem("akshayaLastActivity")) {
            localStorage.setItem("akshayaLastActivity", String(Date.now()));
          }
        })
        .catch(() => {});
    }

    // Tab left open across midnight: log out at 12 AM IST.
    // Rescheduled daily so a login made after mount is covered too.
    let midnightTimer = 0;
    const scheduleMidnight = () => {
      midnightTimer = window.setTimeout(() => {
        if (localStorage.getItem("loggedInUser") || localStorage.getItem("loginSessionDate")) {
          expireForNewDay();
        }
        scheduleMidnight();
      }, getMillisecondsUntilNextMidnight());
    };
    scheduleMidnight();

    // Slept / backgrounded tab waking up next day.
    const onVisible = () => {
      if (document.visibilityState === "visible") checkDayRollover();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", checkDayRollover);

    const markActivity = () => {
      if (!enabled) return;
      const now = Date.now();
      if (now - lastWrite < 5000) return;
      lastWrite = now;
      localStorage.setItem("akshayaLastActivity", String(now));
    };
    const events: Array<keyof WindowEventMap> = ["pointerdown", "keydown", "touchstart", "scroll", "click"];
    events.forEach(event => window.addEventListener(event, markActivity, { passive: true }));
    return () => {
      alive = false;
      window.clearTimeout(midnightTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", checkDayRollover);
      events.forEach(event => window.removeEventListener(event, markActivity));
    };
  }, []);
  return null;
}
