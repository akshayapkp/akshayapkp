"use client";

import { useEffect, useRef } from "react";

/**
 * Small draggable CSS-3D emblem for the dashboard welcome banner.
 * Dependency-free (no three.js): a multi-colour cube staff can grab, spin
 * and throw — it tethers back home — with inertia and a gentle idle rotation.
 *
 * - Sits in the banner's reserved right-hand space; never covers the
 *   welcome text or the "Logged in as" box, and the Hairline canvas
 *   underneath keeps working (this only captures pointer events on the
 *   emblem itself).
 * - Pauses when the tab is hidden; idle rotation/inertia are disabled
 *   under prefers-reduced-motion (direct dragging still works).
 * - All listeners/RAF are cleaned up on unmount. Rotation is written
 *   straight to the DOM node, so dragging causes no React re-renders.
 */
const SIZE = 48;
const HALF = SIZE / 2;

const FACES: { transform: string; label: string; background: string }[] = [
  {
    transform: `rotateY(0deg) translateZ(${HALF}px)`,
    label: "A✓",
    background: "linear-gradient(135deg,#7c3aed,#4c1d95)", // logo violet face
  },
  {
    transform: `rotateY(90deg) translateZ(${HALF}px)`,
    label: "അ",
    background: "linear-gradient(135deg,#0f766e,#2dd4bf)", // teal
  },
  {
    transform: `rotateY(180deg) translateZ(${HALF}px)`,
    label: "✦",
    background: "linear-gradient(135deg,#b45309,#f5c542)", // gold
  },
  {
    transform: `rotateY(-90deg) translateZ(${HALF}px)`,
    label: "✓",
    background: "linear-gradient(135deg,#e11d48,#fb7185)", // coral
  },
  {
    transform: `rotateX(90deg) translateZ(${HALF}px)`,
    label: "✧",
    background: "linear-gradient(135deg,#047857,#6ee7b7)", // mint
  },
  {
    transform: `rotateX(-90deg) translateZ(${HALF}px)`,
    label: "A",
    background: "linear-gradient(135deg,#0369a1,#38bdf8)", // sky
  },
];

export default function DraggableEmblem3D() {
  const cubeRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const cube = cubeRef.current;
    if (!cube) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let rotX = -18;
    let rotY = 28;
    let velX = 0;
    let velY = reduced ? 0 : 0.35; // gentle idle spin (deg/frame)
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    // Throw + tether (reel effect 05): dragging pulls the cube away
    // from its home spot; on release a spring pulls it back.
    let posX = 0;
    let posY = 0;
    let posVelX = 0;
    let posVelY = 0;
    let dragStartX = 0;
    let dragStartY = 0;
    let raf = 0;
    let running = true;

    const apply = () => {
      cube.style.transform = `translate3d(${posX}px, ${posY}px, 0) rotateX(${rotX}deg) rotateY(${rotY}deg)`;
    };
    apply();

    const tick = () => {
      if (!running) return;
      if (!dragging) {
        // Tether spring back home, with the throw velocity carried in.
        posVelX += -posX * 0.055;
        posVelY += -posY * 0.055;
        posVelX *= 0.84;
        posVelY *= 0.84;
        posX += posVelX;
        posY += posVelY;
        if (Math.abs(posX) < 0.05 && Math.abs(posVelX) < 0.05) posX = 0;
        if (Math.abs(posY) < 0.05 && Math.abs(posVelY) < 0.05) posY = 0;
        rotY += velY;
        rotX += velX;
        // Inertia decays back to the idle spin.
        velY += ((reduced ? 0 : 0.35) - velY) * 0.02;
        velX *= 0.95;
        rotX += (-18 - rotX) * 0.01;
        apply();
      }
      raf = requestAnimationFrame(tick);
    };
    if (!reduced) raf = requestAnimationFrame(tick);

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      dragStartX = e.clientX - posX / 0.55;
      dragStartY = e.clientY - posY / 0.55;
      posVelX = 0;
      posVelY = 0;
      velX = 0;
      velY = 0;
      cube.setPointerCapture(e.pointerId);
      cube.style.cursor = "grabbing";
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      rotY += dx * 0.6;
      rotX = Math.max(-80, Math.min(80, rotX - dy * 0.6));
      velY = dx * 0.6;
      velX = -dy * 0.3;
      const clamp = (v: number) => Math.max(-110, Math.min(110, v));
      const nextX = clamp((e.clientX - dragStartX) * 0.55);
      const nextY = clamp((e.clientY - dragStartY) * 0.55);
      posVelX = nextX - posX;
      posVelY = nextY - posY;
      posX = nextX;
      posY = nextY;
      apply();
    };
    const endDrag = () => {
      dragging = false;
      cube.style.cursor = "grab";
      if (reduced) {
        velX = 0;
        velY = 0;
        posX = 0;
        posY = 0;
        posVelX = 0;
        posVelY = 0;
        apply();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const step = 18;
      if (e.key === "ArrowLeft") rotY -= step;
      else if (e.key === "ArrowRight") rotY += step;
      else if (e.key === "ArrowUp")
        rotX = Math.max(-80, rotX - step);
      else if (e.key === "ArrowDown")
        rotX = Math.min(80, rotX + step);
      else return;
      e.preventDefault();
      apply();
    };
    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!reduced && !running) {
        running = true;
        raf = requestAnimationFrame(tick);
      }
    };

    cube.addEventListener("pointerdown", onPointerDown);
    cube.addEventListener("pointermove", onPointerMove);
    cube.addEventListener("pointerup", endDrag);
    cube.addEventListener("pointercancel", endDrag);
    cube.addEventListener("keydown", onKeyDown);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      cube.removeEventListener("pointerdown", onPointerDown);
      cube.removeEventListener("pointermove", onPointerMove);
      cube.removeEventListener("pointerup", endDrag);
      cube.removeEventListener("pointercancel", endDrag);
      cube.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <div
      className="absolute right-[190px] top-1/2 z-20 hidden -translate-y-1/2 md:block"
      style={{ perspective: 420 }}
      aria-hidden="false"
    >
      <div
        ref={cubeRef}
        role="img"
        aria-label="AKSHAYA 3D emblem — drag to rotate"
        title="Drag to rotate"
        tabIndex={0}
        className="relative outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded-lg"
        style={{
          width: SIZE,
          height: SIZE,
          transformStyle: "preserve-3d",
          cursor: "grab",
          touchAction: "none",
          willChange: "transform",
        }}
      >
        {FACES.map((face) => (
          <div
            key={face.transform}
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center rounded-[10px] text-[15px] font-black text-white"
            style={{
              transform: face.transform,
              background: face.background,
              border: "1px solid rgba(245,197,66,.75)",
              boxShadow: "inset 0 0 14px rgba(255,255,255,.22)",
              backfaceVisibility: "hidden",
              userSelect: "none",
            }}
          >
            {face.label}
          </div>
        ))}
      </div>
    </div>
  );
}
