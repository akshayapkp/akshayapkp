"use client";

/* Settings > Portal Websites — Master Settings ONLY.
   Edit portals, links, services and documents. The full Portal
   Websites tool (document checklist / print / WhatsApp) stays on
   the dashboard Tools page — it is not repeated here. */

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import PortalWebsitesTool from "@/app/portal-websites/PortalWebsitesTool";

export default function PortalMasterSettingsPage() {
  return (
    <div className="flex h-[calc(100dvh-16px)] min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-3 px-4 pt-3">
        <Link href="/dashboard/settings" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-black text-slate-600 shadow-sm transition hover:border-violet-300 hover:text-violet-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
          <ArrowLeft size={15} /> All Settings
        </Link>
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Master settings മാത്രം — portal / service / document list edit ചെയ്യാം. Customer document list print ചെയ്യാൻ dashboard-ലെ Portal Websites tool ഉപയോഗിക്കുക.
        </p>
      </div>
      <div className="min-h-0 flex-1 p-3">
        <PortalWebsitesTool masterOnly />
      </div>
    </div>
  );
}
