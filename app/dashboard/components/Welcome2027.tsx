"use client";

/**
 * Welcome 2027 — one-time first-login greeting overlay (staff only).
 *
 * Mounted from the dashboard layout, so it can never appear on the
 * customer homepage. Each staff login sees it once in January 2027:
 * dismissing saves "welcome2027Seen" to that login's shared
 * user-preferences row (follows the login across centre computers)
 * plus a per-username localStorage fallback for offline safety.
 * Identity/name come from the server session via useUserPreferences,
 * never from a client-supplied value. Respects the Animation OFF
 * setting and prefers-reduced-motion (static card, no falling
 * confetti). Demo: /dashboard?welcome2027=preview (does not mark seen).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useUserPreferences } from "@/app/components/useUserPreferences";
import type { ThemeMode, Welcome2027Seen } from "@/lib/user-preferences";
import {
  shouldShowWelcome2027,
  welcome2027LocalKey,
} from "@/lib/welcome-2027";
import styles from "./Welcome2027.module.css";

/* Deterministic confetti/star field (no Math.random: stable render). */
const CONFETTI = Array.from({ length: 42 }, (_, i) => ({
  left: `${(i * 23.7 + 4) % 100}%`,
  size: 5 + ((i * 7) % 6),
  delay: `${-((i * 1.37) % 7).toFixed(2)}s`,
  duration: `${(6.5 + ((i * 13) % 5)).toFixed(1)}s`,
  color: ["#f5c542", "#14b8a6", "#fb7185", "#38bdf8", "#a78bfa", "#34d399"][i % 6],
  round: i % 3 === 0,
}));

const BULBS = Array.from({ length: 18 }, (_, i) => ({
  color: ["#f5c542", "#fb7185", "#2dd4bf", "#38bdf8", "#c084fc"][i % 5],
  delay: `${(i % 6) * 0.28}s`,
}));

export default function Welcome2027() {
  const prefs = useUserPreferences();
  /* Decided once when preferences land: staff name (server session;
     localStorage login only as offline fallback) + still = animation
     off / reduced motion. Null = do not show. */
  const [show, setShow] = useState<{ username: string; still: boolean } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const decidedRef = useRef(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const username = show?.username ?? "";
  const still = show?.still ?? false;
  const visible = show !== null;

  useEffect(() => {
    if (!prefs.ready || decidedRef.current) return;
    let name = prefs.username.trim();
    if (!name) {
      try {
        name = String(
          JSON.parse(localStorage.getItem("loggedInUser") || "{}").username ?? ""
        ).trim();
      } catch {
        name = "";
      }
    }
    if (!name) return; // no known login: never guess, never show

    decidedRef.current = true;
    const preview =
      new URLSearchParams(window.location.search).get("welcome2027") === "preview";
    let seenLocal = false;
    try {
      seenLocal = localStorage.getItem(welcome2027LocalKey(name)) === "1";
    } catch {
      /* storage unavailable: shared store still decides */
    }
    const seenShared = prefs.get<Welcome2027Seen>("welcome2027Seen")?.seen === true;
    if (
      !shouldShowWelcome2027({
        seenShared,
        seenLocal,
        preview,
      })
    ) {
      return;
    }

    const theme = prefs.get<ThemeMode>("themeMode");
    let animationOff = theme?.animation === "off";
    try {
      if (localStorage.getItem("akshaya-animation") === "off") animationOff = true;
    } catch {
      /* ignore */
    }
    setShow({
      username: name,
      still:
        animationOff ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.ready, prefs.username]);

  const dismiss = useCallback(() => {
    if (leaving) return;
    const preview =
      new URLSearchParams(window.location.search).get("welcome2027") === "preview";
    if (!preview && username) {
      /* Mark seen for THIS login everywhere: shared store first,
         local fallback immediately so this device never repeats it
         even if the network save is slow or fails. */
      try {
        localStorage.setItem(welcome2027LocalKey(username), "1");
      } catch {
        /* ignore */
      }
      void prefs.save("welcome2027Seen", {
        seen: true,
        seenAt: new Date().toISOString(),
      } satisfies Welcome2027Seen);
    }
    if (still) {
      setShow(null);
      return;
    }
    setLeaving(true);
    window.setTimeout(() => setShow(null), 420);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving, still]);

  useEffect(() => {
    if (!visible) return;
    buttonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, dismiss]);

  if (!visible) return null;

  return (
    <div
      className={`${styles.overlay} ${leaving ? styles.leaving : ""} ${still ? styles.still : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`പുതുവത്സരാശംസകൾ 2027, സ്വാഗതം ${username}`}
      data-welcome-2027="true"
    >
      <div className={styles.aurora} aria-hidden="true">
        <span className={styles.blobA} />
        <span className={styles.blobB} />
        <span className={styles.blobC} />
      </div>

      {!still && (
        <div className={styles.confetti} aria-hidden="true">
          {CONFETTI.map((c, i) => (
            <i
              key={i}
              style={{
                left: c.left,
                width: c.size,
                height: c.round ? c.size : c.size * 0.55,
                background: c.color,
                boxShadow: `0 0 9px ${c.color}`,
                borderRadius: c.round ? "50%" : "2px",
                animationDelay: c.delay,
                animationDuration: c.duration,
              }}
            />
          ))}
        </div>
      )}

      <div className={styles.bulbs} aria-hidden="true">
        {BULBS.map((b, i) => (
          <span key={i} style={{ background: b.color, boxShadow: `0 0 12px ${b.color}`, animationDelay: b.delay }} />
        ))}
      </div>

      <div className={styles.card}>
        <div className={styles.logoWrap}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/akshaya-pookiparamb-logo-violet.svg" alt="" className={styles.logo} />
        </div>
        <p className={styles.centre}>AKSHAYA POOKIPARAMB</p>
        <p className={styles.year} aria-hidden="true">2027</p>
        <h2 className={styles.greetingMl}>പുതുവത്സരാശംസകൾ</h2>
        <p className={styles.greetingEn}>✨ Happy New Year 2027 ✨</p>
        <p className={styles.welcome}>
          സ്വാഗതം, <strong>{username}</strong>!
        </p>
        <p className={styles.blessing}>
          ഈ പുതുവർഷം നിങ്ങൾക്കും കുടുംബത്തിനും സന്തോഷവും ആരോഗ്യവും
          വിജയവും നിറഞ്ഞതാകട്ടെ. പുതിയ വർഷം, പുതിയ തുടക്കം — നമുക്ക്
          ഒരുമിച്ച് മുന്നേറാം! 🎉
        </p>
        <button
          ref={buttonRef}
          type="button"
          className={styles.button}
          onClick={dismiss}
        >
          തുടങ്ങാം · Start →
        </button>
      </div>
    </div>
  );
}
