"use client";

import { confirmPopup } from "@/lib/components/AppPopup";
import DataTable from "@/app/components/DataTable";
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search, RefreshCw, Trash2,
  Smartphone, Calendar, ReceiptText
} from 'lucide-react';
import { formatINR, whatsappWebUrl } from '@/app/dashboard/lib/untouchedHelpers';
import { billNumberMapFromStorage } from '@/app/dashboard/lib/billNumber';
import {
  isRowTombstoned, makeBillingTombstone, readBillingTombstones,
  recordBillingTombstones,
} from '@/app/dashboard/lib/billingLedger';

interface SavedBill {
  id: string;
  displayBillNumber?: string;
  customerName: string;
  mobile: string;
  date: string;
  staffName: string;
  pendingCount: string;
  amount: number;
  paidAmount: number;
  balance: number;
  items: { name: string; qty?: number; srvChg?: number; walletChg?: number }[];
}

const getToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const dateKey = (value: string) => {
  const match = value.match(/(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})/);
  if (match) return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
};

export default function SavedBillsPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedDate, setSelectedDate] = useState(''); // '' = all dates: older pending drafts must not hide
  const [savedBills, setSavedBills] = useState<SavedBill[]>([]);

  // LocalStorage-ൽ നിന്ന് ഡാറ്റ എടുക്കുന്ന ഫങ്ക്ഷൻ (Role-based filtering ഉൾപ്പെടുത്തി)
  const fetchBills = () => {
    if (typeof window !== 'undefined') {
      // നിലവിൽ ലോഗിൻ ചെയ്ത യൂസറെ കണ്ടെത്തുക
      const storedUser = localStorage.getItem('loggedInUser');
      let currentUser: any = { username: 'Admin User', role: 'admin' };
      try { if (storedUser) currentUser = JSON.parse(storedUser); } catch { /* keep default */ }

      // Service Entry saves drafts in savedBillsList.
      // Keep savedBills as a legacy fallback so older data is still visible.
      const data =
        localStorage.getItem('savedBillsList') ||
        localStorage.getItem('savedBills');

      if (data) {
        try {
          const parsed = JSON.parse(data);
          if (Array.isArray(parsed)) {
            const billNumberById = billNumberMapFromStorage();
            // Drafts completed/deleted on another computer stay gone.
            const tombstones = readBillingTombstones();
            let billsList = parsed
              .filter((item: any) => !isRowTombstoned(
                { id: item?.id || item?.billId }, 'savedBillsList', tombstones))
              .map((item: any, index: number) => {
              const totalAmount = Number(
                item.totalAmount ??
                item.amount ??
                item.total ??
                0
              ) || 0;

              const balance = Number(
                item.balance ??
                item.pendingAmount ??
                item.owedAmount ??
                0
              ) || 0;

              return {
                id: item.id || item.billId || `bill-${index}-${Date.now()}`,
                displayBillNumber: item.displayBillNumber || billNumberById.get(String(item.id || item.billId || '')) || '',
                customerName: item.customerName || item.name || 'Customer',
                mobile: item.mobile || item.customerPhone || item.mobileNumber || 'N/A',
                date: item.date || item.dateTime || item.createdAt || new Date().toLocaleDateString(),
                staffName: item.staffName || item.staff || 'Admin User',
                pendingCount: item.pendingCount || (balance > 0 ? 'Pending' : 'Ready to Complete'),
                amount: totalAmount,
                paidAmount: Number(item.totalPaid ?? item.paidAmount ?? 0) || 0,
                balance,
                items: Array.isArray(item.items) ? item.items : [],
              };
            });

            // അഡ്മിൻ അല്ലെങ്കില്‍, സ്റ്റാഫിന്റെ പേര് വെച്ച് മാത്രം ഫിൽട്ടർ ചെയ്യുക
            if (String(currentUser.role || '').toLowerCase() !== 'admin') {
              const me = String(currentUser.username || currentUser.name || '').trim().toLowerCase();
              billsList = billsList.filter(
                (bill: SavedBill) => bill.staffName.trim().toLowerCase() === me
              );
            }
            billsList.sort((a: SavedBill, b: SavedBill) =>
              dateKey(b.date).localeCompare(dateKey(a.date)));

            setSavedBills(billsList);
          } else {
            setSavedBills([]);
          }
        } catch (e) {
          console.error("Error parsing saved bills", e);
          setSavedBills([]);
        }
      } else {
        setSavedBills([]);
      }
    }
  };

  // പേജ് ലോഡ് ആകുമ്പോൾ ഡാറ്റ ഫെച്ച് ചെയ്യുന്നു
  useEffect(() => {
    fetchBills();
  }, []);

  // റിഫ്രഷ് ബട്ടൺ ലോജിക്
  const handleRefresh = () => {
    setIsRefreshing(true);
    fetchBills();
    setTimeout(() => {
      setIsRefreshing(false);
    }, 500);
  };

  // ഫിൽറ്റർ ലോജിക്
  const filteredBills = savedBills.filter(bill => {
    const matchesSearch =
      bill.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      bill.mobile.includes(searchQuery) ||
      bill.staffName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (bill.displayBillNumber || '').toLowerCase().includes(searchQuery.toLowerCase());
    return matchesSearch && (!selectedDate || dateKey(bill.date) === selectedDate);
  });

  const totalPendingAmount = filteredBills.reduce((sum, b) => sum + b.amount, 0);
  const totalBalance = filteredBills.reduce((sum, b) => sum + Math.max(b.balance, 0), 0);

  const handleDeleteDraft = async (bill: SavedBill) => {
    if (!await confirmPopup(`Delete saved draft bill for ${bill.customerName} (${formatINR(bill.amount)})?\n\nThis only removes the draft. No wallet/customer amount was counted for a draft.`)) return;
    try {
      for (const key of ['savedBillsList', 'savedBills']) {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          localStorage.setItem(key, JSON.stringify(
            list.filter((b: any) => String(b?.id || b?.billId || '') !== String(bill.id))));
        }
      }
      // Scoped tombstone stops the central merge resurrecting this draft
      // WITHOUT deletedBillIds, which would also kill the completed bill
      // if another computer had already completed this draft.
      recordBillingTombstones([makeBillingTombstone('savedBillsList', String(bill.id), {
        billId: String(bill.id), reason: 'draft-deleted',
      })]);
    } catch (e) { console.error('Delete draft failed', e); }
    setSavedBills((cur) => cur.filter((b) => b.id !== bill.id));
  };

  return (
    <div className="luxury-portal tool-page-rise staff-fill mx-auto w-full max-w-[1500px] space-y-5 p-4 sm:p-5 lg:p-6">
      
      <div className="relative flex flex-col items-start justify-between gap-5 overflow-hidden rounded-[30px] border border-violet-400/20 bg-gradient-to-br from-slate-950 via-violet-950 to-indigo-950 p-6 text-white shadow-[0_22px_55px_rgba(15,23,42,0.2)] sm:p-7 md:flex-row md:items-center">
        <div className="flex items-center gap-4">
          <span className="luxury-float rounded-2xl border border-white/10 bg-white/10 p-3 backdrop-blur-xl">
            <ReceiptText size={28} />
          </span>
          <div>
            <h3 className="text-2xl font-black tracking-tight text-white sm:text-3xl">Saved Bills</h3>
            <p className="mt-1 text-xs font-medium text-violet-200/80">
              Draft bills waiting for final processing — tap Complete Bill to resume in Service Entry
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-2xl border border-white/10 bg-white/10 px-5 py-3 backdrop-blur-xl">
            <p className="text-[10px] font-black uppercase tracking-wider text-violet-200">Pending Total</p>
            <p className="text-xl font-black">{formatINR(totalPendingAmount)}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/10 px-5 py-3 backdrop-blur-xl">
            <p className="text-[10px] font-black uppercase tracking-wider text-violet-200">Balance to Collect</p>
            <p className="text-xl font-black">{formatINR(totalBalance)}</p>
          </div>
          <button
            onClick={handleRefresh}
            className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-xs font-black transition hover:bg-white/20 active:scale-95"
          >
            <RefreshCw size={14} className={isRefreshing ? "animate-spin" : ""} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center pt-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-slate-700 tracking-tight">Pending Bills</span>
          <span className="px-2 py-0.5 bg-violet-100 text-violet-700 text-xs font-black rounded-md">
            {filteredBills.length}
          </span>
        </div>

        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            {[['', 'All Dates'], [getToday(), 'Today']].map(([value, label]) => (
              <button key={label} type="button" onClick={() => setSelectedDate(value)}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-black transition ${selectedDate === value ? 'bg-violet-600 text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50'}`}>
                {label}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-500">
            <Calendar size={14} />
            <span className="sr-only">Saved bills date</span>
            <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="bg-transparent text-xs text-slate-600 outline-none" />
          </label>
          <div className="relative w-full sm:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input 
            type="text"
            placeholder="Search customer, mobile..."
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-violet-500 shadow-sm transition"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          </div>
        </div>
      </div>

      {/* Draft list — shared advanced DataTable; row click shows items.
          Date/search filters above stay; Amount/Balance totals sum the
          filtered drafts exactly as the header cards do. */}
      <div className="staff-fill-main">
        <DataTable
          rows={filteredBills}
          rowKey={(bill) => bill.id}
          storageKey="saved-bills"
          emptyText="No pending draft bills found."
          pageSize={25}
          minTableWidth={980}
          groupOptions={[
            { key: "staff", label: "Staff", value: (bill) => bill.staffName },
            { key: "date", label: "Date", value: (bill) => dateKey(bill.date) || bill.date },
          ]}
          columns={[
            {
              key: "customer", label: "Customer", sortable: true,
              sortValue: (bill) => bill.customerName,
              render: (bill) => (
                <span className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-black uppercase text-white shadow-inner">
                    {bill.customerName.charAt(0)}
                  </span>
                  <span className="font-bold capitalize tracking-tight text-slate-800">{bill.customerName}</span>
                </span>
              ),
            },
            {
              key: "bill", label: "Bill", sortable: true,
              sortValue: (bill) => bill.displayBillNumber || bill.id,
              render: (bill) => bill.displayBillNumber
                ? <span className="rounded bg-violet-100 px-2 py-0.5 text-[10px] font-bold tracking-wide text-violet-700" title={bill.id}>Bill {bill.displayBillNumber}</span>
                : "—",
            },
            {
              key: "mobile", label: "Mobile", sortable: true,
              sortValue: (bill) => bill.mobile,
              render: (bill) => (
                <span className="flex items-center gap-1 text-xs font-semibold text-slate-400">
                  <Smartphone size={12} className="text-slate-300" /> {bill.mobile}
                </span>
              ),
            },
            {
              key: "date", label: "Date", sortable: true,
              sortValue: (bill) => dateKey(bill.date),
              render: (bill) => (
                <span className="flex items-center gap-1 text-xs font-semibold text-slate-400">
                  <Calendar size={12} className="text-slate-300" /> {bill.date}
                </span>
              ),
            },
            {
              key: "staff", label: "Staff", sortable: true,
              sortValue: (bill) => bill.staffName,
              render: (bill) => (
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">{bill.staffName}</span>
              ),
            },
            {
              key: "status", label: "Status", sortable: true,
              sortValue: (bill) => bill.pendingCount,
              render: (bill) => (
                <span className="rounded-lg border border-amber-100 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">{bill.pendingCount}</span>
              ),
            },
            {
              key: "amount", label: "Amount", align: "right", sortable: true,
              sortValue: (bill) => bill.amount,
              total: (bill) => bill.amount,
              render: (bill) => <span className="text-xs font-black text-slate-700">{formatINR(bill.amount)}</span>,
            },
            {
              key: "balance", label: "Balance", align: "right", sortable: true,
              sortValue: (bill) => Math.max(bill.balance, 0),
              total: (bill) => Math.max(bill.balance, 0),
              render: (bill) => <span className="font-black text-rose-600">{formatINR(Math.max(bill.balance, 0))}</span>,
            },
            {
              key: "actions", label: "Actions", hideable: false,
              render: (bill) => (
                <span className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={(e) => { e.stopPropagation(); router.push(`/dashboard/service-entry?resume=${bill.id}`); }}
                    className="cursor-pointer rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 active:scale-95"
                  >
                    Complete Bill
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); void handleDeleteDraft(bill); }}
                    className="rounded-xl border border-rose-200 bg-rose-50 p-2 text-rose-500 transition hover:bg-rose-100 hover:text-rose-700"
                    title="Delete draft"
                    aria-label="Delete draft"
                  >
                    <Trash2 size={15} />
                  </button>
                </span>
              ),
            },
          ]}
          expandRender={(bill) => (
            <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-4 text-xs">
              {bill.items.length > 0 ? (
                <ul className="space-y-1.5">
                  {bill.items.map((item, idx) => (
                    <li key={idx} className="flex items-center justify-between font-semibold text-slate-600">
                      <span>{item.name}{item.qty ? ` × ${item.qty}` : ''}</span>
                      <span className="font-black text-slate-800">{formatINR((Number(item.srvChg || 0) + Number(item.walletChg || 0)) * Number(item.qty || 1))}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="font-semibold text-slate-400">No service items saved in this draft.</p>
              )}
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 border-t border-violet-100 pt-3 font-bold text-slate-600">
                <span>Total: <b className="text-slate-900">{formatINR(bill.amount)}</b></span>
                <span>Paid: <b className="text-emerald-600">{formatINR(bill.paidAmount)}</b></span>
                <span>Balance: <b className="text-rose-600">{formatINR(Math.max(bill.balance, 0))}</b></span>
                {bill.mobile && bill.mobile !== 'N/A' && (
                  <a href={whatsappWebUrl(bill.mobile)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="font-black text-emerald-700 hover:underline">
                    WhatsApp customer
                  </a>
                )}
              </div>
            </div>
          )}
        />
      </div>

    </div>
  );
}
