"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Calendar, Search, ShieldAlert } from "lucide-react";
import { PerformanceRecord } from "../types";
import { supabase } from "@/lib/supabase";
import DataTable from "@/app/components/DataTable";
import {
  finalizeBillingStore, mergeBillingArrays,
} from "@/app/dashboard/lib/billingLedger";
import { gateLocalStoreForEpoch, isAfterEpoch } from "@/app/dashboard/lib/freshStart";

const CENTRAL_STORAGE_ROW_ID = 999999;
const CENTRAL_STORAGE_KEY = "__smart_akshaya_shared_storage__";

type SharedStorage = Record<string, any[]>;

const readLocalArray = (key: string): any[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const mergeSharedArrays = (remote: any[] = [], local: any[] = [], key = ""): any[] =>
  // Remote wins ties; a newer bill rewrite (billVersion) wins either way.
  mergeBillingArrays(remote, local, key, { localWins: false });

const loadCentralSharedStore = async (): Promise<SharedStorage | null> => {
  try {
    const { data, error } = await supabase
      .from("feature_permissions")
      .select("id, permissions")
      .eq("id", CENTRAL_STORAGE_ROW_ID)
      .limit(1);
    if (error) return null;

    const row = Array.isArray(data) ? data[0] : null;
    const payload = row?.permissions as any;
    if (!payload || payload.storageKey !== CENTRAL_STORAGE_KEY) return null;
    return payload.data && typeof payload.data === "object" ? payload.data as SharedStorage : null;
  } catch {
    return null;
  }
};

interface BilledServicesProps {
  records: PerformanceRecord[];
  selectedStaff: string;
  searchQuery: string;
}

interface BilledRow {
  id: string;
  billId: string;
  dateTime: string;
  serviceName: string;
  wallet: string;
  quantity: number;
  departmentFee: number;
  serviceCharge: number;
  totalAmount: number;
  staffName: string;
  customerName: string;
  businessDate?: string;
  /* Performance-record fallback rows carry bill totals, not per-unit fees. */
  feesAreTotals?: boolean;
}

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const parseLocalDateTime = (value: unknown): number => {
  const raw = String(value ?? "").trim();
  if (!raw) return NaN;
  const dateOnly = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (dateOnly) return new Date(Number(dateOnly[3]), Number(dateOnly[2]) - 1, Number(dateOnly[1])).getTime();
  const indian = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})(?:,?\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (indian) {
    let hour = Number(indian[4]);
    const minute = Number(indian[5]);
    const second = Number(indian[6] || 0);
    const meridiem = String(indian[7] || "").toUpperCase();
    if (meridiem === "PM" && hour < 12) hour += 12;
    if (meridiem === "AM" && hour === 12) hour = 0;
    return new Date(Number(indian[3]), Number(indian[2]) - 1, Number(indian[1]), hour, minute, second).getTime();
  }
  const parsed = new Date(raw).getTime();
  return Number.isFinite(parsed) ? parsed : NaN;
};

const localDateKey = (value: unknown) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const indian = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
  if (indian) return `${indian[3]}-${String(Number(indian[2])).padStart(2, "0")}-${String(Number(indian[1])).padStart(2, "0")}`;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
};

const money = (value: number) => `₹${value.toFixed(2)}`;

export default function BilledServices({ records, selectedStaff, searchQuery }: BilledServicesProps) {
  const today = todayKey();
  const [rows, setRows] = useState<BilledRow[]>([]);
  const [integrityReport, setIntegrityReport] = useState<{
    detailedBills: number;
    performanceBills: number;
    duplicatePerformanceBills: number;
    detailedWithoutPerformance: number;
    performanceWithoutDetails: number;
    staffNameConflicts: number;
  } | null>(null);
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [appliedFromDate, setAppliedFromDate] = useState(today);
  const [appliedToDate, setAppliedToDate] = useState(today);
  const [serviceSearch, setServiceSearch] = useState("");
  const [dateError, setDateError] = useState("");

  useEffect(() => {
    let cancelled = false;

    const loadRows = async () => {
      try {
        // Staff Performance can be opened on a different device/browser from
        // Service Entry. Read the same shared Supabase snapshot as Billed Services,
        // then merge local rows without writing or changing the central data.
        const centralStore = await loadCentralSharedStore();
        // Fresh Start gate: pre-clear local rows must not reappear in
        // Staff Performance after Admin cleared accounts centrally.
        const gateKeys = ["serviceEntries", "billedServicesData", "savedBillsList", "smart_akshaya_bills", "performanceRecords", "deletedBillIds", "billingTombstones", "freshStartEpoch"];
        const localStore: SharedStorage = {};
        for (const key of gateKeys) localStore[key] = readLocalArray(key);
        const gate = gateLocalStoreForEpoch(centralStore, localStore);
        const gatedLocal = gate.local as SharedStorage;
        const gatedRows = (key: string) => Array.isArray(gatedLocal[key]) ? gatedLocal[key] : [];
        // One finalized view of every bill store (gated local rows):
        // deleted/tombstoned/superseded rows removed before display.
        const finalizedStore = finalizeBillingStore({
          serviceEntries: mergeSharedArrays(centralStore?.serviceEntries || [], gatedRows("serviceEntries"), "serviceEntries"),
          billedServicesData: mergeSharedArrays(centralStore?.billedServicesData || [], gatedRows("billedServicesData"), "billedServicesData"),
          savedBillsList: mergeSharedArrays(centralStore?.savedBillsList || [], gatedRows("savedBillsList"), "savedBillsList"),
          smart_akshaya_bills: mergeSharedArrays(centralStore?.smart_akshaya_bills || [], gatedRows("smart_akshaya_bills"), "smart_akshaya_bills"),
          performanceRecords: mergeSharedArrays(centralStore?.performanceRecords || [], gatedRows("performanceRecords"), "performanceRecords"),
          deletedBillIds: mergeSharedArrays(centralStore?.deletedBillIds || [], gatedRows("deletedBillIds"), "deletedBillIds"),
          billingTombstones: mergeSharedArrays(centralStore?.billingTombstones || [], gatedRows("billingTombstones"), "billingTombstones"),
        });
        const readSharedArray = (key: string, additionalRows: any[] = []) => {
          const merged = finalizedStore[key] || [];
          const extra = gate.isNewer
            ? additionalRows.filter((row: any) => isAfterEpoch(row, gate.epoch))
            : additionalRows;
          return extra.length
            ? finalizeBillingStore({
                ...finalizedStore,
                [key]: mergeSharedArrays(merged, extra, key),
              })[key] || []
            : merged;
        };

        const serviceEntries = readSharedArray("serviceEntries");
        const billedData = readSharedArray("billedServicesData");
        const savedBills = readSharedArray("savedBillsList");
        const creditBills = readSharedArray("smart_akshaya_bills");
        const performanceData = readSharedArray("performanceRecords", records);
        const source = [
          ...serviceEntries,
          ...billedData,
        ];

      const savedMap = new Map<string, any>();
      (Array.isArray(savedBills) ? savedBills : []).forEach((bill: any) => {
        const id = String(bill?.billId || bill?.id || bill?.billNumber || "").trim();
        if (id) savedMap.set(id, bill);
      });

      // The detailed service row can lack staffName or contain an older name.
      // The bill-level performance/saved-bill record is the authoritative owner.
      const staffByBillId = new Map<string, string>();
      const businessDateByBillId = new Map<string, string>();
      const completedPerformanceBillIds = new Set<string>();
      // Treat saved/credit bill metadata as fallback; current performance records own the bill.
      [...(Array.isArray(creditBills) ? creditBills : []),
        ...(Array.isArray(savedBills) ? savedBills : []),
        ...(Array.isArray(performanceData) ? performanceData : []),
        ...records].forEach((bill: any) => {
        const id = String(bill?.billId || bill?.billID || bill?.invoiceId || bill?.id || bill?.billNumber || "").trim();
        const name = String(bill?.staffName || bill?.staff || "").trim();
        if (id && name) staffByBillId.set(id, name);
        const status = String(bill?.status || "").trim().toLowerCase();
        const total = Number(bill?.totalAmount ?? bill?.total ?? 0) || 0;
        const fee = Number(bill?.departmentFee ?? bill?.deptFee ?? bill?.walletChg ?? 0) || 0;
        const charge = Number(bill?.serviceCharge ?? bill?.srvChg ?? bill?.srvCharge ?? 0) || 0;
        const isPerformanceRecord =
          (Array.isArray(performanceData) ? performanceData : []).includes(bill) ||
          records.includes(bill) ||
          (Array.isArray(creditBills) ? creditBills : []).includes(bill);
        const businessDate = String(bill?.date || "").trim();
        if (id && isPerformanceRecord && businessDate) businessDateByBillId.set(id, businessDate);
        if (id && isPerformanceRecord && (["completed","complete","paid","credit","pending"].includes(status) || total > 0 || fee > 0 || charge > 0)) {
          completedPerformanceBillIds.add(id);
        }
      });

      // Read-only integrity checks: report source gaps without changing stored records.
      const detailedBillIdsForAudit = new Set<string>();
      [...serviceEntries, ...billedData].forEach((item: any) => {
        const id = String(item?.billId || item?.billID || item?.invoiceId || "").trim();
        if (id) detailedBillIdsForAudit.add(id);
      });
      const performanceBillIdList = (Array.isArray(performanceData) ? performanceData : [])
        .map((item: any) => String(item?.billId || item?.billID || item?.invoiceId || "").trim())
        .filter(Boolean);
      const performanceBillIdsForAudit = new Set(performanceBillIdList);
      const seenPerformanceIds = new Set<string>();
      let duplicatePerformanceBills = 0;
      performanceBillIdList.forEach((id) => {
        if (seenPerformanceIds.has(id)) duplicatePerformanceBills += 1;
        seenPerformanceIds.add(id);
      });
      const staffNamesByDetailedBill = new Map<string, Set<string>>();
      [...serviceEntries, ...billedData].forEach((item: any) => {
        const id = String(item?.billId || item?.billID || item?.invoiceId || "").trim();
        const staff = String(item?.staffName || item?.staff || "").trim().replace(/\s+/g, " ").toLowerCase();
        if (!id || !staff) return;
        const names = staffNamesByDetailedBill.get(id) || new Set<string>();
        names.add(staff);
        staffNamesByDetailedBill.set(id, names);
      });
      let staffNameConflicts = 0;
      staffNamesByDetailedBill.forEach((names, id) => {
        const canonical = String(staffByBillId.get(id) || "").trim().replace(/\s+/g, " ").toLowerCase();
        if (canonical && Array.from(names).some((name) => name !== canonical)) staffNameConflicts += 1;
      });
      setIntegrityReport({
        detailedBills: detailedBillIdsForAudit.size,
        performanceBills: performanceBillIdsForAudit.size,
        duplicatePerformanceBills,
        detailedWithoutPerformance: Array.from(detailedBillIdsForAudit).filter((id) => !performanceBillIdsForAudit.has(id)).length,
        performanceWithoutDetails: Array.from(performanceBillIdsForAudit).filter((id) => !detailedBillIdsForAudit.has(id)).length,
        staffNameConflicts,
      });

      const seen = new Set<string>();
      const formatted: BilledRow[] = [];

      source.forEach((item: any, index: number) => {
        if (!item || typeof item !== "object") return;

        const billId = String(item.billId || item.billID || item.invoiceId || item.id || `row-${index}`).trim();
        const serviceName = String(item.serviceName || item.service || item.name || "").trim();
        const saved = savedMap.get(billId);
        const staffName = String(
          staffByBillId.get(billId) || saved?.staffName || saved?.staff ||
          item.staffName || item.staff || "Admin User"
        ).trim();

        const rawStatus = String(saved?.status ?? item.status ?? "").toLowerCase();
        const status = completedPerformanceBillIds.has(billId) &&
          !["completed", "complete", "paid", "credit", "pending"].includes(rawStatus)
          ? "completed"
          : rawStatus;
        const pending = Number(saved?.balance ?? saved?.owedAmount ?? item.pendingAmount ?? item.balance ?? 0);
        // Completed service-entry rows may not carry a status field in older
        // staff sessions. Treat a missing status as a billed row, but still
        // exclude explicitly unbilled/draft/cancelled records.
        const validBill =
          !status ||
          status === "completed" ||
          status === "complete" ||
          status === "paid" ||
          status === "credit" ||
          status === "pending" ||
          pending > 0;
        if (!validBill || !serviceName) return;

        const signature = [
          billId, serviceName.toLowerCase(),
          Number(item.qty ?? item.quantity ?? 1),
          Number(item.totalAmount ?? item.total ?? 0),
          staffName.toLowerCase(),
        ].join("|");
        if (seen.has(signature)) return;
        seen.add(signature);

        formatted.push({
          id: String(item.id || `${billId}-${index}`),
          billId,
          businessDate: businessDateByBillId.get(billId) || undefined,
          dateTime: String(saved?.dateTime || item.dateTime || item.timestamp || item.date || ""),
          serviceName,
          wallet: String(item.wallet || item.defaultWallet || item.walletName || "N/A"),
          quantity: Number(item.qty ?? item.quantity ?? 1) || 1,
          departmentFee: Number(item.walletChg ?? item.deptChg ?? item.deptFee ?? item.departmentFee ?? 0) || 0,
          serviceCharge: Number(item.srvChg ?? item.srvCharge ?? item.serviceCharge ?? 0) || 0,
          totalAmount: Number(item.totalAmount ?? item.total ?? 0) || 0,
          staffName,
          customerName: String(saved?.customerName || item.customerName || item.name || "Walk-in Customer"),
        });
      });

      // Some versions save the completed bill and its item list only in
      // smart_akshaya_bills. Expand those items so today's services are not missed.
      const detailedBillIds = new Set(formatted.map((row) => row.billId));
      (Array.isArray(creditBills) ? creditBills : []).forEach((bill: any, billIndex: number) => {
        const billId = String(bill?.billId || bill?.id || bill?.billNumber || "").trim();
        if (!billId || detailedBillIds.has(billId) || !Array.isArray(bill?.items)) return;
        bill.items.forEach((item: any, itemIndex: number) => {
          const serviceName = String(item?.name || item?.serviceName || item?.service || "").trim();
          if (!serviceName) return;
          formatted.push({
            id: String(item?.id || `${billId}-credit-${itemIndex}`),
            billId,
            businessDate: businessDateByBillId.get(billId) || String(bill?.date || "").trim() || undefined,
            dateTime: String(bill?.date || bill?.dateTime || bill?.createdAt || ""),
            serviceName,
            wallet: String(item?.wallet || item?.defaultWallet || "N/A"),
            quantity: Number(item?.qty ?? item?.quantity ?? 1) || 1,
            departmentFee: Number(item?.walletChg ?? item?.deptChg ?? item?.deptFee ?? 0) || 0,
            serviceCharge: Number(item?.srvChg ?? item?.srvCharge ?? item?.serviceCharge ?? 0) || 0,
            totalAmount: Number(item?.totalAmount ?? item?.total ?? ((Number(item?.walletChg ?? item?.deptChg ?? item?.deptFee ?? 0) + Number(item?.srvChg ?? item?.srvCharge ?? item?.serviceCharge ?? 0)) * Number(item?.qty ?? item?.quantity ?? 1))) || 0,
            staffName: String(staffByBillId.get(billId) || bill?.staffName || item?.staffName || "Admin User").trim(),
            customerName: String(bill?.customerName || item?.customerName || "Walk-in Customer"),
          });
        });
        detailedBillIds.add(billId);
      });

      // Performance records are written when a bill is completed. Always merge
      // them as a fallback for bills that do not have detailed item rows.
      const performanceSource = [
        ...(Array.isArray(performanceData) ? performanceData : []),
        ...records,
      ];
      performanceSource.forEach((record: any, index: number) => {
        const billId = String(record?.billId || record?.id || `performance-${index}`).trim();
        if (!billId || detailedBillIds.has(billId)) return;
        const dateTime = String(record?.date || record?.timestamp || "");
        formatted.push({
          id: String(record?.id || billId),
          billId,
          businessDate: String(record?.date || "").trim() || undefined,
          // Prefer the local date field over UTC timestamp to avoid shifting
          // late-evening India bills into the previous/next day.
          dateTime,
          serviceName: String(record?.serviceName || (Number(record?.totalServices || 0) > 1 ? `${record.totalServices} billed services` : "Billed service")),
          wallet: String(record?.wallet || "N/A"),
          quantity: Number(record?.totalServices || record?.quantity || 1),
          departmentFee: Number(record?.departmentFee || 0),
          serviceCharge: Number(record?.serviceCharge || 0),
          totalAmount: Number(record?.totalAmount || 0),
          staffName: String(record?.staffName || record?.staff || "Admin User").trim(),
          customerName: String(record?.customerName || "Walk-in Customer"),
          feesAreTotals: true,
        });
        detailedBillIds.add(billId);
      });

      // De-duplicate identical rows from overlapping storage keys.
      const uniqueRows = new Map<string, BilledRow>();
      formatted.forEach((row) => {
        const key = [row.billId, row.serviceName.toLowerCase(), row.quantity, row.totalAmount, row.staffName.toLowerCase()].join("|");
        if (!uniqueRows.has(key)) uniqueRows.set(key, row);
      });

        if (!cancelled) setRows(Array.from(uniqueRows.values()));
      } catch (error) {
        console.error("Failed to load Staff Performance billed services:", error);
        if (!cancelled) setRows([]);
      }
    };

    void loadRows();
    return () => {
      cancelled = true;
    };
  }, [records]);

  const handleSearch = () => {
    setDateError("");
    if (fromDate && toDate && fromDate > toDate) {
      setDateError("From Date cannot be after To Date.");
      return;
    }
    setAppliedFromDate(fromDate);
    setAppliedToDate(toDate);
  };

  const filteredRows = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    const parentQ = searchQuery.trim().toLowerCase();

    return rows.filter((row) => {
      const date = localDateKey(row.businessDate || row.dateTime);
      const normalizedRowStaff = row.staffName.trim().replace(/\s+/g, " ").toLowerCase();
      const normalizedSelectedStaff = selectedStaff.trim().replace(/\s+/g, " ").toLowerCase();
      const staffMatch = selectedStaff === "All" || normalizedRowStaff === normalizedSelectedStaff;
      const fromMatch = !appliedFromDate || date >= appliedFromDate;
      const toMatch = !appliedToDate || date <= appliedToDate;
      const searchMatch =
        !q ||
        row.serviceName.toLowerCase().includes(q) ||
        row.billId.toLowerCase().includes(q) ||
        row.customerName.toLowerCase().includes(q);

      const parentMatch =
        !parentQ ||
        row.customerName.toLowerCase().includes(parentQ) ||
        row.staffName.toLowerCase().includes(parentQ);

      return staffMatch && fromMatch && toMatch && searchMatch && parentMatch;
    }).sort((a, b) => {
      const aTime = parseLocalDateTime(a.dateTime);
      const bTime = parseLocalDateTime(b.dateTime);
      if (!Number.isFinite(aTime) && !Number.isFinite(bTime)) return 0;
      if (!Number.isFinite(aTime)) return 1;
      if (!Number.isFinite(bTime)) return -1;
      return bTime - aTime;
    });
  }, [rows, selectedStaff, searchQuery, serviceSearch, appliedFromDate, appliedToDate]);

  // The fee columns display per-unit charges beside Quantity. Summary totals
  // must multiply each unit charge by quantity so they reconcile with line totals.
  const totalDepartmentFee = filteredRows.reduce(
    (sum, row) => sum + (row.feesAreTotals ? row.departmentFee : row.departmentFee * row.quantity), 0);
  const totalServiceCharge = filteredRows.reduce(
    (sum, row) => sum + (row.feesAreTotals ? row.serviceCharge : row.serviceCharge * row.quantity), 0);
  const grandTotal = filteredRows.reduce((sum, row) => sum + row.totalAmount, 0);

  return (
    <div className="space-y-4">
      <div className="h-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">From Date</label>
            <div className="relative">
              <input type="date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); setDateError(""); }} className="h-10 min-w-[170px] rounded-xl border border-slate-200 bg-slate-50 px-3 pr-9 text-sm font-medium text-slate-700 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
              <Calendar size={15} className="pointer-events-none absolute right-3 top-3 text-slate-400" />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">To Date</label>
            <div className="relative">
              <input type="date" value={toDate} onChange={(e) => { setToDate(e.target.value); setDateError(""); }} className="h-10 min-w-[170px] rounded-xl border border-slate-200 bg-slate-50 px-3 pr-9 text-sm font-medium text-slate-700 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
              <Calendar size={15} className="pointer-events-none absolute right-3 top-3 text-slate-400" />
            </div>
          </div>

          <div className="flex min-w-[230px] flex-1 flex-col gap-1.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Search</label>
            <input value={serviceSearch} onChange={(e) => setServiceSearch(e.target.value)} placeholder="Search service / bill / customer" className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100" />
          </div>

          <button type="button" onClick={handleSearch} className="h-10 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.98]">
            <Search size={16} /> Search
          </button>
        </div>
        {dateError && <p className="mt-2 text-xs font-semibold text-red-500">{dateError}</p>}
        <p className="mt-2 text-[11px] text-slate-400">Default view: Today. Change the dates only when you need older records.</p>
      </div>

      {integrityReport && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Billing data integrity report">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-slate-800">Billing Data Health</h3>
              <p className="mt-1 text-xs text-slate-500">Read-only source comparison. No records are changed or deleted.</p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">Diagnostic only</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] text-slate-500">Detailed bills</p><p className="text-lg font-black text-slate-800">{integrityReport.detailedBills}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] text-slate-500">Performance summaries</p><p className="text-lg font-black text-slate-800">{integrityReport.performanceBills}</p></div>
            <div className="rounded-xl bg-amber-50 p-3"><p className="text-[11px] text-amber-700">Duplicate summary IDs</p><p className="text-lg font-black text-amber-800">{integrityReport.duplicatePerformanceBills}</p></div>
            <div className="rounded-xl bg-amber-50 p-3"><p className="text-[11px] text-amber-700">Detailed bills without summary</p><p className="text-lg font-black text-amber-800">{integrityReport.detailedWithoutPerformance}</p></div>
            <div className="rounded-xl bg-amber-50 p-3"><p className="text-[11px] text-amber-700">Summary without detail rows</p><p className="text-lg font-black text-amber-800">{integrityReport.performanceWithoutDetails}</p></div>
            <div className="rounded-xl bg-amber-50 p-3"><p className="text-[11px] text-amber-700">Staff name conflicts</p><p className="text-lg font-black text-amber-800">{integrityReport.staffNameConflicts}</p></div>
          </div>
          <p className="mt-3 text-[11px] leading-5 text-slate-500">A non-zero gap can be a legacy record or a real mismatch. Review it before making any correction; this report never auto-edits existing data.</p>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="h-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Items</p>
          <p className="mt-1 text-xl font-black text-slate-800">{filteredRows.length}</p>
        </div>
        <div className="h-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Dept. Fee</p>
          <p className="mt-1 text-xl font-black text-slate-800">{money(totalDepartmentFee)}</p>
        </div>
        <div className="h-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Service Charge</p>
          <p className="mt-1 text-xl font-black text-slate-800">{money(totalServiceCharge)}</p>
        </div>
        <div className="h-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Grand Total</p>
          <p className="mt-1 text-xl font-black text-indigo-600">{money(grandTotal)}</p>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center shadow-sm">
          <ShieldAlert size={40} className="mx-auto mb-2 text-slate-300" />
          <p className="text-sm font-semibold text-slate-500">No billed service records found for today.</p>
          <p className="mt-1 text-xs text-slate-400">Choose another date and press Search to view older records.</p>
        </div>
      ) : (
        <DataTable
          rows={filteredRows}
          rowKey={(row, index) => row.id + "-" + index}
          storageKey="staff-performance-billed-services"
          pageSize={30}
          minTableWidth={980}
          totalLabel="Total"
          emptyText="No billed service records found for today."
          groupOptions={[
            { key: "staff", label: "Staff", value: (row) => row.staffName || "Admin User" },
            { key: "wallet", label: "Wallet", value: (row) => row.wallet },
            {
              key: "date", label: "Date",
              value: (row) => {
                const displayDate = row.businessDate || row.dateTime;
                const parsed = parseLocalDateTime(displayDate);
                return Number.isNaN(parsed) ? displayDate || "-" : new Date(parsed).toLocaleDateString("en-GB");
              },
            },
          ]}
          columns={[
            {
              key: "index", label: "#", group: "Service Details", align: "center", hideable: false,
              render: (_row, index) => <span className="text-xs text-slate-400">{index + 1}</span>,
            },
            {
              key: "date", label: "Date", group: "Service Details", sortable: true,
              sortValue: (row) => {
                const t = parseLocalDateTime(row.businessDate || row.dateTime);
                return Number.isNaN(t) ? 0 : t;
              },
              render: (row) => {
                const displayDate = row.businessDate || row.dateTime;
                const parsed = parseLocalDateTime(displayDate);
                return (
                  <span className="whitespace-nowrap text-xs font-medium text-slate-600">
                    {Number.isNaN(parsed) ? displayDate || "-" : new Date(parsed).toLocaleDateString("en-GB")}
                  </span>
                );
              },
            },
            {
              key: "service", label: "Service", group: "Service Details", sortable: true,
              sortValue: (row) => row.serviceName,
              render: (row) => <span className="font-semibold text-slate-800">{row.serviceName}</span>,
            },
            {
              key: "wallet", label: "Wallet", group: "Service Details", sortable: true,
              sortValue: (row) => row.wallet,
              render: (row) => (
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{row.wallet}</span>
              ),
            },
            {
              key: "quantity", label: "Qty", group: "Service Details", align: "right", sortable: true,
              sortValue: (row) => row.quantity,
              total: (row) => row.quantity,
              totalFormat: (value) => value.toFixed(2),
              render: (row) => <span className="font-medium">{row.quantity.toFixed(2)}</span>,
            },
            {
              // Displayed fee is per-unit; the footer total keeps the existing
              // rule (unit fee x quantity, unless the row already carries totals)
              // so it still reconciles with the summary cards above.
              key: "departmentFee", label: "Dept. Fee", group: "Amounts ₹", align: "right", sortable: true,
              sortValue: (row) => row.departmentFee,
              total: (row) => (row.feesAreTotals ? row.departmentFee : row.departmentFee * row.quantity),
              totalFormat: (value) => money(value),
              render: (row) => <span className="font-semibold text-amber-600">{money(row.departmentFee)}</span>,
            },
            {
              key: "serviceCharge", label: "Svc Charge", group: "Amounts ₹", align: "right", sortable: true,
              sortValue: (row) => row.serviceCharge,
              total: (row) => (row.feesAreTotals ? row.serviceCharge : row.serviceCharge * row.quantity),
              totalFormat: (value) => money(value),
              render: (row) => <span className="font-semibold text-emerald-600">{money(row.serviceCharge)}</span>,
            },
            {
              key: "total", label: "Total", group: "Amounts ₹", align: "right", sortable: true,
              sortValue: (row) => row.totalAmount,
              total: (row) => row.totalAmount,
              totalFormat: (value) => money(value),
              render: (row) => <span className="font-black text-slate-900">{money(row.totalAmount)}</span>,
            },
          ]}
        />
      )}
    </div>
  );
}