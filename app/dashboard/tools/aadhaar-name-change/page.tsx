"use client";

/* Aadhaar Name Check — rebuilt 2026-12-31 to the reference app
   "Aadhaar Operator Helper" name-check working (Irfan's direction):
   exactly two inputs (Exact Name as per Aadhaar + Name Customer
   Wants) with Check Eligibility + Reset, category auto-detected,
   result in the app's SOP form with the app's rule example line,
   documents to carry, similarity, approval chance, WhatsApp share
   via WhatsApp Web (centre computer), and the UIDAI disclaimer. */

import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  FileWarning,
  IdCard,
  Info,
  ListChecks,
  MessageCircle,
  Plus,
  RotateCcw,
  Scale,
  SearchCheck,
  ShieldAlert,
} from "lucide-react";
import { checkAadhaarName, type NameCheckResult } from "@/lib/aadhaar-name-check";

const VERDICT_STYLE: Record<
  NameCheckResult["verdict"],
  { banner: string; icon: typeof BadgeCheck; bar: string }
> = {
  "no-change": {
    banner:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-100",
    icon: BadgeCheck,
    bar: "from-emerald-500 to-cyan-400",
  },
  "no-document": {
    banner:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-100",
    icon: BadgeCheck,
    bar: "from-emerald-500 to-cyan-400",
  },
  "minor-poi": {
    banner:
      "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-100",
    icon: BadgeCheck,
    bar: "from-emerald-500 to-cyan-400",
  },
  "affidavit-poi": {
    banner:
      "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100",
    icon: FileWarning,
    bar: "from-amber-500 to-orange-400",
  },
  "major-gazette": {
    banner:
      "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-100",
    icon: ShieldAlert,
    bar: "from-rose-500 to-orange-400",
  },
};

function whatsappShareUrl(result: NameCheckResult) {
  const lines = [
    "*Aadhaar Name Change Check*",
    "",
    `Name on Aadhaar: ${result.aadhaarName}`,
    `Requested Name: ${result.requestedName}`,
    "",
    `*${result.verdictLabel}*`,
    `Change category: ${result.categoryLabel}`,
    result.reason,
    "",
    "Documents to carry:",
    ...result.documentsToCarry.map((doc) => `• ${doc}`),
    ...(result.notes.length
      ? ["", "Note:", ...result.notes.map((note) => `• ${note}`)]
      : []),
    "",
    `Name similarity: ${result.similarity}%`,
    `Estimated Approval Chance (without Gazette): ${result.approvalChance}%`,
    "",
    "Guidance only, based on the UIDAI SOP. The final decision rests with UIDAI / the verifying officer.",
    "",
    "— AKSHAYA POOKIPARAMB",
  ];
  return `https://web.whatsapp.com/send?text=${encodeURIComponent(lines.join("\n"))}`;
}

export default function AadhaarNameChangePage() {
  const [aadhaarName, setAadhaarName] = useState("");
  const [newName, setNewName] = useState("");
  const [result, setResult] = useState<NameCheckResult | null>(null);
  const [error, setError] = useState("");

  function handleCheck() {
    try {
      setError("");
      setResult(checkAadhaarName(aadhaarName, newName));
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "Please enter both names.");
    }
  }

  function reset() {
    setAadhaarName("");
    setNewName("");
    setResult(null);
    setError("");
  }

  const verdictStyle = result ? VERDICT_STYLE[result.verdict] : null;
  const VerdictIcon = verdictStyle?.icon ?? BadgeCheck;

  return (
    <main className="staff-fill relative overflow-hidden bg-gradient-to-br from-sky-50 via-white to-violet-50 p-4 dark:from-slate-950 dark:via-slate-900 dark:to-violet-950 sm:p-6 xl:p-6">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-violet-400/20 blur-3xl dark:bg-violet-600/20"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-28 -left-20 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl dark:bg-sky-600/20"
      />
      <div className="staff-fill-main relative mx-auto flex w-full max-w-none flex-col">
        <header className="mb-5 rounded-3xl border border-white/80 bg-white/75 px-6 py-5 xl:mb-5 xl:px-9 xl:py-5 shadow-[0_10px_35px_rgba(37,99,235,.1)] backdrop-blur-xl dark:border-white/10 dark:bg-white/5">
          <p className="text-[11px] font-black uppercase tracking-[.22em] text-violet-600 dark:text-violet-300 xl:text-xs">
            Akshaya Smart
          </p>
          <h1 className="mt-1.5 flex items-center gap-2.5 text-2xl font-black tracking-tight text-blue-600 dark:text-sky-300 sm:text-3xl xl:text-3xl">
            <IdCard className="shrink-0" size={34} />
            Aadhaar Name Change Check
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 sm:text-base xl:text-lg">
            Which document or affidavit a name change needs — Gazette,
            affidavit or PoI only, as per the UIDAI SOP.
          </p>
        </header>

        {!result ? (
          <section className="staff-fill-main flex flex-col justify-center rounded-3xl border border-white/80 bg-white/75 p-6 shadow-[0_14px_40px_rgba(76,29,149,.1)] backdrop-blur-xl dark:border-white/10 dark:bg-white/5 sm:p-9 xl:p-12">
            <div className="mx-auto w-full max-w-[1600px]">
              <h2 className="mb-7 flex items-center gap-2.5 text-xl font-black text-slate-800 dark:text-white xl:mb-9 xl:text-3xl">
                <SearchCheck size={30} className="text-violet-600 dark:text-violet-300" />
                Enter Names
              </h2>
              <div className="grid gap-6 md:grid-cols-2 xl:gap-10">
                <label className="block">
                  <span className="mb-2.5 block text-sm font-bold text-slate-600 dark:text-slate-300 xl:mb-3 xl:text-lg">
                    Exact Name as per Aadhaar
                  </span>
                  <input
                    value={aadhaarName}
                    onChange={(e) => setAadhaarName(e.target.value)}
                    placeholder="e.g. P K Yadav"
                    autoComplete="off"
                    className="w-full rounded-2xl bg-white/85 px-5 py-4 text-base text-slate-800 shadow-sm ring-1 ring-slate-200 outline-none transition focus:ring-4 focus:ring-blue-300 xl:px-7 xl:py-6 xl:text-xl dark:bg-slate-900/80 dark:text-white dark:ring-white/15 dark:focus:ring-sky-500"
                  />
                  <span className="mt-2 block text-xs text-slate-400 dark:text-slate-500 xl:mt-2.5 xl:text-sm">
                    Type the name exactly as printed on the current Aadhaar card.
                  </span>
                </label>
                <label className="block">
                  <span className="mb-2.5 block text-sm font-bold text-slate-600 dark:text-slate-300 xl:mb-3 xl:text-lg">
                    Name Customer Wants
                  </span>
                  <input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing && e.keyCode !== 229)
                        handleCheck();
                    }}
                    placeholder="e.g. Praveen Kumar Yadav"
                    autoComplete="off"
                    className="w-full rounded-2xl bg-white/85 px-5 py-4 text-base text-slate-800 shadow-sm ring-1 ring-slate-200 outline-none transition focus:ring-4 focus:ring-violet-300 xl:px-7 xl:py-6 xl:text-xl dark:bg-slate-900/80 dark:text-white dark:ring-white/15 dark:focus:ring-violet-500"
                  />
                  <span className="mt-2 block text-xs text-slate-400 dark:text-slate-500 xl:mt-2.5 xl:text-sm">
                    Type the desired or corrected name.
                  </span>
                </label>
                {error && (
                  <p className="rounded-2xl bg-rose-50 px-5 py-4 text-base text-rose-700 dark:bg-rose-500/10 dark:text-rose-200 md:col-span-2">
                    {error}
                  </p>
                )}
                <div className="flex flex-wrap gap-3 pt-2 md:col-span-2 xl:gap-4 xl:pt-3">
                  <button
                    onClick={handleCheck}
                    disabled={!aadhaarName.trim() || !newName.trim()}
                    className="inline-flex items-center gap-2.5 rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 px-8 py-4 text-base font-black text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110 active:scale-[.98] disabled:opacity-50 xl:px-11 xl:py-5 xl:text-lg"
                  >
                    <SearchCheck size={22} />
                    Check Eligibility
                  </button>
                  <button
                    onClick={reset}
                    className="inline-flex items-center gap-2.5 rounded-2xl bg-slate-100 px-8 py-4 text-base font-bold text-slate-600 transition hover:bg-slate-200 active:scale-[.98] dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20 xl:px-11 xl:py-5 xl:text-lg"
                  >
                    <RotateCcw size={21} />
                    Reset
                  </button>
                </div>
                <p className="flex items-start gap-2 pt-1 text-xs leading-6 text-slate-400 dark:text-slate-500 md:col-span-2 xl:text-sm">
                  <Info size={16} className="mt-0.5 shrink-0" />
                  Guidance only, based on the UIDAI SOP. No Aadhaar number is
                  asked or stored. The final decision rests with UIDAI / the
                  verifying officer.
                </p>
              </div>
            </div>
          </section>
        ) : (
          <section
            className="staff-fill-main flex flex-col rounded-3xl border border-white/80 bg-white/75 p-5 shadow-[0_14px_40px_rgba(76,29,149,.1)] backdrop-blur-xl dark:border-white/10 dark:bg-white/5 sm:p-7 xl:p-6"
            role="status"
          >
            <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col justify-center">
              <h2 className="mb-4 flex items-center gap-2.5 text-xl font-black text-slate-800 dark:text-white xl:text-2xl">
                <Scale size={26} className="text-violet-600 dark:text-violet-300" />
                Result
              </h2>

              <div
                className={`flex items-start gap-4 rounded-2xl border px-6 py-4 xl:px-8 ${verdictStyle?.banner}`}
              >
                <VerdictIcon size={34} className="mt-0.5 shrink-0" />
                <div>
                  <p className="text-xl font-black sm:text-2xl">
                    {result.verdictLabel}
                  </p>
                  <p className="mt-1.5 text-xs font-bold uppercase tracking-wider opacity-75 xl:text-sm">
                    Change category: {result.categoryLabel}
                    {result.affidavitNeeded
                      ? ` · Affidavit: ${result.affidavitNeeded}`
                      : ""}
                    {result.gazetteNeeded ? " · Gazette: REQUIRED" : " · Gazette: not required"}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid items-stretch gap-4 sm:grid-cols-[1fr_auto_1fr]">
                <div className="rounded-2xl bg-white/85 px-6 py-4 ring-1 ring-slate-100 dark:bg-slate-900/70 dark:ring-white/10 xl:px-7 xl:py-4">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 xl:text-xs">
                    Name on Aadhaar
                  </p>
                  <p className="mt-1.5 break-words text-lg font-bold text-slate-800 dark:text-white xl:text-xl">
                    {result.aadhaarName}
                  </p>
                </div>
                <div className="hidden items-center justify-center text-violet-500 sm:flex">
                  <ArrowRight size={28} />
                </div>
                <div className="rounded-2xl bg-white/85 px-6 py-4 ring-1 ring-slate-100 dark:bg-slate-900/70 dark:ring-white/10 xl:px-7 xl:py-4">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 xl:text-xs">
                    Requested Name
                  </p>
                  <p className="mt-1.5 break-words text-lg font-bold text-slate-800 dark:text-white xl:text-xl">
                    {result.requestedName}
                  </p>
                </div>
              </div>

              <p className="mt-4 rounded-2xl bg-violet-50/80 px-6 py-4 text-base leading-7 text-slate-700 ring-1 ring-violet-100 dark:bg-violet-500/10 dark:text-slate-200 dark:ring-violet-500/20">
                {result.reason}
              </p>

              <div className="mt-4 rounded-2xl bg-white/70 px-6 py-4 ring-1 ring-slate-100 dark:bg-slate-900/60 dark:ring-white/10">
                <p className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 xl:text-base">
                  <ListChecks size={19} className="text-blue-600 dark:text-sky-300" />
                  Documents to carry
                </p>
                <ul className="mt-3 space-y-2">
                  {result.documentsToCarry.map((doc) => (
                    <li
                      key={doc}
                      className="flex gap-2.5 text-base leading-6 text-slate-700 dark:text-slate-200"
                    >
                      <BadgeCheck
                        size={19}
                        className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                      />
                      <span>{doc}</span>
                    </li>
                  ))}
                </ul>
                {result.notes.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-dashed border-slate-200 pt-3 dark:border-white/10">
                    {result.notes.map((note) => (
                      <p
                        key={note}
                        className="flex gap-2 text-[13px] leading-6 text-slate-500 dark:text-slate-400 xl:text-sm"
                      >
                        <Info size={16} className="mt-0.5 shrink-0" />
                        <span>{note}</span>
                      </p>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-4 grid gap-5 sm:grid-cols-2 xl:gap-8">
                <div>
                  <div className="flex items-end justify-between">
                    <p className="text-sm font-bold text-slate-600 dark:text-slate-300 xl:text-base">
                      Name similarity
                    </p>
                    <strong className="text-2xl font-black text-violet-600 dark:text-violet-300 xl:text-3xl">
                      {result.similarity}%
                    </strong>
                  </div>
                  <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10 xl:h-3.5">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-400 transition-[width] duration-700"
                      style={{ width: `${result.similarity}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-end justify-between">
                    <p className="text-sm font-bold text-slate-600 dark:text-slate-300 xl:text-base">
                      Estimated Approval Chance (without Gazette)
                    </p>
                    <strong className="text-2xl font-black text-blue-500 dark:text-sky-300 xl:text-3xl">
                      {result.approvalChance}%
                    </strong>
                  </div>
                  <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10 xl:h-3.5">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r transition-[width] duration-700 ${verdictStyle?.bar}`}
                      style={{ width: `${result.approvalChance}%` }}
                    />
                  </div>
                </div>
              </div>

              <p className="mt-4 border-t border-dashed border-slate-200 pt-3.5 text-xs leading-6 xl:text-sm text-slate-400 dark:border-white/10 dark:text-slate-500">
                Guidance only, based on the UIDAI SOP. This is an automated
                estimate — the final decision rests with UIDAI / the verifying
                officer.
              </p>

              <div className="mt-4 flex flex-wrap gap-3">
                <a
                  href={whatsappShareUrl(result)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-green-500 px-7 py-4 text-base font-black xl:px-9 xl:text-lg text-white shadow-lg shadow-emerald-600/25 transition hover:brightness-110 active:scale-[.98]"
                >
                  <MessageCircle size={21} />
                  Share on WhatsApp
                </a>
                <button
                  onClick={() => setResult(null)}
                  className="inline-flex items-center gap-2.5 rounded-2xl bg-slate-100 px-7 py-4 text-base font-bold text-slate-700 xl:px-9 xl:text-lg transition hover:bg-slate-200 active:scale-[.98] dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/20"
                >
                  <ArrowLeft size={20} />
                  Go Back &amp; Edit
                </button>
                <button
                  onClick={reset}
                  className="inline-flex items-center gap-2.5 rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 px-7 py-4 text-base font-black xl:px-9 xl:text-lg text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110 active:scale-[.98]"
                >
                  <Plus size={20} />
                  New Entry
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
