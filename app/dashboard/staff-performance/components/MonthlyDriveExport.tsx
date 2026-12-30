"use client";

import { useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "@/lib/supabase";
import type { Holiday, PerformanceRecord, PendingBill, SalaryHistory } from "../types";
import { dedupeByBillId } from "@/app/dashboard/lib/billingLedger";
import {
  attendanceDays,
  attendanceSummaries,
  creditOutstanding,
  dateKeyOf,
  expensesInRange,
  normStaff,
  recordInRange,
  salaryFor,
  staffTotals,
} from "../reporting";

type Props = {
  records: PerformanceRecord[];
  pendingBills: PendingBill[];
  salaryHistory: SalaryHistory[];
  attendanceLogs: any[];
  holidays?: Holiday[];
  staffList?: string[];
  month: number;
  year: number;
};

function readLocalArray(key: string): any[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

const round2 = (n: number) => Math.round(Number(n || 0) * 100) / 100;

export default function MonthlyDriveExport({
  records,
  pendingBills,
  salaryHistory,
  attendanceLogs,
  holidays = [],
  staffList = [],
  month,
  year,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;
  const from = `${monthKey}-01`;
  const to = `${monthKey}-${String(new Date(year, month + 1, 0).getDate()).padStart(2, "0")}`;
  const monthLabel = new Date(year, month, 1).toLocaleString("en-IN", { month: "long", year: "numeric" });

  async function buildWorkbook(): Promise<{ workbook: XLSX.WorkBook; fileName: string }> {
    // Salary map: local fallback, then Supabase staff table (authoritative).
    const salaryMap = new Map<string, number>();
    for (const key of ["staff_members", "users", "akshaya_staffs", "smart_akshaya_staff"]) {
      for (const row of readLocalArray(key)) {
        const name = row?.name || row?.staffName || row?.username;
        if (name && Number(row?.salary || 0) > 0) salaryMap.set(normStaff(name), Number(row.salary));
      }
    }
    try {
      const { data, error } = await Promise.race([
        supabase.from("staff").select("name, salary"),
        new Promise<any>((resolve) => setTimeout(() => resolve({ data: null, error: new Error("timeout") }), 4000)),
      ]);
      if (!error) for (const row of data ?? []) if (row?.name) salaryMap.set(normStaff(row.name), Number(row.salary || 0));
    } catch {}

    const staffNames = staffList.filter((n) => n !== "All");
    const performance = dedupeByBillId(records as any[]).filter((r) => recordInRange(r, from, to));
    const perStaff = staffTotals(records as any[], from, to);
    const attendance = attendanceSummaries(attendanceLogs, from, to, holidays, staffNames);
    const attDays = attendanceDays(attendanceLogs, from, to, holidays);
    const creditBills = readLocalArray("smart_akshaya_bills");
    const credit = creditOutstanding(creditBills, from, to);
    const expense = expensesInRange(readLocalArray("expensesData"), from, to);
    // serviceEntries is one row PER ITEM (same billId repeats) — deduping
    // by billId here dropped every item after the first from the export.
    const billed = readLocalArray("serviceEntries").filter((r) =>
      recordInRange(r, from, to)
    );
    const transactions = readLocalArray("walletTransactions").filter((r) => recordInRange(r, from, to));
    const salaryPaid = (salaryHistory || []).filter((h) => recordInRange({ date: h.paymentDate }, from, to));

    const salaryRows = Array.from(
      new Set([...staffNames, ...perStaff.map((x) => x.staffName)])
    )
      .map((name) => {
        const totals = perStaff.find((x) => normStaff(x.staffName) === normStaff(name));
        const basic = salaryMap.get(normStaff(name)) || 0;
        const calc = salaryFor(totals?.serviceCharge || 0, basic);
        const paid = salaryPaid
          .filter((h) => normStaff(h.staffName) === normStaff(name))
          .reduce((s, h) => s + Number(h.amount || 0), 0);
        return { name, serviceCharge: totals?.serviceCharge || 0, ...calc, paid };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const workbook = XLSX.utils.book_new();
    const addSheet = (name: string, rows: Record<string, unknown>[]) => {
      const safe = rows.length ? rows : [{ Note: `No ${name} records for ${monthLabel}` }];
      const sheet = XLSX.utils.json_to_sheet(safe);
      sheet["!cols"] = Object.keys(safe[0]).map((k) => ({ wch: Math.min(42, Math.max(13, k.length + 4)) }));
      XLSX.utils.book_append_sheet(workbook, sheet, name.slice(0, 31));
    };

    addSheet("Summary", [
      { Item: "Month", Value: monthLabel },
      { Item: "Total Services", Value: perStaff.reduce((s, x) => s + x.services, 0) },
      { Item: "Total Bills", Value: perStaff.reduce((s, x) => s + x.bills, 0) },
      { Item: "Department Fee", Value: round2(perStaff.reduce((s, x) => s + x.deptFee, 0)) },
      { Item: "Service Charge", Value: round2(perStaff.reduce((s, x) => s + x.serviceCharge, 0)) },
      { Item: "Cash Received", Value: round2(perStaff.reduce((s, x) => s + x.cash, 0)) },
      { Item: "UPI / GPay Received", Value: round2(perStaff.reduce((s, x) => s + x.upi, 0)) },
      { Item: "Credit Pending (month bills, still owed)", Value: round2(credit.periodAmount) },
      { Item: "Credit Pending Bills (month)", Value: credit.periodCount },
      { Item: "Total Credit Pending (all time)", Value: round2(credit.totalAmount) },
      { Item: "Expenses", Value: round2(expense.total) },
      { Item: "Final Salary Total (all staff)", Value: round2(salaryRows.reduce((s, x) => s + x.final, 0)) },
      { Item: "Note", Value: "Credit = still-owed amount; settled bills drop out. Bonus = 5% of total service charge (petty included)." },
    ]);

    addSheet(
      "Staff Summary",
      perStaff.map((x) => {
        const att = attendance.find((a) => normStaff(a.staffName) === normStaff(x.staffName));
        const sal = salaryRows.find((a) => normStaff(a.name) === normStaff(x.staffName));
        const cred = credit.byStaff.find((a) => normStaff(a.staffName) === normStaff(x.staffName));
        return {
          Staff: x.staffName,
          Services: x.services,
          Bills: x.bills,
          "Dept Fee": round2(x.deptFee),
          "Service Charge": round2(x.serviceCharge),
          Cash: round2(x.cash),
          "UPI/GPay": round2(x.upi),
          "Credit Pending": round2(cred?.amount || 0),
          "Present Days": att?.presentWorkingDays ?? 0,
          "Working Days": att?.workingDays ?? 0,
          "Absent Days": att?.absentDays ?? 0,
          "Attendance %": att?.attendancePercent ?? 0,
          "Late Days": att?.lateDays ?? 0,
          "Total Late (min)": att?.totalLateMinutes ?? 0,
          "Basic Salary": round2(sal?.basic || 0),
          "Bonus (5%)": round2(sal?.bonus || 0),
          "Final Salary": round2(sal?.final || 0),
        };
      })
    );

    addSheet(
      "Attendance Summary",
      attendance.map((x) => ({
        Staff: x.staffName,
        "Present Days": x.presentWorkingDays,
        "Working Days": x.workingDays,
        "Absent Days": x.absentDays,
        "Attendance %": x.attendancePercent,
        "Late Days": x.lateDays,
        "Total Late (min)": x.totalLateMinutes,
      }))
    );

    addSheet(
      "Attendance Daily",
      attDays.map((x) => ({
        Date: x.date,
        Staff: x.staffName,
        "Login Time": x.loginTime,
        "Late (min)": x.lateMinutes,
        "Working Day": x.workingDay ? "Yes" : "Sunday/Holiday",
      }))
    );

    addSheet(
      "Salary Summary",
      salaryRows.map((x) => ({
        Staff: x.name,
        "Service Charge": round2(x.serviceCharge),
        "Basic Salary": round2(x.basic),
        "Bonus (5%)": round2(x.bonus),
        "Final Salary": round2(x.final),
        "Paid (history)": round2(x.paid),
      }))
    );

    addSheet(
      "Salary History",
      salaryPaid.map((h) => ({
        Staff: h.staffName,
        "Payment Date": dateKeyOf(h.paymentDate),
        Amount: round2(Number(h.amount || 0)),
        Method: h.paymentMethod || "",
        Notes: h.notes || "",
      }))
    );

    addSheet(
      "Billed Services",
      billed.map((r: any) => ({
        Date: dateKeyOf(r.dateTime || r.date || r.createdAt),
        "Bill ID": r.billId || r.id || "",
        Customer: r.customerName || "",
        Phone: r.customerPhone || r.phone || "",
        Service: r.serviceName || r.service || "",
        Qty: Number(r.quantity ?? r.qty ?? 1),
        Wallet: r.wallet || "",
        "Dept Fee": round2(Number(r.walletChg ?? r.deptFee ?? 0) * Number(r.quantity ?? r.qty ?? 1)),
        "Service Charge": round2(Number(r.srvChg ?? r.serviceCharge ?? 0) * Number(r.quantity ?? r.qty ?? 1)),
        Total: round2(Number(r.totalAmount || 0)),
        Received: round2(Number(r.receivedAmount || 0)),
        Cash: round2(Number(r.cashReceived || 0)),
        GPay: round2(Number(r.gpayAmount || 0)),
        Pending: round2(Number(r.pendingAmount || 0)),
        Staff: r.staffName || r.staff || "",
        Status: r.status || "",
      }))
    );

    const pendingRows = [
      ...credit.allRows.map((x) => ({
        Customer: x.bill.customerName || "Customer",
        Phone: x.bill.mobileNumber || x.bill.customerPhone || "",
        Staff: x.staffName,
        "Bill Date": x.date,
        "Bill ID": x.bill.billId || x.bill.id || "",
        "Total Amount": round2(Number(x.bill.totalAmount || 0)),
        "Paid Amount": round2(Number(x.bill.paidAmount || 0)),
        "Pending (Owed)": round2(x.owed),
      })),
      ...(pendingBills || [])
        .filter((b) => Number(b.totalAmount || 0) > 0)
        .map((b) => ({
          Customer: b.customerName || "Customer",
          Phone: b.phone || "",
          Staff: b.staffName || "",
          "Bill Date": dateKeyOf(b.timestamp),
          "Bill ID": b.id || "",
          "Total Amount": round2(Number(b.totalAmount || 0)),
          "Paid Amount": 0,
          "Pending (Owed)": round2(Number(b.totalAmount || 0)),
        })),
    ];
    addSheet("Pending Bills", pendingRows);

    addSheet(
      "Credit (Month Bills)",
      credit.rows.map((x) => ({
        Customer: x.bill.customerName || "Customer",
        Phone: x.bill.mobileNumber || x.bill.customerPhone || "",
        Staff: x.staffName,
        "Bill Date": x.date,
        "Pending (Owed)": round2(x.owed),
      }))
    );

    addSheet(
      "Expenses",
      expense.rows.map((e: any) => ({
        Date: dateKeyOf(e.date || e.createdAt),
        Category: e.category || e.name || "",
        Amount: round2(Number(e.amount || 0)),
        Wallet: e.wallet || e.walletName || "",
        Note: e.note || e.notes || e.description || "",
      }))
    );

    addSheet(
      "Transactions",
      transactions.map((t: any) => ({
        Date: dateKeyOf(t.date || t.createdAt || t.timestamp),
        Wallet: t.wallet || t.walletName || "",
        Type: t.type || t.direction || "",
        Amount: round2(Number(t.amount || 0)),
        Description: t.description || t.note || t.label || "",
        "Bill ID": t.billId || "",
        Staff: t.staffName || t.staff || "",
      }))
    );

    addSheet(
      "Performance Records",
      performance.map((r: any) => ({
        Date: dateKeyOf(r.date || r.timestamp),
        Staff: r.staffName || "",
        Customer: r.customerName || "",
        Services: Number(r.totalServices || 0),
        "Dept Fee": round2(Number(r.departmentFee || 0)),
        "Service Charge": round2(Number(r.serviceCharge || 0)),
        "Total Amount": round2(Number(r.totalAmount || 0)),
        Cash: round2(Number(r.cashAmount || 0)),
        "UPI/GPay": round2(Number(r.gpayUpiAmount || 0)),
        "Bill ID": r.billId || r.id || "",
      }))
    );

    return { workbook, fileName: `Akshaya-Pookiparamb-Staff-Full-Report-${monthKey}.xlsx` };
  }

  async function downloadExcel() {
    setBusy(true);
    setMessage("");
    try {
      const { workbook, fileName } = await buildWorkbook();
      XLSX.writeFile(workbook, fileName);
      setMessage(`Excel download ചെയ്തു: ${fileName} (${monthLabel} full report)`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not build the monthly Excel report.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadToDrive() {
    setBusy(true);
    setMessage("");
    try {
      const { workbook, fileName } = await buildWorkbook();
      const workbookBytes = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
      const file = new File([workbookBytes], fileName, {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const form = new FormData();
      form.append("file", file);
      form.append("month", monthKey);
      const response = await fetch("/api/google-drive/staff-report-upload", {
        method: "POST",
        body: form,
        credentials: "same-origin",
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401 && result.authorizeUrl) {
          setMessage("Google Drive connect ചെയ്യുന്നു; connect പൂർത്തിയാക്കിയ ശേഷം വീണ്ടും ശ്രമിക്കുക.");
          window.location.href = `${result.authorizeUrl}?returnTo=${encodeURIComponent("/dashboard/staff-performance")}`;
          return;
        }
        throw new Error(result.details || result.error || "Upload failed");
      }
      setMessage(`Google Drive-ലേക്ക് upload വിജയിച്ചു: ${result.file?.name || file.name}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not upload the monthly report.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={downloadExcel}
          disabled={busy}
          className="rounded-2xl border border-emerald-300 bg-white px-4 py-3 text-sm font-bold text-emerald-700 shadow-sm transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? "Preparing Excel…" : `Download Monthly Excel (${monthLabel})`}
        </button>
        <button
          type="button"
          onClick={uploadToDrive}
          disabled={busy}
          className="rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? "Preparing Excel…" : "Export Monthly Excel → Google Drive"}
        </button>
      </div>
      <p className="text-xs font-medium text-slate-500">
        Full report: Summary, Staff Summary, Attendance + Late, Salary/Bonus, Billed Services,
        Pending Bills, Credit, Expenses, Transactions.
      </p>
      {message ? <p role="status" className="max-w-xl text-xs font-medium text-slate-600">{message}</p> : null}
    </div>
  );
}
