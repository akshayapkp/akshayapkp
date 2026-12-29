"use client";

/* Settings > Print Station Settings (2026-12-29 round 3).
   Pricing, payment, QR poster, centre location and Google Drive
   moved here from the Print Station page, which now keeps only
   Overview + Live Jobs. Same component, APIs and save path;
   admin-only in the UI and in every API behind it. */

import PrintStationAdmin from "@/app/dashboard/print-station/PrintStationAdmin";

export default function PrintStationSettingsPage() {
  return <PrintStationAdmin mode="settings" />;
}
