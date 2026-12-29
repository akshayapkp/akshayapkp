"use client";

/* Client-side Feature Permissions gate for standalone staff tools
 * and floating features. Permissions load the same way the dashboard
 * layout loads them: central `feature_permissions` row via Supabase,
 * localStorage cache as offline fallback, registry defaults when
 * nothing is stored (defaults preserve previous access). Admin
 * always passes. One shared in-flight load per page. */

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  canAccessTool,
  defaultPermissions,
  deniedFeatureForPath,
  hasFeatureAccess,
  isAdminRole,
  mergePermissions,
  type PermissionItem,
} from "@/lib/feature-permissions";

export interface FeaturePermissionState {
  permissions: PermissionItem[];
  role: string;
  /** True until the central permissions row has been read (or timed out). */
  checking: boolean;
}

let sharedLoad: Promise<PermissionItem[]> | null = null;

function cachedPermissions(): PermissionItem[] {
  try {
    return mergePermissions(
      JSON.parse(localStorage.getItem("role_feature_permissions") || "[]")
    );
  } catch {
    return defaultPermissions();
  }
}

function loadPermissions(): Promise<PermissionItem[]> {
  if (!sharedLoad) {
    sharedLoad = (async () => {
      try {
        const { data, error } = await Promise.race([
          supabase.from("feature_permissions").select("permissions").eq("id", 1).maybeSingle(),
          new Promise<never>((_, reject) =>
            window.setTimeout(() => reject(new Error("timeout")), 3000)
          ),
        ]);
        if (error) throw error;
        if (Array.isArray(data?.permissions)) {
          localStorage.setItem(
            "role_feature_permissions",
            JSON.stringify(data.permissions)
          );
          return mergePermissions(data.permissions);
        }
        return cachedPermissions();
      } catch {
        return cachedPermissions();
      }
    })();
  }
  return sharedLoad;
}

export function useFeaturePermissions(): FeaturePermissionState {
  const [state, setState] = useState<FeaturePermissionState>(() => ({
    permissions: defaultPermissions(),
    role: "staff",
    checking: true,
  }));

  useEffect(() => {
    let cancelled = false;
    let role = "staff";
    try {
      role = String(
        JSON.parse(localStorage.getItem("loggedInUser") || "{}")?.role || "staff"
      ).toLowerCase();
    } catch { /* keep staff */ }
    if (isAdminRole(role)) {
      setState({ permissions: defaultPermissions(), role, checking: false });
      return;
    }
    // Show cache immediately, then refresh from the central row.
    setState({ permissions: cachedPermissions(), role, checking: true });
    loadPermissions().then((permissions) => {
      if (!cancelled) setState({ permissions, role, checking: false });
    });
    return () => { cancelled = true; };
  }, []);

  return state;
}

/** Access to one named feature; null while still checking. */
export function useFeatureAccess(featureName: string): boolean | null {
  const { permissions, role, checking } = useFeaturePermissions();
  if (isAdminRole(role)) return true;
  if (checking) return null;
  return canAccessTool(permissions, featureName, role);
}

/** Direct-URL gate for the current pathname (standalone tool pages). */
export function usePathGate(): { checking: boolean; deniedFeature: string | null } {
  const pathname = usePathname() || "";
  const { permissions, role, checking } = useFeaturePermissions();
  if (isAdminRole(role)) return { checking: false, deniedFeature: null };
  return {
    checking,
    deniedFeature: checking
      ? null
      : deniedFeatureForPath(permissions, pathname, role),
  };
}

export function NoAccessScreen({
  feature,
  backHref = "/dashboard/tools-hub",
  backLabel = "Back to Tools",
}: {
  feature: string;
  backHref?: string;
  backLabel?: string;
}) {
  const router = useRouter();
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-slate-100 p-4 dark:bg-slate-950">
      <div className="w-full max-w-lg rounded-[28px] border border-rose-200 bg-white/95 p-8 text-center shadow-xl dark:border-rose-900 dark:bg-slate-900/95">
        <p className="flex justify-center text-rose-500" aria-hidden="true">
          <Lock size={40} />
        </p>
        <h2 className="mt-3 text-xl font-black text-slate-800 dark:text-slate-100">
          No access to {feature}
        </h2>
        <p className="mt-2 text-sm font-medium leading-6 text-slate-500 dark:text-slate-400">
          Admin has not enabled {feature} for your role in Feature Permissions.
          Please ask admin if you need this page.
        </p>
        <button
          type="button"
          onClick={() => router.push(backHref)}
          className="mt-5 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-3 text-sm font-black text-white shadow-lg shadow-cyan-500/25 transition hover:-translate-y-0.5"
        >
          {backLabel}
        </button>
      </div>
    </main>
  );
}

/** Render children only when the named feature is ON for this role.
 *  Used by floating features (Petty, Staff AI Chatbot, calendar). */
export function FeatureGate({
  feature,
  children,
}: {
  feature: string;
  children: React.ReactNode;
}) {
  const access = useFeatureAccess(feature);
  if (access !== true) return null;
  return <>{children}</>;
}

export { hasFeatureAccess };
