"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Wallet,
  History,
  IndianRupee,
  BriefcaseBusiness,
  QrCode,
  ExternalLink,
} from "lucide-react";

import { supabase } from "@/lib/supabase";
import { captureElementCanvas } from "@/lib/screen-fit";
import { salaryAttendanceFor, salaryBreakdown } from "../reporting";
import { PerformanceRecord, SalaryHistory } from "../types";
import { getDate } from "./SummaryHelpers";
import { dedupeByBillId } from "@/app/dashboard/lib/billingLedger";
import DataTable from "@/app/components/DataTable";

interface SalarySectionProps {
  records: PerformanceRecord[];
  attendanceLogs?: any[];
  holidays?: { date: string }[];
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
  phone: string;
}

export default function SalarySection({
  records,
  attendanceLogs = [],
  holidays = [],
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
  // Salary-pay options (Irfan, 2026-12-30): deductions auto-calculated,
  // each can be switched off or its amount edited before paying.
  const [applyLate, setApplyLate] = useState(true);
  const [applyLeave, setApplyLeave] = useState(true);
  const [lateOverride, setLateOverride] = useState<string | null>(null);
  const [leaveOverride, setLeaveOverride] = useState<string | null>(null);
  const [slipMessage, setSlipMessage] = useState("");
  const slipRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setApplyLate(true);
    setApplyLeave(true);
    setLateOverride(null);
    setLeaveOverride(null);
    setSlipMessage("");
  }, [selectedStaff, selectedMonth, selectedYear]);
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
        supabase.from("staff").select("name, salary, upi_id, phone").order("name", { ascending: true }),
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
                local.push({ name, salary: Number(row?.salary || 0), upiId: String(row?.upiId || row?.upi_id || ""), phone: String(row?.phone || row?.mobile || "") });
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
          phone: String(row.phone ?? "").trim(),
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

  const currentMonthPaidAmount = salaryHistory
    .filter((h) => {
      const d = new Date(h.paymentDate);
      return !Number.isNaN(d.getTime()) && d.getMonth() === selectedMonth && d.getFullYear() === selectedYear;
    })
    .reduce((sum, h) => sum + Number(h.amount || 0), 0);

  const basicSalary = Number(staffPaymentInfo?.salary || 0);
  const attendance = selectedStaff === "All"
    ? null
    : salaryAttendanceFor(attendanceLogs, selectedStaff, selectedYear, selectedMonth, holidays);
  const breakdown = salaryBreakdown({
    basicSalary,
    serviceCharge: totalServiceCharge,
    year: selectedYear,
    monthIndex: selectedMonth,
    lateMinutes: attendance?.lateMinutes ?? 0,
    leaveDays: attendance?.leaveDays ?? 0,
    applyLateDeduction: applyLate,
    applyLeaveDeduction: applyLeave,
    lateDeductionOverride: lateOverride === null || lateOverride === "" ? null : Number(lateOverride),
    leaveDeductionOverride: leaveOverride === null || leaveOverride === "" ? null : Number(leaveOverride),
  });
  const monthlyBonus = breakdown.bonus;
  // QR amount is the FINAL payable after the selected deductions.
  const salaryAmount = breakdown.totalPayable;
  const allStaffRows = allStaff.map((member) => {
    const charge = monthlyRecords
      .filter((r) => String(r.staffName || "").trim().toLowerCase() === member.name.trim().toLowerCase())
      .reduce((sum, r) => sum + Number(r.serviceCharge || 0), 0);
    const att = salaryAttendanceFor(attendanceLogs, member.name, selectedYear, selectedMonth, holidays);
    const calc = salaryBreakdown({
      basicSalary: member.salary,
      serviceCharge: charge,
      year: selectedYear,
      monthIndex: selectedMonth,
      lateMinutes: att.lateMinutes,
      leaveDays: att.leaveDays,
    });
    return { ...member, serviceCharge: charge, bonus: calc.bonus, lateDeduction: calc.lateDeduction, leaveDeduction: calc.leaveDeduction, final: calc.totalPayable };
  });

  const monthLabel = new Date(selectedYear, selectedMonth).toLocaleString("en-IN", { month: "long", year: "numeric" });
  const staffPhoneDigits = String(staffPaymentInfo?.phone || "").replace(/\D/g, "").slice(-10);

  const copySlipImage = async (): Promise<boolean> => {
    if (!slipRef.current) return false;
    try {
      const canvas = await captureElementCanvas(slipRef.current, { backgroundColor: "#ffffff", scale: 2 });
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) return false;
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return true;
    } catch {
      return false;
    }
  };

  const handleCopySlip = async () => {
    const ok = await copySlipImage();
    setSlipMessage(ok ? "Salary slip copied — paste it anywhere (Ctrl+V)." : "Copy failed in this browser. Take a screenshot of the slip instead.");
  };

  const handleWhatsAppSlip = async () => {
    // Open the tab first (popup blockers), copy the slip image, then go to
    // WhatsApp Web like the bill flow: staff pastes the image with Ctrl+V.
    const win = window.open("about:blank", "_blank");
    const ok = await copySlipImage();
    const url = staffPhoneDigits.length === 10
      ? `https://web.whatsapp.com/send?phone=91${staffPhoneDigits}`
      : "https://web.whatsapp.com/";
    if (win) win.location.href = url;
    else window.open(url, "_blank");
    setSlipMessage(ok
      ? "Salary slip copied — in WhatsApp Web press Ctrl+V and send."
      : "WhatsApp Web opened, but slip copy failed — use Copy Salary Slip first, then paste.");
  };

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
              Monthly salary, bonus (5%) and deductions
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
        <div className="h-full rounded-2xl border border-slate-200 bg-slate-50 p-5">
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

        <div className="h-full rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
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

        <div className="h-full rounded-2xl border border-amber-200 bg-amber-50 p-5">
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

        <div className="h-full rounded-2xl border border-indigo-200 bg-indigo-50 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
              Bonus (5%)
            </p>
            <IndianRupee size={18} className="text-indigo-700" />
          </div>
          <h3 className="mt-4 text-3xl font-black text-indigo-700">
            ₹{monthlyBonus.toFixed(2)}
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
                      {breakdown.lateDeduction > 0 ? ` − Late ₹${breakdown.lateDeduction.toFixed(2)}` : ""}
                      {breakdown.leaveDeduction > 0 ? ` − Leave ₹${breakdown.leaveDeduction.toFixed(2)}` : ""}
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


      {selectedStaff !== "All" && (
        <div className="grid gap-5 px-6 pb-6 lg:grid-cols-2">
          {/* Deduction options at pay time */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6">
            <h3 className="text-lg font-bold text-slate-800">Deductions — {monthLabel}</h3>
            <p className="mt-1 text-sm text-slate-500">
              Auto-calculated from attendance. Switch off or edit the amount before paying.
              Present {attendance?.presentWorkingDays ?? 0} / {attendance?.workingDays ?? 0} working days.
            </p>
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="font-bold text-slate-700">Late deduction</span>
                  <input type="checkbox" checked={applyLate} onChange={(e) => setApplyLate(e.target.checked)} className="h-5 w-5 accent-emerald-600" aria-label="Apply late deduction" />
                </label>
                <p className="mt-1 text-xs font-semibold text-slate-500">
                  {breakdown.lateMinutes} late minute{breakdown.lateMinutes === 1 ? "" : "s"} × ₹1 = ₹{breakdown.autoLateDeduction.toFixed(2)}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-500">₹</span>
                  <input
                    type="number" min="0" step="0.01" inputMode="decimal"
                    aria-label="Late deduction amount"
                    disabled={!applyLate}
                    value={lateOverride ?? String(breakdown.autoLateDeduction)}
                    onChange={(e) => setLateOverride(e.target.value)}
                    className="h-10 w-36 rounded-xl border border-slate-200 px-3 font-bold text-slate-800 outline-none focus:border-emerald-400 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                  {lateOverride !== null && (
                    <button type="button" onClick={() => setLateOverride(null)} className="text-xs font-bold text-emerald-700 underline">Reset to auto</button>
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="font-bold text-slate-700">Leave deduction</span>
                  <input type="checkbox" checked={applyLeave} onChange={(e) => setApplyLeave(e.target.checked)} className="h-5 w-5 accent-emerald-600" aria-label="Apply leave deduction" />
                </label>
                <p className="mt-1 text-xs font-semibold text-slate-500">
                  {breakdown.leaveDays} leave day{breakdown.leaveDays === 1 ? "" : "s"} · first 1 free · {breakdown.extraLeaves} extra × ₹{breakdown.perDaySalary.toFixed(2)}/day
                  (basic ÷ {breakdown.daysInMonth} days) = ₹{breakdown.autoLeaveDeduction.toFixed(2)}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-500">₹</span>
                  <input
                    type="number" min="0" step="0.01" inputMode="decimal"
                    aria-label="Leave deduction amount"
                    disabled={!applyLeave}
                    value={leaveOverride ?? String(breakdown.autoLeaveDeduction)}
                    onChange={(e) => setLeaveOverride(e.target.value)}
                    className="h-10 w-36 rounded-xl border border-slate-200 px-3 font-bold text-slate-800 outline-none focus:border-emerald-400 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                  {leaveOverride !== null && (
                    <button type="button" onClick={() => setLeaveOverride(null)} className="text-xs font-bold text-emerald-700 underline">Reset to auto</button>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-emerald-600 px-4 py-3 text-white">
                <span className="font-bold">Total Payable</span>
                <span className="text-xl font-black">₹{breakdown.totalPayable.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Salary slip — preview is exactly the copied image */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6">
            <h3 className="text-lg font-bold text-slate-800">Salary Slip</h3>
            <p className="mt-1 text-sm text-slate-500">Copy as image, or send on WhatsApp Web (paste with Ctrl+V).</p>
            <div className="mt-5 flex justify-center">
              <div ref={slipRef} style={{ width: 400, maxWidth: "100%", background: "#ffffff", borderRadius: 18, overflow: "hidden", fontFamily: "Arial, Helvetica, sans-serif", color: "#0f172a", boxShadow: "0 10px 30px rgba(15,23,42,0.14)", border: "1px solid #e2e8f0" }}>
                <div style={{ background: "linear-gradient(120deg,#065f46,#0e7490)", color: "#ffffff", padding: "18px 22px" }}>
                  <div style={{ fontSize: 19, fontWeight: 900, letterSpacing: 0.4 }}>AKSHAYA POOKIPARAMB</div>
                  <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.9, marginTop: 2 }}>Salary Slip · {monthLabel}</div>
                </div>
                <div style={{ padding: "16px 22px 6px" }}>
                  <div style={{ fontSize: 16, fontWeight: 900 }}>{staffPaymentInfo?.name || selectedStaff}</div>
                  <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700, marginTop: 2 }}>
                    Service charge ₹{breakdown.serviceCharge.toFixed(2)} · Present {attendance?.presentWorkingDays ?? 0}/{attendance?.workingDays ?? 0} days
                  </div>
                </div>
                <table style={{ width: "calc(100% - 44px)", margin: "10px 22px", borderCollapse: "collapse", fontSize: 14 }}>
                  <tbody>
                    <tr><td style={{ padding: "7px 0", borderBottom: "1px dashed #e2e8f0" }}>Basic Salary</td><td style={{ padding: "7px 0", borderBottom: "1px dashed #e2e8f0", textAlign: "right", fontWeight: 800 }}>₹{breakdown.basic.toFixed(2)}</td></tr>
                    <tr><td style={{ padding: "7px 0", borderBottom: "1px dashed #e2e8f0" }}>Bonus (5%)</td><td style={{ padding: "7px 0", borderBottom: "1px dashed #e2e8f0", textAlign: "right", fontWeight: 800, color: "#059669" }}>+ ₹{breakdown.bonus.toFixed(2)}</td></tr>
                    <tr><td style={{ padding: "7px 0", borderBottom: "1px dashed #e2e8f0" }}>Late Deduction{breakdown.applyLateDeduction ? ` (${breakdown.lateMinutes} min)` : " (not applied)"}</td><td style={{ padding: "7px 0", borderBottom: "1px dashed #e2e8f0", textAlign: "right", fontWeight: 800, color: "#e11d48" }}>− ₹{breakdown.lateDeduction.toFixed(2)}</td></tr>
                    <tr><td style={{ padding: "7px 0", borderBottom: "1px dashed #e2e8f0" }}>Leave Deduction{breakdown.applyLeaveDeduction ? ` (${breakdown.leaveDays} leave, 1 free)` : " (not applied)"}</td><td style={{ padding: "7px 0", borderBottom: "1px dashed #e2e8f0", textAlign: "right", fontWeight: 800, color: "#e11d48" }}>− ₹{breakdown.leaveDeduction.toFixed(2)}</td></tr>
                  </tbody>
                </table>
                <div style={{ margin: "4px 22px 18px", background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 12, padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontWeight: 900, fontSize: 14 }}>Total Payable</span>
                  <span style={{ fontWeight: 900, fontSize: 22, color: "#047857" }}>₹{breakdown.totalPayable.toFixed(2)}</span>
                </div>
                <div style={{ padding: "0 22px 16px", fontSize: 11, color: "#94a3b8", fontWeight: 700, textAlign: "center" }}>Thank you · AKSHAYA POOKIPARAMB</div>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button type="button" onClick={handleCopySlip} className="rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-slate-900">Copy Salary Slip</button>
              <button type="button" onClick={handleWhatsAppSlip} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700">WhatsApp Salary Slip</button>
            </div>
            {staffPhoneDigits.length !== 10 && (
              <p className="mt-2 text-center text-[11px] text-slate-400">Staff phone not set — WhatsApp Web opens without a chat selected.</p>
            )}
            {slipMessage && <p className="mt-3 text-center text-xs font-bold text-emerald-700">{slipMessage}</p>}
          </div>
        </div>
      )}

      {selectedStaff === "All" && allStaffRows.length > 0 && (
        <div className="px-6 pb-6">
          <DataTable
            rows={allStaffRows}
            rowKey={(r) => r.name}
            storageKey="staff-performance-salary-all"
            minTableWidth={820}
            totalLabel="TOTAL"
            emptyText="No staff salary rows."
            columns={[
              {
                key: "staff", label: "Staff", group: "Staff", sortable: true, hideable: false,
                sortValue: (r) => r.name,
                render: (r) => <span className="font-bold text-slate-800">{r.name}</span>,
              },
              {
                key: "serviceCharge", label: "Service Charge", group: "Earnings ₹", align: "right", sortable: true,
                sortValue: (r) => r.serviceCharge,
                total: (r) => r.serviceCharge,
                totalFormat: (value) => `₹${value.toFixed(2)}`,
                render: (r) => <>₹{r.serviceCharge.toFixed(2)}</>,
              },
              {
                key: "basic", label: "Basic Salary", group: "Earnings ₹", align: "right", sortable: true,
                sortValue: (r) => r.salary,
                total: (r) => r.salary,
                totalFormat: (value) => `₹${value.toFixed(2)}`,
                render: (r) => <>₹{r.salary.toFixed(2)}</>,
              },
              {
                key: "bonus", label: "Bonus (5%)", group: "Earnings ₹", align: "right", sortable: true,
                sortValue: (r) => r.bonus,
                total: (r) => r.bonus,
                totalFormat: (value) => `₹${value.toFixed(2)}`,
                render: (r) => <>₹{r.bonus.toFixed(2)}</>,
              },
              {
                key: "lateDeduction", label: "Late Ded.", group: "Deductions ₹", align: "right", sortable: true,
                sortValue: (r) => r.lateDeduction,
                total: (r) => r.lateDeduction,
                totalFormat: (value) => `− ₹${value.toFixed(2)}`,
                render: (r) => <span className="text-rose-600">− ₹{r.lateDeduction.toFixed(2)}</span>,
              },
              {
                key: "leaveDeduction", label: "Leave Ded.", group: "Deductions ₹", align: "right", sortable: true,
                sortValue: (r) => r.leaveDeduction,
                total: (r) => r.leaveDeduction,
                totalFormat: (value) => `− ₹${value.toFixed(2)}`,
                render: (r) => <span className="text-rose-600">− ₹{r.leaveDeduction.toFixed(2)}</span>,
              },
              {
                key: "final", label: "Final Salary", group: "Payable ₹", align: "right", sortable: true,
                sortValue: (r) => r.final,
                total: (r) => r.final,
                totalFormat: (value) => `₹${value.toFixed(2)}`,
                render: (r) => <span className="font-black text-emerald-700">₹{r.final.toFixed(2)}</span>,
              },
            ]}
          />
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
