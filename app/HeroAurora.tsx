"use client";

import { useEffect, useRef } from "react";

/**
 * Liquid cursor reveal + light particle assembly for the homepage hero
 * (inspired by reel effects 01 + 02, kept customer-friendly).
 *
 * A soft aurora of teal / mint / gold / coral ink follows the pointer
 * (or finger) with lerped smoothing, and ~130 sparkle particles drift
 * and gather gently around it. Dependency-free canvas, pointer-events
 * none, pauses when the hero is offscreen or the tab is hidden, and
 * draws one static frame under prefers-reduced-motion.
 */
const INKS = [
  [45, 212, 191], // teal
  [110, 231, 183], // mint
  [245, 197, 66], // gold
  [251, 146, 120], // coral
  [56, 189, 248], // sky
] as const;

export default function HeroAurora() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let height = 0;
    let raf = 0;
    let running = false;
    let visible = true;
    let disposed = false;

    let targetX = 0;
    let targetY = 0;
    let focalX = 0;
    let focalY = 0;
    let hasPointer = false;
    let lastPointerAt = 0;

    type Particle = {
      x: number; y: number; vx: number; vy: number;
      r: number; ink: number; phase: number;
    };
    let particles: Particle[] = [];

    const seed = () => {
      const count = Math.min(140, Math.max(60, Math.round(width / 9)));
      particles = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: 0,
        vy: 0,
        r: 0.8 + Math.random() * 1.9,
        ink: i % INKS.length,
        phase: Math.random() * Math.PI * 2,
      }));
    };

    const resize = () => {
      const rect = parent.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!hasPointer) {
        targetX = focalX = width * 0.72;
        targetY = focalY = height * 0.38;
      }
      seed();
    };

    const draw = (now: number) => {
      ctx.clearRect(0, 0, width, height);

      if (!hasPointer || now - lastPointerAt > 3500) {
        targetX = width * (0.5 + 0.34 * Math.sin(now / 3400));
        targetY = height * (0.42 + 0.26 * Math.cos(now / 4200));
      }
      focalX += (targetX - focalX) * 0.055;
      focalY += (targetY - focalY) * 0.055;

      // Liquid ink blobs trailing the focal point at different lags.
      // Plain source-over, NOT multiply: multiply stacking saturated
      // into a coloured panel with a visible straight cut edge where
      // the overlap ended (Irfan photo, 2026-12-31). Wide, low-alpha
      // blobs feather across the whole hero instead.
      INKS.forEach(([r, g, b], i) => {
        const lag = 0.35 + i * 0.16;
        const bx = focalX + Math.sin(now / (1500 + i * 420) + i * 1.7) * 90 * lag;
        const by = focalY + Math.cos(now / (1800 + i * 380) + i * 2.3) * 56 * lag;
        const radius = Math.min(width, height) * (0.52 + i * 0.07);
        const grad = ctx.createRadialGradient(bx, by, 0, bx, by, radius);
        grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.13)`);
        grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.06)`);
        grad.addColorStop(0.78, `rgba(${r}, ${g}, ${b}, 0.02)`);
        grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(bx, by, radius, 0, Math.PI * 2);
        ctx.fill();
      });
      // Sparkle particles: drift, twinkle, gather softly near the ink.
      for (const p of particles) {
        const dx = focalX - p.x;
        const dy = focalY - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < 260) {
          p.vx += (dx / dist) * 0.012;
          p.vy += (dy / dist) * 0.012;
        }
        p.vx = p.vx * 0.94 + Math.sin(now / 1600 + p.phase) * 0.008;
        p.vy = p.vy * 0.94 + Math.cos(now / 1900 + p.phase) * 0.008 - 0.004;
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < -6) p.x = width + 6;
        if (p.x > width + 6) p.x = -6;
        if (p.y < -6) p.y = height + 6;
        if (p.y > height + 6) p.y = -6;
        const [r, g, b] = INKS[p.ink];
        const twinkle = 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(now / 700 + p.phase * 3));
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${twinkle})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = (now: number) => {
      if (disposed || document.hidden || !visible) {
        running = false;
        return;
      }
      draw(now);
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (running || disposed || document.hidden || !visible) return;
      if (reduced.matches) {
        draw(performance.now());
        return;
      }
      running = true;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      running = false;
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = parent.getBoundingClientRect();
      if (
        event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom
      ) return;
      targetX = event.clientX - rect.left;
      targetY = event.clientY - rect.top;
      hasPointer = true;
      lastPointerAt = performance.now();
      start();
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    const onReducedChange = () => { stop(); start(); };

    resize();
    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (reduced.matches) draw(performance.now());
    });
    resizeObserver.observe(parent);
    const viewObserver = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
        if (visible) start(); else stop();
      },
      { threshold: 0.02 },
    );
    viewObserver.observe(parent);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    reduced.addEventListener("change", onReducedChange);
    start();

    return () => {
      disposed = true;
      stop();
      resizeObserver.disconnect();
      viewObserver.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
      reduced.removeEventListener("change", onReducedChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-hero-aurora="true"
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 0,
        pointerEvents: "none",
        // Feather every canvas edge so the animation layer can never
        // end at a visible straight box edge inside the hero.
        WebkitMaskImage:
          "radial-gradient(ellipse 92% 92% at 50% 50%, #000 55%, transparent 98%)",
        maskImage:
          "radial-gradient(ellipse 92% 92% at 50% 50%, #000 55%, transparent 98%)",
      }}
    />
  );
}
