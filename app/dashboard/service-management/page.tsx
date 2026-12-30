"use client";

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Search, Plus, Edit2, Trash2, RefreshCw, Briefcase, ExternalLink, Bookmark, X } from 'lucide-react';
import { DEFAULT_MANAGED_SERVICES as initialServices } from '../lib/defaultServices';
import { showPopup, confirmPopup } from "@/lib/components/AppPopup";

interface ServiceItem {
  id: string;
  name: string;
  wallet: string;
  deptFee: number;
  srvCharge: number;
  commission: number;
  followupDays?: number;
  portalUrl?: string;
  isPinned?: boolean;
}


export default function ServiceManagementPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [walletFilter, setWalletFilter] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [services, setServices] = useState<ServiceItem[]>(initialServices);
  const [walletOptions, setWalletOptions] = useState<string[]>(['CASH', 'BANK', 'Edistrict', 'CSC']);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newWallet, setNewWallet] = useState('CASH');
  const [newDeptFee, setNewDeptFee] = useState(0);
  const [newSrvCharge, setNewSrvCharge] = useState(0);
  // Commission is stored as a percentage of the service charge (e.g. 5 = 5%).
  const [newCommission, setNewCommission] = useState(5);
  const [newFollowupDays, setNewFollowupDays] = useState(0);
  const [newPortalUrl, setNewPortalUrl] = useState('');

  // വാലറ്റ് മാനേജ്മെന്റ് പേജിൽ ഉപയോഗിക്കുന്ന പ്രധാന കീ ആയ 'wallets' (അല്ലെങ്കിൽ മറ്റ് സ്റ്റോറേജ് കീകൾ) കൃത്യമായി റീഡ് ചെയ്ത് വാലറ്റ് പേരുകൾ എടുക്കുന്നു
  const fetchWallets = () => {
    if (typeof window !== 'undefined') {
      let walletNames: string[] = [];

      // നിങ്ങളുടെ Wallet Management പേജ് സേവ് ചെയ്യാൻ സാധ്യതയുള്ള പ്രധാന കീ 'wallets' പരിശോധിക്കുന്നു
      const savedWalletsData = localStorage.getItem('wallets');
      
      if (savedWalletsData) {
        try {
          const parsed = JSON.parse(savedWalletsData);
          if (Array.isArray(parsed)) {
            walletNames = parsed.map((item: any) => {
              if (typeof item === 'string') return item;
              // വാലറ്റ് ഒബ്ജക്റ്റുകളിൽ നിന്ന് നാമങ്ങൾ എടുക്കുന്നു (ഉദാ: name, walletName തുടങ്ങിയ പ്രോപ്പർട്ടികൾ)
              return item.name || item.walletName || item.title || item.wallet || '';
            }).filter(Boolean);
          }
        } catch (e) {
          console.error("Error parsing wallets from localStorage:", e);
        }
      }

      // ഒരുവേള 'wallets' കീയിൽ ഡാറ്റ ഇല്ലെങ്കിൽ മറ്റ് കീകളും പരിശോധിക്കാം
      if (walletNames.length === 0) {
        const alternativeKeys = ['walletList', 'managedWallets', 'userWallets'];
        for (const key of alternativeKeys) {
          const altData = localStorage.getItem(key);
          if (altData) {
            try {
              const parsedAlt = JSON.parse(altData);
              if (Array.isArray(parsedAlt)) {
                walletNames = parsedAlt.map((item: any) => {
                  if (typeof item === 'string') return item;
                  return item.name || item.walletName || item.title || item.wallet || '';
                }).filter(Boolean);
                if (walletNames.length > 0) break;
              }
            } catch (err) {
              console.error("Error parsing alt key", key, err);
            }
          }
        }
      }

      // വാലറ്റ് മാനേജ്മെന്റിൽ നിന്ന് കിട്ടിയ പേരുകൾ മാത്രം സെറ്റ് ചെയ്യുന്നു. 
      // ഒരു വാലറ്റും കിട്ടിയില്ലെങ്കിൽ മാത്രം 'CASH' നൽകുന്നു.
      if (walletNames.length > 0) {
        // ഡ്യൂപ്ലിക്കേറ്റുകൾ ഒഴിവാക്കാൻ Set ഉപയോഗിക്കുന്നു
        setWalletOptions(Array.from(new Set(walletNames)));
      } else {
        setWalletOptions(['CASH', 'BANK', 'Edistrict', 'CSC']);
      }
    }
  };

const persistServices = async (next: ServiceItem[]) => {
  localStorage.setItem("managedServices", JSON.stringify(next));
  setServices(next);
  try {
    const response = await fetch("/api/admin-settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: { managedServices: next } }),
    });
    const result = await response.json();
    if (!response.ok || !result.success) {
      console.error("Could not sync managed services to shared database:", result);
      showPopup("Services ഈ കമ്പ്യൂട്ടറിൽ സേവ് ചെയ്തു. പക്ഷേ Shared Database-ലേക്ക് Sync ആയില്ല. വീണ്ടും ശ്രമിക്കുക.", "warning");
      return false;
    }
    return true;
  } catch (error) {
    console.error("Managed services sync failed:", error);
    showPopup("Services local ആയി സേവ് ചെയ്തു. Shared Database connection ലഭ്യമല്ല.", "warning");
    return false;
  }
};

const fetchServices = async () => {
  if (typeof window === "undefined") return;
  try {
    const localRaw = localStorage.getItem("managedServices");
    let localServices: ServiceItem[] = [];
    try {
      const parsed = localRaw ? JSON.parse(localRaw) : [];
      if (Array.isArray(parsed)) localServices = parsed;
    } catch { localServices = []; }

    let sharedServices: ServiceItem[] = [];
    try {
      const response = await fetch("/api/admin-settings", { cache: "no-store" });
      const result = await response.json();
      if (response.ok && Array.isArray(result.data?.managedServices)) {
        sharedServices = result.data.managedServices;
      }
    } catch (error) {
      console.warn("Shared services unavailable; using this browser's saved list.", error);
    }

    // The shared list is authoritative once initialized. On first migration,
    // preserve this admin browser's existing local list and append missing defaults.
    const base = sharedServices.length ? sharedServices : localServices;
    const byId = new Map(base.map(service => [String(service.id), service]));
    const byName = new Map(base.map(service => [String(service.name || "").trim().toLowerCase(), service]));
    const merged = [...base];
    initialServices.forEach(service => {
      if (!byId.has(String(service.id)) && !byName.has(service.name.trim().toLowerCase())) merged.push(service);
    });
    setServices(merged);
    localStorage.setItem("managedServices", JSON.stringify(merged));

    if (!sharedServices.length && merged.length) {
      // One-time migration from the admin browser to the shared server record.
      await persistServices(merged);
    }
  } catch (error) {
    console.error("Error loading managedServices:", error);
    setServices(initialServices);
  }
};
useEffect(() => {
  console.log("Service Management Mounted");

  fetchServices();
  fetchWallets();

  console.log(
    "managedServices after fetch:",
    localStorage.getItem("managedServices")
  );
}, []);

  const handleRefresh = () => {
    setIsRefreshing(true);
    fetchServices();
    fetchWallets();
    setTimeout(() => setIsRefreshing(false), 600);
  };

  const handleSubmitService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName) {
      showPopup("Please enter a service name!", "warning");
      return;
    }

    if (editingServiceId) {
      const updatedServices = services.map(service => {
        if (service.id === editingServiceId) {
          return {
            ...service,
            name: newName,
            wallet: newWallet,
            deptFee: Number(newDeptFee),
            srvCharge: Number(newSrvCharge),
            commission: Number(newCommission),
            followupDays: Number(newFollowupDays),
            portalUrl: newPortalUrl || undefined
          };
        }
        return service;
      });

      await persistServices(updatedServices);
    } else {
      const newService: ServiceItem = {
        id: Date.now().toString(),
        name: newName,
        wallet: newWallet,
        deptFee: Number(newDeptFee),
        srvCharge: Number(newSrvCharge),
        commission: Number(newCommission),
        followupDays: Number(newFollowupDays),
        portalUrl: newPortalUrl || undefined,
        isPinned: false
      };

      const updatedServices = [newService, ...services];
      await persistServices(updatedServices);
    }

    handleCloseModal();
  };

  const handleOpenAddModal = () => {
    fetchWallets();
    setEditingServiceId(null);
    setNewName('');
    setNewWallet(walletOptions[0] || 'CASH');
    setNewDeptFee(0);
    setNewSrvCharge(0);
    setNewCommission(5);
    setNewFollowupDays(0);
    setNewPortalUrl('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (service: ServiceItem) => {
    fetchWallets();
    setEditingServiceId(service.id);
    setNewName(service.name);
    setNewWallet(service.wallet || walletOptions[0] || 'CASH');
    setNewDeptFee(service.deptFee);
    setNewSrvCharge(service.srvCharge);
    setNewCommission(
      Number.isFinite(Number(service.commission)) ? Number(service.commission) : 5
    );
    setNewFollowupDays(service.followupDays || 0);
    setNewPortalUrl(service.portalUrl || '');
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingServiceId(null);
  };

  const handleTogglePin = async (id: string) => {
    const updatedServices = services.map(service => {
      if (service.id === id) {
        const newPinState = !service.isPinned;
        return { ...service, isPinned: newPinState };
      }
      return service;
    });
    void persistServices(updatedServices);
  };

  const handleDelete = async (id: string) => {
    if (await confirmPopup("Are you sure you want to delete this service?", { danger: true })) {
      const updated = services.filter(s => s.id !== id);
      await persistServices(updated);
    }
  };

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredServices = services.filter((service) => {
        const name = String(service.name ?? "").toLowerCase();
        const wallet = String(service.wallet ?? "").toLowerCase();
        const matchesSearch = !normalizedSearch || name.includes(normalizedSearch) || wallet.includes(normalizedSearch);
        const matchesWallet = !walletFilter || String(service.wallet || 'CASH') === walletFilter;
        return matchesSearch && matchesWallet;
      }).sort((a, b) =>
    String(a.name ?? "").localeCompare(String(b.name ?? ""), undefined, {
      sensitivity: "base",
      numeric: true,
    })
  );

  const serviceGroups = filteredServices.reduce<Record<string, ServiceItem[]>>(
    (groups, service) => {
      const firstLetter = String(service.name ?? "").trim().charAt(0).toUpperCase() || "#";
      const letter = /[A-Z]/.test(firstLetter) ? firstLetter : "#";
      (groups[letter] ||= []).push(service);
      return groups;
    },
    {}
  );
  const serviceGroupLetters = Object.keys(serviceGroups).sort((a, b) => {
    if (a === "#") return 1;
    if (b === "#") return -1;
    return a.localeCompare(b);
  });

  return (
    <div className="staff-fill relative mx-auto w-full max-w-[1600px] space-y-5 bg-gradient-to-br from-slate-50 via-white to-cyan-50/30 p-4 dark:from-slate-950 dark:via-slate-900 dark:to-cyan-950/30 sm:p-5 lg:p-6 [&_h3]:dark:text-white [&_input]:dark:border-slate-700 [&_input]:dark:bg-slate-800 [&_input]:dark:text-slate-100 [&_select]:dark:border-slate-700 [&_select]:dark:bg-slate-800 [&_select]:dark:text-slate-100 [&_td]:dark:text-slate-200 [&_th]:dark:text-slate-400 [&_tr]:dark:border-slate-800">
      
      {/* Header Section */}
      <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white/80 px-4 py-3 shadow-sm backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/80 sm:px-5">
        <div><h3 className="text-2xl font-black tracking-tight text-slate-900">Service Management</h3><p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Services, department fee, service charge, commission — എല്ലാം ഇവിടെ. മാറ്റം എല്ലാ centre computer-ലും sync ആകും.</p></div>
        <button 
          onClick={handleRefresh}
          className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-500 shadow-sm transition hover:border-cyan-200 hover:bg-cyan-50 hover:text-cyan-600"
        >
          <RefreshCw size={18} className={isRefreshing ? "animate-spin" : ""} />
        </button>
      </div>

      {/* Total Services Banner */}
      <div className="relative flex items-center justify-between overflow-hidden rounded-[28px] border border-cyan-400/20 bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 p-5 text-white shadow-[0_20px_55px_rgba(15,23,42,0.18)] sm:p-7">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-cyan-200/80">Total Services</p>
          <h2 className="mt-1 text-5xl font-black tracking-tight sm:text-6xl">{services.length}</h2>
        </div>
        <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/10 px-5 py-3.5 backdrop-blur-xl">
          <div className="rounded-xl bg-white/10 p-2.5 text-cyan-200">
            <Briefcase size={22} className="text-white" />
          </div>
          <div>
            <p className="text-xl font-black tracking-tight text-white">{filteredServices.length} കാണിക്കുന്നു · {services.filter((x) => x.isPinned).length} pinned</p>
            <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-200/70">Showing · Pinned to Dashboard</p>
          </div>
        </div>
      </div>

      {/* Search & List Title */}
      <div className="sticky top-3 z-20 flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200/70 bg-white/90 p-3 shadow-sm backdrop-blur-xl dark:border-slate-700 dark:bg-slate-900/90 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2 text-base font-black text-slate-800">
          <span>Service List</span>
          <button onClick={handleRefresh} className="text-slate-400 transition hover:text-cyan-600">
            <RefreshCw size={14} />
          </button>
        </div>

        <div className="relative w-full sm:w-96">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input 
            type="text"
            placeholder="Search by name or wallet..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-xs font-semibold text-slate-700 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Wallet filter */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">Wallet:</span>
        {['', ...Array.from(new Set(services.map((x) => String(x.wallet || 'CASH')))).sort()].map((w) => (
          <button key={w || 'all'} onClick={() => setWalletFilter(w)}
            className={`rounded-full border px-3 py-1.5 text-[11px] font-extrabold transition ${walletFilter === w ? 'border-transparent bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow' : 'border-slate-200 bg-white text-slate-600 hover:border-cyan-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>
            {w || 'എല്ലാം'} {w ? `· ${services.filter((x) => String(x.wallet || 'CASH') === w).length}` : `· ${services.length}`}
          </button>
        ))}
        {(searchQuery || walletFilter) && (
          <button onClick={() => { setSearchQuery(''); setWalletFilter(''); }} className="rounded-full bg-rose-50 px-3 py-1.5 text-[11px] font-extrabold text-rose-600 dark:bg-rose-950 dark:text-rose-300">Clear filter ✕</button>
        )}
        <button onClick={handleOpenAddModal} className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 text-xs font-black text-white shadow transition hover:brightness-110"><Plus size={14} /> Add Service</button>
      </div>

      {/* Services Table */}
      <div className="staff-fill-main overflow-hidden rounded-3xl border border-slate-200/80 bg-white/95 shadow-[0_12px_35px_rgba(15,23,42,0.06)] dark:border-slate-700 dark:bg-slate-900/95">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800 text-[10px] font-black uppercase tracking-wide text-slate-400">
                <th className="py-4 px-6 w-1/3">Service Name</th>
                <th className="py-4 px-4">Default Wallet</th>
                <th className="py-4 px-4 text-center">Dept Fee</th>
                <th className="py-4 px-4 text-center">Srv Charge</th>
                <th className="py-4 px-4 text-center">Commission</th>
                <th className="py-4 px-4 text-center">Follow-up</th>
                <th className="py-4 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
              {filteredServices.length > 0 ? (
                serviceGroupLetters.map((letter) => [
                    <tr key={`letter-${letter}`} className="bg-cyan-50/70 dark:bg-cyan-950/40"><td colSpan={7} className="px-6 py-1.5 text-[11px] font-black tracking-[0.2em] text-cyan-700 dark:text-cyan-300">{letter} · {serviceGroups[letter].length}</td></tr>,
                    ...serviceGroups[letter].map((service) => (
                  <tr key={service.id} className="transition hover:bg-cyan-50/30">
                    <td className="py-4 px-6">
                      <div className="font-black text-slate-800">{service.name}</div>
                      {service.portalUrl && (
                        <a 
                          href={service.portalUrl} 
                          target="_blank" 
                          rel="noreferrer" 
                          className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-bold text-cyan-600 hover:underline"
                        >
                          Visit Portal <ExternalLink size={10} />
                        </a>
                      )}
                    </td>
                    <td className="py-4 px-4">
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[9px] font-black tracking-wide text-slate-600">
                        {service.wallet || 'CASH'}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-center text-slate-500">₹{service.deptFee}</td>
                    <td className="px-4 py-4 text-center font-bold text-slate-800">₹{service.srvCharge}</td>
                    <td className="px-4 py-4 text-center font-bold text-emerald-600">{Number(service.commission ?? 5)}%</td>
                    <td className="px-4 py-4 text-center text-slate-500">{service.followupDays ? `${service.followupDays} days` : '—'}</td>
                    <td className="py-4 px-6 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button 
                          onClick={() => handleTogglePin(service.id)}
                          title={service.isPinned ? "Unpin from Dashboard" : "Pin to Dashboard"}
                          className={`p-1.5 rounded transition ${
                            service.isPinned 
                              ? 'bg-cyan-50 text-cyan-600 ring-1 ring-cyan-200' 
                              : 'text-slate-400 hover:bg-cyan-50 hover:text-cyan-600'
                          }`}
                        >
                          <Bookmark size={14} fill={service.isPinned ? "currentColor" : "none"} />
                        </button>
                        <button 
                          onClick={() => handleOpenEditModal(service)}
                          title="Edit Service"
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-blue-50 hover:text-blue-600"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button 
                          onClick={() => handleDelete(service.id)}
                          title="Delete Service"
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                    )),
                ])
              ) : (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                    No services found matching your criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Floating Plus Button */}
      <button 
        onClick={handleOpenAddModal}
        className="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 p-4 text-white shadow-[0_14px_35px_rgba(6,182,212,0.28)] transition-all hover:-translate-y-1 hover:shadow-[0_20px_45px_rgba(37,99,235,0.28)] active:scale-95"
      >
        <Plus size={24} />
      </button>

      {/* MODAL POPUP FOR ADD / EDIT SERVICE */}
      {isModalOpen && typeof document !== 'undefined' && createPortal((
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-slate-950/60 px-3 py-3 backdrop-blur-md sm:px-4">
          <div className="w-full max-w-lg max-h-[calc(100vh-24px)] overflow-hidden rounded-3xl border border-white/80 bg-white/95 p-4 shadow-[0_30px_80px_rgba(15,23,42,0.22)] backdrop-blur-2xl sm:p-5">
            
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2 text-base font-black text-cyan-600">
                <Briefcase size={20} />
                <h4 className="text-base font-black text-slate-800">
                  {editingServiceId ? "Edit Service" : "Add New Service"}
                </h4>
              </div>
              <button onClick={handleCloseModal} className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmitService} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Service Name *</label>
                <input 
                  type="text" 
                  required
                  placeholder="e.g. Passport Application"
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Webpage URL (Optional)</label>
                <input 
                  type="url" 
                  placeholder="https://..."
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10"
                  value={newPortalUrl}
                  onChange={(e) => setNewPortalUrl(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Dept Fee (₹)</label>
                  <input 
                    type="number" 
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-center text-xs font-semibold outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10"
                    value={newDeptFee || ''}
                    onChange={(e) => setNewDeptFee(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Srv Charge (₹)</label>
                  <input 
                    type="number" 
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-center text-xs font-semibold outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10"
                    value={newSrvCharge || ''}
                    onChange={(e) => setNewSrvCharge(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Commission (%)</label>
                  <input 
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-center text-xs font-semibold outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10"
                    value={newCommission}
                    onChange={(e) => setNewCommission(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                  />
                  <p className="mt-1 text-[10px] font-semibold text-slate-400">Percentage of service charge</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Default Wallet</label>
                  <select 
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10"
                    value={newWallet}
                    onChange={(e) => setNewWallet(e.target.value)}
                  >
                    {walletOptions.map(w => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Followup Days</label>
                  <input 
                    type="number" 
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-center text-xs font-semibold outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/10"
                    value={newFollowupDays || 0}
                    onChange={(e) => setNewFollowupDays(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2 rounded-2xl bg-cyan-50 px-4 py-3 text-xs font-bold text-cyan-900 dark:bg-cyan-950 dark:text-cyan-100">
                <span>Customer ആകെ കൊടുക്കുന്നത്: <b>₹{(Number(newDeptFee) || 0) + (Number(newSrvCharge) || 0)}</b></span>
                <span>· Commission: <b>₹{(((Number(newSrvCharge) || 0) * (Number(newCommission) || 0)) / 100).toFixed(2)}</b> ({Number(newCommission) || 0}% of service charge)</span>
              </div>
              <div className="pt-1">
                <button 
                  type="submit"
                  className="w-full rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 py-3 text-xs font-black text-white shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5 hover:shadow-xl"
                >
                  {editingServiceId ? "Update Service" : "Add Service"}
                </button>
              </div>
            </form>

          </div>
        </div>
      ), document.body)}

    </div>
  );
}