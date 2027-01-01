"use client";

/* Floating back-to-top (homepage): appears after scrolling down,
   smooth-scrolls up (instant under reduced motion / intensity Off). */

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

export default function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 700);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      aria-label="മുകളിലേക്ക് പോകുക · Back to top"
      title="Back to top"
      onClick={() => {
        const calm =
          window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
          document.documentElement.dataset.animIntensity === "off";
        window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
      }}
      style={{
        position: "fixed",
        /* Stacked ABOVE the floating WhatsApp button (right 18, bottom 96,
           56px circle, z 90 in app/page.tsx): centre-aligned with it
           (18 + 28 - 22 = 24) and 12px clear above it (96 + 56 + 12).
           Previously this sat at bottom 96/right 16, i.e. almost exactly
           behind the WhatsApp circle, so on scroll only a dark crescent
           of it peeked out below the icon (Irfan photo 2026-12-31). */
        right: 24,
        bottom: "calc(164px + env(safe-area-inset-bottom))",
        zIndex: 70,
        width: 44,
        height: 44,
        borderRadius: 999,
        border: "1.5px solid rgba(255,255,255,.65)",
        background: "rgba(13,44,102,.9)",
        color: "#fff",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        boxShadow: "0 10px 26px rgba(13,44,102,.35)",
        backdropFilter: "blur(8px)",
      }}
    >
      <ArrowUp size={20} />
    </button>
  );
}
