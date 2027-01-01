"use client";

/* Visitors — full page (2026-12-31, demo approved). Stat cards +
 * page-wise table rows, no graphs (Irfan's standing rule).
 * One person counts once per IST day; names/personal details are
 * never stored. */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, Settings2, Smartphone } from "lucide-react";
import {
  formatCount,
  sanitizeVisitorsSettings,
  type VisitorsSettings,
  type VisitorsStats,
} from "@/lib/visitors-core";

export default function VisitorsPage() {
  const [stats, setStats] = useState<VisitorsStats | null>(null);
  const [settings, setSettings] = useState<VisitorsSettings | null>(null);
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch("/api/visitors?stats=1")
        .then(async (r) => {
          const data = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(data.error || "Visitors load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
          return data;
        })
        .then((data) => {
          if (cancelled) return;
          setStats(data.stats);
          setSettings(sanitizeVisitorsSettings(data.settings));
          setShow(data.show === true);
          setError("");
        })
        .catch((e) => {
          if (!cancelled) setError(e instanceof Error ? e.message : "Visitors load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
        });
    load();
    const timer = window.setInterval(load, 60_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);

  const statCard = (label: string, value: number | undefined, sub: string) => (
    <div className="rounded-2xl border border-slate-100 bg-white p-4 text-center shadow-sm dark:border-white/10 dark:bg-white/5">
      <b className="block text-2xl font-black text-slate-900 dark:text-white">
        {value === undefined ? "…" : formatCount(value)}
      </b>
      <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{label}</span>
      <small className="block text-[11px] text-slate-400">{sub}</small>
    </div>
  );

  return (
    <div className="tool-page-rise mx-auto w-full max-w-4xl p-4 sm:p-6">
      <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400">
        <ArrowLeft size={16} /> Dashboard
      </Link>
      <h1 className="mt-3 flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
        <Eye className="text-sky-500" /> Visitors
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
        Website-ൽ വന്നവരുടെ എണ്ണം. ഒരാൾ ഒരു ദിവസം ഒരിക്കൽ മാത്രം എണ്ണും.
        പേരോ phone number-ഓ ഒന്നും സൂക്ഷിക്കുന്നില്ല — എണ്ണം മാത്രം.
      </p>

      {error && (
        <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-700">{error}</p>
      )}

      <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" aria-hidden="true" />
        ഇപ്പോൾ site-ൽ {stats ? formatCount(stats.online) : "…"} പേർ ഉണ്ട്
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {statCard("ഇന്ന്", stats?.today, "today")}
        {statCard("ഈ ആഴ്ച", stats?.week, "last 7 days")}
        {statCard("ഈ മാസം", stats?.month, "this month")}
        {statCard("ആകെ", stats?.total, "all time")}
      </div>

      <h2 className="mt-6 text-base font-black text-slate-800 dark:text-slate-100">
        ഏത് page ആണ് കൂടുതൽ നോക്കുന്നത് <span className="text-xs font-bold text-slate-400">(ഈ മാസം)</span>
      </h2>
      <div className="mt-3 overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm dark:border-white/10 dark:bg-white/5">
        {(stats?.pages ?? []).map((page) => (
          <div key={page.group} className="flex items-center justify-between border-b border-slate-50 px-4 py-3 text-sm last:border-b-0 dark:border-white/5">
            <span className="font-bold text-slate-600 dark:text-slate-300">{page.label}</span>
            <b className="font-black text-sky-700 dark:text-sky-300">{formatCount(page.count)}</b>
          </div>
        ))}
        {!stats && <p className="px-4 py-6 text-center text-sm text-slate-400">Loading…</p>}
      </div>

      <div className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/5">
        <Smartphone className="text-sky-500" aria-hidden="true" />
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Mobile-ൽ നിന്ന് വന്നവർ:{" "}
          <b className="font-black text-slate-900 dark:text-white">
            {stats ? `${stats.mobilePercent}%` : "…"}
          </b>{" "}
          <span className="text-xs text-slate-400">(ഈ മാസം)</span>
        </p>
      </div>

      {settings && (
        <div className="mt-4 rounded-2xl border border-sky-100 bg-sky-50 p-4 text-sm leading-6 text-sky-900 dark:border-white/10 dark:bg-sky-950/50 dark:text-sky-100">
          {show ? (
            <>Homepage footer-ൽ visitors counter ഇപ്പോൾ <b>customer-ക്ക് കാണാം</b> (ആകെ {stats ? formatCount(stats.total) : "…"}+).</>
          ) : (
            <>
              Homepage footer counter ഇപ്പോൾ <b>staff-ന് മാത്രം</b> — ആകെ visitors{" "}
              <b>{formatCount(settings.threshold)}</b> കടന്നാൽ താനേ customer-ക്ക് കാണിക്കും
              {stats ? <> (ഇപ്പോൾ {formatCount(stats.total)})</> : null}.
              {!settings.homepageEnabled && " Settings-ൽ homepage display OFF ആണ്."}
            </>
          )}{" "}
          <Link href="/dashboard/settings/visitors-count" className="inline-flex items-center gap-1 font-black underline">
            <Settings2 size={14} aria-hidden="true" /> Settings-ൽ മാറ്റാം
          </Link>
        </div>
      )}
    </div>
  );
}
