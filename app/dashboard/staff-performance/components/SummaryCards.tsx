// components/SummaryCards.tsx

"use client";

import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { dedupeByBillId } from "@/app/dashboard/lib/billingLedger";
import { salaryAttendanceFor, salaryBreakdown } from "../reporting";

import { PerformanceRecord } from "../types";

import DailyCard from "./DailyCard";
import MonthlyCard from "./MonthlyCard";
import YearlyCard from "./YearlyCard";

import {
  BillRecord,
  StaffRecord,
} from "./types";

import {
  getDate,
  getCredit,
  matchesStaff,
  createSummary,
  calculateMonthlySalary,
  calculateYearlySalary,
} from "./SummaryHelpers";

interface SummaryCardsProps {
  records: PerformanceRecord[];
  attendanceLogs: any[];
  holidays?: { date: string }[];
  selectedStaff: string;

  dailyDate: Date;
  setDailyDate: React.Dispatch<
    React.SetStateAction<Date>
  >;

  selectedMonth: number;
  selectedYear: number;
  setSelectedMonth: React.Dispatch<
    React.SetStateAction<number>
  >;
  setSelectedYear: React.Dispatch<
    React.SetStateAction<number>
  >;

  yearlyYear: number;
  setYearlyYear: React.Dispatch<
    React.SetStateAction<number>
  >;
}

export default function SummaryCards({
  records,
  attendanceLogs,
  holidays = [],
  selectedStaff,

  dailyDate,
  setDailyDate,

  selectedMonth,
  selectedYear,
  setSelectedMonth,
  setSelectedYear,

  yearlyYear,
  setYearlyYear,
}: SummaryCardsProps) {
  const monthNames = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  const [billRecords, setBillRecords] =
    useState<BillRecord[]>([]);

  const [staffRecords, setStaffRecords] =
    useState<StaffRecord[]>([]);

 useEffect(() => {
  const loadStaffData = async () => {
    try {
      const bills = JSON.parse(
        localStorage.getItem("smart_akshaya_bills") || "[]"
      );

      setBillRecords(Array.isArray(bills) ? bills : []);

      // Show local salary immediately; Supabase values replace them when loaded.
      const localFirst: StaffRecord[] = [];
      for (const key of ["staff_members", "users", "akshaya_staffs", "smart_akshaya_staff"]) {
        try {
          const rows = JSON.parse(localStorage.getItem(key) || "[]");
          if (!Array.isArray(rows)) continue;
          rows.forEach((row: any) => {
            const name = String(row?.name || row?.staffName || row?.username || "");
            if (name && !localFirst.some((x) => (x.staffName || x.name) === name)) {
              localFirst.push({ id: name, staffName: name, name, salary: Number(row?.salary || 0) } as StaffRecord);
            }
          });
        } catch {}
      }
      if (localFirst.length) setStaffRecords(localFirst);

      const { data, error } = await Promise.race([
        supabase.from("staff").select("*").order("created_at", { ascending: true }),
        new Promise<any>((resolve) =>
          setTimeout(() => resolve({ data: null, error: new Error("timeout") }), 4000)
        ),
      ]);

      if (error || !data || data.length === 0) {
        // Local fallback so salary/bonus still show if Supabase is unreachable.
        const local: StaffRecord[] = [];
        for (const key of ["staff_members", "users", "akshaya_staffs", "smart_akshaya_staff"]) {
          try {
            const rows = JSON.parse(localStorage.getItem(key) || "[]");
            if (!Array.isArray(rows)) continue;
            rows.forEach((row: any) => {
              const name = String(row?.name || row?.staffName || row?.username || "");
              if (name && !local.some((x) => (x.staffName || x.name) === name)) {
                local.push({ id: name, staffName: name, name, salary: Number(row?.salary || 0) } as StaffRecord);
              }
            });
          } catch {}
        }
        setStaffRecords(local);
        return;
      }

      const mappedStaff = (data ?? []).map((row: any) => ({
        ...row,
        id: String(row.id ?? ""),
        staffName: String(row.staffName ?? row.name ?? ""),
        name: String(row.name ?? ""),
        email: String(row.email ?? ""),
        phone: String(row.phone ?? ""),
        role: String(row.role ?? "Staff"),
        salary: Number(row.salary ?? 0),
        upiId: String(row.upiId ?? row.upi_id ?? "").trim(),
      }));

      setStaffRecords(mappedStaff as StaffRecord[]);
    } catch (error) {
      console.error("Failed to load staff data:", error);
      setStaffRecords([]);
    }
  };

  loadStaffData();
}, []);

  const uniqueRecords = useMemo(() => dedupeByBillId(records as any[]), [records]);
  const dailyRecords = useMemo(
    () =>
      uniqueRecords.filter((record) => {
        const date = getDate(record);

        return (
          matchesStaff(
            selectedStaff,
            record.staffName
          ) &&
          date.getDate() ===
            dailyDate.getDate() &&
          date.getMonth() ===
            dailyDate.getMonth() &&
          date.getFullYear() ===
            dailyDate.getFullYear()
        );
      }),
    [uniqueRecords, selectedStaff, dailyDate]
  );

  const monthlyRecords = useMemo(
    () =>
      uniqueRecords.filter((record) => {
        const date = getDate(record);

        return (
          matchesStaff(
            selectedStaff,
            record.staffName
          ) &&
          date.getMonth() ===
            selectedMonth &&
          date.getFullYear() ===
            selectedYear
        );
      }),
    [
      uniqueRecords,
      selectedMonth,
      selectedYear,
      selectedStaff,
    ]
  );

  const yearlyRecords = useMemo(
    () =>
      uniqueRecords.filter((record) => {
        const date = getDate(record);

        return (
          matchesStaff(
            selectedStaff,
            record.staffName
          ) &&
          date.getFullYear() ===
            yearlyYear
        );
      }),
    [
      uniqueRecords,
      yearlyYear,
      selectedStaff,
    ]
  );

  const dailyBills = useMemo(
    () =>
      billRecords.filter((bill) => {
        const date = getDate(bill);

        return (
          matchesStaff(
            selectedStaff,
            bill.staffName ||
              bill.staff
          ) &&
          date.getDate() ===
            dailyDate.getDate() &&
          date.getMonth() ===
            dailyDate.getMonth() &&
          date.getFullYear() ===
            dailyDate.getFullYear()
        );
      }),
    [
      billRecords,
      dailyDate,
      selectedStaff,
    ]
  );

  const monthlyBills = useMemo(
    () =>
      billRecords.filter((bill) => {
        const date = getDate(bill);

        return (
          matchesStaff(
            selectedStaff,
            bill.staffName ||
              bill.staff
          ) &&
          date.getMonth() ===
            selectedMonth &&
          date.getFullYear() ===
            selectedYear
        );
      }),
    [
      billRecords,
      selectedMonth,
      selectedYear,
      selectedStaff,
    ]
  );

  const yearlyBills = useMemo(
    () =>
      billRecords.filter((bill) => {
        const date = getDate(bill);

        return (
          matchesStaff(
            selectedStaff,
            bill.staffName ||
              bill.staff
          ) &&
          date.getFullYear() ===
            yearlyYear
        );
      }),
    [
      billRecords,
      yearlyYear,
      selectedStaff,
    ]
  );
  const staff = useMemo(
    () =>
      selectedStaff === "All"
        ? undefined
        : staffRecords.find((row) =>
            matchesStaff(
              selectedStaff,
              row.staffName || row.name
            )
          ),
    [staffRecords, selectedStaff]
  );

  // "All Staff" salary = sum over every staff member, with the bonus rule
  // applied per person (previously it silently used the first staff row).
  const basicSalary =
    selectedStaff === "All"
      ? staffRecords.reduce((sum, row) => sum + Number(row.salary || 0), 0)
      : Number(staff?.salary || 0);


  const daily = createSummary(
    dailyRecords,
    getCredit(dailyBills)
  );

  const monthly = createSummary(
    monthlyRecords,
    getCredit(monthlyBills)
  );

  const yearly = createSummary(
    yearlyRecords,
    getCredit(yearlyBills)
  );

  // Monthly final = basic + bonus (5% of total service charge) − auto
  // late/leave deductions, the same defaults as the Salary Summary pay
  // screen (where each deduction can be switched off / edited). All-Staff
  // bonus is 5% of the centre total so it tallies even if a billed staff
  // name is missing/renamed in the staff list.
  const monthlySalaryCalc = (() => {
    if (selectedStaff !== "All") {
      const att = salaryAttendanceFor(attendanceLogs || [], selectedStaff, selectedYear, selectedMonth, holidays);
      const b = salaryBreakdown({
        basicSalary, serviceCharge: monthly.serviceCharge,
        year: selectedYear, monthIndex: selectedMonth,
        lateMinutes: att.lateMinutes, leaveDays: att.leaveDays,
      });
      return { bonus: b.bonus, lateDeduction: b.lateDeduction, leaveDeduction: b.leaveDeduction, finalSalary: b.totalPayable };
    }
    const bonus = calculateMonthlySalary(monthly.serviceCharge, 0).bonus;
    let lateDeduction = 0;
    let leaveDeduction = 0;
    const seen = new Set<string>();
    for (const row of staffRecords) {
      const name = String(row.staffName || row.name || "").trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);
      const att = salaryAttendanceFor(attendanceLogs || [], name, selectedYear, selectedMonth, holidays);
      const b = salaryBreakdown({
        basicSalary: Number(row.salary || 0), serviceCharge: 0,
        year: selectedYear, monthIndex: selectedMonth,
        lateMinutes: att.lateMinutes, leaveDays: att.leaveDays,
      });
      lateDeduction += b.lateDeduction;
      leaveDeduction += b.leaveDeduction;
    }
    lateDeduction = Math.round(lateDeduction * 100) / 100;
    leaveDeduction = Math.round(leaveDeduction * 100) / 100;
    return {
      bonus, lateDeduction, leaveDeduction,
      finalSalary: Math.round((basicSalary + bonus - lateDeduction - leaveDeduction) * 100) / 100,
    };
  })();
  const { bonus: monthlyBonus, finalSalary: finalMonthlySalary } = monthlySalaryCalc;

  const yearlySalaryCalc =
    selectedStaff === "All"
      ? (() => {
          const bonus = calculateYearlySalary(yearly.serviceCharge, 0).yearlyBonus;
          const yearlySalary = Math.round(basicSalary * 12 * 100) / 100;
          return { yearlySalary, yearlyBonus: bonus, finalSalary: Math.round((yearlySalary + bonus) * 100) / 100 };
        })()
      : calculateYearlySalary(yearly.serviceCharge, basicSalary);
  const {
    yearlySalary,
    yearlyBonus,
    finalSalary: finalYearlySalary,
  } = yearlySalaryCalc;

  return (
    <div className="grid grid-cols-1 items-stretch gap-5 md:grid-cols-2 xl:grid-cols-3">
      <DailyCard
        daily={daily}
        dailyDate={dailyDate}
        setDailyDate={setDailyDate}
      />

      <MonthlyCard
        monthly={monthly}
        monthNames={monthNames}
        selectedMonth={selectedMonth}
        selectedYear={selectedYear}
        setSelectedMonth={
          setSelectedMonth
        }
        setSelectedYear={
          setSelectedYear
        }
        basicSalary={basicSalary}
        monthlyBonus={monthlyBonus}
        lateDeduction={monthlySalaryCalc.lateDeduction}
        leaveDeduction={monthlySalaryCalc.leaveDeduction}
        finalMonthlySalary={
          finalMonthlySalary
        }
        upiId={String((staff as any)?.upiId ?? (staff as any)?.upi_id ?? "")}
      />

      <YearlyCard
        yearly={yearly}
        yearlyYear={yearlyYear}
        setYearlyYear={
          setYearlyYear
        }
        yearlySalary={yearlySalary}
        yearlyBonus={yearlyBonus}
        finalYearlySalary={
          finalYearlySalary
        }
      />
    </div>
  );
}