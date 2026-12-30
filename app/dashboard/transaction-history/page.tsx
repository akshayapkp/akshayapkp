"use client";

import { confirmPopup } from "@/lib/components/AppPopup";
import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { Search, RotateCcw, ArrowUpRight, ArrowDownLeft, Calendar, RefreshCw, Trash2 } from 'lucide-react';
import { billNumberMapFromStorage } from '@/app/dashboard/lib/billNumber';
import { formatINR } from '@/app/dashboard/lib/untouchedHelpers';
import DataTable from "@/app/components/DataTable";

interface TransactionItem {
  id: string;
  dateTime: string; // e.g., "10-07-2026 12:40" or ISO format
  walletName: string;
  type: 'IN' | 'OUT' | 'UPDATE';
  amount: number;
  balanceAfter: number;
  description: string;
  staffName: string;
  billId?: string;
  displayBillNumber?: string;
}

const transactionDateKey = (value: unknown): string => {
  const raw = String(value ?? '').trim();
  if (!raw) return '';

  const formatDateKey = (year: number, month: number, day: number): string => {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      !Number.isInteger(year) ||
      !Number.isInteger(month) ||
      !Number.isInteger(day) ||
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return '';
    }

    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };

  const isoMatch = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T\s])/);
  if (isoMatch) {
    return formatDateKey(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const numericMatch = raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:$|[,\s])/);
  if (numericMatch) {
    // Legacy transaction dates use the Indian day/month/year convention.
    return formatDateKey(Number(numericMatch[3]), Number(numericMatch[2]), Number(numericMatch[1]));
  }

  const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const dayFirstMonthName = raw.match(/^(\d{1,2})\s+([a-z]{3,9})\.?\s+(\d{4})/i);
  if (dayFirstMonthName) {
    const month = monthNames.indexOf(dayFirstMonthName[2].slice(0, 3).toLowerCase()) + 1;
    return formatDateKey(Number(dayFirstMonthName[3]), month, Number(dayFirstMonthName[1]));
  }

  const monthFirstName = raw.match(/^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/i);
  if (monthFirstName) {
    const month = monthNames.indexOf(monthFirstName[1].slice(0, 3).toLowerCase()) + 1;
    return formatDateKey(Number(monthFirstName[3]), month, Number(monthFirstName[2]));
  }

  return '';
};

function TransactionHistoryContent() {
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const billNumberById = useMemo(() => {
    try { return billNumberMapFromStorage(); } catch { return new Map<string, string>(); }
  }, [transactions]);
  const getToday = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState(getToday);
  const [toDate, setToDate] = useState(getToday);
  const [isMounted, setIsMounted] = useState(false);
  const [currentStaff, setCurrentStaff] = useState('');
  const [currentRole, setCurrentRole] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'IN' | 'OUT' | 'UPDATE'>('ALL');

  // LocalStorage-ൽ നിന്ന് ഇടപാടുകൾ ലോഡ് ചെയ്യുക
  const loadTransactions = () => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('walletTransactions');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const savedBills = JSON.parse(localStorage.getItem('savedBillsList') || '[]');
            const creditBills = JSON.parse(localStorage.getItem('smart_akshaya_bills') || '[]');
            const allBills = [...savedBills, ...creditBills];

            const normalized = parsed.map((tx: any) => {
              const dateTime = tx.dateTime || tx.date || tx.timestamp || tx.createdAt || '';
              let billId = tx.billId || tx.billNumber || '';

              if (!billId) {
                const description = String(tx.description || '').toLowerCase();
                // Legacy transactions without a bill ID must not be attached to
                // the first vaguely matching bill: the same customer/service can
                // appear on several dates. Only backfill when the description
                // identifies exactly one candidate bill; ambiguous rows remain
                // unlinked for manual review instead of corrupting bill history.
                const matchedBills = allBills.filter((bill: any) => {
                  const customer = String(bill.customerName || '').trim().toLowerCase();
                  const customerMatch = customer.length > 0 && description.includes(customer);
                  const itemNames = Array.isArray(bill.items)
                    ? bill.items
                        .map((item: any) => String(item?.name || '').trim().toLowerCase())
                        .filter((name: string) => name.length >= 4)
                    : [];
                  const serviceMatch = itemNames.some((name: string) => description.includes(name));
                  return customerMatch || serviceMatch;
                });
                const uniqueBillIds = Array.from(new Set(
                  matchedBills
                    .map((bill: any) => String(bill.billId || bill.billNumber || bill.id || '').trim())
                    .filter(Boolean)
                ));
                billId = uniqueBillIds.length === 1 ? uniqueBillIds[0] : '';
              }

              return {
                ...tx,
                dateTime,
                billId,
                staffName: tx.staffName || tx.staff || 'Admin'
              };
            });

            // Older credit bills were saved in smart_akshaya_bills but did not
            // always create a walletTransactions record. Rebuild the missing
            // credit history entries from the credit-bill source of truth.
            const creditTransactions: TransactionItem[] = creditBills
              .filter((bill: any) => Number(bill.owedAmount ?? 0) > 0)
              .map((bill: any) => {
                const creditBillId = String(
                  bill.billId || bill.billNumber || bill.id || ''
                );
                const creditDateTime =
                  bill.dateTime ||
                  bill.date ||
                  new Date().toLocaleString('en-GB', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                  });

                return {
                  id: `TX-CREDIT-${creditBillId}`,
                  walletId: 'CREDIT',
                  walletName: 'Customer Credit',
                  type: 'UPDATE',
                  amount: Number(bill.owedAmount || bill.totalAmount || 0),
                  balanceAfter: Number(bill.owedAmount || 0),
                  description: `Credit Bill: ${bill.customerName || 'Walk-in'}`,
                  dateTime: creditDateTime,
                  staffName: bill.staffName || 'Admin',
                  billId: creditBillId,
                };
              })
              .filter((tx: TransactionItem) => tx.billId);

            const existingCreditBillIds = new Set(
              normalized
                .filter(
                  (tx: any) =>
                    String(tx.walletName || '').toLowerCase() === 'customer credit' ||
                    String(tx.description || '').toLowerCase().startsWith('credit bill:')
                )
                .map((tx: any) => String(tx.billId || ''))
                .filter(Boolean)
            );

            const missingCreditTransactions = creditTransactions.filter(
              (tx) => !existingCreditBillIds.has(String(tx.billId || ''))
            );

            const mergedTransactions = [
              ...missingCreditTransactions,
              ...normalized,
            ];

            localStorage.setItem(
              'walletTransactions',
              JSON.stringify(mergedTransactions)
            );
            setTransactions(mergedTransactions);
            return;
          }
        } catch (e) {
          console.error("Failed to parse transactions", e);
        }
      } else {
        const creditBills = JSON.parse(
          localStorage.getItem('smart_akshaya_bills') || '[]'
        );

        const recoveredCreditTransactions: TransactionItem[] = creditBills
          .filter((bill: any) => Number(bill.owedAmount ?? 0) > 0)
          .map((bill: any) => {
            const creditBillId = String(
              bill.billId || bill.billNumber || bill.id || ''
            );
            return {
              id: `TX-CREDIT-${creditBillId}`,
              walletId: 'CREDIT',
              walletName: 'Customer Credit',
              type: 'UPDATE',
              amount: Number(bill.owedAmount || bill.totalAmount || 0),
              balanceAfter: Number(bill.owedAmount || 0),
              description: `Credit Bill: ${bill.customerName || 'Walk-in'}`,
              dateTime:
                bill.dateTime ||
                bill.date ||
                new Date().toLocaleString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: true,
                }),
              staffName: bill.staffName || 'Admin',
              billId: creditBillId,
            };
          })
          .filter((tx: TransactionItem) => tx.billId);

        if (recoveredCreditTransactions.length > 0) {
          localStorage.setItem(
            'walletTransactions',
            JSON.stringify(recoveredCreditTransactions)
          );
          setTransactions(recoveredCreditTransactions);
        } else {
          setTransactions([]);
        }
      }
    }
  };

  // പഴയ എല്ലാ ഹിസ്റ്ററിയും ക്ലിയർ ചെയ്യാനുള്ള ഫങ്ഷൻ
  const clearAllHistory = async () => {
    if (await confirmPopup("നിങ്ങൾക്ക് പഴയ എല്ലാ ട്രാൻസാക്ഷൻ ഹിസ്റ്ററിയും മായ്ച്ചു കളയണമോ?")) {
      localStorage.removeItem('walletTransactions');
      setTransactions([]);
    }
  };

  useEffect(() => {
    setIsMounted(true);

    try {
      const storedUser = localStorage.getItem('loggedInUser');
      if (storedUser) {
        const parsedUser = JSON.parse(storedUser);
        setCurrentStaff(String(parsedUser.username || parsedUser.name || ''));
        setCurrentRole(String(parsedUser.role || '').toLowerCase());
      }
    } catch (error) {
      console.error('Failed to read loggedInUser', error);
    }

    loadTransactions();
  }, []);

  // Search & Date Filter Logic
  const filteredTransactions = transactions.filter((tx) => {
    const query = searchQuery.toLowerCase();

    const normalizedRole = String(currentRole || '').trim().toLowerCase();
    const normalizedStaff = String(currentStaff || '').trim().toLowerCase();
    const isAdmin =
      normalizedRole.includes('admin') ||
      normalizedStaff === 'admin' ||
      normalizedStaff === 'admin user';

    const matchesStaff = isAdmin
      ? true
      : normalizedStaff !== '' &&
        String(tx.staffName || '').trim().toLowerCase() === normalizedStaff;

    if (!matchesStaff) return false;
    
    // Null-safe String Search
    if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
    const matchesSearch =
      String(tx.amount ?? '').includes(query) ||
      (tx.walletName || '').toLowerCase().includes(query) ||
      (tx.description || '').toLowerCase().includes(query) ||
      (tx.staffName || '').toLowerCase().includes(query) ||
      (tx.billId || '').toLowerCase().includes(query) ||
      (billNumberById.get(tx.billId || '') || '').toLowerCase().includes(query);

    let matchesDate = true;

    if (fromDate || toDate) {
      const txDateKey = transactionDateKey(tx.dateTime);
      // Exclude unknown/malformed dates while a date range is active; allowing
      // them through would make old records appear in today's results.
      matchesDate =
        txDateKey !== '' &&
        (!fromDate || txDateKey >= fromDate) &&
        (!toDate || txDateKey <= toDate);
    }

    return matchesSearch && matchesDate;
  });

  // Calculate Totals
  const totalIn = filteredTransactions
    .filter(t => t.type === 'IN')
    .reduce((sum, t) => sum + (t.amount || 0), 0);

  const totalOut = filteredTransactions
    .filter(t => t.type === 'OUT')
    .reduce((sum, t) => sum + (t.amount || 0), 0);
  const netTotal = totalIn - totalOut;
  const isAdminUser =
    currentRole.includes('admin') ||
    currentStaff.trim().toLowerCase() === 'admin' ||
    currentStaff.trim().toLowerCase() === 'admin user';

  if (!isMounted) return null;

  return (
    <div className="luxury-portal tool-page-rise staff-fill mx-auto w-full max-w-[1500px] select-none space-y-5 p-4 font-sans sm:p-5 lg:p-6">
      
      {/* Header Banner */}
      <div className="relative flex flex-col items-start justify-between gap-6 overflow-hidden rounded-[30px] border border-emerald-400/20 bg-gradient-to-br from-slate-950 via-emerald-950 to-slate-900 p-6 text-white shadow-[0_22px_55px_rgba(15,23,42,0.2)] sm:p-7 md:flex-row md:items-center">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">Transaction History</h1>
          <p className="mt-1 text-xs font-medium text-emerald-200/80">
            All incoming and outgoing wallet transactions{isAdminUser ? '' : ' — your entries only'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <div className="h-full rounded-2xl border border-white/10 bg-white/10 px-5 py-3 backdrop-blur-xl">
            <p className="text-[10px] font-black uppercase tracking-wider text-emerald-200">Total In</p>
            <p className="mt-0.5 text-2xl font-black">{formatINR(totalIn)}</p>
          </div>
          <div className="h-full rounded-2xl border border-white/10 bg-white/10 px-5 py-3 backdrop-blur-xl">
            <p className="text-[10px] font-black uppercase tracking-wider text-rose-200">Total Out</p>
            <p className="mt-0.5 text-2xl font-black">{formatINR(totalOut)}</p>
          </div>
          <div className="h-full rounded-2xl border border-white/10 bg-white/10 px-5 py-3 backdrop-blur-xl">
            <p className="text-[10px] font-black uppercase tracking-wider text-cyan-200">Net ({filteredTransactions.length} entries)</p>
            <p className={`mt-0.5 text-2xl font-black ${netTotal < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>{formatINR(netTotal)}</p>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {([
          ['Today', () => { const t = getToday(); setFromDate(t); setToDate(t); }],
          ['This Month', () => { const n = new Date(); setFromDate(`${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-01`); setToDate(getToday()); }],
          ['All Dates', () => { setFromDate(''); setToDate(''); }],
        ] as [string, () => void][]).map(([label, apply]) => (
          <button key={label} type="button" onClick={apply}
            className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-[11px] font-black text-slate-600 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700">
            {label}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-slate-200" />
        {(['ALL', 'IN', 'OUT', 'UPDATE'] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTypeFilter(t)}
            className={`rounded-full px-3.5 py-1.5 text-[11px] font-black transition ${typeFilter === t ? 'bg-emerald-600 text-white shadow-md shadow-emerald-500/25' : 'border border-slate-200 bg-white text-slate-600 shadow-sm hover:bg-emerald-50 hover:text-emerald-700'}`}>
            {t === 'ALL' ? 'All Types' : t}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row gap-3 items-center justify-between">
        
        {/* Search Input */}
        <div className="relative w-full md:w-1/2">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input
            type="text"
            placeholder="Search by wallet, staff, description, or bill ID..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500 outline-none transition"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {/* Date Inputs & Clear Actions */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-sm">
            <Calendar size={16} className="text-slate-400" />
            <input
              type="date"
              className="bg-transparent outline-none text-xs text-slate-600 font-medium cursor-pointer"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
            <span className="text-slate-400 text-xs">to</span>
            <input
              type="date"
              className="bg-transparent outline-none text-xs text-slate-600 font-medium cursor-pointer"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>

          {/* Reset Filters Button */}
          <button 
            onClick={() => {
              const today = getToday();
              setSearchQuery('');
              setTypeFilter('ALL');
              setFromDate(today);
              setToDate(today);
              loadTransactions();
            }}
            title="Reset Filters & Refresh"
            className="p-2.5 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-xl transition cursor-pointer"
          >
            <RotateCcw size={18} />
          </button>

          {/* Clear All History Button — admin only (destructive) */}
          {isAdminUser && (
          <button 
            onClick={clearAllHistory}
            title="Clear All History"
            className="p-2.5 border border-rose-200 hover:bg-rose-50 text-rose-600 rounded-xl transition cursor-pointer flex items-center gap-1 font-semibold text-xs px-3"
          >
            <Trash2 size={16} /> Clear All
          </button>
          )}
        </div>

      </div>

      {/* Transactions Table */}
      <div className="staff-fill-main bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <DataTable
          rows={filteredTransactions}
          rowKey={(tx, i) => `${tx.id}-${i}`}
          storageKey="transaction-history"
          emptyText="No transactions found"
          totalLabel="ആകെ Net"
          pageSize={50}
          minTableWidth={900}
          groupOptions={[
            { key: "wallet", label: "Wallet", value: (t) => t.walletName || "—" },
            { key: "type", label: "Type", value: (t) => t.type },
            { key: "date", label: "Date", value: (t) => transactionDateKey(t.dateTime) || "Unknown date" },
            { key: "staff", label: "Staff", value: (t) => t.staffName || "—" },
          ]}
          columns={[
            { key: "dateTime", label: "Date & Time", sortable: true,
              sortValue: (t) => `${transactionDateKey(t.dateTime)} ${t.dateTime || ""}`,
              render: (tx) => {
                const dateParts = tx.dateTime ? tx.dateTime.split(' ') : ['-', ''];
                return (
                  <span className="font-medium text-slate-800">
                    <span className="block text-xs font-bold">{dateParts[0]}</span>
                    <span className="mt-0.5 block text-[11px] text-slate-400">{dateParts.slice(1).join(' ')}</span>
                  </span>
                );
              } },
            { key: "wallet", label: "Wallet", sortable: true, sortValue: (t) => t.walletName || "",
              render: (tx) => <span className="font-bold text-slate-700">{tx.walletName}</span> },
            { key: "type", label: "Type", sortable: true, sortValue: (t) => t.type,
              render: (tx) => (
                <>
                  {tx.type === 'OUT' && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-100 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-600">
                      <ArrowUpRight size={13} /> OUT
                    </span>
                  )}
                  {tx.type === 'IN' && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-600">
                      <ArrowDownLeft size={13} /> IN
                    </span>
                  )}
                  {tx.type === 'UPDATE' && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-100 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-600">
                      <RefreshCw size={12} /> UPDATE
                    </span>
                  )}
                </>
              ) },
            // Signed total = Net card above (IN +, OUT −); UPDATE rows are
            // credit-owed markers, excluded from IN/OUT, so they add ₹0.
            { key: "amount", label: "Amount", menuLabel: "Amount — Net total (IN − OUT, UPDATE excluded)",
              align: "right", sortable: true, sortValue: (t) => t.amount || 0,
              total: (t) => (t.type === 'IN' ? (t.amount || 0) : t.type === 'OUT' ? -(t.amount || 0) : 0),
              totalFormat: (v) => formatINR(v),
              render: (tx) => (
                <span>
                  <span className="block font-black text-slate-800">
                    ₹{(tx.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-400">
                    Bal: ₹{(tx.balanceAfter || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </span>
              ) },
            { key: "description", label: "Description", sortable: true, sortValue: (t) => t.description || "",
              render: (tx) => <span className="text-xs font-medium leading-relaxed text-slate-600">{tx.description || '-'}</span> },
            { key: "staff", label: "Staff & Bill ID", sortable: true, sortValue: (t) => t.staffName || "",
              render: (tx) => (
                <span className="text-xs">
                  <span className="block font-bold text-slate-700">{tx.staffName || '-'}</span>
                  <span className="mt-0.5 block text-slate-400" title={tx.billId || ''}>{billNumberById.get(tx.billId || '') || tx.billId || '-'}</span>
                </span>
              ) },
          ]}
        />
      </div>

    </div>
  );
}

export default function TransactionHistoryPage() {
  return (
    <Suspense fallback={<div className="p-6 text-center text-slate-500">Loading history...</div>}>
      <TransactionHistoryContent />
    </Suspense>
  );
}
