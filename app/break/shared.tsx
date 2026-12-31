"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const randInt = (min: number, max: number) =>
  min + Math.floor(Math.random() * (max - min + 1));

export const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

export const fmtTime = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Best score kept only in this computer's localStorage. */
export function useBest(key: string, mode: "high" | "low" = "high") {
  const [best, setBest] = useState<number | null>(null);
  useEffect(() => {
    try {
      const v = localStorage.getItem(`acebreak-best-${key}`);
      if (v !== null && !Number.isNaN(Number(v))) setBest(Number(v));
    } catch {
      /* storage unavailable */
    }
  }, [key]);
  const save = useCallback(
    (v: number) => {
      setBest((prev) => {
        const better =
          prev === null || (mode === "high" ? v > prev : v < prev);
        if (!better) return prev;
        try {
          localStorage.setItem(`acebreak-best-${key}`, String(v));
        } catch {
          /* ignore */
        }
        return v;
      });
    },
    [key, mode]
  );
  return { best, save };
}

export const btnBlue =
  "rounded-xl bg-blue-600 px-6 py-2.5 font-bold text-white shadow-lg shadow-blue-900/50 transition hover:bg-blue-500 active:scale-95 disabled:opacity-50";
export const btnGhost =
  "rounded-xl border border-slate-600 bg-slate-800/80 px-5 py-2.5 font-semibold text-slate-200 transition hover:bg-slate-700 active:scale-95 disabled:opacity-50";

export function StatPill({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-full border border-slate-700 bg-slate-800/90 px-4 py-1.5 text-sm text-slate-300">
      {label}{" "}
      <span className="font-extrabold tabular-nums text-white">{value}</span>
    </div>
  );
}

export function StatRow({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
      {children}
    </div>
  );
}

/** Start / game-over overlay placed inside a `relative` arena. */
export function Overlay({
  title,
  sub,
  btn,
  onClick,
}: {
  title: string;
  sub?: string;
  btn: string;
  onClick: () => void;
}) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-2xl bg-slate-950/75 p-4 text-center backdrop-blur-[2px]">
      <div className="ace-pop text-3xl font-black text-white">{title}</div>
      {sub && <div className="max-w-sm text-sm text-slate-300">{sub}</div>}
      <button type="button" onClick={onClick} className={btnBlue}>
        {btn}
      </button>
    </div>
  );
}

export function Controls({ children }: { children: ReactNode }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
      {children}
    </div>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-center text-xs text-slate-400">{children}</p>;
}
