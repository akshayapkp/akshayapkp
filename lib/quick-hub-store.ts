/* Quick Hub sync store (client side).
 *
 * Announcements + quick links sync through their own row
 * (QUICK_HUB_ROW_ID) in the existing feature_permissions table —
 * the same pattern as the homepage row (999998) and credit-access
 * row (999997) — so an announcement added on one centre computer
 * reaches the bell on every staff computer. localStorage stays as
 * the offline cache and the fallback when sync is unreachable.
 *
 * Safety: a save only writes the synced row when the initial load
 * actually read it (or found it empty). If the read failed, saves
 * stay local-only, so a stale computer can never wipe announcements
 * added elsewhere. Last save wins for this small list.
 */

import { supabase } from "./supabase";
import {
  HUB_ANNOUNCEMENTS_LOCAL_KEY,
  HUB_DASHBOARD_CARDS_LOCAL_KEY,
  HUB_LINKS_LOCAL_KEY,
  HUB_PERSONAL_CARDS_LOCAL_KEY,
  QUICK_HUB_ROW_ID,
  hubPayload,
  normalizeHubData,
  parseHubPayload,
  type HubData,
} from "./quick-hub";

export function readLocalHubData(): HubData {
  try {
    const cardsRaw = localStorage.getItem(HUB_DASHBOARD_CARDS_LOCAL_KEY);
    const personalRaw = localStorage.getItem(HUB_PERSONAL_CARDS_LOCAL_KEY);
    return normalizeHubData({
      announcements: JSON.parse(localStorage.getItem(HUB_ANNOUNCEMENTS_LOCAL_KEY) || "[]"),
      quickLinks: JSON.parse(localStorage.getItem(HUB_LINKS_LOCAL_KEY) || "[]"),
      // Absent key = never customized (defaults apply); a stored
      // empty array = admin removed every card. Keep them distinct.
      ...(cardsRaw === null ? {} : { dashboardCards: JSON.parse(cardsRaw) }),
      ...(personalRaw === null
        ? {}
        : { personalDashboardCards: JSON.parse(personalRaw) }),
    });
  } catch {
    return { announcements: [], quickLinks: [] };
  }
}

export function writeLocalHubData(data: HubData) {
  try {
    localStorage.setItem(HUB_ANNOUNCEMENTS_LOCAL_KEY, JSON.stringify(data.announcements));
    localStorage.setItem(HUB_LINKS_LOCAL_KEY, JSON.stringify(data.quickLinks));
    if (data.dashboardCards === undefined) {
      localStorage.removeItem(HUB_DASHBOARD_CARDS_LOCAL_KEY);
    } else {
      localStorage.setItem(
        HUB_DASHBOARD_CARDS_LOCAL_KEY,
        JSON.stringify(data.dashboardCards),
      );
    }
    if (!data.personalDashboardCards ||
        Object.keys(data.personalDashboardCards).length === 0) {
      localStorage.removeItem(HUB_PERSONAL_CARDS_LOCAL_KEY);
    } else {
      localStorage.setItem(
        HUB_PERSONAL_CARDS_LOCAL_KEY,
        JSON.stringify(data.personalDashboardCards),
      );
    }
  } catch {}
}

export interface HubLoadResult {
  data: HubData;
  /** true when the synced row was read (or confirmed empty). */
  synced: boolean;
}

export async function loadHubData(): Promise<HubLoadResult> {
  const local = readLocalHubData();
  try {
    const { data: row, error } = await supabase
      .from("feature_permissions")
      .select("permissions")
      .eq("id", QUICK_HUB_ROW_ID)
      .maybeSingle();
    if (error) return { data: local, synced: false };
    const remote = parseHubPayload(row?.permissions);
    if (!remote) {
      // Row not created yet: local list is the starting point and the
      // first save creates the row. Safe to sync-write.
      return { data: local, synced: true };
    }
    writeLocalHubData(remote);
    return { data: remote, synced: true };
  } catch {
    return { data: local, synced: false };
  }
}

/**
 * Save locally always; write the synced row only when `allowSync`
 * (the load read the row successfully). Returns true when synced.
 */
export async function saveHubData(data: HubData, allowSync: boolean): Promise<boolean> {
  writeLocalHubData(data);
  if (!allowSync) return false;
  try {
    const body = {
      permissions: hubPayload(data),
      updated_at: new Date().toISOString(),
    };
    const { error: updateError } = await supabase
      .from("feature_permissions")
      .update(body)
      .eq("id", QUICK_HUB_ROW_ID);
    if (!updateError) {
      // update() on a missing row succeeds with 0 rows in PostgREST;
      // verify the row now exists, otherwise insert it.
      const { data: check } = await supabase
        .from("feature_permissions")
        .select("id")
        .eq("id", QUICK_HUB_ROW_ID)
        .maybeSingle();
      if (check) return true;
    }
    const { error: insertError } = await supabase
      .from("feature_permissions")
      .insert({ id: QUICK_HUB_ROW_ID, ...body });
    return !insertError;
  } catch {
    return false;
  }
}
