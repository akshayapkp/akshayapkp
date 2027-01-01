"use client";

/* Admin Settings → Fresh Start (2027-01-01, Irfan directed): clear ALL
   accounts and start empty — bills, credit, saved bills, wallet
   transactions + balances, customer balances, expenses, salary
   history, pending bills, attendance, Staff Performance. Customer
   list, services, staff logins, settings, resumes, forms, contacts
   and other tools' data stay. No backup, no undo: the admin must type
   FRESH START. The server (/api/fresh-start) does the authoritative
   clear and writes the epoch marker so stale PCs cannot resurrect
   cleared accounts through union sync; this page then mirrors the
   cleared store into this PC. */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RotateCcw, ShieldAlert, TriangleAlert } from "lucide-react";
import {
  FRESH_START_CONFIRMATION,
  applyFreshStartToThisPc,
} from "@/app/dashboard/lib/freshStart";

interface Counts {
  [key: string]: number;
}

interface FreshStartResult {
  epoch: number;
  at: string;
  counts: Counts;
  tombstonedBillIds: number;
  walletsZeroed: number;
  customersZeroed: number;
  legacySharedRecordsDeleted: number;
  attendanceDeleted: number;
  warnings: string[];
  localCounts: Counts;
}

const CLEAR_ROWS: { key: string; label: string }[] = [
  { key: "serviceEntries", label: "Service entries (bill lines)" },
  { key: "billedServicesData", label: "Billed Services" },
  { key: "performanceRecords", label: "Staff Performance records" },
  { key: "smart_akshaya_bills", label: "Credit bills" },
  { key: "savedBillsList", label: "Saved / draft bills" },
  { key: "walletTransactions", label: "Wallet transactions" },
  { key: "billNumberRegistry", label: "Bill numbers (restart from AKS-0127-00001)" },
];

const LOCAL_ROWS: { key: string; label: string }[] = [
  { key: "expensesData", label: "Expenses (this PC; other PCs clear on next sync)" },
  { key: "salaryHistory", label: "Salary history (this PC; other PCs clear on next sync)" },
  { key: "pendingBills", label: "Pending bills (this PC; other PCs clear on next sync)" },
  { key: "staff_attendance_logs", label: "Attendance logs on this PC" },
];

function localCount(key: string): number {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

export default function FreshStartSettingsPage() {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [attendanceRecords, setAttendanceRecords] = useState<number | null>(null);
  const [legacySharedRecords, setLegacySharedRecords] = useState<number | null>(null);
  const [lastFreshStartAt, setLastFreshStartAt] = useState<string | null>(null);
  const [localCounts, setLocalCounts] = useState<Counts>({});
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [result, setResult] = useState<FreshStartResult | null>(null);

  const loadCounts = async () => {
    try {
      const r = await fetch("/api/fresh-start", { cache: "no-store" });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "Counts load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
      setCounts(data.counts || {});
      setAttendanceRecords(typeof data.attendanceRecords === "number" ? data.attendanceRecords : null);
      setLegacySharedRecords(typeof data.legacySharedRecords === "number" ? data.legacySharedRecords : null);
      setLastFreshStartAt(data.lastFreshStartAt || null);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Counts load ചെയ്യാൻ കഴിഞ്ഞില്ല. Refresh ചെയ്ത് നോക്കൂ.");
    }
    const local: Counts = {};
    for (const row of LOCAL_ROWS) local[row.key] = localCount(row.key);
    setLocalCounts(local);
  };

  useEffect(() => {
    try {
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
      setIsAdmin(String(user?.role || "").toLowerCase() === "admin");
    } catch {
      setIsAdmin(false);
    }
    loadCounts();
  }, []);

  const runFreshStart = async () => {
    if (confirmation.trim() !== FRESH_START_CONFIRMATION || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/fresh-start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: confirmation.trim() }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || "Fresh Start നടന്നില്ല. വീണ്ടും ശ്രമിക്കൂ.");
      // Mirror the cleared store into this PC at once (empties included,
      // local-only account keys emptied, epoch marker adopted).
      const localCleared = data.store ? applyFreshStartToThisPc(data.store) : {};
      setResult({ ...data, localCounts: localCleared });
      setConfirmation("");
      await loadCounts();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Fresh Start നടന്നില്ല. വീണ്ടും ശ്രമിക്കൂ.");
    } finally {
      setBusy(false);
    }
  };

  const countCell = (value: number | null | undefined) =>
    value === null || value === undefined || value < 0 ? "—" : value.toLocaleString("en-IN");

  if (isAdmin === false) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <Link href="/dashboard/settings" className="inline-flex items-center gap-2 text-sm font-black text-slate-500 hover:text-slate-800 dark:hover:text-slate-100">
          <ArrowLeft className="h-4 w-4" /> Settings
        </Link>
        <div className="mt-6 rounded-3xl border border-red-200 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950/40">
          <h1 className="flex items-center gap-2 text-xl font-black text-red-700 dark:text-red-300">
            <ShieldAlert className="h-6 w-6" /> Fresh Start — Admin only
          </h1>
          <p className="mt-2 text-sm font-bold text-red-600 dark:text-red-400">
            ഈ page Admin login-ന് മാത്രമാണ്. Admin ആയി login ചെയ്ത് വീണ്ടും തുറക്കൂ.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <Link href="/dashboard/settings" className="inline-flex items-center gap-2 text-sm font-black text-slate-500 hover:text-slate-800 dark:hover:text-slate-100">
        <ArrowLeft className="h-4 w-4" /> Settings
      </Link>

      <div className="mt-4 overflow-hidden rounded-3xl border border-red-200 bg-white shadow-sm dark:border-red-900 dark:bg-slate-900">
        <div className="bg-gradient-to-r from-red-600 to-rose-600 px-6 py-5 text-white">
          <h1 className="flex items-center gap-3 text-2xl font-black">
            <RotateCcw className="h-7 w-7" /> Fresh Start — Clear All Accounts
          </h1>
          <p className="mt-1 text-sm font-bold text-red-100">
            എല്ലാ കണക്കുകളും clear ചെയ്ത് പൂജ്യത്തിൽ നിന്ന് തുടങ്ങാം. ആദ്യത്തെ പുതിയ bill: AKS-0127-00001.
          </p>
          {lastFreshStartAt && (
            <p className="mt-1 text-xs font-bold text-red-200">
              Last Fresh Start: {new Date(lastFreshStartAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
            </p>
          )}
        </div>

        <div className="space-y-6 px-6 py-6">
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
            <p className="flex items-start gap-2 text-sm font-black text-amber-800 dark:text-amber-200">
              <TriangleAlert className="mt-0.5 h-5 w-5 flex-none" />
              ആദ്യം എല്ലാ computer-ലും phone-ലും site close ചെയ്യൂ. Fresh Start കഴിഞ്ഞ് ഒരു PC മാത്രം ആദ്യം തുറന്ന്
              എല്ലാം zero ആണെന്ന് ഉറപ്പാക്കൂ, പിന്നെ മറ്റ് PC-കൾ ഓരോന്നായി തുറക്കൂ. Close ചെയ്യാത്ത PC-യിൽ നിന്ന്
              പഴയ കണക്ക് തിരികെ വരാതിരിക്കാൻ സംരക്ഷണം ഉണ്ട്, എങ്കിലും close ചെയ്യുന്നതാണ് ഏറ്റവും സുരക്ഷിതം.
            </p>
            <p className="mt-2 text-sm font-bold text-amber-700 dark:text-amber-300">
              Backup ഇല്ല, undo ഇല്ല. Clear ചെയ്ത കണക്ക് തിരികെ കിട്ടില്ല.
            </p>
          </div>

          <section>
            <h2 className="text-base font-black text-slate-800 dark:text-slate-100">Clear ആകുന്നത് (ഇപ്പോഴുള്ള എണ്ണം)</h2>
            <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
              {CLEAR_ROWS.map((row) => (
                <div key={row.key} className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5 text-sm last:border-b-0 dark:border-slate-800">
                  <span className="font-bold text-slate-600 dark:text-slate-300">{row.label}</span>
                  <span className="font-black text-slate-900 dark:text-white">{countCell(counts?.[row.key])}</span>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5 text-sm dark:border-slate-800">
                <span className="font-bold text-slate-600 dark:text-slate-300">Attendance records (server)</span>
                <span className="font-black text-slate-900 dark:text-white">{countCell(attendanceRecords)}</span>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5 text-sm dark:border-slate-800">
                <span className="font-bold text-slate-600 dark:text-slate-300">Old shared billing records (legacy)</span>
                <span className="font-black text-slate-900 dark:text-white">{countCell(legacySharedRecords)}</span>
              </div>
              {LOCAL_ROWS.map((row) => (
                <div key={row.key} className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5 text-sm last:border-b-0 dark:border-slate-800">
                  <span className="font-bold text-slate-600 dark:text-slate-300">{row.label}</span>
                  <span className="font-black text-slate-900 dark:text-white">{countCell(localCounts[row.key])}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm font-bold text-slate-600 dark:text-slate-300">
              Wallet balances ({countCell(counts?.managedWallets)} wallets) ഉം customer balances
              ({countCell(counts?.managedCustomers)} customers) ഉം ₹0 ആകും — list അതുപോലെ നിലനിൽക്കും.
              Staff Performance പൂജ്യത്തിൽ നിന്ന് തുടങ്ങും.
            </p>
          </section>

          <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
            <h2 className="text-base font-black text-emerald-800 dark:text-emerald-200">പോകാത്തത്</h2>
            <p className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-300">
              Customer list, services, staff login, settings, Feature Permissions, Resume Builder,
              Customer Forms, Smart Contacts, notices, connections — മറ്റ് എല്ലാ tools-ന്റെയും data/history
              അതുപോലെ നിലനിൽക്കും.
            </p>
          </section>

          {result && (
            <section className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/40">
              <h2 className="text-base font-black text-emerald-800 dark:text-emerald-200">
                ✅ Fresh Start കഴിഞ്ഞു — {new Date(result.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
              </h2>
              <ul className="mt-2 space-y-1 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                {CLEAR_ROWS.map((row) => (
                  <li key={row.key}>{row.label}: {countCell(result.counts?.[row.key])} cleared</li>
                ))}
                <li>Attendance records: {countCell(result.attendanceDeleted)} cleared</li>
                <li>Old shared billing records: {countCell(result.legacySharedRecordsDeleted)} cleared</li>
                <li>Wallets zeroed: {countCell(result.walletsZeroed)} · Customers zeroed (list kept): {countCell(result.customersZeroed)}</li>
                <li>Old bill IDs blocked from returning: {countCell(result.tombstonedBillIds)}</li>
                {LOCAL_ROWS.map((row) => (
                  <li key={row.key}>{row.label}: {countCell(result.localCounts?.[row.key])} cleared on this PC</li>
                ))}
              </ul>
              {result.warnings.map((warning) => (
                <p key={warning} className="mt-2 text-sm font-black text-amber-700 dark:text-amber-300">⚠️ {warning}</p>
              ))}
              <p className="mt-3 text-sm font-black text-emerald-800 dark:text-emerald-200">
                ഇനി മറ്റ് PC-കൾ ഓരോന്നായി തുറക്കൂ. ഓരോന്നിലും Dashboard / Billed Services / Credit / Wallet
                എല്ലാം zero ആണെന്ന് നോക്കൂ. ആദ്യത്തെ പുതിയ bill AKS-0127-00001 ആയിരിക്കും.
              </p>
            </section>
          )}

          {notice && (
            <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-black text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {notice}
            </p>
          )}

          <section className="rounded-2xl border border-red-200 p-4 dark:border-red-900">
            <label htmlFor="fresh-start-confirmation" className="text-sm font-black text-slate-800 dark:text-slate-100">
              ഉറപ്പാക്കാൻ <span className="text-red-600 dark:text-red-400">{FRESH_START_CONFIRMATION}</span> എന്ന് type ചെയ്യൂ
            </label>
            <div className="mt-3 flex flex-col gap-3 sm:flex-row">
              <input
                id="fresh-start-confirmation"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                placeholder={FRESH_START_CONFIRMATION}
                autoComplete="off"
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base font-black tracking-widest text-slate-900 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-200 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
              />
              <button
                type="button"
                onClick={runFreshStart}
                disabled={busy || confirmation.trim() !== FRESH_START_CONFIRMATION}
                className="flex-none rounded-xl bg-red-600 px-6 py-3 text-base font-black text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
              >
                {busy ? "Clear ചെയ്യുന്നു…" : "Clear All Accounts"}
              </button>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
