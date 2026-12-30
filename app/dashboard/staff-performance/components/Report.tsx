"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Download, FileText, Printer, Search, Users } from "lucide-react";
import jsPDF from "jspdf";
import { supabase } from "@/lib/supabase";
import type { Holiday, PendingBill, PerformanceRecord, SalaryHistory } from "../types";
import { dedupeByBillId } from "@/app/dashboard/lib/billingLedger";
import DataTable from "@/app/components/DataTable";
import {
  attendanceSummaries,
  creditOutstanding,
  dateKeyOf,
  expensesInRange,
  lateMinutesForLog,
  normStaff,
  recordInRange,
  salaryForRange,
  staffTotals,
  todayKey,
} from "../reporting";

interface ReportProps {
  records: PerformanceRecord[];
  attendanceLogs: any[];
  holidays: Holiday[];
  pendingBills: PendingBill[];
  salaryHistory: SalaryHistory[];
  staffList: string[];
  selectedStaff: string;
  onStaffChange: (staff: string) => void;
  staffLocked?: boolean;
}

const money = (n: number) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pdfMoney = (n: number) =>
  `Rs. ${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDate = (key: string) =>
  key ? new Date(`${key}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "-";

function readLocal(key: string): any[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export default function StaffPerformanceReport({
  records,
  attendanceLogs,
  holidays,
  pendingBills,
  salaryHistory,
  staffList,
  selectedStaff,
  onStaffChange,
  staffLocked = false,
}: ReportProps) {
  const now = new Date();
  const toInput = (d: Date) => todayKey(d);
  const [fromDate, setFromDate] = useState(toInput(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [toDate, setToDate] = useState(toInput(now));
  const [appliedFrom, setAppliedFrom] = useState(fromDate);
  const [appliedTo, setAppliedTo] = useState(toDate);
  const [creditBills, setCreditBills] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [salaryMap, setSalaryMap] = useState<Map<string, number>>(new Map());

  const refreshLocal = () => {
    setCreditBills(readLocal("smart_akshaya_bills"));
    setExpenses(readLocal("expensesData"));
  };
  useEffect(refreshLocal, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const map = new Map<string, number>();
      // Local fallback first (staff_members / users may carry salary).
      for (const key of ["staff_members", "users", "akshaya_staffs", "smart_akshaya_staff"]) {
        for (const row of readLocal(key)) {
          const name = row?.name || row?.staffName || row?.username;
          if (name && Number(row?.salary || 0) > 0) map.set(normStaff(name), Number(row.salary));
        }
      }
      try {
        const { data, error } = await Promise.race([
        supabase.from("staff").select("name, salary"),
        new Promise<any>((resolve) => setTimeout(() => resolve({ data: null, error: new Error("timeout") }), 4000)),
      ]);
        if (!error) {
          for (const row of data ?? []) {
            if (row?.name) map.set(normStaff(row.name), Number(row.salary || 0));
          }
        }
      } catch {}
      if (!cancelled) setSalaryMap(map);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const staffNames = useMemo(
    () => staffList.filter((n) => n !== "All"),
    [staffList]
  );
  const wanted = normStaff(selectedStaff);
  const isAll = wanted === "all" || !wanted;

  const reportRows = useMemo(
    () =>
      dedupeByBillId(records as any[]).filter(
        (r) =>
          recordInRange(r, appliedFrom, appliedTo) &&
          (isAll || normStaff(r.staffName || r.staff) === wanted)
      ),
    [records, appliedFrom, appliedTo, isAll, wanted]
  );

  const perStaff = useMemo(
    () => staffTotals(records as any[], appliedFrom, appliedTo).filter((x) => isAll || normStaff(x.staffName) === wanted),
    [records, appliedFrom, appliedTo, isAll, wanted]
  );

  const totals = useMemo(
    () => ({
      services: perStaff.reduce((s, x) => s + x.services, 0),
      bills: perStaff.reduce((s, x) => s + x.bills, 0),
      dept: perStaff.reduce((s, x) => s + x.deptFee, 0),
      charge: perStaff.reduce((s, x) => s + x.serviceCharge, 0),
      cash: perStaff.reduce((s, x) => s + x.cash, 0),
      upi: perStaff.reduce((s, x) => s + x.upi, 0),
      total: perStaff.reduce((s, x) => s + x.totalAmount, 0),
    }),
    [perStaff]
  );

  const daily = useMemo(() => {
    const map = new Map<string, { services: number; dept: number; charge: number; upi: number; cash: number }>();
    reportRows.forEach((r: any) => {
      const key = dateKeyOf(r.date || r.dateTime || r.timestamp);
      const x = map.get(key) || { services: 0, dept: 0, charge: 0, upi: 0, cash: 0 };
      x.services += Number(r.totalServices || 0) > 0 ? Number(r.totalServices) : 1;
      x.dept += Number(r.departmentFee || 0);
      x.charge += Number(r.serviceCharge || 0);
      x.upi += Number(r.gpayUpiAmount || 0);
      x.cash += Number(r.cashAmount || 0);
      map.set(key, x);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [reportRows]);

  const attendance = useMemo(
    () =>
      attendanceSummaries(
        attendanceLogs,
        appliedFrom,
        appliedTo,
        holidays,
        isAll ? staffNames : [selectedStaff]
      ).filter((x) => isAll || normStaff(x.staffName) === wanted),
    [attendanceLogs, appliedFrom, appliedTo, holidays, isAll, staffNames, selectedStaff, wanted]
  );

  // Live QR/GPS attendance detail (late/early-logout), grafted onto the
  // reporting.ts summaries: one row per staff per day from the raw logs,
  // first record wins (cloud rows are loaded before local rows, so cloud
  // stays authoritative). Stored lateMinutes (configurable opening time)
  // wins; old local logs without it fall back to minutes after 10:00.
  const monthlyAttendance = useMemo(() => {
    const unique = new Map<string, {
      id?: string; staffName: string; date: string; loginTime: string;
      logoutTime: string; lateMinutes: number; earlyLogoutMinutes: number;
    }>();
    for (const log of attendanceLogs || []) {
      const staffName = String(log?.staffName || log?.staff || "").trim().replace(/\s+/g, " ");
      const key = dateKeyOf(log?.date || log?.timestamp || log?.createdAt);
      const loginTime = String(log?.loginTime || "").trim();
      if (!staffName || !key || key < appliedFrom || key > appliedTo) continue;
      if (!isAll && normStaff(staffName) !== wanted) continue;
      if (!loginTime || loginTime === "--") continue;
      const identity = `${normStaff(staffName)}|${key}`;
      if (unique.has(identity)) continue;
      unique.set(identity, {
        id: log?.id ? String(log.id) : undefined,
        staffName,
        date: key,
        loginTime,
        logoutTime: String(log?.logoutTime || "--"),
        lateMinutes: Math.max(0, log?.lateMinutes != null ? Number(log.lateMinutes || 0) : lateMinutesForLog(log)),
        earlyLogoutMinutes: Math.max(0, Number(log?.earlyLogoutMinutes || 0)),
      });
    }
    const rows = [...unique.values()].sort((a, b) => a.date.localeCompare(b.date) || a.staffName.localeCompare(b.staffName));
    const lateRows = rows.filter((r) => r.lateMinutes > 0);
    const earlyRows = rows.filter((r) => r.earlyLogoutMinutes > 0);
    return {
      rows,
      presentDays: rows.length,
      lateDays: lateRows.length,
      totalLateMinutes: lateRows.reduce((s, r) => s + r.lateMinutes, 0),
      earlyDays: earlyRows.length,
      totalEarlyMinutes: earlyRows.reduce((s, r) => s + r.earlyLogoutMinutes, 0),
    };
  }, [attendanceLogs, appliedFrom, appliedTo, isAll, wanted]);

  const presentDays = monthlyAttendance.presentDays;
  const monthLabel = new Date(`${appliedFrom}T00:00:00`).toLocaleString("en-IN", { month: "long", year: "numeric" });

  const credit = useMemo(() => {
    const all = creditOutstanding(creditBills, appliedFrom, appliedTo);
    if (isAll) return all;
    const rows = all.rows.filter((x) => normStaff(x.staffName) === wanted);
    const allRows = all.allRows.filter((x) => normStaff(x.staffName) === wanted);
    return {
      ...all,
      rows,
      allRows,
      periodAmount: rows.reduce((s, x) => s + x.owed, 0),
      periodCount: rows.length,
      totalAmount: allRows.reduce((s, x) => s + x.owed, 0),
      totalCount: allRows.length,
      byStaff: all.byStaff.filter((x) => normStaff(x.staffName) === wanted),
    };
  }, [creditBills, appliedFrom, appliedTo, isAll, wanted]);

  const pendingList = useMemo(() => {
    const fromCredit = credit.allRows.map((x) => ({
      customer: String(x.bill.customerName || "Customer"),
      phone: String(x.bill.mobileNumber || x.bill.customerPhone || x.bill.phone || ""),
      staff: x.staffName,
      date: x.date,
      amount: x.owed,
    }));
    const legacy = (pendingBills || [])
      .filter((b) => isAll || normStaff(b.staffName) === wanted)
      .map((b) => ({
        customer: b.customerName || "Customer",
        phone: b.phone || "",
        staff: b.staffName || "",
        date: dateKeyOf(b.timestamp),
        amount: Number(b.totalAmount || 0),
      }))
      .filter((b) => b.amount > 0 && !fromCredit.some((c) => c.customer === b.customer && c.amount === b.amount));
    return [...fromCredit, ...legacy].sort((a, b) => b.amount - a.amount);
  }, [credit, pendingBills, isAll, wanted]);

  const expense = useMemo(() => expensesInRange(expenses, appliedFrom, appliedTo), [expenses, appliedFrom, appliedTo]);

  const salaryRows = useMemo(() => {
    const names = isAll
      ? Array.from(new Set([...staffNames, ...perStaff.map((x) => x.staffName)]))
      : [selectedStaff];
    return names
      .map((name) => {
        const basic = salaryMap.get(normStaff(name)) || 0;
        const calc = salaryForRange(records as any[], name, basic, appliedFrom, appliedTo);
        const paid = (salaryHistory || [])
          .filter(
            (h) =>
              normStaff(h.staffName) === normStaff(name) &&
              dateKeyOf(h.paymentDate) >= appliedFrom &&
              dateKeyOf(h.paymentDate) <= appliedTo
          )
          .reduce((s, h) => s + Number(h.amount || 0), 0);
        return { name, ...calc, paid };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [isAll, staffNames, perStaff, selectedStaff, salaryMap, records, appliedFrom, appliedTo, salaryHistory]);

  const downloadPdf = () => {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 14;
    const width = pageWidth - margin * 2;
    let y = 22;
    const need = (h = 10) => {
      if (y + h > pageHeight - 14) {
        doc.addPage();
        y = 18;
      }
    };
    const heading = (text: string) => {
      need(14);
      y += 4;
      doc.setFillColor(49, 27, 105);
      doc.rect(margin, y - 5, width, 8, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text(text, margin + 3, y);
      y += 8;
      doc.setTextColor(30, 41, 59);
    };
    const table = (headers: string[], rows: string[][], colW: number[]) => {
      const drawHead = () => {
        doc.setFillColor(237, 233, 254);
        doc.rect(margin, y - 4.5, width, 7, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7);
        let x = margin;
        headers.forEach((h, i) => {
          doc.text(h, x + 1.5, y);
          x += colW[i];
        });
        y += 6;
      };
      need(14);
      drawHead();
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      rows.forEach((row) => {
        need(8);
        if (y === 18) drawHead();
        let x = margin;
        row.forEach((v, i) => {
          doc.text(String(v).slice(0, 34), x + 1.5, y);
          x += colW[i];
        });
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, y + 1.8, margin + width, y + 1.8);
        y += 6;
      });
      if (!rows.length) {
        doc.text("No records in this period.", margin + 1.5, y);
        y += 6;
      }
    };

    doc.setFillColor(49, 27, 105);
    doc.rect(0, 0, pageWidth, 14, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("AKSHAYA POOKIPARAMB", margin, 9);
    doc.setFontSize(9);
    doc.text(isAll ? "All Staff Members" : selectedStaff, pageWidth - margin, 9, { align: "right" });
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(12);
    doc.text("Staff Performance - Full Report", margin, y);
    y += 6;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(`Period: ${fmtDate(appliedFrom)} to ${fmtDate(appliedTo)}`, margin, y);
    y += 4;

    heading("Summary");
    table(
      ["Item", "Amount / Count"],
      [
        ["Total Services", String(totals.services)],
        ["Total Bills", String(totals.bills)],
        ["Department Fee", pdfMoney(totals.dept)],
        ["Service Charge", pdfMoney(totals.charge)],
        ["Cash Received", pdfMoney(totals.cash)],
        ["UPI / GPay Received", pdfMoney(totals.upi)],
        ["Credit Pending (bills in period, still owed)", `${pdfMoney(credit.periodAmount)} (${credit.periodCount} bills)`],
        ["Total Credit Pending (all time)", `${pdfMoney(credit.totalAmount)} (${credit.totalCount} bills)`],
        ["Expenses (period)", pdfMoney(expense.total)],
        ["Late Days", String(monthlyAttendance.lateDays)],
        ["Total Late", `${monthlyAttendance.totalLateMinutes} min`],
        ["Early Logout Days", String(monthlyAttendance.earlyDays)],
        ["Total Early Logout", `${monthlyAttendance.totalEarlyMinutes} min`],
      ],
      [110, 72]
    );

    heading("Staff-wise Performance");
    table(
      ["Staff", "Services", "Bills", "Dept Fee", "Svc Charge", "Cash", "UPI"],
      perStaff.map((x) => [x.staffName, String(x.services), String(x.bills), pdfMoney(x.deptFee), pdfMoney(x.serviceCharge), pdfMoney(x.cash), pdfMoney(x.upi)]),
      [36, 18, 14, 28, 28, 28, 30]
    );

    heading("Attendance (late = minutes after 10:00 AM)");
    table(
      ["Staff", "Present", "Working", "Absent", "Att. %", "Late Days", "Total Late"],
      attendance.map((x) => [
        x.staffName,
        String(x.presentWorkingDays),
        String(x.workingDays),
        String(x.absentDays),
        `${x.attendancePercent}%`,
        String(x.lateDays),
        `${x.totalLateMinutes} min`,
      ]),
      [40, 20, 20, 18, 18, 24, 42]
    );

    heading("Daily Attendance Details");
    table(
      ["Date", "Staff", "Login", "Logout", "Late (min)", "Early (min)"],
      monthlyAttendance.rows.map((r) => [
        new Date(`${r.date}T00:00:00`).toLocaleDateString("en-GB"),
        r.staffName,
        r.loginTime,
        r.logoutTime,
        String(r.lateMinutes),
        String(r.earlyLogoutMinutes),
      ]),
      [28, 44, 34, 34, 21, 21]
    );

    heading("Salary & Bonus (bonus = 5% of total service charge)");
    table(
      ["Staff", "Svc Charge", "Basic", "Bonus", "Final Salary", "Paid (history)"],
      salaryRows.map((x) => [x.name, pdfMoney(x.serviceCharge), pdfMoney(x.basic), pdfMoney(x.bonus), pdfMoney(x.final), pdfMoney(x.paid)]),
      [36, 30, 28, 28, 32, 28]
    );

    heading("Pending Bills / Credit Still Owed");
    table(
      ["Customer", "Phone", "Staff", "Bill Date", "Pending"],
      pendingList.map((x) => [x.customer, x.phone, x.staff, fmtDate(x.date), pdfMoney(x.amount)]),
      [48, 32, 36, 30, 36]
    );

    heading("Expenses");
    table(
      ["Date", "Category", "Amount"],
      expense.rows.map((e: any) => [fmtDate(dateKeyOf(e.date || e.createdAt)), String(e.category || e.name || "-"), pdfMoney(Number(e.amount || 0))]),
      [36, 100, 46]
    );

    heading("Daily Breakdown");
    table(
      ["Date", "Services", "Dept Fee", "Svc Charge", "UPI", "Cash"],
      daily.map(([k, x]) => [fmtDate(k), String(x.services), pdfMoney(x.dept), pdfMoney(x.charge), pdfMoney(x.upi), pdfMoney(x.cash)]),
      [36, 22, 32, 32, 30, 30]
    );

    need(12);
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`Generated on ${new Date().toLocaleString("en-IN")} - AKSHAYA POOKIPARAMB`, margin, pageHeight - 8);
    doc.save(`staff-full-report-${isAll ? "all-staff" : selectedStaff.replace(/\s+/g, "-")}-${appliedFrom}-to-${appliedTo}.pdf`);
  };

  const summaryCards = [
    ["Total Services", String(totals.services)],
    ["Total Bills", String(totals.bills)],
    ["Department Fee", money(totals.dept)],
    ["Service Charge", money(totals.charge)],
    ["Cash", money(totals.cash)],
    ["UPI / GPay", money(totals.upi)],
    ["Credit Pending (period bills)", `${money(credit.periodAmount)} · ${credit.periodCount}`],
    ["Total Credit Pending", `${money(credit.totalAmount)} · ${credit.totalCount}`],
    ["Expenses", money(expense.total)],
  ];

  return (
    <div className="space-y-5 text-slate-700">
      <style jsx global>{`
        @media print {
          body * { visibility: hidden !important; }
          #staff-performance-report, #staff-performance-report * { visibility: visible !important; }
          #staff-performance-report { position: absolute; left: 0; top: 0; width: 100%; }
          .report-print-table > div:first-child, .report-print-table > div:last-child { display: none !important; }
          .report-print-table > div:nth-child(2) { overflow: visible !important; }
          .report-print-table tfoot { display: none !important; }
          .report-print-table thead button span { display: none !important; }
          .report-print-table { box-shadow: none !important; }
        }
      `}</style>

      <div className="rounded-2xl border border-violet-200 bg-white/80 p-5">
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1 text-xs font-black uppercase tracking-wide text-slate-600">
            <span><Users className="mr-1 inline h-4 w-4 text-violet-600" />Report For</span>
            <select
              value={selectedStaff}
              disabled={staffLocked}
              onChange={(e) => onStaffChange(e.target.value)}
              className="h-10 min-w-52 rounded-xl border border-violet-200 bg-white px-3 text-sm font-bold outline-none focus:ring-4 focus:ring-violet-500/10 disabled:bg-slate-100"
            >
              <option value="All">All Staff Members</option>
              {staffNames.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-black uppercase tracking-wide text-slate-600">
            <span><CalendarDays className="mr-1 inline h-4 w-4 text-violet-600" />From Date</span>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-10 rounded-xl border border-violet-200 bg-white px-3 text-sm font-semibold outline-none focus:ring-4 focus:ring-violet-500/10" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-black uppercase tracking-wide text-slate-600">
            <span><CalendarDays className="mr-1 inline h-4 w-4 text-violet-600" />To Date</span>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-10 rounded-xl border border-violet-200 bg-white px-3 text-sm font-semibold outline-none focus:ring-4 focus:ring-violet-500/10" />
          </label>
          <button
            type="button"
            onClick={() => {
              setAppliedFrom(fromDate <= toDate ? fromDate : toDate);
              setAppliedTo(fromDate <= toDate ? toDate : fromDate);
              refreshLocal();
            }}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 text-sm font-black text-white shadow-lg shadow-violet-500/20"
          >
            <Search size={16} /> Fetch Report
          </button>
          <button type="button" onClick={downloadPdf} className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-700 px-5 text-sm font-black text-white shadow-lg shadow-indigo-500/20">
            <Download size={16} /> Full Report PDF
          </button>
          <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-xl border border-violet-200 bg-white px-5 text-sm font-black text-violet-700">
            <Printer size={16} /> Print
          </button>
        </div>
        <p className="mt-3 text-xs font-medium text-slate-400">
          {isAll ? "All Staff Members" : selectedStaff} · {fmtDate(appliedFrom)} — {fmtDate(appliedTo)} · Credit = still-owed amount on bills. Late = minutes after 10:00 AM.
        </p>
      </div>

      <div id="staff-performance-report" className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
          {summaryCards.map(([label, value]) => (
            <div key={label} className="h-full rounded-2xl border border-violet-100 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">{label}</p>
              <p className="mt-1 text-xl font-black text-slate-900">{value}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-indigo-100 bg-white px-4 py-2 font-bold"><span className="text-indigo-600">{totals.bills}</span> Bills</div>
          <div className="rounded-xl border border-indigo-100 bg-white px-4 py-2 font-bold"><span className="text-indigo-600">{presentDays}</span> Days Present</div>
          <div className="rounded-xl border border-amber-100 bg-white px-4 py-2 font-bold"><span className="text-amber-600">{monthlyAttendance.lateDays}</span> Late Days</div>
          <div className="rounded-xl border border-amber-100 bg-white px-4 py-2 font-bold"><span className="text-amber-600">{monthlyAttendance.totalLateMinutes}</span> Late Minutes</div>
          <div className="rounded-xl border border-rose-100 bg-white px-4 py-2 font-bold"><span className="text-rose-600">{monthlyAttendance.earlyDays}</span> Early Logout Days</div>
          <div className="rounded-xl border border-rose-100 bg-white px-4 py-2 font-bold"><span className="text-rose-600">{monthlyAttendance.totalEarlyMinutes}</span> Early Minutes</div>
        </div>
        <Section title="Staff-wise Performance">
          <DataTable
            className="report-print-table"
            rows={perStaff}
            rowKey={(x) => x.staffName}
            storageKey="report-staff-wise"
            minTableWidth={680}
            totalLabel="Total"
            emptyText="No records in this period."
            columns={[
              {
                key: "staff", label: "Staff", sortable: true, hideable: false,
                sortValue: (x) => x.staffName,
                render: (x) => <span className="font-bold text-slate-800">{x.staffName}</span>,
              },
              {
                key: "services", label: "Services", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.services,
                total: (x) => x.services,
                totalFormat: (value) => String(value),
                render: (x) => x.services,
              },
              {
                key: "bills", label: "Bills", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.bills,
                total: (x) => x.bills,
                totalFormat: (value) => String(value),
                render: (x) => x.bills,
              },
              {
                key: "deptFee", label: "Dept Fee", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.deptFee,
                total: (x) => x.deptFee,
                totalFormat: (value) => money(value),
                render: (x) => money(x.deptFee),
              },
              {
                key: "serviceCharge", label: "Service Charge", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.serviceCharge,
                total: (x) => x.serviceCharge,
                totalFormat: (value) => money(value),
                render: (x) => money(x.serviceCharge),
              },
              {
                key: "cash", label: "Cash", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.cash,
                total: (x) => x.cash,
                totalFormat: (value) => money(value),
                render: (x) => money(x.cash),
              },
              {
                key: "upi", label: "UPI", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.upi,
                total: (x) => x.upi,
                totalFormat: (value) => money(value),
                render: (x) => money(x.upi),
              },
            ]}
          />
        </Section>

        <Section title="Attendance — Present / Absent / % / Late">
          <DataTable
            className="report-print-table"
            rows={attendance}
            rowKey={(x) => x.staffName}
            storageKey="report-attendance"
            minTableWidth={680}
            totalLabel="Total"
            emptyText="No records in this period."
            columns={[
              {
                key: "staff", label: "Staff", sortable: true, hideable: false,
                sortValue: (x) => x.staffName,
                render: (x) => <span className="font-bold text-slate-800">{x.staffName}</span>,
              },
              {
                key: "present", label: "Present", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.presentWorkingDays,
                total: (x) => x.presentWorkingDays,
                totalFormat: (value) => String(value),
                render: (x) => x.presentWorkingDays,
              },
              {
                key: "working", label: "Working Days", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.workingDays,
                total: (x) => x.workingDays,
                totalFormat: (value) => String(value),
                render: (x) => x.workingDays,
              },
              {
                key: "absent", label: "Absent", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.absentDays,
                total: (x) => x.absentDays,
                totalFormat: (value) => String(value),
                render: (x) => x.absentDays,
              },
              {
                key: "percent", label: "Attendance %", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.attendancePercent,
                render: (x) => `${x.attendancePercent}%`,
              },
              {
                key: "lateDays", label: "Late Days", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.lateDays,
                total: (x) => x.lateDays,
                totalFormat: (value) => String(value),
                render: (x) => x.lateDays,
              },
              {
                key: "totalLate", label: "Total Late", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.totalLateMinutes,
                total: (x) => x.totalLateMinutes,
                totalFormat: (value) => `${value} min`,
                render: (x) => `${x.totalLateMinutes} min`,
              },
            ]}
          />
        </Section>

        <Section title="Salary & Bonus">
          <DataTable
            className="report-print-table"
            rows={salaryRows}
            rowKey={(x) => x.name}
            storageKey="report-salary"
            minTableWidth={680}
            totalLabel="Total"
            emptyText="No records in this period."
            columns={[
              {
                key: "staff", label: "Staff", sortable: true, hideable: false,
                sortValue: (x) => x.name,
                render: (x) => <span className="font-bold text-slate-800">{x.name}</span>,
              },
              {
                key: "serviceCharge", label: "Service Charge", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.serviceCharge,
                total: (x) => x.serviceCharge,
                totalFormat: (value) => money(value),
                render: (x) => money(x.serviceCharge),
              },
              {
                key: "basic", label: "Basic Salary", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.basic,
                total: (x) => x.basic,
                totalFormat: (value) => money(value),
                render: (x) => money(x.basic),
              },
              {
                key: "bonus", label: "Bonus (5%)", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.bonus,
                total: (x) => x.bonus,
                totalFormat: (value) => money(value),
                render: (x) => money(x.bonus),
              },
              {
                key: "final", label: "Final Salary", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.final,
                total: (x) => x.final,
                totalFormat: (value) => money(value),
                render: (x) => money(x.final),
              },
              {
                key: "paid", label: "Paid (history)", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.paid,
                total: (x) => x.paid,
                totalFormat: (value) => money(value),
                render: (x) => money(x.paid),
              },
            ]}
          />
        </Section>

        <div className="rounded-2xl border border-emerald-100 bg-white/80 p-5">
          <h3 className="mb-3 font-black text-slate-700">Daily Attendance Details</h3>
          <DataTable
            className="report-print-table"
            rows={monthlyAttendance.rows}
            rowKey={(r, i) => r.id || `${r.staffName}-${r.date}-${i}`}
            storageKey="report-daily-attendance"
            minTableWidth={720}
            totalLabel="Total"
            emptyText="No attendance records for this period."
            columns={[
              {
                key: "date", label: "DATE", sortable: true, hideable: false,
                sortValue: (r) => r.date,
                render: (r) => new Date(`${r.date}T00:00:00`).toLocaleDateString("en-GB"),
              },
              {
                key: "staff", label: "STAFF", sortable: true, hideable: false,
                sortValue: (r) => r.staffName,
                render: (r) => <span className="font-semibold">{r.staffName}</span>,
              },
              {
                key: "login", label: "LOGIN", sortable: true, hideable: false,
                sortValue: (r) => r.loginTime || "",
                render: (r) => r.loginTime || "--",
              },
              {
                key: "logout", label: "LOGOUT", sortable: true, hideable: false,
                sortValue: (r) => r.logoutTime || "",
                render: (r) => r.logoutTime || "--",
              },
              {
                key: "late", label: "LATE (MIN)", align: "right", sortable: true, hideable: false,
                sortValue: (r) => Math.max(0, Number(r.lateMinutes || 0)),
                total: (r) => Math.max(0, Number(r.lateMinutes || 0)),
                totalFormat: (value) => String(value),
                render: (r) => Math.max(0, Number(r.lateMinutes || 0)),
              },
              {
                key: "early", label: "EARLY LOGOUT (MIN)", align: "right", sortable: true, hideable: false,
                sortValue: (r) => Math.max(0, Number(r.earlyLogoutMinutes || 0)),
                total: (r) => Math.max(0, Number(r.earlyLogoutMinutes || 0)),
                totalFormat: (value) => String(value),
                render: (r) => Math.max(0, Number(r.earlyLogoutMinutes || 0)),
              },
            ]}
          />
        </div>

        <div className="rounded-2xl border border-indigo-100 bg-white/80 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h3 className="font-black text-slate-700">{monthLabel}</h3><div className="flex flex-wrap gap-3 text-xs font-bold"><span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm bg-emerald-200"/> Present</span><span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm bg-rose-200"/> Absent</span><span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm border border-slate-200 bg-white"/> Sunday / Future / Outside range</span></div></div>
          <div className="overflow-hidden rounded-xl border border-indigo-100">
            <div className="grid grid-cols-7 bg-indigo-50 text-center text-xs font-black text-slate-500">{["SUN","MON","TUE","WED","THU","FRI","SAT"].map(x=><div key={x} className="p-2">{x}</div>)}</div>
            <div className="grid grid-cols-7">
              {(() => {
                const d=new Date(`${appliedFrom}T00:00:00`); const first=new Date(d.getFullYear(),d.getMonth(),1); const days=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();
                const cells: React.ReactNode[] = [];
                for(let i=0;i<first.getDay();i++) cells.push(<div key={`e${i}`} className="min-h-10 border-t border-indigo-50 bg-slate-50/50"/>);
                for(let n=1;n<=days;n++){
                  const k=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(n).padStart(2,"0")}`;
                  const dayDate = new Date(`${k}T00:00:00`);
                  const isInRange = k >= appliedFrom && k <= appliedTo;
                  const isFuture = dayDate > new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
                  const isWorkingDay = dayDate.getDay() !== 0;
                  const isPresent = monthlyAttendance.rows.some((r) => r.date === k);
                  const colorClass = !isInRange || isFuture || !isWorkingDay
                    ? "bg-white text-slate-500"
                    : isPresent
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-rose-100 text-rose-700";
                  cells.push(<div key={k} title={isPresent ? "Present" : isInRange && !isFuture && isWorkingDay ? "Absent" : "Not in selected working range"} className={`min-h-10 border-t border-indigo-50 p-2 text-xs font-bold ${colorClass}`}>{n}</div>);
                }
                return cells;
              })()}
            </div>
          </div>
        </div>
        <Section title="Pending Bills / Credit Still Owed">
          <DataTable
            className="report-print-table"
            rows={pendingList}
            rowKey={(x, i) => `${x.customer}-${x.date}-${x.amount}-${i}`}
            storageKey="report-pending-bills"
            minTableWidth={680}
            totalLabel="Total"
            emptyText="No records in this period."
            columns={[
              {
                key: "customer", label: "Customer", sortable: true, hideable: false,
                sortValue: (x) => x.customer,
                render: (x) => <span className="font-bold text-slate-800">{x.customer}</span>,
              },
              {
                key: "phone", label: "Phone", hideable: false,
                render: (x) => x.phone || "-",
              },
              {
                key: "staff", label: "Staff", sortable: true, hideable: false,
                sortValue: (x) => x.staff,
                render: (x) => x.staff,
              },
              {
                key: "date", label: "Bill Date", sortable: true, hideable: false,
                sortValue: (x) => x.date,
                render: (x) => fmtDate(x.date),
              },
              {
                key: "amount", label: "Pending", align: "right", sortable: true, hideable: false,
                sortValue: (x) => x.amount,
                total: (x) => x.amount,
                totalFormat: (value) => money(value),
                render: (x) => money(x.amount),
              },
            ]}
          />
        </Section>

        <Section title="Expenses">
          <DataTable
            className="report-print-table"
            rows={expense.rows}
            rowKey={(_e: any, i: number) => String(i)}
            storageKey="report-expenses"
            minTableWidth={680}
            totalLabel="Total"
            emptyText="No records in this period."
            columns={[
              {
                key: "date", label: "Date", sortable: true, hideable: false,
                sortValue: (e: any) => dateKeyOf(e.date || e.createdAt),
                render: (e: any) => (
                  <span className="font-bold text-slate-800">{fmtDate(dateKeyOf(e.date || e.createdAt))}</span>
                ),
              },
              {
                key: "category", label: "Category", sortable: true, hideable: false,
                sortValue: (e: any) => String(e.category || e.name || "-"),
                render: (e: any) => String(e.category || e.name || "-"),
              },
              {
                key: "amount", label: "Amount", align: "right", sortable: true, hideable: false,
                sortValue: (e: any) => Number(e.amount || 0),
                total: (e: any) => Number(e.amount || 0),
                totalFormat: (value) => money(value),
                render: (e: any) => money(Number(e.amount || 0)),
              },
            ]}
          />
        </Section>

        <Section title="Daily Breakdown">
          <DataTable
            className="report-print-table"
            rows={daily}
            rowKey={([k]) => k}
            storageKey="report-daily-breakdown"
            minTableWidth={680}
            totalLabel="Total"
            emptyText="No records in this period."
            columns={[
              {
                key: "date", label: "Date", sortable: true, hideable: false,
                sortValue: ([k]) => k,
                render: ([k]) => <span className="font-bold text-slate-800">{fmtDate(k)}</span>,
              },
              {
                key: "services", label: "Services", align: "right", sortable: true, hideable: false,
                sortValue: ([, x]) => x.services,
                total: ([, x]) => x.services,
                totalFormat: (value) => String(value),
                render: ([, x]) => x.services,
              },
              {
                key: "dept", label: "Dept Fee", align: "right", sortable: true, hideable: false,
                sortValue: ([, x]) => x.dept,
                total: ([, x]) => x.dept,
                totalFormat: (value) => money(value),
                render: ([, x]) => money(x.dept),
              },
              {
                key: "charge", label: "Service Charge", align: "right", sortable: true, hideable: false,
                sortValue: ([, x]) => x.charge,
                total: ([, x]) => x.charge,
                totalFormat: (value) => money(value),
                render: ([, x]) => money(x.charge),
              },
              {
                key: "upi", label: "UPI", align: "right", sortable: true, hideable: false,
                sortValue: ([, x]) => x.upi,
                total: ([, x]) => x.upi,
                totalFormat: (value) => money(value),
                render: ([, x]) => money(x.upi),
              },
              {
                key: "cash", label: "Cash", align: "right", sortable: true, hideable: false,
                sortValue: ([, x]) => x.cash,
                total: ([, x]) => x.cash,
                totalFormat: (value) => money(value),
                render: ([, x]) => money(x.cash),
              },
            ]}
          />
        </Section>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-violet-100 bg-white/90 p-5 shadow-sm">
      <h3 className="mb-3 flex items-center gap-2 font-black text-slate-800">
        <FileText size={17} className="text-violet-600" /> {title}
      </h3>
      {children}
    </div>
  );
}

