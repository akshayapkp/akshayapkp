"use client";

/**
 * Client access to per-login preferences (Area 10, 2026-12-30).
 *
 * One fetch per page load, shared by every component through a
 * module-level cache. The server decides identity from the session
 * cookie; this hook never sends a username.
 *
 * Integration contract (also for Area 4 Quick Hub cards):
 *   const prefs = useUserPreferences();
 *   prefs.ready                  // server answer arrived
 *   prefs.role / prefs.isAdmin
 *   prefs.get("dashboardCards")  // effective: own override ?? common
 *   prefs.source("dashboardCards") // "own" | "common" | "default"
 *   await prefs.save(key, value)            // own panel only
 *   await prefs.save(key, value, "common")  // admin: everyone
 *   await prefs.reset(key)                  // clear own -> common/default
 *
 * Before `ready`, keep rendering the existing localStorage/default
 * state (no flash regression); apply the preference when it lands.
 */

import { useEffect, useState } from "react";
import {
  isAdminRole,
  preferenceSource,
  resolvePreference,
  type PrefBag,
  type PrefKey,
  type PrefScope,
} from "@/lib/user-preferences";

export interface UserPreferencesState {
  ready: boolean;
  username: string;
  role: string;
  isAdmin: boolean;
  own: PrefBag;
  common: PrefBag;
}

const EMPTY: UserPreferencesState = {
  ready: false,
  username: "",
  role: "",
  isAdmin: false,
  own: {},
  common: {},
};

let cache: UserPreferencesState = EMPTY;
let inflight: Promise<UserPreferencesState> | null = null;
const listeners = new Set<(state: UserPreferencesState) => void>();

function publish(next: UserPreferencesState) {
  cache = next;
  listeners.forEach((listener) => listener(next));
}

async function fetchPreferences(): Promise<UserPreferencesState> {
  try {
    const response = await fetch("/api/user-preferences", { cache: "no-store" });
    if (!response.ok) return { ...EMPTY, ready: true };
    const data = await response.json();
    if (!data?.success) return { ...EMPTY, ready: true };
    return {
      ready: true,
      username: String(data.username ?? ""),
      role: String(data.role ?? ""),
      isAdmin: isAdminRole(data.role),
      own: (data.own ?? {}) as PrefBag,
      common: (data.common ?? {}) as PrefBag,
    };
  } catch {
    // Offline / not signed in: defaults stay, nothing breaks.
    return { ...EMPTY, ready: true };
  }
}

export function loadUserPreferences(): Promise<UserPreferencesState> {
  if (cache.ready) return Promise.resolve(cache);
  if (!inflight) {
    inflight = fetchPreferences().then((state) => {
      publish(state);
      return state;
    });
  }
  return inflight;
}

/** Save one preference. Staff always own-panel; admin may pass "common". */
export async function saveUserPreference(
  key: PrefKey,
  value: unknown,
  scope: PrefScope = "own"
): Promise<boolean> {
  try {
    const response = await fetch("/api/user-preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, value, scope }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) return false;
    publish({
      ...cache,
      ready: true,
      own: (data.own ?? cache.own) as PrefBag,
      common: (data.common ?? cache.common) as PrefBag,
    });
    return true;
  } catch {
    return false;
  }
}

export function useUserPreferences() {
  const [state, setState] = useState<UserPreferencesState>(cache);

  useEffect(() => {
    listeners.add(setState);
    void loadUserPreferences();
    return () => {
      listeners.delete(setState);
    };
  }, []);

  return {
    ...state,
    get<T = unknown>(key: PrefKey): T | undefined {
      return resolvePreference(key, state.own, state.common) as T | undefined;
    },
    source(key: PrefKey) {
      return preferenceSource(key, state.own, state.common);
    },
    save: saveUserPreference,
    reset(key: PrefKey, scope: PrefScope = "own") {
      return saveUserPreference(key, null, scope);
    },
  };
}
