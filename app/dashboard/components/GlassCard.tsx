import type { ElementType, ReactNode } from "react";

type GlassCardProps = {
  /** Render as a different tag, e.g. "section" or "article". Defaults to "div". */
  as?: ElementType;
  children: ReactNode;
  className?: string;
  /** Stagger the entrance animation when several cards appear together. */
  delayMs?: number;
  /** Add the 3D hover-tilt effect on top of the glass surface. */
  tilt?: boolean;
};

/**
 * GlassCard — the shared "glass + premium" surface used across the Akshaya
 * dashboard and homepage.
 *
 * It wraps the existing `.premium-card`, `.premium-enter` and
 * `.premium-tilt` utility classes already defined in app/globals.css, so
 * every tool page gets the same glass background, soft shadow, entrance
 * animation and (optionally) 3D hover-tilt without re-implementing the
 * styles per page. Colours/theme follow the global `--brand` / `--accent`
 * tokens automatically, including dark mode.
 *
 * Usage:
 *   <GlassCard className="p-5 rounded-2xl">...</GlassCard>
 *   <GlassCard tilt delayMs={100} className="p-6 rounded-3xl">...</GlassCard>
 */
export function GlassCard({
  as: Tag = "div",
  children,
  className = "",
  delayMs,
  tilt = false,
}: GlassCardProps) {
  const classes = ["premium-card", "premium-enter", tilt ? "premium-tilt" : "", className]
    .filter(Boolean)
    .join(" ");

  return (
    <Tag className={classes} style={delayMs ? { animationDelay: `${delayMs}ms` } : undefined}>
      {children}
    </Tag>
  );
}

type TiltCardProps = {
  as?: ElementType;
  children: ReactNode;
  className?: string;
};

/**
 * TiltCard — lightweight 3D hover-tilt wrapper (pure CSS, no JS mouse
 * tracking) for surfaces that should get motion but NOT the glass
 * background — e.g. a poster image, a stat tile, or an already-styled
 * card that just needs the depth effect added.
 *
 * Usage:
 *   <TiltCard className="rounded-2xl overflow-hidden">...</TiltCard>
 */
export function TiltCard({ as: Tag = "div", children, className = "" }: TiltCardProps) {
  return <Tag className={["premium-tilt", className].filter(Boolean).join(" ")}>{children}</Tag>;
}
