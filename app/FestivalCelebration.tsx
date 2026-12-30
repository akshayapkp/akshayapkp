"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  activeFestivalFallback,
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
      viewBox="0 0 1200 72"
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ opacity: 0.35 + intensity * 0.65, height: small ? 38 : 56 }}
    >
      <style>{`
        .akshaya-fest-garland{position:absolute;top:0;left:0;width:100%;pointer-events:none;z-index:3}
        .akshaya-fest-twinkle{animation:akshaya-fest-twinkle 1.6s ease-in-out infinite alternate}
        @keyframes akshaya-fest-twinkle{from{opacity:.4}to{opacity:1}}
        @media (prefers-reduced-motion: reduce){.akshaya-fest-twinkle{animation:none;opacity:.92}}
      `}</style>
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
        <g key={i}>
          <line x1={o.x} y1={o.y - 8} x2={o.x} y2={o.y - 1} stroke="rgba(120,140,170,.7)" strokeWidth="1.4" />
          <GarlandOrnament festival={festival} {...o} small={small} index={i} reduced={reduced} />
        </g>
      ))}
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

/** One gentle confetti burst per session per surface per festival. */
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
    const key = `akshaya-festival-confetti-${festivalId}-${surface}`;
    try {
      if (sessionStorage.getItem(key) === "1") return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* storage unavailable: still celebrate once for this mount */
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

    type P = { x: number; y: number; vx: number; vy: number; w: number; h: number; rot: number; vr: number; color: string; circle: boolean };
    const particles: P[] = [];
    const spawn = () => {
      const n = Math.round((surface === "home" ? 110 : 70) * intensity);
      const origins = [0.18, 0.5, 0.82];
      for (let i = 0; i < n; i++) {
        particles.push({
          x: origins[i % origins.length] * window.innerWidth + (Math.random() - 0.5) * 60,
          y: window.innerHeight * 0.32,
          vx: (Math.random() - 0.5) * 9,
          vy: -(7 + Math.random() * 7),
          w: 5 + Math.random() * 6,
          h: 3 + Math.random() * 5,
          rot: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 0.3,
          color: colors[i % colors.length],
          circle: i % 4 === 0,
        });
      }
    };

    let last = 0;
    let elapsed = 0;
    const frame = (t: number) => {
      if (!last) last = t;
      const dt = Math.min(t - last, 50);
      last = t;
      elapsed += dt;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.globalAlpha = elapsed > 1700 ? Math.max(0, 1 - (elapsed - 1700) / 700) : 1;
      for (const p of particles) {
        p.vy += 0.22 * (dt / 16.7);
        p.vx *= 0.99;
        p.x += p.vx * (dt / 16.7);
        p.y += p.vy * (dt / 16.7);
        p.rot += p.vr * (dt / 16.7);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.circle) {
          ctx.beginPath();
          ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }
      if (elapsed < 2500 && !document.hidden) {
        raf = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      }
    };

    startTimer = window.setTimeout(() => {
      spawn();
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
