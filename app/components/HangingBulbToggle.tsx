"use client";

/**
 * Hanging-bulb Light/Dark toggle (Irfan, 2026-12-30 night).
 *
 * A SMALL bulb on a THIN wire hangs from the top edge of the screen.
 * - Brushing it with the mouse cursor makes it swing (pendulum physics).
 * - ONLY pulling it down past the threshold and releasing toggles the
 *   mode (Light -> Dark like the current going off, pull again -> Light).
 * - A plain click/tap deliberately does NOT toggle: the pull is the fun.
 * - Keyboard: focus the bulb, hold ArrowDown to pull, release to let go
 *   (Enter/Space do not toggle, same pull-only rule).
 *
 * The component is presentational: the surface owns the mode state and
 * its side effects (homepage: html.dark + localStorage "theme";
 * dashboard: toggleTheme incl. per-login prefs). Pointer events live
 * only on the bulb's grab area, so nothing underneath is blocked.
 */

import { useEffect, useRef } from "react";
import styles from "./HangingBulbToggle.module.css";

/** Resting cord length (px). Moderate, demo-like: room to swing/pull. */
export const BULB_CORD_LENGTH = 68;
/** Homepage <=1023px: the wrap starts below the sticky header, so a
 *  shorter cord keeps the bulb just under it (never over Official Login). */
const BULB_CORD_LENGTH_BELOW_HEADER = 34;
/** Pull must stretch the cord at least this far past rest to toggle. */
const PULL_THRESHOLD = 30;
const MAX_STRETCH = 42;
const MIN_SHRINK = 18;
/** Swing limits (rad). CSS rotate() is clockwise-positive, so a
 *  positive angle swings the bulb LEFT (away from the right edge) and
 *  negative swings it RIGHT toward the edge. Away is generous; toward
 *  the edge is clamped per placement so bulb + glow stay fully inside
 *  the viewport and the cord never crosses Official Login / bell. */
const MAX_ANGLE_AWAY = 0.62;
const MAX_ANGLE_RIGHT = { home: 0.24, homeSmall: 0.12, dashboard: 0.14 } as const;

type Props = {
  isDark: boolean;
  /** Called exactly once when a pull past the threshold is released. */
  onPullToggle: () => void;
  /** Accessible name; surface language (homepage Malayalam, dashboard EN+ML). */
  label: string;
  title: string;
  testId?: string;
  /** Anchor inset + swing clamp differ per surface (see module CSS). */
  placement?: "home" | "dashboard";
};

export default function HangingBulbToggle({
  isDark,
  onPullToggle,
  label,
  title,
  testId = "hanging-bulb-toggle",
  placement = "home",
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const cordRef = useRef<HTMLSpanElement>(null);
  const bulbRef = useRef<HTMLButtonElement>(null);
  const toggleRef = useRef(onPullToggle);
  toggleRef.current = onPullToggle;

  const phys = useRef({
    angle: 0,
    velocity: 0,
    restLength: BULB_CORD_LENGTH,
    length: BULB_CORD_LENGTH,
    lengthVelocity: 0,
    maxAngleRight: MAX_ANGLE_RIGHT[placement] as number,
    dragging: false,
    keyPulling: false,
    keyPullStart: 0,
    startX: 0,
    startY: 0,
    startAngle: 0,
    startLength: BULB_CORD_LENGTH,
    moved: 0,
    lastPointerX: null as number | null,
    lastNudge: 0,
    reduced: false,
  });

  useEffect(() => {
    const p = phys.current;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    p.reduced = mq.matches;
    const onMq = (e: MediaQueryListEvent) => {
      p.reduced = e.matches;
    };
    mq.addEventListener("change", onMq);

    // Homepage small screens: wrap sits below the header (module CSS),
    // cord rest length shortens and the rightward swing tightens.
    const smallMq = window.matchMedia("(max-width: 1023px)");
    const applySmall = () => {
      const small = placement === "home" && smallMq.matches;
      p.restLength = small ? BULB_CORD_LENGTH_BELOW_HEADER : BULB_CORD_LENGTH;
      p.maxAngleRight = small
        ? MAX_ANGLE_RIGHT.homeSmall
        : MAX_ANGLE_RIGHT[placement];
      if (!p.dragging && !p.keyPulling) {
        p.length = p.restLength;
        p.lengthVelocity = 0;
      }
      render();
    };

    let raf = 0;
    let running = false;

    const render = () => {
      const wrap = wrapRef.current;
      const cord = cordRef.current;
      const bulb = bulbRef.current;
      if (!wrap || !cord || !bulb) return;
      wrap.style.transform = `rotate(${p.angle}rad)`;
      cord.style.height = `${p.length}px`;
      bulb.style.top = `${p.length}px`;
    };

    let lastFrame = 0;
    const frame = (now: number) => {
      if (document.hidden) {
        running = false;
        lastFrame = 0;
        return;
      }
      // Frame-rate independent: dt in 60fps units, clamped for stability.
      const dt = lastFrame ? Math.min(2, Math.max(0.25, (now - lastFrame) / 16.7)) : 1;
      lastFrame = now;
      if (!p.dragging) {
        if (p.keyPulling) {
          // Keyboard pull: cord stretches with hold time (not frame
          // count, so it works even if rAF is throttled).
          const held = performance.now() - p.keyPullStart;
          p.length = Math.min(
            p.restLength + MAX_STRETCH - 6,
            p.restLength + held * 0.09
          );
          p.angle *= Math.pow(0.9, dt);
        } else {
          if (p.reduced) {
            p.angle *= Math.pow(0.7, dt);
            p.velocity = 0;
            if (Math.abs(p.angle) < 0.001) p.angle = 0;
          } else {
            const gravity = -0.0036 * Math.sin(p.angle);
            p.velocity += (gravity - p.velocity * 0.011) * dt;
            p.angle += p.velocity * dt;
            // Invisible wall toward the edge: bulb + glow stay in frame.
            if (p.angle < -p.maxAngleRight) {
              p.angle = -p.maxAngleRight;
              p.velocity = Math.abs(p.velocity) * 0.35;
            } else if (p.angle > MAX_ANGLE_AWAY) {
              p.angle = MAX_ANGLE_AWAY;
              p.velocity = -Math.abs(p.velocity) * 0.35;
            }
            if (Math.abs(p.angle) < 0.0004 && Math.abs(p.velocity) < 0.00004) {
              p.angle = 0;
              p.velocity = 0;
            }
          }
          const spring = (p.restLength - p.length) * 0.05;
          p.lengthVelocity += (spring - p.lengthVelocity * (p.reduced ? 0.5 : 0.16)) * dt;
          p.length += p.lengthVelocity * dt;
          if (
            Math.abs(p.restLength - p.length) < 0.15 &&
            Math.abs(p.lengthVelocity) < 0.05
          ) {
            p.length = p.restLength;
            p.lengthVelocity = 0;
          }
        }
      }
      render();
      const settled =
        !p.dragging &&
        !p.keyPulling &&
        p.angle === 0 &&
        p.length === p.restLength;
      if (settled) {
        running = false;
        return;
      }
      raf = requestAnimationFrame(frame);
    };

    const wake = () => {
      if (!running && !document.hidden) {
        running = true;
        raf = requestAnimationFrame(frame);
      }
    };
    (phys.current as { wake?: () => void }).wake = wake;

    const onVisibility = () => {
      if (!document.hidden) wake();
    };
    document.addEventListener("visibilitychange", onVisibility);

    // Mouse brush: cursor passing near/against the bulb nudges it into
    // a swing. Never toggles. Mouse only — touch uses drag.
    const onWindowPointerMove = (ev: PointerEvent) => {
      if (p.dragging || p.reduced || ev.pointerType !== "mouse") {
        p.lastPointerX = ev.clientX;
        return;
      }
      const bulb = bulbRef.current;
      if (!bulb) return;
      const now = performance.now();
      if (p.lastPointerX !== null && now - p.lastNudge > 60) {
        const r = bulb.getBoundingClientRect();
        const dx = ev.clientX - (r.left + r.width / 2);
        const dy = ev.clientY - (r.top + r.height / 2);
        if (Math.hypot(dx, dy) < 58) {
          const move = ev.clientX - p.lastPointerX;
          if (Math.abs(move) > 1) {
            p.velocity -= Math.max(-0.008, Math.min(0.008, move * 0.0007));
            p.velocity = Math.max(-0.035, Math.min(0.035, p.velocity));
            p.lastNudge = now;
            wake();
          }
        }
      }
      p.lastPointerX = ev.clientX;
    };
    window.addEventListener("pointermove", onWindowPointerMove, {
      passive: true,
    });

    smallMq.addEventListener("change", applySmall);
    applySmall();
    render();
    return () => {
      cancelAnimationFrame(raf);
      mq.removeEventListener("change", onMq);
      smallMq.removeEventListener("change", applySmall);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onWindowPointerMove);
    };
  }, [placement]);

  const wake = () => (phys.current as { wake?: () => void }).wake?.();

  /** Screen-fit html zoom factor, so drag deltas map to layout px. */
  const zoomFactor = () => {
    const bulb = bulbRef.current;
    if (!bulb) return 1;
    const w = bulb.getBoundingClientRect().width;
    // Grab area is 44 layout px wide; rotation widens the rect a little,
    // so only trust the estimate near rest angle.
    if (Math.abs(phys.current.angle) > 0.15 || w <= 0) return 1;
    return Math.max(0.5, Math.min(1.5, w / 44));
  };

  const onPointerDown = (ev: React.PointerEvent<HTMLButtonElement>) => {
    const p = phys.current;
    p.dragging = true;
    p.moved = 0;
    p.startX = ev.clientX;
    p.startY = ev.clientY;
    p.startAngle = p.angle;
    p.startLength = p.length;
    p.velocity = 0;
    p.lengthVelocity = 0;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    wake();
  };

  const onPointerMove = (ev: React.PointerEvent<HTMLButtonElement>) => {
    const p = phys.current;
    if (!p.dragging) return;
    const zoom = zoomFactor();
    const dx = (ev.clientX - p.startX) / zoom;
    const dy = (ev.clientY - p.startY) / zoom;
    p.moved = Math.max(p.moved, Math.hypot(dx, dy));
    p.length = Math.max(
      p.restLength - MIN_SHRINK,
      Math.min(p.restLength + MAX_STRETCH, p.startLength + dy)
    );
    p.angle = Math.max(
      -p.maxAngleRight,
      Math.min(MAX_ANGLE_AWAY, p.startAngle - dx / Math.max(60, p.length))
    );
    wake();
  };

  const finishDrag = (ev: React.PointerEvent<HTMLButtonElement>) => {
    const p = phys.current;
    if (!p.dragging) return;
    p.dragging = false;
    const pulledPast =
      p.length >= p.restLength + PULL_THRESHOLD && p.moved > 12;
    if (pulledPast) {
      toggleRef.current();
      p.velocity += p.angle >= 0 ? 0.01 : -0.01;
    } else if (p.moved < 7) {
      // Plain click/tap: tiny swing only — pull-only rule, no toggle.
      const r = ev.currentTarget.getBoundingClientRect();
      const side = ev.clientX < r.left + r.width / 2 ? -1 : 1;
      if (!p.reduced) p.velocity += side * 0.008;
    } else {
      // Released below threshold: swing back, no toggle.
      p.velocity += p.angle * 0.02;
    }
    wake();
  };

  const onKeyDown = (ev: React.KeyboardEvent<HTMLButtonElement>) => {
    const p = phys.current;
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      if (!p.keyPulling) {
        p.keyPulling = true;
        p.keyPullStart = performance.now();
        wake();
      }
    } else if (ev.key === "Enter" || ev.key === " ") {
      // Pull-only: Enter/Space must not toggle.
      ev.preventDefault();
      if (!p.reduced) {
        p.velocity += 0.008;
        wake();
      }
    }
  };

  const onKeyUp = (ev: React.KeyboardEvent<HTMLButtonElement>) => {
    const p = phys.current;
    if (ev.key !== "ArrowDown" || !p.keyPulling) return;
    ev.preventDefault();
    p.keyPulling = false;
    const heldMs = performance.now() - p.keyPullStart;
    if (heldMs >= 400 && p.length >= p.restLength + PULL_THRESHOLD - 4) {
      toggleRef.current();
    }
    wake();
  };

  return (
    <div
      ref={wrapRef}
      className={`${styles.wrap} ${placement === "dashboard" ? styles.wrapDashboard : styles.wrapHome}`}
      data-placement={placement}
      data-dark={isDark ? "true" : "false"}
      data-testid={`${testId}-wrap`}
    >
      <span ref={cordRef} className={styles.cord} aria-hidden="true" />
      <button
        ref={bulbRef}
        type="button"
        className={styles.bulb}
        data-testid={testId}
        aria-label={label}
        aria-pressed={isDark}
        title={title}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={() => {
          phys.current.dragging = false;
          wake();
        }}
        onClick={(ev) => ev.preventDefault()}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
      >
        <span className={styles.socket} aria-hidden="true" />
        <span className={styles.glass} aria-hidden="true">
          <span className={styles.filament} />
        </span>
        <span className={styles.chevron} aria-hidden="true">
          ▾
        </span>
      </button>
    </div>
  );
}
