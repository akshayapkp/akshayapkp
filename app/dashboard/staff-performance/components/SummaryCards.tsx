// components/SummaryCards.tsx

"use client";

import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { dedupeByBillId } from "@/app/dashboard/lib/billingLedger";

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

  const chargeByStaff = (rows: PerformanceRecord[]) => {
    const map = new Map<string, number>();
    rows.forEach((row) => {
      const key = String(row.staffName || "").trim().replace(/\s+/g, " ").toLowerCase();
      map.set(key, (map.get(key) || 0) + Number(row.serviceCharge || 0));
    });
    return map;
  };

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

  const monthlySalaryCalc =
    selectedStaff === "All"
      ? (() => {
          const charges = chargeByStaff(monthlyRecords);
          let bonus = 0;
          staffRecords.forEach((row) => {
            const key = String(row.staffName || row.name || "").trim().replace(/\s+/g, " ").toLowerCase();
            bonus += calculateMonthlySalary(charges.get(key) || 0, Number(row.salary || 0)).bonus;
          });
          return { bonus, finalSalary: basicSalary + bonus };
        })()
      : calculateMonthlySalary(monthly.serviceCharge, basicSalary);
  const { bonus: monthlyBonus, finalSalary: finalMonthlySalary } = monthlySalaryCalc;

  const yearlySalaryCalc =
    selectedStaff === "All"
      ? (() => {
          const charges = chargeByStaff(yearlyRecords);
          let bonus = 0;
          staffRecords.forEach((row) => {
            const key = String(row.staffName || row.name || "").trim().replace(/\s+/g, " ").toLowerCase();
            bonus += calculateYearlySalary(charges.get(key) || 0, Number(row.salary || 0)).yearlyBonus;
          });
          const yearlySalary = basicSalary * 12;
          return { yearlySalary, yearlyBonus: bonus, finalSalary: yearlySalary + bonus };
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