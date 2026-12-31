"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Controls, Hint, Overlay, StatPill, StatRow, btnBlue, btnGhost,
  fmtTime, pick, randInt, shuffle, useBest,
} from "./shared";

type Status = "idle" | "playing" | "over";
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/* ======================= SEQUENCE MEMORY (Simon) ======================= */

const PADS = [
  { emoji: "🔴", on: "bg-red-400 ring-red-200", off: "bg-red-700/70" },
  { emoji: "🟡", on: "bg-yellow-300 ring-yellow-100", off: "bg-yellow-600/70" },
  { emoji: "🟢", on: "bg-green-400 ring-green-200", off: "bg-green-700/70" },
  { emoji: "🔵", on: "bg-blue-400 ring-blue-200", off: "bg-blue-700/70" },
];

export function SequenceGame() {
  const [status, setStatus] = useState<Status>("idle");
  const [phase, setPhase] = useState<"watch" | "input" | "done">("watch");
  const [active, setActive] = useState(-1);
  const [level, setLevel] = useState(0);
  const [score, setScore] = useState(0);
  const seq = useRef<number[]>([]);
  const inputIdx = useRef(0);
  const token = useRef(0);
  const { best, save } = useBest("sequence");

  const playSeq = useCallback(async (s: number[]) => {
    const tk = ++token.current;
    setPhase("watch");
    await sleep(600);
    for (const p of s) {
      if (token.current !== tk) return;
      setActive(p);
      await sleep(Math.max(260, 520 - s.length * 18));
      if (token.current !== tk) return;
      setActive(-1);
      await sleep(180);
    }
    if (token.current !== tk) return;
    inputIdx.current = 0;
    setPhase("input");
  }, []);

  const start = useCallback(() => {
    seq.current = [randInt(0, 3)];
    setLevel(1);
    setScore(0);
    setStatus("playing");
    void playSeq(seq.current);
  }, [playSeq]);

  useEffect(() => () => { token.current++; }, []);

  const press = async (i: number) => {
    if (status !== "playing" || phase !== "input") return;
    setActive(i);
    window.setTimeout(() => setActive(-1), 220);
    if (i !== seq.current[inputIdx.current]) {
      token.current++;
      setPhase("done");
      setStatus("over");
      save(score);
      return;
    }
    inputIdx.current++;
    if (inputIdx.current === seq.current.length) {
      const done = seq.current.length;
      setScore(done);
      setPhase("watch");
      await sleep(750);
      seq.current = [...seq.current, randInt(0, 3)];
      setLevel(seq.current.length);
      void playSeq(seq.current);
    }
  };

  return (
    <div>
      <StatRow>
        <StatPill label="Level" value={level || "—"} />
        <StatPill label="Score" value={score} />
        <StatPill label="Best" value={best ?? "—"} />
      </StatRow>
      <div className="mb-3 text-center text-sm font-semibold text-slate-300">
        {status === "playing"
          ? phase === "watch"
            ? "👀 Watch the sequence…"
            : `👆 Your turn — tap ${seq.current.length} pads in order`
          : " "}
      </div>
      <div className="relative mx-auto w-fit max-w-full">
        <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-700 bg-slate-900/60 p-4">
          {PADS.map((pad, i) => (
            <button
              key={i} type="button" onClick={() => void press(i)}
              aria-label={`Pad ${i + 1}`}
              className={`flex h-28 w-28 items-center justify-center rounded-3xl text-4xl transition-all duration-150 sm:h-32 sm:w-32 ${
                active === i ? `${pad.on} scale-105 ring-4` : `${pad.off} hover:brightness-125 active:scale-95`
              }`}
            >
              {pad.emoji}
            </button>
          ))}
        </div>
        {status === "idle" && (
          <Overlay title="🧠 Sequence Memory" sub="Watch the pads light up, then repeat the pattern. It grows by one every round!" btn="▶ Start" onClick={start} />
        )}
        {status === "over" && (
          <Overlay title="❌ Wrong Pad!" sub={`You reached level ${level} · Score ${score}${best !== null && score >= best && score > 0 ? " — new best! 🏆" : ""}`} btn="↻ Play Again" onClick={start} />
        )}
      </div>
      <Controls>
        <button type="button" className={status === "playing" ? btnGhost : btnBlue} onClick={start}>
          {status === "idle" ? "▶ Start" : "↻ Restart"}
        </button>
      </Controls>
    </div>
  );
}

/* ======================= SPOT THE DIFFERENCE ======================= */

const SPOT_PAIRS: [string, string][] = [
  ["🍎", "🍏"], ["🐶", "🐺"], ["🌸", "🌺"], ["🚗", "🚕"], ["⭐", "🌟"],
  ["🍌", "🍋"], ["🐱", "🦁"], ["⚽", "🏀"], ["🎈", "🎀"], ["🌻", "🌼"],
  ["🐸", "🐢"], ["🍇", "🫐"], ["🦋", "🐝"], ["🚲", "🛵"], ["🍓", "🍒"],
];

function makeScene(level: number) {
  const cols = Math.min(5 + Math.floor((level - 1) / 3), 7);
  const rows = 4;
  const [base, diff] = pick(SPOT_PAIRS);
  const flip = Math.random() < 0.5;
  const total = cols * rows;
  return {
    cols,
    cells: Array.from({ length: total }, () => (flip ? diff : base)),
    diffEmoji: flip ? base : diff,
    diffIdx: randInt(0, total - 1),
  };
}

export function SpotGame() {
  const [status, setStatus] = useState<Status>("idle");
  const [scene, setScene] = useState(() => makeScene(1));
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [timeLeft, setTimeLeft] = useState(60);
  const [wrongIdx, setWrongIdx] = useState(-1);
  const [foundIdx, setFoundIdx] = useState(-1);
  const lock = useRef(false);
  const { best, save } = useBest("spot-difference");

  const start = useCallback(() => {
    setScene(makeScene(1));
    setLevel(1); setScore(0); setLives(3); setTimeLeft(60);
    setWrongIdx(-1); setFoundIdx(-1); lock.current = false;
    setStatus("playing");
  }, []);

  useEffect(() => {
    if (status !== "playing") return;
    const id = window.setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          window.clearInterval(id);
          setStatus("over");
          setScore((s) => { save(s); return s; });
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [status, save]);

  const tap = (i: number) => {
    if (status !== "playing" || lock.current) return;
    if (i === scene.diffIdx) {
      lock.current = true;
      setFoundIdx(i);
      setScore((s) => s + 10 + level * 2);
      setTimeLeft((t) => Math.min(90, t + 5));
      window.setTimeout(() => {
        const nl = level + 1;
        setLevel(nl);
        setScene(makeScene(nl));
        setFoundIdx(-1);
        lock.current = false;
      }, 650);
    } else {
      setWrongIdx(i);
      window.setTimeout(() => setWrongIdx(-1), 450);
      const nl = lives - 1;
      setLives(nl);
      if (nl <= 0) {
        setStatus("over");
        save(score);
      }
    }
  };

  return (
    <div>
      <StatRow>
        <StatPill label="Score" value={score} />
        <StatPill label="Best" value={best ?? "—"} />
        <StatPill label="Level" value={level} />
        <StatPill label="Time" value={fmtTime(timeLeft)} />
        <StatPill label="Lives" value={"❤️".repeat(Math.max(lives, 0)) || "—"} />
      </StatRow>
      <div className="relative mx-auto w-fit max-w-full">
        <div
          className="grid gap-1.5 rounded-2xl border border-slate-700 bg-slate-900/60 p-3 sm:gap-2 sm:p-4"
          style={{ gridTemplateColumns: `repeat(${scene.cols}, minmax(0,1fr))` }}
        >
          {scene.cells.map((emoji, i) => (
            <button
              key={`${level}-${i}`} type="button" onClick={() => tap(i)}
              aria-label={`Cell ${i + 1}`}
              className={`flex h-12 w-12 items-center justify-center rounded-xl bg-slate-800 text-2xl transition hover:bg-slate-700 active:scale-90 sm:h-14 sm:w-14 sm:text-3xl ${
                wrongIdx === i ? "ace-shake bg-red-600/50" : ""
              } ${foundIdx === i ? "ace-pop bg-emerald-500/50 ring-2 ring-emerald-300" : ""}`}
            >
              {i === scene.diffIdx ? scene.diffEmoji : emoji}
            </button>
          ))}
        </div>
        {status === "idle" && (
          <Overlay title="🔍 Spot the Difference" sub="One emoji is different from all the others. Tap it! Correct = +5 seconds, wrong = lose a life." btn="▶ Start" onClick={start} />
        )}
        {status === "over" && (
          <Overlay title={lives <= 0 ? "💔 Out of Lives" : "⏰ Time Up!"} sub={`Score ${score} · reached level ${level}${best !== null && score >= best && score > 0 ? " — new best! 🏆" : ""}`} btn="↻ Play Again" onClick={start} />
        )}
      </div>
      <Controls>
        <button type="button" className={status === "playing" ? btnGhost : btnBlue} onClick={start}>
          {status === "idle" ? "▶ Start" : "↻ Restart"}
        </button>
      </Controls>
    </div>
  );
}

/* ======================= WHICH COMES NEXT ======================= */

interface PatternQ { seq: number[]; answer: number; rule: string }

function makePattern(): PatternQ {
  const type = randInt(0, 6);
  let seq: number[] = [];
  let answer = 0;
  let rule = "";
  if (type === 0) {
    const a = randInt(2, 20), d = randInt(2, 9);
    seq = Array.from({ length: 5 }, (_, i) => a + i * d);
    answer = a + 5 * d; rule = `Add ${d} each time`;
  } else if (type === 1) {
    const a = randInt(1, 4), r = pick([2, 3]);
    seq = Array.from({ length: 5 }, (_, i) => a * r ** i);
    answer = a * r ** 5; rule = `Multiply by ${r} each time`;
  } else if (type === 2) {
    const n = randInt(2, 6), off = pick([0, 1, -1, 2]);
    seq = Array.from({ length: 5 }, (_, i) => (n + i) ** 2 + off);
    answer = (n + 5) ** 2 + off; rule = "Square numbers" + (off ? ` ${off > 0 ? "+" : "−"} ${Math.abs(off)}` : "");
  } else if (type === 3) {
    const a = randInt(5, 30), up = randInt(4, 10), down = randInt(1, 3);
    seq = [a];
    for (let i = 1; i < 6; i++) seq.push(seq[i - 1] + (i % 2 === 1 ? up : -down));
    answer = seq[5]; seq = seq.slice(0, 5);
    rule = `Alternately +${up}, −${down}`;
  } else if (type === 4) {
    let a = randInt(1, 5), b = randInt(2, 7);
    seq = [a, b];
    for (let i = 2; i < 6; i++) { const c = a + b; seq.push(c); a = b; b = c; }
    answer = seq[5]; seq = seq.slice(0, 5);
    rule = "Each number is the sum of the previous two";
  } else if (type === 5) {
    const a = randInt(1, 6), add = randInt(1, 5);
    seq = [a];
    for (let i = 1; i < 6; i++) seq.push(seq[i - 1] * 2 + add);
    answer = seq[5]; seq = seq.slice(0, 5);
    rule = `Double and add ${add}`;
  } else {
    const n = randInt(1, 4);
    seq = Array.from({ length: 5 }, (_, i) => (n + i) ** 3);
    answer = (n + 5) ** 3; rule = "Cube numbers";
  }
  return { seq, answer, rule };
}

function patternOptions(answer: number): number[] {
  const opts = new Set<number>([answer]);
  const deltas = shuffle([1, -1, 2, -2, 3, -3, 5, -5, 10, -10, 4, -4]);
  for (const d of deltas) {
    if (opts.size >= 4) break;
    const v = answer + d * (answer > 100 ? 2 : 1);
    if (v > 0) opts.add(v);
  }
  while (opts.size < 4) opts.add(answer + opts.size * 7);
  return shuffle([...opts]);
}

export function WhichNextGame() {
  const [status, setStatus] = useState<Status>("idle");
  const [q, setQ] = useState<PatternQ | null>(null);
  const [options, setOptions] = useState<number[]>([]);
  const [qNum, setQNum] = useState(1);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const { best, save } = useBest("which-next");

  const nextQ = useCallback(() => {
    const nq = makePattern();
    setQ(nq);
    setOptions(patternOptions(nq.answer));
    setPicked(null);
  }, []);

  const start = useCallback(() => {
    setScore(0);
    setQNum(1);
    setStatus("playing");
    nextQ();
  }, [nextQ]);

  const choose = (v: number) => {
    if (!q || picked !== null || status !== "playing") return;
    setPicked(v);
    const ns = score + (v === q.answer ? 1 : 0);
    if (v === q.answer) setScore(ns);
    window.setTimeout(() => {
      if (qNum >= 10) {
        setStatus("over");
        save(ns);
      } else {
        setQNum(qNum + 1);
        nextQ();
      }
    }, 1300);
  };

  return (
    <div className="mx-auto max-w-2xl">
      <StatRow>
        <StatPill label="Question" value={`${Math.min(qNum, 10)}/10`} />
        <StatPill label="Score" value={score} />
        <StatPill label="Best" value={best !== null ? `${best}/10` : "—"} />
      </StatRow>
      <div className="relative rounded-2xl border border-slate-700 bg-slate-900/60 p-5 sm:p-8">
        {q && status !== "idle" ? (
          <>
            <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
              {q.seq.map((n, i) => (
                <span key={i} className="flex items-center gap-2 sm:gap-3">
                  <span className="flex h-14 min-w-14 items-center justify-center rounded-2xl bg-slate-800 px-2 text-xl font-black text-white ring-1 ring-slate-600 sm:h-16 sm:min-w-16 sm:text-2xl">
                    {n}
                  </span>
                  <span className="text-slate-500">→</span>
                </span>
              ))}
              <span className={`flex h-14 min-w-14 items-center justify-center rounded-2xl px-2 text-xl font-black sm:h-16 sm:min-w-16 sm:text-2xl ${
                picked === null ? "bg-blue-600/30 text-blue-300 ring-2 ring-blue-400" : "bg-emerald-500/30 text-emerald-300 ring-2 ring-emerald-400"
              }`}>
                {picked === null ? "?" : q.answer}
              </span>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3">
              {options.map((v) => {
                let cls = "border-slate-600 bg-slate-800 text-white hover:bg-slate-700";
                if (picked !== null && v === q.answer) cls = "border-emerald-400 bg-emerald-600 text-white";
                else if (picked === v) cls = "border-red-400 bg-red-600 text-white ace-shake";
                return (
                  <button
                    key={v} type="button" onClick={() => choose(v)}
                    className={`rounded-2xl border-2 py-4 text-2xl font-black transition active:scale-95 ${cls}`}
                  >
                    {v}
                  </button>
                );
              })}
            </div>
            {picked !== null && (
              <div className={`ace-pop mt-4 text-center font-bold ${picked === q.answer ? "text-emerald-300" : "text-red-300"}`}>
                {picked === q.answer ? "✅ Correct! " : `❌ Answer is ${q.answer}. `}
                <span className="font-normal text-slate-300">{q.rule}</span>
              </div>
            )}
          </>
        ) : (
          <div className="py-16 text-center text-5xl">🔢 ➜ ❓</div>
        )}
        {status === "idle" && (
          <Overlay title="🔢 Which Comes Next?" sub="10 number patterns. Find the rule and pick the next number!" btn="▶ Start" onClick={start} />
        )}
        {status === "over" && (
          <Overlay
            title={score >= 9 ? "🏆 Pattern Master!" : score >= 7 ? "🎉 Great Thinking!" : score >= 5 ? "👍 Good Try!" : "🌱 Keep Practising!"}
            sub={`You scored ${score}/10${best !== null && score >= best && score > 0 ? " — best yet!" : ""}`}
            btn="↻ Play Again" onClick={start}
          />
        )}
      </div>
      <Controls>
        <button type="button" className={status === "playing" ? btnGhost : btnBlue} onClick={start}>
          {status === "idle" ? "▶ Start" : "↻ Restart"}
        </button>
      </Controls>
    </div>
  );
}

/* ========================= ODD ONE OUT ========================= */

const ODD_PAIRS: [string, string][] = [
  ["😀", "😃"], ["🍎", "🍏"], ["🐶", "🐕"], ["🌸", "💮"], ["⭐", "🌟"],
  ["🚗", "🚙"], ["🍋", "🍊"], ["🐱", "🐈"], ["⚽", "🏐"], ["🌙", "🌛"],
  ["🍇", "🍒"], ["🦁", "🐯"], ["🚀", "✈️"], ["🎸", "🎻"], ["🌴", "🌲"],
];

function makeOdd(level: number) {
  const size = Math.min(3 + Math.floor((level - 1) / 2), 6);
  const [base, odd] = pick(ODD_PAIRS);
  const flip = Math.random() < 0.5;
  const total = size * size;
  return {
    size,
    base: flip ? odd : base,
    odd: flip ? base : odd,
    oddIdx: randInt(0, total - 1),
    total,
  };
}

export function OddOneOutGame() {
  const [status, setStatus] = useState<Status>("idle");
  const [scene, setScene] = useState(() => makeOdd(1));
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(45);
  const [wrongIdx, setWrongIdx] = useState(-1);
  const [foundIdx, setFoundIdx] = useState(-1);
  const lock = useRef(false);
  const { best, save } = useBest("odd-one-out");

  const start = useCallback(() => {
    setScene(makeOdd(1));
    setLevel(1); setScore(0); setTimeLeft(45);
    setWrongIdx(-1); setFoundIdx(-1); lock.current = false;
    setStatus("playing");
  }, []);

  useEffect(() => {
    if (status !== "playing") return;
    const id = window.setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          window.clearInterval(id);
          setStatus("over");
          setScore((s) => { save(s); return s; });
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [status, save]);

  const tap = (i: number) => {
    if (status !== "playing" || lock.current) return;
    if (i === scene.oddIdx) {
      lock.current = true;
      setFoundIdx(i);
      setScore((s) => s + 10 + level * 2);
      setTimeLeft((t) => Math.min(60, t + 4));
      window.setTimeout(() => {
        const nl = level + 1;
        setLevel(nl);
        setScene(makeOdd(nl));
        setFoundIdx(-1);
        lock.current = false;
      }, 550);
    } else {
      setWrongIdx(i);
      window.setTimeout(() => setWrongIdx(-1), 450);
      setTimeLeft((t) => Math.max(0, t - 3));
      setScore((s) => Math.max(0, s - 5));
    }
  };

  return (
    <div>
      <StatRow>
        <StatPill label="Score" value={score} />
        <StatPill label="Best" value={best ?? "—"} />
        <StatPill label="Level" value={level} />
        <StatPill label="Time" value={fmtTime(timeLeft)} />
      </StatRow>
      <div className="mx-auto mb-3 h-2.5 w-full max-w-md overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-500 ${timeLeft <= 10 ? "bg-red-500" : "bg-violet-400"}`}
          style={{ width: `${Math.min(100, (timeLeft / 45) * 100)}%` }}
        />
      </div>
      <div className="relative mx-auto w-fit max-w-full">
        <div
          className="grid gap-1.5 rounded-2xl border border-slate-700 bg-slate-900/60 p-3 sm:gap-2 sm:p-4"
          style={{ gridTemplateColumns: `repeat(${scene.size}, minmax(0,1fr))` }}
        >
          {Array.from({ length: scene.total }, (_, i) => (
            <button
              key={`${level}-${i}`} type="button" onClick={() => tap(i)}
              aria-label={`Cell ${i + 1}`}
              className={`flex h-12 w-12 items-center justify-center rounded-xl bg-slate-800 text-2xl transition hover:bg-slate-700 active:scale-90 sm:h-14 sm:w-14 sm:text-3xl ${
                wrongIdx === i ? "ace-shake bg-red-600/50" : ""
              } ${foundIdx === i ? "ace-pop bg-emerald-500/50 ring-2 ring-emerald-300" : ""}`}
            >
              {i === scene.oddIdx ? scene.odd : scene.base}
            </button>
          ))}
        </div>
        {status === "idle" && (
          <Overlay title="👀 Odd One Out" sub="One emoji doesn't belong. Tap it fast! Correct = +4 seconds, wrong = −3 seconds and −5 points. The grid grows as you level up." btn="▶ Start" onClick={start} />
        )}
        {status === "over" && (
          <Overlay title="⏰ Time Up!" sub={`Score ${score} · reached level ${level}${best !== null && score >= best && score > 0 ? " — new best! 🏆" : ""}`} btn="↻ Play Again" onClick={start} />
        )}
      </div>
      <Controls>
        <button type="button" className={status === "playing" ? btnGhost : btnBlue} onClick={start}>
          {status === "idle" ? "▶ Start" : "↻ Restart"}
        </button>
      </Controls>
      <Hint>Similar-looking emojis — look carefully!</Hint>
    </div>
  );
}
