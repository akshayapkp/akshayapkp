// Shared Staff Performance reporting math: attendance + late, credit,
// salary/bonus and per-staff totals. One place so the on-screen report,
// the PDF and the monthly Excel/Drive backup all tally the same way.
//
// Attendance source: `staff_attendance_logs` written when a staff member
// marks Present on the dashboard (timestamp + loginTime). There is no
// separate QR-attendance store in this codebase; late minutes are derived
// from the attendance-mark timestamp.
//
// Late rule (as described by the owner, no grace found in existing code):
// office start 10:00; marking after 10:00 counts the minutes past 10:00
// as late (10:01 = 1 minute late). Flagged for owner confirmation.
// Positive stored lateMinutes (QR/dashboard, configurable opening time)
// wins; a stored 0 on a non-QR row is re-derived in IST past 10:00
// because old dashboard punches always stored 0.
//
// Pay rules (Irfan, 2026-12-30):
//   bonus          = 5% of the TOTAL service charge (every service,
//                    petty included) — NOT 5% of charge above basic.
//   late deduction = ₹1 per late minute.
//   leave          = first 1 leave free; each extra leave deducts
//                    basicSalary / actual days in that month.

import { normalizeLocalDateKey } from "./utils.ts";
import { dedupeByBillId } from "../lib/billingLedger.ts";

export const OFFICE_START_MINUTES = 10 * 60; // 10:00
export const EDIT_WINDOW_MINUTES = 5;

export const normStaff = (v: unknown) =>
  String(v ?? "").trim().replace(/\s+/g, " ").toLowerCase();

export const dateKeyOf = (v: unknown) => normalizeLocalDateKey(v);

export function todayKey(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

function keyToDate(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** Working days in [from,to]: excludes Sundays + holidays, never counts future days. */
export function workingDaysBetween(
  from: string,
  to: string,
  holidays: { date: string }[] = [],
  now = new Date()
): number {
  if (!from || !to || from > to) return 0;
  const holidayKeys = new Set(holidays.map((h) => dateKeyOf(h.date)).filter(Boolean));
  const end = to > todayKey(now) ? todayKey(now) : to;
  if (from > end) return 0;
  let count = 0;
  for (let d = keyToDate(from); ; d.setDate(d.getDate() + 1)) {
    const key = todayKey(d);
    if (key > end) break;
    if (d.getDay() !== 0 && !holidayKeys.has(key)) count++;
  }
  return count;
}

export function isWorkingDay(key: string, holidays: { date: string }[] = []): boolean {
  if (!key) return false;
  const holidayKeys = new Set(holidays.map((h) => dateKeyOf(h.date)).filter(Boolean));
  return keyToDate(key).getDay() !== 0 && !holidayKeys.has(key);
}

/** Late minutes for an attendance log. A positive stored value wins
 *  (QR + dashboard punch record it from the configured opening time).
 *  Old dashboard rows stored 0 whatever the punch time, so a zero on a
 *  non-QR row is re-derived from the punch timestamp in IST past
 *  10:00 — salary late deduction then matches the real punch. QR rows
 *  keep their stored zero (their opening time may differ from 10:00). */
export function lateMinutesForLog(log: any): number {
  const stored = Number(log?.lateMinutes ?? log?.late_minutes ?? 0);
  if (Number.isFinite(stored) && stored > 0) return Math.round(stored);
  if (String(log?.source || "").trim().toLowerCase() === "qr") return 0;
  const ts = log?.timestamp || log?.createdAt || log?.login_at;
  if (ts) {
    const text = String(ts).trim();
    // A naive timestamp (no timezone) is centre wall-clock time already.
    const naive = /^\d{4}-\d{2}-\d{2}[T ](\d{1,2}):(\d{2})/.exec(text);
    if (naive && !/(z|[+-]\d{2}:?\d{2})$/i.test(text)) {
      return Math.max(0, Number(naive[1]) * 60 + Number(naive[2]) - OFFICE_START_MINUTES);
    }
    const d = new Date(text);
    if (!Number.isNaN(d.getTime())) {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(d);
      const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
      const mins = (Number(values.hour) % 24) * 60 + Number(values.minute);
      return Math.max(0, mins - OFFICE_START_MINUTES);
    }
  }
  const login = String(log?.loginTime || "").trim();
  const m = login.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i);
  if (m) {
    let hour = Number(m[1]);
    const minute = Number(m[2]);
    const mer = (m[3] || "").toLowerCase();
    if (mer === "pm" && hour < 12) hour += 12;
    if (mer === "am" && hour === 12) hour = 0;
    return Math.max(0, hour * 60 + minute - OFFICE_START_MINUTES);
  }
  return 0;
}

export function loginTimeLabel(log: any): string {
  const ts = log?.timestamp || log?.createdAt;
  if (ts) {
    const d = new Date(ts);
    if (!Number.isNaN(d.getTime()))
      return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  }
  return String(log?.loginTime || "--");
}

export interface AttendanceDay {
  staffName: string;
  date: string;
  loginTime: string;
  lateMinutes: number;
  workingDay: boolean;
}

export interface AttendanceSummary {
  staffName: string;
  presentDays: number; // distinct days marked present (incl. Sunday/holiday)
  presentWorkingDays: number;
  workingDays: number;
  absentDays: number;
  attendancePercent: number;
  lateDays: number;
  totalLateMinutes: number;
  days: AttendanceDay[];
}

/** Earliest attendance mark per staff per day, inside [from,to]. */
export function attendanceDays(
  logs: any[],
  from: string,
  to: string,
  holidays: { date: string }[] = []
): AttendanceDay[] {
  const byStaffDay = new Map<string, { log: any; time: number }>();
  for (const log of Array.isArray(logs) ? logs : []) {
    const staffName = String(log?.staffName || log?.staff || "").trim().replace(/\s+/g, " ");
    if (!staffName) continue;
    // Business date first: cloud login_at is UTC, its date part can be the
    // previous IST day; the stored attendance_date is authoritative.
    const key = dateKeyOf(log?.date || log?.timestamp || log?.createdAt);
    if (!key || key < from || key > to) continue;
    const t = new Date(log?.timestamp || log?.createdAt || `${key}T00:00:00`).getTime();
    const id = `${normStaff(staffName)}|${key}`;
    const prev = byStaffDay.get(id);
    if (!prev || (Number.isFinite(t) && t < prev.time)) byStaffDay.set(id, { log, time: t });
  }
  return [...byStaffDay.entries()]
    .map(([id, { log }]) => {
      const date = id.split("|")[1];
      return {
        staffName: String(log.staffName || log.staff).trim().replace(/\s+/g, " "),
        date,
        loginTime: loginTimeLabel(log),
        lateMinutes: lateMinutesForLog(log),
        workingDay: isWorkingDay(date, holidays),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.staffName.localeCompare(b.staffName));
}

export function attendanceSummaries(
  logs: any[],
  from: string,
  to: string,
  holidays: { date: string }[] = [],
  staffNames: string[] = [],
  now = new Date()
): AttendanceSummary[] {
  const days = attendanceDays(logs, from, to, holidays);
  const workingDays = workingDaysBetween(from, to, holidays, now);
  const names = new Map<string, string>();
  for (const n of staffNames) if (normStaff(n) && normStaff(n) !== "all") names.set(normStaff(n), n.trim());
  for (const d of days) if (!names.has(normStaff(d.staffName))) names.set(normStaff(d.staffName), d.staffName);
  return [...names.entries()]
    .map(([key, staffName]) => {
      const own = days.filter((d) => normStaff(d.staffName) === key);
      const presentWorkingDays = own.filter((d) => d.workingDay).length;
      return {
        staffName,
        presentDays: own.length,
        presentWorkingDays,
        workingDays,
        absentDays: Math.max(workingDays - presentWorkingDays, 0),
        attendancePercent: workingDays ? Math.round((presentWorkingDays / workingDays) * 100) : 0,
        lateDays: own.filter((d) => d.lateMinutes > 0).length,
        totalLateMinutes: own.reduce((s, d) => s + d.lateMinutes, 0),
        days: own,
      };
    })
    .sort((a, b) => a.staffName.localeCompare(b.staffName));
}

export interface StaffTotals {
  staffName: string;
  services: number;
  bills: number;
  deptFee: number;
  serviceCharge: number;
  cash: number;
  upi: number;
  totalAmount: number;
}

export function recordInRange(r: any, from: string, to: string): boolean {
  const key = dateKeyOf(r?.date || r?.dateTime || r?.timestamp || r?.createdAt);
  return !!key && key >= from && key <= to;
}

export function staffTotals(records: any[], from: string, to: string): StaffTotals[] {
  const rows = dedupeByBillId((records || []).filter((r) => recordInRange(r, from, to)));
  const map = new Map<string, StaffTotals>();
  for (const r of rows) {
    const staffName = String(r.staffName || r.staff || "Unknown").trim().replace(/\s+/g, " ");
    const key = normStaff(staffName);
    const x =
      map.get(key) ||
      { staffName, services: 0, bills: 0, deptFee: 0, serviceCharge: 0, cash: 0, upi: 0, totalAmount: 0 };
    x.services += Number(r.totalServices || 0) > 0 ? Number(r.totalServices) : 1;
    x.bills += 1;
    x.deptFee += Number(r.departmentFee || 0);
    x.serviceCharge += Number(r.serviceCharge || 0);
    x.cash += Number(r.cashAmount || 0);
    x.upi += Number(r.gpayUpiAmount || 0);
    x.totalAmount += Number(r.totalAmount || 0);
    map.set(key, x);
  }
  return [...map.values()].sort((a, b) => a.staffName.localeCompare(b.staffName));
}

/**
 * Credit = amount still owed on bills (outstanding), not credit originally
 * given: a settled bill drops out because owedAmount becomes 0. Period
 * figure counts outstanding bills whose bill date falls in the period.
 */
export function creditOutstanding(bills: any[], from?: string, to?: string) {
  const rows = dedupeByBillId(Array.isArray(bills) ? bills : [])
    .map((b: any) => ({
      bill: b,
      staffName: String(b.staffName || b.staff || "Unknown").trim().replace(/\s+/g, " "),
      owed: Math.max(0, Number(b.owedAmount ?? b.pendingAmount ?? b.balance ?? b.credit ?? 0) || 0),
      date: dateKeyOf(b.date || b.dateTime || b.createdAt || b.timestamp),
    }))
    .filter((x) => x.owed > 0);
  const inPeriod = from && to ? rows.filter((x) => x.date >= from && x.date <= to) : rows;
  const byStaff = new Map<string, { staffName: string; amount: number; count: number }>();
  for (const x of inPeriod) {
    const k = normStaff(x.staffName);
    const cur = byStaff.get(k) || { staffName: x.staffName, amount: 0, count: 0 };
    cur.amount += x.owed;
    cur.count += 1;
    byStaff.set(k, cur);
  }
  return {
    periodAmount: inPeriod.reduce((s, x) => s + x.owed, 0),
    periodCount: inPeriod.length,
    totalAmount: rows.reduce((s, x) => s + x.owed, 0),
    totalCount: rows.length,
    byStaff: [...byStaff.values()].sort((a, b) => a.staffName.localeCompare(b.staffName)),
    rows: inPeriod,
    allRows: rows,
  };
}

export const BONUS_RATE = 0.05;
export const LATE_DEDUCTION_PER_MINUTE = 1;
export const FREE_LEAVES_PER_MONTH = 1;

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/** Bonus = 5% of the total service charge (Irfan, 2026-12-30). Every
 *  service counts, petty included, because petty is stored as service
 *  charge. Total bonus therefore equals exactly 5% of total charge. */
export function bonusFor(serviceCharge: number): number {
  return round2(Math.max(Number(serviceCharge || 0), 0) * BONUS_RATE);
}

export function salaryFor(serviceCharge: number, basicSalary: number) {
  const basic = round2(Number(basicSalary || 0));
  const bonus = bonusFor(serviceCharge);
  return { basic, bonus, final: round2(basic + bonus) };
}

/** Actual calendar days in a month (monthIndex 0-11): 28/29/30/31. */
export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export interface SalaryBreakdownInput {
  basicSalary: number;
  serviceCharge: number;
  year: number;
  monthIndex: number; // 0-11
  lateMinutes?: number;
  leaveDays?: number; // absent working days in the month
  applyLateDeduction?: boolean; // default true
  applyLeaveDeduction?: boolean; // default true
  /** Editable overrides chosen at pay time; null/undefined = auto amount. */
  lateDeductionOverride?: number | null;
  leaveDeductionOverride?: number | null;
}

export interface SalaryBreakdown {
  basic: number;
  serviceCharge: number;
  bonus: number;
  lateMinutes: number;
  leaveDays: number;
  freeLeaves: number;
  extraLeaves: number;
  daysInMonth: number;
  perDaySalary: number;
  autoLateDeduction: number;
  autoLeaveDeduction: number;
  lateDeduction: number; // applied (0 when switched off)
  leaveDeduction: number; // applied (0 when switched off)
  applyLateDeduction: boolean;
  applyLeaveDeduction: boolean;
  totalPayable: number;
}

/**
 * Full monthly salary breakdown shown at pay time and on the salary slip.
 * Deductions are auto-calculated but the payer may switch each off or
 * edit its amount; the applied amounts are what the slip/QR use.
 */
export function salaryBreakdown(input: SalaryBreakdownInput): SalaryBreakdown {
  const basic = round2(Math.max(Number(input.basicSalary || 0), 0));
  const serviceCharge = round2(Number(input.serviceCharge || 0));
  const bonus = bonusFor(serviceCharge);
  const lateMinutes = Math.max(0, Math.round(Number(input.lateMinutes || 0)));
  const leaveDays = Math.max(0, Math.round(Number(input.leaveDays || 0)));
  const dim = daysInMonth(input.year, input.monthIndex);
  const perDaySalary = dim > 0 ? round2(basic / dim) : 0;
  const extraLeaves = Math.max(leaveDays - FREE_LEAVES_PER_MONTH, 0);
  const autoLateDeduction = round2(lateMinutes * LATE_DEDUCTION_PER_MINUTE);
  // Exact per-day fraction, rounded once at the end (not perDay x days
  // with a pre-rounded per-day, which drifts by paise).
  const autoLeaveDeduction = dim > 0 ? round2((basic / dim) * extraLeaves) : 0;
  const applyLate = input.applyLateDeduction !== false;
  const applyLeave = input.applyLeaveDeduction !== false;
  const override = (v: number | null | undefined, auto: number) =>
    v == null || !Number.isFinite(Number(v)) ? auto : round2(Math.max(Number(v), 0));
  const lateDeduction = applyLate ? override(input.lateDeductionOverride, autoLateDeduction) : 0;
  const leaveDeduction = applyLeave ? override(input.leaveDeductionOverride, autoLeaveDeduction) : 0;
  return {
    basic,
    serviceCharge,
    bonus,
    lateMinutes,
    leaveDays,
    freeLeaves: FREE_LEAVES_PER_MONTH,
    extraLeaves,
    daysInMonth: dim,
    perDaySalary,
    autoLateDeduction,
    autoLeaveDeduction,
    lateDeduction,
    leaveDeduction,
    applyLateDeduction: applyLate,
    applyLeaveDeduction: applyLeave,
    totalPayable: round2(basic + bonus - lateDeduction - leaveDeduction),
  };
}

/**
 * Attendance inputs for one staff member's salary month: late minutes and
 * leave (absent working) days, from the same summaries the Attendance tab
 * shows. Future days never count as leave; Sundays/holidays are not
 * working days. For the current month this is month-to-date.
 */
export function salaryAttendanceFor(
  logs: any[],
  staffName: string,
  year: number,
  monthIndex: number,
  holidays: { date: string }[] = [],
  now = new Date()
) {
  const mm = String(monthIndex + 1).padStart(2, "0");
  const from = `${year}-${mm}-01`;
  const to = `${year}-${mm}-${String(daysInMonth(year, monthIndex)).padStart(2, "0")}`;
  const summaries = attendanceSummaries(logs, from, to, holidays, [staffName], now);
  const own = summaries.find((s) => normStaff(s.staffName) === normStaff(staffName));
  return {
    lateMinutes: own?.totalLateMinutes ?? 0,
    lateDays: own?.lateDays ?? 0,
    leaveDays: own?.absentDays ?? 0,
    presentWorkingDays: own?.presentWorkingDays ?? 0,
    workingDays: own?.workingDays ?? 0,
    attendancePercent: own?.attendancePercent ?? 0,
  };
}

/**
 * Salary for a date range: service charge is
 * grouped by calendar month and the formula applied per month; basic is
 * counted once per month touched by the range.
 */
export function salaryForRange(
  records: any[],
  staffName: string,
  basicSalary: number,
  from: string,
  to: string
) {
  const rows = dedupeByBillId(
    (records || []).filter(
      (r) => recordInRange(r, from, to) && normStaff(r.staffName || r.staff) === normStaff(staffName)
    )
  );
  const byMonth = new Map<string, number>();
  for (const r of rows) {
    const key = dateKeyOf(r.date || r.dateTime || r.timestamp || r.createdAt).slice(0, 7);
    byMonth.set(key, (byMonth.get(key) || 0) + Number(r.serviceCharge || 0));
  }
  const months: string[] = [];
  for (let d = keyToDate(`${from.slice(0, 7)}-01`); ; d.setMonth(d.getMonth() + 1)) {
    const k = todayKey(d).slice(0, 7);
    if (k > to.slice(0, 7)) break;
    months.push(k);
  }
  let bonus = 0;
  let serviceCharge = 0;
  for (const m of months) {
    const charge = byMonth.get(m) || 0;
    serviceCharge += charge;
    bonus += salaryFor(charge, basicSalary).bonus;
  }
  const basic = round2(Number(basicSalary || 0) * months.length);
  bonus = round2(bonus);
  return { basic, bonus, final: round2(basic + bonus), serviceCharge: round2(serviceCharge), months: months.length };
}

export function expensesInRange(expenses: any[], from: string, to: string) {
  const rows = (Array.isArray(expenses) ? expenses : []).filter((e) =>
    recordInRange(e, from, to)
  );
  return { rows, total: rows.reduce((s, e) => s + Number(e.amount || 0), 0) };
}
