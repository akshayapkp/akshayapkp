"use client";

/* Mascot Buddy — അക്ഷയ ചേച്ചി living on the real site (2026-12-30).
 *
 * Mounted once in the root layout; mode comes from the route:
 * customer (homepage/public), login (/login + signed-out staff
 * tools), staff (dashboard/tools signed in). Excluded surfaces
 * (TV, share-view, print-station customer, customer form links,
 * attendance scan, print/PDF routes) never mount — see
 * mascotModeForPath in lib/mascot-buddy.ts.
 *
 * RANDOMNESS (Irfan, emphasised): entry side, stop spot, exit side,
 * click-run direction (she may turn back), wander targets, idle
 * actions, note order and every timer are fresh Math.random()
 * rolls. Nothing alternates; nothing is predictable.
 *
 * Safeguards: pointer-events:none wrapper (only her body + tiny
 * controls are clickable), print:hidden, z-index below modals /
 * toasts / floating buttons, respects Appearance animation Off +
 * staff animation off + prefers-reduced-motion (she stands
 * still and just talks), timers pause on hidden tabs, movement is
 * transform-only rAF, smaller on phones, screen-fit zoom safe.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { isAnimationOffForPath } from "@/lib/appearance-themes";
import { usePathname } from "next/navigation";
import {
  CUSTOMER_NOTES,
  DEFAULT_MASCOT_SETTINGS,
  MASCOT_CHARACTERS,
  MASCOT_CHARACTER_IDS,
  MASCOT_LINES,
  characterForNotePersonal,
  clickRunTarget,
  clockLineKey,
  effectiveMascotOptions,
  frequencyBaseMs,
  is3DCharacter,
  istMinutes,
  jitter,
  loginTiming,
  logoutTiming,
  mascotModeForPath,
  nextRotationCharacter,
  pickIdleAction,
  pickRandom,
  randomSide,
  randomStopSpot,
  randomWanderTarget,
  resolvePersonalCharacter,
  sanitizeMascotPersonalPref,
  sanitizeMascotSettings,
  shuffled,
  sizeScale,
  type MascotAreaChoice,
  type MascotCharacterId,
  type MascotFace,
  type MascotState,
  type MascotFrequency,
  type MascotMode,
  type MascotNote,
  type MascotPersonalPref,
  type MascotSettings,
  type MascotSize,
  type MascotWaterInterval,
} from "@/lib/mascot-buddy";
import { screenFitZoom } from "@/lib/screen-fit";
import {
  isEveningSmartTime,
  shouldAnnounceNotifications,
} from "@/lib/mascot-smart-comments";
import { useFeatureAccess } from "@/app/components/FeatureGate";
import {
  loadUserPreferences,
  saveUserPreference,
} from "@/app/components/useUserPreferences";
import MascotCharacter from "./MascotCharacter";
import MascotGame from "./MascotGame";
import styles from "./mascot.module.css";

/* 141x180 (was 132x168): grew in step with the pulled-back 3D
 * camera (MASCOT_FRAME) so the character keeps her on-screen size
 * while the canvas gains headroom — head never cut while walking. */
const W = 141;
const H = 180;
const SETTINGS_CACHE_KEY = "akshaya-mascot-settings";
const PERSONAL_KEY = "akshaya-mascot-personal";
const NOTE_INTERVAL_MS = 25000;


function readLoggedIn(): boolean {
  try {
    const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
    return Boolean(user?.username);
  } catch {
    return false;
  }
}

function readVisitorPersonal(): MascotPersonalPref | null {
  try {
    return sanitizeMascotPersonalPref(
      JSON.parse(localStorage.getItem(PERSONAL_KEY) || "null")
    );
  } catch {
    return null;
  }
}

function motionOffNow(): boolean {
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    if (isAnimationOffForPath(window.location.pathname)) return true;
    // Appearance Theme Studio animation intensity for this surface.
    if (document.documentElement.dataset.animIntensity === "off") return true;
  } catch { /* ignore */ }
  return false;
}

export default function MascotBuddy() {
  const pathname = usePathname() || "/";
  const [loggedIn, setLoggedIn] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setLoggedIn(readLoggedIn());
    const onStorage = (e: StorageEvent) => {
      if (e.key === "loggedInUser") setLoggedIn(readLoggedIn());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [pathname]);

  if (!mounted) return null;
  const mode = mascotModeForPath(pathname, loggedIn);
  if (!mode) return null;
  if (mode === "staff") return <StaffMascotGate pathname={pathname} />;
  return <MascotInner mode={mode} pathname={pathname} />;
}

/** Staff mode is gated by the "Mascot Buddy" Feature Permission
 *  (admin-controlled per role). Customer/login are never gated. */
function StaffMascotGate({ pathname }: { pathname: string }) {
  const access = useFeatureAccess("Mascot Buddy");
  if (access !== true) return null;
  return <MascotInner mode="staff" pathname={pathname} />;
}

function MascotInner({ mode, pathname }: { mode: MascotMode; pathname: string }) {
  const [settings, setSettings] = useState<MascotSettings>(() => {
    try {
      const cached = localStorage.getItem(SETTINGS_CACHE_KEY);
      if (cached) return sanitizeMascotSettings(JSON.parse(cached));
    } catch { /* defaults */ }
    return DEFAULT_MASCOT_SETTINGS;
  });
  const [personal, setPersonal] = useState<MascotPersonalPref | null>(() =>
    mode === "staff" ? null : readVisitorPersonal()
  );
  const [character, setCharacter] = useState<MascotCharacterId>(() => nextRotationCharacter());
  const [state, setState] = useState<MascotState>("idle");
  const [face, setFace] = useState<MascotFace>("normal");
  const [bubbleText, setBubbleText] = useState("");
  const [bubbleShow, setBubbleShow] = useState(false);
  const [hidden, setHidden] = useState(true);
  const [pop, setPop] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [gameOpen, setGameOpen] = useState(false);
  const [motionOff, setMotionOff] = useState(false);
  const [hearts, setHearts] = useState<Array<{ id: number; icon: string; left: number; top: number; dx: number; rot: number; delay: number }>>([]);
  const [zzzs, setZzzs] = useState<number[]>([]);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const flipRef = useRef<HTMLDivElement | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const pos = useRef({ x: 60, yOff: 0, dir: 1, scale: 1 });
  const busyRef = useRef(false);
  const actRef = useRef(0);
  const timers = useRef<{ wander?: number; note?: number; water?: number; bubble?: number; minute?: number }>({});
  const noteQueue = useRef<MascotNote[]>([]);
  const pokeTimes = useRef<number[]>([]);
  const dragRef = useRef<null | { sx: number; sy: number; x0: number; y0: number; moved: boolean; vx: number; lastX: number; lastT: number; oyaw: number }>(null);
  /* 3D avatars: drag-orbit yaw + travel direction for the three.js avatar. */
  const orbitRef = useRef({ yaw: 0, dragging: false, dir: 1 });
  const lastTap = useRef(0);
  const pressTimer = useRef<number | null>(null);
  const enteredFor = useRef<string>("");
  const settingsRef = useRef(settings);
  const personalRef = useRef(personal);
  const modeRef = useRef(mode);
  const characterRef = useRef(character);
  const motionOffRef = useRef(motionOff);
  const gameOpenRef = useRef(gameOpen);
  const panelOpenRef = useRef(panelOpen);
  const options = effectiveMascotOptions(settings, personal);
  const optionsRef = useRef(options);

  /* Keep refs in sync for the async action loops (timers/rAF read
     refs, never stale closures). */
  useEffect(() => {
    settingsRef.current = settings;
    personalRef.current = personal;
    modeRef.current = mode;
    characterRef.current = character;
    motionOffRef.current = motionOff;
    gameOpenRef.current = gameOpen;
    panelOpenRef.current = panelOpen;
    optionsRef.current = options;
  });

  const laneWidth = useCallback(() => document.documentElement.clientWidth || window.innerWidth, []);
  const maxX = useCallback(
    () => Math.max(10, laneWidth() - W * pos.current.scale - 8),
    [laneWidth]
  );

  const render = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const { x, yOff, dir, scale } = pos.current;
    root.style.transform = `translate(${x}px, ${-yOff}px)`;
    root.style.width = `${W * scale}px`;
    root.style.height = `${H * scale}px`;
    orbitRef.current.dir = dir;
    // 3D avatar turns in real 3D — never mirror her with scaleX.
    if (flipRef.current) {
      flipRef.current.style.transform =
        is3DCharacter(characterRef.current) ? "scaleX(1)" : `scaleX(${dir})`;
    }
    // Keep the speech bubble inside the screen wherever she stands.
    const bubble = bubbleRef.current;
    if (bubble) {
      const centre = x + (W * scale) / 2;
      const bw = Math.min(284, laneWidth() - 16);
      const want = Math.max(bw / 2 + 6, Math.min(laneWidth() - bw / 2 - 6, centre));
      bubble.style.left = `calc(50% + ${Math.round(want - centre)}px)`;
    }
  }, [laneWidth]);

  const say = useCallback((text: string, ms = 3400) => {
    setBubbleText(text);
    setBubbleShow(true);
    if (timers.current.bubble) window.clearTimeout(timers.current.bubble);
    timers.current.bubble = window.setTimeout(() => setBubbleShow(false), ms);
    requestAnimationFrame(render);
  }, [render]);


  const setPose = useCallback((s: MascotState, f?: MascotFace) => {
    setState(s);
    if (f) setFace(f);
  }, []);

  const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

  const moveTo = useCallback(
    (target: number, speed: number, runState: MascotState = "walk") =>
      new Promise<void>((resolve) => {
        const from = pos.current.x;
        const dist = Math.abs(target - from);
        if (dist < 4 || motionOffRef.current) {
          pos.current.x = target;
          render();
          resolve();
          return;
        }
        pos.current.dir = target > from ? 1 : -1;
        setPose(runState);
        const dur = Math.max(280, (dist / speed) * 1000);
        const t0 = performance.now();
        const step = (t: number) => {
          const p = Math.min(1, (t - t0) / dur);
          pos.current.x = from + (target - from) * p;
          render();
          if (p < 1) requestAnimationFrame(step);
          else {
            pos.current.x = target;
            render();
            resolve();
          }
        };
        requestAnimationFrame(step);
      }),
    [render, setPose]
  );

  const offX = useCallback(
    (side: "left" | "right") =>
      side === "left" ? -(W * pos.current.scale) - 28 : laneWidth() + 28,
    [laneWidth]
  );

  /* 🎲 Arrival: side is a fresh coin flip every single time. */
  const enterFrom = useCallback(
    async (side: "left" | "right" = randomSide(), speed = 680, spot?: number) => {
      setHidden(false);
      pos.current.x = offX(side);
      pos.current.yOff = 0;
      pos.current.dir = side === "left" ? 1 : -1;
      render();
      await moveTo(spot ?? randomStopSpot(side, maxX()), speed);
      pos.current.dir = pos.current.x < maxX() / 2 ? 1 : -1;
      render();
      return side;
    },
    [maxX, moveTo, offX, render]
  );

  /* 🎲 Departure: exit side is its own fresh coin flip. */
  const exitTo = useCallback(
    async (side: "left" | "right" = randomSide(), speed = 640) => {
      await moveTo(offX(side), speed, "run");
      return side;
    },
    [moveTo, offX]
  );

  const applyCharacter = useCallback(
    (id: MascotCharacterId, withPop = false) => {
      if (id !== characterRef.current) {
        setCharacter(id);
        characterRef.current = id;
        if (withPop && !motionOffRef.current) {
          setPop(true);
          window.setTimeout(() => setPop(false), 560);
        }
      }
    },
    []
  );

  /** Effective choice: personal ⚙️ pick wins over admin common. */
  const effectiveChoice = useCallback((): MascotAreaChoice => {
    return resolvePersonalCharacter(
      settingsRef.current,
      personalRef.current,
      modeRef.current === "customer" ? "customer" : "staff"
    );
  }, []);

  const baseCharacter = useCallback((): MascotCharacterId => {
    const choice = effectiveChoice();
    // Mixed = visibly change: next rotation character, never the
    // same one twice in a row.
    if (choice === "mixed") return nextRotationCharacter(characterRef.current);
    return choice;
  }, [effectiveChoice]);

  const spawnHearts = useCallback((n = 7) => {
    const icons = ["❤️", "💖", "✨", "💛"];
    const batch = Array.from({ length: n }, (_, i) => ({
      id: Date.now() + i + Math.random(),
      icon: pickRandom(icons),
      left: 22 + Math.random() * 56,
      top: 16 + Math.random() * 22,
      dx: Math.random() * 56 - 28,
      rot: Math.random() * 50 - 25,
      delay: Math.random() * 0.35,
    }));
    setHearts((prev) => [...prev, ...batch]);
    window.setTimeout(
      () => setHearts((prev) => prev.filter((h) => !batch.includes(h))),
      2200
    );
  }, []);

  const spawnZzz = useCallback(() => {
    const ids = [Date.now(), Date.now() + 1, Date.now() + 2];
    setZzzs(ids);
    window.setTimeout(() => setZzzs([]), 3300);
  }, []);

  /* ---------------- scheduler ---------------- */
  const scheduleRef = useRef<() => void>(() => {});
  const wanderRef = useRef<() => Promise<void>>(async () => {});

  const schedule = useCallback(() => {
    if (timers.current.wander) window.clearTimeout(timers.current.wander);
    const base = frequencyBaseMs(optionsRef.current.frequency, modeRef.current);
    timers.current.wander = window.setTimeout(() => {
      if (document.hidden || gameOpenRef.current || panelOpenRef.current) {
        scheduleRef.current();
        return;
      }
      void wanderRef.current();
    }, jitter(base));
  }, []);
  useEffect(() => {
    scheduleRef.current = schedule;
  }, [schedule]);

  const greetPose = useCallback(() => {
    setPose(modeRef.current === "customer" ? "namaste" : "wave", "happy");
  }, [setPose]);

  const wander = useCallback(async () => {
    if (busyRef.current || gameOpenRef.current || !optionsRef.current.enabled) return;
    if (motionOffRef.current) {
      // Animation off: she stays put and just talks now and then.
      if (Math.random() < 0.7) {
        say(pickRandom(MASCOT_LINES[modeRef.current].idle), 3600);
      }
      schedule();
      return;
    }
    busyRef.current = true;
    const my = ++actRef.current;
    const calm = modeRef.current === "customer";
    if (Math.random() < 0.3) {
      // Sometimes she leaves one side and returns from a fresh random side.
      await exitTo(randomSide(), calm ? 520 : 600);
      if (my !== actRef.current) return;
      if (effectiveChoice() === "mixed") {
        applyCharacter(nextRotationCharacter(characterRef.current));
      }
      await wait(350 + Math.random() * 650);
      await enterFrom(randomSide(), calm ? 560 : 640);
      if (my !== actRef.current) return;
    } else {
      await moveTo(randomWanderTarget(maxX()), calm ? 95 : 130);
      if (my !== actRef.current) return;
    }
    const action = pickIdleAction(modeRef.current);
    if (action === "greet") {
      greetPose();
      say(pickRandom(MASCOT_LINES[modeRef.current].greet));
      await wait(2200);
    } else if (action === "sit") {
      setPose("sit", "normal");
      say(pickRandom(MASCOT_LINES[modeRef.current].idle), 3600);
      await wait(2800);
    } else if (action === "sleep") {
      setPose("sleep", "sleep");
      say("ഒരു ചെറിയ ഉറക്കം… 😴", 2600);
      spawnZzz();
      await wait(3000);
    } else if (action === "dance") {
      setPose("dance", "happy");
      say("ലാ ലാ ലാ! 💃", 2600);
      spawnHearts(4);
      await wait(2600);
    } else if (action === "wave") {
      setPose("wave", "happy");
      if (Math.random() < 0.8) say(pickRandom(MASCOT_LINES[modeRef.current].idle));
      await wait(2000);
    } else {
      setPose("idle", "normal");
      if (Math.random() < 0.75) say(pickRandom(MASCOT_LINES[modeRef.current].idle));
      await wait(2600);
    }
    if (my !== actRef.current) return;
    setPose("idle", "normal");
    busyRef.current = false;
    schedule();
  }, [applyCharacter, effectiveChoice, enterFrom, exitTo, greetPose, maxX, moveTo, say, schedule, setPose, spawnHearts, spawnZzz]);
  useEffect(() => {
    wanderRef.current = wander;
  }, [wander]);

  /* ---------------- customer notes ---------------- */
  const nextNote = useCallback((): MascotNote => {
    if (!noteQueue.current.length) {
      // Shuffled order every round — never the same sequence twice.
      noteQueue.current = shuffled(CUSTOMER_NOTES);
    }
    return noteQueue.current.pop() as MascotNote;
  }, []);

  const showNextNote = useCallback(async () => {
    if (modeRef.current !== "customer" || busyRef.current || gameOpenRef.current) return;
    if (!optionsRef.current.enabled || document.hidden) return;
    busyRef.current = true;
    const my = ++actRef.current;
    if (timers.current.wander) window.clearTimeout(timers.current.wander);
    const note = nextNote();
    const cid = characterForNotePersonal(settingsRef.current, personalRef.current, note, Math.random, characterRef.current);
    // Bubble shows ONLY the comment — never the character name (Irfan, 2026-12-30).
    const text = note.text;
    if (motionOffRef.current) {
      applyCharacter(cid, true);
      say(text, 6800);
      busyRef.current = false;
      schedule();
      return;
    }
    say(text, 6800);
    await exitTo(randomSide(), 980);
    if (my !== actRef.current) return;
    applyCharacter(cid, false); // swap off-screen, pop in on arrival
    await wait(160 + Math.random() * 260);
    await enterFrom(randomSide(), 820);
    if (my !== actRef.current) return;
    setPose("wave", "happy");
    await wait(650);
    if (my !== actRef.current) return;
    setPose("idle", "normal");
    busyRef.current = false;
    schedule();
  }, [applyCharacter, enterFrom, exitTo, nextNote, say, schedule, setPose]);

  const armNotesRef = useRef<() => void>(() => {});
  const armNotes = useCallback(() => {
    if (timers.current.note) window.clearTimeout(timers.current.note);
    if (modeRef.current !== "customer") return;
    timers.current.note = window.setTimeout(() => {
      if (document.hidden || busyRef.current || gameOpenRef.current) {
        // Retry soon — a full re-jitter could starve the notes.
        timers.current.note = window.setTimeout(() => {
          if (document.hidden || busyRef.current || gameOpenRef.current) armNotesRef.current();
          else void showNextNote().then(() => armNotesRef.current());
        }, 3000);
        return;
      }
      void showNextNote().then(() => armNotesRef.current());
    }, jitter(NOTE_INTERVAL_MS));
  }, [showNextNote]);
  useEffect(() => {
    armNotesRef.current = armNotes;
  }, [armNotes]);

  /* ---------------- staff reminders ---------------- */
  const reminderWalkIn = useCallback(
    async (line: string, after?: string): Promise<boolean> => {
      if (modeRef.current === "customer" || busyRef.current || gameOpenRef.current) return false;
      if (!optionsRef.current.enabled || document.hidden) return false;
      busyRef.current = true;
      const my = ++actRef.current;
      if (timers.current.wander) window.clearTimeout(timers.current.wander);
      applyCharacter(baseCharacter());
      say(line, 5200);
      if (!motionOffRef.current) {
        await exitTo(randomSide(), 900);
        if (my !== actRef.current) return true;
        await wait(160 + Math.random() * 260);
        await enterFrom(randomSide(), 760);
        if (my !== actRef.current) return true;
      }
      setPose("jump", "happy");
      say(line, 4200);
      spawnHearts(3);
      await wait(2600);
      if (my !== actRef.current) return true;
      if (after) {
        setPose("wave", "happy");
        say(after, 2200);
        await wait(1700);
        if (my !== actRef.current) return true;
      }
      setPose("idle", "normal");
      busyRef.current = false;
      schedule();
      return true;
    },
    [applyCharacter, baseCharacter, enterFrom, exitTo, say, schedule, setPose, spawnHearts]
  );

  /* ---------------- smart comments (staff only) ----------------
   * Deterministic numbers from /api/mascot-smart-comments (own
   * login only; admin all-staff). Login once per session, evening
   * once per day, notifications only when the unread count grows.
   * Never in customer/login mode — the API also requires a staff
   * session. Bubble stays comment-only, entry side stays random. */
  const smartUser = useCallback((): string => {
    try {
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
      return String(user?.username || "");
    } catch {
      return "";
    }
  }, []);

  const fetchSmart = useCallback(
    async (kind: "login" | "evening" | "notification" | "count") => {
      const user = smartUser();
      let hidden = "";
      try {
        const ids = JSON.parse(
          localStorage.getItem(`hidden_notifications_${user || "Admin User"}`) || "[]"
        );
        if (Array.isArray(ids)) hidden = ids.filter((x) => Number.isFinite(Number(x))).join(",");
      } catch { /* ignore */ }
      const res = await fetch(
        `/api/mascot-smart-comments?kind=${kind}${hidden ? `&hidden=${hidden}` : ""}`,
        { cache: "no-store" }
      );
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      return data?.ok ? data : null;
    },
    [smartUser]
  );

  const rememberNotifCount = useCallback(
    (count: number) => {
      try {
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
        localStorage.setItem(
          `mascot-smart-notif-${smartUser()}`,
          JSON.stringify({ date: today, count })
        );
      } catch { /* ignore */ }
    },
    [smartUser]
  );

  /* Speak smart lines via the random-side walk-in; retry while busy. */
  const speakSmart = useCallback(
    (lines: string[]) => {
      const clean = lines.filter(Boolean).slice(0, 2);
      if (!clean.length) return;
      let tries = 0;
      const attempt = () => {
        if (modeRef.current !== "staff" || !optionsRef.current.smartComments) return;
        void reminderWalkIn(clean[0], clean[1]).then((spoke) => {
          if (!spoke && ++tries < 8) window.setTimeout(attempt, 4000);
        });
      };
      attempt();
    },
    [reminderWalkIn]
  );

  const smartLoginDone = useRef(false);
  const maybeSmartLogin = useCallback(async () => {
    if (modeRef.current !== "staff" || smartLoginDone.current) return;
    if (!optionsRef.current.smartComments || !optionsRef.current.enabled) return;
    const key = `mascot-smart-login-${smartUser()}`;
    try {
      if (sessionStorage.getItem(key)) { smartLoginDone.current = true; return; }
    } catch { /* ignore */ }
    smartLoginDone.current = true;
    try {
      const data = await fetchSmart("login");
      if (!data) return;
      try { sessionStorage.setItem(key, "1"); } catch { /* ignore */ }
      if (typeof data.numbers?.unreadNotifications === "number") {
        rememberNotifCount(data.numbers.unreadNotifications);
      }
      if (Array.isArray(data.lines)) speakSmart(data.lines);
    } catch { /* silent: template numbers unavailable = no comment */ }
  }, [fetchSmart, rememberNotifCount, smartUser, speakSmart]);

  const armWaterRef = useRef<() => void>(() => {});
  const armWater = useCallback(() => {
    if (timers.current.water) window.clearTimeout(timers.current.water);
    const minutes = optionsRef.current.waterInterval;
    if (modeRef.current !== "staff" || !minutes) return;
    timers.current.water = window.setTimeout(() => {
      if (busyRef.current || document.hidden || gameOpenRef.current) {
        timers.current.water = window.setTimeout(() => {
          void reminderWalkIn("വെള്ളം കുടിച്ചോ? 💧 ഒരു ഗ്ലാസ് കുടിക്കൂ!", "ആരോഗ്യം പ്രധാനം! 💪");
          armWaterRef.current();
        }, 60 * 1000);
        return;
      }
      void reminderWalkIn("വെള്ളം കുടിച്ചോ? 💧 ഒരു ഗ്ലാസ് കുടിക്കൂ!", "ആരോഗ്യം പ്രധാനം! 💪");
      armWaterRef.current();
    }, jitter(minutes * 60 * 1000));
  }, [reminderWalkIn]);
  useEffect(() => {
    armWaterRef.current = armWater;
  }, [armWater]);

  /* Lunch / tea / clock greetings, checked once a minute (IST). */
  useEffect(() => {
    if (mode !== "staff" && mode !== "login") return;
    const check = () => {
      if (document.hidden || busyRef.current || gameOpenRef.current) return;
      const mins = istMinutes();
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
      const once = (key: string) => {
        try {
          if (sessionStorage.getItem(key) === today) return false;
          sessionStorage.setItem(key, today);
          return true;
        } catch {
          return true;
        }
      };
      if (
        mode === "staff" &&
        optionsRef.current.smartComments &&
        isEveningSmartTime(mins)
      ) {
        const key = `mascot-smart-evening-${smartUser()}`;
        let said = "";
        try { said = localStorage.getItem(key) || ""; } catch { /* ignore */ }
        if (said !== today) {
          try { localStorage.setItem(key, today); } catch { /* ignore */ }
          void fetchSmart("evening")
            .then((data) => {
              if (data && Array.isArray(data.lines)) speakSmart(data.lines);
              else { try { localStorage.removeItem(key); } catch { /* ignore */ } }
            })
            .catch(() => { try { localStorage.removeItem(key); } catch { /* ignore */ } });
          return;
        }
      }
      if (mode === "staff" && mins >= 13 * 60 && mins < 13 * 60 + 20 && once("mascot-lunch")) {
        void reminderWalkIn("ഉച്ചയായി! ഭക്ഷണം കഴിച്ചോ? 🍛", "ഭക്ഷണം കഴിഞ്ഞ് ഉഷാറായി ജോലി ചെയ്യാം! 💪");
      } else if (mode === "staff" && mins >= 16 * 60 + 30 && mins < 16 * 60 + 50 && once("mascot-tea")) {
        void reminderWalkIn("4:30 ആയി! ചായ കുടിച്ചോ? ☕", "ചായ കഴിഞ്ഞ് ബാക്കി ജോലി തീർക്കാം! ✨");
      }
    };
    check();
    timers.current.minute = window.setInterval(check, 60 * 1000);
    return () => {
      if (timers.current.minute) window.clearInterval(timers.current.minute);
    };
  }, [mode, reminderWalkIn, fetchSmart, smartUser, speakSmart]);

  /* Notification smart comment: poll the bell count (staff only);
   * speak only when it grows since last seen today. */
  useEffect(() => {
    if (mode !== "staff") return;
    let cancelled = false;
    const poll = async () => {
      if (cancelled || document.hidden) return;
      if (!optionsRef.current.smartComments || !optionsRef.current.enabled) return;
      try {
        const data = await fetchSmart("count");
        if (!data || cancelled) return;
        const next = Number(data.numbers?.unreadNotifications);
        if (!Number.isFinite(next)) return;
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
        let prev: number | null = null;
        try {
          const stored = JSON.parse(
            localStorage.getItem(`mascot-smart-notif-${smartUser()}`) || "null"
          );
          if (stored?.date === today && Number.isFinite(Number(stored.count))) {
            prev = Number(stored.count);
          }
        } catch { /* ignore */ }
        rememberNotifCount(next);
        if (shouldAnnounceNotifications(prev, next)) {
          const spoken = await fetchSmart("notification");
          if (spoken && Array.isArray(spoken.lines)) speakSmart(spoken.lines);
        }
      } catch { /* silent */ }
    };
    const first = window.setTimeout(poll, 20000);
    const iv = window.setInterval(poll, 90000);
    return () => {
      cancelled = true;
      window.clearTimeout(first);
      window.clearInterval(iv);
    };
  }, [mode, fetchSmart, rememberNotifCount, smartUser, speakSmart]);

  /* Login/dashboard arrival smart comment (once per session). */
  useEffect(() => {
    if (mode !== "staff" || !options.enabled || !options.smartComments) return;
    const t = window.setTimeout(() => void maybeSmartLogin(), 6000);
    return () => window.clearTimeout(t);
  }, [mode, options.enabled, options.smartComments, maybeSmartLogin]);

  /* ---------------- settings + personal loading ---------------- */
  useEffect(() => {
    let cancelled = false;
    let lastFetch = 0;
    const load = async () => {
      if (Date.now() - lastFetch < 60 * 1000) return;
      lastFetch = Date.now();
      try {
        const res = await fetch("/api/mascot-settings", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data?.settings) return;
        const clean = sanitizeMascotSettings(data.settings);
        setSettings(clean);
        try {
          localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(clean));
        } catch { /* ignore */ }
      } catch { /* defaults/cache stay */ }
    };
    void load();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  /* Admin character choice arriving from the settings fetch (or a
     later change) must swap her live — entrance may have run with
     defaults/cache before the fetch landed. */
  useEffect(() => {
    const choice = effectiveChoice();
    if (choice !== "mixed") applyCharacter(choice, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.characterMode, settings.customerCharacter, settings.staffCharacter, personal?.character, mode]);

  useEffect(() => {
    if (mode !== "staff") return;
    let cancelled = false;
    loadUserPreferences().then((prefs) => {
      if (cancelled) return;
      const own = sanitizeMascotPersonalPref(prefs.own?.mascotBuddy);
      const common = sanitizeMascotPersonalPref(prefs.common?.mascotBuddy);
      setPersonal(own ?? common ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  /* Motion preference + size scale, kept live. */
  useEffect(() => {
    const sync = () => {
      const off = motionOffNow();
      setMotionOff(off);
      motionOffRef.current = off;
      pos.current.scale = sizeScale(optionsRef.current.size, laneWidth());
      pos.current.x = Math.min(Math.max(4, pos.current.x), maxX());
      render();
    };
    sync();
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    mq.addEventListener?.("change", sync);
    window.addEventListener("resize", sync);
    window.addEventListener("akshaya-appearance-change", sync);
    window.addEventListener("akshaya-festival-theme-change", sync);
    return () => {
      mq.removeEventListener?.("change", sync);
      window.removeEventListener("resize", sync);
      window.removeEventListener("akshaya-appearance-change", sync);
      window.removeEventListener("akshaya-festival-theme-change", sync);
    };
  }, [laneWidth, maxX, render, options.size]);

  /* ---------------- entrance + greetings per mode/route ---------------- */
  useEffect(() => {
    if (!options.enabled) return;
    const key = `${mode}:${pathname}`;
    if (enteredFor.current === key) return;
    enteredFor.current = key;
    let cancelled = false;

    const run = async () => {
      applyCharacter(baseCharacter());
      pos.current.scale = sizeScale(optionsRef.current.size, laneWidth());
      if (busyRef.current) return;
      busyRef.current = true;
      const my = ++actRef.current;
      if (motionOffRef.current) {
        // Stand still at a random spot; no walk-in.
        pos.current.x = randomStopSpot(randomSide(), maxX());
        pos.current.dir = pos.current.x < maxX() / 2 ? 1 : -1;
        setHidden(false);
        render();
      } else {
        await enterFrom(randomSide(), 640);
      }
      if (cancelled || my !== actRef.current) return;

      const nowMins = istMinutes();
      let reacted = false;

      if (mode === "staff") {
        // Real login event (flag set by the login page on success).
        try {
          const loginAt = Number(sessionStorage.getItem("mascot-login-at") || "0");
          if (loginAt && Date.now() - loginAt < 3 * 60 * 1000) {
            sessionStorage.removeItem("mascot-login-at");
            const timing = loginTiming(nowMins, settingsRef.current);
            if (timing.kind === "late") setPose("scold", "scold");
            else {
              setPose("wave", "happy");
              spawnHearts(5);
            }
            say(timing.message, 4600);
            reacted = true;
            await wait(3000);
          }
        } catch { /* ignore */ }
      }

      if (mode === "login") {
        // Real logout event (flag set by the dashboard logout button).
        try {
          const logoutAt = Number(sessionStorage.getItem("mascot-logout-at") || "0");
          if (logoutAt && Date.now() - logoutAt < 3 * 60 * 1000) {
            sessionStorage.removeItem("mascot-logout-at");
            const timing = logoutTiming(nowMins, settingsRef.current);
            if (timing.kind === "early-out") setPose("scold", "scold");
            else {
              setPose("wave", "happy");
              spawnHearts(4);
            }
            say(timing.message, 4600);
            reacted = true;
            await wait(3000);
          } else if (!sessionStorage.getItem("mascot-login-page-remark")) {
            sessionStorage.setItem("mascot-login-page-remark", "1");
            const timing = loginTiming(nowMins, settingsRef.current);
            if (timing.kind === "late" && nowMins < 12 * 60) {
              setPose("scold", "scold");
              say(timing.message, 4600);
              reacted = true;
              await wait(3000);
            }
          }
        } catch { /* ignore */ }
      }

      if (!reacted && !cancelled && my === actRef.current) {
        greetPose();
        const clockKey = clockLineKey(nowMins);
        const clockLines = MASCOT_LINES[mode][clockKey];
        const greet =
          mode === "customer"
            ? pickRandom(MASCOT_LINES.customer.greet)
            : clockLines && Math.random() < 0.7
              ? pickRandom(clockLines)
              : pickRandom(MASCOT_LINES[mode].greet);
        say(greet, 3800);
        await wait(1900);
      }
      if (cancelled || my !== actRef.current) return;
      setPose("idle", "normal");
      busyRef.current = false;
      schedule();
      armNotes();
      armWater();
    };

    void run();
    return () => {
      cancelled = true;
      // Dev StrictMode double-mounts effects: without resetting, the
      // cancelled first entrance leaves busy=true + state "walk"
      // forever and the second mount skips re-entering.
      actRef.current++;
      busyRef.current = false;
      if (enteredFor.current === key) enteredFor.current = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, pathname, options.enabled]);

  /* Re-arm water when the interval changes. */
  useEffect(() => {
    armWater();
  }, [armWater, options.waterInterval]);

  /* ---------------- play interactions ---------------- */
  const finishAction = useCallback(
    async (my: number, holdMs: number) => {
      await wait(holdMs);
      if (my !== actRef.current) return;
      setPose("idle", "normal");
      busyRef.current = false;
      schedule();
    },
    [schedule, setPose]
  );

  const giggleRun = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const my = ++actRef.current;
    if (timers.current.wander) window.clearTimeout(timers.current.wander);
    setPose("laugh", "laugh");
    say(pickRandom(["ഹഹഹ! പിടിക്കാൻ പറ്റില്ല! 😂", "അയ്യോ! ഇക്കിളി! 🤣", "ഹി ഹി! ഓടട്ടെ! 🏃"]), 2600);
    await wait(650);
    if (my !== actRef.current) return;
    if (!motionOffRef.current) {
      // 🎲 Mostly away, sometimes she turns back — unpredictable.
      await moveTo(clickRunTarget(pos.current.x, maxX()), 430, "run");
      if (my !== actRef.current) return;
      setPose("laugh", "laugh");
      await wait(700);
      if (my !== actRef.current) return;
    }
    setPose("wave", "happy");
    say("പിടിച്ചില്ലല്ലോ! 😜", 1800);
    await finishAction(my, 1500);
  }, [finishAction, maxX, moveTo, say, setPose]);

  const cryThenForgive = useCallback(async () => {
    busyRef.current = true;
    const my = ++actRef.current;
    if (timers.current.wander) window.clearTimeout(timers.current.wander);
    setPose("cry", "cry");
    say("അയ്യോ… വേദനിച്ചു 🥲", 2400);
    await wait(2300);
    if (my !== actRef.current) return;
    setPose("jump", "happy");
    say("സാരമില്ല, ഞാൻ ക്ഷമിച്ചു! 😊❤️", 2400);
    spawnHearts(5);
    await finishAction(my, 1900);
  }, [finishAction, say, setPose, spawnHearts]);

  const dance = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const my = ++actRef.current;
    if (timers.current.wander) window.clearTimeout(timers.current.wander);
    setPose("dance", "happy");
    say("ലാ ലാ ലാ! 💃🕺", 3000);
    spawnHearts(6);
    await finishAction(my, 3100);
  }, [finishAction, say, setPose, spawnHearts]);

  const pet = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const my = ++actRef.current;
    if (timers.current.wander) window.clearTimeout(timers.current.wander);
    setPose("jump", "love");
    say(pickRandom(["അയ്യോ സ്നേഹം! ❤️", "എനിക്ക് നിങ്ങളെ ഇഷ്ടമാണ്! 🥰", "ഹി ഹി, നന്ദി! 💖"]));
    spawnHearts(9);
    await finishAction(my, 2000);
  }, [finishAction, say, setPose, spawnHearts]);

  const dizzyLand = useCallback(async () => {
    busyRef.current = true;
    const my = ++actRef.current;
    setPose("dizzy", "dizzy");
    say("അയ്യോ… തല കറങ്ങുന്നു 😵‍💫", 2600);
    await wait(2200);
    if (my !== actRef.current) return;
    setPose("jump", "happy");
    say("കുഴപ്പമില്ല! ഞാൻ strong ആണ് 💪😄", 2400);
    spawnHearts(4);
    await finishAction(my, 1700);
  }, [finishAction, say, setPose, spawnHearts]);

  const throwFly = useCallback(
    (vx: number) => {
      let vy = -(7 + Math.min(9, Math.abs(vx) * 0.55));
      let vxv = Math.max(-17, Math.min(17, vx * 1.15 || pos.current.dir * 7));
      setPose("drag", "wow");
      const step = () => {
        vy += 0.62;
        pos.current.x += vxv;
        pos.current.yOff -= vy;
        if (pos.current.x < 4) {
          pos.current.x = 4;
          vxv *= -0.55;
          pos.current.dir = 1;
        }
        if (pos.current.x > maxX()) {
          pos.current.x = maxX();
          vxv *= -0.55;
          pos.current.dir = -1;
        }
        if (pos.current.yOff <= 0) {
          pos.current.yOff = 0;
          render();
          void dizzyLand();
          return;
        }
        render();
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    [dizzyLand, maxX, render, setPose]
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (panelOpen) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = {
      sx: e.clientX,
      sy: e.clientY,
      x0: pos.current.x,
      y0: pos.current.yOff,
      moved: false,
      vx: 0,
      lastX: e.clientX,
      lastT: performance.now(),
      oyaw: orbitRef.current.yaw,
    };
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => {
      if (dragRef.current && !dragRef.current.moved) {
        dragRef.current = null;
        void pet();
      }
    }, 650);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    /* 3D avatar: dragging rotates them 360° instead of throwing. */
    if (is3DCharacter(characterRef.current)) {
      const dx = e.clientX - drag.sx;
      if (Math.abs(dx) > 6) {
        if (!drag.moved) {
          drag.moved = true;
          if (pressTimer.current) window.clearTimeout(pressTimer.current);
          // Hold still while being rotated — no wandering off mid-drag.
          if (timers.current.wander) window.clearTimeout(timers.current.wander);
          say("തിരിക്കൂ! 🔄 360° കാണാം!", 1500);
        }
        orbitRef.current.dragging = true;
        orbitRef.current.yaw = drag.oyaw + dx * 0.022;
      }
      return;
    }
    if (motionOffRef.current) return;
    const zoom = screenFitZoom() || 1;
    const dx = (e.clientX - drag.sx) / zoom;
    const dy = (e.clientY - drag.sy) / zoom;
    if (Math.abs(dx) + Math.abs(dy) > 9) {
      if (!drag.moved) {
        drag.moved = true;
        if (pressTimer.current) window.clearTimeout(pressTimer.current);
        busyRef.current = true;
        actRef.current++;
        if (timers.current.wander) window.clearTimeout(timers.current.wander);
        setPose("drag", "wow");
        say("അയ്യോ! എന്നെ വിടൂ! 😲", 1600);
      }
      const now = performance.now();
      drag.vx = ((e.clientX - drag.lastX) / zoom / Math.max(1, now - drag.lastT)) * 16;
      drag.lastX = e.clientX;
      drag.lastT = now;
      pos.current.x = Math.min(maxX(), Math.max(4, drag.x0 + dx));
      pos.current.yOff = Math.max(
        0,
        Math.min(document.documentElement.clientHeight - 200, drag.y0 - dy)
      );
      pos.current.dir = dx >= 0 ? 1 : -1;
      render();
    }
  };

  const onPointerUp = () => {
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    const drag = dragRef.current;
    if (!drag) return;
    const wasDrag = drag.moved;
    const vx = drag.vx;
    dragRef.current = null;
    if (is3DCharacter(characterRef.current) && wasDrag) {
      orbitRef.current.dragging = false; // eases back to front
      schedule();
      return;
    }
    if (wasDrag) {
      throwFly(vx);
      return;
    }
    const now = performance.now();
    pokeTimes.current = pokeTimes.current.filter((t) => now - t < 2600);
    pokeTimes.current.push(now);
    if (pokeTimes.current.length >= 4) {
      pokeTimes.current = [];
      void cryThenForgive();
      return;
    }
    if (now - lastTap.current < 340) {
      lastTap.current = 0;
      void dance();
      return;
    }
    lastTap.current = now;
    window.setTimeout(() => {
      if (lastTap.current === now && !busyRef.current) void giggleRun();
    }, 360);
  };

  const hideForNow = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const my = ++actRef.current;
    if (timers.current.wander) window.clearTimeout(timers.current.wander);
    setPanelOpen(false);
    say("ഞാൻ ഒളിക്കട്ടെ! 🙈", 1800);
    if (!motionOffRef.current) await exitTo(randomSide(), 760);
    if (my !== actRef.current) return;
    setHidden(true);
    busyRef.current = false;
    // She returns later, from a fresh random side, at a random time.
    window.setTimeout(async () => {
      if (busyRef.current || gameOpenRef.current || !optionsRef.current.enabled) return;
      busyRef.current = true;
      const my2 = ++actRef.current;
      say("ഞാൻ തിരിച്ചുവന്നു! 😊", 4200);
      if (motionOffRef.current) {
        pos.current.x = randomStopSpot(randomSide(), maxX());
        setHidden(false);
        render();
      } else {
        await enterFrom(randomSide(), 680);
      }
      if (my2 !== actRef.current) return;
      setPose("wave", "happy");
      await wait(1200);
      if (my2 !== actRef.current) return;
      setPose("idle", "normal");
      busyRef.current = false;
      schedule();
    }, 45000 + Math.random() * 75000);
  }, [enterFrom, exitTo, maxX, render, say, schedule, setPose]);

  /* ---------------- personal options panel ---------------- */
  const savePersonal = useCallback(
    (next: Omit<MascotPersonalPref, "character"> & { character?: MascotAreaChoice | null }) => {
      const { character, ...rest } = next;
      const merged: MascotPersonalPref = { ...(personal ?? {}), ...rest };
      if (character === null) delete merged.character;
      else if (character !== undefined) merged.character = character;
      setPersonal(merged);
      if (modeRef.current === "staff") {
        void saveUserPreference("mascotBuddy", merged, "own");
      } else {
        try {
          localStorage.setItem(PERSONAL_KEY, JSON.stringify(merged));
        } catch { /* ignore */ }
      }
    },
    [personal]
  );

  /* Admin master OFF: nobody sees her, no bring-back button. */
  if (!settings.enabled) return null;

  /* Personal OFF: tiny bring-back button only. */
  if (!options.enabled) {
    return (
      <button
        type="button"
        aria-label="തിരികെ കൊണ്ടുവരൂ"
        title="Mascot"
        onClick={() => savePersonal({ enabled: true })}
        style={{
          position: "fixed",
          left: 14,
          bottom: 14,
          zIndex: 85,
          width: 44,
          height: 44,
          borderRadius: "50%",
          border: "2px solid #e3d9f7",
          background: "#fff",
          fontSize: 20,
          cursor: "pointer",
          boxShadow: "0 8px 22px rgba(80,40,160,.25)",
        }}
        className="print:hidden"
        data-intro-hide="mascot"
      >
        🙏
      </button>
    );
  }

  return (
    <>
      <div
        ref={rootRef}
        className={styles.root}
        data-state={state}
        data-face={face}
        data-mode={mode}
        data-hidden={hidden ? "true" : "false"}
        data-motion={motionOff ? "off" : "on"}
        data-mascot-character={character}
        data-intro-hide="mascot"
        aria-hidden={hidden}
      >
        <div ref={bubbleRef} className={`${styles.bubble} ${bubbleShow ? styles.show : ""}`} role="status">
          {bubbleText}
        </div>
        <div className={styles.hearts} aria-hidden="true">
          {hearts.map((h) => (
            <span
              key={h.id}
              className={styles.heart}
              style={
                {
                  left: `${h.left}%`,
                  top: `${h.top}%`,
                  animationDelay: `${h.delay}s`,
                  "--dx": `${h.dx}px`,
                  "--rot": `${h.rot}deg`,
                } as React.CSSProperties
              }
            >
              {h.icon}
            </span>
          ))}
          {zzzs.map((id, i) => (
            <span
              key={id}
              className={styles.zzz}
              style={{ left: `${62 + i * 4}%`, top: `${6 - i * 3}%`, fontSize: 15 + i * 6, animationDelay: `${i * 0.7}s` }}
            >
              Z
            </span>
          ))}
        </div>

        {!hidden ? (
          <div className={styles.controls}>
            {mode === "customer" ? (
              <button
                type="button"
                className={styles.ctrlBtn}
                title="കളിക്കാം"
                aria-label="കളിക്കാം"
                onClick={() => {
                  setPanelOpen(false);
                  setGameOpen(true);
                }}
              >
                🎮
              </button>
            ) : null}
            <button
              type="button"
              className={styles.ctrlBtn}
              title="Mascot settings"
              aria-label="Mascot settings"
              onClick={() => setPanelOpen((v) => !v)}
            >
              ⚙️
            </button>
            <button
              type="button"
              className={styles.ctrlBtn}
              title="ഇപ്പോൾ ഒളിക്കൂ (കുറച്ച് കഴിഞ്ഞ് വരും)"
              aria-label="ഇപ്പോൾ ഒളിക്കൂ"
              onClick={() => void hideForNow()}
            >
              ×
            </button>
          </div>
        ) : null}

        {panelOpen && !hidden ? (
          <div className={styles.panel} role="dialog" aria-label="Mascot settings">
            <h3>⚙️ Mascot Settings</h3>
            <div className={styles.panelRow}>
              <span>Mascot വരണോ?</span>
              <label className={styles.switch}>
                <input
                  type="checkbox"
                  checked={options.enabled}
                  onChange={(e) => savePersonal({ enabled: e.target.checked })}
                />
                <i />
              </label>
            </div>
            <div className={styles.panelRow}>
              <span>വലിപ്പം</span>
              <select
                value={options.size}
                onChange={(e) => savePersonal({ size: e.target.value as MascotSize })}
              >
                <option value="small">ചെറുത്</option>
                <option value="normal">സാധാരണം</option>
                <option value="large">വലുത്</option>
              </select>
            </div>
            <div className={styles.panelRow}>
              <span>വരവ്</span>
              <select
                value={options.frequency}
                onChange={(e) => savePersonal({ frequency: e.target.value as MascotFrequency })}
              >
                <option value="low">കുറവ്</option>
                <option value="normal">സാധാരണം</option>
                <option value="high">കൂടുതൽ</option>
              </select>
            </div>
            <div className={styles.panelRow}>
              <span>🎭 Character</span>
              <select
                aria-label="Character തിരഞ്ഞെടുക്കൂ"
                value={personal?.character ?? ""}
                onChange={(e) => {
                  const value = e.target.value;
                  if (!value) {
                    savePersonal({ character: null });
                    const choice = resolvePersonalCharacter(
                      settings,
                      { ...(personal ?? {}), character: undefined },
                      mode === "customer" ? "customer" : "staff"
                    );
                    applyCharacter(
                      choice === "mixed" ? nextRotationCharacter(characterRef.current) : choice,
                      true
                    );
                    return;
                  }
                  const choice = value as MascotAreaChoice;
                  savePersonal({ character: choice });
                  applyCharacter(
                    choice === "mixed" ? nextRotationCharacter(characterRef.current) : choice,
                    true
                  );
                }}
              >
                <option value="">Admin default</option>
                <option value="mixed">🔀 Mixed / Auto (മാറിക്കൊണ്ടിരിക്കും)</option>
                {MASCOT_CHARACTER_IDS.map((id) => (
                  <option key={id} value={id}>
                    {MASCOT_CHARACTERS[id].label}
                  </option>
                ))}
              </select>
            </div>
            {mode === "staff" ? (
              <div className={styles.panelRow}>
                <span>🧠 Smart comments</span>
                <label className={styles.switch}>
                  <input
                    type="checkbox"
                    checked={options.smartComments}
                    onChange={(e) => savePersonal({ smartComments: e.target.checked })}
                  />
                  <i />
                </label>
              </div>
            ) : null}
            {mode === "staff" ? (
              <div className={styles.panelRow}>
                <span>💧 വെള്ളം ഓർമ്മ</span>
                <select
                  value={options.waterInterval}
                  onChange={(e) =>
                    savePersonal({ waterInterval: Number(e.target.value) as MascotWaterInterval })
                  }
                >
                  <option value={30}>30 മിനിറ്റ്</option>
                  <option value={60}>1 മണിക്കൂർ</option>
                  <option value={0}>Off</option>
                </select>
              </div>
            ) : null}
            <button
              type="button"
              className={styles.panelGameBtn}
              onClick={() => {
                setPanelOpen(false);
                setGameOpen(true);
              }}
            >
              🎮 കളിക്കാം
            </button>
            <p className={styles.panelNote}>
              {mode === "staff"
                ? "ഈ മാറ്റങ്ങൾ നിങ്ങളുടെ login-ന് മാത്രം."
                : "ഈ മാറ്റങ്ങൾ ഈ phone/computer-ന് മാത്രം."}
            </p>
          </div>
        ) : null}

        <div ref={flipRef} className={styles.flip}>
          <div
            className={`${styles.bodyAnim} ${pop ? styles.pop : ""}`}
            title="Click / drag ചെയ്ത് നോക്കൂ"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
              dragRef.current = null;
            }}
          >
            <MascotCharacter
              character={character}
              mode={mode}
              state={state}
              face={face}
              active={!hidden}
              motionOff={motionOff}
              orbitRef={orbitRef}
            />
          </div>
        </div>
        <div className={styles.shadow} />
      </div>

      {gameOpen ? (
        <MascotGame
          character={character}
          onClose={() => {
            setGameOpen(false);
            schedule();
          }}
          onFinish={(score) => {
            if (!busyRef.current) {
              setPose("dance", "happy");
              say(`കളി കഴിഞ്ഞു! Score ${score} ⭐`, 3200);
              spawnHearts(5);
              window.setTimeout(() => {
                if (!busyRef.current) setPose("idle", "normal");
              }, 3200);
            }
          }}
        />
      ) : null}
    </>
  );
}
