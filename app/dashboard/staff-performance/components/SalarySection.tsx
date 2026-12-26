"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Wallet,
  History,
  IndianRupee,
  BriefcaseBusiness,
  QrCode,
  ExternalLink,
} from "lucide-react";

import { supabase } from "@/lib/supabase";
import { PerformanceRecord, SalaryHistory } from "../types";
import { getDate, calculateMonthlySalary } from "./SummaryHelpers";
import { dedupeByBillId } from "@/app/dashboard/lib/billingLedger";

interface SalarySectionProps {
  records: PerformanceRecord[];
  salaryHistory: SalaryHistory[];
  selectedStaff: string;
  selectedMonth: number;
  selectedYear: number;
  setSelectedMonth: (month: number) => void;
  setSelectedYear: (year: number) => void;
  onOpenHistory: () => void;
}

interface StaffPaymentInfo {
  name: string;
  salary: number;
  upiId: string;
}

export default function SalarySection({
  records,
  salaryHistory,
  selectedStaff,
  selectedMonth,
  selectedYear,
  setSelectedMonth,
  setSelectedYear,
  onOpenHistory,
}: SalarySectionProps) {
  const [staffPaymentInfo, setStaffPaymentInfo] =
    useState<StaffPaymentInfo | null>(null);
  const [staffLoading, setStaffLoading] = useState(false);
  const [allStaff, setAllStaff] = useState<StaffPaymentInfo[]>([]);
  const [showSalaryQr, setShowSalaryQr] = useState(false);
  // IMPORTANT: Salary Summary uses the exact same PerformanceRecord dataset
  // as Monthly Performance. Do not substitute serviceEntries/billedServicesData here.
  const monthlyRecords = useMemo(
    () =>
      dedupeByBillId(records as any[]).filter((record) => {
        const date = getDate(record);

        const staffMatches =
          selectedStaff === "All" ||
          record.staffName?.toLowerCase().trim() ===
            selectedStaff.toLowerCase().trim();

        return (
          !Number.isNaN(date.getTime()) &&
          staffMatches &&
          date.getMonth() === selectedMonth &&
          date.getFullYear() === selectedYear
        );
      }),
    [records, selectedStaff, selectedMonth, selectedYear]
  );

  const totalServices = monthlyRecords.reduce((sum, r) => sum + (Number(r.totalServices || 0) > 0 ? Number(r.totalServices) : 1), 0);

  const totalCommission = monthlyRecords.reduce(
    (sum, record) => sum + Number(record.commission || 0),
    0
  );

  const totalDepartmentFee = monthlyRecords.reduce(
    (sum, record) => sum + Number(record.departmentFee || 0),
    0
  );

  const totalServiceCharge = monthlyRecords.reduce(
    (sum, record) => sum + Number(record.serviceCharge || 0),
    0
  );

  const latestSalary = salaryHistory.length > 0 ? salaryHistory[0] : null;

  useEffect(() => {
    let cancelled = false;
    const loadStaffPaymentInfo = async () => {
      setStaffLoading(true);
      const { data, error } = await Promise.race([
        supabase.from("staff").select("name, salary, upi_id").order("name", { ascending: true }),
        new Promise<any>((resolve) =>
          setTimeout(() => resolve({ data: null, error: new Error("timeout") }), 4000)
        ),
      ]);
      if (cancelled) return;
      if (error || !data || data.length === 0) {
        const local: StaffPaymentInfo[] = [];
        for (const key of ["staff_members", "users", "akshaya_staffs", "smart_akshaya_staff"]) {
          try {
            const rows = JSON.parse(localStorage.getItem(key) || "[]");
            if (!Array.isArray(rows)) continue;
            rows.forEach((row: any) => {
              const name = String(row?.name || row?.staffName || row?.username || "");
              if (name && !local.some((x) => x.name === name))
                local.push({ name, salary: Number(row?.salary || 0), upiId: String(row?.upiId || row?.upi_id || "") });
            });
          } catch {}
        }
        setAllStaff(local);
        setStaffPaymentInfo(
          selectedStaff === "All" ? null : local.find((r) => r.name.trim().toLowerCase() === selectedStaff.trim().toLowerCase()) || null
        );
      } else {
        const rows: StaffPaymentInfo[] = (data ?? []).map((row: any) => ({
          name: String(row.name ?? ""),
          salary: Number(row.salary ?? 0),
          upiId: String(row.upi_id ?? "").trim(),
        })).filter((r: StaffPaymentInfo) => r.name);
        setAllStaff(rows);
        setStaffPaymentInfo(
          selectedStaff === "All"
            ? null
            : rows.find((r) => r.name.trim().toLowerCase() === selectedStaff.trim().toLowerCase()) || null
        );
      }
      setStaffLoading(false);
    };
    loadStaffPaymentInfo();
    return () => { cancelled = true; };
  }, [selectedStaff]);

  const currentMonthPaidAmount =
    latestSalary &&
    latestSalary.paymentDate &&
    (() => {
      const paymentDate = new Date(latestSalary.paymentDate);
      return (
        paymentDate.getMonth() === selectedMonth &&
        paymentDate.getFullYear() === selectedYear
      );
    })()
      ? Number(latestSalary.amount || 0)
      : 0;

  const basicSalary = Number(staffPaymentInfo?.salary || 0);
  const { bonus: monthlyBonus, finalSalary: finalSalary } =
    calculateMonthlySalary(totalServiceCharge, basicSalary);
  // QR amount is the FINAL payable (basic + bonus), same as Monthly card.
  const salaryAmount = finalSalary;
  const allStaffRows = allStaff.map((member) => {
    const charge = monthlyRecords
      .filter((r) => String(r.staffName || "").trim().toLowerCase() === member.name.trim().toLowerCase())
      .reduce((sum, r) => sum + Number(r.serviceCharge || 0), 0);
    const calc = calculateMonthlySalary(charge, member.salary);
    return { ...member, serviceCharge: charge, bonus: calc.bonus, final: calc.finalSalary };
  });

  const upiId = staffPaymentInfo?.upiId || "";

  const upiPaymentUrl = useMemo(() => {
    if (!upiId || salaryAmount <= 0 || selectedStaff === "All") return "";

    const params = new URLSearchParams({
      pa: upiId,
      pn: staffPaymentInfo?.name || selectedStaff,
      am: salaryAmount.toFixed(2),
      cu: "INR",
    });

    return `upi://pay?${params.toString()}`;
  }, [upiId, salaryAmount, selectedStaff, staffPaymentInfo?.name]);

  const qrImageUrl = useMemo(() => {
    if (!upiPaymentUrl) return "";

    return `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=10&data=${encodeURIComponent(
      upiPaymentUrl
    )}`;
  }, [upiPaymentUrl]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-4 border-b border-slate-200 p-6 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <div className="rounded-xl bg-emerald-100 p-3">
            <Wallet size={24} className="text-emerald-700" />
          </div>

          <div>
            <h2 className="text-xl font-bold text-slate-800">
              Salary Summary
            </h2>
            <p className="text-sm text-slate-500">
              Monthly salary & commission overview
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-cyan-400"
            aria-label="Salary summary month"
          >
            {[
              "January","February","March","April","May","June",
              "July","August","September","October","November","December",
            ].map((month, index) => (
              <option key={month} value={index}>{month}</option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-cyan-400"
            aria-label="Salary summary year"
          >
            {Array.from({ length: 11 }, (_, i) => new Date().getFullYear() - 5 + i).map((year) => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>

          <button
          onClick={onOpenHistory}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold transition hover:bg-slate-50"
        >
          <History size={18} />
          Salary History
        </button>
        </div>
      </div>

      <div className="grid gap-5 p-6 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Total Services
            </p>
            <BriefcaseBusiness size={18} className="text-slate-500" />
          </div>
          <h3 className="mt-4 text-3xl font-black text-slate-800">
            {totalServices}
          </h3>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
              Service Charge
            </p>
            <IndianRupee size={18} className="text-emerald-700" />
          </div>
          <h3 className="mt-4 text-3xl font-black text-emerald-700">
            ₹{totalServiceCharge.toFixed(2)}
          </h3>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
              Department Fee
            </p>
            <IndianRupee size={18} className="text-amber-700" />
          </div>
          <h3 className="mt-4 text-3xl font-black text-amber-700">
            ₹{totalDepartmentFee.toFixed(2)}
          </h3>
        </div>

        <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
              Total Commission
            </p>
            <IndianRupee size={18} className="text-indigo-700" />
          </div>
          <h3 className="mt-4 text-3xl font-black text-indigo-700">
            ₹{totalCommission.toFixed(2)}
          </h3>
        </div>
      </div>

      <div className="px-6 pb-6">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="text-lg font-bold text-slate-800">
                Monthly Salary Payment
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {selectedStaff === "All"
                  ? "Select a staff member to generate their salary QR."
                  : `${selectedStaff} • ${new Date(
                      selectedYear,
                      selectedMonth
                    ).toLocaleString("en-IN", {
                      month: "long",
                      year: "numeric",
                    })}`}
              </p>

              <div className="mt-5 flex flex-wrap items-end gap-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Salary Amount
                  </p>
                  <p className="mt-1 text-3xl font-black text-emerald-600">
                    ₹{salaryAmount.toFixed(2)}
                  </p>
                  {selectedStaff !== "All" && (
                    <p className="mt-1 text-xs font-semibold text-slate-500">
                      Basic ₹{basicSalary.toFixed(2)} + Bonus (5%) ₹{monthlyBonus.toFixed(2)}
                      {currentMonthPaidAmount > 0 ? ` · Paid this month ₹${currentMonthPaidAmount.toFixed(2)}` : ""}
                    </p>
                  )}
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    UPI ID
                  </p>
                  <p className="mt-1 font-semibold text-slate-700">
                    {staffLoading
                      ? "Loading..."
                      : upiId || "UPI ID not set"}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSalaryQr(true)}
                disabled={!qrImageUrl}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                title={
                  !upiId
                    ? "Add the staff member's UPI ID in Staff Management"
                    : salaryAmount <= 0
                      ? "Final salary must be greater than ₹0"
                      : "Show salary payment QR"
                }
              >
                <QrCode size={18} />
                Pay Salary
              </button>

              {!qrImageUrl && (
                <p className="max-w-xs text-center text-[11px] text-slate-400">
                  {selectedStaff === "All"
                    ? "Select a specific staff member."
                    : !upiId
                      ? "Add UPI ID in Staff Management."
                      : "Final salary must be greater than ₹0."}
                </p>
              )}
            </div>

            {showSalaryQr && qrImageUrl && (
              <div
                className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) setShowSalaryQr(false);
                }}
              >
                <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                    <div>
                      <h4 className="text-base font-bold text-slate-800">
                        Salary Payment QR
                      </h4>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {staffPaymentInfo?.name || selectedStaff}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSalaryQr(false)}
                      className="rounded-lg px-2 py-1 text-lg font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      aria-label="Close"
                    >
                      ×
                    </button>
                  </div>

                  <div className="flex flex-col items-center p-6">
                    <div className="rounded-2xl border border-emerald-200 bg-white p-3 shadow-sm">
                      <img
                        src={qrImageUrl}
                        alt={`Salary payment QR for ${staffPaymentInfo?.name || selectedStaff}`}
                        width={260}
                        height={260}
                        className="h-[260px] w-[260px] rounded-xl"
                      />
                    </div>

                    <p className="mt-4 text-2xl font-black text-emerald-600">
                      ₹{salaryAmount.toFixed(2)}
                    </p>

                    <p className="mt-1 text-center text-xs text-slate-500">
                      Scan with Google Pay, PhonePe, Paytm or another UPI app.
                    </p>

                    <p className="mt-2 text-center text-xs font-semibold text-slate-600">
                      UPI: {upiId}
                    </p>

                    <a
                      href={upiPaymentUrl}
                      className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
                    >
                      Open UPI
                      <ExternalLink size={14} />
                    </a>
                  </div>
                </div>
              </div>
            )}

          </div>
        </div>
      </div>

      {selectedStaff === "All" && allStaffRows.length > 0 && (
        <div className="px-6 pb-6">
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-left text-xs font-black uppercase text-slate-500">
                <tr>{["Staff","Service Charge","Basic Salary","Bonus (5%)","Final Salary"].map(h=><th key={h} className="px-4 py-3">{h}</th>)}</tr>
              </thead>
              <tbody>
                {allStaffRows.map((r) => (
                  <tr key={r.name} className="border-t border-slate-100">
                    <td className="px-4 py-3 font-bold text-slate-800">{r.name}</td>
                    <td className="px-4 py-3">₹{r.serviceCharge.toFixed(2)}</td>
                    <td className="px-4 py-3">₹{r.salary.toFixed(2)}</td>
                    <td className="px-4 py-3">₹{r.bonus.toFixed(2)}</td>
                    <td className="px-4 py-3 font-black text-emerald-700">₹{r.final.toFixed(2)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-black">
                  <td className="px-4 py-3">TOTAL</td>
                  <td className="px-4 py-3">₹{allStaffRows.reduce((a,r)=>a+r.serviceCharge,0).toFixed(2)}</td>
                  <td className="px-4 py-3">₹{allStaffRows.reduce((a,r)=>a+r.salary,0).toFixed(2)}</td>
                  <td className="px-4 py-3">₹{allStaffRows.reduce((a,r)=>a+r.bonus,0).toFixed(2)}</td>
                  <td className="px-4 py-3 text-emerald-700">₹{allStaffRows.reduce((a,r)=>a+r.final,0).toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="px-6 pb-6">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6">
          <h3 className="text-lg font-bold text-slate-800">
            Latest Salary Payment
          </h3>

          {latestSalary ? (
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Staff Name
                </p>
                <p className="mt-2 text-lg font-bold text-slate-800">
                  {latestSalary.staffName}
                </p>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Paid Amount
                </p>
                <p className="mt-2 text-2xl font-black text-emerald-600">
                  ₹{Number(latestSalary.amount || 0).toFixed(2)}
                </p>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Payment Date
                </p>
                <p className="mt-2 font-semibold text-slate-700">
                  {new Date(latestSalary.paymentDate).toLocaleDateString(
                    "en-GB"
                  )}
                </p>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Payment Method
                </p>
                <p className="mt-2 font-semibold text-slate-700">
                  {latestSalary.paymentMethod}
                </p>
              </div>

              {latestSalary.notes && (
                <div className="md:col-span-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Notes
                  </p>
                  <div className="mt-2 rounded-xl bg-white p-4 text-sm text-slate-700 shadow-sm">
                    {latestSalary.notes}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-slate-100">
                <Wallet size={30} className="text-slate-400" />
              </div>
              <h4 className="text-lg font-bold text-slate-700">
                No Salary History
              </h4>
              <p className="mt-2 text-sm text-slate-500">
                No salary payment history is available for the selected period.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
