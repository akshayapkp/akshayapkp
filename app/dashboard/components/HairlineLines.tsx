"use client";

import { useEffect, useRef } from "react";

/**
 * Hairline-style cursor-reactive line animation for the dashboard welcome
 * banner. Dependency-free canvas layer: a bundle of fine teal/mint/gold/coral lines
 * bends toward the pointer with lerped smoothing, and drifts gently when
 * the pointer is away. The layer never intercepts clicks
 * (pointer-events: none) and listens on window instead.
 *
 * Staff PCs keep this open full-time, so it pauses when the tab is hidden,
 * caps devicePixelRatio, and removes every listener / RAF on unmount.
 * With prefers-reduced-motion it draws one static frame and stops.
 */
export default function HairlineLines() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const LINES = 9;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    let width = 0;
    let height = 0;
    let raf = 0;
    let running = false;
    let disposed = false;

    // Pointer target (in canvas coords) and the lerped focal point the
    // lines actually bend toward. Start off-banner right, like the demo.
    let targetX = 0;
    let targetY = 0;
    let focalX = 0;
    let focalY = 0;
    let hasPointer = false;
    let lastPointerAt = 0;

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
        targetY = focalY = height * 0.5;
      }
    };

    const draw = (now: number) => {
      ctx.clearRect(0, 0, width, height);

      // Idle drift: after a few seconds without the pointer, the focal
      // point wanders slowly so the banner still feels alive.
      if (!hasPointer || now - lastPointerAt > 4000) {
        targetX = width * (0.68 + 0.16 * Math.sin(now / 2600));
        targetY = height * (0.5 + 0.3 * Math.cos(now / 3200));
      }

      focalX += (targetX - focalX) * 0.065;
      focalY += (targetY - focalY) * 0.065;

      for (let i = 0; i < LINES; i++) {
        const t = i / (LINES - 1); // 0..1 across the bundle
        const offset = (t - 0.5) * height * 0.85;
        const spread = 1 - Math.abs(t - 0.5) * 0.55; // centre lines bend most

        const startY = height * 0.92 + offset * 0.35;
        const endY = height * 0.08 + offset * 0.35;
        const midY = focalY + offset * spread;

        // Multi-colour bundle (2026-12-27 colour-freedom round):
        // teal -> mint -> gold -> coral across the lines, brightest
        // through the middle. Violet stays only on the logo/loader.
        const STOPS: [number, number, number][] = [
          [45, 212, 191], // teal
          [110, 231, 183], // mint
          [246, 217, 138], // gold
          [251, 176, 120], // amber-coral
          [251, 113, 133], // coral
        ];
        const seg = Math.min(STOPS.length - 2, Math.floor(t * (STOPS.length - 1)));
        const frac = t * (STOPS.length - 1) - seg;
        const [r1, g1, b1] = STOPS[seg];
        const [r2, g2, b2] = STOPS[seg + 1];
        const r = Math.round(r1 + (r2 - r1) * frac);
        const g = Math.round(g1 + (g2 - g1) * frac);
        const b = Math.round(b1 + (b2 - b1) * frac);
        const gold = 1 - Math.abs(t - 0.5) * 2;
        const alpha = 0.30 + gold * 0.44;

        ctx.beginPath();
        ctx.moveTo(-12, startY);
        ctx.bezierCurveTo(
          width * 0.28,
          startY,
          focalX - width * 0.16,
          midY,
          focalX,
          midY
        );
        ctx.bezierCurveTo(
          focalX + width * 0.16,
          midY,
          width * 0.78,
          endY,
          width + 12,
          endY
        );
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
        ctx.lineWidth = i === Math.floor(LINES / 2) ? 1.8 : 1.1;
        ctx.stroke();
      }

      // Small gold node where the lines gather.
      const glow = ctx.createRadialGradient(focalX, focalY, 0, focalX, focalY, 26);
      glow.addColorStop(0, "rgba(246, 217, 138, 0.55)");
      glow.addColorStop(1, "rgba(246, 217, 138, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(focalX, focalY, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(246, 217, 138, 0.9)";
      ctx.beginPath();
      ctx.arc(focalX, focalY, 2.4, 0, Math.PI * 2);
      ctx.fill();
    };

    const loop = (now: number) => {
      if (disposed || document.hidden) {
        running = false;
        return;
      }
      draw(now);
      raf = requestAnimationFrame(loop);
    };

    const start = () => {
      if (running || disposed || document.hidden) return;
      if (reduced.matches) {
        draw(performance.now()); // one static frame, no animation
        return;
      }
      running = true;
      raf = requestAnimationFrame(loop);
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = parent.getBoundingClientRect();
      // Only react while the pointer is over/near the banner, so moving
      // around the tool cards below doesn't yank the lines around.
      const margin = 90;
      if (
        event.clientX < rect.left - margin ||
        event.clientX > rect.right + margin ||
        event.clientY < rect.top - margin ||
        event.clientY > rect.bottom + margin
      ) {
        return;
      }
      targetX = Math.min(Math.max(event.clientX - rect.left, 0), width);
      targetY = Math.min(Math.max(event.clientY - rect.top, 0), height);
      hasPointer = true;
      lastPointerAt = performance.now();
      start();
    };

    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(raf);
        running = false;
      } else {
        start();
      }
    };

    const onReducedChange = () => {
      cancelAnimationFrame(raf);
      running = false;
      start();
    };

    resize();
    const observer = new ResizeObserver(() => {
      resize();
      if (reduced.matches) draw(performance.now());
    });
    observer.observe(parent);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    reduced.addEventListener("change", onReducedChange);
    start();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
      reduced.removeEventListener("change", onReducedChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-hairline-lines="true"
      className="pointer-events-none absolute inset-0 z-[1]"
    />
  );
}
