"use client";

/* Settings → SMS Notifications (2027-01-01).
 * Staff + admin (Irfan: staff must reach SMS/recharge when he is
 * not in office). Staff: wallet + recharge helper, templates
 * view, low-balance threshold edit. Admin-only (server-enforced
 * in /api/sms/admin): API key, master switch, event toggles, DLT
 * Sender/Entity/Template IDs, templates text, rate, monthly cap.
 * Master switch ships OFF. Selected notifications only — never
 * an SMS for every bill. */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MessageSquareText, Save } from "lucide-react";
import { showPopup } from "@/lib/components/AppPopup";
import {
  SMS_TEMPLATE_LABEL,
  normalizeSmsSettings,
  smsParts,
  type SmsSettings,
  type SmsTemplateType,
} from "@/lib/sms-core";
import Fast2SmsCard from "./Fast2SmsCard";

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-sky-400 dark:border-white/10 dark:bg-white/5 dark:text-white";
const cardCls =
  "rounded-3xl border border-slate-100 bg-white/95 p-4 shadow-sm dark:border-white/10 dark:bg-white/5 sm:p-5";

function Toggle({
  label, sub, value, onChange, disabled = false,
}: {
  label: string; sub: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean;
}) {
  return (
    <label className={`flex items-start justify-between gap-3 rounded-2xl border border-slate-100 p-3 dark:border-white/10 ${disabled ? "opacity-60" : "cursor-pointer"}`}>
      <span>
        <b className="block text-sm font-black text-slate-800 dark:text-white">{label}</b>
        <small className="text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">{sub}</small>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        disabled={disabled}
        onClick={(e) => { e.preventDefault(); if (!disabled) onChange(!value); }}
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${value ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`}
      >
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${value ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

export default function SmsSettingsPage() {
  const [settings, setSettings] = useState<SmsSettings | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/sms", { cache: "no-store" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || "SMS settings load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
      setSettings(normalizeSmsSettings(body.settings));
      setIsAdmin(body.isAdmin === true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "SMS settings load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      /* Admin: full settings. Staff: threshold only — server
       * ignores everything else in the body. */
      const r = await fetch(isAdmin ? "/api/sms/admin" : "/api/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: isAdmin ? "save-settings" : "save-staff-settings",
          settings,
        }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || "Save ചെയ്യാൻ കഴിഞ്ഞില്ല.");
      showPopup(body.message || "Save ആയി ✅", "success");
    } catch (e) {
      showPopup(e instanceof Error ? e.message : "Save ചെയ്യാൻ കഴിഞ്ഞില്ല.", "error");
    } finally {
      setSaving(false);
    }
  };

  const patch = (partial: Partial<SmsSettings>) =>
    setSettings((prev) => (prev ? normalizeSmsSettings({ ...prev, ...partial }) : prev));

  return (
    <div className="luxury-portal staff-fill mx-auto w-full max-w-[1200px] space-y-4 p-4 sm:p-5 lg:p-6">
      <header>
        <Link
          href={isAdmin === false ? "/sms-notifications" : "/dashboard/settings"}
          className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400"
        >
          <ArrowLeft size={16} /> {isAdmin === false ? "SMS Notifications" : "Settings"}
        </Link>
        <h1 className="mt-2 flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
          <MessageSquareText className="text-sky-500" /> SMS Notifications — Settings
        </h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500 dark:text-slate-400">
          തിരഞ്ഞെടുത്ത അറിയിപ്പുകൾക്ക് മാത്രം SMS. <b>ഓരോ bill-നും SMS ഇല്ല.</b>{" "}
          Master switch OFF ആയിരിക്കുന്നിടത്തോളം ഒരു SMS-ഉം പോകില്ല, ചെലവും ഇല്ല.
        </p>
      </header>

      {error && <p className="rounded-2xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p>}
      {isAdmin === false && (
        <p className="rounded-2xl bg-amber-50 p-4 text-sm font-bold leading-6 text-amber-900">
          Staff settings: താഴെ <b>wallet balance + Recharge (UPI)</b> ഉപയോഗിക്കാം,
          <b> low-balance warning തുക</b> മാറ്റാം, templates കാണാം. API key, master switch,
          event toggles, DLT details, templates text, നിരക്ക്, monthly cap എന്നിവ
          <b> admin മാത്രമേ</b> മാറ്റൂ — അതുകൊണ്ട് അവ ഇവിടെ read-only ആണ്.
          SMS അയക്കാൻ Tools → SMS Notifications ഉപയോഗിക്കൂ.
        </p>
      )}

      {settings && (
        <>
          <section className={cardCls}>
            <h2 className="text-base font-black text-slate-900 dark:text-white">Master switch &amp; events</h2>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <Toggle
                label="SMS master switch"
                sub="ON ആക്കിയാൽ മാത്രമേ ശരിക്കുള്ള SMS പോകൂ. Setup കഴിയുന്നത് വരെ OFF വെക്കൂ."
                value={settings.enabled}
                onChange={(v) => patch({ enabled: v })}
                disabled={isAdmin === false}
              />
              <Toggle
                label="Work Ready SMS"
                sub="ജോലി/document ready ആയാൽ customer-ന് അറിയിപ്പ്."
                value={settings.events.workReady}
                onChange={(v) => patch({ events: { ...settings.events, workReady: v } })}
                disabled={isAdmin === false}
              />
              <Toggle
                label="Bulk Announcement SMS"
                sub="പുതിയ അറിയിപ്പുകൾ തിരഞ്ഞെടുത്ത customers-ന് ഒരുമിച്ച്."
                value={settings.events.bulkAnnouncement}
                onChange={(v) => patch({ events: { ...settings.events, bulkAnnouncement: v } })}
                disabled={isAdmin === false}
              />
              <Toggle
                label="Travel Update SMS"
                sub="Travel Desk quote / booked / ticket sent ആയാൽ customer-ന് അറിയിപ്പ്. Travel Desk settings-ലെ SMS toggle-ഉം ON വേണം."
                value={settings.events.travelUpdate}
                onChange={(v) => patch({ events: { ...settings.events, travelUpdate: v } })}
                disabled={isAdmin === false}
              />
              <Toggle
                label="Credit Reminder SMS"
                sub="ബാക്കി തുക ഓർമ്മപ്പെടുത്തൽ. Default OFF — വേണമെങ്കിൽ മാത്രം ON ആക്കൂ."
                value={settings.events.creditReminder}
                onChange={(v) => patch({ events: { ...settings.events, creditReminder: v } })}
                disabled={isAdmin === false}
              />
            </div>
            <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs font-semibold leading-5 text-slate-500 dark:bg-white/5 dark:text-slate-400">
              Bill SMS എന്ന option തന്നെയില്ല — ദിവസത്തെ എല്ലാ bill-നും SMS അയച്ചാൽ ചെലവ് കൂടും
              എന്ന് Irfan തീരുമാനിച്ചതാണ്. Staff ഓരോ SMS-ഉം ചെലവ് കണ്ട് confirm ചെയ്താലേ പോകൂ.
            </p>
          </section>

          <section className={cardCls}>
            <h2 className="text-base font-black text-slate-900 dark:text-white">DLT details &amp; ചെലവ് നിയന്ത്രണം</h2>
            <p className="mt-1 text-sm font-semibold leading-6 text-slate-500 dark:text-slate-400">
              India-യിൽ business SMS-ന് DLT registration (വർഷം ഏകദേശം ₹5,900 GST അടക്കം,
              എല്ലാ വർഷവും renew ചെയ്യണം), Sender ID, approve ആയ templates എന്നിവ വേണം.
              Fast2SMS team DLT registration-ന് free ആയി സഹായിക്കും.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Sender ID (ഉദാ: AKSHYA)</span>
                <input disabled={isAdmin === false} className={inputCls} value={settings.senderId} onChange={(e) => patch({ senderId: e.target.value.toUpperCase() })} placeholder="AKSHYA" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">DLT Entity ID</span>
                <input disabled={isAdmin === false} className={inputCls} value={settings.dltEntityId} onChange={(e) => patch({ dltEntityId: e.target.value })} placeholder="DLT-യിൽ നിന്ന് കിട്ടുന്ന ID" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">ഒരു SMS നിരക്ക് ₹</span>
                <input disabled={isAdmin === false} className={inputCls} inputMode="decimal" value={settings.ratePerSms} onChange={(e) => patch({ ratePerSms: Number(e.target.value) || 0.25 })} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Monthly cap (SMS parts)</span>
                <input disabled={isAdmin === false} className={inputCls} inputMode="numeric" value={settings.monthlyCap} onChange={(e) => patch({ monthlyCap: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Low balance warning ₹-ൽ താഴെ</span>
                <input className={inputCls} inputMode="numeric" value={settings.lowBalanceThreshold} onChange={(e) => patch({ lowBalanceThreshold: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
              </label>
            </div>
          </section>

          <section className={cardCls}>
            <h2 className="text-base font-black text-slate-900 dark:text-white">Message templates</h2>
            <p className="mt-1 text-sm font-semibold leading-6 text-slate-500 dark:text-slate-400">
              {"{name}"} {"{service}"} {"{amount}"} {"{message}"} എന്നിവ automatic ആയി നിറയും.
              ശരിക്കുള്ള SMS DLT-യിൽ approve ആയ template text തന്നെ ആയിരിക്കണം —
              അതുകൊണ്ട് DLT template approve ആയ ശേഷം ഇവിടത്തെ text അതേപടി ആക്കി,
              Template ID ചേർക്കൂ. ചെറിയ English/Manglish text ആയാൽ 1 SMS (160 അക്ഷരം) മതി;
              മലയാളം അക്ഷരമായാൽ 70 അക്ഷരത്തിന് 1 SMS, ചെലവ് കൂടും.
              {isAdmin === false &&
                " Staff-ന് templates കാണാം, മാറ്റാൻ പറ്റില്ല — ഒരു അക്ഷരം മാറിയാലും DLT template-മായി ചേരാതെ SMS fail ആകും, failed SMS-ന് പൈസ തിരികെ കിട്ടില്ല. മാറ്റം വേണമെങ്കിൽ admin-നോട് പറയൂ."}
            </p>
            <div className="mt-3 space-y-4">
              {(Object.keys(SMS_TEMPLATE_LABEL) as SmsTemplateType[]).map((type) => {
                const tpl = settings.templates[type];
                const parts = smsParts(tpl.text);
                return (
                  <div key={type} className="rounded-2xl border border-slate-100 p-3 dark:border-white/10">
                    <p className="text-sm font-black text-slate-800 dark:text-white">{SMS_TEMPLATE_LABEL[type]}</p>
                    <textarea
                      readOnly={isAdmin === false}
                      className={inputCls + " mt-2 min-h-16"}
                      value={tpl.text}
                      onChange={(e) =>
                        patch({ templates: { ...settings.templates, [type]: { ...tpl, text: e.target.value } } })
                      }
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <input
                        readOnly={isAdmin === false}
                        className={inputCls + " w-64"}
                        placeholder="DLT Template ID"
                        value={tpl.dltTemplateId}
                        onChange={(e) =>
                          patch({ templates: { ...settings.templates, [type]: { ...tpl, dltTemplateId: e.target.value } } })
                        }
                      />
                      <span className={`text-xs font-bold ${parts.parts > 1 || parts.unicode ? "text-amber-700" : "text-slate-400"}`}>
                        {parts.chars} അക്ഷരം · {parts.parts} SMS part{parts.unicode ? " · മലയാളം (Unicode) — ചെലവ് കൂടും" : ""}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <button
            disabled={saving}
            onClick={save}
            className="inline-flex items-center gap-2 rounded-full bg-sky-600 px-6 py-3 text-sm font-black text-white shadow-sm hover:bg-sky-500 disabled:opacity-40"
          >
            <Save size={16} />{" "}
            {isAdmin === false
              ? "Low-balance warning തുക save ചെയ്യൂ"
              : "SMS settings save ചെയ്യൂ"}
          </button>

          <Fast2SmsCard ratePerSms={settings.ratePerSms} lowBalanceThreshold={settings.lowBalanceThreshold} />
        </>
      )}
    </div>
  );
}
