"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";

export default function AttendanceQrPage() {
  const [qrUrl, setQrUrl] = useState("");
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "null");
      setAllowed(user?.role?.toLowerCase() === "admin");
      setQrUrl(`${window.location.origin}/attendance/scan`);
    } catch {
      setAllowed(false);
    }
  }, []);

  if (allowed === null) return <div className="p-8 text-sm text-slate-500">Loading…</div>;
  if (!allowed) return <div className="p-8 text-sm font-semibold text-rose-600">Admin access required.</div>;

  return (
    <main className="mx-auto max-w-3xl p-5 sm:p-8">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">Staff Management</p>
          <h1 className="mt-1 text-2xl font-black text-slate-900">Office QR Attendance</h1>
          <p className="mt-1 text-sm text-slate-500">ഒരേ QR Code എല്ലാ സ്റ്റാഫിനും ഉപയോഗിക്കാം.</p>
        </div>
        <Link href="/dashboard/staff-performance" className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700">Back</Link>
      </div>
      <section className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xl">
        <div className="mx-auto flex w-fit rounded-2xl border border-slate-100 bg-white p-5">
          {qrUrl ? <QRCodeSVG value={qrUrl} size={280} level="H" includeMargin /> : <div className="h-[280px] w-[280px] animate-pulse rounded-xl bg-slate-100" />}
        </div>
        <h2 className="mt-5 text-lg font-black text-slate-900">Scan to Mark Attendance</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">ഓരോ സ്റ്റാഫും സ്വന്തം ഫോണിൽ അക്കൗണ്ടിൽ login ചെയ്ത ശേഷം ഈ QR Code scan ചെയ്ത് Attendance mark ചെയ്യണം.</p>
        <p className="mt-4 break-all rounded-xl bg-slate-50 p-3 text-xs text-slate-500">{qrUrl}</p>
        <button onClick={() => window.print()} className="mt-5 rounded-xl bg-gradient-to-r from-indigo-600 via-teal-600 to-amber-500 px-7 py-3 text-sm font-black text-white print:hidden">Print QR Code</button>
      </section>
      <style jsx global>{`@media print { body * { visibility: hidden !important; } main, main * { visibility: visible !important; } main { position: absolute; inset: 0; max-width: none; } a, button { display: none !important; } }`}</style>
    </main>
  );
}
