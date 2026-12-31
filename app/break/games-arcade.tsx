"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Controls, Hint, Overlay, StatPill, StatRow, btnBlue, btnGhost,
  fmtTime, pick, randInt, shuffle, useBest,
} from "./shared";

type Status = "idle" | "playing" | "paused" | "over";

/* ============================ SNAKE ============================ */

const SN = 20; // grid cells
const SC = 20; // px per cell (canvas 400x400)

export function SnakeGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const snake = useRef<{ x: number; y: number }[]>([{ x: 10, y: 10 }]);
  const dir = useRef({ x: 1, y: 0 });
  const pending = useRef({ x: 1, y: 0 });
  const food = useRef({ x: 15, y: 10 });
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [score, setScore] = useState(0);
  const [speed, setSpeed] = useState(160);
  const { best, save } = useBest("snake");

  const placeFood = useCallback(() => {
    let f = { x: randInt(0, SN - 1), y: randInt(0, SN - 1) };
    while (snake.current.some((s) => s.x === f.x && s.y === f.y)) {
      f = { x: randInt(0, SN - 1), y: randInt(0, SN - 1) };
    }
    food.current = f;
  }, []);

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#0b1226";
    ctx.fillRect(0, 0, SN * SC, SN * SC);
    ctx.fillStyle = "rgba(148,163,184,0.07)";
    for (let x = 0; x < SN; x++)
      for (let y = 0; y < SN; y++)
        if ((x + y) % 2 === 0) ctx.fillRect(x * SC, y * SC, SC, SC);
    ctx.font = "16px serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("🍎", food.current.x * SC + SC / 2, food.current.y * SC + SC / 2 + 1);
    snake.current.forEach((s, i) => {
      ctx.fillStyle = i === 0 ? "#4ade80" : `hsl(142 70% ${45 - Math.min(i, 20)}%)`;
      const pad = i === 0 ? 1 : 2;
      ctx.beginPath();
      ctx.roundRect(s.x * SC + pad, s.y * SC + pad, SC - pad * 2, SC - pad * 2, 5);
      ctx.fill();
      if (i === 0) {
        ctx.fillStyle = "#052e16";
        ctx.beginPath();
        ctx.arc(s.x * SC + 7, s.y * SC + 8, 2, 0, Math.PI * 2);
        ctx.arc(s.x * SC + 13, s.y * SC + 8, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }, []);

  const start = useCallback(() => {
    snake.current = [{ x: 10, y: 10 }, { x: 9, y: 10 }, { x: 8, y: 10 }];
    dir.current = { x: 1, y: 0 };
    pending.current = { x: 1, y: 0 };
    setScore(0);
    setSpeed(160);
    placeFood();
    setStatus("playing");
    requestAnimationFrame(draw);
  }, [draw, placeFood]);

  useEffect(() => { draw(); }, [draw]);

  useEffect(() => {
    if (status !== "playing") return;
    const id = window.setInterval(() => {
      dir.current = pending.current;
      const head = {
        x: snake.current[0].x + dir.current.x,
        y: snake.current[0].y + dir.current.y,
      };
      const hitWall = head.x < 0 || head.y < 0 || head.x >= SN || head.y >= SN;
      const hitSelf = snake.current.some((s) => s.x === head.x && s.y === head.y);
      if (hitWall || hitSelf) {
        setStatus("over");
        setScore((s) => { save(s); return s; });
        return;
      }
      snake.current.unshift(head);
      if (head.x === food.current.x && head.y === food.current.y) {
        setScore((s) => {
          const ns = s + 10;
          setSpeed(Math.max(70, 160 - Math.floor(ns / 50) * 12));
          return ns;
        });
        placeFood();
      } else {
        snake.current.pop();
      }
      draw();
    }, speed);
    return () => window.clearInterval(id);
  }, [status, speed, draw, placeFood, save]);

  const turn = useCallback((x: number, y: number) => {
    if (dir.current.x === -x && dir.current.y === -y) return; // no reverse
    pending.current = { x, y };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const map: Record<string, [number, number]> = {
        arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
        arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
      };
      if (map[k] && status === "playing") {
        e.preventDefault();
        turn(map[k][0], map[k][1]);
      } else if (k === " " || k === "p") {
        if (status === "playing") { e.preventDefault(); setStatus("paused"); }
        else if (status === "paused") { e.preventDefault(); setStatus("playing"); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [status, turn]);

  const dpad = (label: string, x: number, y: number, cls: string) => (
    <button
      type="button" aria-label={`Move ${label}`}
      onPointerDown={(e) => { e.preventDefault(); turn(x, y); }}
      className={`flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-600 bg-slate-800 text-2xl text-white active:bg-blue-600 ${cls}`}
    >
      {label}
    </button>
  );

  return (
    <div>
      <StatRow>
        <StatPill label="Score" value={score} />
        <StatPill label="Best" value={best ?? "—"} />
        <StatPill label="Length" value={snake.current.length} />
      </StatRow>
      <div className="relative mx-auto w-fit max-w-full">
        <canvas
          ref={canvasRef} width={SN * SC} height={SN * SC}
          className="ace-canvas-square max-w-full rounded-2xl border border-slate-700 touch-none"
          onTouchStart={(e) => {
            touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          }}
          onTouchEnd={(e) => {
            if (!touch.current) return;
            const dx = e.changedTouches[0].clientX - touch.current.x;
            const dy = e.changedTouches[0].clientY - touch.current.y;
            if (Math.max(Math.abs(dx), Math.abs(dy)) > 24) {
              if (Math.abs(dx) > Math.abs(dy)) turn(dx > 0 ? 1 : -1, 0);
              else turn(0, dy > 0 ? 1 : -1);
            }
            touch.current = null;
          }}
        />
        {status === "idle" && (
          <Overlay title="🐍 Snake" sub="Eat the apples, grow longer, don't hit the walls or yourself. It speeds up as you score!" btn="▶ Start" onClick={start} />
        )}
        {status === "paused" && (
          <Overlay title="⏸ Paused" btn="▶ Resume" onClick={() => setStatus("playing")} />
        )}
        {status === "over" && (
          <Overlay title="💥 Game Over" sub={`Score ${score}${best !== null && score >= best && score > 0 ? " — new best! 🏆" : ""}`} btn="↻ Play Again" onClick={start} />
        )}
      </div>
      <Controls>
        {status === "playing" ? (
          <button type="button" className={btnGhost} onClick={() => setStatus("paused")}>⏸ Pause</button>
        ) : status === "paused" ? (
          <button type="button" className={btnBlue} onClick={() => setStatus("playing")}>▶ Resume</button>
        ) : (
          <button type="button" className={btnBlue} onClick={start}>{status === "over" ? "↻ Play Again" : "▶ Start"}</button>
        )}
      </Controls>
      <div className="mx-auto mt-4 grid w-fit grid-cols-3 gap-2 sm:hidden">
        <span />{dpad("⬆", 0, -1, "")}<span />
        {dpad("⬅", -1, 0, "")}{dpad("⬇", 0, 1, "")}{dpad("➡", 1, 0, "")}
      </div>
      <Hint>Arrow keys / WASD / swipe on the board / D-pad · Space = pause</Hint>
    </div>
  );
}

/* ========================= MEMORY MATCH ========================= */

const MEM_EMOJI = ["🍎", "🚀", "🐘", "🌴", "🎸", "⚽", "🦋", "🍌"];

export function MemoryGame() {
  const [deck, setDeck] = useState<{ emoji: string; matched: boolean }[]>([]);
  const [flipped, setFlipped] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const lock = useRef(false);
  const { best, save } = useBest("memory", "low");

  const start = useCallback(() => {
    setDeck(shuffle([...MEM_EMOJI, ...MEM_EMOJI]).map((emoji) => ({ emoji, matched: false })));
    setFlipped([]);
    setMoves(0);
    setSeconds(0);
    lock.current = false;
    setStatus("playing");
  }, []);

  useEffect(() => {
    if (status !== "playing") return;
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [status]);

  const flip = (i: number) => {
    if (status !== "playing" || lock.current) return;
    if (deck[i].matched || flipped.includes(i)) return;
    const nf = [...flipped, i];
    setFlipped(nf);
    if (nf.length < 2) return;
    const nm = moves + 1;
    setMoves(nm);
    const [a, b] = nf;
    if (deck[a].emoji === deck[b].emoji) {
      const nd = deck.map((c, idx) => (idx === a || idx === b ? { ...c, matched: true } : c));
      setDeck(nd);
      setFlipped([]);
      if (nd.every((c) => c.matched)) {
        setStatus("over");
        save(nm);
      }
    } else {
      lock.current = true;
      window.setTimeout(() => {
        setFlipped([]);
        lock.current = false;
      }, 750);
    }
  };

  const pairs = deck.filter((c) => c.matched).length / 2;

  return (
    <div>
      <StatRow>
        <StatPill label="Moves" value={moves} />
        <StatPill label="Time" value={fmtTime(seconds)} />
        <StatPill label="Pairs" value={`${pairs}/8`} />
        <StatPill label="Best" value={best !== null ? `${best} moves` : "—"} />
      </StatRow>
      <div className="relative mx-auto w-fit max-w-full">
        <div className="grid grid-cols-4 gap-2.5 rounded-2xl border border-slate-700 bg-slate-900/60 p-3 sm:gap-3 sm:p-4">
          {(deck.length ? deck : Array.from({ length: 16 }, () => ({ emoji: "❓", matched: false }))).map((card, i) => {
            const open = card.matched || flipped.includes(i);
            return (
              <button
                key={i} type="button" onClick={() => flip(i)}
                aria-label={open ? card.emoji : "Hidden card"}
                className={`flex h-16 w-16 items-center justify-center rounded-xl text-3xl transition-all duration-300 sm:h-20 sm:w-20 sm:text-4xl ${
                  card.matched
                    ? "bg-emerald-600/30 ring-2 ring-emerald-400"
                    : open
                      ? "bg-slate-100"
                      : "bg-gradient-to-br from-blue-600 to-violet-600 hover:brightness-125 active:scale-95"
                }`}
              >
                {open ? card.emoji : "✦"}
              </button>
            );
          })}
        </div>
        {status === "idle" && (
          <Overlay title="🃏 Memory Match" sub="Flip two cards at a time and find all 8 pairs in as few moves as you can." btn="▶ Start" onClick={start} />
        )}
        {status === "over" && (
          <Overlay title="🎉 You Win!" sub={`All 8 pairs in ${moves} moves · ${fmtTime(seconds)}${best !== null && moves <= best ? " — best yet! 🏆" : ""}`} btn="↻ Play Again" onClick={start} />
        )}
      </div>
      <Controls>
        <button type="button" className={status === "playing" ? btnGhost : btnBlue} onClick={start}>
          {status === "idle" ? "▶ Start" : "↻ New Game"}
        </button>
      </Controls>
    </div>
  );
}

/* ========================= TAP THE TARGET ========================= */

export function TapTargetGame() {
  const [status, setStatus] = useState<Status>("idle");
  const [score, setScore] = useState(0);
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [timeLeft, setTimeLeft] = useState(30);
  const [target, setTarget] = useState<{ x: number; y: number; red: boolean; id: number } | null>(null);
  const respawn = useRef<number | undefined>(undefined);
  const { best, save } = useBest("tap-target");

  const spawn = useCallback(() => {
    window.clearTimeout(respawn.current);
    setTarget({
      x: randInt(6, 86), y: randInt(8, 82),
      red: Math.random() < 0.25, id: Date.now() + Math.random(),
    });
    respawn.current = window.setTimeout(spawn, 950);
  }, []);

  const start = useCallback(() => {
    setScore(0); setHits(0); setMisses(0); setTimeLeft(30);
    setStatus("playing");
    spawn();
  }, [spawn]);

  useEffect(() => {
    if (status !== "playing") return;
    const id = window.setInterval(() => {
      setTimeLeft((t) => {
        const nt = Math.round((t - 0.1) * 10) / 10;
        if (nt <= 0) {
          window.clearInterval(id);
          window.clearTimeout(respawn.current);
          setTarget(null);
          setStatus("over");
          setScore((s) => { save(s); return s; });
          return 0;
        }
        return nt;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [status, save]);

  useEffect(() => () => window.clearTimeout(respawn.current), []);

  const tap = () => {
    if (!target || status !== "playing") return;
    if (target.red) {
      setScore((s) => s - 15);
      setMisses((m) => m + 1);
    } else {
      setScore((s) => s + 10);
      setHits((h) => h + 1);
    }
    spawn();
  };

  return (
    <div>
      <StatRow>
        <StatPill label="Score" value={score} />
        <StatPill label="Best" value={best ?? "—"} />
        <StatPill label="Time" value={`${Math.ceil(timeLeft)}s`} />
        <StatPill label="Hits" value={hits} />
        <StatPill label="Red taps" value={misses} />
      </StatRow>
      <div className="mx-auto mb-3 h-2.5 w-full max-w-xl overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-100 ${timeLeft <= 5 ? "bg-red-500" : "bg-orange-400"}`}
          style={{ width: `${(timeLeft / 30) * 100}%` }}
        />
      </div>
      <div className="relative mx-auto h-80 w-full max-w-xl overflow-hidden rounded-2xl border border-slate-700 bg-gradient-to-b from-slate-900 to-slate-800 sm:h-96">
        {target && status === "playing" && (
          <button
            key={target.id} type="button" onClick={tap}
            aria-label={target.red ? "Avoid — red target" : "Tap target"}
            className={`ace-pop absolute flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-3xl shadow-xl ring-4 active:scale-90 ${
              target.red
                ? "bg-red-600 ring-red-400/60"
                : "bg-orange-500 ring-orange-300/60"
            }`}
            style={{ left: `${target.x}%`, top: `${target.y}%` }}
          >
            {target.red ? "✕" : "🎯"}
          </button>
        )}
        {status === "idle" && (
          <Overlay title="🎯 Tap the Target" sub="30 seconds! Tap the orange targets for +10. Avoid the red ✕ — it costs −15." btn="▶ Start" onClick={start} />
        )}
        {status === "over" && (
          <Overlay title="⏰ Time Up!" sub={`Score ${score} · ${hits} hits · ${misses} red taps${best !== null && score >= best && score > 0 ? " — new best! 🏆" : ""}`} btn="↻ Play Again" onClick={start} />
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

/* ========================= FLAPPY FLIGHT ========================= */

const FW = 360, FH = 480, GAP = 132, PIPE_W = 64;

export function FlappyGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const birdY = useRef(FH / 2);
  const vy = useRef(0);
  const pipes = useRef<{ x: number; gapY: number; passed: boolean }[]>([]);
  const frame = useRef(0);
  const [status, setStatus] = useState<Status>("idle");
  const [score, setScore] = useState(0);
  const { best, save } = useBest("flappy");

  const draw = useCallback(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const sky = ctx.createLinearGradient(0, 0, 0, FH);
    sky.addColorStop(0, "#0c2a52");
    sky.addColorStop(1, "#155e75");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, FW, FH);
    ctx.font = "22px serif";
    ctx.fillText("☁️", 40, 60);
    ctx.fillText("☁️", 250, 110);
    ctx.fillText("☁️", 150, 40);
    for (const p of pipes.current) {
      ctx.fillStyle = "#16a34a";
      ctx.fillRect(p.x, 0, PIPE_W, p.gapY - GAP / 2);
      ctx.fillRect(p.x, p.gapY + GAP / 2, PIPE_W, FH - (p.gapY + GAP / 2));
      ctx.fillStyle = "#22c55e";
      ctx.fillRect(p.x - 3, p.gapY - GAP / 2 - 18, PIPE_W + 6, 18);
      ctx.fillRect(p.x - 3, p.gapY + GAP / 2, PIPE_W + 6, 18);
    }
    ctx.fillStyle = "#78350f";
    ctx.fillRect(0, FH - 24, FW, 24);
    ctx.fillStyle = "#65a30d";
    ctx.fillRect(0, FH - 24, FW, 6);
    ctx.save();
    ctx.translate(80, birdY.current);
    ctx.rotate(Math.max(-0.4, Math.min(0.9, vy.current / 14)));
    ctx.font = "34px serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("🐤", 0, 0);
    ctx.restore();
  }, []);

  const start = useCallback(() => {
    birdY.current = FH / 2;
    vy.current = -6;
    pipes.current = [{ x: FW + 60, gapY: randInt(140, FH - 180), passed: false }];
    frame.current = 0;
    setScore(0);
    setStatus("playing");
  }, []);

  useEffect(() => { draw(); }, [draw]);

  useEffect(() => {
    if (status !== "playing") return;
    let raf = 0;
    let lastPipe = 0;
    const step = () => {
      frame.current++;
      vy.current += 0.45;
      birdY.current += vy.current;
      for (const p of pipes.current) {
        p.x -= 2.6;
        if (!p.passed && p.x + PIPE_W < 80) {
          p.passed = true;
          setScore((s) => s + 1);
        }
      }
      pipes.current = pipes.current.filter((p) => p.x > -PIPE_W - 10);
      if (frame.current - lastPipe > 95) {
        lastPipe = frame.current;
        pipes.current.push({ x: FW + 20, gapY: randInt(140, FH - 180), passed: false });
      }
      const bx = 80, r = 15;
      let dead = birdY.current > FH - 24 - r || birdY.current < r;
      for (const p of pipes.current) {
        if (bx + r > p.x && bx - r < p.x + PIPE_W) {
          if (birdY.current - r < p.gapY - GAP / 2 || birdY.current + r > p.gapY + GAP / 2) dead = true;
        }
      }
      draw();
      if (dead) {
        setStatus("over");
        setScore((s) => { save(s); return s; });
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [status, draw, save]);

  const flap = useCallback(() => {
    if (status === "playing") vy.current = -8.2;
    else if (status === "idle") start();
  }, [status, start]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "ArrowUp") {
        e.preventDefault();
        flap();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flap]);

  return (
    <div>
      <StatRow>
        <StatPill label="Score" value={score} />
        <StatPill label="Best" value={best ?? "—"} />
      </StatRow>
      <div className="relative mx-auto w-fit max-w-full">
        <canvas
          ref={canvasRef} width={FW} height={FH}
          className="ace-canvas-tall max-w-full cursor-pointer touch-none rounded-2xl border border-slate-700"
          onPointerDown={(e) => { e.preventDefault(); flap(); }}
        />
        {status === "idle" && (
          <Overlay title="🐤 Flappy Flight" sub="Tap, click or press Space to flap. Fly through the gaps!" btn="▶ Start" onClick={start} />
        )}
        {status === "over" && (
          <Overlay title="💥 Crashed!" sub={`Score ${score}${best !== null && score >= best && score > 0 ? " — new best! 🏆" : ""}`} btn="↻ Play Again" onClick={start} />
        )}
      </div>
      <Controls>
        <button type="button" className={btnBlue} onClick={status === "playing" ? flap : start}>
          {status === "playing" ? "🪽 Flap" : status === "over" ? "↻ Play Again" : "▶ Start"}
        </button>
      </Controls>
      <Hint>Tap / click / Space / ↑ to flap</Hint>
    </div>
  );
}

/* ============================== 2048 ============================== */

type Grid = number[][];

const emptyGrid = (): Grid => Array.from({ length: 4 }, () => [0, 0, 0, 0]);

function spawnTile(g: Grid): Grid {
  const cells: [number, number][] = [];
  g.forEach((row, r) => row.forEach((v, c) => { if (v === 0) cells.push([r, c]); }));
  if (!cells.length) return g;
  const [r, c] = pick(cells);
  const ng = g.map((row) => [...row]);
  ng[r][c] = Math.random() < 0.9 ? 2 : 4;
  return ng;
}

function slideRow(row: number[]): { row: number[]; gained: number } {
  const nums = row.filter((v) => v !== 0);
  const out: number[] = [];
  let gained = 0;
  for (let i = 0; i < nums.length; i++) {
    if (nums[i] === nums[i + 1]) {
      out.push(nums[i] * 2);
      gained += nums[i] * 2;
      i++;
    } else out.push(nums[i]);
  }
  while (out.length < 4) out.push(0);
  return { row: out, gained };
}

function moveGrid(g: Grid, dir: "left" | "right" | "up" | "down"): { grid: Grid; gained: number; moved: boolean } {
  let work = g.map((r) => [...r]);
  const transpose = (m: Grid) => m[0].map((_, c) => m.map((r) => r[c]));
  if (dir === "up" || dir === "down") work = transpose(work);
  if (dir === "right" || dir === "down") work = work.map((r) => [...r].reverse());
  let gained = 0;
  work = work.map((r) => {
    const s = slideRow(r);
    gained += s.gained;
    return s.row;
  });
  if (dir === "right" || dir === "down") work = work.map((r) => [...r].reverse());
  if (dir === "up" || dir === "down") work = transpose(work);
  const moved = JSON.stringify(work) !== JSON.stringify(g);
  return { grid: work, gained, moved };
}

function canMove(g: Grid): boolean {
  return (["left", "right", "up", "down"] as const).some((d) => moveGrid(g, d).moved);
}

const TILE_COLORS: Record<number, string> = {
  2: "bg-slate-700 text-slate-100", 4: "bg-slate-600 text-white",
  8: "bg-orange-500 text-white", 16: "bg-orange-600 text-white",
  32: "bg-red-500 text-white", 64: "bg-red-600 text-white",
  128: "bg-amber-400 text-slate-900", 256: "bg-amber-500 text-slate-900",
  512: "bg-yellow-400 text-slate-900", 1024: "bg-yellow-300 text-slate-900",
  2048: "bg-emerald-400 text-slate-900",
};

export function Game2048() {
  const [grid, setGrid] = useState<Grid>(() => spawnTile(spawnTile(emptyGrid())));
  const [score, setScore] = useState(0);
  const [status, setStatus] = useState<Status>("playing");
  const [won, setWon] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const { best, save } = useBest("2048");

  const start = useCallback(() => {
    setGrid(spawnTile(spawnTile(emptyGrid())));
    setScore(0);
    setWon(false);
    setStatus("playing");
  }, []);

  const move = useCallback((dir: "left" | "right" | "up" | "down") => {
    if (status !== "playing") return;
    const { grid: ng, gained, moved } = moveGrid(grid, dir);
    if (!moved) return;
    const withTile = spawnTile(ng);
    setGrid(withTile);
    const ns = score + gained;
    setScore(ns);
    save(ns);
    if (!won && withTile.flat().includes(2048)) setWon(true);
    if (!canMove(withTile)) setStatus("over");
  }, [status, won, save, grid, score]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, "left" | "right" | "up" | "down"> = {
        arrowleft: "left", a: "left", arrowright: "right", d: "right",
        arrowup: "up", w: "up", arrowdown: "down", s: "down",
      };
      const d = map[e.key.toLowerCase()];
      if (d) { e.preventDefault(); move(d); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move]);

  return (
    <div>
      <StatRow>
        <StatPill label="Score" value={score} />
        <StatPill label="Best" value={best ?? "—"} />
        {won && <StatPill label="🏆" value="2048 reached!" />}
      </StatRow>
      <div className="relative mx-auto w-fit max-w-full">
        <div
          className="grid touch-none grid-cols-4 gap-2.5 rounded-2xl border border-slate-700 bg-slate-900/70 p-3 sm:gap-3 sm:p-4"
          onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
          onTouchEnd={(e) => {
            if (!touch.current) return;
            const dx = e.changedTouches[0].clientX - touch.current.x;
            const dy = e.changedTouches[0].clientY - touch.current.y;
            if (Math.max(Math.abs(dx), Math.abs(dy)) > 24) {
              move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
            }
            touch.current = null;
          }}
        >
          {grid.flatMap((row, r) =>
            row.map((v, c) => (
              <div
                key={`${r}-${c}`}
                className={`flex h-16 w-16 items-center justify-center rounded-xl font-black transition-all sm:h-20 sm:w-20 ${
                  v === 0 ? "bg-slate-800/80" : TILE_COLORS[v] ?? "bg-violet-500 text-white"
                } ${v >= 1024 ? "text-xl sm:text-2xl" : v >= 128 ? "text-2xl sm:text-3xl" : "text-3xl sm:text-4xl"}`}
              >
                {v || ""}
              </div>
            ))
          )}
        </div>
        {status === "over" && (
          <Overlay title="🧱 No Moves Left" sub={`Score ${score}${won ? " · You reached 2048! 🏆" : ""}`} btn="↻ Play Again" onClick={start} />
        )}
      </div>
      <Controls>
        <button type="button" className={btnBlue} onClick={start}>↻ New Game</button>
        <div className="flex gap-2">
          {(["⬅", "⬆", "⬇", "➡"] as const).map((a, i) => (
            <button
              key={a} type="button" aria-label={`Move ${a}`}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-600 bg-slate-800 text-lg text-white active:bg-blue-600"
              onClick={() => move((["left", "up", "down", "right"] as const)[i])}
            >
              {a}
            </button>
          ))}
        </div>
      </Controls>
      <Hint>Arrow keys / WASD / swipe — join equal tiles to reach 2048</Hint>
    </div>
  );
}

/* ========================= TYPING SPEED ========================= */

const SENTENCES = [
  "The quick brown fox jumps over the lazy dog near the river bank.",
  "Kerala is famous for its backwaters, coconut trees and green hills.",
  "Every morning the fishermen bring fresh fish to the harbour market.",
  "A good typist keeps fingers on the home row and looks at the screen.",
  "The monsoon rain filled the paddy fields and ponds across the village.",
  "Please bring your Aadhaar card and ration card for the application.",
  "Onam is celebrated with flower carpets, boat races and a grand feast.",
  "The library opens at nine in the morning and closes at five in the evening.",
  "She booked a train ticket from Malappuram to Thiruvananthapuram online.",
  "Practice a little every day and your typing speed will surely improve.",
  "The school children planted mango and jackfruit trees near the playground.",
  "Always check the details carefully before submitting any online form.",
];

export function TypingGame() {
  const [sentence, setSentence] = useState(() => pick(SENTENCES));
  const [input, setInput] = useState("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<{ wpm: number; acc: number; time: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { best, save } = useBest("typing");

  const reset = useCallback((next?: string) => {
    setSentence(next ?? pick(SENTENCES.filter((s) => s !== sentence)));
    setInput("");
    setStartedAt(null);
    setElapsed(0);
    setResult(null);
    window.setTimeout(() => inputRef.current?.focus(), 50);
  }, [sentence]);

  useEffect(() => {
    if (startedAt === null || result) return;
    const id = window.setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 200);
    return () => window.clearInterval(id);
  }, [startedAt, result]);

  const correct = input.split("").filter((ch, i) => ch === sentence[i]).length;
  const accuracy = input.length ? Math.round((correct / input.length) * 100) : 100;
  const liveWpm = elapsed > 2 ? Math.round(correct / 5 / (elapsed / 60)) : 0;

  const onChange = (v: string) => {
    if (result) return;
    if (startedAt === null && v.length > 0) setStartedAt(Date.now());
    const val = v.slice(0, sentence.length);
    setInput(val);
    if (val.length === sentence.length && startedAt !== null) {
      const time = (Date.now() - startedAt) / 1000;
      const corr = val.split("").filter((ch, i) => ch === sentence[i]).length;
      const wpm = Math.round(corr / 5 / (time / 60));
      setResult({ wpm, acc: Math.round((corr / val.length) * 100), time });
      setElapsed(time);
      save(wpm);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <StatRow>
        <StatPill label="WPM" value={result ? result.wpm : liveWpm} />
        <StatPill label="Accuracy" value={`${result ? result.acc : accuracy}%`} />
        <StatPill label="Time" value={`${elapsed.toFixed(1)}s`} />
        <StatPill label="Best" value={best !== null ? `${best} WPM` : "—"} />
      </StatRow>
      <div
        className="cursor-text rounded-2xl border border-slate-700 bg-slate-900/70 p-5 font-mono text-lg leading-relaxed sm:text-xl"
        onClick={() => inputRef.current?.focus()}
      >
        {sentence.split("").map((ch, i) => {
          let cls = "text-slate-500";
          if (i < input.length) cls = input[i] === ch ? "text-emerald-400" : "bg-red-500/30 text-red-300";
          if (i === input.length && !result) cls += " border-b-2 border-blue-400 animate-pulse";
          return <span key={i} className={cls}>{ch}</span>;
        })}
      </div>
      <input
        ref={inputRef} value={input} autoFocus
        onChange={(e) => onChange(e.target.value)}
        onPaste={(e) => e.preventDefault()}
        placeholder={startedAt === null ? "Start typing here…" : ""}
        className="mt-4 w-full rounded-xl border border-slate-600 bg-slate-800 px-4 py-3 font-mono text-white outline-none placeholder:text-slate-500 focus:border-blue-500"
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
      />
      {result && (
        <div className="ace-pop mt-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-center">
          <div className="text-2xl font-black text-emerald-300">
            {result.wpm} WPM · {result.acc}% accuracy · {result.time.toFixed(1)}s
          </div>
          <div className="mt-1 text-sm text-slate-300">
            {result.wpm >= 50 ? "Superb speed! 🏆" : result.wpm >= 35 ? "Great typing! 🎉" : result.wpm >= 20 ? "Good — keep practising! 💪" : "Nice start — practice makes perfect! 🌱"}
          </div>
        </div>
      )}
      <Controls>
        <button type="button" className={btnBlue} onClick={() => reset()}>
          {result ? "↻ New Sentence" : "🔀 Change Sentence"}
        </button>
        <button type="button" className={btnGhost} onClick={() => reset(sentence)}>↺ Restart</button>
      </Controls>
      <Hint>Timer starts on your first keystroke. Paste is disabled 😉</Hint>
    </div>
  );
}
