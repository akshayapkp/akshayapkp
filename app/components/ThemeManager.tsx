"use client";

/**
 * ThemeManager — applies the Appearance Theme Studio selection site-wide.
 *
 * - On load: applies the localStorage cache immediately (the pre-paint
 *   script in app/layout.tsx already did this before first paint), then
 *   fetches /api/homepage-settings and applies the saved appearance.
 * - Settings page previews/saves dispatch "akshaya-appearance-change" so
 *   the change is instant in this tab; the cache + "storage" event carry
 *   it to other tabs. Staff PCs left open all day re-check on focus and
 *   every 5 minutes, so a theme saved on one PC reaches the others.
 * - Renders the subtle ambient animation layer (aurora / bubbles /
 *   hairline / sparkles / wave) behind the content. It never blocks
 *   clicks or scroll, respects staff-side Animation OFF
 *   (akshaya-animation; customer surface ignores it — button removed
 *   2027-01-01) and prefers-reduced-motion, and sits below the
 *   festival decorations, which still overlay on festival days.
 */

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  APPEARANCE_CACHE_KEY,
  APPEARANCE_EVENT,
  DEFAULT_APPEARANCE,
  applyAppearance,
  isAnimationOffForPath,
  buildCache,
  normalizeAppearance,
  readAppearanceCache,
  type AppearanceSettings,
  type SurfaceSelection,
} from "@/lib/appearance-themes";
import { loadUserPreferences } from "./useUserPreferences";
import type { ThemeMode } from "@/lib/user-preferences";

const ANIMATION_KEY = "akshaya-animation";
const FESTIVAL_TOGGLE_EVENT = "akshaya-festival-theme-change";

/** Deterministic ambient particles (bubbles / sparkles share the layer). */
const PARTICLES = [
  { x: "6%", size: 54, dur: "30s", delay: "-6s", drift: "42px" },
  { x: "14%", size: 22, dur: "21s", delay: "-13s", drift: "-30px" },
  { x: "23%", size: 78, dur: "38s", delay: "-19s", drift: "54px" },
  { x: "33%", size: 30, dur: "24s", delay: "-4s", drift: "-38px" },
  { x: "44%", size: 16, dur: "18s", delay: "-9s", drift: "26px" },
  { x: "55%", size: 64, dur: "34s", delay: "-24s", drift: "-48px" },
  { x: "64%", size: 26, dur: "22s", delay: "-15s", drift: "34px" },
  { x: "73%", size: 88, dur: "42s", delay: "-28s", drift: "-56px" },
  { x: "82%", size: 34, dur: "26s", delay: "-8s", drift: "40px" },
  { x: "90%", size: 20, dur: "19s", delay: "-17s", drift: "-28px" },
  { x: "96%", size: 46, dur: "32s", delay: "-21s", drift: "36px" },
];

export default function ThemeManager() {
  const pathname = usePathname() || "/";
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const appearanceRef = useRef<AppearanceSettings>(DEFAULT_APPEARANCE);
  /* Per-login staff theme override (Area 10): this login's own staff
     selection replaces the common staff selection for them only. The
     customer homepage selection is never personalized. The override
     is applied with cache:false so it never leaks into the shared
     browser pre-paint cache for the next login on this computer. */
  const staffOverrideRef = useRef<SurfaceSelection | null>(null);
  const previewingRef = useRef(false);

  const withOverride = (common: AppearanceSettings): AppearanceSettings =>
    staffOverrideRef.current
      ? { ...common, staff: staffOverrideRef.current }
      : common;
  const [visitorAnimOff, setVisitorAnimOff] = useState(false);

  // Route change: re-derive the surface + animation attributes.
  useEffect(() => {
    applyAppearance(appearanceRef.current, pathname, { cache: false });
  }, [pathname]);

  useEffect(() => {
    let cancelled = false;

    const syncVisitorToggle = () => {
      try {
        setVisitorAnimOff(isAnimationOffForPath(window.location.pathname));
      } catch {
        setVisitorAnimOff(false);
      }
    };
    syncVisitorToggle();

    // 1) Cached theme first (instant, works offline).
    const cached = readAppearanceCache();
    if (cached?.appearance) {
      appearanceRef.current = normalizeAppearance({ appearance: cached.appearance });
      applyAppearance(appearanceRef.current, pathnameRef.current, { cache: false });
    }

    // 2) Saved theme from the server (public read, same as homepage).
    async function fetchSaved() {
      if (previewingRef.current) return;
      try {
        const response = await fetch("/api/homepage-settings", { cache: "no-store" });
        if (!response.ok) return;
        const payload = await response.json();
        if (cancelled || previewingRef.current) return;
        const appearance = normalizeAppearance(payload.homepageSettings);
        appearanceRef.current = withOverride(appearance);
        applyAppearance(appearanceRef.current, pathnameRef.current, {
          cache: !staffOverrideRef.current,
        });
        if (staffOverrideRef.current) {
          // Pre-paint cache keeps the COMMON theme for the next login.
          try {
            localStorage.setItem(
              APPEARANCE_CACHE_KEY,
              JSON.stringify(buildCache(appearance))
            );
          } catch { /* ignore */ }
        }
      } catch {
        /* offline / not configured — cached or default theme stays */
      }
    }
    void fetchSaved();

    // 3) This login's own preferences (staff theme + animation).
    //    Logged-out visitors get ready-with-empty and nothing changes:
    //    the public homepage stays common/per-visitor as before.
    void loadUserPreferences().then((prefs) => {
      if (cancelled || !prefs.username) return;
      const override = prefs.own.appearanceStaff as SurfaceSelection | undefined;
      if (override?.template) {
        staffOverrideRef.current = normalizeAppearance({
          appearance: { ...appearanceRef.current, staff: override },
        }).staff;
        if (!previewingRef.current) {
          appearanceRef.current = withOverride(appearanceRef.current);
          applyAppearance(appearanceRef.current, pathnameRef.current, { cache: false });
        }
      }
      const themeMode = prefs.own.themeMode as ThemeMode | undefined;
      if (themeMode) {
        try {
          localStorage.setItem(ANIMATION_KEY, themeMode.animation);
        } catch { /* ignore */ }
        setVisitorAnimOff(themeMode.animation === "off");
      }
    });

    const onAppearanceEvent = (event: Event) => {
      const detail = (event as CustomEvent).detail as
        | { appearance?: AppearanceSettings; preview?: boolean }
        | undefined;
      if (!detail?.appearance) return;
      previewingRef.current = Boolean(detail.preview);
      appearanceRef.current = normalizeAppearance({ appearance: detail.appearance });
      applyAppearance(appearanceRef.current, pathnameRef.current, {
        cache: !detail.preview,
      });
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key === ANIMATION_KEY) syncVisitorToggle();
      if (event.key === APPEARANCE_CACHE_KEY && !previewingRef.current) {
        const next = readAppearanceCache();
        if (next?.appearance) {
          appearanceRef.current = normalizeAppearance({ appearance: next.appearance });
          applyAppearance(appearanceRef.current, pathnameRef.current, { cache: false });
        }
      }
    };

    // Dark-mode toggle (.dark on <html>): templates with a night palette
    // (Planner Cream) swap to it; others re-apply unchanged.
    const darkObserver = new MutationObserver(() => {
      if (!previewingRef.current) {
        applyAppearance(appearanceRef.current, pathnameRef.current, { cache: false });
      }
    });
    darkObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const onFocus = () => void fetchSaved();
    const interval = window.setInterval(() => void fetchSaved(), 5 * 60 * 1000);

    window.addEventListener(APPEARANCE_EVENT, onAppearanceEvent);
    window.addEventListener("storage", onStorage);
    window.addEventListener(FESTIVAL_TOGGLE_EVENT, syncVisitorToggle);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      darkObserver.disconnect();
      window.clearInterval(interval);
      window.removeEventListener(APPEARANCE_EVENT, onAppearanceEvent);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(FESTIVAL_TOGGLE_EVENT, syncVisitorToggle);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="akshaya-ambient"
      data-visitor-anim={visitorAnimOff ? "off" : "on"}
    >
      <span className="akshaya-ambient-glow akshaya-ambient-glow-a" />
      <span className="akshaya-ambient-glow akshaya-ambient-glow-b" />
      <span className="akshaya-ambient-lines" />
      {PARTICLES.map((p, i) => (
        <span
          key={i}
          className="akshaya-ambient-particle"
          style={
            {
              left: p.x,
              width: p.size,
              height: p.size,
              animationDelay: p.delay,
              "--ambient-dur": p.dur,
              "--ambient-drift": p.drift,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
