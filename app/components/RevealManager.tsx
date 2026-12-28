"use client";

/* Site-wide scroll/reveal animations (faceakshaya-style, lightweight):
   gentle fade-up (opacity + translateY 28px, ~700ms ease-out), cards
   stagger via --reveal-delay, trigger at ~15% in view, once-only per
   view, replay on every open/refresh (fresh DOM each load).
   - Content is only hidden when <html> has .reveal-armed, set by an
     inline pre-paint script in the root layout (never when JS is off,
     prefers-reduced-motion, or the visitor's Animation toggle is OFF).
   - If this manager never mounts, the inline script's failsafe timer
     reveals everything, so content can never stay hidden.
   - Turning Animation OFF reveals everything instantly; turning it
     back ON re-arms only not-yet-revealed elements. */

import { useEffect } from "react";

const ANIMATION_KEY = "akshaya-animation";
const TOGGLE_EVENT = "akshaya-festival-theme-change";

function animationOff(): boolean {
  try {
    return localStorage.getItem(ANIMATION_KEY) === "off";
  } catch {
    return false;
  }
}
function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
      node.dataset.revealed = "true";
      node.classList.add("reveal-in");
    };
    const revealAll = () => {
      document
        .querySelectorAll<HTMLElement>("[data-reveal]:not([data-revealed])")
        .forEach(reveal);
    };

    if (!("IntersectionObserver" in window) || reducedMotion() || animationOff()) {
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
      if (reducedMotion() || animationOff()) {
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

    // Dynamically added cards/sections (search results, posters, …).
    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((added) => {
          if (added instanceof HTMLElement) {
            if (added.matches("[data-reveal]:not([data-revealed])")) observe(added);
            scan(added);
          }
        });
      }
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    const onToggle = () => {
      if (animationOff() || reducedMotion()) {
        root.classList.remove("reveal-armed");
        revealAll();
      } else {
        root.classList.add("reveal-armed");
        scan(document);
      }
    };
    window.addEventListener(TOGGLE_EVENT, onToggle);
    window.addEventListener("storage", onToggle);

    return () => {
      observer.disconnect();
      earlyObserver.disconnect();
      mutations.disconnect();
      window.removeEventListener(TOGGLE_EVENT, onToggle);
      window.removeEventListener("storage", onToggle);
    };
  }, []);

  return null;
}
