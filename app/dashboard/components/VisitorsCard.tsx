"use client";

/* Dashboard Visitors card (2026-12-31): today + now-online at a
 * glance, opens the full Visitors page. Hidden when the Visitors
 * Count Feature Permission is OFF for this login. */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Eye } from "lucide-react";
import { useFeatureAccess } from "@/app/components/FeatureGate";
import { formatCount } from "@/lib/visitors-core";

export default function VisitorsCard() {
  const allowed = useFeatureAccess("Visitors Count");
  const [stats, setStats] = useState<{ today: number; online: number; total: number } | null>(null);

  useEffect(() => {
    if (allowed !== true) return;
    let cancelled = false;
    const load = () =>
      fetch("/api/visitors?stats=1")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!cancelled && data?.stats) {
            setStats({
              today: Number(data.stats.today) || 0,
              online: Number(data.stats.online) || 0,
              total: Number(data.stats.total) || 0,
            });
          }
        })
        .catch(() => {});
    load();
    const timer = window.setInterval(load, 60_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [allowed]);

  if (allowed !== true) return null;

  return (
    <Link
      href="/dashboard/visitors"
      className="group flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-sky-100 bg-gradient-to-r from-sky-50 to-blue-50 px-5 py-3.5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:from-sky-950/60 dark:to-blue-950/60"
      aria-label="Visitors — full page തുറക്കൂ"
    >
      <span className="inline-flex items-center gap-2 text-sm font-black text-sky-800 dark:text-sky-200">
        <Eye size={17} aria-hidden="true" /> Visitors
      </span>
      <span className="text-sm text-slate-600 dark:text-slate-300">
        ഇന്ന് <b className="text-base font-black text-slate-900 dark:text-white">{stats ? formatCount(stats.today) : "…"}</b> പേർ
      </span>
      <span className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" aria-hidden="true" />
        ഇപ്പോൾ site-ൽ <b className="text-base font-black text-slate-900 dark:text-white">{stats ? formatCount(stats.online) : "…"}</b> പേർ
      </span>
      <span className="text-sm text-slate-600 dark:text-slate-300">
        ആകെ <b className="text-base font-black text-slate-900 dark:text-white">{stats ? `${formatCount(stats.total)}+` : "…"}</b>
      </span>
      <span className="ml-auto inline-flex items-center gap-1 text-xs font-black text-sky-700 group-hover:gap-2 dark:text-sky-300">
        വിശദമായി കാണൂ <ArrowRight size={13} aria-hidden="true" />
      </span>
    </Link>
  );
}
