/* Mascot smart comments — staff-only, deterministic numbers
 * (Irfan, 2026-12-31). Pure core, unit-tested with dummy data.
 *
 * Numbers come from the SAME engine as the Staff AI Chatbot report
 * control (staffTotals / creditOutstanding / bonusFor = 5% of total
 * service charge, Quick/Petty included via performance records).
 * Privacy: a staff login hears ONLY their own numbers; admin hears
 * the all-staff summary. Never on the customer homepage — the API
 * route requires a staff session and the component only asks in
 * staff mode.
 *
 * AI phrasing is optional (Connections → Mascot Buddy): the model
 * only rephrases the Malayalam template below, and the result is
 * accepted only when every number is preserved exactly (same
 * multiset) — otherwise the template is spoken as-is. No key /
 * AI error = template. Numbers are never invented by AI. */

import {
  bonusFor,
  creditOutstanding,
  normStaff,
  staffTotals,
} from "../app/dashboard/staff-performance/reporting.ts";
import { creditStaffValues } from "./credit-bills.ts";
import { isAdminRole } from "./feature-permissions.ts";
import { fmtRs, type ReportActor, type ReportData } from "./staff-assistant/report.ts";

export interface SmartCommentNumbers {
  /** true = admin all-staff summary; false = own login only. */
  scopeAll: boolean;
  /** Pending (unpaid) credit total, all dates. */
  pendingCredit: number;
  pendingCreditBills: number;
  /** Today's service charge total + 5% bonus. */
  todayServiceCharge: number;
  todayBonus: number;
  todayBills: number;
  /** Dashboard bell total (active notices + unread announcements). */
  unreadNotifications: number;
}

/**
 * Deterministic numbers for one actor. `todayKey` is IST yyyy-mm-dd.
 * Staff: only records whose staff name matches their login username
 * (same identity rule as chatbot reports). Admin: everyone.
 */
export function smartCommentNumbers(
  actor: Pick<ReportActor, "username" | "role">,
  data: Pick<ReportData, "performanceRecords" | "creditBills">,
  todayKey: string,
  unreadNotifications: number,
): SmartCommentNumbers {
  const scopeAll = isAdminRole(actor.role);
  const own = normStaff(actor.username);
  const inScope = (staffValue: unknown) =>
    scopeAll || normStaff(staffValue) === own;

  const rows = staffTotals(data.performanceRecords, todayKey, todayKey).filter(
    (r) => inScope(r.staffName),
  );
  const todayServiceCharge = rows.reduce((s, r) => s + Number(r.serviceCharge || 0), 0);
  const todayBills = rows.reduce((s, r) => s + Number(r.bills || 0), 0);

  const bills = data.creditBills.filter(
    (b) =>
      creditStaffValues(b).some((v) => inScope(v)) ||
      (scopeAll && creditStaffValues(b).length === 0),
  );
  const credit = creditOutstanding(bills);

  return {
    scopeAll,
    pendingCredit: credit.totalAmount,
    pendingCreditBills: credit.totalCount,
    todayServiceCharge,
    todayBonus: bonusFor(todayServiceCharge),
    todayBills,
    unreadNotifications: Math.max(0, Math.floor(Number(unreadNotifications) || 0)),
  };
}

/* ------------------------------------------------------------------ */
/* Malayalam templates (spoken when no AI key / AI fails / AI alters)  */
/* ------------------------------------------------------------------ */

export function creditLine(n: SmartCommentNumbers): string | null {
  if (!(n.pendingCredit > 0)) return null;
  return n.scopeAll
    ? `എല്ലാ staff-ഉം കൂടി ${fmtRs(n.pendingCredit)} credit ബാക്കിയുണ്ട്, പൈസ വാങ്ങിയോ? 💰`
    : `${fmtRs(n.pendingCredit)} credit ബാക്കിയുണ്ട്, പൈസ വാങ്ങിയോ? 💰`;
}

export function notificationLine(n: SmartCommentNumbers): string | null {
  if (!(n.unreadNotifications > 0)) return null;
  return `പുതിയ ${n.unreadNotifications} notification വന്നിട്ടുണ്ട്! 🔔 Bell നോക്കൂ!`;
}

/** Login / dashboard arrival: pending credit + unread notifications. */
export function loginSmartLines(n: SmartCommentNumbers): string[] {
  return [creditLine(n), notificationLine(n)].filter(
    (x): x is string => Boolean(x),
  );
}

/** Evening (~16:30 tea / 17:00): today's charge + bonus, credit again. */
export function eveningSmartLines(n: SmartCommentNumbers): string[] {
  const who = n.scopeAll ? "ഇന്ന് എല്ലാ staff-ഉം കൂടി" : "ഇന്ന് നിങ്ങളുടെ";
  const lines = [
    `${who} service charge ${fmtRs(n.todayServiceCharge)}, bonus ${fmtRs(n.todayBonus)} കിട്ടും! ⭐`,
  ];
  const credit = creditLine(n);
  if (credit) lines.push(credit);
  return lines;
}

/* ------------------------------------------------------------------ */
/* Timing / frequency rules (pure; component stores the once-flags)    */
/* ------------------------------------------------------------------ */

/** Evening smart comment window: ~17:00 to 20:00 IST (16:30 tea
 *  reminder stays its own line; totals follow at 17:00). */
export function isEveningSmartTime(istMins: number): boolean {
  return istMins >= 17 * 60 && istMins < 20 * 60;
}

/** Announce notifications only when the unread count grows. */
export function shouldAnnounceNotifications(
  previous: number | null,
  next: number,
): boolean {
  return previous !== null && next > previous && next > 0;
}

/* ------------------------------------------------------------------ */
/* AI phrasing guard: numbers must survive EXACTLY (same multiset)     */
/* ------------------------------------------------------------------ */

function numberMultiset(s: string): string[] {
  return (s.match(/\d[\d,]*\.?\d*/g) || [])
    .map((x) => x.replace(/,/g, "").replace(/\.0+$/, ""))
    .sort();
}

/**
 * Accept an AI rephrase only when it keeps every number of the
 * template exactly (none added, dropped or changed) and stays a
 * short single comment. Otherwise the caller speaks the template.
 */
export function aiPhrasingAccepted(template: string, aiText: string): boolean {
  const text = String(aiText || "").trim();
  if (!text || text.length > 240 || text.includes("\n")) return false;
  const a = numberMultiset(template);
  const b = numberMultiset(text);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
