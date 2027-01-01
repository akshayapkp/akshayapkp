"use client";

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { 
  CreditCard, Search, RefreshCw, Download,
  User, Phone, ChevronDown, AlertCircle, ShieldCheck, MessageCircle
} from 'lucide-react';
import { showPopup, confirmPopup } from "@/lib/components/AppPopup";
import DataTable from "@/app/components/DataTable";
import { supabase } from '@/lib/supabase';
import {
  deleteBillEverywhere, isRowTombstoned, readBillingTombstones,
} from '@/app/dashboard/lib/billingLedger';
import { billNumberMapFromStorage } from '@/app/dashboard/lib/billNumber';
import { normalizeLocalDateKey } from '@/app/dashboard/staff-performance/utils';
import {
  creditBillRef,
  creditCustomerName,
  creditMobile,
  creditStaffDisplayName,
  creditStaffValues,
  isOutstandingCreditBill,
} from '@/lib/credit-bills';

import { formatINR, whatsappWebUrl } from '@/app/dashboard/lib/untouchedHelpers';
import {
  CREDIT_ACCESS_KEY,
  CREDIT_ACCESS_ROW_ID,
  CREDIT_ALL_STAFF_FEATURE,
  canViewAllStaffCredits,
  mergePermissions,
} from '@/lib/feature-permissions';

interface CreditBill {
  id: string;
  billNumber?: string;
  displayBillNumber?: string;
  customerName: string;
  mobileNumber: string;
  date: string;
  staffName: string;
  status: string;
  totalAmount: number;
  paidAmount: number;
  owedAmount: number;
  items: { name: string; qty?: number; srvChg?: number; walletChg?: number }[];
}

function CreditDetailsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [bills, setBills] = useState<CreditBill[]>([]);
  const getToday = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };

  // Customer Details "Credit" button lands here pre-searched by mobile.
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') || '');
  // Outstanding credit must show in full by default — older owed bills
  // were hidden by the old today-only default.
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [preset, setPreset] = useState('all');
  const [isAdmin, setIsAdmin] = useState(false);
  const [accountantCanViewAll, setAccountantCanViewAll] = useState(false);
  const [canViewAll, setCanViewAll] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState('ALL');
  const [staffList, setStaffList] = useState<string[]>([]);
  const [savingAccess, setSavingAccess] = useState(false);
  const [accessLoaded, setAccessLoaded] = useState(false);

  // Admin controls whether Accountant users can see all staff credit data.
  // Admin always sees all credit data. Accountant defaults to own data until
  // the admin explicitly enables the shared view.
  useEffect(() => {
    let cancelled = false;

    const loadCreditAccess = async () => {
      const storedUser = localStorage.getItem('loggedInUser');
      const currentUser = storedUser
        ? JSON.parse(storedUser)
        : { username: 'Admin User', role: 'admin' };

      const role = String(currentUser?.role || '').trim().toLowerCase();
      const admin = role === 'admin';
      let enabled = false;

      if (cancelled) return;
      setIsAdmin(admin);

      // All-staff view: admin always; otherwise the Feature
      // Permissions grant "Credit — View All Staff Credits & Verify"
      // for this role, or the older accountant-only toggle below.
      let viewAll = admin;
      try {
        const [permRow, legacyRow] = await Promise.all([
          supabase.from('feature_permissions').select('permissions').eq('id', 1).maybeSingle(),
          supabase.from('feature_permissions').select('permissions').eq('id', CREDIT_ACCESS_ROW_ID).maybeSingle(),
        ]);
        const settings = legacyRow.data?.permissions as any;
        enabled =
          !legacyRow.error &&
          settings?.storageKey === CREDIT_ACCESS_KEY &&
          settings?.data?.accountantCanViewAll === true;
        viewAll = canViewAllStaffCredits(
          mergePermissions(permRow.data?.permissions), role, enabled);
        if (!cancelled) {
          setAccountantCanViewAll(enabled);
          setCanViewAll(viewAll);
          setAccessLoaded(true);
        }
      } catch {
        if (!cancelled) {
          setAccountantCanViewAll(false);
          setCanViewAll(admin);
          setAccessLoaded(true);
        }
      }

      let registeredStaffNames: string[] = [];

      try {
        const { data: staffRows, error: staffError } = await supabase
          .from('staff')
          .select('name')
          .order('created_at', { ascending: true });

        if (!staffError && Array.isArray(staffRows)) {
          registeredStaffNames = staffRows
            .map((row: any) => String(row?.name || '').trim())
            .filter(Boolean);
        }
      } catch {
        registeredStaffNames = [];
      }

      const normalizeStaffName = (value: unknown) =>
        String(value ?? '').trim().replace(/\\s+/g, ' ').toLowerCase();

      const registeredStaffSet = new Set(
        registeredStaffNames.map(normalizeStaffName)
      );

      const savedBills = localStorage.getItem('smart_akshaya_bills');
      let parsed: any[] = [];

      try {
        parsed = savedBills ? JSON.parse(savedBills) : [];
      } catch {
        parsed = [];
      }

      // Only staff that currently exist in Staff Management are allowed to
      // appear in Credit Details. Old/deleted staff such as demo names are
      // therefore hidden from both the dropdown and the bill list.
      // Same rule as the dashboard credit popup: owed money AND
      // identifiable details (customer/mobile/bill number under any
      // field-name variant). Empty-shell phantom records never list
      // here either; real credits are normalised so variant field
      // names display and total exactly as before.
      const billNumberById = billNumberMapFromStorage();
      const creditTombstones = readBillingTombstones();
      const creditOnly: CreditBill[] = Array.isArray(parsed)
        ? parsed
            // Settled/deleted credits never resurrect from a stale sync.
            .filter((b: any) => !isRowTombstoned(b, 'smart_akshaya_bills', creditTombstones))
            .filter(
              (b: any) =>
                isOutstandingCreditBill(b) &&
                // If the staff register could not be loaded (offline /
                // empty), never hide every credit — show the bills with
                // their recorded staff name instead.
                (registeredStaffSet.size === 0 ||
                  creditStaffValues(b).some((value) =>
                    registeredStaffSet.has(normalizeStaffName(value))
                  ))
            )
            .map((b: any) => ({
              id: creditBillRef(b),
              billNumber: creditBillRef(b) || undefined,
              displayBillNumber: b?.displayBillNumber || billNumberById.get(creditBillRef(b)) || undefined,
              customerName: creditCustomerName(b) || 'Customer',
              mobileNumber: creditMobile(b),
              date: b?.date || b?.dateTime || b?.createdAt || '',
              staffName:
                registeredStaffNames.find((name) =>
                  creditStaffValues(b).some(
                    (value) => normalizeStaffName(value) === normalizeStaffName(name)
                  )
                ) || creditStaffDisplayName(b),
              status: b?.status || 'Credit',
              totalAmount: Number(b?.totalAmount ?? b?.total ?? 0) || 0,
              paidAmount: Number(b?.paidAmount ?? b?.receivedAmount ?? 0) || 0,
              owedAmount: Number(b?.owedAmount || 0),
              items: Array.isArray(b?.items) ? b.items : [],
            }))
        : [];

      const allStaff = (registeredStaffNames.length > 0
        ? registeredStaffNames
        : Array.from(new Set(creditOnly.map((b) => b.staffName).filter(Boolean)))
      ).sort((a, b) => a.localeCompare(b));

      if (!cancelled) setStaffList(allStaff);

      const canSeeAll = viewAll;

      const visibleBills = canSeeAll
        ? creditOnly
        : creditOnly.filter((b: any) => {
            const mine = [currentUser?.username, currentUser?.name]
              .map(normalizeStaffName).filter(Boolean);
            return mine.includes(normalizeStaffName(b?.staffName));
          });

      if (!cancelled) setBills(visibleBills);
    };

    void loadCreditAccess();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleAccountantAccessToggle = async (enabled: boolean) => {
    if (!isAdmin) return;

    setSavingAccess(true);
    setAccountantCanViewAll(enabled);

    const payload = {
      storageKey: CREDIT_ACCESS_KEY,
      version: 1,
      data: {
        accountantCanViewAll: enabled,
      },
    };

    try {
      const { error: updateError } = await supabase
        .from('feature_permissions')
        .update({
          permissions: payload,
          updated_at: new Date().toISOString(),
        })
        .eq('id', CREDIT_ACCESS_ROW_ID);

      if (updateError) {
        const { error: insertError } = await supabase
          .from('feature_permissions')
          .insert({
            id: CREDIT_ACCESS_ROW_ID,
            permissions: payload,
            updated_at: new Date().toISOString(),
          });

        if (insertError) throw insertError;
      }

      // Keep Feature Permissions in sync: this toggle is the
      // accountant switch of the all-staff credit permission.
      try {
        const getRes = await fetch('/api/feature-permissions', { credentials: 'same-origin', cache: 'no-store' });
        const getData = await getRes.json().catch(() => ({}));
        if (getRes.ok) {
          const merged = mergePermissions(getData.permissions).map((item) =>
            item.featureName === CREDIT_ALL_STAFF_FEATURE
              ? { ...item, accountantAccess: enabled } : item);
          await fetch('/api/feature-permissions', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin', body: JSON.stringify({ permissions: merged }),
          });
          localStorage.setItem('role_feature_permissions', JSON.stringify(merged));
        }
      } catch { /* legacy toggle above already saved */ }
      setCanViewAll(true);
    } catch (error) {
      console.error('Failed to save credit access setting:', error);
      setAccountantCanViewAll(!enabled);
      showPopup('Credit access setting could not be saved. Please try again.', "error");
    } finally {
      setSavingAccess(false);
    }
  };

  // Filter Logic
  const filteredBills = bills.filter((bill) => {
    const matchesSearch = 
      bill.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      bill.mobileNumber.includes(searchQuery) ||
      bill.staffName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      bill.items.some((item) => String(item.name || '').toLowerCase().includes(searchQuery.toLowerCase())) ||
      (bill.displayBillNumber || '').toLowerCase().includes(searchQuery.toLowerCase());

    const billDateKey = normalizeLocalDateKey(bill.date);
    const matchesDate =
      (!startDate || (billDateKey !== '' && billDateKey >= startDate)) &&
      (!endDate || (billDateKey !== '' && billDateKey <= endDate));

    const matchesStaff =
      selectedStaff === 'ALL' || bill.staffName === selectedStaff;

    return matchesSearch && matchesDate && matchesStaff;
  });

  const totalBalanceOwed = filteredBills.reduce((acc, b) => acc + b.owedAmount, 0);
  const uniqueCustomers = new Set(filteredBills.map(b => `${b.mobileNumber}-${b.customerName.toLowerCase()}`)).size;
  const totalCreditBookings = filteredBills.length;

  const applyPreset = (value: string) => {
    setPreset(value);
    const today = getToday();
    if (value === 'all') { setStartDate(''); setEndDate(''); }
    else if (value === 'today') { setStartDate(today); setEndDate(today); }
    else if (value === 'month') {
      const now = new Date();
      setStartDate(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`);
      setEndDate(today);
    } else if (value === '30days') {
      const from = new Date(); from.setDate(from.getDate() - 29);
      setStartDate(`${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`);
      setEndDate(today);
    }
  };

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['Bill', 'Customer', 'Mobile', 'Date', 'Staff', 'Status', 'Total', 'Paid', 'Owed'],
      ...filteredBills.map((b) => [
        b.displayBillNumber || b.id, b.customerName, b.mobileNumber, b.date,
        b.staffName, b.status, b.totalAmount.toFixed(2),
        b.paidAmount.toFixed(2), b.owedAmount.toFixed(2),
      ]),
    ];
    const blob = new Blob(['\ufeff' + rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `credit-details-${getToday()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSettleBill = (bill: CreditBill) => {
    router.push(`/dashboard/service-entry?resume=${bill.id}`);
  };

  const handleDeleteBill = async (bill: CreditBill) => {
    const confirmed = await confirmPopup(
      `Delete this credit bill for ${bill.customerName} (₹${bill.owedAmount.toFixed(2)} owed)?\n\nWallet, customer and staff-performance amounts for this bill will be reversed and the bill removed everywhere.`
    , { danger: true });
    if (!confirmed) return;

    try {
      const savedBills = localStorage.getItem('smart_akshaya_bills');
      if (!savedBills) return;

      const parsed = JSON.parse(savedBills);
      if (!Array.isArray(parsed)) return;

      let staff = 'Admin';
      try { staff = JSON.parse(localStorage.getItem('loggedInUser') || '{}').username || staff; } catch {}
      deleteBillEverywhere(String(bill.id), staff);
      setBills((current) => current.filter((item) => String(item.id) !== String(bill.id)));
    } catch (error) {
      console.error('Failed to delete credit bill:', error);
      showPopup('Could not delete this credit bill. Please try again.', "error");
    }
  };

  return (
    <div className="luxury-portal tool-page-rise staff-fill mx-auto w-full max-w-[1500px] space-y-5 p-4 font-sans sm:p-5 lg:p-6">
      
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-[30px] border border-rose-400/20 bg-gradient-to-br from-slate-950 via-rose-950 to-indigo-950 p-6 text-white shadow-[0_22px_55px_rgba(15,23,42,0.2)] sm:p-7">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 relative z-10">
          <div className="flex items-center gap-4">
            <div className="rounded-2xl border border-white/10 bg-white/10 p-3 backdrop-blur-xl">
              <CreditCard className="w-8 h-8 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Credit Details</h1>
              <p className="text-xs font-medium text-rose-100/75 sm:text-sm">All staff credit & partial-payment bills</p>
            </div>
          </div>

          <div className="flex gap-4 w-full md:w-auto">
            <div className="bg-white/15 backdrop-blur-md px-6 py-3 rounded-2xl text-right border border-white/20 flex-1 md:flex-initial">
              <p className="text-xs uppercase tracking-wider text-white/80 font-semibold">Balance Owed</p>
              <p className="text-xl font-extrabold">₹ {totalBalanceOwed.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
            </div>
            <div className="bg-white/15 backdrop-blur-md px-6 py-3 rounded-2xl text-center border border-white/20 min-w-[100px]">
              <p className="text-xs uppercase tracking-wider text-white/80 font-semibold">Bookings</p>
              <p className="text-xl font-extrabold">{totalCreditBookings}</p>
            </div>
          </div>
        </div>
      </div>

      {isAdmin && (
        <div className="rounded-3xl border border-cyan-200 bg-cyan-50/70 p-5 shadow-sm dark:border-cyan-400/25 dark:bg-cyan-950/50">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <div className="rounded-2xl bg-cyan-600 p-3 text-white shadow-lg shadow-cyan-500/20">
                <ShieldCheck size={20} />
              </div>
              <div>
                <h2 className="text-sm font-black text-slate-800">Credit Details Access</h2>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  Control whether Accounting Staff can view and verify credit bills created by all staff.
                  The same switch is in Feature Permissions, where Staff / Online Staff can also be granted.
                </p>
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-white bg-white px-4 py-3 shadow-sm">
              <input
                type="checkbox"
                checked={accountantCanViewAll}
                disabled={savingAccess}
                onChange={(e) => void handleAccountantAccessToggle(e.target.checked)}
                className="h-5 w-5 accent-cyan-600"
              />
              <span className="text-xs font-extrabold text-slate-700">
                Accounting Staff: View All Staff Credits & Verify
              </span>
              {savingAccess && (
                <span className="text-[10px] font-semibold text-slate-400">Saving...</span>
              )}
            </label>
          </div>
        </div>
      )}

      {!isAdmin && accessLoaded && (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-xs font-semibold text-slate-600">
            {canViewAll
              ? 'Admin has enabled All Staff Credit Details for your role. Staff name is shown on every credit.'
              : 'You are currently viewing only your own Credit Details.'}
          </p>
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="flex items-center justify-between rounded-3xl border border-slate-200/80 bg-white/95 p-5 shadow-[0_10px_30px_rgba(15,23,42,0.06)] backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:shadow-lg">
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Balance Owed</p>
            <h3 className="text-2xl font-black text-slate-800">₹ {totalBalanceOwed.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</h3>
          </div>
          <div className="p-3 bg-red-50 rounded-xl text-red-500 font-bold text-lg">₹</div>
        </div>

        <div className="flex items-center justify-between rounded-3xl border border-slate-200/80 bg-white/95 p-5 shadow-[0_10px_30px_rgba(15,23,42,0.06)] backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:shadow-lg">
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Unique Customers</p>
            <h3 className="text-2xl font-black text-slate-800">{uniqueCustomers}</h3>
            <p className="text-xs text-slate-400 font-medium">with pending balance</p>
          </div>
          <div className="p-3 bg-purple-50 rounded-xl text-purple-500">
            <User size={22} />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-3xl border border-slate-200/80 bg-white/95 p-5 shadow-[0_10px_30px_rgba(15,23,42,0.06)] backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:shadow-lg">
          <div>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Credit Bookings</p>
            <h3 className="text-2xl font-black text-slate-800">{totalCreditBookings}</h3>
            <p className="text-xs text-slate-400 font-medium">unpaid / partial</p>
          </div>
          <div className="p-3 bg-amber-50 rounded-xl text-amber-500">
            <CreditCard size={22} />
          </div>
        </div>
      </div>

      {/* Filter & Main Card Area */}
      <div className="staff-fill-main rounded-3xl border border-slate-200/80 bg-white/95 p-5 shadow-[0_12px_35px_rgba(15,23,42,0.06)] backdrop-blur-xl sm:p-6">
        
        <div className="flex flex-col md:flex-row justify-between items-center gap-4 mb-6">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-red-500" />
            <h2 className="text-lg font-bold text-slate-800">Credit & Partial Bills</h2>
          </div>

          <div className="flex items-center gap-3">
            <button 
              onClick={() => { setSearchQuery(''); applyPreset('all'); setSelectedStaff('ALL'); }}
              className="p-2.5 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 transition"
              title="Reset Filters"
            >
              <RefreshCw size={18} />
            </button>
            <button onClick={exportCsv} disabled={filteredBills.length === 0} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-semibold text-xs hover:bg-slate-50 transition disabled:cursor-not-allowed disabled:opacity-50">
              <Download size={16} />
              Export CSV
            </button>
          </div>
        </div>

        {/* Filters Bar */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div className="relative md:col-span-1">
            <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
            <input 
              type="text"
              placeholder="Search customer, mobile, service..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 py-3 pl-10 pr-4 text-xs font-semibold outline-none transition-all focus:border-cyan-400 focus:bg-white focus:ring-4 focus:ring-cyan-500/10"
            />
          </div>

          <div className="relative">
            <input 
              type="date"
              value={startDate}
              onChange={(e) => { setStartDate(e.target.value); setPreset('custom'); }}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-600 focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>

          <div className="relative">
            <input 
              type="date"
              value={endDate}
              onChange={(e) => { setEndDate(e.target.value); setPreset('custom'); }}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-600 focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
          </div>

          <div className="flex gap-2">
            <select value={preset} onChange={(e) => applyPreset(e.target.value)} aria-label="Date preset" className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 focus:outline-none">
              <option value="all">All Dates</option>
              <option value="today">Today</option>
              <option value="month">This Month</option>
              <option value="30days">Last 30 Days</option>
              <option value="custom">Custom Range</option>
            </select>
            {canViewAll ? (
              <select
                value={selectedStaff}
                onChange={(e) => setSelectedStaff(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 focus:outline-none"
              >
                <option value="ALL">All Staff</option>
                {staffList.map((staff) => (
                  <option key={staff} value={staff}>{staff}</option>
                ))}
              </select>
            ) : (
              <div className="flex w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-500">
                My Credits Only
              </div>
            )}
          </div>
        </div>

        {/* Bill List — shared advanced DataTable; row click = Verify (items).
            Search/date/staff filters above stay; totals sum the filtered
            bills exactly as the header/metric cards do. */}
        <DataTable
          rows={filteredBills}
          rowKey={(bill) => bill.id}
          storageKey="credit-details"
          emptyText="No credit bills found."
          pageSize={25}
          minTableWidth={1020}
          groupOptions={[
            { key: "staff", label: "Staff", value: (bill) => bill.staffName },
            { key: "customer", label: "Customer", value: (bill) => bill.customerName },
          ]}
          columns={[
            {
              key: "customer", label: "Customer", sortable: true,
              sortValue: (bill) => bill.customerName,
              render: (bill) => (
                <span className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-pink-600 text-sm font-black uppercase text-white shadow-lg shadow-rose-500/20">
                    {bill.customerName.charAt(0)}
                  </span>
                  <span>
                    <span className="block font-bold text-slate-800">{bill.customerName}</span>
                    <span className="flex items-center gap-1 text-xs text-slate-400"><Phone size={12} /> {bill.mobileNumber}</span>
                  </span>
                </span>
              ),
            },
            {
              key: "bill", label: "Bill", sortable: true,
              sortValue: (bill) => bill.displayBillNumber || bill.id,
              render: (bill) => bill.displayBillNumber
                ? <span className="rounded bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700" title={bill.id}>Bill {bill.displayBillNumber}</span>
                : "—",
            },
            {
              key: "date", label: "Date", sortable: true,
              sortValue: (bill) => normalizeLocalDateKey(bill.date),
              render: (bill) => bill.date,
            },
            {
              key: "staff", label: "Staff", sortable: true,
              sortValue: (bill) => bill.staffName,
              render: (bill) => (
                <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">{bill.staffName}</span>
              ),
            },
            {
              key: "status", label: "Status", sortable: true,
              sortValue: (bill) => bill.status,
              render: (bill) => (
                <span className="rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-600">{bill.status}</span>
              ),
            },
            {
              key: "total", label: "Total", align: "right", sortable: true,
              sortValue: (bill) => bill.totalAmount,
              total: (bill) => bill.totalAmount,
              render: (bill) => formatINR(bill.totalAmount),
            },
            {
              key: "paid", label: "Paid", align: "right", sortable: true,
              sortValue: (bill) => bill.paidAmount,
              total: (bill) => bill.paidAmount,
              render: (bill) => formatINR(bill.paidAmount),
            },
            {
              key: "owed", label: "Owed", align: "right", sortable: true,
              sortValue: (bill) => bill.owedAmount,
              total: (bill) => bill.owedAmount,
              render: (bill) => <span className="text-base font-black text-red-500">{formatINR(bill.owedAmount)}</span>,
            },
            {
              key: "actions", label: "Actions", hideable: false,
              render: (bill) => (
                <span className="flex flex-wrap items-center gap-2">
                  {/* Plain span: the click bubbles to the row, toggling Verify. */}
                  <span className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-black text-slate-600" title="Verify bill items">
                    Verify <ChevronDown size={14} />
                  </span>
                  {bill.mobileNumber && (
                    <a
                      href={whatsappWebUrl(bill.mobileNumber)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-black text-emerald-700 transition hover:bg-emerald-100"
                      title="WhatsApp customer (WhatsApp Web)"
                    >
                      <MessageCircle size={14} /> WhatsApp
                    </a>
                  )}
                  <button
                    onClick={(e) => { e.stopPropagation(); handleSettleBill(bill); }}
                    className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-5 py-2.5 text-xs font-black text-white shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5 hover:shadow-xl"
                  >
                    Settle Bill
                    <ChevronDown size={14} />
                  </button>
                  {isAdmin && (
                    <button
                      onClick={(e) => { e.stopPropagation(); void handleDeleteBill(bill); }}
                      className="flex items-center gap-1 rounded-xl border border-red-300 bg-red-100 px-4 py-2.5 text-xs font-black text-red-700 transition-all hover:-translate-y-0.5 hover:bg-red-200 hover:shadow-md dark:border-red-400/40 dark:bg-red-950/60 dark:text-red-300"
                      title="Delete credit bill"
                    >
                      Delete
                    </button>
                  )}
                </span>
              ),
            },
          ]}
          expandRender={(bill) => (
            <div className="rounded-2xl border border-rose-100 bg-rose-50/40 p-4 text-xs">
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
                <p className="font-semibold text-slate-400">No service items recorded on this credit bill.</p>
              )}
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 border-t border-rose-100 pt-3 font-bold text-slate-600">
                <span>Total: <b className="text-slate-900">{formatINR(bill.totalAmount)}</b></span>
                <span>Paid: <b className="text-emerald-600">{formatINR(bill.paidAmount)}</b></span>
                <span>Owed: <b className="text-rose-600">{formatINR(bill.owedAmount)}</b></span>
              </div>
            </div>
          )}
        />

      </div>
    </div>
  );
}

export default function CreditDetailsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-center text-slate-500">Loading…</div>}>
      <CreditDetailsPageInner />
    </Suspense>
  );
}
