"use client";

/* Admin Settings → Website Analyzer (2027-01-01, Irfan approved
 * demo). Whole-site report: health, balances & counting, tool
 * usage, dead tools, errors with plain-Malayalam cause, entry &
 * accounts checks, analyzer settings. Admin-only by default
 * (Feature Permissions); granted roles read-only. No graphs —
 * numbers, pills and meter bars only. */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Activity, ArrowLeft, Copy, Download, Printer, RefreshCw } from "lucide-react";
import {
  ERROR_KIND_ML,
  USAGE_STATUS_LABEL,
  formatRs,
  type AnalyzerSettings,
  type DeadDecision,
  type RenewalItem,
} from "@/lib/website-analyzer-core";
import { formatGb } from "@/lib/drive-storage-pool-core";

type Period = "today" | "week" | "month" | "quarter";
const PERIOD_LABEL: Record<Period, string> = {
  today: "ഇന്ന്", week: "കഴിഞ്ഞ 7 ദിവസം", month: "കഴിഞ്ഞ 30 ദിവസം", quarter: "കഴിഞ്ഞ 90 ദിവസം",
};
const TABS = [
  ["over", "📊 Overview"],
  ["balance", "💰 Balance & Counting"],
  ["usage", "🛠 Tool Usage"],
  ["dead", "💤 ഉപയോഗിക്കാത്ത Tools"],
  ["errors", "⚠️ Errors"],
  ["accounts", "🧾 Entry & കണക്ക് Check"],
  ["settings", "⚙️ Analyzer Settings"],
] as const;
type Tab = (typeof TABS)[number][0];

const pillCls: Record<string, string> = {
  daily: "bg-emerald-100 text-emerald-800",
  occasional: "bg-blue-100 text-blue-800",
  rare: "bg-amber-100 text-amber-800",
  dead: "bg-red-100 text-red-800",
  never: "bg-slate-200 text-slate-600",
};
const card = "rounded-2xl border border-slate-100 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/5";
const btn = "inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-black text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/20 dark:text-slate-200 dark:hover:bg-white/10";
const btnPrimary = "inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-black text-white hover:bg-indigo-500 disabled:opacity-50";

function Meter({ percent, warn }: { percent: number; warn?: boolean }) {
  return (
    <div className="my-2 h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
      <div
        className={`h-full rounded-full ${warn ? "bg-gradient-to-r from-amber-500 to-red-500" : "bg-gradient-to-r from-indigo-600 to-purple-600"}`}
        style={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
      />
    </div>
  );
}

const fmtDateTime = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", day: "2-digit", month: "short",
    hour: "2-digit", minute: "2-digit", hour12: true,
  });
};

export default function WebsiteAnalyzerPage() {
  const [report, setReport] = useState<any>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("over");
  const [period, setPeriod] = useState<Period>("week");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [renewalForm, setRenewalForm] = useState({ label: "", date: "", note: "" });

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/website-analyzer", { cache: "no-store" });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "Report load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
      setReport(data);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Report load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const put = async (body: Record<string, unknown>, okMsg: string) => {
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/website-analyzer", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "Save ആയില്ല.");
      setNotice(okMsg);
      await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Save ആയില്ല.");
    } finally {
      setBusy(false);
    }
  };

  const usage: any[] = report?.usage ?? [];
  const errors: any[] = report?.errors ?? [];
  const newErrors = errors.filter((e) => e.status === "new");
  const deadTools = usage.filter((u) => u.status === "dead");
  const activeInPeriod = usage.filter((u) => u[period] > 0).length;
  const settings: AnalyzerSettings | null = report?.state?.settings ?? null;
  const decisions: Record<string, DeadDecision> = report?.state?.decisions ?? {};
  const isAdmin: boolean = report?.isAdmin === true;

  const filteredUsage = useMemo(
    () =>
      usage.filter(
        (u) =>
          (!query || u.featureName.toLowerCase().includes(query.toLowerCase())) &&
          (!statusFilter || u.status === statusFilter),
      ),
    [usage, query, statusFilter],
  );

  const downloadCsv = () => {
    const lines = [
      "Website Analyzer report,AKSHAYA POOKIPARAMB",
      `Date,${report?.todayKey ?? ""}`,
      `Health score,${report?.health ?? ""}`,
      "",
      "Tool,Group,Today,7 days,30 days,90 days,Total since tracking,Last used,Status,Suggestion",
      ...usage.map((u) =>
        [u.featureName, u.group, u.today, u.week, u.month, u.quarter, u.total,
         u.lastUsedDate ?? "", USAGE_STATUS_LABEL[u.status as keyof typeof USAGE_STATUS_LABEL] ?? u.status,
         u.suggestion]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","),
      ),
      "",
      "Balances",
      `SMS balance,${report?.balances?.sms?.configured ? report.balances.sms.balance ?? "not available" : "not set up"}`,
      `Drive free bytes,${report?.balances?.drive?.configured ? report.balances.drive.totals.freeBytes : "not set up"}`,
      `Database used bytes,${report?.balances?.database?.usedBytes ?? "not available"}`,
      `Credit pending,${report?.centre?.available ? report.centre.creditPendingTotal : "not available"}`,
      `Wallet total,${report?.centre?.available ? report.centre.walletTotal : "not available"}`,
    ];
    const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `website-analyzer-${report?.todayKey ?? "report"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyErrorReport = async (e: any) => {
    const kind = ERROR_KIND_ML[e.kind as keyof typeof ERROR_KIND_ML];
    const text = [
      "Website Analyzer error report",
      `Tool: ${e.featureName}`,
      `Error: ${e.message}`,
      `എത്ര തവണ: ${e.count} (ആദ്യം: ${fmtDateTime(e.firstSeenAt)}, അവസാനം: ${fmtDateTime(e.lastSeenAt)})`,
      kind ? `സാധ്യമായ കാരണം: ${kind.cause}` : "",
      "ഇത് fix ചെയ്യൂ.",
    ].filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setNotice("Report copy ആയി ✅ Shuttu-ന് paste ചെയ്താൽ മതി.");
    } catch {
      setNotice("Copy ആയില്ല — browser clipboard permission check ചെയ്യൂ.");
    }
  };

  const toggle = (
    label: string, hint: string, key: keyof AnalyzerSettings,
  ) => (
    <label className="flex items-center justify-between gap-3 border-b border-slate-100 py-3 text-sm font-black text-slate-700 last:border-0 dark:border-white/10 dark:text-slate-200">
      <span>{label}<small className="block text-xs font-bold text-slate-400">{hint}</small></span>
      <input
        type="checkbox"
        className="h-5 w-5 flex-none accent-indigo-600"
        disabled={!isAdmin || busy || !settings}
        checked={Boolean(settings?.[key])}
        onChange={(ev) =>
          settings && put(
            { settings: { ...settings, [key]: ev.target.checked } },
            "Setting save ആയി ✅",
          )
        }
      />
    </label>
  );

  return (
    <div className="tool-page-rise mx-auto w-full max-w-6xl p-4 sm:p-6 print:max-w-none">
      <Link href="/dashboard/settings" className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 print:hidden">
        <ArrowLeft size={16} /> Settings
      </Link>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
          <Activity className="text-indigo-600" /> Website Analyzer
        </h1>
        <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-black text-violet-800">Admin only</span>
        <div className="flex-1" />
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value as Period)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-black dark:border-white/20 dark:bg-white/5 print:hidden"
        >
          {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
            <option key={p} value={p}>{PERIOD_LABEL[p]}</option>
          ))}
        </select>
        <button className={btn} onClick={() => void load()} disabled={busy}>
          <RefreshCw size={15} /> Refresh
        </button>
        <button className={btnPrimary} onClick={downloadCsv} disabled={!report}>
          <Download size={15} /> Report CSV
        </button>
        <button className={btn} onClick={() => window.print()} disabled={!report}>
          <Printer size={15} /> Print
        </button>
      </div>
      <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
        Site മൊത്തം ഒറ്റ report: ഏത് tool daily ഉപയോഗിക്കുന്നു, ഏത് dead ആയി,
        എവിടെ error വന്നു, SMS / Drive / AI balance എത്ര, കണക്ക് tally ആണോ.
        {settings?.trackingSince
          ? <> Tool usage <b>{settings.trackingSince}</b> മുതൽ എണ്ണുന്നു (tracking തുടങ്ങിയ ദിവസം മുതൽ മാത്രം — അതിന് മുമ്പത്തെ കണക്ക് ഇല്ല).</>
          : <> Tool usage tracking തുടങ്ങിയ ദിവസം മുതലാണ് എണ്ണുക.</>}
        {" "}Customer-ന്റെ പേരോ document-ഓ record ചെയ്യില്ല.
      </p>

      {error && (
        <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-bold text-red-800 dark:bg-red-950/50 dark:text-red-200">{error}</p>
      )}
      {notice && (
        <p className="mt-4 rounded-xl bg-indigo-50 p-3 text-sm font-bold text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-100 print:hidden">{notice}</p>
      )}
      {!report && !error && <p className="mt-6 text-sm font-bold text-slate-400">Report load ചെയ്യുന്നു…</p>}

      {report && (
        <>
          {report.configured === false && (
            <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm font-bold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              Database connect ചെയ്തിട്ടില്ല — Analyzer report ഇപ്പോൾ കിട്ടില്ല.
            </p>
          )}
          {report.configured && !report.usageReady && (
            <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm font-bold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
              ⚠️ Tool usage / error tracking setup ബാക്കിയുണ്ട്: Supabase-ൽ{" "}
              <b>20270101_website_analyzer.sql</b> migration run ചെയ്താൽ എണ്ണിത്തുടങ്ങും.
              അതുവരെ balance-ഉം കണക്കും താഴെ കാണാം.
            </p>
          )}

          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {[
              [`${report.health ?? "—"}/100`, "Website Health Score", "text-violet-700"],
              [String(usage.length), "ആകെ tools / sections", ""],
              [String(activeInPeriod), `${PERIOD_LABEL[period]} ഉപയോഗിച്ചവ`, "text-emerald-600"],
              [String(deadTools.length), `${settings?.deadDays ?? 45}+ ദിവസം ഉപയോഗിക്കാത്തവ`, "text-red-600"],
              [String(newErrors.length), "പുതിയ error തരങ്ങൾ", "text-amber-600"],
              [
                report.centre?.available
                  ? report.centre.walletTallyOk === false ? "⚠ വ്യത്യാസം" : "✓ Tally"
                  : "—",
                "Wallet / Credit കണക്ക്",
                report.centre?.walletTallyOk === false ? "text-red-600" : "text-emerald-600",
              ],
            ].map(([n, l, cls]) => (
              <div key={l} className={card}>
                <div className={`text-3xl font-black ${cls}`}>{n}</div>
                <div className="mt-1 text-xs font-bold text-slate-400">{l}</div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-400">
            Health Score കണക്ക്: 100-ൽ നിന്ന് dead tool ഒന്നിന് −4 (പരമാവധി −20),
            പുതിയ error തരം ഒന്നിന് −6 (പരമാവധി −24), ഈ ആഴ്ചത്തെ error-ന് −1 വീതം
            (പരമാവധി −10), wallet tally വ്യത്യാസത്തിന് −15, low-balance alert ഒന്നിന് −3
            (പരമാവധി −12).
          </p>

          {report.alerts?.length > 0 && (
            <div className="mt-4 grid gap-2">
              {report.alerts.map((a: any) => (
                <p key={a.id} className={`rounded-xl p-3 text-sm font-bold ${a.level === "bad" ? "bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-200" : "bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-100"}`}>
                  🔔 {a.text}
                </p>
              ))}
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-2 print:hidden">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`rounded-full px-4 py-2 text-sm font-black ${tab === id ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "border border-slate-300 bg-white text-slate-700 dark:border-white/20 dark:bg-white/5 dark:text-slate-200"}`}
              >
                {label}
                {id === "errors" && newErrors.length > 0 && (
                  <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800">{newErrors.length}</span>
                )}
              </button>
            ))}
          </div>

          {tab === "over" && (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div className={card}>
                <h2 className="mb-3 text-base font-black">Auto Summary — ഈ ആഴ്ച</h2>
                <ul className="list-disc space-y-2 pl-5 text-sm leading-6">
                  {(report.summary ?? []).map((s: string) => <li key={s}>{s}</li>)}
                </ul>
                <p className="mt-3 text-xs text-slate-400">
                  ഇത് rule-based summary ആണ് (യഥാർത്ഥ കണക്കിൽ നിന്ന്), AI ഉണ്ടാക്കിയതല്ല.
                  {settings?.weeklyReport ? " ആഴ്ചതോറും report ON ആണ്." : ""}
                </p>
              </div>
              <div className={card}>
                <h2 className="mb-3 text-base font-black">🏆 ഏറ്റവും കൂടുതൽ ഉപയോഗിക്കുന്നവ ({PERIOD_LABEL[period]})</h2>
                <ul className="space-y-2 text-sm leading-6">
                  {[...usage].sort((a, b) => b[period] - a[period]).slice(0, 5).map((u) => (
                    <li key={u.featureId}><b>{u.featureName}</b> — {u[period]} തവണ</li>
                  ))}
                  {activeInPeriod === 0 && <li className="text-slate-400">ഈ period-ൽ ഉപയോഗം record ആയിട്ടില്ല.</li>}
                </ul>
                <h2 className="mb-3 mt-5 text-base font-black">💤 ശ്രദ്ധിക്കേണ്ട dead tools</h2>
                <ul className="space-y-2 text-sm leading-6">
                  {deadTools.slice(0, 5).map((u) => (
                    <li key={u.featureId}>
                      <b>{u.featureName}</b> — {u.daysSinceUse !== null ? `${u.daysSinceUse} ദിവസമായി ഉപയോഗിച്ചില്ല` : "tracking തുടങ്ങിയത് മുതൽ ഉപയോഗിച്ചിട്ടില്ല"}
                    </li>
                  ))}
                  {deadTools.length === 0 && <li className="text-slate-400">Dead tools ഇല്ല ✅</li>}
                </ul>
              </div>
            </div>
          )}

          {tab === "balance" && report.balances && (
            <BalanceTab report={report} isAdmin={isAdmin} busy={busy}
              renewalForm={renewalForm} setRenewalForm={setRenewalForm} put={put} />
          )}

          {tab === "usage" && (
            <div className="mt-4">
              <div className="mb-3 flex flex-wrap items-center gap-3 print:hidden">
                <input
                  type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tool search ചെയ്യൂ…"
                  className="min-w-56 rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold dark:border-white/20 dark:bg-white/5"
                />
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-black dark:border-white/20 dark:bg-white/5">
                  <option value="">എല്ലാം</option>
                  <option value="daily">Daily ഉപയോഗിക്കുന്നവ</option>
                  <option value="occasional">ഇടയ്ക്ക് ഉപയോഗിക്കുന്നവ</option>
                  <option value="rare">അപൂർവ്വം</option>
                  <option value="dead">Dead</option>
                  <option value="never">ഇതുവരെ ഇല്ല</option>
                </select>
                <span className="text-xs font-bold text-slate-400">{filteredUsage.length} tools കാണിക്കുന്നു</span>
              </div>
              <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white shadow-sm dark:border-white/10 dark:bg-white/5">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-white/5">
                      <th className="p-3">Tool</th><th className="p-3">{PERIOD_LABEL[period]}</th>
                      <th className="p-3">ആകെ (tracking മുതൽ)</th><th className="p-3">അവസാനം ഉപയോഗിച്ചത്</th>
                      <th className="p-3">Status</th><th className="p-3">നിർദ്ദേശം</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsage.map((u) => (
                      <tr key={u.featureId} className="border-t border-slate-100 dark:border-white/10">
                        <td className="p-3"><b>{u.featureName}</b><small className="block text-xs text-slate-400">{u.group}</small></td>
                        <td className="p-3"><b>{u[period]}</b> തവണ</td>
                        <td className="p-3">{u.total.toLocaleString("en-IN")}</td>
                        <td className="p-3">{u.lastUsedAt ? fmtDateTime(u.lastUsedAt) : u.lastUsedDate ?? "—"}</td>
                        <td className="p-3">
                          <span className={`rounded-full px-2.5 py-1 text-xs font-black ${pillCls[u.status] ?? pillCls.never}`}>
                            {USAGE_STATUS_LABEL[u.status as keyof typeof USAGE_STATUS_LABEL] ?? u.status}
                          </span>
                        </td>
                        <td className="p-3">{u.suggestion}</td>
                      </tr>
                    ))}
                    {filteredUsage.length === 0 && (
                      <tr><td className="p-4 text-slate-400" colSpan={6}>ഒന്നും കിട്ടിയില്ല</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-400">
                “ഉപയോഗിച്ചു” = staff login-ൽ tool page തുറന്നു (ഒരേ tool 10 മിനിറ്റിനുള്ളിൽ
                വീണ്ടും തുറന്നാൽ ഒരിക്കൽ മാത്രം എണ്ണും). Customer pages ഇതിൽ എണ്ണില്ല —
                അവ Visitors Count-ൽ ആണ്.
              </p>
            </div>
          )}

          {tab === "dead" && (
            <div className={`${card} mt-4`}>
              <h2 className="mb-2 text-base font-black">
                💤 {settings?.deadDays ?? 45}+ ദിവസമായി ഉപയോഗിക്കാത്ത tools
              </h2>
              <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
                ഓരോന്നിനും തീരുമാനം mark ചെയ്യാം — Keep / Improve / Remove candidate.
                Mark ചെയ്തത് admin-ന് മാത്രം കാണും, tool താനേ delete ആകില്ല.
                {!isAdmin && " (ഈ login-ന് read-only ആണ്.)"}
              </p>
              {deadTools.length === 0 && <p className="text-sm text-slate-400">Dead tools ഇല്ല ✅</p>}
              {deadTools.map((u) => (
                <div key={u.featureId} className="flex flex-wrap items-center gap-2 border-b border-slate-100 py-3 text-sm last:border-0 dark:border-white/10">
                  <div className="min-w-52 flex-1">
                    <b>{u.featureName}</b> —{" "}
                    {u.daysSinceUse !== null
                      ? `അവസാനം ഉപയോഗിച്ചത് ${u.daysSinceUse} ദിവസം മുമ്പ്`
                      : "tracking തുടങ്ങിയത് മുതൽ ഉപയോഗിച്ചിട്ടില്ല"}{" "}
                    · ആകെ {u.total} തവണ
                  </div>
                  {([["keep", "Keep"], ["improve", "Improve"], ["remove", "Remove candidate"]] as const).map(
                    ([value, label]) => (
                      <button
                        key={value}
                        disabled={!isAdmin || busy}
                        onClick={() =>
                          put({ decisions: { ...decisions, [u.featureId]: value } },
                            `${u.featureName}: ${label} എന്ന് mark ചെയ്തു ✅`)
                        }
                        className={`rounded-xl px-3 py-1.5 text-xs font-black disabled:opacity-50 ${
                          decisions[u.featureId] === value
                            ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                            : "border border-slate-300 text-slate-700 dark:border-white/20 dark:text-slate-200"
                        }`}
                      >
                        {label}
                      </button>
                    ),
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === "errors" && (
            <div className="mt-4">
              {!report.errorsReady && (
                <p className="rounded-xl bg-amber-50 p-4 text-sm font-bold text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
                  Error tracking setup ബാക്കിയുണ്ട് — migration run ചെയ്ത ശേഷം errors ഇവിടെ വരും.
                </p>
              )}
              {report.errorsReady && errors.length === 0 && (
                <p className={`${card} text-sm font-bold`}>Errors ഒന്നും record ആയിട്ടില്ല ✅</p>
              )}
              {errors.map((e) => {
                const kind = ERROR_KIND_ML[e.kind as keyof typeof ERROR_KIND_ML] ?? ERROR_KIND_ML.other;
                return (
                  <div key={e.fingerprint}
                    className={`mb-3 rounded-2xl border p-4 ${e.status === "fixed" ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30" : "border-red-200 bg-red-50/60 dark:border-red-900 dark:bg-red-950/30"}`}>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <b>{e.featureName}</b>
                      <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-black text-red-800">{e.count} തവണ</span>
                      {e.status === "fixed" && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-black text-emerald-800">Fixed ✅</span>
                      )}
                      <span className="text-xs text-slate-500">
                        ആദ്യം: {fmtDateTime(e.firstSeenAt)} · അവസാനം: {fmtDateTime(e.lastSeenAt)}
                      </span>
                      <div className="flex-1" />
                      <button className={btn} onClick={() => void copyErrorReport(e)}>
                        <Copy size={14} /> Shuttu-ന് report copy ചെയ്യൂ
                      </button>
                      {isAdmin && e.status !== "fixed" && (
                        <button className={btn} disabled={busy}
                          onClick={() => put({ action: "mark-fixed", fingerprint: e.fingerprint }, "Fixed എന്ന് mark ചെയ്തു ✅ വീണ്ടും വന്നാൽ പുതിയ alert ആകും.")}>
                          Fixed എന്ന് mark ചെയ്യൂ
                        </button>
                      )}
                    </div>
                    <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                      <b>Error:</b> {e.message}<br />
                      <b>സാധ്യമായ കാരണം:</b> {kind.cause}<br />
                      <b>പരിഹാരം:</b> {kind.fix}
                    </p>
                  </div>
                );
              })}
              <p className="text-xs leading-5 text-slate-400">
                Error message-ൽ നിന്ന് customer പേര്/mobile/link എന്നിവ മായ്ച്ച ശേഷമാണ്
                സൂക്ഷിക്കുന്നത്. Fix ചെയ്ത error വീണ്ടും വന്നാൽ പുതിയ alert ആയി കാണിക്കും.
              </p>
            </div>
          )}

          {tab === "accounts" && <AccountsTab report={report} />}

          {tab === "settings" && settings && (
            <div className={`${card} mt-4`}>
              <h2 className="mb-2 text-base font-black">⚙️ Analyzer Settings</h2>
              {!isAdmin && <p className="mb-2 text-sm text-slate-400">ഈ login-ന് read-only ആണ് — settings admin-ന് മാത്രം മാറ്റാം.</p>}
              {toggle("Usage & error tracking", "OFF ആക്കിയാൽ പുതിയ കണക്ക് record ചെയ്യില്ല. പഴയ report കാണാം.", "trackingEnabled")}
              {toggle("Error വരുമ്പോൾ alert", "പുതിയ error ആദ്യമായി വരുമ്പോൾ Analyzer-ൽ alert — ഒരേ error-ന് വീണ്ടും വീണ്ടും അല്ല.", "errorBell")}
              {toggle("Low-balance alerts", "SMS balance, Drive storage, AI limit, database, renewal date — കുറയുമ്പോൾ alert.", "lowBalanceAlerts")}
              {toggle("ആഴ്ചതോറും report", "Overview-ൽ കഴിഞ്ഞ ആഴ്ചയുടെ auto summary.", "weeklyReport")}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 py-3 text-sm font-black dark:border-white/10">
                <span>“Dead tool” എന്ന് കണക്കാക്കുന്നത്
                  <small className="block text-xs font-bold text-slate-400">ഇത്ര ദിവസം ഉപയോഗിച്ചില്ലെങ്കിൽ dead list-ൽ വരും.</small></span>
                <select
                  value={settings.deadDays} disabled={!isAdmin || busy}
                  onChange={(e) => put({ settings: { ...settings, deadDays: Number(e.target.value) } }, "Setting save ആയി ✅")}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-black dark:border-white/20 dark:bg-white/5"
                >
                  {[30, 45, 60, 90].map((d) => <option key={d} value={d}>{d} ദിവസം</option>)}
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm font-black">
                <span>പഴയ error log സൂക്ഷിക്കുന്നത്
                  <small className="block text-xs font-bold text-slate-400">Storage നിറയാതിരിക്കാൻ പഴയത് താനേ മായും. Daily usage summary എന്നും ഉണ്ടാകും.</small></span>
                <select
                  value={settings.retentionDays} disabled={!isAdmin || busy}
                  onChange={(e) => put({ settings: { ...settings, retentionDays: Number(e.target.value) } }, "Setting save ആയി ✅")}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-black dark:border-white/20 dark:bg-white/5"
                >
                  <option value={90}>90 ദിവസം</option>
                  <option value={180}>180 ദിവസം</option>
                  <option value={365}>1 വർഷം</option>
                </select>
              </div>
              <p className="mt-3 rounded-xl bg-indigo-50 p-4 text-sm leading-6 text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-100">
                🔒 <b>Privacy:</b> Tool-ന്റെ പേര്, സമയം, staff login, error type — ഇത്രമാത്രം.
                Customer പേര്, mobile, document, photo ഒന്നും Analyzer record ചെയ്യില്ല.
                ഈ page <b>admin-ന് മാത്രം</b>; Feature Permissions-ൽ നിന്ന് വേണമെങ്കിൽ ഒരു
                role-ന് കൊടുക്കാം (default OFF, read-only).
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function BalanceTab({ report, isAdmin, busy, renewalForm, setRenewalForm, put }: any) {
  const { sms, drive, ai, database } = report.balances;
  const centre = report.centre;
  const counting = report.counting;
  const renewals: RenewalItem[] = report.state?.renewals ?? [];
  const withCountdown: any[] = report.renewalsWithCountdown ?? renewals;

  return (
    <div className="mt-4">
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
        എല്ലാ balance-ഉം counting-ഉം ഒറ്റ സ്ഥലത്ത്. Analyzer report മാത്രമാണ് —
        settings ഓരോന്നിന്റെയും സ്വന്തം page-ൽ തന്നെ മാറ്റാം.
      </p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <div className={card}>
          <h2 className="mb-2 text-base font-black">📱 SMS Balance (Fast2SMS)</h2>
          {!sms.configured ? (
            <p className="text-sm leading-6 text-slate-500">{sms.message}</p>
          ) : (
            <>
              <div className="text-3xl font-black">
                {sms.balance !== null ? formatRs(sms.balance) : "—"}
              </div>
              <p className="text-sm text-slate-500">
                {sms.smsCount !== null
                  ? <>ഏകദേശം <b>{sms.smsCount.toLocaleString("en-IN")} SMS</b> ബാക്കി ({formatRs(sms.ratePerSms)}/SMS കണക്കിൽ)</>
                  : "SMS എണ്ണം കിട്ടിയില്ല"}
              </p>
              {sms.balance !== null && (
                <Meter percent={Math.min(100, (sms.balance / Math.max(sms.lowThreshold * 4, 1)) * 100)}
                  warn={sms.balance < sms.lowThreshold} />
              )}
              <p className="text-sm leading-6 text-slate-500">
                {sms.sentMonth !== null
                  ? <>ഈ മാസം അയച്ചത്: {sms.sentMonth} SMS · {formatRs(sms.sentCostMonth ?? 0)} · Monthly cap {sms.monthlyCap}-ൽ {sms.sentMonth}</>
                  : "ഈ മാസം അയച്ച SMS കണക്ക് കിട്ടിയില്ല (sms_log setup ബാക്കിയാകാം)."}
                <br />⚠️ Balance {formatRs(sms.lowThreshold)}-ൽ താഴെ ആയാൽ warning + alert
              </p>
              {sms.message && <p className="mt-1 text-sm font-bold text-amber-700">{sms.message}</p>}
              <div className="mt-3 flex flex-wrap gap-2 print:hidden">
                <a className={btnPrimary} href="https://www.fast2sms.com" target="_blank" rel="noreferrer">
                  Recharge ചെയ്യൂ (UPI)
                </a>
                <Link className={btn} href="/dashboard/settings/sms">SMS settings →</Link>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                Balance Fast2SMS-ൽ നിന്ന് നേരിട്ട് വരും. പൈസ അടയ്ക്കുന്നത് അവരുടെ page-ൽ UPI വഴി.
              </p>
            </>
          )}
        </div>

        <div className={card}>
          <h2 className="mb-2 text-base font-black">🗂 Google Drive Storage (Pool)</h2>
          {!drive.configured ? (
            <p className="text-sm leading-6 text-slate-500">{drive.message}</p>
          ) : (
            <>
              <div className="text-3xl font-black">
                {formatGb(drive.totals.freeBytes)}{" "}
                <span className="text-sm font-bold text-slate-400">
                  free · ആകെ {formatGb(drive.totals.limitBytes)}-ൽ
                </span>
              </div>
              <Meter
                percent={drive.totals.limitBytes ? (drive.totals.usedBytes / drive.totals.limitBytes) * 100 : 0}
                warn={drive.totals.limitBytes > 0 && drive.totals.usedBytes / drive.totals.limitBytes >= 0.9}
              />
              {drive.accounts.map((a: any) => (
                <div key={a.id} className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  <b>{a.name}</b> ({a.emailMasked}){a.active ? " · active" : ""} —{" "}
                  {a.quota
                    ? `${formatGb(a.quota.usedBytes)} / ${formatGb(a.quota.limitBytes)} · ${formatGb(a.quota.freeBytes)} free`
                    : "storage വിവരം കിട്ടിയില്ല"}
                  {a.quota?.usedPercent !== null && a.quota?.usedPercent !== undefined && (
                    <Meter percent={a.quota.usedPercent} warn={a.quota.usedPercent >= 90} />
                  )}
                  {a.error && <p className="text-xs font-bold text-amber-700">{a.error}</p>}
                </div>
              ))}
              <div className="mt-3 print:hidden">
                <Link className={btn} href="/dashboard/settings/connections">Drive Pool settings →</Link>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                ഓരോ account-ന്റെയും യഥാർത്ഥ quota Google-ൽ നിന്ന് നേരിട്ട് വരും.
              </p>
            </>
          )}
        </div>

        <div className={card}>
          <h2 className="mb-2 text-base font-black">🤖 AI & Chatbot Usage</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-slate-400">
                <th className="py-1">AI</th><th>ഇന്ന്</th><th>ഈ മാസം</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {ai.providers.map((p: any) => (
                <tr key={p.provider} className="border-t border-slate-100 dark:border-white/10">
                  <td className="py-1.5">
                    <b>{p.label}</b>
                    {p.keysMonth.length > 0 && (
                      <small className="block text-xs text-slate-400">
                        {p.keysMonth.map((k: any) => `${k.hint}: ${k.count}`).join(" · ")}
                      </small>
                    )}
                  </td>
                  <td>{p.todayRequests}</td>
                  <td>{p.monthRequests}</td>
                  <td>
                    {p.lastOk === false && p.lastErrorKind === "quota"
                      ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-black text-amber-800">Limit തീർന്നു</span>
                      : p.lastOk === false
                        ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-black text-red-800">Error</span>
                        : p.monthRequests > 0
                          ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-black text-emerald-800">OK</span>
                          : <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-black text-slate-600">ഉപയോഗമില്ല</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            <b>Chatbot (Ask AI):</b> ഇന്ന് {ai.chatbotToday} ചോദ്യങ്ങൾ · ഈ മാസം {ai.chatbotMonth}
            {ai.topTools.length > 0 && (
              <><br /><b>AI ഏറ്റവും കൂടുതൽ ഉപയോഗിക്കുന്ന tool:</b>{" "}
              {ai.topTools.map((t: any) => `${t.tool} (${t.count})`).join(" · ")}</>
            )}
          </p>
          <div className="mt-3 flex flex-wrap gap-2 print:hidden">
            <Link className={btn} href="/dashboard/settings/connections">AI Usage & Balance →</Link>
            {ai.providers.filter((p: any) => p.balanceLink && p.monthRequests > 0).slice(0, 2).map((p: any) => (
              <a key={p.provider} className={btn} href={p.balanceLink.url} target="_blank" rel="noreferrer">
                {p.label} balance ↗
              </a>
            ))}
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-400">
            ⚠️ Gemini/ChatGPT/Claude balance എത്ര ബാക്കിയുണ്ടെന്ന് API വഴി തരില്ല.
            അതുകൊണ്ട് നമ്മുടെ site വഴിയുള്ള usage count + അവരുടെ official balance
            page-ലേക്ക് button — കള്ളക്കണക്ക് കാണിക്കില്ല.
          </p>
        </div>

        <div className={card}>
          <h2 className="mb-2 text-base font-black">🗄 Database & Backup</h2>
          {database.usedBytes === null ? (
            <p className="text-sm leading-6 text-slate-500">
              Database size ഇപ്പോൾ കിട്ടിയില്ല — Data Safety setup കഴിഞ്ഞാൽ യഥാർത്ഥ size ഇവിടെ വരും.
            </p>
          ) : (
            <>
              <div className="text-3xl font-black">
                {(database.usedBytes / (1024 * 1024)).toFixed(1)} MB{" "}
                <span className="text-sm font-bold text-slate-400">/ 500 MB free</span>
              </div>
              <Meter percent={database.usedPercent ?? 0} warn={(database.usedPercent ?? 0) >= 70} />
              {database.estimated && (
                <p className="text-xs font-bold text-amber-700">
                  ഇത് ഏകദേശ കണക്കാണ് (estimate) — Data Safety migration കഴിഞ്ഞാൽ യഥാർത്ഥ size വരും.
                </p>
              )}
            </>
          )}
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {database.counts.map((c: any) => (
              <span key={c.label} className="block">
                {c.label}: {c.count === null ? "കിട്ടിയില്ല" : c.count.toLocaleString("en-IN")}
              </span>
            ))}
            അവസാന backup:{" "}
            {database.lastBackupAt
              ? fmtDateTime(database.lastBackupAt) + " ✓"
              : database.backupReady
                ? "ഇതുവരെ backup എടുത്തിട്ടില്ല"
                : "Data Safety set ചെയ്തിട്ടില്ല"}
          </p>
          <div className="mt-3 print:hidden">
            <Link className={btn} href="/data-safety">Data Safety →</Link>
          </div>
        </div>

        <div className={card}>
          <h2 className="mb-2 text-base font-black">👀 Visitors & Print</h2>
          <p className="text-sm leading-7 text-slate-600 dark:text-slate-300">
            <b>Homepage visitors:</b>{" "}
            {counting?.visitors
              ? <>ഇന്ന് {counting.visitors.today} · ഈ ആഴ്ച {counting.visitors.week} · ആകെ {counting.visitors.total} · ഇപ്പോൾ online {counting.visitors.online}</>
              : "കിട്ടിയില്ല"}
            <br /><b>Print Station:</b>{" "}
            {counting?.printToday !== null && counting?.printToday !== undefined
              ? <>ഇന്ന് {counting.printToday} jobs · pending {counting.printPending ?? "—"} · ഈ മാസം {counting.printMonth ?? "—"} jobs</>
              : "കിട്ടിയില്ല"}
            <br /><b>🎫 Travel Desk:</b>{" "}
            {counting?.travel
              ? <>ഇന്ന് {counting.travel.requestsToday} requests · booked ഇന്ന് {counting.travel.bookedToday} / ഈ മാസം {counting.travel.bookedMonth} · collection ഈ മാസം {formatRs(counting.travel.collectionMonth)} · portal commission ഈ മാസം {formatRs(counting.travel.commissionMonth)}{counting.travel.pendingNew ? ` · ${counting.travel.pendingNew} പുതിയത് pending` : ""}</>
              : "set ചെയ്തിട്ടില്ല (migration ബാക്കി)"}
            <br /><b>Customer Forms:</b>{" "}
            {counting?.formsToday !== null && counting?.formsToday !== undefined
              ? <>ഇന്ന് {counting.formsToday} submissions (24 മണിക്കൂർ കഴിഞ്ഞാൽ താനേ മായും)</>
              : "കിട്ടിയില്ല"}
          </p>
          <div className="mt-3 print:hidden">
            <Link className={btn} href="/dashboard/visitors">Visitors →</Link>
          </div>
        </div>

        <div className={card}>
          <h2 className="mb-2 text-base font-black">🧾 Centre Counting (ഇന്ന്)</h2>
          {centre?.available ? (
            <p className="text-sm leading-7 text-slate-600 dark:text-slate-300">
              <b>Entries:</b> ഇന്ന് {centre.todayEntries} · ഈ മാസം {centre.monthEntries}
              <br /><b>Collection:</b> ഇന്ന് {formatRs(centre.todayCollection)} · ഈ മാസം {formatRs(centre.monthCollection)}
              <br /><b>Credit pending ആകെ:</b> {formatRs(centre.creditPendingTotal)} ({centre.creditPendingCount} bills
              {centre.oldCreditCount > 0 ? `, ${centre.oldCreditCount} എണ്ണം 30+ ദിവസം` : ""})
              <br /><b>Wallet balance ആകെ:</b> {formatRs(centre.walletTotal)}{" "}
              {centre.walletTallyOk === false ? "⚠ tally വ്യത്യാസം" : "✓ tally"}
            </p>
          ) : (
            <p className="text-sm text-slate-500">Centre കണക്ക് ഇപ്പോൾ കിട്ടിയില്ല.</p>
          )}
          <div className="mt-3 print:hidden">
            <Link className={btn} href="/dashboard/staff-performance">Staff Performance →</Link>
          </div>
        </div>

        <div className={card}>
          <h2 className="mb-2 text-base font-black">⏳ Expiry / Renewal Dates</h2>
          {withCountdown.length === 0 && (
            <p className="text-sm leading-6 text-slate-500">
              Renewal dates ഒന്നും ചേർത്തിട്ടില്ല. Domain, SMS DLT, licence പോലുള്ളവ
              ചേർത്താൽ expiry-ക്ക് 45/30 ദിവസം മുമ്പ് alert വരും.
            </p>
          )}
          {withCountdown.map((r: any) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 border-b border-slate-100 py-2 text-sm last:border-0 dark:border-white/10">
              <div className="flex-1">
                <b>{r.label}</b> — {r.date}
                {r.note ? <small className="block text-xs text-slate-400">{r.note}</small> : null}
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-black ${
                r.daysLeft === null ? "bg-slate-200 text-slate-600"
                : r.daysLeft < 0 ? "bg-red-100 text-red-800"
                : r.daysLeft <= 30 ? "bg-red-100 text-red-800"
                : r.daysLeft <= 45 ? "bg-amber-100 text-amber-800"
                : "bg-emerald-100 text-emerald-800"}`}>
                {r.daysLeft === null ? "—" : r.daysLeft < 0 ? `${-r.daysLeft} ദിവസം കഴിഞ്ഞു` : `${r.daysLeft} ദിവസം ബാക്കി`}
              </span>
              {isAdmin && (
                <button className="text-xs font-black text-red-600 print:hidden" disabled={busy}
                  onClick={() => put({ renewals: renewals.filter((x) => x.id !== r.id) }, "Renewal date മായ്ച്ചു.")}>
                  മായ്ക്കൂ
                </button>
              )}
            </div>
          ))}
          {isAdmin && (
            <div className="mt-3 grid gap-2 print:hidden">
              <input value={renewalForm.label}
                onChange={(e) => setRenewalForm({ ...renewalForm, label: e.target.value })}
                placeholder="പേര് (ഉദാ: Domain akshayahelp.in)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold dark:border-white/20 dark:bg-white/5" />
              <div className="flex gap-2">
                <input type="date" value={renewalForm.date}
                  onChange={(e) => setRenewalForm({ ...renewalForm, date: e.target.value })}
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold dark:border-white/20 dark:bg-white/5" />
                <button className={btnPrimary} disabled={busy || !renewalForm.label.trim() || !renewalForm.date}
                  onClick={() => {
                    put({ renewals: [...renewals, {
                      id: `${Date.now()}`, label: renewalForm.label.trim(),
                      date: renewalForm.date, note: renewalForm.note.trim(),
                    }] }, "Renewal date ചേർത്തു ✅");
                    setRenewalForm({ label: "", date: "", note: "" });
                  }}>
                  ചേർക്കൂ
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      <p className="mt-4 rounded-xl bg-indigo-50 p-4 text-sm leading-6 text-indigo-950 dark:bg-indigo-950/60 dark:text-indigo-100">
        🔔 <b>Low-balance alerts ഒറ്റയിടത്ത്:</b> SMS balance കുറഞ്ഞാൽ, Drive നിറയാറായാൽ,
        AI limit തീർന്നാൽ, database 70% കടന്നാൽ, renewal date അടുത്താൽ — Analyzer
        തുറക്കുമ്പോൾ മുകളിൽ alert കാണാം. Analyzer Settings-ൽ ON/OFF ചെയ്യാം.
      </p>
    </div>
  );
}

function AccountsTab({ report }: any) {
  const centre = report.centre;
  if (!centre?.available)
    return (
      <p className={`${card} mt-4 text-sm font-bold`}>
        Centre കണക്ക് ഇപ്പോൾ കിട്ടിയില്ല — database connect ആയ ശേഷം വീണ്ടും നോക്കൂ.
      </p>
    );
  const row = (icon: string, body: React.ReactNode) => (
    <div className="flex gap-3 border-b border-slate-100 py-3 text-sm leading-6 last:border-0 dark:border-white/10">
      <span className="text-lg">{icon}</span><div>{body}</div>
    </div>
  );
  return (
    <div className={`${card} mt-4`}>
      <h2 className="mb-2 text-base font-black">🧾 Service Entry & കണക്ക് — തെറ്റുകൾ പിടിക്കാൻ</h2>
      {centre.walletTallyOk === false
        ? row("⚠️", <><b>Wallet tally-യിൽ വ്യത്യാസം ഉണ്ട്</b> —{" "}
            {centre.walletChecks.filter((w: any) => Math.abs(w.diff) > 0.01)
              .map((w: any) => `${w.name}: balance ${formatRs(w.current)}, transactions പ്രകാരം ${formatRs(w.expected)} (വ്യത്യാസം ${formatRs(w.diff)})`)
              .join("; ")}. Wallet Management-ൽ check ചെയ്യൂ.</>)
        : row("✅", <><b>Wallet tally ശരിയാണ്</b> — opening balance + transactions = ഇപ്പോഴത്തെ
            balance ({formatRs(centre.walletTotal)} ആകെ), എല്ലാ wallet-ലും ഒത്തുപോകുന്നു.</>)}
      {row("🛡️", <><b>Duplicate entry തടഞ്ഞ കണക്ക് record ചെയ്യുന്നില്ല</b> — site duplicate
        save തടയുന്നുണ്ട്, പക്ഷേ എത്ര തവണ എന്ന് ഇപ്പോൾ എണ്ണുന്നില്ല. അതുകൊണ്ട് ഇവിടെ
        കള്ളക്കണക്ക് കാണിക്കില്ല.</>)}
      {row("✏️", <><b>ഈ ആഴ്ച {centre.editedCount} bills edit ചെയ്തു, {centre.deletedThisWeek} delete/tombstone record ഉണ്ട്.</b>
        {centre.editedThisWeek.length > 0 && (
          <span className="block text-slate-500">
            {centre.editedThisWeek.map((e: any) =>
              `${e.billRef} — ${e.staff || "staff?"} · ${fmtDateTime(e.at)} · ${formatRs(e.amount)}`).join(" | ")}
          </span>
        )}</>)}
      {row(centre.oldCreditCount > 0 ? "⚠️" : "✅",
        <><b>{centre.oldCreditCount} credit 30 ദിവസത്തിലേറെയായി pending</b> — ആകെ{" "}
        {formatRs(centre.oldCreditTotal)}. മൊത്തം credit pending {formatRs(centre.creditPendingTotal)}{" "}
        ({centre.creditPendingCount} bills). Customer-നെ വിളിക്കാൻ Credit Details നോക്കൂ.</>)}
      {row("📱", <><b>ഈ ആഴ്ചത്തെ {centre.entriesWeekCount} entries-ൽ {centre.missingMobileWeek} എണ്ണത്തിൽ
        mobile number ഇല്ല</b> — SMS / WhatsApp അയക്കാൻ number വേണം.</>)}
      {row("🌙", <><b>രാത്രി 10-ന് ശേഷം / രാവിലെ 7-ന് മുമ്പ് ഈ ആഴ്ച {centre.afterHoursWeek} entries</b> —
        സാധാരണ സമയത്തിന് പുറത്തുള്ള entry ശ്രദ്ധിക്കാൻ.</>)}
      {row("👥", <><b>Staff-wise (ഈ മാസം):</b>{" "}
        {centre.topStaff.length
          ? centre.topStaff.map((s: any) => `${s.name} — ${s.count} entries`).join(" · ")
          : "record ഇല്ല"}.{" "}
        <Link href="/dashboard/staff-performance" className="font-black underline">Staff Performance →</Link></>)}
    </div>
  );
}
