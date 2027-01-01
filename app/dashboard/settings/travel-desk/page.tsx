"use client";

/* Admin Settings → Travel Desk (2027-01-01).
 * Per-mode on/off (homepage card + customer form follow it; all
 * off hides the card), new-request bell/sound, SMS toggle (honest
 * not-set-up until the SMS feature merges), bus/flight service
 * charges. Train charge is IRCTC-capped (₹20/₹40) and not editable.
 * Saving is admin-only on the server. */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Save, Ticket } from "lucide-react";
import {
  DEFAULT_TRAVEL_SETTINGS,
  sanitizeTravelSettings,
  type TravelSettings,
} from "@/lib/travel-desk-core";

export default function TravelDeskSettingsPage() {
  const [settings, setSettings] = useState<TravelSettings>(DEFAULT_TRAVEL_SETTINGS);
  const [setupRequired, setSetupRequired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/travel-desk/staff", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setSettings(sanitizeTravelSettings(data.settings));
        setSetupRequired(data.setupRequired === true);
      })
      .catch(() => setNotice("Settings load ചെയ്യാൻ കഴിഞ്ഞില്ല. Refresh ചെയ്ത് നോക്കൂ."));
  }, []);

  const save = async () => {
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/travel-desk/staff", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "Save failed.");
      setSettings(sanitizeTravelSettings(data.settings));
      setNotice("Save ആയി ✅ Homepage card-ഉം customer form-ഉം ഈ settings അനുസരിച്ച് മാറും.");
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
    onChange: (v: boolean) => void,
    disabled = false,
  ) => (
    <label className={`flex items-center justify-between gap-3 text-sm font-black text-slate-700 dark:text-slate-200 ${disabled ? "opacity-60" : ""}`}>
      <span>
        {label}
        <small className="block text-xs font-bold leading-5 text-slate-400">{hint}</small>
      </span>
      <input
        type="checkbox"
        className="h-5 w-5 flex-none accent-emerald-500"
        checked={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );

  const allOff = !settings.busEnabled && !settings.trainEnabled && !settings.flightEnabled;

  return (
    <div className="tool-page-rise mx-auto w-full max-w-3xl p-4 sm:p-6">
      <Link href="/dashboard/settings" className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400">
        <ArrowLeft size={16} /> Settings
      </Link>
      <h1 className="mt-3 flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
        <Ticket className="text-orange-500" /> Travel Desk — ടിക്കറ്റ് ബുക്കിംഗ്
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
        Bus (KSRTC + Private), Train, Flight ticket booking requests. Customer
        homepage card വഴി request അയക്കും, staff CSC Safar / KSRTC / SeatSeller
        portal-ൽ book ചെയ്ത് WhatsApp-ൽ ticket കൊടുക്കും.
      </p>

      {setupRequired && (
        <p className="mt-4 rounded-xl bg-amber-50 p-3.5 text-sm font-bold leading-6 text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
          ⚠️ Setup കഴിഞ്ഞിട്ടില്ല: Supabase-ൽ{" "}
          <code className="rounded bg-white/70 px-1.5 py-0.5 dark:bg-black/30">
            20270101_travel_desk.sql
          </code>{" "}
          migration run ചെയ്ത ശേഷമേ customer requests വരൂ. Settings ഇപ്പോൾ തന്നെ save ചെയ്യാം.
        </p>
      )}

      <div className="mt-5 grid gap-4 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/5">
        {toggle("🚌 Bus booking (KSRTC + Private)",
          "OFF ആക്കിയാൽ customer form-ൽ Bus card കാണില്ല",
          settings.busEnabled,
          (v) => setSettings((s) => ({ ...s, busEnabled: v })))}
        {toggle("🚆 Train booking",
          "OFF ആക്കിയാൽ customer form-ൽ Train card കാണില്ല",
          settings.trainEnabled,
          (v) => setSettings((s) => ({ ...s, trainEnabled: v })))}
        {toggle("✈️ Flight booking",
          "OFF ആക്കിയാൽ customer form-ൽ Flight card കാണില്ല",
          settings.flightEnabled,
          (v) => setSettings((s) => ({ ...s, flightEnabled: v })))}
        {allOff && (
          <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-800 dark:bg-red-500/10 dark:text-red-200">
            മൂന്നും OFF ആണ് — homepage-ലെ &quot;ടിക്കറ്റ് ബുക്കിംഗ്&quot; card customer-ക്ക് കാണില്ല.
          </p>
        )}
        <div className="grid gap-4 border-t border-slate-100 pt-4 dark:border-white/10">
          {toggle("🔔 പുതിയ request വന്നാൽ bell + ശബ്ദം",
            "Staff Travel Desk page തുറന്നിരിക്കുമ്പോൾ പുതിയ request വന്നാൽ അറിയിക്കും",
            settings.bellSound,
            (v) => setSettings((s) => ({ ...s, bellSound: v })))}
          {toggle("📱 Customer-ന് SMS അയക്കുക",
            "ON ആക്കിയാൽ Quote Sent / Booked / Ticket Sent ആകുമ്പോൾ customer-ന് SMS പോകും — SMS Settings-ൽ master switch, Fast2SMS key, DLT template എന്നിവ set up ചെയ്ത ശേഷം മാത്രം. അതുവരെ SMS പോകില്ല.",
            settings.smsEnabled,
            (v) => setSettings((s) => ({ ...s, smsEnabled: v })))}
        </div>
      </div>

      <div className="mt-4 grid gap-4 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/5">
        <h2 className="text-base font-black text-slate-800 dark:text-white">💰 Service Charge</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-bold text-slate-600 dark:text-slate-300">
            🚌 Bus (per ticket) ₹
            <input type="number" min="0" inputMode="numeric" value={settings.busCharge}
              onChange={(e) => setSettings((s) => ({ ...s, busCharge: Math.max(0, Number(e.target.value) || 0) }))}
              className="rounded-xl border border-slate-200 p-3 text-base outline-none focus:border-orange-400 dark:border-white/15 dark:bg-white/5" />
          </label>
          <label className="grid gap-1 text-sm font-bold text-slate-600 dark:text-slate-300">
            ✈️ Flight (per passenger) ₹
            <input type="number" min="0" inputMode="numeric" value={settings.flightCharge}
              onChange={(e) => setSettings((s) => ({ ...s, flightCharge: Math.max(0, Number(e.target.value) || 0) }))}
              className="rounded-xl border border-slate-200 p-3 text-base outline-none focus:border-orange-400 dark:border-white/15 dark:bg-white/5" />
          </label>
        </div>
        <p className="rounded-xl bg-amber-50 p-3 text-sm font-semibold leading-6 text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
          🚆 <b>Train:</b> IRCTC നിയമപ്രകാരം service charge പരിധിയുണ്ട് — non-AC <b>₹20</b>,
          AC <b>₹40</b> per PNR. അതിൽ കൂടുതൽ വാങ്ങാൻ പാടില്ല, അതുകൊണ്ട് train charge
          site തനിയെ കണക്കാക്കും (ഇവിടെ മാറ്റാൻ പറ്റില്ല).
        </p>
        <p className="text-xs font-bold leading-5 text-slate-400">
          ഈ tool Feature Permissions-ൽ തനിയെ വരും — ഏത് staff-ന് കാണാം എന്ന്
          admin അവിടെ തീരുമാനിക്കും. Booking എണ്ണവും collection-ഉം Website
          Analyzer counting-ൽ ചേർക്കാൻ registry-യിൽ ഉണ്ട്.
        </p>
      </div>

      {notice && (
        <p className="mt-4 rounded-xl bg-emerald-50 p-3.5 text-sm font-bold leading-6 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-100">
          {notice}
        </p>
      )}
      <button type="button" onClick={save} disabled={busy}
        className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 px-6 py-3 text-sm font-extrabold text-white shadow transition hover:-translate-y-0.5 disabled:opacity-50">
        <Save size={16} /> {busy ? "Save ചെയ്യുന്നു…" : "Save ചെയ്യൂ"}
      </button>
    </div>
  );
}
