"use client";

/* Settings > Print Station Settings (2026-12-29 round 3).
   Pricing, payment, QR poster, centre location and Google Drive
   moved here from the Print Station page, which now keeps only
   Overview + Live Jobs. Same component, APIs and save path;
   admin-only in the UI and in every API behind it. */

import Link from "next/link";
import { ArrowRight, Printer } from "lucide-react";
import PrintStationAdmin from "@/app/dashboard/print-station/PrintStationAdmin";

export default function PrintStationSettingsPage() {
  return (
    <>
      <div className="mx-auto w-full max-w-6xl px-4 pt-4">
        <Link
          href="/print-station-admin"
          className="flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-sky-600 to-violet-600 px-5 py-4 text-white shadow-lg shadow-sky-600/20 transition hover:brightness-110"
        >
          <span className="flex items-center gap-3">
            <Printer size={22} aria-hidden="true" />
            <span>
              <span className="block text-base font-black">Print Station Live Jobs</span>
              <span className="block text-xs font-semibold text-sky-100">Customer print orders — accept, print, complete</span>
            </span>
          </span>
          <ArrowRight size={20} aria-hidden="true" />
        </Link>
      </div>
      <PrintStationAdmin mode="settings" />
    </>
  );
}
