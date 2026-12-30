"use client";

/**
 * Floating round "Quick" button (Petty Service) + quick-entry popup,
 * shown on every
 * staff (dashboard) page. Photostat / Print / Lamination / PVC, amount,
 * Cash / Google Pay, Finish Entry — no customer name or mobile. The entry goes straight
 * into the logged-in staff member's bill/totals via pettyService.ts.
 */

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Banknote,
  CheckCircle2,
  Zap,
  Copy,
  CreditCard,
  Layers,
  Printer,
  Smartphone,
  X,
} from "lucide-react";
import { useFeatureAccess } from "@/app/components/FeatureGate";
import {
  createPettyEntry,
  currentStaffName,
  syncPettyEntryToCentral,
  type PettyEntryResult,
  type PettyPayment,
  type PettyServiceName,
} from "@/app/dashboard/lib/pettyService";

const QUICK_AMOUNTS = [5, 10, 20, 50];

const SERVICE_OPTIONS: { name: PettyServiceName; icon: typeof Copy }[] = [
  { name: "Photostat", icon: Copy },
  { name: "Print", icon: Printer },
  { name: "Lamination", icon: Layers },
  { name: "PVC", icon: CreditCard },
];

const subscribeToLogin = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

export default function PettyService({ positionClass = "left-6" }: { positionClass?: string } = {}) {
  const [open, setOpen] = useState(false);
  // Logged-in staff from localStorage; empty on the server render so
  // hydration matches, filled in on the client.
  const staffName = useSyncExternalStore(
    subscribeToLogin,
    currentStaffName,
    () => "",
  );
  const featureAccess = useFeatureAccess("Petty Service"); // Feature Permissions toggle
  const [service, setService] = useState<PettyServiceName>("Photostat");
  const [amount, setAmount] = useState("");
  const [payment, setPayment] = useState<PettyPayment>("cash");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<PettyEntryResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const resetForm = () => {
    submittingRef.current = false;
    setService("Photostat");
    setAmount("");
    setPayment("cash");
    setError("");
    setSuccess(null);
  };

  const closePopup = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    setOpen(false);
    resetForm();
  };

  useEffect(() => {
    if (open && !success) {
      const t = window.setTimeout(() => {
        amountRef.current?.focus();
        amountRef.current?.select();
      }, 60);
      return () => window.clearTimeout(t);
    }
  }, [open, success]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePopup();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(
    () => () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    },
    [],
  );

  const finishEntry = () => {
    if (submittingRef.current) return; // double-click / Enter repeat guard
    const value = Number(amount);
    if (!amount.trim() || !Number.isFinite(value) || value <= 0) {
      setError("Enter an amount above ₹0.");
      amountRef.current?.focus();
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      const result = createPettyEntry({ service, amount: value, payment });
      setSuccess(result);
      // Let any open dashboard widgets know totals changed, then sync
      // to the central store the same way a completed bill does.
      window.dispatchEvent(
        new CustomEvent("petty-entry-added", { detail: result }),
      );
      void syncPettyEntryToCentral();
      // Show what was added, then close reset and ready for the next one.
      closeTimerRef.current = window.setTimeout(closePopup, 2600);
      // Keep submittingRef latched until the success view is dismissed
      // (resetForm), so a same-tick double Enter/click cannot create a
      // duplicate before React swaps the form for the success view.
    } catch (err) {
      submittingRef.current = false;
      setError(
        err instanceof Error ? err.message : "Could not add the entry.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const addAnother = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    resetForm();
    window.setTimeout(() => amountRef.current?.focus(), 60);
  };

  // Staff pages only: dashboard layout is already login-gated, and we
  // additionally render nothing without a logged-in staff member.
  if (!staffName || featureAccess !== true) return null;

  const segmentBase =
    "flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[13px] font-bold transition-all active:scale-[0.97]";
  const serviceSegmentBase =
    "flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-[13px] font-bold transition-all active:scale-[0.97]";
  const segmentOn =
    "bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white shadow-md shadow-violet-600/30";
  const segmentOff =
    "text-slate-600 hover:bg-violet-50 dark:text-violet-200/80 dark:hover:bg-white/10";

  return (
    <>
      {/* Floating round Quick button — bottom-left on staff pages (AI Assistant took the bottom-right corner). Label renamed Petty -> Quick 2026-12-30; popup + permission name stay "Petty Service". */}
      <button
        type="button"
        onClick={() => (open ? closePopup() : setOpen(true))}
        aria-label="Quick entry — Petty Service: Photostat, Print, Lamination or PVC"
        aria-expanded={open}
        title="Quick — Petty Service entry (Photostat / Print / Lamination / PVC)"
        data-testid="petty-button"
        className={`fixed bottom-6 ${positionClass} z-[90] flex h-14 w-14 cursor-pointer flex-col items-center justify-center gap-0 rounded-full border border-amber-300/70 bg-gradient-to-br from-violet-600 via-fuchsia-600 to-violet-800 text-white shadow-xl shadow-violet-950/40 transition-[left,transform,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-2xl hover:shadow-fuchsia-900/40 active:scale-95`}
      >
        <Zap size={20} strokeWidth={2.4} />
        <span className="text-[9px] font-black uppercase tracking-[0.14em] leading-none">
          Quick
        </span>
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close Petty Service"
            onClick={closePopup}
            className="fixed inset-0 z-[94] cursor-default bg-transparent"
          />
          <div
            role="dialog"
            aria-label="Petty Service quick entry"
            data-testid="petty-popup"
            className={`fixed bottom-24 ${positionClass} z-[95] w-[320px] max-w-[calc(100vw-2rem)] animate-[dashboard-card-in_.3s_ease_both] rounded-3xl border border-violet-200/80 bg-white/95 p-4 shadow-2xl shadow-violet-950/30 backdrop-blur-xl dark:border-amber-300/25 dark:bg-[#171233]/95`}
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-black tracking-tight text-slate-900 dark:text-white">
                  Petty Service
                </h2>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-violet-300/80">
                  Quick entry • goes to {staffName}&rsquo;s bill
                </p>
              </div>
              <button
                type="button"
                onClick={closePopup}
                aria-label="Close"
                className="cursor-pointer rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            {success ? (
              <div className="py-2 text-center" data-testid="petty-success">
                <CheckCircle2
                  size={40}
                  className="mx-auto text-emerald-500"
                />
                <p className="mt-2 text-sm font-black text-slate-900 dark:text-white">
                  {success.service} ₹{success.amount.toLocaleString("en-IN")}{" "}
                  added
                </p>
                <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-violet-300/80">
                  {success.payment === "gpay" ? "Google Pay" : "Cash"} •{" "}
                  {success.walletName} wallet • {success.staffName}
                </p>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={addAnother}
                    className="flex-1 cursor-pointer rounded-xl border border-violet-300 px-3 py-2 text-[13px] font-bold text-violet-700 transition hover:bg-violet-50 active:scale-[0.98] dark:border-violet-400/40 dark:text-violet-200 dark:hover:bg-white/10"
                  >
                    Add another
                  </button>
                  <button
                    type="button"
                    onClick={closePopup}
                    className="flex-1 cursor-pointer rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 px-3 py-2 text-[13px] font-bold text-white shadow-md shadow-violet-600/30 transition active:scale-[0.98]"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  finishEntry();
                }}
              >
                {/* Service: Photostat / Print / Lamination / PVC (2x2) */}
                <div className="grid grid-cols-2 gap-1 rounded-2xl border border-violet-100 bg-slate-50 p-1 dark:border-white/10 dark:bg-white/5">
                  {SERVICE_OPTIONS.map(({ name, icon: Icon }) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setService(name)}
                      aria-pressed={service === name}
                      data-testid={`petty-service-${name.toLowerCase()}`}
                      className={`${serviceSegmentBase} ${service === name ? segmentOn : segmentOff}`}
                    >
                      <Icon size={15} />
                      {name}
                    </button>
                  ))}
                </div>

                {/* Amount */}
                <label
                  htmlFor="petty-amount"
                  className="mb-1 mt-3 block text-[11px] font-black uppercase tracking-[0.14em] text-slate-500 dark:text-violet-300/80"
                >
                  Amount
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg font-black text-violet-600 dark:text-amber-300">
                    ₹
                  </span>
                  <input
                    id="petty-amount"
                    ref={amountRef}
                    data-testid="petty-amount"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      if (error) setError("");
                    }}
                    placeholder="10"
                    className="w-full rounded-2xl border border-violet-200 bg-white py-2.5 pl-8 pr-3 text-xl font-black text-slate-900 outline-none transition focus:border-violet-500 focus:ring-4 focus:ring-violet-500/15 dark:border-white/15 dark:bg-white/5 dark:text-white"
                  />
                </div>
                <div className="mt-2 flex gap-1.5">
                  {QUICK_AMOUNTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        setAmount(String(q));
                        setError("");
                        amountRef.current?.focus();
                      }}
                      className={`flex-1 cursor-pointer rounded-full border px-2 py-1 text-xs font-bold transition active:scale-95 ${
                        amount === String(q)
                          ? "border-violet-600 bg-violet-600 text-white"
                          : "border-violet-200 text-violet-700 hover:bg-violet-50 dark:border-white/15 dark:text-violet-200 dark:hover:bg-white/10"
                      }`}
                    >
                      ₹{q}
                    </button>
                  ))}
                </div>

                {/* Payment: Cash / Google Pay */}
                <div className="mt-3 flex gap-1 rounded-2xl border border-violet-100 bg-slate-50 p-1 dark:border-white/10 dark:bg-white/5">
                  <button
                    type="button"
                    onClick={() => setPayment("cash")}
                    aria-pressed={payment === "cash"}
                    data-testid="petty-pay-cash"
                    className={`${segmentBase} ${payment === "cash" ? segmentOn : segmentOff}`}
                  >
                    <Banknote size={15} />
                    Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayment("gpay")}
                    aria-pressed={payment === "gpay"}
                    data-testid="petty-pay-gpay"
                    className={`${segmentBase} ${payment === "gpay" ? segmentOn : segmentOff}`}
                  >
                    <Smartphone size={15} />
                    Google Pay
                  </button>
                </div>

                {error && (
                  <p
                    role="alert"
                    data-testid="petty-error"
                    className="mt-2.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  data-testid="petty-finish"
                  className="mt-3.5 w-full cursor-pointer rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 py-3 text-sm font-black tracking-wide text-white shadow-lg shadow-violet-600/30 transition hover:shadow-xl hover:shadow-fuchsia-600/30 active:scale-[0.98] disabled:cursor-wait disabled:opacity-60"
                >
                  {submitting ? "Adding…" : "Finish Entry"}
                </button>
                <p className="mt-2 text-center text-[10px] font-semibold text-slate-400 dark:text-violet-300/60">
                  No name / mobile needed • Enter = Finish
                </p>
              </form>
            )}
          </div>
        </>
      )}
    </>
  );
}
