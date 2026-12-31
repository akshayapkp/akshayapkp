"use client";

import { useEffect, useState, type ComponentType } from "react";
import {
  FlappyGame, Game2048, MemoryGame, SnakeGame, TapTargetGame, TypingGame,
} from "./games-arcade";
import {
  OddOneOutGame, SequenceGame, SpotGame, WhichNextGame,
} from "./games-brain";
import { HangmanGame, QuizGame, ScrambleGame } from "./games-quiz-words";

interface GameMeta {
  id: string;
  emoji: string;
  name: string;
  desc: string;
  bestKey: string;
  bestSuffix?: string;
  component: ComponentType;
}

interface Category {
  id: string;
  emoji: string;
  name: string;
  desc: string;
  gradient: string;
  ring: string;
  games: GameMeta[];
}

const CATEGORIES: Category[] = [
  {
    id: "games", emoji: "🎮", name: "Games", desc: "Quick arcade fun",
    gradient: "from-blue-600 to-cyan-500", ring: "hover:ring-blue-400",
    games: [
      { id: "snake", emoji: "🐍", name: "Snake", desc: "Eat apples, grow longer, don't crash", bestKey: "snake", component: SnakeGame },
      { id: "memory", emoji: "🃏", name: "Memory Match", desc: "Find all 8 emoji pairs", bestKey: "memory", bestSuffix: " moves", component: MemoryGame },
      { id: "tap-target", emoji: "🎯", name: "Tap the Target", desc: "30 seconds — orange yes, red no!", bestKey: "tap-target", component: TapTargetGame },
      { id: "flappy", emoji: "🐤", name: "Flappy Flight", desc: "Tap to flap through the pipes", bestKey: "flappy", component: FlappyGame },
      { id: "2048", emoji: "🔢", name: "2048", desc: "Slide and merge tiles to 2048", bestKey: "2048", component: Game2048 },
      { id: "typing", emoji: "⌨️", name: "Typing Speed", desc: "How fast can you type?", bestKey: "typing", bestSuffix: " WPM", component: TypingGame },
    ],
  },
  {
    id: "brain", emoji: "🧠", name: "Brain", desc: "Puzzles to sharpen the mind",
    gradient: "from-violet-600 to-fuchsia-500", ring: "hover:ring-violet-400",
    games: [
      { id: "sequence", emoji: "💡", name: "Sequence Memory", desc: "Repeat the growing pad pattern", bestKey: "sequence", component: SequenceGame },
      { id: "spot", emoji: "🔍", name: "Spot the Difference", desc: "One emoji is not like the others", bestKey: "spot-difference", component: SpotGame },
      { id: "which-next", emoji: "➡️", name: "Which Comes Next", desc: "10 number patterns to crack", bestKey: "which-next", bestSuffix: "/10", component: WhichNextGame },
      { id: "odd-one-out", emoji: "👀", name: "Odd One Out", desc: "Spot the odd emoji, beat the clock", bestKey: "odd-one-out", component: OddOneOutGame },
    ],
  },
  {
    id: "quiz", emoji: "❓", name: "Quiz", desc: "Malayalam general knowledge",
    gradient: "from-amber-500 to-orange-500", ring: "hover:ring-amber-400",
    games: [
      { id: "quiz-gk", emoji: "🇮🇳", name: "മലയാളം GK ക്വിസ്", desc: "കേരളവും ഇന്ത്യയും — 10 ചോദ്യങ്ങൾ", bestKey: "quiz-gk", bestSuffix: "/10", component: QuizGame },
    ],
  },
  {
    id: "words", emoji: "🔤", name: "Words", desc: "Word games with Malayalam hints",
    gradient: "from-emerald-600 to-teal-500", ring: "hover:ring-emerald-400",
    games: [
      { id: "scramble", emoji: "🔀", name: "Word Scramble", desc: "Unscramble words, meaning in Malayalam", bestKey: "word-scramble", component: ScrambleGame },
      { id: "hangman", emoji: "🪢", name: "Hangman", desc: "Guess the word before it's too late", bestKey: "hangman", bestSuffix: " streak", component: HangmanGame },
    ],
  },
];

type View =
  | { type: "home" }
  | { type: "category"; cat: Category }
  | { type: "game"; cat: Category; game: GameMeta };

export default function Break() {
  const [view, setView] = useState<View>({ type: "home" });
  const [bests, setBests] = useState<Record<string, string>>({});

  // Refresh best scores whenever we return to a listing.
  useEffect(() => {
    const map: Record<string, string> = {};
    for (const cat of CATEGORIES) {
      for (const g of cat.games) {
        try {
          const v = localStorage.getItem(`acebreak-best-${g.bestKey}`);
          if (v !== null) map[g.id] = v;
        } catch {
          /* storage unavailable */
        }
      }
    }
    setBests(map);
  }, [view]);

  const totalGames = CATEGORIES.reduce((n, c) => n + c.games.length, 0);

  return (
    <div className="h-full overflow-y-auto bg-gradient-to-b from-[#0a1128] via-[#0d1b3e] to-[#0a1128] px-4 py-4 text-white sm:px-8">
      <style>{`
        @keyframes ace-fade { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        @keyframes ace-pop { 0% { transform: scale(0.6); opacity: 0; } 60% { transform: scale(1.12); } 100% { transform: scale(1); opacity: 1; } }
        @keyframes ace-shake { 0%,100% { transform: translateX(0); } 25% { transform: translateX(-5px); } 75% { transform: translateX(5px); } }
        @keyframes ace-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
        .ace-fade { animation: ace-fade .45s ease both; }
        .ace-pop { animation: ace-pop .3s ease both; }
        .ace-shake { animation: ace-shake .35s ease both; }
        .ace-float { animation: ace-float 3s ease-in-out infinite; }
        .ace-canvas-square { width: min(400px, 100%, calc(100dvh - 330px)); height: auto; }
        .ace-canvas-tall { width: min(360px, 100%, calc((100dvh - 330px) * 0.75)); height: auto; }
      `}</style>

      <div className="mx-auto flex min-h-full w-full max-w-[1400px] flex-col">
        {view.type === "home" && (
          <div className="ace-fade flex flex-1 flex-col">
            <div className="text-center">
              <div className="flex items-center justify-center gap-3">
                <span className="ace-float text-5xl">☕</span>
                <h1 className="bg-gradient-to-r from-blue-300 via-cyan-200 to-violet-300 bg-clip-text text-5xl font-black tracking-tight text-transparent">
                  BREAK
                </h1>
              </div>
              <p className="mt-1 text-sm text-slate-300">
                Take a 2-minute break 🎮 · {totalGames} games · best scores saved on this computer
              </p>
            </div>

            <div className="mt-4 grid flex-1 auto-rows-fr gap-3 sm:grid-cols-2">
              {CATEGORIES.map((cat, i) => (
                <button
                  key={cat.id} type="button"
                  onClick={() => setView({ type: "category", cat })}
                  className={`ace-fade group flex flex-col rounded-3xl border border-slate-700/80 bg-slate-900/70 p-4 text-left shadow-xl transition hover:-translate-y-1 hover:bg-slate-800/80 hover:shadow-2xl hover:ring-2 ${cat.ring}`}
                  style={{ animationDelay: `${i * 90}ms` }}
                >
                  <div className="flex items-center gap-3">
                    <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-3xl shadow-lg ${cat.gradient}`}>
                      {cat.emoji}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-2xl font-black leading-tight">{cat.name}</span>
                      <span className="block text-sm text-slate-400">{cat.desc}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-slate-800 px-3 py-1 text-sm font-bold text-slate-300 ring-1 ring-slate-600">
                      {cat.id === "quiz" ? "10 questions" : `${cat.games.length} games`}
                    </span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {cat.games.map((g) => (
                      <span key={g.id} className="rounded-full bg-slate-800 px-3 py-1.5 text-sm text-slate-300 ring-1 ring-slate-700">
                        {g.emoji} {g.name}
                      </span>
                    ))}
                  </div>
                  <div className="mt-auto pt-3 font-bold text-blue-300 transition group-hover:translate-x-1">
                    Play →
                  </div>
                </button>
              ))}
            </div>

            <p className="mt-3 text-center text-xs text-slate-500">
              AKSHAYA POOKIPARAMB · Staff break zone — no scores leave this computer
            </p>
          </div>
        )}

        {view.type === "category" && (
          <div className="ace-fade">
            <button
              type="button" onClick={() => setView({ type: "home" })}
              className="rounded-xl border border-slate-600 bg-slate-800/80 px-4 py-2 font-semibold text-slate-200 transition hover:bg-slate-700 active:scale-95"
            >
              ← All Categories
            </button>
            <div className="mt-4 flex items-center gap-3">
              <span className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-3xl shadow-lg ${view.cat.gradient}`}>
                {view.cat.emoji}
              </span>
              <div>
                <h2 className="text-3xl font-black">{view.cat.name}</h2>
                <p className="text-slate-400">{view.cat.desc}</p>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {view.cat.games.map((game, i) => (
                <button
                  key={game.id} type="button"
                  onClick={() => setView({ type: "game", cat: view.cat, game })}
                  className={`ace-fade group rounded-3xl border border-slate-700/80 bg-slate-900/70 p-4 text-left shadow-lg transition hover:-translate-y-1 hover:bg-slate-800/80 hover:shadow-2xl hover:ring-2 ${view.cat.ring}`}
                  style={{ animationDelay: `${i * 70}ms` }}
                >
                  <div className="text-4xl transition group-hover:scale-110">{game.emoji}</div>
                  <div className="mt-2 text-xl font-black">{game.name}</div>
                  <div className="mt-1 text-sm text-slate-400">{game.desc}</div>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-bold text-amber-300 ring-1 ring-slate-600">
                      🏆 Best: {bests[game.id] !== undefined ? `${bests[game.id]}${game.bestSuffix ?? ""}` : "—"}
                    </span>
                    <span className="font-bold text-blue-300 transition group-hover:translate-x-1">Play →</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {view.type === "game" && (
          <div className="ace-fade">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setView({ type: "category", cat: view.cat })}
                className="rounded-xl border border-slate-600 bg-slate-800/80 px-4 py-2 font-semibold text-slate-200 transition hover:bg-slate-700 active:scale-95"
              >
                ← {view.cat.name}
              </button>
              <button
                type="button" onClick={() => setView({ type: "home" })}
                className="rounded-xl border border-slate-700 bg-slate-900/60 px-4 py-2 font-semibold text-slate-400 transition hover:bg-slate-800 active:scale-95"
              >
                ☕ Break
              </button>
              <h2 className="ml-1 text-2xl font-black sm:text-3xl">
                {view.game.emoji} {view.game.name}
              </h2>
            </div>
            <p className="mb-3 text-sm text-slate-400">{view.game.desc}</p>
            <view.game.component />
          </div>
        )}
      </div>
    </div>
  );
}
