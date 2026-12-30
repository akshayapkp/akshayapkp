"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  activeFestivalFallback,
  istDateString,
  type ActiveFestival,
  type FestivalTheme,
} from "./lib/festivals";
import { saveUserPreference } from "./components/useUserPreferences";

/**
 * Automatic festival theme layer (homepage hero + dashboard banner).
 * Calendar/logic: app/lib/festivals.ts (edit dates there each year).
 * Themes appear before each festival, peak on the day, fade after, then
 * vanish. Preview: ?festival=onam|christmas|deepavali|eid-fitr|eid-adha|
 * vishu|new-year|off. Staff Auto/Off toggle is per-device (localStorage).
 * Everything is pointer-events:none, reduced-motion safe, and confetti
 * fires once per session per surface per festival.
 */

const TOGGLE_KEY = "akshaya-festival-theme"; // "auto" (default) | "off"
const TOGGLE_EVENT = "akshaya-festival-theme-change";
/** Floating Animation ON/OFF (per-visitor, default ON). */
export const ANIMATION_KEY = "akshaya-animation"; // "on" (default) | "off"
export function isAnimationOff(): boolean {
  try {
    return localStorage.getItem(ANIMATION_KEY) === "off";
  } catch {
    return false;
  }
}

/**
 * Per-visitor dismiss: pressing ✕ hides the decoration ONLY in that
 * visitor's own browser, for that festival+year. It is never a global
 * or server setting, and the next festival shows again automatically.
 */
export function festivalDismissKey(active: ActiveFestival): string {
  return `akshaya-festival-dismissed:${active.festival.id}-${active.mainDate.slice(0, 4)}`;
}
export function isFestivalDismissed(active: ActiveFestival | null): boolean {
  if (!active) return false;
  try {
    return localStorage.getItem(festivalDismissKey(active)) === "1";
  } catch {
    return false;
  }
}
export function dismissFestival(active: ActiveFestival): void {
  try {
    localStorage.setItem(festivalDismissKey(active), "1");
  } catch {
    /* storage unavailable: hide for this page view via the event below */
  }
  window.dispatchEvent(new Event(TOGGLE_EVENT));
}

export interface FestivalState {
  /** Festival to show (null on normal days / when suppressed). */
  active: ActiveFestival | null;
  /** Festival for today before dismiss/toggle suppression. */
  rawActive: ActiveFestival | null;
  /** True when decoration is hidden by ✕, Animation OFF, staff Off or ?festival=off. */
  suppressed: boolean;
  animationOff: boolean;
  dismissed: boolean;
  staffOff: boolean;
}

export function useFestivalState(): FestivalState {
  const [state, setState] = useState<FestivalState>({
    active: null, rawActive: null, suppressed: false, animationOff: false, dismissed: false, staffOff: false,
  });
  useEffect(() => {
    let cancelled = false;
    const apply = (raw: ActiveFestival | null, previewOff: boolean) => {
      if (cancelled) return;
      const animationOff = isAnimationOff();
      let staffOff = false;
      try { staffOff = localStorage.getItem(TOGGLE_KEY) === "off"; } catch { /* automatic */ }
      const dismissed = isFestivalDismissed(raw);
      const suppressed = previewOff || animationOff || staffOff || dismissed;
      setState({ active: suppressed ? null : raw, rawActive: raw, suppressed, animationOff, dismissed, staffOff });
    };
    const compute = async () => {
      const params = new URLSearchParams(window.location.search);
      const override = params.get("festival");
      const legacy = params.get("newyear");
      if (override === "off" || legacy === "off") { apply(null, true); return; }
      // ?festival=none|bubbles previews a normal (non-festival) day.
      if (override === "none" || override === "bubbles") { apply(null, false); return; }
      if (override || legacy) {
        apply(activeFestivalFallback(new Date(), override, legacy), false);
        return;
      }
      // Provisional from the fallback snapshot so dismiss/toggle state
      // is respected immediately; the feed answer refines it below.
      apply(activeFestivalFallback(new Date()), false);
      // Automatic: server fetches the Kerala calendar feeds (weekly
      // cache). Render never waits; failure falls back to snapshot.
      try {
        const res = await fetch("/api/festival-theme", { signal: AbortSignal.timeout(6000) });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { active: ActiveFestival | null };
        apply(data.active ?? null, false);
      } catch {
        apply(activeFestivalFallback(new Date()), false);
      }
    };
    void compute();
    const timer = window.setInterval(() => void compute(), 60 * 60_000);
    const onToggle = () => void compute();
    window.addEventListener("storage", onToggle);
    window.addEventListener(TOGGLE_EVENT, onToggle);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("storage", onToggle);
      window.removeEventListener(TOGGLE_EVENT, onToggle);
    };
  }, []);
  return state;
}

export function useActiveFestival(): ActiveFestival | null {
  return useFestivalState().active;
}

/** ✕ close button: hides decoration for this visitor/browser only. */
export function FestivalDismissButton({
  active,
  className,
  style,
}: {
  active: ActiveFestival | null;
  className?: string;
  style?: React.CSSProperties;
}) {
  if (!active) return null;
  return (
    <button
      type="button"
      className={className}
      data-festival-dismiss={active.festival.id}
      onClick={() => dismissFestival(active)}
      aria-label="ആഘോഷ അലങ്കാരം അടയ്ക്കുക · Close festival decoration"
      title="Close festival decoration (only on this device)"
      style={{
        width: 30,
        height: 30,
        minWidth: 30,
        borderRadius: 999,
        border: "1px solid rgba(255,255,255,.45)",
        background: "rgba(0,0,0,.22)",
        color: "#fff",
        fontSize: 14,
        lineHeight: 1,
        cursor: "pointer",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        ...style,
      }}
    >
      ✕
    </button>
  );
}

/** Staff-side Auto/Off switch (per-device only; default Auto). */
export function FestivalThemeToggle() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    try {
      setOff(localStorage.getItem(TOGGLE_KEY) === "off");
    } catch {
      /* ignore */
    }
  }, []);
  const toggle = () => {
    const next = !off;
    setOff(next);
    try {
      localStorage.setItem(TOGGLE_KEY, next ? "off" : "auto");
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event(TOGGLE_EVENT));
  };
  return (
    <>
    <style>{`@media (max-width:640px){.akshaya-fest-toggle{right:14px !important}}`}</style>
    <button
      type="button"
      onClick={toggle}
      title="Festival theme on this device: automatic by date, or off"
      aria-pressed={!off}
      className="akshaya-fest-toggle"
      style={{
        position: "absolute",
        right: 176,
        bottom: 10,
        zIndex: 21,
        border: "1px solid rgba(255,255,255,.28)",
        background: "rgba(255,255,255,.12)",
        color: "#fff",
        borderRadius: 999,
        padding: "4px 11px",
        fontSize: 11,
        fontWeight: 700,
        cursor: "pointer",
        backdropFilter: "blur(8px)",
      }}
    >
      🎉 Festival: {off ? "Off" : "Auto"}
    </button>
    </>
  );
}

/**
 * Floating Animation ON/OFF pill (bottom corner, per-visitor only).
 * OFF stops the interactive particles + festival decoration on this
 * device; ON restores them and clears any ✕ dismiss for the current
 * festival, so decoration can always be brought back with one press.
 */
export function AnimationToggle({ state, surface = "home" }: { state: FestivalState; surface?: "home" | "dashboard" }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const on = !state.animationOff && !state.dismissed && !state.staffOff;
  const toggle = () => {
    try {
      if (on) {
        localStorage.setItem(ANIMATION_KEY, "off");
      } else {
        localStorage.setItem(ANIMATION_KEY, "on");
        localStorage.setItem(TOGGLE_KEY, "auto");
        if (state.rawActive) localStorage.removeItem(festivalDismissKey(state.rawActive));
      }
    } catch {
      /* storage unavailable: event below still re-renders this view */
    }
    /* Per-login (Area 10): when a staff login is active the choice
       also saves to their own panel and follows them across centre
       computers. Logged-out visitors: server refuses, per-visitor
       localStorage behaviour is unchanged. */
    try {
      void saveUserPreference("themeMode", {
        mode: localStorage.getItem("theme") === "dark" ? "dark" : "light",
        animation: on ? "off" : "on",
      });
    } catch { /* ignore */ }
    window.dispatchEvent(new Event(TOGGLE_EVENT));
  };
  if (!mounted) return null;
  return createPortal(
    <>
      <style>{`@media (max-width:900px){.akshaya-anim-toggle{bottom:calc(92px + env(safe-area-inset-bottom)) !important}}`}</style>
      <button
        type="button"
        onClick={toggle}
        data-animation-toggle={on ? "on" : "off"}
        aria-pressed={on}
        aria-label={on ? "അനിമേഷൻ ഓഫ് ചെയ്യുക · Turn animation off" : "അനിമേഷൻ ഓൺ ചെയ്യുക · Turn animation on"}
        title={on ? "Animation on (only this device) — press to turn off" : "Animation off (only this device) — press to turn on"}
        className="akshaya-anim-toggle"
        style={{
          position: "fixed",
          left: 14,
          bottom: surface === "dashboard" ? "calc(78px + env(safe-area-inset-bottom))" : "calc(14px + env(safe-area-inset-bottom))",
          zIndex: 70,
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          minHeight: 38,
          padding: "7px 13px",
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,.35)",
          background: on ? "rgba(13,44,102,.88)" : "rgba(71,85,105,.88)",
          color: "#fff",
          fontSize: 12,
          fontWeight: 800,
          cursor: "pointer",
          boxShadow: "0 10px 26px rgba(13,44,102,.35)",
          backdropFilter: "blur(8px)",
          opacity: on ? 1 : 0.85,
        }}
      >
        <span aria-hidden="true">{on ? "✨" : "☆"}</span>
        Animation {on ? "ON" : "OFF"}
      </button>
    </>,
    document.body,
  );
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

function GarlandOrnament({
  festival,
  x,
  y,
  color,
  delay,
  small,
  index,
  reduced,
}: {
  festival: FestivalTheme;
  x: number;
  y: number;
  color: string;
  delay: number;
  small: boolean;
  index: number;
  reduced: boolean;
}) {
  const cls = reduced ? undefined : "akshaya-fest-twinkle";
  const style = { animationDelay: `${delay}s` } as React.CSSProperties;
  const r = small ? 4.4 : 5.4;
  switch (festival.decoration) {
    case "flowers":
      // Pookkalam-style flower: petals around a centre dot.
      return (
        <g className={cls} style={style}>
          {[0, 72, 144, 216, 288].map((a) => (
            <circle
              key={a}
              cx={x + Math.cos((a * Math.PI) / 180) * r * 0.95}
              cy={y + Math.sin((a * Math.PI) / 180) * r * 0.95}
              r={r * 0.72}
              fill={color}
              opacity="0.92"
            />
          ))}
          <circle cx={x} cy={y} r={r * 0.55} fill="#fff7d6" />
        </g>
      );
    case "diya":
      // Warm diya flame over a small bowl.
      return (
        <g className={cls} style={style}>
          <ellipse cx={x} cy={y - 2} rx={r * 0.55} ry={r * 1.05} fill={color} style={{ filter: `drop-shadow(0 0 7px ${color})` }} />
          <path d={`M ${x - r * 1.25} ${y + r * 0.7} Q ${x} ${y + r * 1.9} ${x + r * 1.25} ${y + r * 0.7} Z`} fill="#92400e" />
        </g>
      );
    case "crescent":
      return index % 3 === 2 ? (
        <path
          className={cls}
          style={style}
          d={`M ${x} ${y - r} L ${x + r * 0.32} ${y - r * 0.32} L ${x + r} ${y - r * 0.3} L ${x + r * 0.45} ${y + r * 0.18} L ${x + r * 0.62} ${y + r} L ${x} ${y + r * 0.5} L ${x - r * 0.62} ${y + r} L ${x - r * 0.45} ${y + r * 0.18} L ${x - r} ${y - r * 0.3} L ${x - r * 0.32} ${y - r * 0.32} Z`}
          fill="#f5c542"
        />
      ) : (
        <path
          className={cls}
          d={`M ${x + r * 0.9} ${y - r} A ${r * 1.15} ${r * 1.15} 0 1 0 ${x + r * 0.9} ${y + r} A ${r * 0.9} ${r * 0.9} 0 1 1 ${x + r * 0.9} ${y - r} Z`}
          fill={color}
          style={{ ...style, filter: `drop-shadow(0 0 6px ${color})` }}
        />
      );
    default: // lights / snow bulbs
      return (
        <circle
          className={cls}
          cx={x}
          cy={y}
          r={r}
          fill={color}
          style={{ ...style, filter: `drop-shadow(0 0 6px ${color})` }}
        />
      );
  }
}

/** Garland across the top of its (relative) parent, in festival colours. */
export function FestivalGarland({
  active,
  small = false,
}: {
  active: ActiveFestival | null;
  small?: boolean;
}) {
  const reduced = useReducedMotion();
  const [sway, setSway] = useState(0);
  if (!active) return null;
  const { festival, intensity } = active;
  const count = small ? 28 : 40;
  const ornaments = Array.from({ length: count }, (_, i) => {
    const x = (i / (count - 1)) * 1200;
    const phase = ((x % 400) / 400) * Math.PI;
    const y = 12 + Math.sin(phase) * (small ? 20 : 30);
    return { x, y, color: festival.colors[i % festival.colors.length], delay: (i % 7) * 0.28 };
  });
  return (
    <svg
      className="akshaya-fest-garland"
      data-festival={festival.id}
      data-festival-garland={festival.id}
      data-sway-count={sway}
      viewBox="0 0 1200 72"
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ opacity: 0.35 + intensity * 0.65, height: small ? 38 : 56 }}
    >
      <style>{`
        .akshaya-fest-garland{position:absolute;top:0;left:0;width:100%;pointer-events:none;z-index:3}
        .akshaya-fest-twinkle{animation:akshaya-fest-twinkle 1.6s ease-in-out infinite alternate}
        @keyframes akshaya-fest-twinkle{from{opacity:.4}to{opacity:1}}
        .akshaya-fest-ornament{pointer-events:auto;cursor:pointer}
        .akshaya-fest-sway{transform-origin:600px 0px;animation:akshaya-fest-sway 1.7s cubic-bezier(.34,1.2,.5,1) both}
        @keyframes akshaya-fest-sway{0%{transform:rotate(0deg)}22%{transform:rotate(2.1deg)}48%{transform:rotate(-1.7deg)}72%{transform:rotate(.9deg)}100%{transform:rotate(0deg)}}
        @media (prefers-reduced-motion: reduce){.akshaya-fest-twinkle{animation:none;opacity:.92}.akshaya-fest-sway{animation:none}}
      `}</style>
      <g key={sway} className={sway > 0 && !reduced ? "akshaya-fest-sway" : undefined}>
        {[0, 400, 800].map((x0) => (
          <path
            key={x0}
            d={`M ${x0} 6 Q ${x0 + 200} ${small ? 52 : 70} ${x0 + 400} 6`}
            fill="none"
            stroke="rgba(120,140,170,.55)"
            strokeWidth="1.6"
          />
        ))}
        {ornaments.map((o, i) => (
          <g
            key={i}
            className="akshaya-fest-ornament"
            data-festival-ornament={i}
            onClick={() => setSway((s) => s + 1)}
          >
            {/* generous invisible tap target around each bulb/ornament */}
            <circle cx={o.x} cy={o.y} r={small ? 13 : 15} fill="transparent" />
            <line x1={o.x} y1={o.y - 8} x2={o.x} y2={o.y - 1} stroke="rgba(120,140,170,.7)" strokeWidth="1.4" />
            <GarlandOrnament festival={festival} {...o} small={small} index={i} reduced={reduced} />
          </g>
        ))}
      </g>
    </svg>
  );
}

/** Gentle falling sparkles/petals/snow inside the hero. */
export function FestivalSparkles({ active }: { active: ActiveFestival | null }) {
  const reduced = useReducedMotion();
  if (!active || reduced) return null;
  const { festival, intensity } = active;
  const snow = festival.decoration === "snow";
  const count = Math.round((snow ? 34 : 26) * intensity);
  const sparkles = Array.from({ length: count }, (_, i) => ({
    left: (i * 37.7 + 11) % 100,
    size: snow ? 4 + ((i * 7) % 5) : 3 + ((i * 7) % 4),
    duration: (snow ? 10 : 7) + ((i * 13) % 6),
    delay: -((i * 1.7) % 9),
    color: snow && i % 3 !== 0 ? "#ffffff" : festival.colors[i % festival.colors.length],
  }));
  return (
    <span className="akshaya-fest-sparkles" aria-hidden="true">
      <style>{`
        .akshaya-fest-sparkles{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:2}
        .akshaya-fest-sparkles i{position:absolute;top:-12px;border-radius:50%;opacity:0;animation:akshaya-fest-fall linear infinite}
        @keyframes akshaya-fest-fall{0%{transform:translateY(0) translateX(0);opacity:0}12%{opacity:.95}85%{opacity:.7}100%{transform:translateY(460px) translateX(26px);opacity:0}}
      `}</style>
      {sparkles.map((s, i) => (
        <i
          key={i}
          style={{
            left: `${s.left}%`,
            width: s.size,
            height: s.size,
            background: s.color,
            boxShadow: `0 0 8px ${s.color}`,
            animationDuration: `${s.duration}s`,
            animationDelay: `${s.delay}s`,
          }}
        />
      ))}
    </span>
  );
}

/**
 * Colourful confetti RAIN falling from the top the first time the site
 * is opened on a festival day (homepage + dashboard), in that
 * festival's colours. Once per festival-day per surface per device
 * (localStorage, IST date) so it never repeats annoyingly; the
 * ?festival= preview always rains so staff can demo it. Pointer-safe,
 * reduced-motion safe, ~4 seconds, then gone.
 */
export function FestivalConfetti({
  active,
  surface,
  delayMs = 600,
}: {
  active: ActiveFestival | null;
  surface: "home" | "dashboard";
  delayMs?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const festivalId = active?.festival.id;
  const intensity = active?.intensity ?? 0;
  const colors = active?.festival.colors;

  useEffect(() => {
    if (!festivalId || intensity <= 0 || !colors) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const preview = new URLSearchParams(window.location.search).has("festival");
    const key = `akshaya-festival-rain-${festivalId}-${surface}-${istDateString(new Date())}`;
    if (!preview) {
      try {
        if (localStorage.getItem(key) === "1") return;
        localStorage.setItem(key, "1");
      } catch {
        /* storage unavailable: still celebrate once for this mount */
      }
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let startTimer = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
    };
    resize();

    type P = { x: number; y: number; vy: number; w: number; h: number; rot: number; vr: number; sway: number; phase: number; color: string; shape: number };
    const particles: P[] = [];
    const spawn = () => {
      const n = Math.round((surface === "home" ? 240 : 170) * (0.45 + intensity * 0.55));
      for (let i = 0; i < n; i++) {
        particles.push({
          x: Math.random() * window.innerWidth,
          // staggered above the top edge so the rain pours in waves
          y: -20 - Math.random() * window.innerHeight * 0.55,
          vy: 2.6 + Math.random() * 2.6,
          w: 6 + Math.random() * 8,
          h: 4 + Math.random() * 7,
          rot: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 0.22,
          sway: 0.6 + Math.random() * 1.5,
          phase: Math.random() * Math.PI * 2,
          color: colors[i % colors.length],
          shape: i % 4, // rect / circle / diamond / streamer
        });
      }
    };

    const DURATION = 4600;
    let last = 0;
    let elapsed = 0;
    const frame = (t: number) => {
      if (!last) last = t;
      const dt = Math.min(t - last, 50);
      last = t;
      elapsed += dt;
      const step = dt / 16.7;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.globalAlpha = elapsed > DURATION - 900 ? Math.max(0, (DURATION - elapsed) / 900) : 1;
      for (const p of particles) {
        p.y += p.vy * step;
        p.x += Math.sin(elapsed / 480 + p.phase) * p.sway * step;
        p.rot += p.vr * step;
        if (p.y > window.innerHeight + 24) continue;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 1) {
          ctx.beginPath();
          ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 2) {
          ctx.beginPath();
          ctx.moveTo(0, -p.h);
          ctx.lineTo(p.w / 2, 0);
          ctx.lineTo(0, p.h);
          ctx.lineTo(-p.w / 2, 0);
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === 3) {
          ctx.fillRect(-1.4, -p.h * 1.5, 2.8, p.h * 3);
        } else {
          // fluttering rectangle: width squeezes as it tumbles
          const squeeze = Math.abs(Math.cos(elapsed / 260 + p.phase));
          ctx.fillRect((-p.w / 2) * squeeze - 0.6, -p.h / 2, p.w * squeeze + 1.2, p.h);
        }
        ctx.restore();
      }
      if (elapsed < DURATION && !document.hidden) {
        raf = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        canvas.dataset.raining = "0";
      }
    };

    startTimer = window.setTimeout(() => {
      spawn();
      canvas.dataset.raining = "1";
      raf = requestAnimationFrame(frame);
    }, delayMs);
    window.addEventListener("resize", resize);
    return () => {
      window.clearTimeout(startTimer);
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
    // colors identity is stable per festival entry in the config
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [festivalId, intensity, surface, delayMs]);

  if (!active) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-festival-confetti={surface}
      data-festival-rain={surface}
      style={{ position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 80 }}
    />
  );
}

/** Homepage hero greeting badge in festival colours. */
export function FestivalBadge({ active }: { active: ActiveFestival | null }) {
  if (!active) return null;
  const { festival, intensity } = active;
  return (
    <div
      className="akshaya-fest-badge"
      data-festival-badge={festival.id}
      role="note"
      aria-label={`${festival.greetingEn}, ${festival.greetingMl}`}
      style={{ opacity: 0.45 + intensity * 0.55 }}
    >
      <style>{`
        .akshaya-fest-badge{position:relative;z-index:4;display:flex;justify-content:center;margin:16px auto 14px;width:fit-content;max-width:calc(100% - 24px)}
        .akshaya-fest-badge span{display:inline-flex;align-items:center;gap:8px;flex-wrap:nowrap;justify-content:center;text-align:center;
          padding:9px 18px;border-radius:999px;color:#fff;font-weight:800;font-size:14px;letter-spacing:.02em;
          border:1px solid rgba(245,197,66,.65);
          box-shadow:0 10px 28px rgba(13,44,102,.28),0 0 0 4px rgba(245,197,66,.14);
          animation:akshaya-fest-badge-in .7s cubic-bezier(.2,1.3,.36,1) both}
        @keyframes akshaya-fest-badge-in{from{opacity:0;transform:translateY(-10px) scale(.94)}to{opacity:1;transform:none}}
        @media (prefers-reduced-motion: reduce){.akshaya-fest-badge span{animation:none}}
        @media (max-width:620px){.akshaya-fest-badge span{font-size:11.5px;padding:7px 10px;gap:6px}}
      `}</style>
      <span style={{ background: festival.badgeGradient }}>
        {festival.icon} {festival.greetingEn} · {festival.greetingMl} ✨
        <FestivalDismissButton active={active} style={{ marginLeft: 2, width: 26, height: 26, minWidth: 26, fontSize: 12 }} />
      </span>
    </div>
  );
}

/* ---------------- festival decorations sitting on cards ---------------- */

function cardOrnamentSvg(festival: FestivalTheme, color: string): string {
  const glow = `filter:drop-shadow(0 0 5px ${color})`;
  switch (festival.decoration) {
    case "flowers":
      return `<svg width="30" height="30" viewBox="0 0 24 24" style="${glow}">${[0, 72, 144, 216, 288]
        .map((a) => `<circle cx="${12 + Math.cos((a * Math.PI) / 180) * 5.4}" cy="${12 + Math.sin((a * Math.PI) / 180) * 5.4}" r="4.1" fill="${color}"/>`)
        .join("")}<circle cx="12" cy="12" r="3.1" fill="#fff7d6"/></svg>`;
    case "diya":
      return `<svg width="30" height="30" viewBox="0 0 24 24" style="${glow}"><ellipse cx="12" cy="8.5" rx="3" ry="5.4" fill="${color}"/><ellipse cx="12" cy="10" rx="1.4" ry="2.8" fill="#fff7d6"/><path d="M3.5 14.5 Q12 21.5 20.5 14.5 Z" fill="#92400e"/></svg>`;
    case "crescent":
      return `<svg width="30" height="30" viewBox="0 0 24 24" style="${glow}"><path d="M17 3.5 A9 9 0 1 0 17 20.5 A7.2 7.2 0 1 1 17 3.5 Z" fill="${color}"/><path d="M18.6 5.4 l.9 2 2 .3 -1.5 1.4 .4 2 -1.8-1 -1.8 1 .4-2 -1.5-1.4 2-.3 Z" fill="#f5c542"/></svg>`;
    case "snow":
      return `<svg width="30" height="30" viewBox="0 0 24 24" style="${glow}"><g stroke="${color === "#f8fafc" ? "#7dd3fc" : color}" stroke-width="2" stroke-linecap="round">${[0, 60, 120]
        .map((a) => `<line x1="${12 - Math.cos((a * Math.PI) / 180) * 8}" y1="${12 - Math.sin((a * Math.PI) / 180) * 8}" x2="${12 + Math.cos((a * Math.PI) / 180) * 8}" y2="${12 + Math.sin((a * Math.PI) / 180) * 8}"/>`)
        .join("")}</g><circle cx="12" cy="12" r="2.2" fill="#fff"/></svg>`;
    default: // lights — glowing bulb on a tiny string
      return `<svg width="30" height="30" viewBox="0 0 24 24" style="${glow}"><line x1="12" y1="0" x2="12" y2="5" stroke="rgba(120,140,170,.8)" stroke-width="1.6"/><rect x="9.6" y="4.6" width="4.8" height="3" rx="1" fill="#475569"/><circle cx="12" cy="14.5" r="6.4" fill="${color}"/><circle cx="9.8" cy="12" r="1.9" fill="rgba(255,255,255,.85)"/></svg>`;
  }
}

/**
 * Festival ornament sitting on top of each card matching `selector`
 * (Tools cards, homepage service cards). It bobs gently; tapping it
 * pops it with a little burst and it grows back after a few seconds.
 * The ornament is a small corner/edge target only — the rest of the
 * card stays fully clickable and text is never covered. Respects
 * Animation OFF / dismiss (via FestivalState) and reduced motion.
 * `edge` = sits overlapping the card's top edge (parent must not clip);
 * `inside` = sits just inside the top-centre of a clipping card.
 */
export function FestivalCardDecor({
  state,
  selector,
  placement = "edge",
}: {
  state: FestivalState;
  selector: string;
  placement?: "edge" | "inside";
}) {
  const active = state.active;
  const reduced = useReducedMotion();
  const festivalId = active?.festival.id;

  useEffect(() => {
    if (!active || reduced) return;
    const { festival } = active;
    const injected: HTMLElement[] = [];
    let disposed = false;

    const decorate = () => {
      if (disposed) return;
      document.querySelectorAll<HTMLElement>(selector).forEach((card, i) => {
        if (card.querySelector(":scope > .akshaya-card-decor")) return;
        if (getComputedStyle(card).position === "static") card.style.position = "relative";
        const color = festival.colors[i % festival.colors.length];
        const el = document.createElement("span");
        el.className = "akshaya-card-decor";
        el.dataset.festivalCardDecor = festival.id;
        el.setAttribute("aria-hidden", "true");
        el.innerHTML = cardOrnamentSvg(festival, color);
        el.style.cssText = [
          "position:absolute",
          placement === "edge" ? "top:-12px;right:18px" : "top:5px;left:50%",
          "z-index:30",
          "width:34px;height:34px",
          "display:grid;place-items:center",
          "cursor:pointer",
          "-webkit-tap-highlight-color:transparent",
          `animation:akshaya-card-decor-bob ${2.3 + (i % 5) * 0.35}s ease-in-out ${-(i % 7) * 0.4}s infinite alternate`,
        ].join(";");
        el.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (el.dataset.popped === "1") return;
          el.dataset.popped = "1";
          el.dataset.popCount = String(Number(el.dataset.popCount || "0") + 1);
          // pop: ornament bursts into coloured dots, then grows back
          const dots: HTMLElement[] = [];
          for (let d = 0; d < 7; d++) {
            const dot = document.createElement("i");
            const angle = (d / 7) * Math.PI * 2;
            dot.style.cssText = `position:absolute;left:50%;top:50%;width:6px;height:6px;border-radius:50%;background:${festival.colors[d % festival.colors.length]};pointer-events:none;transition:transform .5s cubic-bezier(.2,.9,.3,1),opacity .5s;transform:translate(-50%,-50%)`;
            el.appendChild(dot);
            dots.push(dot);
            requestAnimationFrame(() => {
              dot.style.transform = `translate(calc(-50% + ${Math.cos(angle) * 26}px), calc(-50% + ${Math.sin(angle) * 26}px)) scale(.3)`;
              dot.style.opacity = "0";
            });
          }
          const svg = el.querySelector("svg");
          if (svg) {
            (svg as SVGElement).style.transition = "transform .18s ease,opacity .18s ease";
            (svg as SVGElement).style.transform = "scale(1.7)";
            (svg as SVGElement).style.opacity = "0";
          }
          window.setTimeout(() => {
            dots.forEach((d) => d.remove());
            if (svg) {
              (svg as SVGElement).style.transform = "scale(.2)";
              requestAnimationFrame(() => {
                (svg as SVGElement).style.transition = "transform .45s cubic-bezier(.2,1.6,.36,1),opacity .3s ease";
                (svg as SVGElement).style.transform = "scale(1)";
                (svg as SVGElement).style.opacity = "1";
              });
            }
            el.dataset.popped = "0";
          }, 2600);
        });
        card.appendChild(el);
        injected.push(el);
      });
    };

    decorate();
    const observer = new MutationObserver(() => decorate());
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      disposed = true;
      observer.disconnect();
      injected.forEach((el) => el.remove());
    };
    // festival object identity is stable per festival entry
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [festivalId, selector, placement, reduced]);

  if (!active || reduced) return null;
  return (
    <style>{`
      @keyframes akshaya-card-decor-bob{
        from{transform:${placement === "inside" ? "translateX(-50%)" : ""} translateY(0) rotate(-5deg)}
        to{transform:${placement === "inside" ? "translateX(-50%)" : ""} translateY(-4px) rotate(5deg)}
      }
      @media (prefers-reduced-motion: reduce){.akshaya-card-decor{animation:none !important}}
    `}</style>
  );
}
