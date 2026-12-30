// components/YearlyCard.tsx

"use client";

import React from "react";
import { CalendarClock } from "lucide-react";

import { YearlyCardProps } from "./types";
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

export default function YearlyCard({
  yearly,
  yearlyYear,
  setYearlyYear,
  yearlySalary,
  yearlyBonus,
  finalYearlySalary,
}: YearlyCardProps) {
  return (
    <div className={`${styles.card} ${styles.cardYearly}`}>
      <div className={styles.cardHead}>
        <div>
          <p className={styles.eyebrow}>Yearly</p>
          <h2 className={styles.cardTitle}>Yearly Performance</h2>
        </div>
        <div className={styles.iconChip}>
          <CalendarClock size={22} />
        </div>
      </div>

      <div className={styles.periodBar}>
        <select
          aria-label="Year"
          value={yearlyYear}
          onChange={(e) => setYearlyYear(Number(e.target.value))}
          className={`${styles.periodSelect} text-center`}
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
        <span className={styles.servicesNum}>{yearly.services}</span>
        <span className={styles.servicesLbl}>Total Services</span>
      </div>

      <div className={styles.stats}>
        <StatRow label="Dept Fee" value={yearly.deptFee} />
        <StatRow label="Service Charge" value={yearly.serviceCharge} />
        <StatRow label="Yearly Credit Pending" value={yearly.credit} credit />
        <StatRow label="Total Cash" value={yearly.totalCash} />
        <StatRow label="Year Salary" value={yearlySalary} />
        <StatRow label="Total Bonus" value={yearlyBonus} />
      </div>

      <div className={styles.finalRow}>
        <div className="flex items-center justify-between gap-3">
          <span className={styles.statLbl}>Final Salary</span>
          <span className={styles.statVal}>
            {formatCurrency(finalYearlySalary)}
          </span>
        </div>
        <p className={styles.finalHint}>Year salary + total bonus for {yearlyYear}</p>
      </div>
    </div>
  );
}
