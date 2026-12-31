"use client";

import React, { useState, useEffect } from 'react';
import { Search, RefreshCw, User, Phone, Mail, MapPin, X, MessageCircle } from 'lucide-react';
import { formatINR, whatsappWebUrl } from '@/app/dashboard/lib/untouchedHelpers';
import DataTable from "@/app/components/DataTable";
import CustomerImportPanel from "./CustomerImportPanel";

interface CustomerRecord {
  id: string;
  name: string;
  mobile: string;
  email: string;
  address: string;
  remarks: string;
  totalPaid: number;
  gpayPaid: number;
  cashPaid: number;
  balance: number;
  visits: number;
  lastVisit: string;
  recentServices: { date: string; label: string; amount: number }[];
}

function CustomerDetailsPage() {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRecord | null>(null);
  const [sortMode, setSortMode] = useState<'name' | 'balance' | 'recent'>('recent');
  const [onlyBalance, setOnlyBalance] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const loadCustomerDataFromEntries = () => {
    // Source of truth: completed serviceEntries (received/cash/gpay/pending
    // shares sum exactly to each bill). Drafts (savedBillsList) must NOT
    // create customer balances, and opening this page must never wipe the
    // running totals maintained by Service Entry.
    const readArr = (key: string) => { try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
    const entries = readArr('serviceEntries');
    const stored = readArr('managedCustomers');
    const customerMap: { [key: string]: CustomerRecord } = {};
    const keyOf = (name: string, mobile: string) => `${mobile.trim()}-${name.trim().toLowerCase()}`;
    const entryKeys = new Set<string>();
    entries.forEach((entry: any) => {
      const name = String(entry.customerName || entry.name || '').trim();
      const mobile = String(entry.customerPhone || entry.phone || entry.mobile || '').trim();
      if (!name || !mobile || name.toLowerCase() === 'walk-in') return;
      const key = keyOf(name, mobile);
      entryKeys.add(key);
      if (!customerMap[key]) {
        customerMap[key] = { id: 'CUST-' + mobile, name, mobile, email: 'Not provided', address: 'Not provided', remarks: 'Auto-added via Service Entry', totalPaid: 0, gpayPaid: 0, cashPaid: 0, balance: 0, visits: 0, lastVisit: '', recentServices: [] };
      }
      const c = customerMap[key];
      c.totalPaid += Number(entry.receivedAmount ?? entry.received ?? 0) || 0;
      c.cashPaid += Number(entry.cashReceived ?? 0) || 0;
      c.gpayPaid += Number(entry.gpayAmount ?? entry.gpay ?? 0) || 0;
      c.balance += Number(entry.pendingAmount ?? entry.balance ?? 0) || 0;
      c.visits += 1;
      const entryDate = String(entry.date || entry.dateTime || entry.createdAt || '');
      if (entryDate > c.lastVisit) c.lastVisit = entryDate;
      const itemNames = Array.isArray(entry.items)
        ? entry.items.map((i: any) => String(i?.name || '')).filter(Boolean).join(', ')
        : '';
      c.recentServices.push({
        date: entryDate,
        label: itemNames || String(entry.serviceName || entry.service || 'Service'),
        amount: Number(entry.totalAmount ?? entry.amount ?? entry.receivedAmount ?? 0) || 0,
      });
    });
    stored.forEach((c: any) => {
      if (!c?.name || !c?.mobile || String(c.name).toLowerCase() === 'walk-in') return;
      const key = keyOf(String(c.name), String(c.mobile));
      if (entryKeys.has(key)) {
        // Keep profile fields, totals come from entries above.
        customerMap[key] = { ...c, ...customerMap[key], email: c.email || customerMap[key].email, address: c.address || customerMap[key].address, remarks: c.remarks || customerMap[key].remarks, id: c.id || customerMap[key].id };
      } else if (!customerMap[key]) {
        customerMap[key] = c;
      }
    });
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const finalCustomerList = Object.values(customerMap).map((c) => ({
      ...c, totalPaid: r2(Number(c.totalPaid || 0)), cashPaid: r2(Number(c.cashPaid || 0)),
      gpayPaid: r2(Number(c.gpayPaid || 0)), balance: r2(Math.max(Number(c.balance || 0), 0)),
      visits: Number(c.visits || 0), lastVisit: String(c.lastVisit || ''),
      recentServices: (Array.isArray(c.recentServices) ? c.recentServices : [])
        .sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5),
    }));
    setCustomers(finalCustomerList);
    localStorage.setItem('managedCustomers', JSON.stringify(finalCustomerList));
  };

  useEffect(() => {
    try {
      const user = JSON.parse(localStorage.getItem('loggedInUser') || '{}');
      setIsAdmin(String(user?.role || '').trim().toLowerCase() === 'admin');
    } catch { setIsAdmin(false); }
    loadCustomerDataFromEntries();
  }, []);

  const query = searchQuery.trim().toLowerCase();
  const queryDigits = query.replace(/\D/g, '');
  const filteredCustomers = customers
    .filter(c =>
      (!onlyBalance || c.balance > 0) &&
      (!query ||
        c.name.toLowerCase().includes(query) ||
        (c.email || '').toLowerCase().includes(query) ||
        (queryDigits !== '' && c.mobile.replace(/\D/g, '').includes(queryDigits)))
    )
    .sort((a, b) =>
      sortMode === 'balance' ? b.balance - a.balance || a.name.localeCompare(b.name)
      : sortMode === 'name' ? a.name.localeCompare(b.name)
      : String(b.lastVisit).localeCompare(String(a.lastVisit)) || a.name.localeCompare(b.name));
  const totalOwed = customers.reduce((sum, c) => sum + c.balance, 0);
  const customersWithBalance = customers.filter(c => c.balance > 0).length;

  return (
    <div className="luxury-portal tool-page-rise staff-fill mx-auto w-full max-w-[1500px] space-y-5 p-4 sm:p-5 lg:p-6">
      
      {/* Header Banner */}
      <div className="relative flex flex-col items-start justify-between gap-4 overflow-hidden rounded-[30px] border border-cyan-400/20 bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 p-6 text-white shadow-[0_22px_55px_rgba(15,23,42,0.2)] md:flex-row md:items-center sm:p-7">
        <div>
          <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Customer Details</h1>
          <p className="mt-1 text-xs font-medium text-cyan-100/75">Manage customer profiles and track financial balances</p>
        </div>
        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="flex w-full items-center gap-2 rounded-2xl border border-white/10 bg-white/10 px-4 py-2.5 backdrop-blur-xl md:w-80">
            <Search size={16} className="text-emerald-100" />
            <input
              type="text"
              placeholder="Search name, mobile or email..."
              className="w-full bg-transparent text-xs font-semibold text-white outline-none placeholder:text-cyan-200/70"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <button 
            onClick={loadCustomerDataFromEntries}
            className="rounded-2xl border border-white/10 bg-white/10 p-2.5 text-white transition-all hover:-translate-y-0.5 hover:bg-white/15"
            title="Refresh List"
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          ['Total Customers', String(customers.length)],
          ['Balance to Collect', formatINR(totalOwed)],
          ['Customers With Balance', String(customersWithBalance)],
        ].map(([label, value]) => (
          <div key={label} className="h-full rounded-3xl border border-slate-200/80 bg-white/95 p-5 shadow-[0_10px_30px_rgba(15,23,42,0.06)] backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:shadow-lg">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">{label}</p>
            <p className="mt-1 text-2xl font-black text-slate-800">{value}</p>
          </div>
        ))}
      </div>

      {/* Bulk import (admin only, inline — never a popup) */}
      {isAdmin && <CustomerImportPanel onImported={loadCustomerDataFromEntries} />}

      {/* Customer Roster Table Card */}
      <div className="staff-fill-main space-y-4 rounded-3xl border border-slate-200/80 bg-white/95 p-5 shadow-[0_12px_35px_rgba(15,23,42,0.06)] backdrop-blur-xl sm:p-6">
        <div className="flex justify-between items-center border-b border-slate-100 pb-4">
          <h3 className="text-base font-black text-slate-800">Customer Roster</h3>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setOnlyBalance(!onlyBalance)}
              className={`rounded-full px-3 py-1.5 text-[11px] font-black transition ${onlyBalance ? 'bg-rose-600 text-white shadow-md shadow-rose-500/25' : 'border border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-700'}`}>
              Balance Only
            </button>
            <select value={sortMode} onChange={(e) => setSortMode(e.target.value as typeof sortMode)} aria-label="Sort customers"
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-black text-slate-600 outline-none">
              <option value="recent">Recent Visit First</option>
              <option value="balance">Highest Balance First</option>
              <option value="name">Name A–Z</option>
            </select>
            <span className="rounded-full border border-cyan-100 bg-cyan-50 px-3 py-1 text-xs font-black text-cyan-700">
              {filteredCustomers.length} of {customers.length} customers
            </span>
          </div>
        </div>

        <DataTable
          rows={filteredCustomers}
          rowKey={(cust) => `${cust.mobile}-${cust.name}`}
          storageKey="customer-details"
          emptyText="No customers found. Add entries with name and mobile number from Service Entry."
          pageSize={50}
          minTableWidth={900}
          groupOptions={[
            { key: "balance", label: "Balance Status", value: (c) => (c.balance > 0 ? "With Balance" : "No Balance") },
            { key: "letter", label: "First Letter", value: (c) => (c.name?.trim().charAt(0).toUpperCase() || "#") },
          ]}
          columns={[
            { key: "name", label: "Customer Name", sortable: true, sortValue: (c) => c.name, minWidth: 180,
              render: (cust) => (
                <span className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-100 to-blue-100 text-xs font-black text-cyan-700">
                    {cust.name ? cust.name.charAt(0).toUpperCase() : 'C'}
                  </span>
                  <span className="font-black text-slate-800">{cust.name}</span>
                </span>
              ) },
            { key: "mobile", label: "Mobile", sortable: true, sortValue: (c) => c.mobile,
              render: (cust) => <span className="font-mono text-xs text-slate-600">{cust.mobile}</span> },
            { key: "email", label: "Email", sortable: true, sortValue: (c) => c.email || "",
              render: (cust) => <span className="text-xs text-slate-400">{cust.email || '-'}</span> },
            { key: "address", label: "Address", sortable: true, sortValue: (c) => c.address || "",
              render: (cust) => <span className="text-xs text-slate-400">{cust.address || '-'}</span> },
            { key: "visits", label: "Visits", align: "right", sortable: true, sortValue: (c) => c.visits || 0,
              total: (c) => c.visits || 0, totalFormat: (v) => String(v),
              render: (cust) => (
                <span className="text-xs font-bold text-slate-600">
                  {cust.visits || 0}
                  {cust.lastVisit && <span className="block text-[10px] font-semibold text-slate-400">{String(cust.lastVisit).slice(0, 10)}</span>}
                </span>
              ) },
            { key: "totalPaid", label: "Total Paid", align: "right", sortable: true, sortValue: (c) => c.totalPaid,
              total: (c) => c.totalPaid,
              render: (cust) => <span className="font-bold text-slate-700">{formatINR(cust.totalPaid)}</span> },
            { key: "balance", label: "Balance", align: "right", sortable: true, sortValue: (c) => c.balance,
              total: (c) => c.balance,
              render: (cust) => (
                <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${cust.balance > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}>
                  {formatINR(cust.balance)}
                </span>
              ) },
            { key: "actions", label: "Actions", align: "right", hideable: false,
              render: (cust) => (
                <span onClick={(e) => e.stopPropagation()}>
                  <a href={whatsappWebUrl(cust.mobile)} target="_blank" rel="noopener noreferrer"
                    title="WhatsApp customer (WhatsApp Web)" aria-label="WhatsApp customer"
                    className="mr-2 inline-flex rounded-xl border border-emerald-200 bg-emerald-50 p-2 align-middle text-emerald-700 transition hover:bg-emerald-100">
                    <MessageCircle size={15} />
                  </a>
                  <button
                    onClick={() => setSelectedCustomer(cust)}
                    className="rounded-xl border border-cyan-200 bg-cyan-50 px-3.5 py-2 text-xs font-black text-cyan-700 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-cyan-100"
                  >
                    View Details
                  </button>
                </span>
              ) },
          ]}
        />
      </div>

      {/* Customer Profile Modal */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md">
          <div className="relative w-full max-w-lg space-y-6 rounded-3xl border border-white/80 bg-white/95 p-6 shadow-[0_30px_80px_rgba(15,23,42,0.2)] backdrop-blur-2xl">
            <div className="flex justify-between items-center border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-100 to-blue-100 font-black text-cyan-700">
                  <User size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-800">Customer Profile</h3>
                  <p className="text-[11px] text-slate-400">Detailed overview and financial summary</p>
                </div>
              </div>
              <button onClick={() => setSelectedCustomer(null)} className="text-slate-400 hover:text-slate-600 bg-slate-100 p-2 rounded-xl transition">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 rounded-2xl border border-cyan-100 bg-gradient-to-br from-slate-50 to-cyan-50/40 p-4">
              <h4 className="font-black text-slate-800 text-base">{selectedCustomer.name}</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="flex items-center gap-2 text-slate-600">
                  <Phone size={14} className="text-slate-400" />
                  <div>
                    <p className="text-[9px] uppercase tracking-wider text-slate-400 font-bold">Mobile Number</p>
                    <p className="font-bold text-slate-700 font-mono">{selectedCustomer.mobile}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-slate-600">
                  <Mail size={14} className="text-slate-400" />
                  <div>
                    <p className="text-[9px] uppercase tracking-wider text-slate-400 font-bold">Email Address</p>
                    <p className="font-medium text-slate-700">{selectedCustomer.email || 'Not provided'}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-black uppercase tracking-wider text-slate-400">Financial Summary</p>
              <div className="grid grid-cols-3 gap-3">
                <div className="border border-slate-200 rounded-2xl p-3 bg-white">
                  <p className="text-[9px] font-bold uppercase text-slate-400">Total Paid</p>
                  <p className="text-base font-black text-slate-800 mt-1">₹{selectedCustomer.totalPaid.toFixed(2)}</p>
                </div>
                <div className="border border-slate-200 rounded-2xl p-3 bg-white">
                  <p className="text-[9px] font-bold uppercase text-slate-400">GPay/UPI</p>
                  <p className="text-base font-black text-slate-800 mt-1">₹{selectedCustomer.gpayPaid.toFixed(2)}</p>
                </div>
                <div className="border border-slate-200 rounded-2xl p-3 bg-white">
                  <p className="text-[9px] font-bold uppercase text-slate-400">Cash</p>
                  <p className="text-base font-black text-slate-800 mt-1">₹{selectedCustomer.cashPaid.toFixed(2)}</p>
                </div>
              </div>

              <div className={`p-4 rounded-2xl border ${selectedCustomer.balance > 0 ? 'bg-rose-50/50 border-rose-100' : 'bg-emerald-50/50 border-emerald-100'}`}>
                <p className="text-[9px] font-extrabold uppercase tracking-wider text-slate-500">Balance to Collect</p>
                <p className={`text-xl font-black mt-0.5 ${selectedCustomer.balance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {formatINR(selectedCustomer.balance)}
                </p>
              </div>
              {(selectedCustomer.address && selectedCustomer.address !== 'Not provided') && (
                <p className="flex items-start gap-2 text-xs font-semibold text-slate-600">
                  <MapPin size={14} className="mt-0.5 shrink-0 text-slate-400" /> {selectedCustomer.address}
                </p>
              )}
              {selectedCustomer.recentServices?.length > 0 && (
                <div>
                  <p className="text-xs font-black uppercase tracking-wider text-slate-400">Recent Services</p>
                  <ul className="mt-2 space-y-1.5">
                    {selectedCustomer.recentServices.map((svc, idx) => (
                      <li key={idx} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs">
                        <span className="font-semibold text-slate-600">
                          {svc.label}
                          <span className="block text-[10px] font-medium text-slate-400">{String(svc.date).slice(0, 10)}</span>
                        </span>
                        <span className="font-black text-slate-800">{formatINR(svc.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <button onClick={() => setSelectedCustomer(null)} className="w-full rounded-2xl bg-gradient-to-r from-cyan-600 to-blue-600 py-3.5 text-xs font-black text-white shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5 hover:shadow-xl">
              Close Profile
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default CustomerDetailsPage;