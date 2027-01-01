"use client";

/* Site-wide scroll/reveal animations (faceakshaya-style, lightweight):
   gentle fade-up (opacity + translateY 28px, ~700ms ease-out), cards
   stagger via --reveal-delay, trigger at ~15% in view, once-only per
   view, replay on every open/refresh (fresh DOM each load).
   - Content is only hidden when <html> has .reveal-armed, set by an
     inline pre-paint script in the root layout (never when JS is off,
     prefers-reduced-motion, or staff Animation is OFF).
   - If this manager never mounts, the inline script's failsafe timer
     reveals everything, so content can never stay hidden.
   - Staff-side Animation OFF reveals everything instantly; turning
     it back ON re-arms only not-yet-revealed elements.

   Animation upgrade 2027-01-01 additions:
   - Pixel Reveal: [data-reveal="pixel"] gets a pixel-grid overlay
     that clears diagonally (~800ms) on entrance. Full intensity
     only; Soft = plain fade-up, Off/reduced = instant.
   - Parallax: [data-parallax="0.06"] layers drift on scroll
     (rAF-throttled, IntersectionObserver-gated so offscreen layers
     cost nothing). Soft = half strength, Off/reduced = none.
   Intensity comes from html[data-anim-intensity] (ThemeManager). */

import { useEffect } from "react";
import { isAnimationOffForPath } from "@/lib/appearance-themes";

const TOGGLE_EVENT = "akshaya-festival-theme-change";

function animationOff(): boolean {
  // Home surface ignores the removed visitor toggle's stale "off";
  // staff surface still honours the staff login's saved choice.
  return isAnimationOffForPath(window.location.pathname);
}
function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function intensity(): "off" | "soft" | "full" {
  const v = document.documentElement.dataset.animIntensity;
  return v === "off" || v === "soft" ? v : "full";
}
function motionAllowed(): boolean {
  return !reducedMotion() && !animationOff() && intensity() !== "off";
}

/* Pixel-grid overlay that clears diagonally, then removes itself.
   The host content is never hidden by this — worst case the overlay
   is simply absent and the normal fade-up plays. */
function pixelReveal(node: HTMLElement) {
  if (intensity() !== "full" || !motionAllowed()) return;
  if (node.querySelector(":scope > .pixel-reveal-overlay")) return;
  const cols = 14;
  const rows = 9;
  const overlay = document.createElement("div");
  overlay.className = "pixel-reveal-overlay";
  overlay.setAttribute("aria-hidden", "true");
  overlay.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  overlay.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = document.createElement("span");
      cell.className = "pixel-reveal-cell";
      cell.style.transitionDelay = `${(r + c) * 34}ms`;
      overlay.appendChild(cell);
    }
  }
  if (getComputedStyle(node).position === "static") {
    node.classList.add("pixel-reveal-host");
  }
  node.appendChild(overlay);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => overlay.classList.add("clearing"));
  });
  window.setTimeout(() => overlay.remove(), 1500);
}

export default function RevealManager() {
  useEffect(() => {
    const root = document.documentElement;
    // Manager is alive: cancel the inline failsafe that would reveal all.
    const w = window as unknown as { __revealFailsafe?: number };
    if (w.__revealFailsafe) {
      window.clearTimeout(w.__revealFailsafe);
      w.__revealFailsafe = undefined;
    }

    const reveal = (node: HTMLElement) => {
      const wasRevealed = Boolean(node.dataset.revealed);
      node.dataset.revealed = "true";
      node.classList.add("reveal-in");
      if (!wasRevealed && node.dataset.reveal === "pixel") pixelReveal(node);
    };
    const revealAll = () => {
      document
        .querySelectorAll<HTMLElement>("[data-reveal]:not([data-revealed])")
        .forEach(reveal);
    };

    if (!("IntersectionObserver" in window) || !motionAllowed()) {
      root.classList.remove("reveal-armed");
      revealAll();
      // Still watch the toggle so turning animation ON later re-arms
      // below-fold elements for the rest of this view.
    }

    const makeObserver = (threshold: number) =>
      new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              reveal(entry.target as HTMLElement);
              observer.unobserve(entry.target);
              earlyObserver.unobserve(entry.target);
            }
          }
        },
        { threshold, rootMargin: "0px 0px -6% 0px" }
      );
    const observer = makeObserver(0.15);
    const earlyObserver = makeObserver(0.01);

    const observe = (node: HTMLElement) => {
      if (node.dataset.revealed) return;
      if (!motionAllowed()) {
        reveal(node);
        return;
      }
      root.classList.add("reveal-armed");
      const early = node.dataset.revealThreshold === "early";
      (early ? earlyObserver : observer).observe(node);
    };
    const scan = (scope: ParentNode) => {
      scope
        .querySelectorAll<HTMLElement>("[data-reveal]:not([data-revealed])")
        .forEach(observe);
    };
    scan(document);

    /* ---- Parallax layers: [data-parallax="<factor>"] ----
       Scroll drift only (mouse parallax stays homepage-hero local).
       Layers are tracked only while near the viewport. */
    const parallaxLayers = new Set<HTMLElement>();
    let parallaxRaf = 0;
    const applyParallax = () => {
      parallaxRaf = 0;
      if (!motionAllowed()) return;
      const strength = intensity() === "soft" ? 0.5 : 1;
      const vh = window.innerHeight;
      parallaxLayers.forEach((layer) => {
        const factor = parseFloat(layer.dataset.parallax || "0.05") || 0.05;
        const rect = layer.parentElement?.getBoundingClientRect();
        if (!rect) return;
        const progress = (rect.top + rect.height / 2 - vh / 2) / vh;
        const y = Math.max(-60, Math.min(60, -progress * factor * 320 * strength));
        layer.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
      });
    };
    const queueParallax = () => {
      if (!parallaxRaf) parallaxRaf = requestAnimationFrame(applyParallax);
    };
    const parallaxObserver =
      "IntersectionObserver" in window
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                const el = entry.target as HTMLElement;
                if (entry.isIntersecting) parallaxLayers.add(el);
                else {
                  parallaxLayers.delete(el);
                  el.style.transform = "";
                }
              }
              queueParallax();
            },
            { rootMargin: "25% 0px 25% 0px" }
          )
        : null;
    const scanParallax = (scope: ParentNode) => {
      if (!parallaxObserver) return;
      scope
        .querySelectorAll<HTMLElement>("[data-parallax]")
        .forEach((el) => parallaxObserver.observe(el));
    };
    scanParallax(document);
    window.addEventListener("scroll", queueParallax, { passive: true });
    window.addEventListener("resize", queueParallax);

    // Dynamically added cards/sections (search results, posters, …).
    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((added) => {
          if (added instanceof HTMLElement) {
            if (added.matches("[data-reveal]:not([data-revealed])")) observe(added);
            if (added.matches("[data-parallax]")) scanParallax(added.parentNode ?? added);
            scan(added);
            scanParallax(added);
          }
        });
      }
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    const onToggle = () => {
      if (!motionAllowed()) {
        root.classList.remove("reveal-armed");
        revealAll();
        parallaxLayers.forEach((el) => {
          el.style.transform = "";
        });
      } else {
        root.classList.add("reveal-armed");
        scan(document);
        queueParallax();
      }
    };
    window.addEventListener(TOGGLE_EVENT, onToggle);
    window.addEventListener("storage", onToggle);

    return () => {
      observer.disconnect();
      earlyObserver.disconnect();
      parallaxObserver?.disconnect();
      mutations.disconnect();
      window.removeEventListener("scroll", queueParallax);
      window.removeEventListener("resize", queueParallax);
      window.removeEventListener(TOGGLE_EVENT, onToggle);
      window.removeEventListener("storage", onToggle);
      if (parallaxRaf) cancelAnimationFrame(parallaxRaf);
    };
  }, []);

  return null;
}
