"use client";

/* Homepage footer visitors counter (demo approved 2026-12-31).
 * Shows only when admin settings allow it AND the honest total has
 * crossed the auto-show threshold (default 1,000) — before that it
 * renders nothing, so the homepage never looks small. Numbers count
 * up when scrolled into view, unless the visitor turned animation
 * off (akshaya-animation) or prefers reduced motion. */

import { useEffect, useRef, useState } from "react";
import { Eye } from "lucide-react";
import {
  formatCount,
  sanitizeVisitorsSettings,
  type VisitorsSettings,
} from "@/lib/visitors-core";
import styles from "./VisitorsCounter.module.css";

interface Summary {
  settings: VisitorsSettings;
  show: boolean;
  today: number | null;
  total: number | null;
  online: number | null;
}

function useCountUp(target: number, active: boolean): number {
  const [value, setValue] = useState(0);
  const [noAnim] = useState(
    () =>
      typeof window !== "undefined" &&
      (localStorage.getItem("akshaya-animation") === "off" ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  );
  useEffect(() => {
    if (!active || noAnim) return;
    const start = performance.now();
    const duration = 1400;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, active, noAnim]);
  return noAnim && active ? target : value;
}

export default function VisitorsCounter() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [inView, setInView] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/visitors")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setSummary({
          settings: sanitizeVisitorsSettings(data.settings),
          show: data.show === true,
          today: typeof data.today === "number" ? data.today : null,
          total: typeof data.total === "number" ? data.total : null,
          online: typeof data.online === "number" ? data.online : null,
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setInView(true)),
      { threshold: 0.35 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [summary?.show]);

  const today = useCountUp(summary?.today ?? 0, inView);
  const total = useCountUp(summary?.total ?? 0, inView);

  if (!summary?.show) return null;
  const s = summary.settings;

  return (
    <div ref={ref} className={styles.wrap} aria-label="Website visitors">
      <span className={styles.label}>
        <Eye size={14} aria-hidden="true" /> Website Visitors
      </span>
      <span className={styles.nums}>
        {s.showToday && summary.today !== null && (
          <span className={styles.num}>
            <b>{formatCount(today)}</b>
            <small>ഇന്ന് വന്നവർ</small>
          </span>
        )}
        {s.showTotal && summary.total !== null && (
          <span className={styles.num}>
            <b>{formatCount(total)}+</b>
            <small>ആകെ സന്ദർശകർ</small>
          </span>
        )}
        {s.showOnline && summary.online !== null && (
          <span className={styles.live}>
            <span className={styles.pulse} aria-hidden="true" />
            ഇപ്പോൾ site-ൽ {formatCount(summary.online)} പേർ ഉണ്ട്
          </span>
        )}
      </span>
    </div>
  );
}
