"use client";

/* SMS Notifications staff tool (2027-01-01).
 * Selected notifications only — work ready, bulk announcements,
 * optional credit reminder. NEVER an SMS for every bill.
 * Master switch ships OFF; send is blocked server-side until
 * admin sets up Fast2SMS + DLT and switches it ON. Every send
 * shows recipients x parts x rate cost and needs confirm.
 * Wallet balance + UPI recharge helper live on this page too
 * (Fast2SmsCard) so staff can recharge when admin is away;
 * API key section inside it is admin-only. */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle, CheckCircle2, MessageSquareText, Search, Send, Settings2, Users,
} from "lucide-react";
import { confirmPopup, showPopup } from "@/lib/components/AppPopup";
import {
  SMS_TEMPLATE_LABEL,
  cleanRecipients,
  estimateSmsCost,
  fillSmsTemplate,
  normalizeIndianMobile,
  normalizeSmsSettings,
  smsParts,
  type SmsSettings,
  type SmsTemplateType,
} from "@/lib/sms-core";
import Fast2SmsCard from "@/app/dashboard/settings/sms/Fast2SmsCard";

interface Customer { name: string; mobile: string; balance: number }
interface LogRow {
  id: number; created_at: string; staff_name: string; sms_type: string;
  recipients_count: number; total_parts: number; estimated_cost: number;
  status: string; message_preview: string;
}
interface SmsData {
  settings: SmsSettings; hasApiKey: boolean; maskedHint: string | null;
  log: LogRow[]; logReady: boolean; usedPartsThisMonth: number; monthCost?: number; isAdmin: boolean;
}

function loadCustomers(): Customer[] {
  const readArr = (key: string) => {
    try {
      const v = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(v) ? v : [];
    } catch { return []; }
  };
  const map = new Map<string, Customer>();
  const add = (name: string, mobile: string, balance = 0) => {
    const cleanMobile = normalizeIndianMobile(mobile);
    const cleanName = String(name || "").trim();
    if (!cleanMobile || !cleanName || cleanName.toLowerCase() === "walk-in") return;
    const key = `${cleanMobile}-${cleanName.toLowerCase()}`;
    const existing = map.get(key);
    map.set(key, { name: cleanName, mobile: cleanMobile, balance: Math.max(balance, existing?.balance || 0) });
  };
  for (const c of readArr("managedCustomers")) add(c?.name, c?.mobile, Number(c?.balance) || 0);
  for (const e of readArr("serviceEntries"))
    add(e?.customerName || e?.name, e?.customerPhone || e?.phone || e?.mobile);
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-sky-400 dark:border-white/10 dark:bg-white/5 dark:text-white";
const cardCls =
  "rounded-3xl border border-slate-100 bg-white/95 p-4 shadow-sm dark:border-white/10 dark:bg-white/5 sm:p-5";

export default function SmsTool() {
  const params = useSearchParams();
  const [data, setData] = useState<SmsData | null>(null);
  const [error, setError] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [mode, setMode] = useState<"single" | "bulk">(
    params.get("template") === "announcement" ? "bulk" : "single",
  );
  const [type, setType] = useState<SmsTemplateType>(
    params.get("template") === "announcement" ? "announcement" : "work_ready",
  );
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [singleName, setSingleName] = useState(params.get("name") || "");
  const [singleMobile, setSingleMobile] = useState(params.get("mobile") || "");
  const [service, setService] = useState(params.get("service") || "");
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/sms", { cache: "no-store" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || "SMS page load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
      setData({ ...body, settings: normalizeSmsSettings(body.settings) });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "SMS page load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void load();
      setCustomers(loadCustomers());
    }, 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const settings = data?.settings;
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return customers.filter(
      (c) => !q || c.name.toLowerCase().includes(q) || (digits && c.mobile.includes(digits)),
    );
  }, [customers, search]);

  const recipients = useMemo(() => {
    if (mode === "single") return [{ name: singleName, mobile: singleMobile }];
    return customers
      .filter((c) => selected.has(`${c.mobile}-${c.name.toLowerCase()}`))
      .map((c) => ({ name: c.name, mobile: c.mobile }));
  }, [mode, singleName, singleMobile, customers, selected]);

  const cleaned = useMemo(() => cleanRecipients(recipients), [recipients]);
  const template = settings?.templates[type];
  const vars = { service, amount, message, name: singleName };
  const preview = template
    ? fillSmsTemplate(template.text, { ...vars, name: cleaned.valid[0]?.name || singleName })
    : "";
  const parts = smsParts(preview);
  const estimate = estimateSmsCost(cleaned.valid.length, parts.parts, settings?.ratePerSms || 0.25);
  const capRemaining = settings
    ? Math.max(0, settings.monthlyCap - (data?.usedPartsThisMonth || 0))
    : 0;
  const monthCost = data?.monthCost ?? 0;

  const toggleCustomer = (c: Customer) => {
    const key = `${c.mobile}-${c.name.toLowerCase()}`;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const send = async (mock = false) => {
    if (!settings) return;
    const ok = await confirmPopup(
      `${mock ? "Test (mock) SMS — ശരിക്കുള്ള SMS പോകില്ല.\n\n" : ""}` +
        `${cleaned.valid.length} പേർക്ക് SMS അയക്കട്ടെ?\n` +
        `Message: ${parts.parts} part × ${cleaned.valid.length} പേർ = ${estimate.totalParts} SMS\n` +
        `ഏകദേശ ചെലവ്: ₹${estimate.estimatedCost.toFixed(2)}` +
        (cleaned.skippedInvalid + cleaned.skippedDuplicate > 0
          ? `\nഒഴിവാക്കിയത്: ${cleaned.skippedInvalid} തെറ്റായ number, ${cleaned.skippedDuplicate} duplicate`
          : ""),
      { confirmLabel: mock ? "Test send" : "SMS അയക്കൂ", cancelLabel: "വേണ്ട" },
    );
    if (!ok) return;
    setSending(true);
    try {
      const r = await fetch("/api/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, recipients, vars, mock }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || "SMS അയക്കാൻ കഴിഞ്ഞില്ല.");
      showPopup(body.message || "SMS അയച്ചു ✅", "success");
      await load();
    } catch (e) {
      showPopup(e instanceof Error ? e.message : "SMS അയക്കാൻ കഴിഞ്ഞില്ല.", "error");
    } finally {
      setSending(false);
    }
  };

  if (error && !data) {
    return (
      <div className="luxury-portal mx-auto w-full max-w-3xl p-4 sm:p-6">
        <p className="rounded-2xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p>
      </div>
    );
  }

  return (
    <div className="luxury-portal staff-fill mx-auto w-full max-w-[1500px] space-y-4 p-4 sm:p-5 lg:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
            <MessageSquareText className="text-sky-500" /> SMS Notifications
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500 dark:text-slate-400">
            തിരഞ്ഞെടുത്ത അറിയിപ്പുകൾക്ക് മാത്രം SMS — ജോലി ready ആയാൽ, പുതിയ അറിയിപ്പുകൾ,
            ബാക്കി ഓർമ്മപ്പെടുത്തൽ. <b>ഓരോ bill-നും SMS ഇല്ല</b> (ചെലവ് കൂടും).
          </p>
        </div>
        <Link
          href="/dashboard/settings/sms"
          className="inline-flex items-center gap-2 rounded-full bg-sky-600 px-4 py-2 text-sm font-black text-white shadow-sm hover:bg-sky-500"
        >
          <Settings2 size={16} /> SMS Settings
        </Link>
      </header>

      {settings && !settings.enabled && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold leading-6 text-amber-900">
          <AlertTriangle className="mt-0.5 shrink-0" size={18} />
          <span>
            SMS ഇപ്പോൾ <b>OFF</b> ആണ് — ഇവിടെ നിന്ന് SMS ഒന്നും പോകില്ല. Admin Fast2SMS key-ഉം
            DLT details-ഉം Settings-ൽ ചേർത്ത് master switch ON ആക്കിയ ശേഷം മാത്രമേ SMS പോകൂ.
            അതുവരെ message preview-ഉം ചെലവും നോക്കാം.
          </span>
        </div>
      )}
      {settings?.enabled && !data?.hasApiKey && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold leading-6 text-amber-900">
          <AlertTriangle className="mt-0.5 shrink-0" size={18} />
          <span>Master switch ON ആണ്, പക്ഷേ Fast2SMS API key save ചെയ്തിട്ടില്ല. Settings → Connections-ൽ key ചേർക്കൂ.</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["ഈ മാസം അയച്ച SMS", `${data?.usedPartsThisMonth ?? "…"} parts`],
          ["ഈ മാസത്തെ ഏകദേശ ചെലവ്", `₹${monthCost.toFixed(2)}`],
          ["Monthly cap ബാക്കി", settings ? `${capRemaining} / ${settings.monthlyCap}` : "…"],
          ["ഒരു SMS നിരക്ക്", settings ? `₹${settings.ratePerSms}` : "…"],
        ].map(([label, value]) => (
          <div key={label} className={cardCls + " text-center"}>
            <b className="block text-xl font-black text-slate-900 dark:text-white">{value}</b>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{label}</span>
          </div>
        ))}
      </div>

      {/* Wallet + recharge for staff (admin away ആയാലും recharge ചെയ്യാം) */}
      <Fast2SmsCard
        ratePerSms={settings?.ratePerSms || 0.25}
        lowBalanceThreshold={settings?.lowBalanceThreshold ?? 100}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Recipients */}
        <section className={cardCls}>
          <div className="mb-3 flex gap-2">
            {(["single", "bulk"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`rounded-full px-4 py-2 text-sm font-black ${
                  mode === m ? "bg-sky-600 text-white" : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300"
                }`}
              >
                {m === "single" ? "ഒരാൾക്ക്" : "Bulk (കുറെ പേർക്ക്)"}
              </button>
            ))}
          </div>

          {mode === "single" ? (
            <div className="space-y-3">
              <label className="relative block">
                <Search className="absolute left-3 top-3 text-slate-400" size={16} />
                <input
                  className={inputCls + " pl-9"}
                  placeholder="Customer പേര് / mobile തിരയൂ…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              {search && (
                <div className="max-h-44 overflow-auto rounded-xl border border-slate-100 dark:border-white/10">
                  {filtered.slice(0, 30).map((c) => (
                    <button
                      key={`${c.mobile}-${c.name}`}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-semibold hover:bg-sky-50 dark:hover:bg-white/5"
                      onClick={() => { setSingleName(c.name); setSingleMobile(c.mobile); setSearch(""); }}
                    >
                      <span>{c.name}</span>
                      <span className="font-mono text-xs text-slate-500">{c.mobile}</span>
                    </button>
                  ))}
                  {filtered.length === 0 && (
                    <p className="px-3 py-3 text-sm font-semibold text-slate-400">ആരെയും കണ്ടില്ല. താഴെ number നേരിട്ട് അടിക്കാം.</p>
                  )}
                </div>
              )}
              <input className={inputCls} placeholder="പേര് (name)" value={singleName} onChange={(e) => setSingleName(e.target.value)} />
              <input className={inputCls} placeholder="Mobile number (10 അക്കം)" inputMode="tel" value={singleMobile} onChange={(e) => setSingleMobile(e.target.value)} />
              {singleMobile && !normalizeIndianMobile(singleMobile) && (
                <p className="text-xs font-bold text-rose-600">Mobile number ശരിയല്ല — 6-9-ൽ തുടങ്ങുന്ന 10 അക്കം വേണം.</p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <label className="relative block">
                <Search className="absolute left-3 top-3 text-slate-400" size={16} />
                <input
                  className={inputCls + " pl-9"}
                  placeholder="Customer പേര് / mobile തിരയൂ…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
                <button
                  className="rounded-full bg-sky-100 px-3 py-1.5 text-sky-800"
                  onClick={() =>
                    setSelected(new Set(filtered.map((c) => `${c.mobile}-${c.name.toLowerCase()}`)))
                  }
                >
                  കാണുന്ന എല്ലാവരെയും തിരഞ്ഞെടുക്കൂ ({filtered.length})
                </button>
                <button className="rounded-full bg-slate-100 px-3 py-1.5 text-slate-600" onClick={() => setSelected(new Set())}>
                  Clear
                </button>
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                  <Users size={15} /> തിരഞ്ഞെടുത്തത്: {selected.size} പേർ
                </span>
              </div>
              <div className="max-h-72 overflow-auto rounded-xl border border-slate-100 dark:border-white/10">
                {filtered.slice(0, 300).map((c) => {
                  const key = `${c.mobile}-${c.name.toLowerCase()}`;
                  return (
                    <label key={key} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm font-semibold hover:bg-sky-50 dark:hover:bg-white/5">
                      <input type="checkbox" checked={selected.has(key)} onChange={() => toggleCustomer(c)} className="h-4 w-4 accent-sky-600" />
                      <span className="flex-1">{c.name}</span>
                      <span className="font-mono text-xs text-slate-500">{c.mobile}</span>
                    </label>
                  );
                })}
                {filtered.length === 0 && (
                  <p className="px-3 py-3 text-sm font-semibold text-slate-400">Customer list-ൽ ആരുമില്ല / തിരച്ചിലിൽ കണ്ടില്ല.</p>
                )}
              </div>
              <p className="text-xs font-semibold text-slate-400">
                ഒരേ number രണ്ടു തവണ വന്നാൽ ഒരെണ്ണം മാത്രം അയക്കും (duplicate ഒഴിവാക്കും).
              </p>
            </div>
          )}
        </section>

        {/* Compose + preview */}
        <section className={cardCls}>
          <label className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-400">Message type</label>
          <select className={inputCls} value={type} onChange={(e) => setType(e.target.value as SmsTemplateType)}>
            {(Object.keys(SMS_TEMPLATE_LABEL) as SmsTemplateType[]).map((t) => (
              <option key={t} value={t}>{SMS_TEMPLATE_LABEL[t]}</option>
            ))}
          </select>

          <div className="mt-3 space-y-3">
            {type === "work_ready" && (
              <input className={inputCls} placeholder="Service (ഉദാ: PAN Card)" value={service} onChange={(e) => setService(e.target.value)} />
            )}
            {type === "credit_reminder" && (
              <input className={inputCls} placeholder="ബാക്കി തുക ₹ (amount)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            )}
            {(type === "announcement" || type === "custom") && (
              <textarea
                className={inputCls + " min-h-24"}
                placeholder="അറിയിപ്പ് എഴുതൂ (ചെറുതായി, English/Manglish ആയാൽ 1 SMS മതി)"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            )}
          </div>

          <div className="mt-4 rounded-2xl bg-sky-50 p-4 dark:bg-sky-950/40">
            <p className="text-xs font-black uppercase tracking-wide text-sky-700 dark:text-sky-300">Preview</p>
            <p className="mt-1 whitespace-pre-wrap text-sm font-semibold leading-6 text-slate-800 dark:text-slate-100">
              {preview || "—"}
            </p>
            <p className="mt-2 text-xs font-bold text-slate-500 dark:text-slate-400">
              {parts.chars} അക്ഷരം · {parts.parts} SMS part · {cleaned.valid.length} പേർ ·{" "}
              ആകെ {estimate.totalParts} SMS · ഏകദേശ ചെലവ് ₹{estimate.estimatedCost.toFixed(2)}
            </p>
            {parts.unicode && (
              <p className="mt-1 text-xs font-bold text-amber-700">
                ⚠️ മലയാളം അക്ഷരങ്ങൾ ഉള്ളതിനാൽ ഒരു SMS-ൽ 70 അക്ഷരം മാത്രം — ചെലവ് {parts.parts} ഇരട്ടി ആകും.
                English/Manglish ആയാൽ 160 അക്ഷരം ഒരു SMS-ൽ വരും.
              </p>
            )}
            {(cleaned.skippedInvalid > 0 || cleaned.skippedDuplicate > 0) && (
              <p className="mt-1 text-xs font-bold text-slate-500">
                ഒഴിവാക്കും: {cleaned.skippedInvalid} തെറ്റായ number, {cleaned.skippedDuplicate} duplicate.
              </p>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              disabled={sending || cleaned.valid.length === 0}
              onClick={() => send(false)}
              className="inline-flex items-center gap-2 rounded-full bg-sky-600 px-5 py-2.5 text-sm font-black text-white shadow-sm hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send size={16} /> SMS അയക്കൂ
            </button>
            {data?.isAdmin && (
              <button
                disabled={sending || cleaned.valid.length === 0}
                onClick={() => send(true)}
                className="rounded-full bg-slate-100 px-4 py-2.5 text-sm font-black text-slate-600 hover:bg-slate-200 disabled:opacity-40 dark:bg-white/10 dark:text-slate-300"
              >
                Test (mock) send
              </button>
            )}
          </div>
          <p className="mt-2 text-xs font-semibold leading-5 text-slate-400">
            അയക്കുന്നതിന് മുമ്പ് എത്ര പേർ, എത്ര SMS, എത്ര ചെലവ് എന്ന് confirm ചെയ്യും.
            DLT approve ആയ template text തന്നെ പോകണം — template admin Settings-ൽ മാറ്റും,
            staff-ന് അവിടെ കാണാം.
          </p>
        </section>
      </div>

      {/* Sent log */}
      <section className={cardCls + " staff-fill-main"}>
        <h2 className="flex items-center gap-2 text-base font-black text-slate-900 dark:text-white">
          <CheckCircle2 className="text-emerald-500" size={18} /> അയച്ച SMS list
        </h2>
        {!data?.logReady && (
          <p className="mt-2 text-sm font-semibold text-amber-700">
            sms_log migration run ചെയ്യാത്തതിനാൽ log ഇപ്പോൾ കാണില്ല (setup ബാക്കി).
          </p>
        )}
        <div className="mt-3 overflow-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-wide text-slate-400">
                <th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Staff</th>
                <th className="py-2 pr-3">Type</th><th className="py-2 pr-3">പേർ</th>
                <th className="py-2 pr-3">SMS</th><th className="py-2 pr-3">ചെലവ്</th>
                <th className="py-2 pr-3">Status</th><th className="py-2">Message</th>
              </tr>
            </thead>
            <tbody>
              {(data?.log || []).map((row) => (
                <tr key={row.id} className="border-t border-slate-100 font-semibold text-slate-700 dark:border-white/10 dark:text-slate-200">
                  <td className="py-2 pr-3 whitespace-nowrap">{new Date(row.created_at).toLocaleString("en-IN")}</td>
                  <td className="py-2 pr-3">{row.staff_name}</td>
                  <td className="py-2 pr-3">{row.sms_type}</td>
                  <td className="py-2 pr-3">{row.recipients_count}</td>
                  <td className="py-2 pr-3">{row.total_parts}</td>
                  <td className="py-2 pr-3">₹{Number(row.estimated_cost).toFixed(2)}</td>
                  <td className="py-2 pr-3">{row.status}</td>
                  <td className="max-w-64 truncate py-2 text-slate-500">{row.message_preview}</td>
                </tr>
              ))}
              {(data?.log || []).length === 0 && (
                <tr><td colSpan={8} className="py-4 font-semibold text-slate-400">ഇതുവരെ SMS ഒന്നും അയച്ചിട്ടില്ല.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
