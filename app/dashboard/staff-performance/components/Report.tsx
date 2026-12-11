"use client";

import { useMemo, useState } from "react";
import { CalendarDays, Download, FileText, Search, Users } from "lucide-react";
import { PerformanceRecord } from "../types";
import { normalizeLocalDateKey } from "../utils";
import jsPDF from "jspdf";

interface ReportProps {
  records: PerformanceRecord[];
  attendanceRecords: PerformanceRecord[];
  selectedStaff: string;
}

const dateKey = (value: string) => normalizeLocalDateKey(value);

const money = (n: number) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function StaffPerformanceReport({
  records,
  attendanceRecords,
  selectedStaff,
}: ReportProps) {
  const now = new Date();
  const initialTo = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const initialFrom = new Date(now.getFullYear(), now.getMonth(), 1);
  const toInput = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const [fromDate, setFromDate] = useState(toInput(initialFrom));
  const [toDate, setToDate] = useState(toInput(initialTo));
  const [appliedFrom, setAppliedFrom] = useState(fromDate);
  const [appliedTo, setAppliedTo] = useState(toDate);

  const reportRows = useMemo(() => {
    const start = appliedFrom;
    const end = appliedTo;
    return records.filter((r) => {
      const key = dateKey(r.date || r.timestamp);
      const staff = String(r.staffName || "").trim().toLowerCase();
      const wanted = String(selectedStaff || "All").trim().toLowerCase();
      return key && key >= start && key <= end && (wanted === "all" || staff === wanted);
    });
  }, [records, selectedStaff, appliedFrom, appliedTo]);

  const daily = useMemo(() => {
    const map = new Map<string, { services:number; dept:number; charge:number; upi:number; cash:number }>();
    reportRows.forEach((r) => {
      const key = dateKey(r.date || r.timestamp);
      const x = map.get(key) || { services: 0, dept: 0, charge: 0, upi: 0, cash: 0 };
      x.services += Number(r.totalServices || 0);
      x.dept += Number(r.departmentFee || 0);
      x.charge += Number(r.serviceCharge || 0);
      x.upi += Number(r.gpayUpiAmount || 0);
      x.cash += Number(r.cashAmount || 0);
      map.set(key, x);
    });
    return [...map.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
  }, [reportRows]);

  const totals = useMemo(() => ({
    // Keep Report's service count consistent with Monthly Performance:
    // one PerformanceRecord represents one billed service summary row.
    services: reportRows.reduce((sum, r) => sum + (Number(r.totalServices || 0) > 0 ? Number(r.totalServices) : 1), 0),
    dept: reportRows.reduce((s,r)=>s+Number(r.departmentFee||0),0),
    charge: reportRows.reduce((s,r)=>s+Number(r.serviceCharge||0),0),
    upi: reportRows.reduce((s,r)=>s+Number(r.gpayUpiAmount||0),0),
    cash: reportRows.reduce((s,r)=>s+Number(r.cashAmount||0),0),
    bills: new Set(reportRows.map(r=>String(r.id || `${r.staffName}|${r.date}|${r.customerName}`))).size,
  }), [reportRows]);

  const monthlyAttendance = useMemo(() => {
    const wanted = String(selectedStaff || "All").trim().toLowerCase();
    const rows = attendanceRecords.filter((record) => {
      const key = dateKey(record.date || record.timestamp);
      const staff = String(record.staffName || "").trim().toLowerCase();
      const loginTime = String(record.loginTime || "").trim();
      return Boolean(
        key &&
        key >= appliedFrom &&
        key <= appliedTo &&
        (wanted === "all" || staff === wanted) &&
        loginTime &&
        loginTime !== "--"
      );
    });

    // Count one attendance per staff per local date, preferring the first
    // record for a staff/day to avoid duplicate local/cloud sync rows.
    const unique = new Map<string, PerformanceRecord>();
    rows.forEach((record) => {
      const key = dateKey(record.date || record.timestamp);
      const staff = String(record.staffName || "").trim().toLowerCase();
      const identity = `${staff}|${key}`;
      if (!unique.has(identity)) unique.set(identity, record);
    });
    const dailyRows = [...unique.values()].sort((a, b) =>
      dateKey(a.date || a.timestamp).localeCompare(dateKey(b.date || b.timestamp))
    );
    const lateRows = dailyRows.filter((r) => Number(r.lateMinutes || 0) > 0);
    const earlyRows = dailyRows.filter((r) => Number(r.earlyLogoutMinutes || 0) > 0);
    return {
      rows: dailyRows,
      presentDays: dailyRows.length,
      lateDays: lateRows.length,
      totalLateMinutes: lateRows.reduce((sum, r) => sum + Math.max(0, Number(r.lateMinutes || 0)), 0),
      earlyDays: earlyRows.length,
      totalEarlyMinutes: earlyRows.reduce((sum, r) => sum + Math.max(0, Number(r.earlyLogoutMinutes || 0)), 0),
    };
  }, [attendanceRecords, selectedStaff, appliedFrom, appliedTo]);

  const presentDays = monthlyAttendance.presentDays;

  const workingDays = useMemo(() => {
    const start = new Date(`${appliedFrom}T00:00:00`);
    const end = new Date(`${appliedTo}T00:00:00`);
    let count = 0;
    for (let d = new Date(start); d <= end; d.setDate(d.getDate()+1)) {
      if (d.getDay() !== 0) count++;
    }
    return count;
  }, [appliedFrom, appliedTo]);

  const attendancePercent = workingDays ? Math.round((presentDays / workingDays) * 100) : 0;

  const monthLabel = new Date(`${appliedFrom}T00:00:00`).toLocaleString("en-IN", { month:"long", year:"numeric" });

  const downloadPdf = () => {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 14;
    let y = 18;

    const addPageIfNeeded = (height = 8) => {
      if (y + height > pageHeight - 14) {
        doc.addPage();
        y = 18;
      }
    };

    doc.setFillColor(79, 70, 229);
    doc.rect(0, 0, pageWidth, 13, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.text("Staff Performance Report", margin, 9);
    doc.setFontSize(9);
    doc.text(
      selectedStaff === "All" ? "All Staff Members" : selectedStaff,
      pageWidth - margin,
      9,
      { align: "right" }
    );

    y = 22;
    doc.setTextColor(31, 41, 55);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(
      `Period: ${new Date(`${appliedFrom}T00:00:00`).toLocaleDateString("en-GB")} - ${new Date(`${appliedTo}T00:00:00`).toLocaleDateString("en-GB")}`,
      margin,
      y
    );
    y += 9;

    const summary = [
      ["Total Services", String(totals.services)],
      ["Department Fee", money(totals.dept)],
      ["Service Charge", money(totals.charge)],
      ["UPI / GPAY", money(totals.upi)],
      ["Cash", money(totals.cash)],
      ["Total Bills", String(totals.bills)],
      ["Days Present", String(presentDays)],
      ["Days Absent", String(Math.max(workingDays - presentDays, 0))],
      ["Attendance", `${attendancePercent}%`],
      ["Late Days", String(monthlyAttendance.lateDays)],
      ["Total Late", `${monthlyAttendance.totalLateMinutes} min`],
      ["Early Logout Days", String(monthlyAttendance.earlyDays)],
      ["Total Early", `${monthlyAttendance.totalEarlyMinutes} min`],
    ];

    doc.setFontSize(9);
    const boxW = (pageWidth - margin * 2 - 6) / 2;
    summary.forEach(([label, value], index) => {
      const col = index % 2;
      const row = Math.floor(index / 2);
      const x = margin + col * (boxW + 6);
      const yy = y + row * 14;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(224, 231, 239);
      doc.roundedRect(x, yy - 5, boxW, 11, 2, 2, "FD");
      doc.setTextColor(100, 116, 139);
      doc.setFont("helvetica", "normal");
      doc.text(label, x + 4, yy);
      doc.setTextColor(15, 23, 42);
      doc.setFont("helvetica", "bold");
      doc.text(value, x + boxW - 4, yy, { align: "right" });
    });
    y += 78;

    doc.setTextColor(30, 41, 59);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("Daily Performance Breakdown", margin, y);
    y += 7;

    const columns = [
      { title: "DATE", x: margin, w: 30 },
      { title: "SERVICES", x: margin + 30, w: 22 },
      { title: "DEPT FEE", x: margin + 52, w: 31 },
      { title: "SVC CHARGE", x: margin + 83, w: 31 },
      { title: "UPI", x: margin + 114, w: 30 },
      { title: "CASH", x: margin + 144, w: 38 },
    ];

    const drawHeader = () => {
      doc.setFillColor(238, 242, 255);
      doc.setDrawColor(199, 210, 254);
      doc.rect(margin, y - 5, pageWidth - margin * 2, 8, "FD");
      doc.setTextColor(71, 85, 105);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      columns.forEach((col) => doc.text(col.title, col.x + 2, y));
      y += 8;
    };

    drawHeader();
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "normal");

    daily.forEach(([date, row]) => {
      addPageIfNeeded(9);
      if (y === 18) drawHeader();
      doc.setTextColor(51, 65, 85);
      const values = [
        new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }),
        String(row.services),
        money(row.dept),
        money(row.charge),
        money(row.upi),
        money(row.cash),
      ];
      columns.forEach((col, i) => doc.text(values[i], col.x + 2, y));
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 2, pageWidth - margin, y + 2);
      y += 7;
    });

    addPageIfNeeded(16);
    y += 3;
    doc.setFillColor(238, 242, 255);
    doc.rect(margin, y - 5, pageWidth - margin * 2, 10, "F");
    doc.setTextColor(30, 41, 59);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    const totalValues = [
      "TOTAL",
      String(totals.services),
      money(totals.dept),
      money(totals.charge),
      money(totals.upi),
      money(totals.cash),
    ];
    columns.forEach((col, i) => doc.text(totalValues[i], col.x + 2, y));
    y += 16;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Generated on ${new Date().toLocaleString("en-IN")}`,
      margin,
      pageHeight - 8
    );

    addPageIfNeeded(24);
    y += 4;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(30, 41, 59);
    doc.text("Daily Attendance Details", margin, y);
    y += 7;
    const attendanceCols = [
      { title: "DATE", x: margin, w: 34 },
      { title: "STAFF", x: margin + 34, w: 42 },
      { title: "LOGIN", x: margin + 76, w: 30 },
      { title: "LOGOUT", x: margin + 106, w: 30 },
      { title: "LATE (MIN)", x: margin + 136, w: 22 },
      { title: "EARLY (MIN)", x: margin + 158, w: 24 },
    ];
    const drawAttendanceHeader = () => {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(167, 243, 208);
      doc.rect(margin, y - 5, pageWidth - margin * 2, 8, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(71, 85, 105);
      attendanceCols.forEach((col) => doc.text(col.title, col.x + 1, y));
      y += 8;
    };
    drawAttendanceHeader();
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    monthlyAttendance.rows.forEach((record) => {
      addPageIfNeeded(9);
      if (y === 18) drawAttendanceHeader();
      const key = dateKey(record.date || record.timestamp);
      const values = [
        key ? new Date(`${key}T00:00:00`).toLocaleDateString("en-GB") : "--",
        String(record.staffName || "--").slice(0, 22),
        String(record.loginTime || "--"),
        String(record.logoutTime || "--"),
        String(Math.max(0, Number(record.lateMinutes || 0))),
        String(Math.max(0, Number(record.earlyLogoutMinutes || 0))),
      ];
      doc.setTextColor(51, 65, 85);
      attendanceCols.forEach((col, i) => doc.text(values[i], col.x + 1, y));
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 2, pageWidth - margin, y + 2);
      y += 7;
    });
    if (monthlyAttendance.rows.length === 0) {
      doc.setFontSize(8);
      doc.text("No attendance records found for this period.", margin, y);
    }

    doc.save(`staff-performance-${appliedFrom}-to-${appliedTo}.pdf`);
  };

  return (
    <div className="space-y-4 text-slate-700">
      <style jsx global>{`
        @media print {
          body * { visibility: hidden !important; }
          #staff-performance-report, #staff-performance-report * { visibility: visible !important; }
          #staff-performance-report { position: absolute; left: 0; top: 0; width: 100%; }
        }
      `}</style>

      <div id="staff-performance-report" className="space-y-5">
        <div className="rounded-2xl border border-indigo-100 bg-white/80 p-5">
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex flex-col gap-1 text-xs font-black uppercase tracking-wide text-slate-600">
              <span><CalendarDays className="mr-1 inline h-4 w-4 text-indigo-500" />From Date</span>
              <input type="date" value={fromDate} onChange={e=>setFromDate(e.target.value)} className="h-10 rounded-xl border border-indigo-100 bg-white px-3 text-sm font-semibold outline-none focus:ring-4 focus:ring-indigo-500/10" />
            </label>
            <label className="flex flex-col gap-1 text-xs font-black uppercase tracking-wide text-slate-600">
              <span><CalendarDays className="mr-1 inline h-4 w-4 text-indigo-500" />To Date</span>
              <input type="date" value={toDate} onChange={e=>setToDate(e.target.value)} className="h-10 rounded-xl border border-indigo-100 bg-white px-3 text-sm font-semibold outline-none focus:ring-4 focus:ring-indigo-500/10" />
            </label>
            <button type="button" onClick={()=>{setAppliedFrom(fromDate);setAppliedTo(toDate)}} className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 text-sm font-black text-white shadow-lg shadow-indigo-500/20">
              <Search size={16}/> Fetch Report
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-100 bg-white/90 p-5 shadow-sm">
          <div className="grid gap-5 lg:grid-cols-[270px_repeat(5,minmax(0,1fr))] lg:items-center">
            <div className="border-r border-slate-200 pr-5">
              <div className="flex items-center gap-2 text-lg font-black text-slate-800"><Users size={18} className="text-indigo-500"/> My Performance</div>
              <p className="text-sm text-slate-500">{new Date(`${appliedFrom}T00:00:00`).toLocaleDateString("en-GB")} — {new Date(`${appliedTo}T00:00:00`).toLocaleDateString("en-GB")}</p>
              <div className="mt-1 text-4xl font-black text-slate-900">{totals.services}</div>
              <p className="text-sm text-slate-400">Total Services</p>
            </div>
            <div><p className="text-xs font-black uppercase text-slate-500">Department Fee</p><p className="text-lg font-black">{money(totals.dept)}</p></div>
            <div><p className="text-xs font-black uppercase text-slate-500">Service Charge</p><p className="text-lg font-black">{money(totals.charge)}</p></div>
            <div><p className="text-xs font-black uppercase text-slate-500">UPI / GPAY</p><p className="text-lg font-black">{money(totals.upi)}</p></div>
            <div><p className="text-xs font-black uppercase text-slate-500">Cash</p><p className="text-lg font-black">{money(totals.cash)}</p></div>
            <div><p className="text-xs font-black uppercase text-slate-500">Total Bills</p><p className="text-lg font-black">{totals.bills}</p></div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-indigo-100 bg-white px-4 py-2 font-bold"><span className="text-indigo-600">{totals.bills}</span> Bills</div>
          <div className="rounded-xl border border-indigo-100 bg-white px-4 py-2 font-bold"><span className="text-indigo-600">{presentDays}</span> Days Present</div>
          <div className="rounded-xl border border-amber-100 bg-white px-4 py-2 font-bold"><span className="text-amber-600">{monthlyAttendance.lateDays}</span> Late Days</div>
          <div className="rounded-xl border border-amber-100 bg-white px-4 py-2 font-bold"><span className="text-amber-600">{monthlyAttendance.totalLateMinutes}</span> Late Minutes</div>
          <div className="rounded-xl border border-rose-100 bg-white px-4 py-2 font-bold"><span className="text-rose-600">{monthlyAttendance.earlyDays}</span> Early Logout Days</div>
          <div className="rounded-xl border border-rose-100 bg-white px-4 py-2 font-bold"><span className="text-rose-600">{monthlyAttendance.totalEarlyMinutes}</span> Early Minutes</div>
        </div>

        <button type="button" onClick={downloadPdf} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 py-3 text-sm font-black text-white shadow-lg shadow-indigo-500/20">
          <Download size={16}/> Download My Report PDF
        </button>

        <div className="rounded-2xl border border-indigo-100 bg-white/80 p-5">
          <h3 className="mb-3 flex items-center gap-2 font-black text-slate-700"><CalendarDays size={18} className="text-indigo-500"/> Attendance in Range</h3>
          <div className="grid max-w-xl grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-indigo-100 bg-white p-3 text-center"><b className="block text-2xl text-emerald-500">{presentDays}</b><span className="text-xs font-bold text-slate-500">PRESENT</span></div>
            <div className="rounded-xl border border-indigo-100 bg-white p-3 text-center"><b className="block text-2xl text-indigo-500">{workingDays}</b><span className="text-xs font-bold text-slate-500">WORKING DAYS</span></div>
            <div className="rounded-xl border border-indigo-100 bg-white p-3 text-center"><b className="block text-2xl text-rose-500">{Math.max(workingDays - presentDays, 0)}</b><span className="text-xs font-bold text-slate-500">ABSENT</span></div>
            <div className="rounded-xl border border-indigo-100 bg-white p-3 text-center"><b className="block text-2xl text-indigo-500">{attendancePercent}%</b><span className="text-xs font-bold text-slate-500">ATTENDANCE %</span></div>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-white/80 p-5">
          <h3 className="mb-3 font-black text-slate-700">Daily Attendance Details</h3>
          <div className="overflow-x-auto rounded-xl border border-emerald-100">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-emerald-50"><tr>{["DATE","STAFF","LOGIN","LOGOUT","LATE (MIN)","EARLY LOGOUT (MIN)"].map(h=><th key={h} className="px-3 py-2 text-left text-xs font-black text-slate-500">{h}</th>)}</tr></thead>
              <tbody>
                {monthlyAttendance.rows.map((r, i) => { const k = dateKey(r.date || r.timestamp); return <tr key={r.id || `${r.staffName}-${k}-${i}`} className="border-t border-emerald-50"><td className="px-3 py-2">{k ? new Date(`${k}T00:00:00`).toLocaleDateString("en-GB") : "--"}</td><td className="px-3 py-2 font-semibold">{r.staffName}</td><td className="px-3 py-2">{r.loginTime || "--"}</td><td className="px-3 py-2">{r.logoutTime || "--"}</td><td className="px-3 py-2">{Math.max(0, Number(r.lateMinutes || 0))}</td><td className="px-3 py-2">{Math.max(0, Number(r.earlyLogoutMinutes || 0))}</td></tr>; })}
                {monthlyAttendance.rows.length === 0 && <tr><td colSpan={6} className="px-3 py-5 text-center text-slate-400">No attendance records for this period.</td></tr>}
              </tbody>
            </table>
          </div>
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
                  const isPresent = monthlyAttendance.rows.some((r) => dateKey(r.date || r.timestamp) === k);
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

        <div>
          <h3 className="mb-3 flex items-center gap-2 font-black text-slate-700"><FileText size={18} className="text-indigo-500"/> Daily Performance Breakdown</h3>
          <div className="overflow-x-auto rounded-xl border border-indigo-100">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-indigo-50"><tr>{["DATE","SERVICES","DEPT FEE","SVC CHARGE","UPI","CASH"].map(h=><th key={h} className="px-3 py-2 text-left text-xs font-black text-slate-500">{h}</th>)}</tr></thead>
              <tbody>
                {daily.map(([k,x])=><tr key={k} className="border-t border-indigo-50"><td className="px-3 py-2 font-semibold">{new Date(`${k}T00:00:00`).toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"})}</td><td className="px-3 py-2">{x.services}</td><td className="px-3 py-2">{money(x.dept)}</td><td className="px-3 py-2">{money(x.charge)}</td><td className="px-3 py-2">{money(x.upi)}</td><td className="px-3 py-2">{money(x.cash)}</td></tr>)}
                <tr className="border-t-2 border-indigo-200 bg-indigo-50 font-black"><td className="px-3 py-2">TOTAL</td><td className="px-3 py-2">{totals.services}</td><td className="px-3 py-2">{money(totals.dept)}</td><td className="px-3 py-2">{money(totals.charge)}</td><td className="px-3 py-2">{money(totals.upi)}</td><td className="px-3 py-2">{money(totals.cash)}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
