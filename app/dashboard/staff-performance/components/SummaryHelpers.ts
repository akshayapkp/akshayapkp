// components/SummaryHelpers.ts

import { BillRecord, Summary } from "./types";
import { PerformanceRecord } from "../types";
import { normalizeLocalDateKey } from "../utils";
import { dedupeByBillId } from "@/app/dashboard/lib/billingLedger";
import { bonusFor } from "../reporting";

export const formatCurrency = (value: number) =>
  `₹${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export const getDate = (value: any): Date => {
  // Prefer a validated business-local bill date to avoid DD/MM/YYYY swaps
  // and JavaScript's silent rollover of impossible dates (for example, 31/02).
  const rawDate = String(value?.date ?? "").trim();
  if (rawDate) {
    const key = normalizeLocalDateKey(rawDate);
    if (!key) return new Date(0);
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  const fallback = value?.timestamp ?? value?.created_at ?? value?.createdAt;
  const parsed = fallback ? new Date(fallback) : new Date(0);
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
};

export const matchesStaff = (
  selectedStaff: string,
  staffName?: string
) =>
  selectedStaff === "All" ||
  (staffName || "").trim().replace(/\s+/g, " ").toLowerCase() ===
    selectedStaff.trim().replace(/\s+/g, " ").toLowerCase();

// Credit shown in the boxes = amount STILL OWED on bills dated in the
// period (outstanding). Settled bills drop out (owedAmount becomes 0).
export const getCredit = (rows: BillRecord[]) =>
  dedupeByBillId(rows as any[]).reduce((sum, row: any) => {
    const amount = Math.max(
      0,
      Number(row.owedAmount ?? row.pendingAmount ?? row.balance ?? row.credit ?? 0) || 0
    );
    return sum + amount;
  }, 0);

export const createSummary = (
  rows: PerformanceRecord[],
  credit: number
): Summary => {
  const deptFee = rows.reduce(
    (sum, row) =>
      sum + Number(row.departmentFee || 0),
    0
  );

  const serviceCharge = rows.reduce(
    (sum, row) =>
      sum + Number(row.serviceCharge || 0),
    0
  );

  const totalCash = rows.reduce(
    (sum, row) =>
      sum + Number(row.totalAmount || 0),
    0
  );

  return {
    // Rows represent bills; show the number of service items across those bills.
    services: rows.reduce(
      (sum, row: any) => sum + (Number(row.totalServices || 0) > 0 ? Number(row.totalServices) : 1),
      0
    ),
    deptFee,
    serviceCharge,
    credit,
    totalCash,
  };
};

export const calculateMonthlySalary = (
  serviceCharge: number,
  basicSalary: number
) => {
  // Bonus = 5% of total service charge (Irfan, 2026-12-30), petty included.
  const bonus = bonusFor(serviceCharge);
  const basic = Math.round((Number(basicSalary || 0)) * 100) / 100;
  return {
    profit: Math.max(serviceCharge - basicSalary, 0),
    bonus,
    finalSalary: Math.round((basic + bonus) * 100) / 100,
  };
};

export const calculateYearlySalary = (
  yearlyServiceCharge: number,
  basicSalary: number
) => {
  const yearlySalary = Math.round(Number(basicSalary || 0) * 12 * 100) / 100;
  // 5% of the year's total service charge = sum of the 12 monthly bonuses.
  const yearlyBonus = bonusFor(yearlyServiceCharge);
  return {
    yearlySalary,
    yearlyProfit: Math.max(yearlyServiceCharge - yearlySalary, 0),
    yearlyBonus,
    finalSalary: Math.round((yearlySalary + yearlyBonus) * 100) / 100,
  };
};
