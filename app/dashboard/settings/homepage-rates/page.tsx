"use client";

/* Admin Settings → Homepage Rates: on/off only. Gold = AKGSMA
 * Kerala board rate fetched automatically daily (no manual entry,
 * no estimate — Irfan 2026-12-31); currency/weather automatic too. */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Coins, Save } from "lucide-react";
import {
  DEFAULT_RATES_SETTINGS,
  formatInr,
  sanitizeRatesSettings,
  type HomepageRates,
  type HomepageRatesSettings,
} from "@/lib/homepage-rates-core";

export default function HomepageRatesSettingsPage() {
  const [settings, setSettings] = useState<HomepageRatesSettings>(DEFAULT_RATES_SETTINGS);
  const [rates, setRates] = useState<HomepageRates | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/homepage-rates")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setSettings(sanitizeRatesSettings(data.settings));
        setRates(data.rates ?? null);
      })
      .catch(() => setNotice("Settings load ചെയ്യാൻ കഴിഞ്ഞില്ല. Refresh ചെയ്ത് നോക്കൂ."));
  }, []);

  const save = async () => {
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/homepage-rates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "Save failed.");
      setSettings(sanitizeRatesSettings(data.settings));
      setNotice("Save ആയി ✅ Homepage-ൽ പുതിയ നിരക്ക് കാണാം.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tool-page-rise mx-auto w-full max-w-3xl p-4 sm:p-6">
      <Link href="/dashboard/settings" className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Settings
      </Link>
      <h1 className="mt-3 flex items-center gap-2 text-2xl font-black text-slate-900">
        <Coins className="text-amber-500" /> Homepage Rates
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-500">
        Customer homepage-ൽ മാത്രം കാണിക്കുന്ന <b>സ്വർണം · കറൻസി · കാലാവസ്ഥ</b> നിരക്കുകൾ.
        എല്ലാം automatic ആണ് — സ്വർണം <b>AKGSMA കേരള ബോർഡ് നിരക്ക്</b> ദിവസവും
        താനേ വരും, ആരും type ചെയ്യേണ്ടതില്ല. ബോർഡ് നിരക്ക് കിട്ടിയില്ലെങ്കിൽ
        സ്വർണ chip കാണിക്കില്ല, തെറ്റായ നിരക്ക് കാണിക്കില്ല.
      </p>

      <div className="mt-5 grid gap-4 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
        <label className="flex items-center justify-between gap-3 text-sm font-black text-slate-700">
          Homepage-ൽ നിരക്കുകൾ കാണിക്കുക
          <input
            type="checkbox" className="h-5 w-5 accent-amber-500"
            checked={settings.enabled}
            onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
          />
        </label>

        {rates?.gold && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-800">
            ഇപ്പോൾ homepage-ൽ: 1 ഗ്രാം {formatInr(rates.gold.perGram22k)} · 1 പവൻ {formatInr(rates.gold.perPavan22k)} (AKGSMA ബോർഡ് നിരക്ക്)
          </p>
        )}

        <button
          onClick={save} disabled={busy}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-black text-white hover:bg-amber-600 disabled:opacity-60"
        >
          <Save size={16} /> {busy ? "Saving…" : "Save ചെയ്യൂ"}
        </button>
        {notice && <p className="text-sm font-bold text-slate-600">{notice}</p>}
      </div>
    </div>
  );
}
