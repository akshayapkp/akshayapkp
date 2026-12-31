"use client";

/* Admin Settings → Visitors Count (2026-12-31, Irfan directed the
 * controls live here): homepage footer counter ON/OFF, which numbers
 * show, and the auto-show threshold. Counting itself is always on
 * (privacy-safe, once/person/day) so the total is honest from day
 * one; the homepage display appears by itself once the threshold is
 * crossed. */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, Save } from "lucide-react";
import {
  DEFAULT_VISITORS_SETTINGS,
  formatCount,
  sanitizeVisitorsSettings,
  type VisitorsSettings,
} from "@/lib/visitors-core";

export default function VisitorsCountSettingsPage() {
  const [settings, setSettings] = useState<VisitorsSettings>(DEFAULT_VISITORS_SETTINGS);
  const [total, setTotal] = useState<number | null>(null);
  const [today, setToday] = useState<number | null>(null);
  const [online, setOnline] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/visitors?stats=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setSettings(sanitizeVisitorsSettings(data.settings));
        setTotal(Number(data.stats?.total) || 0);
        setToday(Number(data.stats?.today) || 0);
        setOnline(Number(data.stats?.online) || 0);
      })
      .catch(() => setNotice("Settings load ചെയ്യാൻ കഴിഞ്ഞില്ല. Refresh ചെയ്ത് നോക്കൂ."));
  }, []);

  const save = async () => {
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/visitors", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "Save failed.");
      setSettings(sanitizeVisitorsSettings(data.settings));
      if (typeof data.total === "number") setTotal(data.total);
      setNotice(
        data.show
          ? "Save ആയി ✅ Homepage footer-ൽ counter ഇപ്പോൾ customer-ക്ക് കാണാം."
          : "Save ആയി ✅ Threshold കടക്കുമ്പോൾ homepage-ൽ താനേ കാണിക്കും; അതുവരെ staff-ന് മാത്രം."
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  };

  const toggle = (
    label: string,
    hint: string,
    value: boolean,
    onChange: (v: boolean) => void
  ) => (
    <label className="flex items-center justify-between gap-3 text-sm font-black text-slate-700 dark:text-slate-200">
      <span>
        {label}
        <small className="block text-xs font-bold text-slate-400">{hint}</small>
      </span>
      <input
        type="checkbox"
        className="h-5 w-5 flex-none accent-sky-500"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );

  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
      <Link href="/dashboard/settings" className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400">
        <ArrowLeft size={16} /> Settings
      </Link>
      <h1 className="mt-3 flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
        <Eye className="text-sky-500" /> Visitors Count
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
        Customer homepage-ന്റെ താഴെ (footer) കാണിക്കുന്ന <b>visitors counter</b>.
        എണ്ണം തുടക്കം മുതൽ ശരിയായി എണ്ണും — fake number ഇല്ല. ചെറിയ എണ്ണം
        കാണിച്ചാൽ site ചെറുതാണെന്ന് തോന്നും, അതുകൊണ്ട് threshold കടന്ന
        ശേഷം മാത്രം താനേ കാണിക്കും.
      </p>

      {total !== null && (
        <p className="mt-4 rounded-xl bg-sky-50 p-3 text-sm font-bold text-sky-900 dark:bg-sky-950/60 dark:text-sky-100">
          ഇപ്പോൾ: ഇന്ന് {formatCount(today ?? 0)} പേർ · site-ൽ {formatCount(online ?? 0)} പേർ ·
          ആകെ {formatCount(total)}+ സന്ദർശകർ
        </p>
      )}

      <div className="mt-5 grid gap-4 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/5">
        {toggle(
          "Homepage-ൽ visitors counter കാണിക്കുക",
          "OFF ആക്കിയാൽ customer-ക്ക് ഒരിക്കലും കാണില്ല; staff dashboard-ൽ എണ്ണം തുടരും",
          settings.homepageEnabled,
          (v) => setSettings((s) => ({ ...s, homepageEnabled: v }))
        )}
        <div className="grid gap-4 border-t border-slate-100 pt-4 dark:border-white/10">
          {toggle("ഇന്ന് വന്നവർ", "ഇന്നത്തെ visitors എണ്ണം", settings.showToday,
            (v) => setSettings((s) => ({ ...s, showToday: v })))}
          {toggle("ആകെ സന്ദർശകർ (X+)", "തുടക്കം മുതലുള്ള ആകെ എണ്ണം, count-up animation-ഓടെ", settings.showTotal,
            (v) => setSettings((s) => ({ ...s, showTotal: v })))}
          {toggle("ഇപ്പോൾ site-ൽ ഉള്ളവർ", "Live online എണ്ണം (പച്ച dot-ഓടെ)", settings.showOnline,
            (v) => setSettings((s) => ({ ...s, showOnline: v })))}
        </div>

        <label className="grid gap-1 border-t border-slate-100 pt-4 text-sm font-bold text-slate-600 dark:border-white/10 dark:text-slate-300">
          എത്ര visitors കഴിഞ്ഞാൽ homepage-ൽ താനേ കാണിക്കണം (threshold)
          <input
            type="number" min="0" inputMode="numeric" placeholder="1000"
            value={settings.threshold || ""}
            onChange={(e) =>
              setSettings((s) => ({ ...s, threshold: Math.max(0, Number(e.target.value) || 0) }))
            }
            className="rounded-xl border border-slate-200 p-3 text-base outline-none focus:border-sky-400 dark:border-white/15 dark:bg-white/5"
          />
          <small className="text-xs font-bold text-slate-400">
            Default 1,000. 0 ഇട്ടാൽ ആദ്യ ദിവസം മുതൽ കാണിക്കും.
            {total !== null && settings.threshold > total
              ? ` ഇനി ${formatCount(settings.threshold - total)} പേർ കൂടി വന്നാൽ കാണിക്കും.`
              : ""}
          </small>
        </label>

        <button
          onClick={save} disabled={busy}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-black text-white hover:bg-sky-600 disabled:opacity-60"
        >
          <Save size={16} /> {busy ? "Saving…" : "Save ചെയ്യൂ"}
        </button>
        {notice && <p className="text-sm font-bold text-slate-600 dark:text-slate-300">{notice}</p>}
        <p className="text-xs leading-5 text-slate-400">
          വിശദമായ എണ്ണം (ആഴ്ച / മാസം / page-wise) Dashboard-ലെ{" "}
          <Link href="/dashboard/visitors" className="font-black underline">Visitors page</Link>-ൽ
          കാണാം. ഏത് staff-ന് കാണാം എന്ന് Feature Permissions-ൽ set ചെയ്യാം.
        </p>
      </div>
    </div>
  );
}
