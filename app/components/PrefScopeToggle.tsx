"use client";

/**
 * Admin scope choice shown wherever a shared thing is customized
 * (Irfan, 2026-12-30): "For everyone (common)" vs "Only my panel".
 * Staff never see the choice — their changes are always own-panel,
 * and the server refuses a staff common write regardless.
 */

import type { PrefScope } from "@/lib/user-preferences";

export default function PrefScopeToggle({
  isAdmin,
  scope,
  onChange,
  compact = false,
}: {
  isAdmin: boolean;
  scope: PrefScope;
  onChange: (scope: PrefScope) => void;
  compact?: boolean;
}) {
  if (!isAdmin) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/10 px-2.5 py-1 text-[11px] font-bold text-slate-500 dark:text-slate-300">
        👤 Only my panel
      </span>
    );
  }
  const option = (value: PrefScope, label: string, title: string) => (
    <button
      type="button"
      key={value}
      onClick={() => onChange(value)}
      aria-pressed={scope === value}
      title={title}
      className={`rounded-full px-3 py-1.5 text-[11px] font-extrabold transition ${
        scope === value
          ? "bg-violet-600 text-white shadow-sm"
          : "text-slate-500 hover:bg-slate-500/10 dark:text-slate-300"
      }`}
    >
      {label}
    </button>
  );
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-slate-300/60 bg-white/70 p-1 dark:border-white/15 dark:bg-white/10 ${
        compact ? "" : "flex-wrap"
      }`}
      role="group"
      aria-label="Apply this change to"
    >
      {option(
        "common",
        "👥 For everyone (common)",
        "Default for all staff who have not customized their own panel"
      )}
      {option("own", "👤 Only my panel", "Changes only your own admin panel")}
    </span>
  );
}
