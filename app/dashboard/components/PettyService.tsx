"use client";

/**
 * Floating round "Quick" button + quick-entry popup, shown on every
 * staff (dashboard) page. Service options, amount, Cash / Google Pay,
 * Finish Entry — no customer name or mobile. The entry goes straight
 * into the logged-in staff member's bill/totals via pettyService.ts.
 *
 * Per-login options (Irfan, 2026-12-31): every login can Edit their
 * own Quick list — rename an option, change its amount, add a new
 * one, remove one they don't need. Stored as the personal
 * "quickServices" preference, so it follows the login across centre
 * computers and never changes another staff member's Quick, admin's
 * included. Defaults: Photostat ₹5 / Print ₹10 / Lamination ₹60 /
 * PVC ₹100, chips 5/10/20/50.
 */

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Banknote,
  CheckCircle2,
  Zap,
  Copy,
  CreditCard,
  Layers,
  Plus,
  Printer,
  Pencil,
  Smartphone,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { useFeatureAccess } from "@/app/components/FeatureGate";
import { useUserPreferences } from "@/app/components/useUserPreferences";
import {
  DEFAULT_QUICK_AMOUNTS,
  MAX_QUICK_OPTIONS,
  defaultQuickServices,
  sanitizeQuickServices,
  validateQuickDraft,
  type QuickOption,
  type QuickServicesPref,
} from "@/lib/quick-services";
import {
  createPettyEntry,
  currentStaffName,
  loadLegacyQuickAmounts,
  syncPettyEntryToCentral,
  type PettyEntryResult,
  type PettyPayment,
} from "@/app/dashboard/lib/pettyService";

const KNOWN_ICONS: Record<string, typeof Copy> = {
  photostat: Copy,
  print: Printer,
  lamination: Layers,
  pvc: CreditCard,
};
const iconFor = (name: string) => KNOWN_ICONS[name.trim().toLowerCase()] ?? Tag;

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
  const prefs = useUserPreferences();

  // This login's own Quick list. Before the preference lands (or for a
  // login that never customized), built-in defaults show, with the old
  // per-computer chips seeding the first load.
  const [savedOverride, setSavedOverride] = useState<QuickServicesPref | null>(null);
  const quick: QuickServicesPref = useMemo(() => {
    if (savedOverride) return savedOverride;
    const own = sanitizeQuickServices(prefs.get("quickServices"));
    if (own) return own;
    const defaults = defaultQuickServices();
    if (typeof window !== "undefined") {
      const legacyChips = loadLegacyQuickAmounts();
      if (legacyChips) defaults.chips = legacyChips;
    }
    return defaults;
    // prefs.get reads state.own; depend on it directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedOverride, prefs.own, prefs.ready]);
  const options = quick.options;
  const quickAmounts = quick.chips;

  const [service, setService] = useState(options[0].name);
  const [amount, setAmount] = useState(String(options[0].amount));
  const [editingChips, setEditingChips] = useState(false);
  const [chipDraft, setChipDraft] = useState<string[]>(DEFAULT_QUICK_AMOUNTS.map(String));
  const [editingOptions, setEditingOptions] = useState(false);
  const [optionDraft, setOptionDraft] = useState<Array<{ name: string; amount: string }>>([]);
  const [editError, setEditError] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [payment, setPayment] = useState<PettyPayment>("cash");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<PettyEntryResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const resetForm = () => {
    submittingRef.current = false;
    setService(options[0].name);
    setAmount(String(options[0].amount));
    setEditingChips(false);
    setEditingOptions(false);
    setEditError("");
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
    if (open && !success && !editingOptions) {
      const t = window.setTimeout(() => {
        amountRef.current?.focus();
        amountRef.current?.select();
      }, 60);
      return () => window.clearTimeout(t);
    }
  }, [open, success, editingOptions]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePopup();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, options]);

  useEffect(
    () => () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    },
    [],
  );

  /** Save this login's Quick list (own panel only — never common). */
  const saveQuick = async (next: QuickServicesPref): Promise<boolean> => {
    setSavingEdit(true);
    const ok = await prefs.save("quickServices", next, "own");
    setSavingEdit(false);
    if (ok) setSavedOverride(next);
    return ok;
  };

  const openEditOptions = () => {
    setOptionDraft(options.map((o) => ({ name: o.name, amount: String(o.amount) })));
    setEditError("");
    setEditingChips(false);
    setEditingOptions(true);
  };

  const saveEditOptions = async () => {
    const result = validateQuickDraft(optionDraft);
    if ("error" in result) {
      setEditError(result.error);
      return;
    }
    const next: QuickServicesPref = { options: result.options, chips: quickAmounts };
    if (!(await saveQuick(next))) {
      setEditError("Could not save. Check connection and try again.");
      return;
    }
    setEditingOptions(false);
    setEditError("");
    // Keep the current selection if it still exists, else first option.
    const keep = result.options.find((o) => o.name === service) ?? result.options[0];
    setService(keep.name);
    setAmount(String(keep.amount));
    setError("");
  };

  const saveChips = async (chips: number[]) => {
    const next: QuickServicesPref = { options, chips };
    if (await saveQuick(next)) {
      setEditingChips(false);
      setError("");
    } else {
      setError("Could not save amount buttons. Check connection and try again.");
    }
  };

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
  const smallBtn =
    "flex-1 cursor-pointer rounded-full px-2 py-1.5 text-xs font-bold transition active:scale-95 disabled:cursor-wait disabled:opacity-60";
  const editInput =
    "min-w-0 rounded-xl border border-violet-200 bg-white px-2.5 py-2 text-[13px] font-bold text-slate-900 outline-none transition focus:border-violet-500 focus:ring-4 focus:ring-violet-500/15 dark:border-white/15 dark:bg-white/5 dark:text-white";

  return (
    <>
      {/* Floating round Quick button — bottom-left on staff pages (AI Assistant took the bottom-right corner) */}
      <button
        type="button"
        onClick={() => {
          if (open) closePopup();
          else {
            // Always start from this login's first option + its amount.
            setService(options[0].name);
            setAmount(String(options[0].amount));
            setOpen(true);
          }
        }}
        aria-label="Quick — quick entry"
        aria-expanded={open}
        title="Quick entry"
        data-testid="petty-button"
        data-intro-hide="button"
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
            aria-label="Close Quick"
            onClick={closePopup}
            className="fixed inset-0 z-[94] cursor-default bg-transparent"
          />
          <div
            role="dialog"
            aria-label="Quick entry"
            data-testid="petty-popup"
            className={`fixed bottom-24 ${positionClass} z-[95] w-[320px] max-w-[calc(100vw-2rem)] animate-[dashboard-card-in_.3s_ease_both] rounded-3xl border border-violet-200/80 bg-white/95 p-4 shadow-2xl shadow-violet-950/30 backdrop-blur-xl dark:border-amber-300/25 dark:bg-[#171233]/95`}
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-black tracking-tight text-slate-900 dark:text-white">
                  Quick
                </h2>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-violet-300/80">
                  Goes to {staffName}&rsquo;s bill
                </p>
              </div>
              <div className="flex items-center gap-1">
                {!success && !editingOptions && (
                  <button
                    type="button"
                    onClick={openEditOptions}
                    data-testid="petty-edit-options"
                    className="flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 px-2.5 py-1 text-[11px] font-black text-violet-700 transition hover:bg-violet-50 active:scale-95 dark:border-white/15 dark:text-violet-200 dark:hover:bg-white/10"
                  >
                    <Pencil size={11} /> Edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={closePopup}
                  aria-label="Close"
                  className="cursor-pointer rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <X size={16} />
                </button>
              </div>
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
            ) : editingOptions ? (
              <div data-testid="petty-edit-panel" className="animate-[dashboard-card-in_.25s_ease_both]">
                <p className="mb-2 text-[11px] font-semibold text-slate-500 dark:text-violet-300/80">
                  Your Quick options — name and amount. Changes are only
                  for your login ({staffName}).
                </p>
                <div className="max-h-[46vh] space-y-1.5 overflow-y-auto pr-0.5">
                  {optionDraft.map((row, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={row.name}
                        maxLength={40}
                        aria-label={`Option ${i + 1} name`}
                        placeholder="Name"
                        onChange={(e) =>
                          setOptionDraft((d) =>
                            d.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                          )
                        }
                        className={`${editInput} flex-1`}
                      />
                      <div className="relative w-[86px] shrink-0">
                        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[13px] font-black text-violet-600 dark:text-amber-300">
                          ₹
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          value={row.amount}
                          aria-label={`Option ${i + 1} amount`}
                          placeholder="0"
                          onChange={(e) =>
                            setOptionDraft((d) =>
                              d.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)),
                            )
                          }
                          className={`${editInput} w-full pl-6`}
                        />
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${row.name || `option ${i + 1}`}`}
                        title="Remove this option"
                        disabled={optionDraft.length <= 1}
                        onClick={() =>
                          setOptionDraft((d) => d.filter((_, j) => j !== i))
                        }
                        className="shrink-0 cursor-pointer rounded-full border border-rose-200 p-2 text-rose-500 transition hover:bg-rose-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 dark:border-rose-400/30 dark:hover:bg-rose-500/10"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  data-testid="petty-add-option"
                  disabled={optionDraft.length >= MAX_QUICK_OPTIONS}
                  onClick={() =>
                    setOptionDraft((d) => [...d, { name: "", amount: "" }])
                  }
                  className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1 rounded-xl border border-dashed border-violet-300 px-2 py-2 text-xs font-black text-violet-700 transition hover:bg-violet-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 dark:border-violet-400/40 dark:text-violet-200 dark:hover:bg-white/10"
                >
                  <Plus size={13} /> Add new option
                </button>
                {editError && (
                  <p
                    role="alert"
                    data-testid="petty-edit-error"
                    className="mt-2.5 animate-[dashboard-card-in_.25s_ease_both] rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    {editError}
                  </p>
                )}
                <div className="mt-3 flex gap-1.5">
                  <button
                    type="button"
                    data-testid="petty-edit-save"
                    disabled={savingEdit}
                    onClick={() => void saveEditOptions()}
                    className={`${smallBtn} bg-violet-600 font-black text-white`}
                  >
                    {savingEdit ? "Saving…" : "Save"}
                  </button>
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => {
                      const d = defaultQuickServices();
                      setOptionDraft(
                        d.options.map((o: QuickOption) => ({
                          name: o.name,
                          amount: String(o.amount),
                        })),
                      );
                      setEditError("");
                    }}
                    className={`${smallBtn} border border-violet-300 text-violet-700 dark:border-white/20 dark:text-violet-200`}
                  >
                    Reset defaults
                  </button>
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => {
                      setEditingOptions(false);
                      setEditError("");
                    }}
                    className={`${smallBtn} border border-slate-300 text-slate-600 dark:border-white/20 dark:text-violet-200`}
                  >
                    Cancel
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
                {/* This login's service options (2 columns) */}
                <div className="grid max-h-[38vh] grid-cols-2 gap-1 overflow-y-auto rounded-2xl border border-violet-100 bg-slate-50 p-1 dark:border-white/10 dark:bg-white/5">
                  {options.map((option) => {
                    const Icon = iconFor(option.name);
                    return (
                      <button
                        key={option.name}
                        type="button"
                        onClick={() => {
                          setService(option.name);
                          setAmount(String(option.amount));
                          setError("");
                        }}
                        aria-pressed={service === option.name}
                        data-testid={`petty-service-${option.name.toLowerCase().replace(/\s+/g, "-")}`}
                        className={`${serviceSegmentBase} ${service === option.name ? segmentOn : segmentOff}`}
                      >
                        <Icon size={15} className="shrink-0" />
                        <span className="truncate">{option.name}</span>
                      </button>
                    );
                  })}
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
                {editingChips ? (
                  <div className="mt-2 rounded-2xl border border-violet-200 bg-violet-50/60 p-2 dark:border-white/15 dark:bg-white/5">
                    <p className="mb-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-slate-500 dark:text-violet-300/80">
                      Edit amount buttons
                    </p>
                    <div className="flex gap-1.5">
                      {chipDraft.map((v, i) => (
                        <input
                          key={i}
                          type="number"
                          inputMode="decimal"
                          min="1"
                          value={v}
                          aria-label={`Amount button ${i + 1}`}
                          onChange={(e) =>
                            setChipDraft((d) => d.map((x, j) => (j === i ? e.target.value : x)))
                          }
                          className="min-w-0 flex-1 rounded-full border border-violet-300 bg-white px-2 py-1 text-center text-xs font-bold text-slate-900 outline-none focus:border-violet-500 dark:border-white/20 dark:bg-white/10 dark:text-white"
                        />
                      ))}
                    </div>
                    <div className="mt-2 flex gap-1.5">
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => void saveChips(chipDraft.map(Number))}
                        className={`${smallBtn} bg-violet-600 font-black text-white`}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => {
                          setChipDraft(DEFAULT_QUICK_AMOUNTS.map(String));
                          void saveChips([...DEFAULT_QUICK_AMOUNTS]);
                        }}
                        className={`${smallBtn} border border-violet-300 text-violet-700 dark:border-white/20 dark:text-violet-200`}
                      >
                        Reset 5/10/20/50
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => setEditingChips(false)}
                        className={`${smallBtn} border border-slate-300 text-slate-600 dark:border-white/20 dark:text-violet-200`}
                      >
                        Cancel
                      </button>
                    </div>
                    <p className="mt-1.5 text-center text-[10px] font-semibold text-slate-400 dark:text-violet-300/60">
                      Saved for your login
                    </p>
                  </div>
                ) : (
                  <div className="mt-2 flex items-center gap-1.5">
                    {quickAmounts.map((q, i) => (
                      <button
                        key={i}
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
                    <button
                      type="button"
                      aria-label="Edit amount buttons"
                      title="Edit amount buttons"
                      onClick={() => {
                        setChipDraft(quickAmounts.map(String));
                        setEditingChips(true);
                      }}
                      className="cursor-pointer rounded-full border border-violet-200 p-1.5 text-violet-600 transition hover:bg-violet-50 active:scale-95 dark:border-white/15 dark:text-violet-200 dark:hover:bg-white/10"
                    >
                      <Pencil size={12} />
                    </button>
                  </div>
                )}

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
                    className="mt-2.5 animate-[dashboard-card-in_.25s_ease_both] rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600 dark:bg-rose-500/10 dark:text-rose-300"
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
