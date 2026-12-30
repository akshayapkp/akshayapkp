"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Copy, Check, Download, FileText, Link2, LoaderCircle, MessageCircle,
  RefreshCw, Search, ShieldCheck, Trash2, X, Clock3,
} from "lucide-react";
import { confirmPopup } from "@/lib/components/AppPopup";
import DataTable from "@/app/components/DataTable";
import { FORMS, FORM_TYPES, type FormType } from "@/app/customer-forms/forms";
import { buildCustomerFormPdf, pdfFileName } from "@/app/customer-forms/pdf";

interface Submission {
  id: string; reference: string; form_type: FormType; data: any;
  customer_name: string; mobile: string; status: string; created_at: string;
}
interface GeneratedLink { formType: FormType; url: string; expiresAt: string; expiryHours: number }

const STATUS_LABEL: Record<string, string> = {
  new: "🆕 New", downloaded: "⬇ Downloaded", printed: "🖨 Printed",
};

export default function CustomerFormsStaff() {
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [generating, setGenerating] = useState<FormType | null>(null);
  const [link, setLink] = useState<GeneratedLink | null>(null);
  const [copied, setCopied] = useState(false);
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState<"all" | "today" | string>("all");
  const [downloading, setDownloading] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/customer-forms", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not load Generated Forms.");
      setSubmissions(j.data || []);
      setNotice("");
    } catch (e: any) {
      setNotice(e.message || "Could not load Generated Forms.");
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const generate = async (formType: FormType) => {
    setGenerating(formType); setNotice("");
    try {
      const r = await fetch("/api/customer-forms", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate", formType }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Link generate ചെയ്യാനായില്ല.");
      setLink({
        formType, url: `${window.location.origin}${j.path}`,
        expiresAt: j.expiresAt, expiryHours: j.expiryHours,
      });
      setCopied(false);
    } catch (e: any) {
      setNotice(e.message || "Link generate ചെയ്യാനായില്ല.");
    } finally { setGenerating(null); }
  };

  const whatsappUrl = (l: GeneratedLink) => {
    const msg = `നമസ്കാരം, അക്ഷയ പൂക്കിപ്പറമ്പിൽ നിന്നാണ്. ${FORMS[l.formType].nameMl} ഫോം പൂരിപ്പിക്കാൻ ഈ ലിങ്ക് തുറക്കുക (ഒരിക്കൽ മാത്രം ഉപയോഗിക്കാം, ${l.expiryHours} മണിക്കൂറിനുള്ളിൽ): ${l.url}`;
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };

  const download = async (s: Submission) => {
    setDownloading(s.id);
    try {
      const blob = await buildCustomerFormPdf(s.form_type, s.data);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = pdfFileName(s.form_type, s.data);
      a.click();
      URL.revokeObjectURL(a.href);
      if (s.status === "new") void setStatus(s, "downloaded");
    } finally { setDownloading(null); }
  };

  const setStatus = async (s: Submission, status: string) => {
    setSubmissions(old => old.map(x => (x.id === s.id ? { ...x, status } : x)));
    await fetch("/api/customer-forms", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: s.id, status }),
    }).catch(() => undefined);
  };

  const remove = async (s: Submission) => {
    if (!await confirmPopup(`Delete ${s.customer_name} (${s.reference})?`, { danger: true })) return;
    await fetch(`/api/customer-forms?id=${encodeURIComponent(s.id)}`, { method: "DELETE" });
    setSubmissions(old => old.filter(x => x.id !== s.id));
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const todayKey = new Date().toDateString();
    return submissions.filter(s => {
      const created = new Date(s.created_at);
      if (dateFilter === "today" && created.toDateString() !== todayKey) return false;
      if (dateFilter !== "all" && dateFilter !== "today" &&
          created.toISOString().slice(0, 10) !== dateFilter) return false;
      if (!q) return true;
      return [s.customer_name, s.mobile, s.reference, FORMS[s.form_type]?.name]
        .some(v => String(v || "").toLowerCase().includes(q));
    });
  }, [submissions, search, dateFilter]);

  return (
    <main className="staff-fill min-h-0 w-full overflow-y-auto bg-[var(--staff-background,#f7f3ff)] px-4 py-5 dark:bg-slate-950 sm:px-6">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Customer Forms</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-300">
            One-time link ഉണ്ടാക്കി customer-ന് WhatsApp-ൽ അയക്കുക. അവർ ഫോണിൽ Malayalam-ൽ
            പൂരിപ്പിക്കും, PDF ഇവിടെ Generated Forms-ൽ വരും. Link 24 മണിക്കൂർ valid, ഒരിക്കൽ മാത്രം.
          </p>
        </div>
      </header>

      {notice && (
        <div role="status" className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
          {notice}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FORM_TYPES.map(type => {
          const f = FORMS[type];
          return (
            <button key={type} onClick={() => generate(type)} disabled={generating !== null}
              className="group rounded-[24px] bg-gradient-to-br from-violet-700 via-violet-600 to-fuchsia-600 p-5 text-left text-white shadow-lg shadow-violet-300/40 transition hover:brightness-110 disabled:opacity-60 dark:shadow-none">
              <FileText size={30} className="mb-3 opacity-90" />
              <div className="text-lg font-black leading-snug">{f.nameMl}</div>
              <div className="mt-0.5 text-sm font-semibold opacity-85">{f.name}</div>
              <p className="mt-2 text-xs leading-5 opacity-75">{f.descMl} • {f.steps.length} steps</p>
              <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-extrabold text-violet-700">
                {generating === type
                  ? <><LoaderCircle size={16} className="animate-spin" /> Link ഉണ്ടാക്കുന്നു…</>
                  : <><Link2 size={16} /> Generate Link</>}
              </span>
            </button>
          );
        })}
      </section>

      <section className="staff-fill-main mt-7 rounded-[24px] border border-violet-100 bg-white/90 p-4 shadow-sm dark:border-white/10 dark:bg-white/5 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-black text-slate-900 dark:text-white">
            Generated Forms <span className="text-sm font-bold text-violet-500">({visible.length})</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Name, mobile, reference…"
                className="w-52 rounded-full border border-violet-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-violet-500 dark:bg-white/10 dark:text-white" />
            </label>
            <select value={dateFilter === "all" || dateFilter === "today" ? dateFilter : "date"}
              onChange={e => setDateFilter(e.target.value === "date" ? new Date().toISOString().slice(0, 10) : e.target.value)}
              className="rounded-full border border-violet-200 bg-white px-3 py-2 text-sm font-semibold dark:bg-white/10 dark:text-white">
              <option value="all">All dates</option>
              <option value="today">Today</option>
              <option value="date">Pick a date…</option>
            </select>
            {dateFilter !== "all" && dateFilter !== "today" && (
              <input type="date" value={dateFilter} onChange={e => setDateFilter(e.target.value || "all")}
                className="rounded-full border border-violet-200 bg-white px-3 py-2 text-sm dark:bg-white/10 dark:text-white" />
            )}
            <button onClick={() => void load()}
              className="flex items-center gap-1.5 rounded-full bg-violet-600 px-4 py-2 text-sm font-extrabold text-white">
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
          </div>
        </div>

        {/* Generated Forms inbox — shared advanced DataTable. Search/date
            filters above stay; generate-link/copy/WhatsApp flow untouched. */}
        {loading ? (
          <div className="py-10 text-center text-slate-400">
            <LoaderCircle className="mx-auto animate-spin" /> Loading…
          </div>
        ) : (
          <DataTable
            rows={visible}
            rowKey={(s) => s.id}
            storageKey="customer-forms-generated"
            emptyText="ഇതുവരെ submissions ഇല്ല. മുകളിൽ നിന്ന് link generate ചെയ്ത് customer-ന് അയക്കൂ."
            pageSize={25}
            minTableWidth={760}
            groupOptions={[
              { key: "form", label: "Form", value: (s) => FORMS[s.form_type]?.nameMl || s.form_type },
              { key: "status", label: "Status", value: (s) => STATUS_LABEL[s.status] || s.status },
              { key: "date", label: "Date", value: (s) => new Date(s.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) },
            ]}
            columns={[
              {
                key: "customer", label: "Customer", sortable: true,
                sortValue: (s) => s.customer_name,
                render: (s) => <span className="font-bold text-slate-800 dark:text-white">{s.customer_name || "—"}</span>,
              },
              {
                key: "form", label: "Form", sortable: true,
                sortValue: (s) => FORMS[s.form_type]?.nameMl || s.form_type,
                render: (s) => <span className="text-slate-600 dark:text-slate-300">{FORMS[s.form_type]?.nameMl}</span>,
              },
              {
                key: "mobile", label: "Mobile", sortable: true,
                sortValue: (s) => s.mobile,
                render: (s) => <span className="text-slate-600 dark:text-slate-300">{s.mobile || "—"}</span>,
              },
              {
                key: "reference", label: "Reference", sortable: true,
                sortValue: (s) => s.reference,
                render: (s) => <span className="font-mono text-xs text-violet-600 dark:text-violet-300">{s.reference}</span>,
              },
              {
                key: "created", label: "Created", sortable: true,
                sortValue: (s) => Date.parse(s.created_at) || 0,
                render: (s) => (
                  <span className="text-slate-500 dark:text-slate-400">
                    {new Date(s.created_at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" })}
                  </span>
                ),
              },
              {
                key: "status", label: "Status", sortable: true,
                sortValue: (s) => STATUS_LABEL[s.status] || s.status,
                render: (s) => (
                  <select value={s.status} onClick={(e) => e.stopPropagation()} onChange={e => void setStatus(s, e.target.value)}
                    className="rounded-full border border-violet-200 bg-white px-2 py-1 text-xs font-bold dark:bg-white/10 dark:text-white">
                    {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                ),
              },
              {
                key: "action", label: "Action", hideable: false,
                render: (s) => (
                  <span className="flex gap-2">
                    <button onClick={(e) => { e.stopPropagation(); void download(s); }} disabled={downloading === s.id}
                      className="flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-extrabold text-white disabled:opacity-50">
                      {downloading === s.id ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />} PDF
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); void remove(s); }} aria-label="Delete"
                      className="rounded-full border border-rose-200 px-2.5 py-1.5 text-rose-500">
                      <Trash2 size={14} />
                    </button>
                  </span>
                ),
              },
            ]}
          />
        )}

      </section>

      {link && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
          onMouseDown={e => e.currentTarget === e.target && setLink(null)}>
          <div className="w-full max-w-lg rounded-[26px] bg-white p-6 shadow-2xl dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-black text-slate-900 dark:text-white">
                  <ShieldCheck className="text-emerald-500" /> Link Generated
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {FORMS[link.formType].nameMl} — customer-ന് ഈ link അയക്കുക.
                </p>
              </div>
              <button onClick={() => setLink(null)} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X size={19} />
              </button>
            </div>
            <div className="mt-4 break-all rounded-2xl bg-violet-50 px-4 py-3 font-mono text-xs leading-5 text-violet-900 dark:bg-white/10 dark:text-violet-100">
              {link.url}
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-amber-600">
              <Clock3 size={15} /> ഒരിക്കൽ മാത്രം ഉപയോഗിക്കാം • {link.expiryHours} മണിക്കൂറിനുള്ളിൽ
              ({new Date(link.expiresAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" })} വരെ)
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button onClick={async () => {
                  await navigator.clipboard.writeText(link.url).catch(() => undefined);
                  setCopied(true);
                }}
                className="flex items-center justify-center gap-2 rounded-2xl border-2 border-violet-300 px-4 py-3.5 font-extrabold text-violet-700 dark:text-violet-200">
                {copied ? <Check size={18} className="text-emerald-500" /> : <Copy size={18} />}
                {copied ? "Copied!" : "Copy Link"}
              </button>
              <a href={whatsappUrl(link)} target="_blank" rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-4 py-3.5 font-extrabold text-white shadow-lg shadow-emerald-200">
                <MessageCircle size={18} /> WhatsApp-ൽ അയക്കുക
              </a>
            </div>
          </div>
        </div>
      )}

    </main>
  );
}
