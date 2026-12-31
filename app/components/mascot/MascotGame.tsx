"use client";

/* 🎮 ചേച്ചിയെ പിടിക്കൂ! — 30-second whack-a-mascot mini-game from the
 * approved demo. 9 holes, golden form = 3 points, the selected
 * character pops up. Best score is per-visitor localStorage. */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  MASCOT_CHARACTERS,
  MASCOT_CHARACTER_IDS,
  type MascotCharacterId,
} from "@/lib/mascot-buddy";
import { MascotMini } from "./MascotCharacter";
import styles from "./mascot.module.css";

const DURATION = 30;
const BEST_KEY = "akshaya-mascot-game-best";

function cheerFor(score: number): string {
  if (score >= 25) return "അമ്പോ! നിങ്ങൾ champion ആണ്! 🏆";
  if (score >= 18) return "സൂപ്പർ! പിടികൊടുക്കുന്നില്ല! 🔥";
  if (score >= 12) return "കൊള്ളാം! വേഗം കൂടുന്നു! ⭐";
  if (score >= 6) return "നന്നായി! തുടരൂ! 😄";
  if (score >= 1) return "പിടിച്ചു! ഹി ഹി! 😂";
  return "ചാടിവരും… തൊടൂ! 👀";
}

export default function MascotGame({
  character,
  onClose,
  onFinish,
}: {
  character: MascotCharacterId;
  onClose: () => void;
  onFinish?: (score: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(DURATION);
  const [best, setBest] = useState(0);
  const [upSpot, setUpSpot] = useState(-1);
  const [golden, setGolden] = useState(false);
  const [ended, setEnded] = useState(false);
  const [selected, setSelected] = useState<MascotCharacterId>(character);
  const stateRef = useRef({ playing: false, score: 0, upSpot: -1, golden: false });
  const popTimer = useRef<number | null>(null);
  const tickTimer = useRef<number | null>(null);
  const meta = MASCOT_CHARACTERS[selected];

  useEffect(() => {
    try {
      setBest(Number(localStorage.getItem(BEST_KEY) || "0") || 0);
    } catch { /* ignore */ }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (popTimer.current) window.clearTimeout(popTimer.current);
      if (tickTimer.current) window.clearInterval(tickTimer.current);
    };
  }, [onClose]);

  const popNext = useCallback(() => {
    const s = stateRef.current;
    if (!s.playing) return;
    let i: number;
    do {
      i = Math.floor(Math.random() * 9);
    } while (i === s.upSpot);
    s.upSpot = i;
    s.golden = Math.random() < 0.16;
    setUpSpot(i);
    setGolden(s.golden);
    const speed = Math.max(520, 880 - s.score * 14);
    if (popTimer.current) window.clearTimeout(popTimer.current);
    popTimer.current = window.setTimeout(popNext, speed);
  }, []);

  const endGame = useCallback(() => {
    const s = stateRef.current;
    if (!s.playing) return;
    s.playing = false;
    s.upSpot = -1;
    setPlaying(false);
    setUpSpot(-1);
    setTimeLeft(0);
    setEnded(true);
    if (popTimer.current) window.clearTimeout(popTimer.current);
    if (tickTimer.current) window.clearInterval(tickTimer.current);
    setBest((prev) => {
      const next = Math.max(prev, s.score);
      try {
        localStorage.setItem(BEST_KEY, String(next));
      } catch { /* ignore */ }
      return next;
    });
    onFinish?.(s.score);
  }, [onFinish]);

  const startGame = useCallback(() => {
    const s = stateRef.current;
    s.playing = true;
    s.score = 0;
    s.upSpot = -1;
    setPlaying(true);
    setScore(0);
    setTimeLeft(DURATION);
    setEnded(false);
    popNext();
    if (tickTimer.current) window.clearInterval(tickTimer.current);
    let left = DURATION;
    tickTimer.current = window.setInterval(() => {
      left -= 1;
      setTimeLeft(Math.max(0, left));
      if (left <= 0) endGame();
    }, 1000);
  }, [popNext, endGame]);

  const hit = (i: number) => {
    const s = stateRef.current;
    if (!s.playing || i !== s.upSpot) return;
    s.score += s.golden ? 3 : 1;
    setScore(s.score);
    s.upSpot = -1;
    setUpSpot(-1);
    if (popTimer.current) window.clearTimeout(popTimer.current);
    popTimer.current = window.setTimeout(popNext, 140);
  };

  const endMessage =
    score >= 25
      ? `🏆 Champion! ${meta.name} തോറ്റു!`
      : score >= 15
        ? "⭐ സൂപ്പർ കളി!"
        : score >= 8
          ? "😄 കൊള്ളാം! നന്നായി കളിച്ചു!"
          : "😊 നല്ല ശ്രമം! ഒന്നുകൂടി കളിക്കാം?";

  return (
    <div
      className={styles.gameOverlay}
      role="dialog"
      aria-modal="true"
      aria-label={`${meta.accusative} പിടിക്കൂ game`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.gamePanel}>
        <div className={styles.gameHead}>
          <h2>🎮 {meta.accusative} പിടിക്കൂ!</h2>
          <button type="button" className={styles.gameClose} onClick={onClose} aria-label="അടയ്ക്കൂ">
            ✕
          </button>
        </div>
        <div className={styles.gameHud}>
          <span className={styles.hud}>⭐ Score: <b>{score}</b></span>
          <span className={styles.hud}>⏱️ സമയം: <b>{timeLeft}</b> സെക്കൻഡ്</span>
          <span className={styles.hud}>🏆 Best: <b>{best}</b></span>
        </div>
        <div className={styles.gameCheer}>
          {playing
            ? cheerFor(score)
            : ended
              ? `${meta.name} dance ചെയ്യുന്നു! 💃`
              : `${meta.name} ഒളിച്ചിരിക്കുകയാണ്… തുടങ്ങാൻ തയ്യാറാണോ? 😄`}
        </div>
        {!playing ? (
          <div
            aria-label="Game character തിരഞ്ഞെടുക്കൂ"
            style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", margin: "10px 0 2px" }}
          >
            {MASCOT_CHARACTER_IDS.map((cid) => (
              <button
                key={cid}
                type="button"
                title={MASCOT_CHARACTERS[cid].label}
                aria-label={MASCOT_CHARACTERS[cid].label}
                aria-pressed={selected === cid}
                onClick={() => setSelected(cid)}
                style={{
                  width: 44, height: 52, padding: 2, cursor: "pointer",
                  borderRadius: 12, background: selected === cid ? "#ede9fe" : "#fff",
                  border: selected === cid ? "2.5px solid #7c3aed" : "2px solid #e3d9f7",
                }}
              >
                <MascotMini character={cid} />
              </button>
            ))}
          </div>
        ) : null}
        <div className={styles.gameArena}>
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className={styles.spot}>
              <div className={styles.hole} />
              <button
                type="button"
                aria-label={meta.name}
                className={`${styles.target} ${upSpot === i ? styles.up : ""} ${upSpot === i && golden ? styles.golden : ""}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  hit(i);
                }}
              >
                <MascotMini character={selected} golden={upSpot === i && golden} />
                {upSpot === i && golden ? <span className={styles.pts}>+3</span> : null}
              </button>
              <div className={styles.bush} aria-hidden="true">🌿🌿🌿</div>
            </div>
          ))}
        </div>
        {ended ? (
          <div className={styles.gameEnd}>
            <span className={styles.dancer} aria-hidden="true">💃</span>
            <div className={styles.gameEndBig}>{endMessage}</div>
            <div className={styles.gameEndSub}>
              നിങ്ങളുടെ score: {score} points · Best: {Math.max(best, score)}
            </div>
          </div>
        ) : null}
        <div className={styles.gameBtns}>
          <button type="button" className={`${styles.gbtn} ${styles.gbtnPrimary}`} onClick={startGame}>
            {playing ? "🔄 വീണ്ടും തുടങ്ങൂ" : ended ? "▶️ വീണ്ടും കളിക്കൂ" : "▶️ കളി തുടങ്ങൂ"}
          </button>
          <button type="button" className={`${styles.gbtn} ${styles.gbtnGhost}`} onClick={onClose}>
            അടയ്ക്കൂ
          </button>
        </div>
        <p className={styles.gameRules}>
          30 സെക്കൻഡിൽ കുഴിയിൽ നിന്ന് ചാടിവരുന്ന {meta.accusative} തൊടൂ — ഓരോന്നിനും <b>1 point</b>,
          സ്വർണ്ണ രൂപത്തിന് <b>3 points</b>! ✨
        </p>
      </div>
    </div>
  );
}
