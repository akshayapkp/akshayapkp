"use client";

import React, { useState, useEffect } from "react";
import { ArrowLeftRight, Ruler, Sparkles } from "lucide-react";
import { convertArea } from "./converterCore";

interface ConverterProps {
  onClose?: () => void;
  standalone?: boolean;
}

export default function LandAreaConverterTool({ standalone = true }: ConverterProps) {
  const [converterValue, setConverterValue] = useState("");
  const [fromUnit, setFromUnit] = useState("Square Meter");
  const [toUnit, setToUnit] = useState("Square Feet");
  const [copied, setCopied] = useState(false);
  const conversion = convertArea(converterValue, fromUnit, toUnit);
  const convertedValue = conversion.ok ? conversion.result : "";
  const error = conversion.ok ? "" : conversion.error;

  useEffect(() => { setCopied(false); }, [converterValue, fromUnit, toUnit]);

  return (
    <div className="h-full min-h-0 w-full overflow-y-auto bg-white dark:bg-slate-900">
      <div className="flex min-h-full w-full flex-col bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-br from-indigo-600 via-teal-600 to-amber-500 px-5 py-3.5 text-white shadow-lg sm:px-6 sm:py-4">
          <div className="flex items-center gap-3">
            <span className="premium-tilt flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20"><Ruler size={19}/></span>
            <div>
              <h3 className="flex items-center gap-1.5 text-xl font-black tracking-tight">Land Area Converter <Sparkles size={15} className="text-amber-200"/></h3>
              <p className="text-[11px] font-medium text-indigo-50/90">Convert between Square Meter, Square Feet, Cent, Are, Hectare and Acre.</p>
            </div>
          </div>
        </div>

        <div className="flex w-full flex-1 flex-col p-4 sm:p-5">
          <div className="grid w-full flex-1 grid-cols-1 gap-6 xl:grid-cols-2">
           <div className="flex flex-col justify-center gap-5 sm:gap-7">
            <div>
              <label className="mb-2 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">Enter Value</label>
              <input
                type="number"
                min="0"
                inputMode="decimal"
                aria-invalid={!!error}
                value={converterValue}
                onChange={(e) => setConverterValue(e.target.value)}
                placeholder="Enter value"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-lg font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
              />
              {error && <p role="alert" className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">{error}</p>}
            </div>

            <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_64px_1fr] md:gap-4">
              <div className="w-full">
                <label className="mb-2 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">From Unit</label>
                <select
                  value={fromUnit}
                  onChange={(e) => setFromUnit(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-base font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                >
                  <option>Square Meter</option>
                  <option>Square Feet</option>
                  <option>Cent</option>
                  <option>Are</option>
                  <option>Hectare</option>
                  <option>Acre</option>
                </select>
              </div>

              <div className="flex items-end justify-center pb-1">
                <button
                  type="button"
                  onClick={() => {
                    const oldFrom = fromUnit;
                    setFromUnit(toUnit);
                    setToUnit(oldFrom);
                  }}
                  className="premium-tilt flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-teal-600 text-white shadow-lg shadow-indigo-500/20 transition-all hover:-translate-y-0.5 hover:shadow-xl"
                  aria-label="Swap units"
                >
                  <ArrowLeftRight size={19} />
                </button>
              </div>

              <div className="w-full">
                <label className="mb-2 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-500">To Unit</label>
                <select
                  value={toUnit}
                  onChange={(e) => setToUnit(e.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-base font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                >
                  <option>Square Feet</option>
                  <option>Square Meter</option>
                  <option>Cent</option>
                  <option>Are</option>
                  <option>Hectare</option>
                  <option>Acre</option>
                </select>
              </div>
            </div>

           </div>
           <div className="flex flex-col gap-4 sm:gap-5">
            <div className="premium-tilt relative flex flex-1 flex-col justify-center overflow-hidden rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-teal-50 to-amber-50 p-5 dark:border-slate-700 dark:bg-slate-900 dark:bg-none text-center shadow-sm sm:p-6">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">Converted Result</p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
                <h2 className="break-all bg-gradient-to-r from-indigo-600 via-teal-600 to-amber-600 bg-clip-text text-4xl font-black tracking-tight text-transparent sm:text-6xl">{convertedValue || "0"}</h2>
                <button
                  type="button"
                  disabled={!convertedValue}
                  onClick={async () => {
                    if (!convertedValue) return;
                    try { await navigator.clipboard.writeText(convertedValue); setCopied(true); } catch { setCopied(false); }
                  }}
                  className="rounded-xl bg-gradient-to-r from-indigo-600 to-teal-600 px-3 py-2 text-xs font-black text-white shadow-md transition-all hover:-translate-y-0.5 hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {copied ? "Copied ✓" : "Copy"}
                </button>
              </div>
              <p className="mt-3 rounded-xl bg-white/70 px-3 py-2 text-sm font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                {converterValue || "0"} {fromUnit} = {convertedValue || "0"} {toUnit}
              </p>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setConverterValue("");
                  setCopied(false);
                  setFromUnit("Square Meter");
                  setToUnit("Square Feet");
                }}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 font-black text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-md"
              >
                Reset
              </button>
            </div>
           </div>
          </div>
        </div>
      </div>
    </div>
  );
}