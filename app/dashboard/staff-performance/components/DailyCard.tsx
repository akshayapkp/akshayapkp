// components/DailyCard.tsx

"use client";

import React from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

import { DailyCardProps } from "./types";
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

export default function DailyCard({
  daily,
  dailyDate,
  setDailyDate,
}: DailyCardProps) {
  const isToday = dailyDate.toDateString() === new Date().toDateString();

  return (
    <div className={`${styles.card} ${styles.cardDaily}`}>
      <div className={styles.cardHead}>
        <div>
          <p className={styles.eyebrow}>Daily</p>
          <h2 className={styles.cardTitle}>Daily Performance</h2>
        </div>
        <div className={styles.iconChip}>
          <CalendarDays size={22} />
        </div>
      </div>

      <div className={styles.periodBar}>
        <button
          type="button"
          aria-label="Previous day"
          onClick={() => {
            const d = new Date(dailyDate);
            d.setDate(d.getDate() - 1);
            setDailyDate(d);
          }}
          className={styles.stepBtn}
        >
          <ChevronLeft size={20} />
        </button>

        <div className={styles.periodLabel}>
          <span className="text-sm font-black">
            {dailyDate.toLocaleDateString("en-GB", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            })}
          </span>
          <span className="text-[11px] font-bold uppercase tracking-widest opacity-60">
            {isToday
              ? "Today"
              : dailyDate.toLocaleDateString("en-GB", { weekday: "long" })}
          </span>
        </div>

        <button
          type="button"
          aria-label="Next day"
          onClick={() => {
            const d = new Date(dailyDate);
            d.setDate(d.getDate() + 1);
            setDailyDate(d);
          }}
          className={styles.stepBtn}
        >
          <ChevronRight size={20} />
        </button>
      </div>

      <div className={styles.servicesRow}>
        <span className={styles.servicesNum}>{daily.services}</span>
        <span className={styles.servicesLbl}>Services</span>
      </div>

      <div className={styles.stats}>
        <StatRow label="Dept Fee" value={daily.deptFee} />
        <StatRow label="Service Charge" value={daily.serviceCharge} />
        <StatRow label="Today Credit Pending" value={daily.credit} credit />
        <StatRow label="Total Cash" value={daily.totalCash} />
      </div>

      <div className={styles.cardFoot}>
        {isToday ? (
          "Use the arrows to check another day"
        ) : (
          <button
            type="button"
            className={styles.todayBtn}
            onClick={() => setDailyDate(new Date())}
          >
            Back to Today
          </button>
        )}
      </div>
    </div>
  );
}
