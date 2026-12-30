"use client";

import { confirmPopup } from "@/lib/components/AppPopup";
import DataTable from "@/app/components/DataTable";
import { CalendarDays, FileText, Search, Save, UserRound, Hash, Filter, RotateCcw, ShieldAlert, Trash2, MessageCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { whatsappWebUrl } from "@/app/dashboard/lib/untouchedHelpers";

type CustomerApplication = {
  applicationNumber: string;
  service: string;
  audience: string;
  customer: Record<string, string>;
  documentNames: string[];
  submittedAt: string;
  status: string;
  note?: string;
  updatedAt?: string;
};

const APPLICATION_STATUSES = [
  "Submitted",
  "Under Review",
  "Processing",
  "Documents Pending",
  "Payment Pending",
  "Approved",
  "Application Ready",
  "Ready for Collection",
  "Rejected",
  "Completed",
];

function formatDate(value: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function dateKey(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function AppServicesPage() {
  const router = useRouter();
  const [applications, setApplications] = useState<CustomerApplication[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [deletingNumber, setDeletingNumber] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("All");
  const [loading, setLoading] = useState(true);
  const [savingNumber, setSavingNumber] = useState("");
  const [message, setMessage] = useState("");
  const [savedSnapshot, setSavedSnapshot] = useState<Record<string, string>>({});
  const snapshotOf = (a: CustomerApplication) => `${a.status || "Submitted"}|${a.note || ""}`;

  useEffect(() => {
    let cancelled = false;
    const storedUser = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
    const role = String(storedUser.role || "").toLowerCase();
    const admin = role === "admin";
    setIsAdmin(admin);
    setAuthChecked(true);
    if (!admin) {
      router.replace("/dashboard");
      return () => {
        cancelled = true;
      };
    }

    async function loadApplications() {
      setLoading(true);
      setMessage("");

      try {
        const response = await fetch("/api/customer-applications", { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || result.diagnostic || "Load failed");
        if (!cancelled) {
          const list: CustomerApplication[] = Array.isArray(result.applications) ? result.applications : [];
          setApplications(list);
          setSavedSnapshot(Object.fromEntries(list.map((a) => [a.applicationNumber, snapshotOf(a)])));
        }
      } catch (error) {
        console.error("App Services load error:", error);
        if (!cancelled) setMessage("Customer applications load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadApplications();

    return () => {
      cancelled = true;
    };
  }, [router]);

  const filteredApplications = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return applications.filter((application) => {
      const customerName = String(application.customer?.name || "").toLowerCase();
      const mobile = String(application.customer?.mobile || "");
      const service = String(application.service || "").toLowerCase();
      const number = String(application.applicationNumber || "").toLowerCase();

      const matchesSearch =
        !query ||
        number.includes(query) ||
        customerName.includes(query) ||
        mobile.includes(query) ||
        service.includes(query);

      const submittedDate = dateKey(application.submittedAt);
      const matchesFromDate = !fromDate || submittedDate >= fromDate;
      const matchesToDate = !toDate || submittedDate <= toDate;
      const matchesStatus =
        selectedStatus === "All" || String(application.status || "Submitted") === selectedStatus;

      return matchesSearch && matchesFromDate && matchesToDate && matchesStatus;
    });
  }, [applications, searchQuery, fromDate, toDate, selectedStatus]);

  async function saveApplication(application: CustomerApplication) {
    setSavingNumber(application.applicationNumber);
    setMessage("");

    try {
      const response = await fetch("/api/customer-applications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationNumber: application.applicationNumber, status: application.status, note: application.note || "" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || result.diagnostic || "Update failed");
      setApplications(current => current.map(item => item.applicationNumber === application.applicationNumber ? { ...item, updatedAt: new Date().toISOString() } : item));
      setSavedSnapshot(current => ({ ...current, [application.applicationNumber]: snapshotOf(application) }));
      setMessage(`Application ${application.applicationNumber} updated.`);
    } catch (error) {
      console.error("App Services save error:", error);
      setMessage("Status / note save ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കുക.");
    } finally {
      setSavingNumber("");
    }
  }

  async function deleteApplication(applicationNumber: string) {
    if (!isAdmin) return;
    const confirmed = await confirmPopup(
      `Application ${applicationNumber} permanently delete ചെയ്യണോ? This cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingNumber(applicationNumber);
    setMessage("");

    try {
      const response = await fetch("/api/customer-applications?number=" + encodeURIComponent(applicationNumber), { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || result.diagnostic || "Delete failed");
      setApplications(current => current.filter(item => item.applicationNumber !== applicationNumber));
      setMessage(`Application ${applicationNumber} deleted.`);
    } catch (error) {
      console.error("App Services delete error:", error);
      setMessage("Application delete ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കുക.");
    } finally {
      setDeletingNumber("");
    }
  }

  function updateLocal(
    applicationNumber: string,
    patch: Partial<CustomerApplication>
  ) {
    setApplications((current) =>
      current.map((application) =>
        application.applicationNumber === applicationNumber
          ? { ...application, ...patch }
          : application
      )
    );
  }

  if (!authChecked || !isAdmin) {
    return (
      <main className="min-h-screen w-full bg-slate-50 p-8">
        <div className="mx-auto mt-20 max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto text-rose-500" size={40} />
          <h1 className="mt-4 text-xl font-black text-slate-900">Admin Only</h1>
          <p className="mt-2 text-sm font-medium text-slate-500">App Services access is restricted to Admin.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="luxury-portal tool-page-rise staff-fill w-full p-4 sm:p-5 lg:p-6">
      <div className="staff-fill-main mx-auto flex w-full max-w-[1500px] flex-col">
        <section className="relative overflow-hidden rounded-[30px] border border-cyan-400/20 bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 p-6 text-white shadow-[0_22px_55px_rgba(15,23,42,0.2)] sm:p-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-cyan-200">
                <FileText size={13} />
                App Services
              </div>
              <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
                Customer Applications
              </h1>
              <p className="mt-1 text-sm font-medium text-cyan-100/75">
                Website വഴി വന്ന customer applications date, number, name, mobile എന്നിവ ഉപയോഗിച്ച് കണ്ടെത്തി status / note update ചെയ്യാം.
              </p>
            </div>

            <div className="flex gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/10 px-5 py-3 backdrop-blur-xl">
                <p className="text-[10px] font-black uppercase tracking-wider text-cyan-200">Total Applications</p>
                <p className="mt-1 text-2xl font-black">{applications.length}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/10 px-5 py-3 backdrop-blur-xl">
                <p className="text-[10px] font-black uppercase tracking-wider text-amber-200">Pending</p>
                <p className="mt-1 text-2xl font-black">
                  {applications.filter((a) => !["Completed", "Rejected", "Ready for Collection"].includes(a.status || "Submitted")).length}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-3 xl:grid-cols-[minmax(280px,1fr)_auto_auto_auto]">
            <div className="relative">
              <Search
                size={18}
                className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Application No / Name / Mobile / Service"
                className="w-full rounded-2xl border border-white/20 bg-white py-3.5 pl-11 text-slate-800 pr-4 text-sm font-semibold outline-none transition focus:border-cyan-400 focus:bg-white focus:ring-4 focus:ring-cyan-500/10"
              />
            </div>

            <label className="flex min-w-[170px] items-center gap-2 rounded-2xl border border-white/20 bg-white px-4 py-2.5">
              <CalendarDays size={18} className="text-slate-500" />
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">From</span>
              <input
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
                className="min-w-0 bg-transparent text-sm font-bold text-slate-700 outline-none"
              />
            </label>

            <label className="flex min-w-[170px] items-center gap-2 rounded-2xl border border-white/20 bg-white px-4 py-2.5">
              <CalendarDays size={18} className="text-slate-500" />
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">To</span>
              <input
                type="date"
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
                className="min-w-0 bg-transparent text-sm font-bold text-slate-700 outline-none"
              />
            </label>

            <div className="flex items-center gap-2 rounded-2xl border border-white/20 bg-white px-4 py-2.5">
              <Filter size={17} className="text-cyan-700" />
              <select
                value={selectedStatus}
                onChange={(event) => setSelectedStatus(event.target.value)}
                className="min-w-[145px] bg-transparent text-sm font-black text-cyan-800 outline-none"
              >
                <option value="All">All Applications</option>
                {APPLICATION_STATUSES.map((status) => (
                  <option key={status} value={status}>{status}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-bold text-cyan-200/70">
              Showing <span className="text-white">{filteredApplications.length}</span> of {applications.length} applications
            </p>
            {(fromDate || toDate || selectedStatus !== "All" || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setFromDate("");
                  setToDate("");
                  setSelectedStatus("All");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] font-black text-cyan-100 transition hover:bg-white/10 hover:text-white"
              >
                <RotateCcw size={13} />
                Clear Filters
              </button>
            )}
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {["All", ...APPLICATION_STATUSES].map((status) => {
              const count = status === "All"
                ? applications.length
                : applications.filter((a) => (a.status || "Submitted") === status).length;
              if (status !== "All" && count === 0) return null;
              const active = selectedStatus === status;
              return (
                <button key={status} type="button" onClick={() => setSelectedStatus(status)}
                  className={`rounded-full px-3 py-1.5 text-[11px] font-black transition ${active ? "bg-cyan-500 text-white shadow-md shadow-cyan-500/30" : "border border-white/20 bg-white/10 text-cyan-100 hover:bg-white/20"}`}>
                  {status} · {count}
                </button>
              );
            })}
          </div>

          {message && (
            <div className="mt-4 rounded-2xl border border-cyan-100 bg-cyan-50 px-4 py-3 text-xs font-bold text-cyan-800">
              {message}
            </div>
          )}
        </section>

        <section className="staff-fill-main mt-5 flex flex-col">
          {loading ? (
            <div className="flex flex-1 items-center justify-center rounded-3xl border border-slate-200 bg-white p-12 text-center text-sm font-semibold text-slate-400 shadow-sm">
              Customer applications loading...
            </div>
          ) : filteredApplications.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-sm">
              <FileText className="mx-auto text-slate-300" size={36} />
              <h2 className="mt-3 text-lg font-black text-slate-700">
                No Applications Found
              </h2>
              <p className="mt-1 text-xs font-medium text-slate-400">
                Search / date / status filter മാറ്റി വീണ്ടും നോക്കൂ.
              </p>
            </div>
          ) : (
            <>
            {/* Applications — shared advanced DataTable. Status/note stay
                editable in-row exactly as the cards (Save/Delete unchanged,
                no pagination so an unsaved edit is never hidden); row click
                expands submitted/documents/note details. Status chips,
                search and date filters above stay. */}
            <DataTable
              rows={filteredApplications}
              rowKey={(application) => application.applicationNumber}
              storageKey="app-services-applications"
              emptyText="No Applications Found"
              minTableWidth={1180}
              groupOptions={[
                { key: "status", label: "Status", value: (application) => application.status || "Submitted" },
                { key: "service", label: "Service", value: (application) => application.service },
              ]}
              columns={[
                {
                  key: "application", label: "Application", sortable: true,
                  sortValue: (application) => application.applicationNumber,
                  render: (application) => (
                    <span>
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3 py-2 text-sm font-black tracking-[0.18em] text-white">
                        <Hash size={14} />
                        {application.applicationNumber}
                      </span>
                      <span className="mt-1.5 block text-[10px] font-black text-slate-500">{formatDate(application.submittedAt)}</span>
                    </span>
                  ),
                },
                {
                  key: "customer", label: "Customer", sortable: true,
                  sortValue: (application) => application.customer?.name || "",
                  render: (application) => (
                    <span>
                      <span className="flex items-center gap-2 font-black text-slate-900">
                        <UserRound size={16} className="text-cyan-600" />
                        {application.customer?.name || "Customer"}
                      </span>
                      <span className="mt-1 flex items-center gap-2 text-xs font-semibold text-slate-500">
                        <span><span className="text-slate-400">Mobile:</span> {application.customer?.mobile || "—"}</span>
                        {application.customer?.mobile && (
                          <a
                            href={whatsappWebUrl(application.customer.mobile)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`WhatsApp ${application.customer.name || "customer"}`}
                            title="Open WhatsApp chat"
                            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                          >
                            <MessageCircle size={16} strokeWidth={2.4} />
                          </a>
                        )}
                      </span>
                    </span>
                  ),
                },
                {
                  key: "service", label: "Service", sortable: true,
                  sortValue: (application) => application.service,
                  render: (application) => (
                    <span className="text-xs font-semibold text-slate-500">
                      <span className="block text-sm font-bold text-slate-700">{application.service}</span>
                      <span className="block"><span className="text-slate-400">For:</span> {application.audience || "—"}</span>
                      <span className="block"><span className="text-slate-400">Documents:</span> {application.documentNames?.length || 0}</span>
                    </span>
                  ),
                },
                {
                  key: "status", label: "Application Status", sortable: true, minWidth: 180,
                  sortValue: (application) => application.status || "Submitted",
                  render: (application) => (
                    <select
                      value={application.status || "Submitted"}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(event) =>
                        updateLocal(application.applicationNumber, {
                          status: event.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-cyan-200 bg-white px-3.5 py-3 text-sm font-black text-cyan-700 outline-none focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10"
                    >
                      {APPLICATION_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  ),
                },
                {
                  key: "note", label: "Note / Customer Message", minWidth: 260,
                  render: (application) => (
                    <textarea
                      value={application.note || ""}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(event) =>
                        updateLocal(application.applicationNumber, {
                          note: event.target.value,
                        })
                      }
                      rows={3}
                      placeholder="ഉദാ: Aadhaar copy pending / Payment ₹500 pending / Original document കൊണ്ടുവരണം..."
                      className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm font-medium text-slate-700 outline-none placeholder:text-slate-400 focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10"
                    />
                  ),
                },
                {
                  key: "actions", label: "Actions", hideable: false,
                  render: (application) => (
                    <span className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); void saveApplication(application); }}
                        disabled={savingNumber === application.applicationNumber || savedSnapshot[application.applicationNumber] === snapshotOf(application)}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-5 py-3 text-sm font-black text-white shadow-lg shadow-cyan-500/20 transition hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Save size={16} />
                        {savingNumber === application.applicationNumber
                          ? "Saving..."
                          : savedSnapshot[application.applicationNumber] === snapshotOf(application)
                            ? "Saved ✓"
                            : "Save Changes"}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); void deleteApplication(application.applicationNumber); }}
                        disabled={deletingNumber === application.applicationNumber}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-3 text-sm font-black text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                        title="Admin only: permanently delete this application"
                      >
                        <Trash2 size={16} />
                        {deletingNumber === application.applicationNumber ? "Deleting..." : "Delete"}
                      </button>
                      {savedSnapshot[application.applicationNumber] !== undefined &&
                        savedSnapshot[application.applicationNumber] !== snapshotOf(application) && (
                        <span className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                          Unsaved changes — tap Save Changes to update the customer.
                        </span>
                      )}
                    </span>
                  ),
                },
              ]}
              expandRender={(application) => (
                <div className="rounded-2xl border border-cyan-100 bg-gradient-to-br from-cyan-50/70 via-white to-blue-50/60 p-4 text-xs sm:p-5">
                  <div className="grid gap-2 font-semibold text-slate-500 sm:grid-cols-2">
                    <p><span className="text-slate-400">Application:</span> {application.applicationNumber}</p>
                    <p><span className="text-slate-400">Service:</span> {application.service}</p>
                    <p><span className="text-slate-400">For:</span> {application.audience || "—"}</p>
                    <p><span className="text-slate-400">Documents:</span> {application.documentNames?.length || 0}</p>
                  </div>
                  <div className="mt-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5">
                    <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Submitted</p>
                    <p className="mt-1 font-bold text-slate-600">{new Date(application.submittedAt).toLocaleString("en-IN")}</p>
                  </div>
                  {application.note && (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 font-bold text-amber-800">
                      Customer-visible note: {application.note}
                    </div>
                  )}
                  {application.updatedAt && (
                    <p className="mt-3 text-[10px] font-semibold text-slate-400">
                      Last updated: {new Date(application.updatedAt).toLocaleString("en-IN")}
                    </p>
                  )}
                </div>
              )}
            />
            </>
          )}
        </section>
      </div>
    </main>
  );
}
