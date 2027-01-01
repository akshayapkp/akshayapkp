"use client";

/* Travel Desk staff tool (2027-01-01, demo approved).
 * Full-page tool: stats, filters, request list, detail panel with
 * fare + service charge auto-total, Malayalam WhatsApp quote copy,
 * status flow, portal buttons (CSC Safar primary — Irfan has a CSC
 * ID), CSC/IRCTC compliance tick, and the Service Entry bill on
 * Booked (idempotent, see travelEntry.ts). */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  MODE_ICON, STATUS_LABEL, canTransition, enforceServiceCharge,
  formatRupees, optionsLabel, requestTotal, trainChargeCap, whatsappQuoteText,
  type PaymentMode, type TravelRequest, type TravelSettings,
  type TravelStats, type TravelStatus,
} from "@/lib/travel-desk-core";
import { createTravelEntry, syncTravelCommission, syncTravelEntryToCentral } from "./travelEntry";

type Filter = "all" | "new" | "bus" | "train" | "flight" | "booked";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "എല്ലാം" },
  { key: "new", label: "🔴 പുതിയത്" },
  { key: "bus", label: "🚌 Bus" },
  { key: "train", label: "🚆 Train" },
  { key: "flight", label: "✈️ Flight" },
  { key: "booked", label: "🎫 Booked" },
];

const PILL: Record<TravelStatus, string> = {
  new: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200",
  checking: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200",
  quote: "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200",
  paid: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200",
  booked: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200",
  sent: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200",
  cancelled: "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300",
};

const PORTALS = [
  { label: "🎫 CSC Safar (Train • Flight • Bus)", href: "https://cscsafar.in", cls: "bg-orange-600 hover:bg-orange-500", primary: true },
  { label: "🚌 KSRTC Official", href: "https://onlineksrtcswift.com/", cls: "bg-emerald-700 hover:bg-emerald-600", primary: false },
  { label: "🚌 redBus SeatSeller", href: "https://play.google.com/store/apps/details?id=psl.seatseller.android&hl=en-US", cls: "bg-red-700 hover:bg-red-600", primary: false },
  { label: "✈️ Akbar Travels B2B", href: "https://agents.akbartravelsonline.com/become-travel-agent", cls: "bg-blue-900 hover:bg-blue-800", primary: false },
];

function beep() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  } catch { /* sound is best-effort */ }
}

export default function TravelDeskTool() {
  const [requests, setRequests] = useState<TravelRequest[]>([]);
  const [stats, setStats] = useState<TravelStats | null>(null);
  const [settings, setSettings] = useState<TravelSettings | null>(null);
  const [setupRequired, setSetupRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [selId, setSelId] = useState<string>("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [isAdmin] = useState(() => {
    try {
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
      return String(user?.role || "").toLowerCase() === "admin";
    } catch { return false; }
  });
  // Detail-panel editable fields, seeded from the selected request.
  const [fare, setFare] = useState("");
  const [charge, setCharge] = useState("");
  const [commission, setCommission] = useState("");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [pnr, setPnr] = useState("");
  const [idProofKept, setIdProofKept] = useState(false);
  const prevNew = useRef<number | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 4200);
  }, []);

  const load = useCallback(async (quiet = false) => {
    try {
      const r = await fetch("/api/travel-desk/staff", { cache: "no-store" });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (!quiet) showToast(data.error || "Requests load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
        return;
      }
      setSetupRequired(data.setupRequired === true);
      setRequests(Array.isArray(data.requests) ? data.requests : []);
      setStats(data.stats ?? null);
      setSettings(data.settings ?? null);
      const newCount = data.stats?.newCount ?? 0;
      if (prevNew.current !== null && newCount > prevNew.current) {
        showToast("🔔 പുതിയ ticket request വന്നു!");
        if (data.settings?.bellSound) beep();
      }
      prevNew.current = newCount;
    } catch {
      if (!quiet) showToast("Requests load ചെയ്യാൻ കഴിഞ്ഞില്ല. Refresh ചെയ്ത് നോക്കൂ.");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => load(true), 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const selected = useMemo(
    () => requests.find((r) => r.id === selId) || requests[0] || null,
    [requests, selId],
  );

  // Seed editable fields when the selection changes (not on poll,
  // so staff typing is never wiped by the 30s refresh).
  const seededFor = useRef("");
  useEffect(() => {
    if (selected && seededFor.current !== selected.id) {
      seededFor.current = selected.id;
      setFare(selected.fare ? String(selected.fare) : "");
      setCharge(String(selected.serviceCharge ?? ""));
      setCommission(selected.portalCommission ? String(selected.portalCommission) : "");
      setPaymentMode(selected.paymentMode);
      setPnr(selected.pnr || "");
      setIdProofKept(selected.idProofKept === true);
    }
  }, [selected]);

  const filtered = requests.filter((r) =>
    filter === "all" ? true
    : filter === "new" ? r.status === "new"
    : filter === "booked" ? r.status === "booked" || r.status === "sent"
    : r.mode === filter,
  );

  const draftTotal = (Number(fare) || 0) + (Number(charge) || 0);
  const quoteText = selected
    ? whatsappQuoteText({
        ...selected,
        fare: Number(fare) || 0,
        serviceCharge: Number(charge) || 0,
      })
    : "";

  const patch = async (body: Record<string, unknown>) => {
    if (!selected) return null;
    setBusy(true);
    try {
      const r = await fetch("/api/travel-desk/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selected.id, ...body }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        showToast(data.error || "Save ചെയ്യാൻ കഴിഞ്ഞില്ല.");
        return null;
      }
      await load(true);
      return data;
    } catch {
      showToast("Save ചെയ്യാൻ കഴിഞ്ഞില്ല. Internet check ചെയ്യൂ.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const draftPatch = () => ({
    fare: Number(fare) || 0,
    serviceCharge: selected
      ? enforceServiceCharge(selected.mode, selected.options, Number(charge) || 0)
      : Number(charge) || 0,
    paymentMode,
    pnr: pnr.trim(),
    idProofKept,
    portalCommission: Number(commission) || 0,
  });

  const setStatus = async (to: TravelStatus) => {
    if (!selected) return;
    const data = await patch({ ...draftPatch(), status: to });
    if (data) showToast(`${STATUS_LABEL[to]} — ${selected.reference}${data.smsNote ? ` • ${data.smsNote}` : ""}`);
  };

  /** Booked: server first (idempotent), then the Service Entry bill
   *  exactly once (deterministic billId), then central sync. */
  const bookIt = async () => {
    if (!selected) return;
    const data = await patch({ ...draftPatch(), status: "booked" });
    if (!data?.request) return;
    await makeBill(data.request as TravelRequest, data.smsNote as string | undefined);
  };

  const makeBill = async (req: TravelRequest, smsNote?: string) => {
    try {
      const result = createTravelEntry(req);
      syncTravelEntryToCentral().catch(() => false);
      if (result.displayBillNumber && result.displayBillNumber !== req.displayBillNumber) {
        await patch({ displayBillNumber: result.displayBillNumber });
      }
      showToast(
        (result.alreadyExisted
          ? `🎫 Booked — bill ${result.displayBillNumber} നേരത്തെ തന്നെ Service Entry-യിൽ ഉണ്ട് (double entry ഇല്ല).`
          : `🎫 Booked! Bill ${result.displayBillNumber} Service Entry-യിൽ ചേർത്തു.`) +
          (smsNote ? ` • ${smsNote}` : ""),
      );
      await load(true);
    } catch (e) {
      showToast(
        `⚠️ Ticket booked ആയി, പക്ഷേ Service Entry bill ഉണ്ടാക്കാൻ കഴിഞ്ഞില്ല: ${
          e instanceof Error ? e.message : "unknown error"
        } — ശരിയാക്കിയ ശേഷം &quot;Bill ഉണ്ടാക്കൂ&quot; വീണ്ടും അമർത്തൂ (double entry വരില്ല).`,
      );
    }
  };

  const copyQuote = async () => {
    try {
      await navigator.clipboard.writeText(quoteText);
      showToast("📋 Quote copy ചെയ്തു — WhatsApp Web-ൽ paste ചെയ്യൂ.");
    } catch {
      showToast("📋 Quote തിരഞ്ഞെടുത്ത് copy ചെയ്യൂ.");
    }
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-sm font-semibold text-slate-500 dark:text-slate-300">
        Travel Desk തുറക്കുന്നു…
      </div>
    );
  }

  if (setupRequired) {
    return (
      <div className="mx-auto flex h-full max-w-2xl items-center px-4">
        <div className="w-full rounded-3xl border border-amber-300 bg-amber-50 p-7 dark:border-amber-500/40 dark:bg-amber-500/10">
          <h2 className="text-lg font-black text-amber-900 dark:text-amber-100">
            🎫 Travel Desk setup കഴിഞ്ഞിട്ടില്ല
          </h2>
          <p className="mt-2 text-sm leading-6 text-amber-800 dark:text-amber-200">
            Supabase-ൽ migration{" "}
            <code className="rounded bg-white/70 px-1.5 py-0.5 font-bold dark:bg-black/30">
              20270101_travel_desk.sql
            </code>{" "}
            run ചെയ്ത ശേഷം മാത്രമേ customer requests വരൂ. അതുവരെ public page-ൽ
            &quot;online request തുടങ്ങിയിട്ടില്ല, centre-ലേക്ക് വിളിക്കൂ&quot; എന്ന് സത്യമായി കാണിക്കും.
            Settings (mode on/off, service charge) ഇപ്പോൾ തന്നെ മാറ്റാം.
          </p>
          {isAdmin && (
            <Link href="/dashboard/settings/travel-desk"
              className="mt-4 inline-block rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-extrabold text-white hover:bg-amber-500">
              ⚙️ Travel Desk Settings
            </Link>
          )}
        </div>
      </div>
    );
  }

  const statCards = [
    { label: "🔴 പുതിയ requests", value: String(stats?.newCount ?? 0) },
    { label: "💬 Quote അയച്ചത്", value: String(stats?.quoteCount ?? 0) },
    { label: "🎫 Book ചെയ്തത് (ഇന്ന്)", value: String(stats?.bookedToday ?? 0) },
    { label: "💰 ഇന്നത്തെ collection", value: formatRupees(stats?.collectionToday ?? 0) },
    { label: "🎁 ഇന്നത്തെ portal commission", value: formatRupees(stats?.commissionToday ?? 0) },
  ];

  const statusBtn = (
    to: TravelStatus, label: string, cls = "bg-blue-50 text-blue-900 hover:bg-blue-100 dark:bg-white/10 dark:text-blue-100 dark:hover:bg-white/20",
  ) => selected && canTransition(selected.status, to) && selected.status !== to ? (
    <button key={to} type="button" disabled={busy} onClick={() => setStatus(to)}
      className={`rounded-xl px-3.5 py-2.5 text-[13px] font-extrabold transition hover:-translate-y-0.5 disabled:opacity-50 ${cls}`}>
      {label}
    </button>
  ) : null;

  return (
    <div className="h-full overflow-y-auto bg-gradient-to-br from-slate-100 via-blue-50 to-teal-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <div className="mx-auto max-w-[1240px] px-4 py-4">
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
          {statCards.map((s) => (
            <div key={s.label}
              className="rounded-2xl border border-white/60 bg-white/80 p-4 shadow-sm backdrop-blur dark:border-white/10 dark:bg-white/5">
              <b className="block text-2xl font-black text-slate-800 dark:text-white">{s.value}</b>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-300">{s.label}</span>
            </div>
          ))}
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-[1.15fr_.85fr]">
          {/* Request list */}
          <section className="rounded-3xl bg-white p-5 shadow-sm dark:bg-slate-900">
            <div className="flex items-center gap-3">
              <h2 className="text-base font-black text-slate-800 dark:text-white">📥 Booking Requests</h2>
              {isAdmin && (
                <Link href="/dashboard/settings/travel-desk"
                  className="ml-auto rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-100">
                  ⚙️ Settings
                </Link>
              )}
              <button type="button" onClick={() => load()}
                className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-100">
                ↻ Refresh
              </button>
            </div>
            <p className="mb-3 mt-1 text-[13px] text-slate-500 dark:text-slate-400">
              ഒരു request തിരഞ്ഞെടുക്കൂ — വലത് വശത്ത് quote ഉണ്ടാക്കാം.
              {settings?.bellSound ? " പുതിയ request വന്നാൽ bell 🔔 + ശബ്ദം." : ""}
            </p>
            <div className="mb-4 flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <button key={f.key} type="button" onClick={() => setFilter(f.key)}
                  className={`rounded-full border px-3.5 py-1.5 text-[13px] font-bold transition ${
                    filter === f.key
                      ? "border-blue-950 bg-blue-950 text-white dark:border-white dark:bg-white dark:text-slate-900"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:border-orange-300 dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
                  }`}>
                  {f.label}
                </button>
              ))}
            </div>
            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                ഈ filter-ൽ request ഒന്നുമില്ല.
              </div>
            ) : filtered.map((r) => (
              <button key={r.id} type="button"
                onClick={() => { setSelId(r.id); seededFor.current = ""; }}
                className={`mb-2.5 block w-full rounded-2xl border p-3.5 text-left transition hover:translate-x-1 ${
                  selected?.id === r.id
                    ? "border-orange-400 bg-orange-50 shadow-sm dark:bg-orange-500/10"
                    : "border-slate-200 bg-slate-50/60 hover:border-orange-300 dark:border-white/10 dark:bg-white/5"
                }`}>
                <span className="flex items-center gap-2">
                  <span className="text-xl">{MODE_ICON[r.mode]}</span>
                  <b className="text-[15px] text-slate-800 dark:text-white">
                    {r.fromPlace} → {r.toPlace}
                  </b>
                  <span className={`ml-auto whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-extrabold ${PILL[r.status]}`}>
                    {STATUS_LABEL[r.status]}
                  </span>
                </span>
                <span className="mt-1 block text-xs leading-5 text-slate-500 dark:text-slate-400">
                  {r.reference} • {r.customerName} • 📱 {r.mobile}<br />
                  📅 {r.travelDate}{r.returnDate ? ` • മടക്കം ${r.returnDate}` : ""} • 👥 {r.passengers} പേർ • {optionsLabel(r)}
                  {r.fare > 0 && (
                    <><br />💰 Quote: <b>{formatRupees(requestTotal(r))}</b>
                    {" "}(fare {formatRupees(r.fare)} + charge {formatRupees(r.serviceCharge)})</>
                  )}
                  {r.portalCommission > 0 && (
                    <><br />🎁 Portal commission: <b>{formatRupees(r.portalCommission)}</b></>
                  )}
                  {r.pnr && <><br />🎫 PNR/Ticket: <b>{r.pnr}</b></>}
                  {r.displayBillNumber && <> • Bill: <b>{r.displayBillNumber}</b></>}
                </span>
              </button>
            ))}
          </section>

          {/* Detail panel */}
          <section className="rounded-3xl bg-white p-5 shadow-sm dark:bg-slate-900">
            {!selected ? (
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-300">
                Request ഒന്നും വന്നിട്ടില്ല. Customer homepage-ലെ &quot;ടിക്കറ്റ് ബുക്കിംഗ്&quot; card വഴി request അയക്കുമ്പോൾ ഇവിടെ വരും.
              </p>
            ) : (
              <>
                <h2 className="text-base font-black text-slate-800 dark:text-white">
                  {MODE_ICON[selected.mode]} {selected.fromPlace} → {selected.toPlace}
                </h2>
                <p className="mb-3 mt-1 text-[13px] leading-5 text-slate-500 dark:text-slate-400">
                  {selected.reference} • {selected.customerName} • 📱 {selected.mobile}<br />
                  📅 {selected.travelDate}{selected.returnDate ? ` • മടക്കം ${selected.returnDate}` : ""}
                  {" "}• 👥 {selected.passengers} പേർ • {optionsLabel(selected)}
                  {selected.note && <><br />📝 {selected.note}</>}
                  {selected.handledBy && <><br />👤 അവസാനം നോക്കിയത്: {selected.handledBy}</>}
                </p>

                <div className="grid grid-cols-3 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-slate-500 dark:text-slate-400">Ticket fare ₹</span>
                    <input type="number" min={0} value={fare} onChange={(e) => setFare(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-[15px] font-semibold text-slate-800 outline-none focus:border-orange-400 dark:border-white/15 dark:bg-white/5 dark:text-white" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-slate-500 dark:text-slate-400">Service charge ₹</span>
                    <input type="number" min={0} value={charge}
                      max={selected.mode === "train" ? trainChargeCap(selected.options.trainClass) : undefined}
                      onChange={(e) => setCharge(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-[15px] font-semibold text-slate-800 outline-none focus:border-orange-400 dark:border-white/15 dark:bg-white/5 dark:text-white" />
                  </label>
                  <div className="rounded-xl bg-blue-950 px-2 py-2 text-center text-white dark:bg-blue-900">
                    <span className="block text-[11px] opacity-85">Customer തരേണ്ടത്</span>
                    <b className="text-lg font-black">{formatRupees(draftTotal)}</b>
                  </div>
                </div>
                {selected.mode === "train" && (
                  <p className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold leading-5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    🚆 Train service charge പരിധി: non-AC ₹20 / AC ₹40 per PNR — അതിൽ കൂടരുത് (site തനിയെ തടയും).
                  </p>
                )}

                <label className="mt-3 block">
                  <span className="mb-1 block text-xs font-bold text-slate-500 dark:text-slate-400">
                    🎁 Portal commission ₹ (CSC / portal നമുക്ക് തരുന്നത് — optional)
                  </span>
                  <input type="number" min={0} value={commission}
                    onChange={(e) => setCommission(e.target.value)}
                    placeholder="അറിയുമ്പോൾ എഴുതൂ, ഉദാ: 320"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-[15px] font-semibold text-slate-800 outline-none focus:border-orange-400 dark:border-white/15 dark:bg-white/5 dark:text-white" />
                  <span className="mt-1 block text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">
                    ഇത് centre-ന്റെ വരുമാനമാണ് — customer തരേണ്ട total-ലും WhatsApp quote-ലും
                    ചേർക്കില്ല. Book ചെയ്ത ശേഷം അറിഞ്ഞാലും ഇവിടെ എഴുതി Save ചെയ്താൽ
                    Service Entry bill-ൽ തനിയെ update ആകും.
                  </span>
                </label>

                <label className="mt-3 block text-xs font-bold text-slate-500 dark:text-slate-400">
                  💬 WhatsApp quote (തനിയെ ഉണ്ടാകും)
                </label>
                <div className="mt-1 whitespace-pre-line rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm leading-6 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
                  {quoteText}
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={copyQuote}
                    className="rounded-xl bg-emerald-600 px-3.5 py-2.5 text-[13px] font-extrabold text-white transition hover:-translate-y-0.5 hover:bg-emerald-500">
                    📋 Quote copy
                  </button>
                  <a href={`https://web.whatsapp.com/send?phone=91${selected.mobile}`}
                    target="_blank" rel="noopener noreferrer"
                    className="rounded-xl bg-emerald-100 px-3.5 py-2.5 text-[13px] font-extrabold text-emerald-900 transition hover:-translate-y-0.5 dark:bg-emerald-500/20 dark:text-emerald-100">
                    💬 WhatsApp Web തുറക്കൂ
                  </a>
                  {statusBtn("checking", "🔎 Checking")}
                  {statusBtn("quote", "💬 Quote അയച്ചു")}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-slate-500 dark:text-slate-400">പൈസ എങ്ങനെ കിട്ടി?</span>
                    <select value={paymentMode}
                      onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-[15px] font-semibold text-slate-800 outline-none focus:border-orange-400 dark:border-white/15 dark:bg-white/5 dark:text-white">
                      <option value="cash">💵 Cash</option>
                      <option value="gpay">📱 Google Pay / UPI</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-slate-500 dark:text-slate-400">🎫 PNR / Ticket നമ്പർ</span>
                    <input value={pnr} onChange={(e) => setPnr(e.target.value)}
                      placeholder="ഉദാ: 4521XXXXXX"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-[15px] font-semibold text-slate-800 outline-none focus:border-orange-400 dark:border-white/15 dark:bg-white/5 dark:text-white" />
                  </label>
                </div>

                <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-500/40 dark:bg-amber-500/10">
                  <input type="checkbox" checked={idProofKept}
                    onChange={(e) => setIdProofKept(e.target.checked)}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-600" />
                  <span className="text-[13px] font-bold leading-5 text-amber-900 dark:text-amber-100">
                    Customer request + ID proof copy സൂക്ഷിച്ചു
                    <span className="block text-xs font-semibold text-amber-700 dark:text-amber-200">
                      CSC/IRCTC agent നിയമം: customer-ന്റെ written/electronic request-ഉം ID proof
                      copy-യും 6 മാസം സൂക്ഷിക്കണം — ഇല്ലെങ്കിൽ ₹5,000+tax penalty വരാം.
                      (ID photo public form വഴി വാങ്ങരുത്; centre-ൽ വെച്ച് copy എടുക്കൂ.)
                    </span>
                  </span>
                </label>

                <div className="mt-3 flex flex-wrap gap-2">
                  {statusBtn("paid", "💰 പൈസ കിട്ടി")}
                  {selected.status === "paid" && (
                    <button type="button" disabled={busy} onClick={bookIt}
                      className="rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-4 py-2.5 text-[13px] font-extrabold text-white shadow transition hover:-translate-y-0.5 disabled:opacity-50">
                      🎫 Booked ആക്കൂ
                    </button>
                  )}
                  {(selected.status === "booked" || selected.status === "sent") && (
                    <button type="button" disabled={busy}
                      onClick={() => makeBill({ ...selected, fare: Number(fare) || selected.fare, serviceCharge: Number(charge) || selected.serviceCharge, portalCommission: Number(commission) || 0, paymentMode, pnr: pnr.trim(), idProofKept })}
                      className="rounded-xl bg-sky-100 px-3.5 py-2.5 text-[13px] font-extrabold text-sky-900 transition hover:-translate-y-0.5 disabled:opacity-50 dark:bg-sky-500/20 dark:text-sky-100">
                      🧾 Service Entry bill check / ഉണ്ടാക്കൂ
                    </button>
                  )}
                  {statusBtn("sent", "✅ Ticket അയച്ചു")}
                  {statusBtn("cancelled", "✖ Cancel",
                    "bg-red-100 text-red-800 hover:bg-red-200 dark:bg-red-500/20 dark:text-red-200")}
                  <button type="button" disabled={busy}
                    onClick={async () => {
                      const data = await patch(draftPatch());
                      if (!data?.request) return;
                      // Commission edited after booking: sync it onto
                      // the existing bill (never a second bill).
                      if (selected.status === "booked" || selected.status === "sent") {
                        const sync = syncTravelCommission(data.request as TravelRequest);
                        if (sync.changed) syncTravelEntryToCentral().catch(() => false);
                        showToast(sync.found
                          ? "💾 Save ചെയ്തു — commission Service Entry bill-ലും update ചെയ്തു."
                          : "💾 Save ചെയ്തു. Bill ഈ computer-ൽ ഇല്ലാത്തതിനാൽ commission bill-ൽ update ആയില്ല — bill ഉള്ള computer-ൽ നിന്ന് ഒന്നുകൂടി Save ചെയ്യൂ.");
                      } else {
                        showToast("💾 Save ചെയ്തു — " + selected.reference);
                      }
                      await load(true);
                    }}
                    className="rounded-xl bg-slate-100 px-3.5 py-2.5 text-[13px] font-extrabold text-slate-700 transition hover:-translate-y-0.5 disabled:opacity-50 dark:bg-white/10 dark:text-slate-100">
                    💾 Save
                  </button>
                </div>
                {(selected.status === "booked" || selected.status === "sent") && (
                  <p className="mt-2.5 text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">
                    Booked ആയ ticket ഇവിടെ നിന്ന് cancel ചെയ്യാൻ പറ്റില്ല — refund operator
                    നിയമപ്രകാരം നോക്കി Service Entry-യിൽ bill edit/delete ചെയ്ത് കണക്ക് ശരിയാക്കൂ.
                  </p>
                )}

                <p className="mb-2 mt-4 text-xs font-bold text-slate-500 dark:text-slate-400">
                  🔗 Book ചെയ്യാനുള്ള portal
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {PORTALS.map((p) => (
                    <a key={p.label} href={p.href} target="_blank" rel="noopener noreferrer"
                      className={`rounded-xl px-3 py-3 text-center text-[13px] font-extrabold text-white transition hover:-translate-y-0.5 ${p.cls} ${p.primary ? "col-span-2 text-sm shadow-md" : ""}`}>
                      {p.label}
                    </a>
                  ))}
                  <button type="button"
                    onClick={() => showToast("🚆 Train booking CSC Safar / Digital Seva വഴി IRCTC agent ആയി ചെയ്യൂ — പ്രത്യേക IRCTC agent ID ഇതുവരെ എടുത്തിട്ടില്ല.")}
                    className="rounded-xl bg-violet-700 px-3 py-3 text-[13px] font-extrabold text-white transition hover:-translate-y-0.5 hover:bg-violet-600">
                    🚆 IRCTC Agent (CSC വഴി)
                  </button>
                </div>
                <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold leading-5 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                  Booked ആക്കിയാൽ ഈ booking <b>Service Entry</b>-യിൽ തനിയെ കണക്കിൽ വരും —
                  fare (department fee), service charge, cash/UPI എല്ലാം tally ആകും.
                  Portal commission എഴുതിയാൽ അതും bill-ൽ വരും (customer total-ൽ ചേരില്ല).
                </p>
              </>
            )}
          </section>
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 max-w-[92vw] -translate-x-1/2 rounded-2xl bg-blue-950 px-5 py-3.5 text-center text-sm font-bold text-white shadow-2xl dark:bg-slate-800">
          {toast}
        </div>
      )}
    </div>
  );
}
