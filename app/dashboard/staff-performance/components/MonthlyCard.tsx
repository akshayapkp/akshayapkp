// components/MonthlyCard.tsx

"use client";

import React, { useState } from "react";
import { CalendarRange, X, QrCode } from "lucide-react";

import { MonthlyCardProps } from "./types";
import { formatCurrency } from "./SummaryHelpers";
import styles from "../staff-performance.module.css";

const StatRow = ({
  label,
  value,
  credit = false,
}: {
  label: string;
  value: number;
  credit?: boolean;
}) => (
  <div className={`${styles.statRow} ${credit ? styles.creditRow : ""}`}>
    <span className={styles.statLbl}>{label}</span>
    <span className={styles.statVal}>{formatCurrency(value)}</span>
  </div>
);

type MonthlyCardWithUpiProps = MonthlyCardProps & {
  upiId?: string;
};

export default function MonthlyCard({
  monthly,
  monthNames,
  selectedMonth,
  selectedYear,
  setSelectedMonth,
  setSelectedYear,
  basicSalary,
  monthlyBonus,
  lateDeduction = 0,
  leaveDeduction = 0,
  finalMonthlySalary,
  upiId = "",
}: MonthlyCardWithUpiProps) {
  const [showSalaryQr, setShowSalaryQr] = useState(false);

  const cleanUpiId = String(upiId || "").trim();

  const upiPaymentUrl = cleanUpiId
    ? `upi://pay?pa=${encodeURIComponent(
        cleanUpiId
      )}&pn=${encodeURIComponent(
        "Staff Salary"
      )}&am=${encodeURIComponent(
        finalMonthlySalary.toFixed(2)
      )}&cu=INR&tn=${encodeURIComponent(
        `Salary - ${monthNames[selectedMonth]} ${selectedYear}`
      )}`
    : "";

  const qrImageUrl = upiPaymentUrl
    ? `https://quickchart.io/qr?size=300&margin=2&text=${encodeURIComponent(
        upiPaymentUrl
      )}`
    : "";

  return (
    <>
      <div className={`${styles.card} ${styles.cardMonthly}`}>
        <div className={styles.cardHead}>
          <div>
            <p className={styles.eyebrow}>Monthly</p>
            <h2 className={styles.cardTitle}>Monthly Performance</h2>
          </div>
          <div className={styles.iconChip}>
            <CalendarRange size={22} />
          </div>
        </div>

        <div className={styles.periodBar}>
          <select
            aria-label="Month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            className={styles.periodSelect}
          >
            {monthNames.map((month, index) => (
              <option key={month} value={index}>
                {month}
              </option>
            ))}
          </select>

          <select
            aria-label="Year"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className={styles.periodSelect}
          >
            {Array.from(
              { length: 10 },
              (_, i) => new Date().getFullYear() - 5 + i
            ).map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.servicesRow}>
          <span className={styles.servicesNum}>{monthly.services}</span>
          <span className={styles.servicesLbl}>Total Services</span>
        </div>

        <div className={styles.stats}>
          <StatRow label="Dept Fee" value={monthly.deptFee} />
          <StatRow label="Service Charge" value={monthly.serviceCharge} />
          <StatRow label="Monthly Credit Pending" value={monthly.credit} credit />
          <StatRow label="Total Cash" value={monthly.totalCash} />
          <StatRow label="Basic Salary" value={basicSalary} />
          <StatRow label="Bonus (5%)" value={monthlyBonus} />
          <StatRow label="Late Deduction" value={-lateDeduction} />
          <StatRow label="Leave Deduction" value={-leaveDeduction} />
        </div>

        <button
          type="button"
          onClick={() => setShowSalaryQr(true)}
          aria-label="Final Salary payment QR"
          className={`${styles.finalRow} ${styles.finalClickable} w-full text-left`}
        >
          <span className="flex items-center justify-between gap-3">
            <span className={styles.statLbl}>Final Salary</span>
            <span className={styles.statVal}>{formatCurrency(finalMonthlySalary)}</span>
          </span>
          <span className={`${styles.finalHint} flex items-center gap-1.5`}>
            <QrCode size={13} /> Tap to show payment QR
          </span>
        </button>
      </div>

      {showSalaryQr && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setShowSalaryQr(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Final salary payment QR"
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <QrCode size={20} className="text-purple-600" />
                  <h3 className="text-xl font-black text-slate-900">
                    Salary Payment
                  </h3>
                </div>

                <p className="mt-1 text-sm text-slate-500">
                  {monthNames[selectedMonth]} {selectedYear}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowSalaryQr(false)}
                className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                aria-label="Close salary QR"
              >
                <X size={20} />
              </button>
            </div>

            {cleanUpiId ? (
              <>
                <div className="mb-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Final Salary
                  </p>

                  <p className="mt-1 text-3xl font-black text-purple-700">
                    {formatCurrency(finalMonthlySalary)}
                  </p>

                  <p className="mt-2 break-all text-xs text-slate-500">
                    UPI: {cleanUpiId}
                  </p>
                </div>

                <div className="flex justify-center rounded-2xl border border-slate-200 bg-white p-4">
                  <img
                    src={qrImageUrl}
                    alt="UPI QR code for final salary payment"
                    width={260}
                    height={260}
                    className="h-[260px] w-[260px] object-contain"
                  />
                </div>

                <p className="mt-4 text-center text-xs leading-5 text-slate-500">
                  Scan this QR code with Google Pay, PhonePe, Paytm or another
                  UPI app to pay the exact final salary amount.
                </p>
              </>
            ) : (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
                <p className="font-bold text-amber-800">
                  UPI ID is not set for this staff member.
                </p>
                <p className="mt-2 text-sm text-amber-700">
                  Add the staff member&apos;s UPI ID in Staff Management and
                  save the changes.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
