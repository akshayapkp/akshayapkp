"use client";

import { useEffect } from "react";

export default function SessionActivity() {
  useEffect(() => {
    let enabled = false;
    let lastWrite = 0;
    let alive = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(session => {
        if (!alive || !session?.authenticated) return;
        enabled = true;
        if (!localStorage.getItem("akshayaLastActivity")) {
          localStorage.setItem("akshayaLastActivity", String(Date.now()));
        }
      })
      .catch(() => {});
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
      events.forEach(event => window.removeEventListener(event, markActivity));
    };
  }, []);
  return null;
}
