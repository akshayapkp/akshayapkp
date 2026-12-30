"use client";

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { deleteBillEverywhere } from '@/app/dashboard/lib/billingLedger';
import { ensureBillNumbersInStorage } from '@/app/dashboard/lib/billNumber';
import {
  Search, Download, ChevronDown, ChevronUp, ChevronLeft, ChevronRight,
  Pencil, Trash2, Calendar, RefreshCw, Phone, Printer, Lock, ReceiptText,
  Wallet, BadgeIndianRupee, HandCoins, CircleAlert
} from "lucide-react";
import { showPopup, confirmPopup } from "@/lib/components/AppPopup";
import {
  billTotals, summarizeBills, windowState, paginate, buildBillPrintHtml,
  itemDeptFee, itemServiceFee, itemLineTotal, itemQty, PAGE_SIZE,
} from './invoiceLogic';

const CENTRAL_STORAGE_ROW_ID = 999999;
const CENTRAL_STORAGE_VERSION = 1;
const CENTRAL_STORAGE_KEY = "__smart_akshaya_shared_storage__";
const SHARED_STORAGE_KEYS = [
  "managedServices",
  "managedWallets",
  "walletTransactions",
  "managedCustomers",
  "savedBillsList",
  "serviceEntries",
  "smart_akshaya_bills",
  "performanceRecords",
  "billedServicesData",
  "deletedBillIds",
  "billNumberRegistry",
] as const;

type SharedStorageKey = (typeof SHARED_STORAGE_KEYS)[number];
type SharedStorage = Partial<Record<SharedStorageKey, any[]>>;

const readSharedArray = (key: SharedStorageKey): any[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const sharedIdentity = (item: any, key: SharedStorageKey) => {
  const id = item?.id ?? item?.billId ?? item?.staffId;
  if (id !== undefined && id !== null && String(id).trim()) return `id:${String(id)}`;
  if (key === 'managedCustomers') {
    return `customer:${String(item?.mobile ?? '').trim()}:${String(item?.name ?? '').trim().toLowerCase()}`;
  }
  if (key === 'managedServices') {
    return `service:${String(item?.name ?? '').trim().toLowerCase()}`;
  }
  return `value:${JSON.stringify(item)}`;
};

const mergeSharedArraysForRead = (remote: any[] = [], local: any[] = [], key: SharedStorageKey) => {
  const merged = new Map<string, any>();
  remote.forEach((item) => {
    if (item && typeof item === 'object') merged.set(sharedIdentity(item, key), item);
  });
  local.forEach((item) => {
    if (item && typeof item === 'object') {
      const identity = sharedIdentity(item, key);
      if (!merged.has(identity)) merged.set(identity, item);
    }
  });
  return Array.from(merged.values());
};

const loadCentralSharedStoreForBilledServices = async (): Promise<SharedStorage | null> => {
  try {
    // Supabase is only the shared-sync layer. Billed Services must continue
    // working from localStorage when the central row is unavailable, blocked
    // by RLS, or temporarily unreachable.
    const { data, error } = await supabase
      .from('feature_permissions')
      .select('id, permissions')
      .eq('id', CENTRAL_STORAGE_ROW_ID)
      .limit(1);

    if (error) {
      console.warn('Billed Services central storage is unavailable; using local data.');
      return null;
    }

    const row = Array.isArray(data) && data.length > 0 ? data[0] : null;
    if (!row) return null;

    const payload = row.permissions as any;
    if (!payload || typeof payload !== 'object') return null;
    if (payload.storageKey && payload.storageKey !== CENTRAL_STORAGE_KEY) return null;

    const remoteStore = payload.data as SharedStorage | undefined;
    return remoteStore && typeof remoteStore === 'object' ? remoteStore : null;
  } catch {
    // Never let central-storage failure break the Billed Services page.
    return null;
  }
};

const saveCentralSharedStoreForBilledServices = async (store: SharedStorage): Promise<boolean> => {
  try {
    const payload = {
      storageKey: CENTRAL_STORAGE_KEY,
      version: CENTRAL_STORAGE_VERSION,
      data: store,
    };

    // Prefer updating the existing central row.
    const { error: updateError } = await supabase
      .from('feature_permissions')
      .update({
        permissions: payload,
        updated_at: new Date().toISOString(),
      })
      .eq('id', CENTRAL_STORAGE_ROW_ID);

    if (!updateError) return true;

    // If the row does not exist, try creating it. Any RLS/network failure is
    // intentionally silent because localStorage remains the safe fallback.
    const { error: insertError } = await supabase
      .from('feature_permissions')
      .insert({
        id: CENTRAL_STORAGE_ROW_ID,
        permissions: payload,
        updated_at: new Date().toISOString(),
      });

    return !insertError;
  } catch {
    return false;
  }
};

const refreshBilledServicesFromCentral = async () => {
  const remoteStore = await loadCentralSharedStoreForBilledServices();
  if (!remoteStore) return;

  const remoteDeleted = Array.isArray(remoteStore.deletedBillIds) ? remoteStore.deletedBillIds.map(String) : [];
  const localDeleted = readSharedArray('deletedBillIds').map(String);
  const deletedIds = Array.from(new Set([...remoteDeleted, ...localDeleted]));

  for (const key of SHARED_STORAGE_KEYS) {
    if (key === 'deletedBillIds') {
      localStorage.setItem(key, JSON.stringify(deletedIds));
      continue;
    }
    const remote = Array.isArray(remoteStore[key]) ? remoteStore[key] : [];
    const local = readSharedArray(key);
    let merged = mergeSharedArraysForRead(remote, local, key);

    if (deletedIds.length) {
      merged = merged.filter((item: any) => !deletedIds.includes(String(item?.billId || item?.billID || item?.invoiceId || item?.id || '')));
    }
    localStorage.setItem(key, JSON.stringify(merged));
  }
};

interface BilledServiceItem {
  id: string;
  dateTime: string;
  customerName: string;
  customerPhone: string;
  serviceName: string;
  quantity: number;
  totalAmount: number;
  receivedAmount: number;
  cashReceived: number;
  gpayAmount: number;
  pendingAmount: number;
  staffName: string;
  status: 'completed' | 'pending' | 'credit' | 'paid';
  originalData?: any[];
  billId?: string;
  displayBillNumber?: string;
  serviceCount?: number;
  previousBalance?: number;
  createdAt?: string;
  businessDate?: string;
}

const parseStoredDate = (value: unknown): number => {
  const raw = String(value ?? '').trim();
  if (!raw) return NaN;

  // Parse Indian DD/MM/YYYY locale strings before native Date parsing.
  const match = raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:,?\s+)(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (match) {
    let hours = Number(match[4]);
    const minutes = Number(match[5]);
    const seconds = Number(match[6] || 0);
    const meridiem = String(match[7] || '').toUpperCase();
    if (meridiem === 'PM' && hours < 12) hours += 12;
    if (meridiem === 'AM' && hours === 12) hours = 0;
    return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]), hours, minutes, seconds).getTime();
  }

  const direct = new Date(raw).getTime();
  return Number.isFinite(direct) ? direct : NaN;
};

const getTodayDateKey = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

export default function BilledServicesPage() {
  const router = useRouter();
  const [services, setServices] = useState<BilledServiceItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState(() => getTodayDateKey());
  const [endDate, setEndDate] = useState(() => getTodayDateKey());
  const [appliedStartDate, setAppliedStartDate] = useState(() => getTodayDateKey());
  const [appliedEndDate, setAppliedEndDate] = useState(() => getTodayDateKey());
  const [isCustomDateFilter, setIsCustomDateFilter] = useState(false);
  const [dateFilterError, setDateFilterError] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'completed' | 'credit'>('ALL');
  const [page, setPage] = useState(1);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const [currentStaff, setCurrentStaff] = useState('');
  const [currentRole, setCurrentRole] = useState('');
  const [selectedStaff, setSelectedStaff] = useState('ALL');
  const [staffList, setStaffList] = useState<string[]>([]);

  // localStorage-ൽ നിന്ന് ലൈവ് ഡാറ്റ വായിക്കുന്നു
  const loadBilledData = async () => {
    if (typeof window === 'undefined') return;

    try {
      await refreshBilledServicesFromCentral();
      // Every bill gets a human Bill Number (AKS-MMYY-#####); old bills
      // are backfilled chronologically, idempotently. Display only —
      // internal billId and money fields are never touched.
      const billNumberById = ensureBillNumbersInStorage();

      // Billed Services can receive the same completed bill through more than
      // one shared storage key depending on which version of Service Entry
      // created/updated it. Read both stores and merge them for display.
      // serviceEntries remains the preferred source; billedServicesData fills
      // in bills that are missing from serviceEntries.
      const serviceEntriesRaw = JSON.parse(
        localStorage.getItem('serviceEntries') || '[]'
      );
      const billedServicesDataRaw = JSON.parse(
        localStorage.getItem('billedServicesData') || '[]'
      );
      const performanceRecordsRaw = JSON.parse(
        localStorage.getItem('performanceRecords') || '[]'
      );
      const savedBillsList = JSON.parse(
        localStorage.getItem('savedBillsList') || '[]'
      );

      const serviceEntries = Array.isArray(serviceEntriesRaw)
        ? serviceEntriesRaw
        : [];
      const billedServicesData = Array.isArray(billedServicesDataRaw)
        ? billedServicesDataRaw
        : [];
      const performanceRecords = Array.isArray(performanceRecordsRaw)
        ? performanceRecordsRaw
        : [];

      // Staff Performance uses performanceRecords as a live source for billed
      // records. Some older bills can exist there even when they are no longer
      // present in serviceEntries/billedServicesData. Therefore performanceRecords
      // must always participate in the display merge; it cannot be excluded just
      // because another store contains the same billId.
      //
      // The merge below removes duplicate service lines by signature while still
      // keeping additional service lines belonging to the same bill.
      const getBillKey = (item: any) => String(
        item?.billId || item?.billID || item?.invoiceId || item?.id || ''
      ).trim();

      const performanceEntries = performanceRecords.map((record: any) => ({
        id: record?.id,
        billId: record?.billId || record?.billID || record?.invoiceId || record?.id,
        dateTime: record?.date || record?.dateTime || record?.timestamp || '',
        createdAt: record?.timestamp || record?.createdAt || '',
        customerName: record?.customerName || record?.name || 'Customer',
        customerPhone:
          record?.customerPhone ||
          record?.mobileNumber ||
          record?.mobile ||
          record?.phone ||
          'N/A',
        serviceName: record?.serviceName || record?.service || '',
        quantity: Number(record?.quantity ?? record?.qty ?? 1) || 1,
        totalAmount: Number(record?.totalAmount ?? record?.total ?? 0) || 0,
        receivedAmount: Number(
          record?.receivedAmount ??
            record?.received ??
            record?.totalPaid ??
            record?.totalAmount ??
            record?.total ??
            0
        ) || 0,
        cashReceived: Number(record?.cashReceived ?? record?.cash ?? 0) || 0,
        gpayAmount: Number(record?.gpayAmount ?? record?.gpay ?? record?.upi ?? 0) || 0,
        pendingAmount: Number(
          record?.pendingAmount ??
            record?.balance ??
            record?.owedAmount ??
            0
        ) || 0,
        staffName: record?.staffName || record?.staff || 'Admin',
        status: record?.status || 'completed',
        wallet: record?.wallet || '',
        walletChg: Number(record?.walletChg ?? record?.deptChg ?? record?.deptFee ?? record?.departmentFee ?? 0) || 0,
        srvChg: Number(record?.srvChg ?? record?.srvCharge ?? record?.serviceCharge ?? 0) || 0,
        remark: record?.remark || record?.remarks || '',
        followUp: record?.followUp || record?.follow_up || record?.followUpDate || '',
      }));

      // IMPORTANT: do not combine performanceRecords with the same bill from
      // serviceEntries/billedServicesData. Those stores contain the actual
      // service lines, while performanceRecords may also contain a bill-level
      // summary row. Combining both makes a fake extra "Service" line and can
      // double the bill total (for example ₹1 becomes ₹2).
      //
      // Source priority per bill:
      //   1) serviceEntries + billedServicesData
      //   2) performanceRecords only when the bill is absent above
      // This still recovers old bills that exist only in Staff Performance.
      const primarySourceEntries = [...serviceEntries, ...billedServicesData];
      const primaryBillKeys = new Set(
        primarySourceEntries
          .map(getBillKey)
          .filter(Boolean)
      );

      // Use the bill-level performance/saved bill as the canonical staff owner
      // when legacy service lines have a missing or stale staffName.
      const canonicalStaffByBill = new Map<string, string>();
      const canonicalBusinessDateByBill = new Map<string, string>();
      const completedPerformanceBillIds = new Set<string>();
      // Use saved bill metadata as fallback; current performance records win on conflicts.
      [...(Array.isArray(savedBillsList) ? savedBillsList : []), ...performanceRecords].forEach((record: any) => {
        const id = getBillKey(record);
        const name = String(record?.staffName || record?.staff || '').trim();
        if (id && name) canonicalStaffByBill.set(id, name);
        if (id && performanceRecords.includes(record)) {
          const businessDate = String(record?.date || '').trim();
          if (businessDate) canonicalBusinessDateByBill.set(id, businessDate);
        }

        // Staff Performance records are written when a service is actually
        // billed. Use them to avoid a stale saved-draft status hiding a bill.
        const status = String(record?.status || '').trim().toLowerCase();
        const total = Number(record?.totalAmount ?? record?.total ?? 0) || 0;
        const fee = Number(record?.departmentFee ?? record?.deptFee ?? record?.walletChg ?? 0) || 0;
        const charge = Number(record?.serviceCharge ?? record?.srvChg ?? record?.srvCharge ?? 0) || 0;
        const hasBilledSignal =
          ['completed', 'complete', 'paid', 'credit', 'pending'].includes(status) ||
          total > 0 || fee > 0 || charge > 0;
        const isPerformanceRecord = performanceRecords.includes(record);
        if (id && isPerformanceRecord && hasBilledSignal && record?.staffName) completedPerformanceBillIds.add(id);
      });

      // Bill-level money truth from performanceRecords (written by Service
      // Entry/Petty at completion): total includes any previous balance,
      // cash/gpay are the full amounts. Entry shares / a stale saved draft
      // must not override these, or Billed Services disagrees with Staff
      // Performance, the printed bill and the wallet.
      const canonicalMoneyByBill = new Map<string, any>();
      performanceRecords.forEach((record: any) => {
        const id = getBillKey(record);
        if (id && !canonicalMoneyByBill.has(id)) canonicalMoneyByBill.set(id, record);
      });

      const performanceByBill = new Map<string, any[]>();
      performanceEntries.forEach((entry: any) => {
        const key = getBillKey(entry);
        if (!key || primaryBillKeys.has(key)) return;
        const group = performanceByBill.get(key) || [];
        group.push(entry);
        performanceByBill.set(key, group);
      });

      const cleanedPerformanceEntries: any[] = [];

      // Some older Performance records contain an automatic zero-value
      // placeholder immediately beside the real bill (for example Walk-in
      // ₹0.00). That placeholder is not a second bill and must never create a
      // second Billed Services row. Remove it only when a real, non-zero
      // performance record for the same staff/customer is present at nearly
      // the same timestamp. This keeps genuine old bills intact.
      const normalizedPerformanceKey = (entry: any) => [
        String(entry?.staffName || '').trim().toLowerCase(),
        String(entry?.customerName || '').trim().toLowerCase(),
        String(entry?.customerPhone || '').trim().toLowerCase(),
      ].join('|');

      const performanceTimestamp = (entry: any) =>
        parseBillDateTime(entry?.dateTime) || parseStoredDate(entry?.createdAt) || 0;

      const isZeroPlaceholder = (entry: any) => {
        const name = String(entry?.serviceName || '').trim().toLowerCase();
        const total = Number(entry?.totalAmount ?? 0) || 0;
        const received = Number(entry?.receivedAmount ?? 0) || 0;
        const cash = Number(entry?.cashReceived ?? 0) || 0;
        const gpay = Number(entry?.gpayAmount ?? 0) || 0;
        const pending = Number(entry?.pendingAmount ?? 0) || 0;
        const serviceCharge = Number(entry?.srvChg ?? entry?.srvCharge ?? entry?.serviceCharge ?? 0) || 0;
        const departmentFee = Number(entry?.walletChg ?? entry?.deptChg ?? entry?.deptFee ?? entry?.departmentFee ?? 0) || 0;
        const genericName = [
          'walk-in',
          'walk in',
          'service',
          'select service',
          'select a service',
        ].includes(name);

        return genericName &&
          total === 0 &&
          received === 0 &&
          cash === 0 &&
          gpay === 0 &&
          pending === 0 &&
          serviceCharge === 0 &&
          departmentFee === 0;
      };

      const allPerformanceEntries = performanceRecords.map((record: any) => {
        const matching = performanceEntries.find((entry: any) => entry.id === record?.id);
        return matching || record;
      });

      const hasRealNearbyPerformanceEntry = (entry: any) => {
        if (!isZeroPlaceholder(entry)) return false;
        const key = normalizedPerformanceKey(entry);
        const time = performanceTimestamp(entry);
        return allPerformanceEntries.some((candidate: any) => {
          if (!candidate || candidate === entry || isZeroPlaceholder(candidate)) return false;
          const candidateTime = performanceTimestamp(candidate);
          if (!time || !candidateTime || Math.abs(candidateTime - time) > 5 * 60 * 1000) return false;
          return normalizedPerformanceKey(candidate) === key && Number(candidate?.totalAmount ?? 0) > 0;
        });
      };

      performanceByBill.forEach((entries) => {
        const meaningful = entries.filter((entry: any) => {
          const name = String(entry?.serviceName || '').trim().toLowerCase();
          if (!name) return false;
          if (hasRealNearbyPerformanceEntry(entry)) return false;
          return !['service', 'select service', 'select a service'].includes(name);
        });

        // If every entry in an old performance bill was a zero placeholder,
        // retain one entry so the historical bill is not silently lost.
        if (meaningful.length > 0) {
          cleanedPerformanceEntries.push(...meaningful);
        } else {
          const fallback = entries.find((entry: any) => !hasRealNearbyPerformanceEntry(entry));
          if (fallback) cleanedPerformanceEntries.push(fallback);
        }
      });

      const sourceEntries = [
        ...primarySourceEntries,
        ...cleanedPerformanceEntries,
      ];

      // Remove exact duplicate service lines without merging legitimate
      // different services from the same bill.
      const getEntrySignature = (item: any) => [
        getBillKey(item),
        String(item?.serviceName || item?.service || '').trim().toLowerCase(),
        Number(item?.quantity ?? item?.qty ?? 1) || 1,
        Number(item?.totalAmount ?? item?.total ?? 0) || 0,
        Number(item?.srvChg ?? item?.srvCharge ?? item?.serviceCharge ?? 0) || 0,
        Number(item?.walletChg ?? item?.deptChg ?? item?.deptFee ?? item?.departmentFee ?? 0) || 0,
        String(item?.staffName || item?.staff || '').trim().toLowerCase(),
        String(item?.dateTime || item?.date || item?.createdAt || item?.timestamp || '').trim(),
        String(item?.customerName || item?.name || item?.customerPhone || item?.mobile || '').trim().toLowerCase(),
      ].join('|');

      const mergedSourceEntries: any[] = [];
      const seenEntrySignatures = new Set<string>();

      sourceEntries.forEach((item: any) => {
        if (!item || typeof item !== 'object') return;
        const signature = getEntrySignature(item);
        if (seenEntrySignatures.has(signature)) return;
        seenEntrySignatures.add(signature);
        mergedSourceEntries.push(item);
      });

      const savedBillsById = new Map<string, any>();
      if (Array.isArray(savedBillsList)) {
        savedBillsList.forEach((bill: any) => {
          const key = String(bill.billId || bill.id || '').trim();
          if (key) savedBillsById.set(key, bill);
        });
      }

      if (!mergedSourceEntries.length) {
        setServices([]);
        return;
      }

      const billedEntries = mergedSourceEntries.filter((item: any) => {
        const billKey = String(
          item.billId || item.billID || item.invoiceId || item.id || ''
        ).trim();
        const savedBill = savedBillsById.get(billKey);

        const itemStatus = String(item.status ?? '').trim().toLowerCase();
        const pending = Number(item.pendingAmount ?? item.balance ?? 0);

        // IMPORTANT:
        // A Save Bill creates a serviceEntries record too, but it is only a
        // draft until the user later opens it and chooses Complete Bill.
        // Therefore, when a matching saved bill exists, its current status
        // decides whether it belongs in Billed Services.
        if (savedBill) {
          const savedStatus = String(savedBill.status ?? '').trim().toLowerCase();
          const savedBalance = Number(
            savedBill.balance ?? savedBill.owedAmount ?? savedBill.pendingAmount ?? 0
          );

          const savedIsCredit =
            savedStatus === 'credit' ||
            savedStatus === 'pending' ||
            savedBalance > 0;

          const savedIsCompleted =
            savedStatus === 'completed' ||
            savedStatus === 'paid' ||
            (savedStatus !== '' && savedBalance <= 0 && savedStatus !== 'pending' && savedStatus !== 'credit');

          // A stale saved-draft record must not hide a bill that has a
          // completed/non-zero performance record for the same bill ID.
          // A performance record confirming billing overrides an out-of-date saved draft.
          if (!savedIsCredit && !savedIsCompleted && !completedPerformanceBillIds.has(billKey)) return false;
          return savedIsCredit || savedIsCompleted || completedPerformanceBillIds.has(billKey);
        }

        // Bills that were never saved: show both completed/paid and credit.
        const isCredit =
          itemStatus === 'credit' ||
          itemStatus === 'pending' ||
          pending > 0;

        const isCompleted =
          itemStatus === 'completed' ||
          itemStatus === 'complete' ||
          itemStatus === 'paid';

        // Older completed service rows sometimes have no status field at all.
        // If they are not present as a draft in savedBillsList, treat them as
        // billed rather than silently hiding them.
        const isLegacyBilled = itemStatus === '';

        return isCredit || isCompleted || isLegacyBilled;
      });

      // One displayed row must represent one complete bill.
      // serviceEntries intentionally stores one record per service, so group
      // those records by billId for the Billed Services UI only.
      const groupedBills = new Map<string, { entries: any[]; firstIndex: number }>();
      billedEntries.forEach((entry: any, entryIndex: number) => {
        const key = String(
          entry.billId || entry.billID || entry.invoiceId || entry.id || ''
        ).trim();
        const existing = groupedBills.get(key);
        if (existing) {
          existing.entries.push(entry);
        } else {
          // serviceEntries is stored newest-first (new bills use unshift).
          // Keep that storage order instead of reparsing locale date strings.
          groupedBills.set(key, { entries: [entry], firstIndex: entryIndex });
        }
      });

      const formattedEntries = Array.from(groupedBills.entries()).map(
        ([billKey, group], index) => {
          const billItems = group.entries;
          const firstItem = billItems[0] || {};
          const savedBill = savedBillsById.get(billKey);

          const totalAmount = billItems.reduce(
            (sum: number, entry: any) => sum + Number(entry.totalAmount ?? entry.total ?? 0),
            0
          );
          const receivedAmount = billItems.reduce(
            (sum: number, entry: any) => sum + Number(entry.receivedAmount ?? entry.received ?? 0),
            0
          );
          const cashReceived = billItems.reduce(
            (sum: number, entry: any) => sum + Number(entry.cashReceived ?? 0),
            0
          );
          const gpayAmount = billItems.reduce(
            (sum: number, entry: any) => sum + Number(entry.gpayAmount ?? entry.gpay ?? 0),
            0
          );
          const entryPending = billItems.reduce(
            (sum: number, entry: any) => sum + Number(entry.pendingAmount ?? entry.balance ?? 0),
            0
          );
          const canonical = canonicalMoneyByBill.get(billKey);
          const previousBalance = Number(canonical?.openingBalance ?? canonical?.previousBalance ?? savedBill?.previousBalance ?? 0) || 0;
          const pendingAmount = canonical
            ? Math.max(0, Number(canonical.balance ?? canonical.pendingAmount ?? canonical.owedAmount ?? entryPending) || 0)
            : Number(savedBill?.balance ?? savedBill?.owedAmount ?? savedBill?.pendingAmount ?? entryPending) || 0;

          const rawStatus = String(
            (canonicalMoneyByBill.has(billKey) ? firstItem.status : savedBill?.status) ?? firstItem.status ?? ''
          ).trim().toLowerCase();
          const displayStatus =
            rawStatus === 'credit' || rawStatus === 'pending' || pendingAmount > 0
              ? 'credit'
              : 'completed';

          const serviceNames = billItems.map((entry: any) => ({
            name: String(entry.serviceName || entry.service || 'Service'),
            quantity: Number(entry.quantity) || 1,
          }));

          return {
            id: billKey || firstItem.id || `bill-${index}-${Date.now()}`,
            billId: billKey,
            displayBillNumber: billNumberById.get(billKey) || firstItem.displayBillNumber || savedBill?.displayBillNumber || '',
            dateTime:
              savedBill?.dateTime ||
              firstItem.dateTime ||
              firstItem.date ||
              new Date().toLocaleString(),
            businessDate: canonicalBusinessDateByBill.get(billKey) || undefined,
            createdAt:
              savedBill?.createdAt ||
              firstItem.createdAt ||
              '',
            customerName:
              savedBill?.customerName ||
              firstItem.customerName ||
              firstItem.name ||
              'Customer',
            customerPhone:
              savedBill?.mobile ||
              savedBill?.mobileNumber ||
              firstItem.customerPhone ||
              firstItem.phone ||
              firstItem.mobile ||
              'N/A',
            // Keep the first service in the compact row. The complete list is
            // shown inside View, so one bill never becomes multiple rows.
            serviceName: serviceNames[0]?.name || 'Service',
            quantity: serviceNames[0]?.quantity || 1,
            serviceCount: serviceNames.length,
            previousBalance,
            totalAmount: Number(canonical?.totalAmount ?? savedBill?.totalAmount ?? totalAmount) || 0,
            receivedAmount: canonical && (canonical.cashAmount != null || canonical.cash != null || canonical.gpayUpiAmount != null || canonical.gpay != null)
              ? (Number(canonical.cashAmount ?? canonical.cash ?? 0) || 0) + (Number(canonical.gpayUpiAmount ?? canonical.gpay ?? 0) || 0)
              : Number(savedBill?.totalPaid ?? receivedAmount) || 0,
            cashReceived: Number(canonical?.cashAmount ?? canonical?.cash ?? savedBill?.cash ?? cashReceived) || 0,
            gpayAmount: Number(canonical?.gpayUpiAmount ?? canonical?.gpay ?? savedBill?.gpay ?? gpayAmount) || 0,
            pendingAmount,
            staffName:
              canonicalStaffByBill.get(billKey) ||
              savedBill?.staffName ||
              savedBill?.staff ||
              firstItem.staffName ||
              firstItem.staff ||
              'Admin',
            status: displayStatus as 'completed' | 'credit',
            originalData: billItems,
          };
        }
      );

      // Always show the most recently entered bill first. Use the stored bill
      // timestamp, including Indian DD/MM/YYYY locale strings and ISO values.
      const orderedEntries = [...formattedEntries].sort((a, b) => {
        const aTime = parseBillDateTime(a.dateTime) || parseStoredDate(a.createdAt) || 0;
        const bTime = parseBillDateTime(b.dateTime) || parseStoredDate(b.createdAt) || 0;
        return bTime - aTime;
      });

      setServices(orderedEntries);
    } catch (e) {
      console.error('Error loading billed services', e);
      setServices([]);
    }
  };

  // Keep the default TODAY filter in sync when the calendar date changes.
  // A custom date-range search remains unchanged until the user clears it.
  useEffect(() => {
    if (isCustomDateFilter) return;

    const updateTodayFilter = () => {
      const today = getTodayDateKey();
      setStartDate(today);
      setEndDate(today);
      setAppliedStartDate(today);
      setAppliedEndDate(today);
    };

    updateTodayFilter();

    const intervalId = window.setInterval(updateTodayFilter, 60_000);

    return () => window.clearInterval(intervalId);
  }, [isCustomDateFilter]);

  useEffect(() => {
    const loadUserAndStaff = async () => {
      if (typeof window === 'undefined') return;

      let loggedStaff = '';
      let loggedRole = '';

      try {
        const storedUser = localStorage.getItem('loggedInUser');
        if (storedUser) {
          const parsedUser = JSON.parse(storedUser);
          loggedStaff = String(parsedUser.username || parsedUser.name || '').trim();
          loggedRole = String(parsedUser.role || '').toLowerCase().trim();
        }
      } catch (error) {
        console.error('Failed to read loggedInUser', error);
      }

      setCurrentStaff(loggedStaff);
      setCurrentRole(loggedRole);

      const loggedIsAdmin =
        loggedRole.includes('admin') ||
        loggedStaff.toLowerCase() === 'admin' ||
        loggedStaff.toLowerCase() === 'admin user';

      if (!loggedIsAdmin && loggedStaff) {
        setSelectedStaff(loggedStaff);
      }

      // Read all known staff storage keys so the dropdown contains the
      // actual Staff Management list instead of only "All Staff".
      const possibleKeys = [
        'smart_akshaya_staff',
        'managedStaff',
        'staff_members',
        'users',
        'akshaya_staffs',
        'smart_akshaya_staffs',
      ];

      const loadedNames: string[] = [];

      for (const key of possibleKeys) {
        try {
          const raw = localStorage.getItem(key);
          if (!raw) continue;

          const parsed = JSON.parse(raw);
          const staffArray =
            Array.isArray(parsed)
              ? parsed
              : Array.isArray(parsed?.staff)
                ? parsed.staff
                : Array.isArray(parsed?.staffs)
                  ? parsed.staffs
                  : Array.isArray(parsed?.data)
                    ? parsed.data
                    : [];

          staffArray.forEach((staff: any) => {
            const name = String(
              staff?.name ??
              staff?.staffName ??
              staff?.username ??
              staff?.userName ??
              staff?.firstName ??
              ''
            ).trim();

            if (name) loadedNames.push(name);
          });
        } catch (error) {
          console.error(`Failed to read staff key "${key}"`, error);
        }
      }

      try {
        const serviceEntries = JSON.parse(
          localStorage.getItem('serviceEntries') || '[]'
        );
        if (Array.isArray(serviceEntries)) {
          serviceEntries.forEach((item: any) => {
            const name = String(item?.staffName || item?.staff || '').trim();
            if (name) loadedNames.push(name);
          });
        }

        const savedBills = JSON.parse(
          localStorage.getItem('savedBillsList') || '[]'
        );
        if (Array.isArray(savedBills)) {
          savedBills.forEach((bill: any) => {
            const name = String(bill?.staffName || bill?.staff || '').trim();
            if (name) loadedNames.push(name);
          });
        }
      } catch (error) {
        console.error('Failed to read staff names from bill data', error);
      }

      if (loggedStaff) loadedNames.push(loggedStaff);

      const uniqueNames = Array.from(
        new Set(loadedNames.filter(Boolean))
      ).sort((a, b) => a.localeCompare(b));

      const finalStaffList = uniqueNames.length > 0
        ? uniqueNames
        : ['Admin User', 'FASNIL', 'SUMAYYA', 'SHEEJA', 'SAHLA'];

      setStaffList(finalStaffList);
      await loadBilledData();
    };

    loadUserAndStaff();
  }, []);


  const normalizedRole = String(currentRole || '').trim().toLowerCase();
  const normalizedStaff = String(currentStaff || '').trim().toLowerCase();
  const isAdmin =
    normalizedRole.includes('admin') ||
    normalizedStaff === 'admin' ||
    normalizedStaff === 'admin user';

  const parseBillDateTime = (value: unknown): number => {
    const raw = String(value ?? '').trim();
    if (!raw) return NaN;

    // Parse Indian DD/MM/YYYY strings before native parsing to prevent
    // locale-dependent month/day swaps in browser sorting and filtering.
    const match = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
    if (match) {
      const [, day, month, year, hourText, minuteText, secondText = '0', meridiem] = match;
      let hour = Number(hourText);
      const minute = Number(minuteText);
      const second = Number(secondText);
      if (meridiem) {
        const lower = meridiem.toLowerCase();
        if (lower === 'pm' && hour < 12) hour += 12;
        if (lower === 'am' && hour === 12) hour = 0;
      }
      const date = new Date(Number(year), Number(month) - 1, Number(day), hour, minute, second);
      return Number.isNaN(date.getTime()) ? NaN : date.getTime();
    }

    const native = new Date(raw).getTime();
    return Number.isFinite(native) ? native : NaN;
  };

  const formatDisplayDateTime = (value: unknown) => {
    const raw = String(value ?? '').trim();
    const timeValue = parseBillDateTime(raw);
    if (!Number.isFinite(timeValue)) {
      return { date: raw, time: '' };
    }

    const date = new Date(timeValue);
    return {
      date: date.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
      time: date.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }),
    };
  };

  const billCreatedMs = (item: BilledServiceItem) =>
    parseStoredDate(item.createdAt) || parseBillDateTime(item.dateTime);

  // Staff: 5 minutes (existing rule). Admin: unlimited edit/delete
  // regardless of bill age (Irfan's decision, 2026-12-29).
  const editWindow = (item: BilledServiceItem) =>
    windowState(isAdmin, 'edit', billCreatedMs(item), nowMs);
  const deleteWindow = (item: BilledServiceItem) =>
    windowState(isAdmin, 'delete', billCreatedMs(item), nowMs);

  const handlePrintBill = (item: BilledServiceItem) => {
    const printWindow = window.open('', '_blank', 'width=800,height=900');
    if (!printWindow) {
      showPopup('Print window blocked. Please allow pop-ups for this site and try again.', "warning");
      return;
    }
    printWindow.document.write(buildBillPrintHtml(item, currentStaff));
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 300);
  };

  const handleDelete = async (id: string) => {
    const item = services.find((service) => service.id === id);
    if (!item) return;

    if (!deleteWindow(item).allowed) {
      showPopup('The 5-minute delete time limit has expired. Only Admin can delete this entry now.', "warning");
      return;
    }

    if (!await confirmPopup("Are you sure you want to delete this bill?", { danger: true })) return;

    try {
      const billKey = String(item.billId || item.id || '').trim();
      // Reverse wallet + customer, remove staff-performance/credit rows,
      // and mark deleted so sync cannot resurrect the bill.
      let staff = 'Admin';
      try { staff = JSON.parse(localStorage.getItem('loggedInUser') || '{}').username || staff; } catch {}
      const missing = deleteBillEverywhere(billKey, staff);
      if (missing.length) showPopup(`Wallet not found for reversal: ${[...new Set(missing)].join(', ')}. Bill removed; check wallet manually.`, "warning");
      const deletedIds = readSharedArray('deletedBillIds').map(String);
      const remoteStore = await loadCentralSharedStoreForBilledServices();
      const central: SharedStorage = remoteStore ? { ...remoteStore } : {};
      central.deletedBillIds = deletedIds;
      for (const key of SHARED_STORAGE_KEYS) {
        if (key === 'deletedBillIds') continue;
        const current = JSON.parse(localStorage.getItem(key) || '[]');
        central[key] = Array.isArray(current)
          ? current.filter((entry: any) => String(entry?.billId || entry?.billID || entry?.invoiceId || entry?.id || '') !== billKey)
          : [];
      }
      await saveCentralSharedStoreForBilledServices(central);

      setServices((current) => current.filter((service) => service.id !== id));
    } catch (error) {
      console.error('Failed to delete billed bill:', error);
      showPopup('Unable to delete this bill.', "error");
    }
  };

  // Edit is intentionally NOT performed inside Billed Services.
  // It opens the original Service Entry screen so service charges,
  // department/wallet charges, payment method and credit status all
  // recalculate together.
  const handleOpenEdit = (item: BilledServiceItem) => {
    if (!editWindow(item).allowed) {
      showPopup('The 5-minute edit time limit has expired. Only Admin can edit this entry now.', "warning");
      return;
    }

    try {
      localStorage.setItem(
        'serviceEntryEditData',
        JSON.stringify({
          id: item.id,
          billId: item.billId || item.id,
          customerName: item.customerName,
          mobile: item.customerPhone,
          customerPhone: item.customerPhone,
          totalAmount: item.totalAmount,
          receivedAmount: item.receivedAmount,
          cashReceived: item.cashReceived,
          gpayAmount: item.gpayAmount,
          totalPaid: item.receivedAmount,
          cash: item.cashReceived,
          gpay: item.gpayAmount,
          previousBalance: Number(item.previousBalance || 0),
          pendingAmount: item.pendingAmount,
          staffName: item.staffName,
          dateTime: item.dateTime,
          status: item.status,
          createdAt: item.createdAt || '', // never reset the 5-minute edit clock
          items: Array.isArray(item.originalData)
            ? [...item.originalData].reverse().map((entry: any) => ({
                id: entry.id,
                name: entry.serviceName || entry.service || 'Service',
                wallet: entry.wallet || entry.defaultWallet || 'Select Wallet',
                walletChg: Number(entry.walletChg ?? entry.deptChg ?? entry.deptFee ?? 0),
                srvChg: Number(entry.srvChg ?? entry.srvCharge ?? entry.serviceCharge ?? 0),
                qty: Number(entry.quantity ?? entry.qty ?? 1) || 1,
                status: 'Completed',
              }))
            : [],
          serviceName: item.serviceName,
          quantity: item.quantity,
        })
      );

      router.push(`/dashboard/service-entry?edit=${encodeURIComponent(item.id)}`);
    } catch (error) {
      console.error('Failed to prepare service edit', error);
      showPopup('Unable to open this bill for editing.', "error");
    }
  };

  const handleExportExcel = () => {
    const rows = filteredServices.map((item) => ({
      'Bill Number': item.displayBillNumber || '',
      'Bill ID': item.billId || item.id,
      'Date / Time': item.dateTime,
      Customer: item.customerName,
      Mobile: item.customerPhone,
      Service: item.serviceName,
      Quantity: item.quantity,
      'Dept Fee': billTotals(item).deptFee,
      'Service Charge': billTotals(item).serviceCharge,
      Total: item.totalAmount,
      Received: item.receivedAmount,
      Cash: item.cashReceived,
      'GPay / UPI': item.gpayAmount,
      Pending: item.pendingAmount,
      Staff: item.staffName,
      Status: item.status,
    }));

    const headers = Object.keys(rows[0] || {
      'Bill Number': '',
      'Bill ID': '',
      'Date / Time': '',
      Customer: '',
      Mobile: '',
      Service: '',
      Quantity: '',
      'Dept Fee': '',
      'Service Charge': '',
      Total: '',
      Received: '',
      Cash: '',
      'GPay / UPI': '',
      Pending: '',
      Staff: '',
      Status: '',
    });

    const escapeHtml = (value: unknown) =>
      String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const htmlTable = `
      <table border="1">
        <tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>
        ${rows.map((row) => `
          <tr>
            ${headers.map((header) => `<td>${escapeHtml(row[header as keyof typeof row])}</td>`).join('')}
          </tr>
        `).join('')}
      </table>
    `;

    const blob = new Blob(
      [`\ufeff<html><head><meta charset="UTF-8"></head><body>${htmlTable}</body></html>`],
      { type: 'application/vnd.ms-excel;charset=utf-8' }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `billed-services-${new Date().toISOString().slice(0, 10)}.xls`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

 const effectiveStaffFilter = isAdmin ? selectedStaff : currentStaff;

  const handleDateSearch = () => {
    setDateFilterError('');

    if (startDate && endDate && startDate > endDate) {
      setDateFilterError('From Date cannot be after To Date.');
      return;
    }

    setAppliedStartDate(startDate);
    setAppliedEndDate(endDate);
    setIsCustomDateFilter(Boolean(startDate || endDate));
  };

  const handleClearDateFilter = () => {
    const today = getTodayDateKey();

    setStartDate(today);
    setEndDate(today);
    setAppliedStartDate(today);
    setAppliedEndDate(today);
    setIsCustomDateFilter(false);
    setDateFilterError('');
    setSearchTerm('');
    setStatusFilter('ALL');
    if (isAdmin) setSelectedStaff('ALL');
    setPage(1);
  };

  const getBillDateKey = (value: unknown): string => {
    const raw = String(value ?? '').trim();
    if (!raw) return '';

    const makeDateKey = (year: number, month: number, day: number): string => {
      const date = new Date(year, month - 1, day);
      if (
        !Number.isInteger(year) ||
        !Number.isInteger(month) ||
        !Number.isInteger(day) ||
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
      ) return '';
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    };

    const isoDate = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T\s])/);
    if (isoDate) {
      return makeDateKey(Number(isoDate[1]), Number(isoDate[2]), Number(isoDate[3]));
    }

    const indianDate = raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:$|[,\s])/);
    if (indianDate) {
      return makeDateKey(Number(indianDate[3]), Number(indianDate[2]), Number(indianDate[1]));
    }

    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return '';
    return makeDateKey(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
  };

  const filteredServices = services.filter((s) => {
    const billStaff = String(s.staffName || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();

    const selectedStaffName = String(effectiveStaffFilter || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();

    const matchesStaff =
      selectedStaffName === 'all'
        ? true
        : billStaff === selectedStaffName;

    if (!matchesStaff) return false;

    const storedDate =
      s.businessDate ||
      s.dateTime ||
      s.createdAt ||
      '';

    const billDateKey = getBillDateKey(storedDate);

    if (!billDateKey) return false;

    if (appliedStartDate && billDateKey < appliedStartDate) {
      return false;
    }

    if (appliedEndDate && billDateKey > appliedEndDate) {
      return false;
    }

    if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;

    const search = searchTerm.trim().toLowerCase();

    if (!search) {
      return true;
    }

    const customerName = String(s.customerName || '').toLowerCase();
    const customerPhone = String(s.customerPhone || '').toLowerCase();
    const serviceName = String(s.serviceName || '').toLowerCase();

    const matchesOriginalService =
      Array.isArray(s.originalData) &&
      s.originalData.some((entry: any) =>
        String(entry?.serviceName || entry?.service || '')
          .toLowerCase()
          .includes(search)
      );

    return (
      customerName.includes(search) ||
      customerPhone.includes(search) ||
      serviceName.includes(search) ||
      String(s.billId || s.id || '').toLowerCase().includes(search) ||
      String(s.displayBillNumber || '').toLowerCase().includes(search) ||
      String(s.staffName || '').toLowerCase().includes(search) ||
      matchesOriginalService
    );
  });

  // Summary follows the applied filters (reference cards ignored them).
  const summary = summarizeBills(filteredServices);
  const totalRevenue = summary.totalAmount;
  const componentTotalFromDetails = filteredServices.reduce((sum, bill) => {
    const totals = billTotals(bill);
    return sum + totals.deptFee + totals.serviceCharge;
  }, 0);
  const totalReconciliationDifference = Number((totalRevenue - componentTotalFromDetails).toFixed(2));
  const hasTotalReconciliationWarning = filteredServices.some(bill => Array.isArray(bill.originalData) && bill.originalData.length > 0) && Math.abs(totalReconciliationDifference) >= 0.01;

  const pageSlice = paginate(filteredServices, page, PAGE_SIZE);
  const paginatedServices = pageSlice.pageItems;

  const filterRangeLabel = (() => {
    const today = getTodayDateKey();
    if (appliedStartDate === today && appliedEndDate === today) return 'Today';
    if (appliedStartDate && appliedEndDate && appliedStartDate === appliedEndDate) return appliedStartDate;
    return `${appliedStartDate || '…'} to ${appliedEndDate || '…'}`;
  })();

  const toggleExpanded = (id: string) => {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const money = (value: number) =>
    `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const moneyOrDash = (value: number) => (Number(value || 0) === 0 ? '–' : money(value));

  const summaryCards = [
    { label: 'Total Bills', value: String(summary.totalBills), icon: ReceiptText, tone: 'text-violet-600 bg-violet-50 border-violet-100 dark:bg-violet-500/10 dark:border-violet-400/20' },
    { label: 'Dept Fee', value: money(summary.deptFee), icon: Wallet, tone: 'text-orange-600 bg-orange-50 border-orange-100 dark:bg-orange-500/10 dark:border-orange-400/20' },
    { label: 'Service Charge', value: money(summary.serviceCharge), icon: BadgeIndianRupee, tone: 'text-emerald-600 bg-emerald-50 border-emerald-100 dark:bg-emerald-500/10 dark:border-emerald-400/20' },
    { label: 'Collected', value: money(summary.collected), icon: HandCoins, tone: 'text-blue-600 bg-blue-50 border-blue-100 dark:bg-blue-500/10 dark:border-blue-400/20' },
    { label: 'Due', value: money(summary.due), icon: CircleAlert, tone: 'text-rose-600 bg-rose-50 border-rose-100 dark:bg-rose-500/10 dark:border-rose-400/20' },
  ];

  return (
    <div className="luxury-portal staff-fill p-4 sm:p-6 max-w-[1600px] mx-auto w-full space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-800 dark:text-white">Centre Invoices</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Billed Services · {filterRangeLabel} · Showing {pageSlice.from}–{pageSlice.to} of {filteredServices.length} bills
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={loadBilledData} className="text-slate-600 dark:text-slate-300 hover:text-slate-800 transition flex items-center gap-1.5 text-xs font-semibold bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 px-3 py-2 rounded-xl shadow-xs">
            <RefreshCw size={14} /> Sync Data
          </button>
          <button onClick={handleExportExcel} className="border border-slate-200 dark:border-white/10 bg-white dark:bg-white/10 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-semibold text-xs px-4 py-2 rounded-xl transition flex items-center gap-1.5 shadow-xs">
            <Download size={14} /> Export Excel
          </button>
        </div>
      </div>

      {hasTotalReconciliationWarning && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-400/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          <p className="font-bold">Bill total reconciliation needs review</p>
          <p className="mt-1">Displayed bill totals and the saved department/service-charge details differ by ₹{totalReconciliationDifference.toFixed(2)} for the selected filters. No records were changed. Review the original bill details before editing or deleting anything.</p>
        </div>
      )}

      {/* Summary cards — follow the applied filters */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">{card.label}</p>
                <span className={`flex h-8 w-8 items-center justify-center rounded-xl border ${card.tone}`}>
                  <Icon size={16} />
                </span>
              </div>
              <p className="mt-2 text-2xl font-black text-slate-800 dark:text-white">{card.value}</p>
              <p className="mt-1 text-[10px] font-semibold text-slate-400">{filterRangeLabel}</p>
            </div>
          );
        })}
      </div>

      {/* Filter bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 bg-white dark:bg-white/5 text-xs text-slate-500 dark:text-slate-300 shadow-xs">
            <Calendar size={14} className="text-slate-400" />
            <label className="font-semibold">From</label>
            <input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setDateFilterError(''); }} className="outline-none bg-transparent" aria-label="From Date" />
            <span>→</span>
            <label className="font-semibold">To</label>
            <input type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setDateFilterError(''); }} className="outline-none bg-transparent" aria-label="To Date" />
          </div>

          <button type="button" onClick={() => { handleDateSearch(); setPage(1); }} className="border border-violet-600 bg-violet-600 hover:bg-violet-700 text-white font-semibold text-xs px-4 py-2.5 rounded-xl transition flex items-center gap-1.5 shadow-xs">
            <Search size={14} /> Search
          </button>
          <button type="button" onClick={handleClearDateFilter} className="border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 hover:bg-slate-50 text-slate-700 dark:text-slate-200 font-semibold text-xs px-4 py-2.5 rounded-xl transition shadow-xs">
            Reset
          </button>

          <div className="flex items-center border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2.5 bg-white dark:bg-white/5 text-xs w-full sm:w-72 focus-within:ring-2 focus-within:ring-violet-500 shadow-xs">
            <Search size={16} className="text-slate-400 mr-2 shrink-0" />
            <input
              type="text"
              placeholder="Search customer, mobile, bill ID, staff, service..."
              className="bg-transparent outline-none w-full text-slate-700 dark:text-slate-200"
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
              aria-label="Search bills"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value as 'ALL' | 'completed' | 'credit'); setPage(1); }}
            className="border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2.5 bg-white dark:bg-white/5 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer shadow-xs"
            aria-label="Filter by status"
          >
            <option value="ALL">All Status</option>
            <option value="completed">Completed</option>
            <option value="credit">Credit / Due</option>
          </select>

          <div className="flex items-center gap-2 rounded-xl border border-violet-100 dark:border-violet-400/20 bg-violet-50 dark:bg-violet-500/10 px-3 py-2 text-xs shadow-xs">
            <span className="font-semibold text-violet-500">Staff</span>
            {isAdmin ? (
              <select
                value={selectedStaff}
                onChange={(e) => { setSelectedStaff(e.target.value); setPage(1); }}
                className="bg-transparent font-bold text-violet-800 dark:text-violet-200 outline-none cursor-pointer"
                aria-label="Filter billed services by staff"
              >
                <option value="ALL">All Staff</option>
                {staffList
                  .filter((name) => name.trim().toLowerCase() !== 'admin user')
                  .map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
              </select>
            ) : (
              <span className="font-bold text-violet-800 dark:text-violet-200">{currentStaff || 'Current Staff'}</span>
            )}
          </div>

          <span className="ml-auto text-xs font-semibold text-slate-500 dark:text-slate-400">
            Showing {filteredServices.length} bill{filteredServices.length === 1 ? '' : 's'}
          </span>
        </div>
        {dateFilterError && (
          <p role="alert" className="mt-3 text-xs font-semibold text-rose-600">{dateFilterError}</p>
        )}
      </div>

      {/* Bill table */}
      <div className="staff-fill-main flex flex-col bg-white dark:bg-white/5 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs overflow-hidden">
        <div className="flex-1 overflow-x-auto">
          <table className="w-full min-w-[1080px] text-xs">
            <thead>
              <tr className="bg-slate-50/80 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 text-[10px] font-black text-slate-400 uppercase tracking-wider">
                <th className="py-3 px-2 text-left">#</th>
                <th className="py-3 px-2 text-left">Bill Number</th>
                <th className="py-3 px-2 text-left">Customer</th>
                <th className="py-3 px-2 text-left">Staff</th>
                <th className="py-3 px-2 text-right">Dept Fee</th>
                <th className="py-3 px-2 text-right">Svc Charge</th>
                <th className="py-3 px-2 text-right">Total</th>
                <th className="py-3 px-2 text-right">GPay</th>
                <th className="py-3 px-2 text-right">Cash</th>
                <th className="py-3 px-2 text-right">Balance</th>
                <th className="py-3 px-2 text-center">Status</th>
                <th className="py-3 px-2 text-left">Date &amp; Time</th>
                <th className="py-3 px-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {paginatedServices.length === 0 ? (
                <tr>
                  <td colSpan={13} className="p-8 text-center text-slate-400 text-sm">No billed services found.</td>
                </tr>
              ) : paginatedServices.map((item, rowIndex) => {
                const isExpanded = expandedIds.has(item.id);
                const originalEntries = Array.isArray(item.originalData) ? item.originalData : [];
                const totals = billTotals(item);
                const isDue = Number(item.pendingAmount) > 0 || String(item.status).toLowerCase() === 'credit';
                const editWin = editWindow(item);
                const deleteWin = deleteWindow(item);
                const display = formatDisplayDateTime(item.dateTime);
                return (
                  <React.Fragment key={item.id}>
                    <tr
                      onClick={() => toggleExpanded(item.id)}
                      className={`cursor-pointer transition text-slate-700 dark:text-slate-200 ${isExpanded ? 'bg-violet-50/60 dark:bg-violet-500/10' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}
                      title="Click this bill to view its services"
                    >
                      <td className="py-3 px-2 text-slate-400 font-semibold">
                        <span className="flex items-center gap-1.5">
                          {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          {pageSlice.from + rowIndex}
                        </span>
                      </td>
                      <td className="py-3 px-2 font-bold text-slate-800 dark:text-white whitespace-nowrap" title={item.billId || item.id}>{item.displayBillNumber || item.billId || item.id}</td>
                      <td className="py-3 px-2 min-w-[120px]">
                        <p className="font-bold text-slate-800 dark:text-white">{item.customerName}</p>
                        <p className="flex items-center gap-1 text-[11px] text-slate-400">
                          <Phone size={11} className="text-violet-500 shrink-0" />
                          {item.customerPhone || 'N/A'}
                        </p>
                      </td>
                      <td className="py-3 px-2">
                        <span className="inline-flex max-w-[130px] truncate rounded-full border border-indigo-100 dark:border-indigo-400/20 bg-indigo-50 dark:bg-indigo-500/10 px-2 py-1 text-[10px] font-bold text-indigo-700 dark:text-indigo-300" title={item.staffName || 'Not Assigned'}>
                          {item.staffName || 'Not Assigned'}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right font-bold text-orange-500">{money(totals.deptFee)}</td>
                      <td className="py-3 px-2 text-right font-bold text-emerald-600">{money(totals.serviceCharge)}</td>
                      <td className="py-3 px-2 text-right font-black text-slate-800 dark:text-white">{money(item.totalAmount)}</td>
                      <td className="py-3 px-2 text-right font-semibold">{moneyOrDash(item.gpayAmount)}</td>
                      <td className="py-3 px-2 text-right font-semibold">{moneyOrDash(item.cashReceived)}</td>
                      <td className={`py-3 px-2 text-right font-bold ${isDue ? 'text-rose-600' : 'text-slate-400'}`}>{isDue ? money(item.pendingAmount) : '–'}</td>
                      <td className="py-3 px-2 text-center">
                        {isDue ? (
                          <span className="inline-flex text-[10px] font-black uppercase text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 px-2 py-1 rounded-full border border-rose-200 dark:border-rose-400/30 whitespace-nowrap">Credit / Due</span>
                        ) : (
                          <span className="inline-flex text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-1 rounded-full border border-emerald-200 dark:border-emerald-400/30 whitespace-nowrap">Completed</span>
                        )}
                      </td>
                      <td className="py-3 px-2 whitespace-nowrap text-slate-500 dark:text-slate-400">
                        <span className="block font-medium">{display.date}</span>
                        <span className="block text-[10px] text-slate-400">{display.time}</span>
                      </td>
                      <td className="py-3 px-2">
                        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handlePrintBill(item)}
                            title="Print this bill"
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] whitespace-nowrap font-bold bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 border border-slate-200 dark:border-white/10 transition"
                          >
                            <Printer size={13} /> Print
                          </button>
                          <button
                            type="button"
                            disabled={!editWin.allowed}
                            onClick={() => handleOpenEdit(item)}
                            title={editWin.allowed ? 'Edit this bill' : 'Edit locked — 5 minutes over, Admin only'}
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] whitespace-nowrap font-bold transition border ${editWin.allowed ? 'bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-300 hover:bg-blue-100 border-blue-100 dark:border-blue-400/20' : 'bg-slate-50 dark:bg-white/5 text-slate-300 dark:text-slate-600 border-slate-100 dark:border-white/5 cursor-not-allowed'}`}
                          >
                            {editWin.allowed ? <Pencil size={13} /> : <Lock size={13} />}
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={!deleteWin.allowed}
                            onClick={() => handleDelete(item.id)}
                            title={deleteWin.allowed ? 'Delete this bill' : 'Delete locked — 5 minutes over, Admin only'}
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] whitespace-nowrap font-bold transition border ${deleteWin.allowed ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-100 border-rose-100 dark:border-rose-400/20' : 'bg-slate-50 dark:bg-white/5 text-slate-300 dark:text-slate-600 border-slate-100 dark:border-white/5 cursor-not-allowed'}`}
                          >
                            {deleteWin.allowed ? <Trash2 size={13} /> : <Lock size={13} />}
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-slate-50/70 dark:bg-white/[0.03]">
                        <td colSpan={13} className="px-4 py-4">
                          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 overflow-hidden">
                            <div className="overflow-x-auto">
                              <table className="w-full min-w-[900px] text-[11px]">
                                <thead>
                                  <tr className="bg-slate-50 dark:bg-white/5 text-[10px] font-black text-slate-400 uppercase tracking-wider">
                                    <th className="py-2 px-2 text-left">#</th>
                                    <th className="py-2 px-2 text-left">Service Name</th>
                                    <th className="py-2 px-2 text-left">Wallet</th>
                                    <th className="py-2 px-2 text-right">Dept Fee</th>
                                    <th className="py-2 px-2 text-right">Svc Fee</th>
                                    <th className="py-2 px-2 text-right">Qty</th>
                                    <th className="py-2 px-2 text-right">Total</th>
                                    <th className="py-2 px-2 text-center">Status</th>
                                    <th className="py-2 px-2 text-left">Remark</th>
                                    <th className="py-2 px-2 text-left">Follow-up</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                  {originalEntries.length === 0 ? (
                                    <tr><td colSpan={10} className="px-3 py-3 text-slate-400">No service details available.</td></tr>
                                  ) : originalEntries.map((entry: any, serviceIndex: number) => (
                                    <tr key={`${item.id}-service-${serviceIndex}`} className="text-slate-700 dark:text-slate-200">
                                      <td className="py-2 px-2 text-slate-400">{serviceIndex + 1}</td>
                                      <td className="py-2 px-2 font-semibold">{entry.serviceName || entry.service || 'Service'}</td>
                                      <td className="py-2 px-2">{entry.wallet || entry.defaultWallet || '–'}</td>
                                      <td className="py-2 px-2 text-right">{money(itemDeptFee(entry))}</td>
                                      <td className="py-2 px-2 text-right">{money(itemServiceFee(entry))}</td>
                                      <td className="py-2 px-2 text-right">{itemQty(entry)}</td>
                                      <td className="py-2 px-2 text-right font-bold">{money(itemLineTotal(entry))}</td>
                                      <td className="py-2 px-2 text-center">{String(entry.status || '').trim() || (isDue ? 'Credit' : 'Completed')}</td>
                                      <td className="py-2 px-2">{entry.remark || entry.remarks || '–'}</td>
                                      <td className="py-2 px-2">{entry.followUp || entry.follow_up || entry.followUpDate || '–'}</td>
                                    </tr>
                                  ))}
                                </tbody>
                                {originalEntries.length > 0 && (
                                  <tfoot>
                                    <tr className="border-t border-slate-200 dark:border-white/10 font-black text-slate-800 dark:text-white">
                                      <td colSpan={3} className="py-2 px-2 text-right">Items total</td>
                                      <td className="py-2 px-2 text-right">{money(totals.deptFee)}</td>
                                      <td className="py-2 px-2 text-right">{money(totals.serviceCharge)}</td>
                                      <td className="py-2 px-2" />
                                      <td className="py-2 px-2 text-right">{money(totals.itemsTotal)}</td>
                                      <td colSpan={3} className="py-2 px-2 text-left">
                                        {Math.abs(totals.reconciliationDifference) >= 0.01 ? (
                                          <span className="text-amber-600 dark:text-amber-300">Differs from bill total by {money(totals.reconciliationDifference)} — review, no records changed.</span>
                                        ) : (
                                          <span className="text-emerald-600">Matches bill total.</span>
                                        )}
                                      </td>
                                    </tr>
                                  </tfoot>
                                )}
                              </table>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination — no silent 30-bill cap */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-white/10 px-4 py-3 text-xs">
          <span className="font-semibold text-slate-500 dark:text-slate-400">
            Showing {pageSlice.from}–{pageSlice.to} of {filteredServices.length} bills · {PAGE_SIZE} per page
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pageSlice.page <= 1}
              onClick={() => setPage(pageSlice.page - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-1.5 font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft size={14} /> Prev
            </button>
            <span className="font-bold text-slate-600 dark:text-slate-300">Page {pageSlice.page} of {pageSlice.pageCount}</span>
            <button
              type="button"
              disabled={pageSlice.page >= pageSlice.pageCount}
              onClick={() => setPage(pageSlice.page + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-1.5 font-bold text-slate-700 dark:text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
