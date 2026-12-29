"use client";

/* Percentage Calculator — true full-page tool (no popup/floating card).
   Per-institution formulas live in percentageFormulas.ts (researched
   from university/board regulations, 2026-12-29). */

import { useMemo, useState } from "react";
import { Award, Calculator, CheckCircle2, Copy, RotateCcw, Sparkles, Minus, Plus, Info } from "lucide-react";
import {
  INSTITUTION_NAMES,
  ruleFor,
  variantFor,
  cgpaToPercentage,
  marksToPercentage,
  gradePointsToPercentage,
  type PercentageMode,
} from "./percentageFormulas";

interface Props {
  onClose?: () => void;
  standalone?: boolean;
}

const GRADES = [
  { key: "Aplus", label: "A+", points: 9, color: "text-purple-600" },
  { key: "A", label: "A", points: 8, color: "text-indigo-600" },
  { key: "Bplus", label: "B+", points: 7, color: "text-teal-600" },
  { key: "B", label: "B", points: 6, color: "text-cyan-600" },
  { key: "Cplus", label: "C+", points: 5, color: "text-emerald-600" },
  { key: "C", label: "C", points: 4, color: "text-amber-600" },
  { key: "Dplus", label: "D+", points: 3, color: "text-orange-600" },
  { key: "D", label: "D", points: 2, color: "text-rose-600" },
  { key: "E", label: "E", points: 1, color: "text-red-600" },
] as const;

type GradeKey = (typeof GRADES)[number]["key"];
type Result = { percentage: number; detail: string; grade?: string };

const CONFIDENCE_LABEL: Record<string, string> = {
  official: "Official formula",
  common: "Commonly accepted — not an official rule",
  none: "No official formula — estimate only",
};

export default function SSLCCalculatorTool({ standalone = true }: Props) {
  const [institution, setInstitution] = useState<string>("Kerala SSLC");
  const [variantId, setVariantId] = useState<string>(ruleFor("Kerala SSLC").variants[0].id);
  const [mode, setMode] = useState<PercentageMode>("grades");
  const [grades, setGrades] = useState<Record<GradeKey, number>>({
    Aplus: 0, A: 0, Bplus: 0, B: 0, Cplus: 0, C: 0, Dplus: 0, D: 0, E: 0,
  });
  const [obtained, setObtained] = useState("");
  const [maximum, setMaximum] = useState("100");
  const [cgpa, setCgpa] = useState("");
  const [customMultiplier, setCustomMultiplier] = useState("10");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const rule = ruleFor(institution);
  const variant = variantFor(institution, variantId);
  const gradeMode = mode === "grades";

  const totalSubjects = useMemo(() => Object.values(grades).reduce((s, n) => s + n, 0), [grades]);
  const gradePoints = useMemo(
    () => GRADES.reduce((s, g) => s + grades[g.key] * g.points, 0),
    [grades],
  );

  const changeInstitution = (value: string) => {
    const r = ruleFor(value);
    setInstitution(value);
    setVariantId(r.variants[0].id);
    setMode(r.defaultMode);
    setResult(null);
    setError("");
  };

  const reset = () => {
    setGrades({ Aplus: 0, A: 0, Bplus: 0, B: 0, Cplus: 0, C: 0, Dplus: 0, D: 0, E: 0 });
    setObtained("");
    setMaximum("100");
    setCgpa("");
    setCustomMultiplier("10");
    setResult(null);
    setError("");
    setCopied(false);
  };

  const calculate = () => {
    setError("");
    setResult(null);
    if (mode === "grades") {
      if (totalSubjects !== 10) {
        setError("ദയവായി കൃത്യം 10 വിഷയങ്ങളുടെ ഗ്രേഡുകൾ നൽകുക.");
        return;
      }
      const percentage = gradePointsToPercentage(gradePoints, 10);
      const overall = percentage >= 90 ? "A+" : percentage >= 80 ? "A" : percentage >= 70 ? "B+" : percentage >= 60 ? "B" : percentage >= 50 ? "C+" : percentage >= 40 ? "C" : "D / E";
      setResult({
        percentage,
        detail: `Total Grade Points: ${gradePoints} / 90 · ${variant.formulaText} (estimate, no official %)`,
        grade: overall,
      });
      return;
    }
    if (mode === "marks") {
      const scored = Number(obtained);
      const total = Number(maximum);
      if (obtained.trim() === "" || maximum.trim() === "" || !Number.isFinite(scored) || !Number.isFinite(total) || total <= 0 || scored < 0 || scored > total) {
        setError("Enter valid marks. Obtained marks must be between 0 and the maximum marks.");
        return;
      }
      setResult({ percentage: marksToPercentage(scored, total), detail: `Marks: ${scored} / ${total}` });
      return;
    }
    const score = Number(cgpa);
    const custom = Number(customMultiplier);
    if (cgpa.trim() === "" || !Number.isFinite(score) || score < 0 || score > 10 ||
        (variant.id === "other-custom" && (!Number.isFinite(custom) || custom <= 0))) {
      setError("Enter a valid CGPA (0–10).");
      return;
    }
    const { percentage, clamped } = cgpaToPercentage(score, variant, custom);
    setResult({
      percentage,
      detail: `CGPA ${score} · ${variant.id === "other-custom" ? `Percentage = CGPA × ${custom}` : variant.formulaText}${clamped ? " (capped at 0–100)" : ""}`,
    });
  };

  const copyResult = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(
        `${institution} (${variant.label})\nPercentage: ${result.percentage}%\n${result.detail}${result.grade ? `\nOverall Grade: ${result.grade}` : ""}`,
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Could not copy the result. Please copy it manually.");
    }
  };

  const updateGrade = (key: GradeKey, delta: number) => {
    setGrades((p) => ({ ...p, [key]: Math.max(0, Math.min(10, p[key] + delta)) }));
    setResult(null);
    setError("");
  };

  const inputCls =
    "mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base font-bold text-slate-800 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
  const panelCls =
    "rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";

  return (
    <div className="h-full min-h-0 w-full overflow-y-auto bg-[var(--staff-background,#f7f3ff)] dark:bg-slate-950">
      <div className="flex w-full flex-col">
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/70 bg-white/95 px-4 py-4 backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/95 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-gradient-to-br from-indigo-500 via-teal-500 to-amber-500 p-2.5 text-white shadow-lg shadow-indigo-500/20">
              <Calculator size={20} />
            </div>
            <div>
              <h3 className="flex items-center gap-1.5 text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">
                Percentage Calculator <Sparkles size={15} className="text-amber-500" />
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">School Boards &amp; University Percentage Calculator — official formula per institution</p>
            </div>
          </div>
          <button onClick={reset} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <RotateCcw size={14} /> Reset
          </button>
        </div>

        <div className="grid w-full grid-cols-1 gap-4 p-4 sm:p-6 lg:grid-cols-12 lg:gap-6">
          <section className="space-y-4 lg:col-span-7">
            <div className="rounded-3xl border border-slate-200/80 bg-gradient-to-br from-indigo-50 via-teal-50 to-amber-50 p-5 shadow-sm dark:border-slate-700 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
              <label htmlFor="percentage-institution" className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">Select Board / University</label>
              <select
                id="percentage-institution"
                value={institution}
                onChange={(e) => changeInstitution(e.target.value)}
                className="w-full rounded-xl border border-white bg-white px-4 py-3 text-sm font-bold text-slate-800 shadow-sm outline-none focus:ring-4 focus:ring-indigo-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {INSTITUTION_NAMES.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>

              {rule.variants.length > 1 && (
                <div className="mt-3">
                  <label htmlFor="percentage-scheme" className="mb-2 block text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300">Scheme / Regulation</label>
                  <select
                    id="percentage-scheme"
                    value={variant.id}
                    onChange={(e) => { setVariantId(e.target.value); setResult(null); setError(""); }}
                    className="w-full rounded-xl border border-white bg-white px-4 py-3 text-sm font-bold text-slate-800 shadow-sm outline-none focus:ring-4 focus:ring-indigo-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {rule.variants.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                  </select>
                </div>
              )}

              {rule.defaultMode !== "grades" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => { setMode("marks"); setResult(null); setError(""); }} className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${mode === "marks" ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200" : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"}`}>Marks to Percentage</button>
                  <button type="button" onClick={() => { setMode("cgpa"); setResult(null); setError(""); }} className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${mode === "cgpa" ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200" : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"}`}>CGPA to Percentage</button>
                </div>
              )}

              <div className="mt-4 rounded-2xl border border-indigo-100 bg-white/90 p-4 dark:border-slate-700 dark:bg-slate-900">
                <p className="flex items-center gap-2 text-sm font-black text-indigo-700 dark:text-indigo-300">
                  <Info size={15} /> {mode === "marks" ? "Percentage = (Obtained ÷ Maximum) × 100" : variant.formulaText}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {mode === "marks" ? "Marks method" : CONFIDENCE_LABEL[variant.confidence]} · {variant.label}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{variant.note}</p>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">Source: {variant.source}</p>
              </div>
            </div>

            {gradeMode ? (
              <div className={panelCls}>
                <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">Enter Grade Count</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">A+ = 9 points through E = 1 point</p>
                  </div>
                  <div className={`rounded-xl px-3 py-2 text-sm font-black ${totalSubjects === 10 ? "bg-emerald-100 text-emerald-700" : "bg-indigo-100 text-indigo-700"}`}>{totalSubjects} / 10 Subjects</div>
                </div>
                <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-teal-500 to-amber-500 transition-all duration-300" style={{ width: `${Math.min(totalSubjects / 10, 1) * 100}%` }} />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {GRADES.map((grade) => (
                    <div key={grade.key} className="rounded-2xl border border-slate-200/80 bg-slate-50 p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md dark:border-slate-700 dark:bg-slate-800">
                      <div className="flex items-center justify-between gap-3">
                        <div><h5 className={`text-lg font-black ${grade.color}`}>{grade.label}</h5><p className="text-[11px] text-slate-500 dark:text-slate-400">{grade.points} Grade Points</p></div>
                        <div className="flex items-center gap-2">
                          <button type="button" aria-label={`Decrease ${grade.label}`} onClick={() => updateGrade(grade.key, -1)} className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300"><Minus size={15} /></button>
                          <span className="w-7 text-center text-lg font-black tabular-nums text-slate-800 dark:text-slate-100">{grades[grade.key]}</span>
                          <button type="button" aria-label={`Increase ${grade.label}`} onClick={() => updateGrade(grade.key, 1)} disabled={totalSubjects >= 10 || grades[grade.key] >= 10} className="flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-100 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900"><Plus size={15} /></button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Enter exactly 10 subjects. Maximum grade points: 90.</p>
              </div>
            ) : (
              <div className={panelCls}>
                <h4 className="mb-5 text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">{mode === "marks" ? "Enter Marks" : "Enter CGPA"}</h4>
                {mode === "marks" ? (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Obtained Marks<input type="number" min="0" step="any" value={obtained} onChange={(e) => { setObtained(e.target.value); setResult(null); }} placeholder="e.g. 425" className={inputCls} /></label>
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Maximum Marks<input type="number" min="1" step="any" value={maximum} onChange={(e) => { setMaximum(e.target.value); setResult(null); }} placeholder="e.g. 500" className={inputCls} /></label>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">CGPA (out of 10)<input type="number" min="0" max="10" step="0.01" value={cgpa} onChange={(e) => { setCgpa(e.target.value); setResult(null); }} placeholder="e.g. 8.25" className={inputCls} /></label>
                    {variant.id === "other-custom" && (
                      <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">Multiplier<input type="number" min="0.01" step="0.01" value={customMultiplier} onChange={(e) => setCustomMultiplier(e.target.value)} className={inputCls} /></label>
                    )}
                  </div>
                )}
              </div>
            )}

            {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{error}</div>}
            <button type="button" onClick={calculate} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-teal-600 to-amber-500 py-3.5 font-black text-white shadow-[0_14px_32px_rgba(79,70,229,0.22)] transition hover:-translate-y-0.5 hover:shadow-lg"><Calculator size={18} /> Calculate Percentage</button>
          </section>

          <section className="space-y-4 lg:col-span-5">
            <div className={panelCls}>
              <div className="flex items-center gap-2"><Award className="text-amber-500" size={20} /><h4 className="text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">Result Summary</h4></div>
              {result ? (
                <div className="mt-6 space-y-3">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800"><p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">Board / University</p><p className="mt-1 text-sm font-bold text-slate-800 dark:text-slate-100">{institution}</p><p className="text-xs text-slate-500 dark:text-slate-400">{variant.label}</p></div>
                  <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-teal-600 to-amber-500 p-6 text-center text-white shadow-[0_18px_45px_rgba(79,70,229,0.25)]">
                    <CheckCircle2 size={34} className="mx-auto mb-3" /><p className="text-sm opacity-90">Calculated Percentage</p><h2 className="mt-2 text-4xl font-black tracking-tight">{result.percentage}%</h2>
                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/25"><div className="h-full rounded-full bg-amber-300 transition-all duration-500" style={{ width: `${Math.max(0, Math.min(result.percentage, 100))}%` }} /></div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800"><p className="text-xs text-slate-500 dark:text-slate-300">{result.detail}</p>{result.grade && <p className="mt-2 text-sm font-black text-emerald-700 dark:text-emerald-300">Overall Grade: {result.grade}</p>}</div>
                  <button type="button" onClick={copyResult} className="flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm font-bold text-indigo-700 hover:bg-indigo-100 dark:border-slate-700 dark:bg-slate-800 dark:text-indigo-200"><Copy size={15} /> {copied ? "Copied!" : "Copy Result"}</button>
                </div>
              ) : (
                <div className="mt-6 rounded-3xl border-2 border-dashed border-slate-200 bg-slate-50/80 p-8 text-center dark:border-slate-700 dark:bg-slate-800">
                  <Calculator size={40} className="mx-auto text-slate-300" /><p className="mt-3 text-sm text-slate-500 dark:text-slate-400">Select your board or university, enter the marks / CGPA, and calculate your percentage.</p>
                </div>
              )}
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
              <strong>Important:</strong> Formula scheme/regulation അനുസരിച്ച് മാറാം. Student-ന്റെ grade card / university regulation-ലെ formula തന്നെയാണ് final. Official ആവശ്യങ്ങൾക്ക് university conversion certificate ഉപയോഗിക്കുക.
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
