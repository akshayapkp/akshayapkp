"use client";

/* Floating back-to-top (homepage): appears after scrolling down,
   smooth-scrolls up (instant under reduced motion / Animation OFF). */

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
          localStorage.getItem("akshaya-animation") === "off";
        window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
      }}
      style={{
        position: "fixed",
        right: 16,
        bottom: "calc(96px + env(safe-area-inset-bottom))",
        zIndex: 70,
        width: 44,
        height: 44,
        borderRadius: 999,
        border: "1px solid rgba(255,255,255,.35)",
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
