/**
 * Welcome 2027 — one-time first-login greeting for staff (2027-01-01).
 *
 * Shown once per staff LOGIN (not per device): the "seen" flag lives in
 * the per-login user-preferences store (key "welcome2027Seen", shared
 * akshaya_shared_records row, no migration), so dismissing it on one
 * centre computer hides it on every computer for that login. A
 * per-username localStorage flag is kept as an offline fallback.
 *
 * Window: January 2027 (Asia/Kolkata). A staff member whose first 2027
 * login is any day in January still gets the greeting; after January it
 * never appears, so nobody meets a stale "Happy New Year" mid-year.
 * Staff dashboard only — never on the customer homepage.
 *
 * Preview (demo/testing, does not mark seen): ?welcome2027=preview
 *
 * Pure module (no DOM) so scripts/test-welcome-2027.mjs can exercise it.
 */

import { istDateString } from "../app/lib/festivals.ts";

export const WELCOME_2027_PREF_KEY = "welcome2027Seen" as const;

/** First and last IST dates (inclusive) the greeting may appear. */
export const WELCOME_2027_START = "2027-01-01";
export const WELCOME_2027_END = "2027-01-31";

export interface Welcome2027Seen {
  seen: true;
  /** ISO timestamp of the dismiss, for the record. */
  seenAt?: string;
}

/** Per-username localStorage fallback key (case-insensitive login). */
export function welcome2027LocalKey(username: string): string {
  return `akshaya-welcome-2027-seen:${String(username ?? "").trim().toLowerCase()}`;
}

export function isWelcome2027Window(now: Date = new Date()): boolean {
  const today = istDateString(now);
  return today >= WELCOME_2027_START && today <= WELCOME_2027_END;
}

export interface Welcome2027Decision {
  /** Shared per-login store says this login already dismissed it. */
  seenShared: boolean;
  /** This device says this login already dismissed it. */
  seenLocal: boolean;
  /** ?welcome2027=preview demo override (never marks seen). */
  preview: boolean;
}

export function shouldShowWelcome2027(
  decision: Welcome2027Decision,
  now: Date = new Date()
): boolean {
  if (decision.preview) return true;
  if (decision.seenShared || decision.seenLocal) return false;
  return isWelcome2027Window(now);
}
