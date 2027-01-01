"use client";

/**
 * Dashboard startup intro (Irfan, 2027-01-01 — the Dashboard V22 reel
 * moment he liked most): the AKSHAYA POOKIPARAMB logo appears
 * centre-screen, then flies up and shrinks into the sidebar corner
 * while the curtain lifts and the dashboard reveals underneath.
 *
 * Safety by design, same rules as the homepage BrandLoader (which is
 * untouched — this is staff-dashboard entry only):
 * - Once per browser session; a fresh login clears the flag on the
 *   login page, so each login gets the intro and tool-to-tool
 *   navigation never replays it.
 * - `pointer-events: none` always — work underneath is never blocked.
 *   Any click or keypress skips straight to the dashboard.
 * - Pure-CSS failsafe: overlay hides itself by ~2.1s even if JS dies.
 * - prefers-reduced-motion and Animation = Off skip it entirely;
 *   Animation = Soft plays a shorter cut.
 * - Theme-independent: colours come from the active staff template
 *   variables, so it matches Glass Blue, Royal Violet and the rest.
 */

import { useEffect, useLayoutEffect, useState } from "react";
import { usePathname } from "next/navigation";
import styles from "./DashboardIntro.module.css";

const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export const DASHBOARD_INTRO_SESSION_KEY = "akshaya-dashboard-intro-shown";

export default function DashboardIntro() {
  const pathname = usePathname();
  const [gone, setGone] = useState(true);
  const [soft, setSoft] = useState(false);

  useIsoLayoutEffect(() => {
    if (pathname !== "/dashboard") return;
    let seen = false;
    try {
      seen = sessionStorage.getItem(DASHBOARD_INTRO_SESSION_KEY) === "1";
    } catch {
      /* storage unavailable: show once, CSS failsafe clears it */
    }
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const intensity = document.documentElement.dataset.animIntensity;
    if (seen || reduced || intensity === "off") return;
    try {
      sessionStorage.setItem(DASHBOARD_INTRO_SESSION_KEY, "1");
    } catch {
      /* ignore */
    }
    setSoft(intensity === "soft");
    setGone(false);
    document.documentElement.classList.add("akshaya-dashboard-intro");
    const finish = () => {
      document.documentElement.classList.remove("akshaya-dashboard-intro");
      setGone(true);
    };
    const timer = window.setTimeout(finish, intensity === "soft" ? 1550 : 2050);
    const skip = () => finish();
    window.addEventListener("pointerdown", skip, { once: true });
    window.addEventListener("keydown", skip, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", skip);
      window.removeEventListener("keydown", skip);
      document.documentElement.classList.remove("akshaya-dashboard-intro");
    };
  }, [pathname]);

  if (gone) return null;

  return (
    <div
      className={`${styles.overlay} ${soft ? styles.soft : ""}`}
      aria-hidden="true"
      data-testid="dashboard-intro"
    >
      <div className={styles.curtain}>
        <span className={`${styles.blob} ${styles.blobA}`} />
        <span className={`${styles.blob} ${styles.blobB}`} />
        <span className={`${styles.blob} ${styles.blobC}`} />
      </div>
      <div className={styles.stage}>
        <span className={styles.ring} />
        <span className={styles.logoWrap}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={styles.logo}
            src="/akshaya-pookiparamb-logo-violet.svg"
            alt=""
            width={132}
            height={132}
          />
        </span>
        <div className={styles.name}>
          AKSHAYA <span>POOKIPARAMB</span>
        </div>
        <div className={styles.malayalam}>അക്ഷയ പൂക്കിപ്പറമ്പ്</div>
        <div className={styles.bar}>
          <i />
        </div>
      </div>
    </div>
  );
}
