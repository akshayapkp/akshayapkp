"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Result = { success: boolean; alreadyMarked?: boolean; attendance?: any; error?: string };

export default function AttendanceScanPage() {
  const [user, setUser] = useState<any>(null);
  const [checking, setChecking] = useState(true);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("loggedInUser");
      setUser(saved ? JSON.parse(saved) : null);
    } catch {
      setUser(null);
    }
    setChecking(false);
  }, []);

  const markAttendance = async () => {
    setChecking(true);
    setResult(null);
    try {
      const response = await fetch("/api/attendance", { method: "POST", cache: "no-store" });
      const data: Result = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Attendance could not be marked.");
      setResult(data);
      if (data.attendance) {
        const logs = JSON.parse(localStorage.getItem("staff_attendance_logs") || "[]");
        const dateKey = data.attendance.date;
        const key = String(data.attendance.staffName || "").trim().toLowerCase() + "|" + dateKey;
        const next = logs.filter((item: any) => {
          const itemDate = String(item.date || item.timestamp || "").slice(0, 10);
          return String(item.staffName || "").trim().toLowerCase() + "|" + itemDate !== key;
        });
        next.push(data.attendance);
        localStorage.setItem("staff_attendance_logs", JSON.stringify(next));
      }
    } catch (error) {
      setResult({ success: false, error: error instanceof Error ? error.message : "Something went wrong." });
    } finally {
      setChecking(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-teal-950 p-5">
      <section className="w-full max-w-md rounded-[28px] border border-white/20 bg-white/95 p-7 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 via-teal-600 to-amber-500 text-3xl text-white">✓</div>
        <p className="text-xs font-black uppercase tracking-[0.2em] text-indigo-600">Akshaya Centre Pookiparamba</p>
        <h1 className="mt-2 text-2xl font-black text-slate-900">QR Attendance</h1>
        {checking && !result ? (
          <p className="mt-5 text-sm text-slate-500">Checking your account…</p>
        ) : !user ? (
          <>
            <p className="mt-4 text-sm leading-6 text-slate-600">Attendance mark ചെയ്യാൻ ആദ്യം നിങ്ങളുടെ staff account ഉപയോഗിച്ച് ഈ ഫോണിൽ login ചെയ്യുക. Login ചെയ്ത ശേഷം QR വീണ്ടും scan ചെയ്യുക.</p>
            <Link href="/login" className="mt-6 inline-flex rounded-xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white">Go to Login</Link>
          </>
        ) : result?.success ? (
          <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <div className="text-3xl">✓</div>
            <h2 className="mt-2 text-lg font-black text-emerald-700">{result.alreadyMarked ? "Attendance Already Marked" : "Attendance Marked Successfully"}</h2>
            <p className="mt-2 text-sm font-semibold text-slate-700">{result.attendance?.staffName || user.username}</p>
            <p className="mt-1 text-xs text-slate-500">{result.attendance?.date} · {result.attendance?.loginTime}</p>
          </div>
        ) : (
          <>
            <p className="mt-4 text-sm text-slate-600">Logged in as <strong>{user.username}</strong></p>
            {result?.error && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{result.error}</p>}
            <button onClick={markAttendance} disabled={checking} className="mt-6 w-full rounded-xl bg-gradient-to-r from-indigo-600 via-teal-600 to-amber-500 px-5 py-3.5 text-sm font-black text-white shadow-lg disabled:opacity-60">
              {checking ? "Saving…" : "Mark My Attendance"}
            </button>
          </>
        )}
        <p className="mt-6 text-[11px] text-slate-400">One attendance entry per staff member per day.</p>
      </section>
    </main>
  );
}
