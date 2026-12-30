"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ShieldCheck, RefreshCw, Search, Settings2, LayoutDashboard,
  Briefcase, Wallet, SlidersHorizontal, Save, CheckCircle2, AlertTriangle,
  LayoutGrid, Sparkles,
} from "lucide-react";
import { confirmPopup } from "@/lib/components/AppPopup";
import { featureIcon } from "@/app/components/feature-icons";
import { supabase } from "@/lib/supabase";
import {
  CREDIT_ACCESS_KEY, CREDIT_ACCESS_ROW_ID, CREDIT_ALL_STAFF_FEATURE,
  PERMISSION_CATALOG, PERMISSION_GROUPS, catalogEntry, defaultPermissions,
  mergePermissions, type PermissionItem, type RoleAccessKey,
} from "@/lib/feature-permissions";

const ROLES: Array<{ key: RoleAccessKey; label: string; note: string }> = [
  { key: "staffAccess", label: "Staff", note: "Regular staff logins" },
  { key: "accountantAccess", label: "Accounting Staff", note: "Accountant logins" },
  { key: "onlineStaffAccess", label: "Online Staff", note: "Online staff logins" },
];

const GROUP_ICONS: Record<string, React.ReactNode> = {
  "Sidebar & Dashboard": <LayoutDashboard size={18} />,
  Tools: <LayoutGrid size={18} />,
  Services: <Briefcase size={18} />,
  "Accounting & Credit": <Wallet size={18} />,
  "Extra Features": <Sparkles size={18} />,
  "Settings & Admin": <SlidersHorizontal size={18} />,
};

/* Soft per-group tint for the small row icons. */
const GROUP_TINTS: Record<string, string> = {
  "Sidebar & Dashboard": "bg-cyan-50 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-300",
  Tools: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
  Services: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
  "Accounting & Credit": "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  "Extra Features": "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  "Settings & Admin": "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

export default function FeaturePermissionsPage() {
  const [permissions, setPermissions] = useState<PermissionItem[]>(defaultPermissions);
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [role, setRole] = useState<RoleAccessKey>("staffAccess");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [legacyCreditGrant, setLegacyCreditGrant] = useState(false);

  const dirty = savedSnapshot !== "" && JSON.stringify(permissions) !== savedSnapshot;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/feature-permissions", {
          credentials: "same-origin", cache: "no-store",
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "Could not load feature permissions.");
        let merged = mergePermissions(result.permissions);

        // Older Credit Details-only accountant toggle: show it as the
        // new all-staff credit permission so the grant is not lost.
        try {
          const { data } = await supabase
            .from("feature_permissions").select("permissions")
            .eq("id", CREDIT_ACCESS_ROW_ID).maybeSingle();
          const settings = data?.permissions as { storageKey?: string; data?: { accountantCanViewAll?: boolean } } | null;
          if (settings?.storageKey === CREDIT_ACCESS_KEY && settings?.data?.accountantCanViewAll === true) {
            if (!cancelled) setLegacyCreditGrant(true);
            merged = merged.map((item) =>
              item.featureName === CREDIT_ALL_STAFF_FEATURE
                ? { ...item, accountantAccess: true } : item);
          }
        } catch { /* legacy row is optional */ }

        if (cancelled) return;
        setPermissions(merged);
        setSavedSnapshot(JSON.stringify(merged));
        localStorage.setItem("role_feature_permissions", JSON.stringify(merged));
        // Persist newly added features so every device reads the full list.
        const storedCount = Array.isArray(result.permissions) ? result.permissions.length : 0;
        if (storedCount !== merged.length) {
          await fetch("/api/feature-permissions", {
            method: "PUT", headers: { "Content-Type": "application/json" },
            credentials: "same-origin", body: JSON.stringify({ permissions: merged }),
          }).catch(() => {});
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Could not load feature permissions.");
          try {
            const cached = JSON.parse(localStorage.getItem("role_feature_permissions") || "[]");
            const merged = mergePermissions(cached);
            setPermissions(merged);
            setSavedSnapshot(JSON.stringify(merged));
          } catch { /* defaults already shown */ }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const toggle = (id: string) => {
    setMessage("");
    setPermissions((items) => items.map((item) =>
      item.id === id ? { ...item, [role]: !item[role] } : item));
  };

  const setGroup = (group: string, value: boolean) => {
    setMessage("");
    const names = new Set(PERMISSION_CATALOG.filter((i) => i.group === group).map((i) => i.featureName));
    setPermissions((items) => items.map((item) =>
      names.has(item.featureName) ? { ...item, [role]: value } : item));
  };

  const save = async () => {
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/feature-permissions", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        credentials: "same-origin", body: JSON.stringify({ permissions }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Permissions could not be saved.");

      // Keep the older Credit Details accountant toggle in sync with
      // the new permission, so unticking here really removes access.
      const accountantCredit = permissions.find(
        (i) => i.featureName === CREDIT_ALL_STAFF_FEATURE)?.accountantAccess === true;
      const payload = { storageKey: CREDIT_ACCESS_KEY, version: 1, data: { accountantCanViewAll: accountantCredit } };
      const { error: updateError } = await supabase.from("feature_permissions")
        .update({ permissions: payload, updated_at: new Date().toISOString() })
        .eq("id", CREDIT_ACCESS_ROW_ID);
      if (updateError) {
        await supabase.from("feature_permissions")
          .insert({ id: CREDIT_ACCESS_ROW_ID, permissions: payload, updated_at: new Date().toISOString() });
      }
      setLegacyCreditGrant(accountantCredit);
      setSavedSnapshot(JSON.stringify(permissions));
      localStorage.setItem("role_feature_permissions", JSON.stringify(permissions));
      setMessage("Permissions saved. Staff will see the change on their next page load.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Permissions could not be saved.");
    } finally { setSaving(false); }
  };

  const reset = async () => {
    if (!await confirmPopup("Reset all roles to the default permissions? Nothing is saved until you press Save.", { danger: true })) return;
    setPermissions(defaultPermissions());
    setMessage("");
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return permissions.filter((item) => {
      if (!q) return true;
      const meta = catalogEntry(item.featureName);
      return item.featureName.toLowerCase().includes(q) ||
        (meta?.description || "").toLowerCase().includes(q) ||
        (meta?.group || "").toLowerCase().includes(q);
    });
  }, [permissions, search]);

  const groups = [...PERMISSION_GROUPS, "Other"].filter((group) =>
    visible.some((item) => (catalogEntry(item.featureName)?.group || "Other") === group));

  return (
    <>
      <div className="mb-4 flex justify-end">
        <a href="/dashboard/settings" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-black text-slate-700 shadow-sm hover:border-cyan-300 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
          <Settings2 size={16} /> All Settings
        </a>
      </div>
      <div className="staff-fill mx-auto w-full max-w-[1200px] p-4 sm:p-5 lg:p-6 [&>section:last-of-type]:flex-1">
        <div className="relative mb-5 overflow-hidden rounded-[30px] border border-cyan-400/20 bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 p-6 text-white shadow-[0_22px_55px_rgba(15,23,42,0.18)] sm:p-7">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h1 className="flex items-center gap-2.5 text-2xl font-black tracking-tight sm:text-3xl">
                <ShieldCheck size={28} className="text-cyan-300" /> Feature Permissions
              </h1>
              <p className="mt-1 text-xs font-medium text-cyan-100/75 sm:text-sm">
                Every part of the site is listed here — sidebar, each tool, settings and extra features. Tick what each role can see and open; unticked items disappear and cannot be opened by direct link.
              </p>
              <p className="mt-2 inline-flex rounded-full border border-amber-300/40 bg-amber-400/10 px-3 py-1 text-[11px] font-black text-amber-200">
                Admin always has full access
              </p>
            </div>
            <div className="flex gap-2">
              <button onClick={reset} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/10 px-4 py-2.5 text-sm font-black text-white backdrop-blur-xl transition hover:bg-white/15">
                <RefreshCw size={16} /> Reset defaults
              </button>
              <button onClick={() => void save()} disabled={!dirty || saving || loading}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-sm font-black text-white shadow-lg shadow-cyan-500/25 transition enabled:hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40">
                <Save size={16} /> {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
          {dirty && (
            <p role="status" className="mt-4 flex items-center gap-2 rounded-2xl border border-amber-300/40 bg-amber-400/10 px-4 py-2.5 text-xs font-black text-amber-100">
              <AlertTriangle size={15} /> Unsaved changes — press Save to apply them.
            </p>
          )}
          {message && (
            <p role="status" className="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-300/40 bg-emerald-400/10 px-4 py-2.5 text-xs font-black text-emerald-100">
              <CheckCircle2 size={15} /> {message}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-4 rounded-2xl border border-rose-300/40 bg-rose-400/10 px-4 py-2.5 text-xs font-black text-rose-100">{error}</p>
          )}
        </div>

        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Role">
            {ROLES.map((r) => {
              const on = permissions.filter((i) => i[r.key]).length;
              const active = role === r.key;
              return (
                <button key={r.key} role="tab" aria-selected={active} onClick={() => setRole(r.key)}
                  className={`rounded-2xl border px-4 py-3 text-left shadow-sm transition hover:-translate-y-0.5 ${active
                    ? "border-cyan-500 bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-cyan-500/25"
                    : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"}`}>
                  <span className="block text-sm font-black">{r.label}</span>
                  <span className={`mt-0.5 block text-[11px] font-semibold ${active ? "text-cyan-100" : "text-slate-400"}`}>
                    {r.note} · {on}/{permissions.length} on
                  </span>
                </button>
              );
            })}
          </div>
          <label className="relative block lg:w-80">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search permissions…"
              className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm font-semibold text-slate-700 shadow-sm outline-none transition focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
          </label>
        </div>

        {loading ? (
          <p className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm font-bold text-slate-400 dark:border-slate-700 dark:bg-slate-900">Loading permissions…</p>
        ) : groups.length === 0 ? (
          <p className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm font-bold text-slate-400 dark:border-slate-700 dark:bg-slate-900">No permission matches “{search}”.</p>
        ) : groups.map((group) => {
          const items = visible.filter((i) => (catalogEntry(i.featureName)?.group || "Other") === group);
          const allInGroup = permissions.filter((i) => (catalogEntry(i.featureName)?.group || "Other") === group);
          const onCount = allInGroup.filter((i) => i[role]).length;
          return (
            <section key={group} className="mb-5 overflow-hidden rounded-3xl border border-slate-200/80 bg-white/95 shadow-[0_12px_35px_rgba(15,23,42,0.06)] dark:border-slate-700 dark:bg-slate-900/95">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-5 py-4 dark:border-slate-800 dark:bg-slate-800/60">
                <h2 className="flex items-center gap-2.5 text-base font-black tracking-tight text-slate-800 dark:text-slate-100">
                  <span className="rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 p-2 text-white">{GROUP_ICONS[group] || <ShieldCheck size={18} />}</span>
                  {group}
                  <span className="rounded-full border border-cyan-100 bg-cyan-50 px-2.5 py-0.5 text-[11px] font-black text-cyan-700 dark:border-cyan-900 dark:bg-cyan-950 dark:text-cyan-300">
                    {onCount}/{allInGroup.length} on
                  </span>
                </h2>
                <div className="flex gap-2">
                  <button onClick={() => setGroup(group, true)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-black text-slate-600 transition hover:border-cyan-300 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">Select all</button>
                  <button onClick={() => setGroup(group, false)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-black text-slate-600 transition hover:border-rose-300 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">Select none</button>
                </div>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((item) => {
                  const meta = catalogEntry(item.featureName);
                  const on = item[role];
                  const isCreditAll = item.featureName === CREDIT_ALL_STAFF_FEATURE;
                  return (
                    <li key={item.id} className={`flex items-center justify-between gap-4 px-5 py-3.5 transition ${on ? "bg-cyan-50/30 dark:bg-cyan-950/20" : ""}`}>
                      <span aria-hidden="true" className={`shrink-0 rounded-2xl p-2.5 ${GROUP_TINTS[group] || GROUP_TINTS["Settings & Admin"]} ${on ? "" : "opacity-45"}`}>
                        {React.createElement(featureIcon(meta?.icon), { size: 19, strokeWidth: 2.2 })}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-black text-slate-700 dark:text-slate-100">{item.featureName}</p>
                        <p className="mt-0.5 text-xs leading-5 text-slate-400 dark:text-slate-500">
                          {meta?.description || "Saved permission from an older version."}
                          {isCreditAll && role === "accountantAccess" && legacyCreditGrant &&
                            " Currently on from the older Credit Details access toggle."}
                        </p>
                      </div>
                      <button type="button" role="switch" aria-checked={on} aria-label={`${item.featureName} for ${ROLES.find((r) => r.key === role)?.label}`}
                        onClick={() => toggle(item.id)}
                        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-gradient-to-r from-cyan-500 to-blue-600 shadow-lg shadow-cyan-500/25" : "bg-slate-200 dark:bg-slate-700"}`}>
                        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-6" : "left-1"}`} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        <p className="pb-4 text-center text-[11px] font-semibold text-slate-400">
          Smart Contacts public page and the customer homepage are never locked by these switches.
        </p>
      </div>
    </>
  );
}
