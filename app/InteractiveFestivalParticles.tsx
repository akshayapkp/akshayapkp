"use client";

import { useEffect, useRef, useState } from "react";
import type { FestivalState } from "./FestivalCelebration";

/**
 * Interactive mouse/touch particle layer (homepage hero + dashboard banner).
 *
 * Normal days: soft rising bubbles that drift away from the cursor/finger;
 * click/tap = small bubble burst. Festival days (from the automatic
 * festival system): the pointer leaves a gentle trail of that festival's
 * particles — New Year sparkles, Onam/Vishu petals, Christmas snow,
 * Deepavali golden sparks, Eid stars/crescents — and tap = burst.
 *
 * Respects the ✕ dismiss, the floating Animation ON/OFF toggle, the staff
 * Auto/Off toggle and ?festival= previews (all via FestivalState), plus
 * prefers-reduced-motion (no layer at all). Homepage canvas is a
 * FULL-SCREEN fixed layer (Irfan, 2026-12-31: mouse trail was cut at
 * the hero box edge); dashboard stays confined to its banner parent.
 * Pointer-events:none, low opacity,
 * particle-capped, DPR-capped, paused offscreen / when the tab is hidden.
 * Listeners are passive: scrolling and clicks are never blocked.
 */

type Variant =
  | "bubbles" | "new-year" | "onam" | "vishu"
  | "christmas" | "deepavali" | "eid-fitr" | "eid-adha";

const PALETTES: Record<Variant, string[]> = {
  bubbles: ["#38bdf8", "#2dd4bf", "#818cf8", "#7dd3fc", "#a5b4fc"],
  "new-year": ["#14b8a6", "#f5c542", "#fb7185", "#34d399", "#38bdf8"],
  onam: ["#f59e0b", "#facc15", "#fb7185", "#f97316", "#fef08a"],
  vishu: ["#facc15", "#f59e0b", "#fde68a", "#84cc16"],
  christmas: ["#7dd3fc", "#38bdf8", "#bae6fd", "#fca5a5", "#86efac"],
  deepavali: ["#f59e0b", "#f97316", "#facc15", "#fde68a"],
  "eid-fitr": ["#2dd4bf", "#f5c542", "#a7f3d0", "#fbbf24"],
  "eid-adha": ["#2dd4bf", "#f5c542", "#a7f3d0", "#fbbf24"],
};

interface Particle {
  x: number; y: number; vx: number; vy: number;
  size: number; rot: number; vr: number;
  life: number; maxLife: number; color: string;
  ambient: boolean; seed: number;
  /** Expanding ring left behind when a bubble/particle is popped. */
  pop?: boolean;
}

export default function InteractiveFestivalParticles({
  state,
  surface,
}: {
  state: FestivalState;
  surface: "home" | "dashboard";
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const variant: Variant = (state.active?.festival.id as Variant) ?? "bubbles";
  const intensity = state.active?.intensity ?? 0.8;
  const suppressed = state.suppressed;
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (suppressed || reducedMotion) return;
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const colors = PALETTES[variant] ?? PALETTES.bubbles;
    const mobile = window.innerWidth < 640;
    const maxParticles = surface === "dashboard" ? (mobile ? 42 : 72) : mobile ? 84 : 150;
    const ambientTarget = Math.round(
      (surface === "dashboard" ? (mobile ? 7 : 11) : mobile ? 14 : 24) * (0.5 + intensity * 0.6),
    );
    const baseAlpha = (surface === "dashboard" ? 0.5 : 0.72) * (0.55 + intensity * 0.45);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    let w = 0;
    let h = 0;
    const resize = () => {
      if (surface === "home") {
        w = Math.max(1, window.innerWidth);
        h = Math.max(1, window.innerHeight);
      } else {
        const r = parent.getBoundingClientRect();
        w = Math.max(1, r.width);
        h = Math.max(1, r.height);
      }
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    resize();

    const particles: Particle[] = [];
    const pointer = { x: -9999, y: -9999, active: false };
    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    const pick = () => colors[Math.floor(Math.random() * colors.length)];

    const spawnAmbient = (anywhere: boolean) => {
      if (particles.length >= maxParticles) return;
      const rising = variant === "bubbles" || variant === "deepavali";
      particles.push({
        x: rand(0, w),
        y: anywhere ? rand(0, h) : rising ? h + 14 : -14,
        vx: rand(-0.16, 0.16),
        vy: rising ? rand(-0.55, -0.28) : rand(0.28, 0.6),
        size: variant === "bubbles" ? rand(4, 13) : rand(3.5, 8),
        rot: rand(0, Math.PI * 2),
        vr: rand(-0.02, 0.02),
        life: 0,
        maxLife: Infinity,
        color: pick(),
        ambient: true,
        seed: rand(0, Math.PI * 2),
      });
    };
    for (let i = 0; i < ambientTarget; i++) spawnAmbient(true);

    const spawnTrail = (x: number, y: number, n: number, burst: boolean) => {
      for (let i = 0; i < n && particles.length < maxParticles; i++) {
        const angle = burst ? rand(0, Math.PI * 2) : rand(0, Math.PI * 2);
        const speed = burst ? rand(0.8, 2.6) : rand(0.1, 0.55);
        particles.push({
          x: x + rand(-6, 6),
          y: y + rand(-6, 6),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed + (variant === "bubbles" ? -0.45 : variant === "christmas" ? 0.35 : -0.08),
          size: variant === "bubbles" ? rand(3.5, 10) : rand(5, 10),
          rot: rand(0, Math.PI * 2),
          vr: rand(-0.09, 0.09),
          life: 0,
          maxLife: burst ? rand(55, 95) : rand(45, 85),
          color: pick(),
          ambient: false,
          seed: rand(0, Math.PI * 2),
        });
      }
    };

    const toLocal = (clientX: number, clientY: number) => {
      if (surface === "home") return { x: clientX, y: clientY, inside: true };
      const r = canvas.getBoundingClientRect();
      return { x: clientX - r.left, y: clientY - r.top, inside: clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom };
    };

    let lastSpawn = 0;
    let lastX = -9999;
    let lastY = -9999;
    const onMove = (e: PointerEvent) => {
      const p = toLocal(e.clientX, e.clientY);
      pointer.x = p.x; pointer.y = p.y; pointer.active = p.inside;
      if (!p.inside) return;
      const now = performance.now();
      const dist = Math.hypot(p.x - lastX, p.y - lastY);
      if (now - lastSpawn < 30 || dist < 13) return;
      lastSpawn = now; lastX = p.x; lastY = p.y;
      spawnTrail(p.x, p.y, surface === "dashboard" ? 1 : 2, false);
    };
    const onDown = (e: PointerEvent) => {
      const p = toLocal(e.clientX, e.clientY);
      pointer.x = p.x; pointer.y = p.y; pointer.active = p.inside;
      if (!p.inside) return;
      // Don't burst over buttons/links/inputs — their own feedback wins.
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("button, a, input, select, textarea, label")) return;
      // Pop any ambient bubbles/particles the finger/mouse touches:
      // each one bursts into an expanding ring + droplets.
      let popped = 0;
      for (let i = particles.length - 1; i >= 0 && popped < 3; i--) {
        const q = particles[i];
        if (!q.ambient || q.pop) continue;
        const reach = Math.max(q.size + 34, 52);
        if (Math.hypot(q.x - p.x, q.y - p.y) > reach) continue;
        particles.splice(i, 1);
        popped++;
        particles.push({
          x: q.x, y: q.y, vx: 0, vy: 0,
          size: q.size, rot: 0, vr: 0,
          life: 0, maxLife: 26, color: q.color,
          ambient: false, seed: q.seed, pop: true,
        });
        spawnTrail(q.x, q.y, 6, true);
      }
      if (popped > 0) {
        canvas.dataset.popCount = String(Number(canvas.dataset.popCount || "0") + popped);
      } else {
        spawnTrail(p.x, p.y, surface === "dashboard" ? 9 : 16, true);
      }
    };
    const onLeave = () => { pointer.active = false; pointer.x = -9999; pointer.y = -9999; };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onLeave, { passive: true });
    document.addEventListener("pointerleave", onLeave);

    let raf = 0;
    let running = false;
    let visible = true;
    let frameNo = 0;
    let last = 0;

    const drawParticle = (p: Particle, alpha: number) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = alpha;
      const s = p.size;
      switch (variant) {
        case "bubbles": {
          ctx.beginPath();
          ctx.arc(0, 0, s, 0, Math.PI * 2);
          ctx.fillStyle = p.color + "2e";
          ctx.fill();
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(-s * 0.35, -s * 0.35, s * 0.22, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,255,255,.85)";
          ctx.fill();
          break;
        }
        case "onam":
        case "vishu": {
          // Petal: two arcs meeting at the tips.
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.quadraticCurveTo(s * 0.85, 0, 0, s);
          ctx.quadraticCurveTo(-s * 0.85, 0, 0, -s);
          ctx.fillStyle = p.color;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(0, 0, s * 0.22, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,247,214,.9)";
          ctx.fill();
          break;
        }
        case "christmas": {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1.3;
          ctx.lineCap = "round";
          for (let i = 0; i < 3; i++) {
            const a = (i * Math.PI) / 3;
            ctx.beginPath();
            ctx.moveTo(-Math.cos(a) * s, -Math.sin(a) * s);
            ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(0, 0, s * 0.2, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.fill();
          break;
        }
        case "deepavali": {
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 2.1);
          g.addColorStop(0, "rgba(255,240,190,.95)");
          g.addColorStop(0.4, p.color + "cc");
          g.addColorStop(1, p.color + "00");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, s * 2.1, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case "eid-fitr":
        case "eid-adha": {
          if (p.seed > 4.4) {
            // Crescent: gold disc with an offset cut-out (destination-out
            // would erase neighbours, so draw the classic two-arc path).
            ctx.beginPath();
            ctx.arc(0, 0, s, Math.PI * 0.35, Math.PI * 1.65);
            ctx.arc(s * 0.45, 0, s * 0.8, Math.PI * 1.5, Math.PI * 0.5, true);
            ctx.closePath();
            ctx.fillStyle = "#f5c542";
            ctx.fill();
          } else {
            ctx.beginPath();
            for (let i = 0; i < 10; i++) {
              const r = i % 2 === 0 ? s : s * 0.45;
              const a = (i * Math.PI) / 5 - Math.PI / 2;
              const px = Math.cos(a) * r;
              const py = Math.sin(a) * r;
              if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fillStyle = p.color;
            ctx.fill();
          }
          break;
        }
        default: {
          // New Year sparkle: 4-point star + centre dot.
          ctx.beginPath();
          ctx.moveTo(0, -s * 1.5);
          ctx.quadraticCurveTo(0, 0, s * 1.5, 0);
          ctx.quadraticCurveTo(0, 0, 0, s * 1.5);
          ctx.quadraticCurveTo(0, 0, -s * 1.5, 0);
          ctx.quadraticCurveTo(0, 0, 0, -s * 1.5);
          ctx.fillStyle = p.color;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(0, 0, s * 0.28, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();
        }
      }
      ctx.restore();
    };

    const frame = (t: number) => {
      if (!running) return;
      const dt = Math.min(last ? t - last : 16.7, 50) / 16.7;
      last = t;
      frameNo++;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      let ambientCount = 0;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        // Gentle pointer repulsion for ambient bubbles/particles.
        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 8100 && d2 > 1) {
            const d = Math.sqrt(d2);
            const force = (90 - d) / 90 * (p.ambient ? 0.55 : 0.18);
            p.vx += (dx / d) * force * 0.12 * dt;
            p.vy += (dy / d) * force * 0.12 * dt;
          }
        }
        p.x += (p.vx + Math.sin(t / 900 + p.seed) * 0.14) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (!p.ambient) {
          p.vx *= 0.985;
          p.vy = p.vy * 0.985 + (variant === "bubbles" ? -0.012 : variant === "christmas" ? 0.008 : 0.004) * dt;
        }
        const out = p.x < -24 || p.x > w + 24 || p.y < -28 || p.y > h + 28;
        if ((!p.ambient && p.life > p.maxLife) || (p.ambient && out)) {
          particles.splice(i, 1);
          continue;
        }
        if (p.ambient) ambientCount++;
        if (p.pop) {
        p.size += 1.5 * dt;
        const ringAlpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = ringAlpha * 0.9;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.62, 0, Math.PI * 2);
        ctx.globalAlpha = ringAlpha * 0.45;
        ctx.stroke();
        ctx.restore();
        continue;
      }
      const fade = p.ambient ? 1 : Math.max(0, 1 - p.life / p.maxLife);
        const twinkle = 0.78 + 0.22 * Math.sin(t / 420 + p.seed * 3);
        drawParticle(p, baseAlpha * fade * twinkle * (p.ambient ? 0.75 : 1));
      }
      // Keep the ambient layer topped up.
      if (ambientCount < ambientTarget && frameNo % 6 === 0) spawnAmbient(false);
      if (frameNo % 12 === 0) canvas.dataset.particleCount = String(particles.length);
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      if (running || !visible || document.hidden) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
        if (visible) start(); else stop();
      },
      { threshold: 0.02 },
    );
    if (surface !== "home") io.observe(parent);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);
    const ro = new ResizeObserver(resize);
    if (surface !== "home") ro.observe(parent);
    window.addEventListener("resize", resize);
    canvas.dataset.particleCount = String(particles.length);
    start();

    return () => {
      stop();
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onLeave);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, [variant, intensity, suppressed, surface, reducedMotion]);

  if (suppressed || reducedMotion) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-interactive-particles={variant}
      data-surface={surface}
      style={{
        position: surface === "home" ? "fixed" : "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: surface === "home" ? 16 : 2,
      }}
    />
  );
}
