"use client";

/* Admin-only bulk import of customers (name + mobile) from Excel/CSV into
   Customer Details, so Service Entry search (4 mobile digits / 3 name
   letters) finds them. Inline panel on the page — never a popup.
   Logic lives in ./customerImport.ts (pure, dummy-tested). */

import React, { useRef, useState } from "react";
import {
  Upload, Download, FileSpreadsheet, CheckCircle2, AlertTriangle,
  RefreshCw, X, FileWarning,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  applyImport, attentionRowsCsv, buildImportPreview, dedupeCustomers,
  type ImportCustomerRecord, type ImportPreview, type ImportRowStatus,
} from "./customerImport";

/* Central shared store — same row/key/keys Service Entry syncs, so imported
   customers reach every centre computer. */
const CENTRAL_STORAGE_ROW_ID = 999999;
const CENTRAL_STORAGE_VERSION = 1;
const CENTRAL_STORAGE_KEY = "__smart_akshaya_shared_storage__";
const SHARED_STORAGE_KEYS = [
  "managedServices", "managedWallets", "walletTransactions", "managedCustomers",
  "savedBillsList", "serviceEntries", "smart_akshaya_bills", "performanceRecords",
  "billedServicesData", "deletedBillIds", "billNumberRegistry",
] as const;
type SharedKey = (typeof SHARED_STORAGE_KEYS)[number];
type SharedStore = Partial<Record<SharedKey, unknown[]>>;

const readLocalArray = (key: string): unknown[] => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(v) ? v : [];
  } catch { return []; }
};

const recordIdentity = (item: any, key: SharedKey): string => {
  const id = item?.id ?? item?.billId ?? item?.staffId;
  if (id !== undefined && id !== null && String(id).trim() !== "") return `id:${String(id)}`;
  if (key === "managedCustomers") {
    return `customer:${String(item?.mobile ?? "").trim()}:${String(item?.name ?? "").trim().toLowerCase()}`;
  }
  if (key === "managedServices") return `service:${String(item?.name ?? "").trim().toLowerCase()}`;
  return `value:${JSON.stringify(item)}`;
};

/* Same merge semantics as Service Entry's syncCentralStorage (admin here,
   so local wins for managedServices too). */
const mergeSharedArrays = (remote: unknown[] = [], local: unknown[] = [], key: SharedKey): unknown[] => {
  const merged = new Map<string, unknown>();
  for (const item of remote) {
    if (item && typeof item === "object") merged.set(recordIdentity(item, key), item);
  }
  for (const item of local) {
    if (item && typeof item === "object") merged.set(recordIdentity(item, key), item);
  }
  return Array.from(merged.values());
};

type CentralLoad = { ok: boolean; store: SharedStore | null };

async function loadCentralStore(): Promise<CentralLoad> {
  try {
    const { data, error } = await supabase
      .from("feature_permissions")
      .select("id, permissions")
      .eq("id", CENTRAL_STORAGE_ROW_ID)
      .limit(1);
    if (error) return { ok: false, store: null };
    const row = Array.isArray(data) && data.length > 0 ? data[0] : null;
    if (!row) return { ok: true, store: null };
    const payload = row.permissions as any;
    if (!payload || typeof payload !== "object") return { ok: true, store: null };
    if (payload.storageKey && payload.storageKey !== CENTRAL_STORAGE_KEY) {
      return { ok: true, store: null };
    }
    const store = payload.data as SharedStore | undefined;
    return { ok: true, store: store && typeof store === "object" ? store : null };
  } catch {
    return { ok: false, store: null };
  }
}

async function saveCentralStore(store: SharedStore): Promise<boolean> {
  const permissions = {
    storageKey: CENTRAL_STORAGE_KEY,
    version: CENTRAL_STORAGE_VERSION,
    data: store,
  };
  try {
    const { error } = await supabase
      .from("feature_permissions")
      .update({ permissions, updated_at: new Date().toISOString() })
      .eq("id", CENTRAL_STORAGE_ROW_ID);
    if (!error) return true;
    const { error: insertError } = await supabase
      .from("feature_permissions")
      .insert({ id: CENTRAL_STORAGE_ROW_ID, permissions, updated_at: new Date().toISOString() });
    return !insertError;
  } catch {
    return false;
  }
}

const STATUS_LABEL: Record<ImportRowStatus, { text: string; cls: string }> = {
  new: { text: "പുതിയത് · New", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  review: { text: "ശ്രദ്ധിക്കുക · Review", cls: "bg-amber-50 text-amber-800 border-amber-300" },
  existing: { text: "നിലവിലുണ്ട് · Existing", cls: "bg-cyan-50 text-cyan-700 border-cyan-200" },
  duplicate: { text: "ആവർത്തനം · Duplicate", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  invalid: { text: "ശരിയല്ല · Invalid", cls: "bg-rose-50 text-rose-700 border-rose-200" },
};

export default function CustomerImportPanel({ onImported }: { onImported: () => void }) {
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [sheetRows, setSheetRows] = useState<unknown[][]>([]);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [centralChecked, setCentralChecked] = useState<boolean | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const localCustomers = (): ImportCustomerRecord[] =>
    readLocalArray("managedCustomers") as ImportCustomerRecord[];

  async function handleFile(file?: File) {
    if (!file) return;
    setFileName(file.name);
    setError("");
    setResult(null);
    setPreview(null);
    setBusy(true);
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true });
      if (!rows.length) {
        setError("ഫയലിൽ ഡാറ്റ കണ്ടെത്തിയില്ല. / No data found in this file.");
        return;
      }
      // Duplicate check includes central customers when readable, so a
      // customer added on another centre computer is not added twice.
      const central = await loadCentralStore();
      setCentralChecked(central.ok);
      const centralCustomers = (central.store?.managedCustomers || []) as ImportCustomerRecord[];
      const existing = dedupeCustomers([centralCustomers, localCustomers()]);
      setSheetRows(rows);
      setPreview(buildImportPreview(rows, existing));
    } catch {
      setError("ഫയൽ വായിക്കാൻ കഴിഞ്ഞില്ല. .xlsx, .xls അല്ലെങ്കിൽ .csv ഫയൽ ഉപയോഗിക്കുക. / Could not read the file. Use .xlsx, .xls or .csv.");
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function downloadTemplate() {
    const XLSX = await import("xlsx");
    const data = [
      ["Customer ID", "Name", "Mobile", "Email", "Address", "Remarks"],
      ["", "Sample Customer", "9876543210", "", "Pookiparamb", ""],
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data), "Customers");
    XLSX.writeFile(wb, "Customer_Import_Template.xlsx");
  }

  function downloadAttentionCsv() {
    if (!preview) return;
    const blob = new Blob(["﻿" + attentionRowsCsv(preview)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "customer-import-review-rows.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function runImport() {
    if (!preview || busy) return;
    setBusy(true);
    setError("");
    try {
      // Fresh central read right before writing. If it fails we save locally
      // only and NEVER overwrite central with a possibly stale snapshot.
      const central = await loadCentralStore();
      const centralCustomers = (central.store?.managedCustomers || []) as ImportCustomerRecord[];
      const base = dedupeCustomers([centralCustomers, localCustomers()]);
      // Rebuild the preview against the freshest list (ids/dupes rechecked).
      const freshPreview = buildImportPreview(sheetRows, base);
      const { customers, added, profileFilled } = applyImport(base, freshPreview);

      localStorage.setItem("managedCustomers", JSON.stringify(customers));

      let synced = false;
      if (central.ok) {
        const store: SharedStore = {};
        for (const key of SHARED_STORAGE_KEYS) {
          if (key === "managedCustomers") { store[key] = customers; continue; }
          store[key] = mergeSharedArrays(
            Array.isArray(central.store?.[key]) ? (central.store[key] as unknown[]) : [],
            readLocalArray(key),
            key,
          );
        }
        // Deleted bills must never resurrect (same guard as Service Entry).
        const deletedIds = new Set(((store.deletedBillIds || []) as unknown[]).map(String));
        if (deletedIds.size) {
          for (const key of SHARED_STORAGE_KEYS) {
            if (key === "deletedBillIds" || !Array.isArray(store[key])) continue;
            store[key] = (store[key] as any[]).filter(
              (item: any) => !deletedIds.has(String(item?.billId || item?.billID || item?.invoiceId || item?.billNumber || item?.id || "")),
            );
          }
        }
        synced = await saveCentralStore(store);
        if (synced) {
          // Mirror the merged store locally (never blank out a local list).
          for (const key of SHARED_STORAGE_KEYS) {
            const value = store[key];
            if (Array.isArray(value) && !(value.length === 0 && readLocalArray(key).length > 0)) {
              localStorage.setItem(key, JSON.stringify(value));
            }
          }
        }
      }

      const reviewNote = freshPreview.reviewCount > 0
        ? ` ശ്രദ്ധിക്കേണ്ട ${freshPreview.reviewCount} എണ്ണം (ഇതേ നമ്പർ വേറെ പേരിലും) വേറെ കസ്റ്റമറായി ചേർത്തിട്ടുണ്ട്.`
        : "";
      const summary =
        `${added} പുതിയ കസ്റ്റമർമാരെ ചേർത്തു` +
        (profileFilled > 0 ? `, ${profileFilled} പേരുടെ വിവരങ്ങൾ പൂരിപ്പിച്ചു` : "") +
        (freshPreview.existingCount > 0 ? `, ${freshPreview.existingCount} പേർ നിലവിലുള്ളവർ (മാറ്റമില്ല)` : "") +
        (freshPreview.invalidCount > 0 ? `, ${freshPreview.invalidCount} ശരിയല്ലാത്തവ ഒഴിവാക്കി` : "") +
        "." + reviewNote;
      setResult({
        ok: synced,
        text: synced
          ? `${summary} എല്ലാ സെന്റർ കമ്പ്യൂട്ടറുകളിലേക്കും sync ആയി. Service Entry-യിൽ നമ്പറിന്റെ 4 അക്കം അല്ലെങ്കിൽ പേരിന്റെ 3 അക്ഷരം ടൈപ്പ് ചെയ്താൽ കാണാം.`
          : `${summary} ഈ കമ്പ്യൂട്ടറിൽ save ആയി, പക്ഷേ central sync ഇപ്പോൾ നടന്നില്ല — ഇന്റർനെറ്റ് ശരിയായ ശേഷം Service Entry തുറന്നാൽ മറ്റ് കമ്പ്യൂട്ടറുകളിലേക്കും sync ആകും.`,
      });
      setPreview(null);
      setSheetRows([]);
      setFileName("");
      onImported();
    } catch {
      setError("Import നടന്നില്ല. വീണ്ടും ശ്രമിക്കുക. / Import failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const statCards = preview
    ? [
        ["ആകെ വരികൾ · Total", preview.total, "text-slate-800"],
        ["പുതിയത് · New", preview.newCount, "text-emerald-700"],
        ["ശ്രദ്ധിക്കുക · Review", preview.reviewCount, "text-amber-700"],
        ["നിലവിലുണ്ട് · Existing", preview.existingCount, "text-cyan-700"],
        ["ആവർത്തനം · Duplicate", preview.duplicateCount, "text-slate-600"],
        ["ശരിയല്ല · Invalid", preview.invalidCount, "text-rose-700"],
      ] as const
    : [];

  return (
    <section className="space-y-4 rounded-3xl border border-slate-200/80 bg-white/95 p-5 shadow-[0_12px_35px_rgba(15,23,42,0.06)] backdrop-blur-xl sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-black text-slate-800">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-100 to-cyan-100 text-emerald-700">
              <Upload size={17} />
            </span>
            Import Customers — കസ്റ്റമർമാരെ ചേർക്കുക
          </h3>
          <p className="mt-1 max-w-2xl text-xs font-medium text-slate-500">
            Excel / CSV ഫയലിൽ നിന്ന് പേരും മൊബൈൽ നമ്പറും ഒരുമിച്ച് ചേർക്കാം. ചേർത്ത ശേഷം Service
            Entry-യിൽ നമ്പറിന്റെ 4 അക്കം അല്ലെങ്കിൽ പേരിന്റെ 3 അക്ഷരം ടൈപ്പ് ചെയ്താൽ കസ്റ്റമർ
            automatically വരും. പിന്നീട് കൂടുതൽ നമ്പറുകൾ ഇതേ രീതിയിൽ വീണ്ടും ചേർക്കാം — നിലവിലുള്ളവർ
            duplicate ആകില്ല, ബാലൻസ്/തുകകൾ ഒരിക്കലും മാറില്ല.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadTemplate}
          className="inline-flex items-center gap-2 rounded-xl border border-cyan-200 bg-cyan-50 px-3.5 py-2 text-xs font-black text-cyan-700 transition hover:-translate-y-0.5 hover:bg-cyan-100"
        >
          <Download size={15} /> Template
        </button>
      </div>

      <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50/50 p-6 text-center transition hover:bg-emerald-50">
        <FileSpreadsheet size={28} className="mb-2 text-emerald-600" />
        <b className="text-sm text-slate-800">Excel / CSV ഫയൽ തിരഞ്ഞെടുക്കുക</b>
        <span className="mt-1 text-[11px] font-medium text-slate-500">
          .xlsx, .xls, .csv — ആദ്യ Sheet വായിക്കും. Columns: Customer ID, Name, Mobile
          (Email, Address, Remarks കൂടി ആകാം)
        </span>
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </label>

      {busy && !preview && (
        <p className="flex items-center gap-2 text-xs font-bold text-slate-500">
          <RefreshCw size={14} className="animate-spin" /> ഫയൽ പരിശോധിക്കുന്നു…
        </p>
      )}
      {error && (
        <p className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-bold text-rose-700">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {error}
        </p>
      )}
      {result && (
        <p className={`flex items-start gap-2 rounded-2xl border p-3.5 text-xs font-bold ${
          result.ok
            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
            : "border-amber-300 bg-amber-50 text-amber-900"
        }`}>
          {result.ok
            ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
            : <AlertTriangle size={15} className="mt-0.5 shrink-0" />}
          {result.text}
        </p>
      )}

      {preview && (
        <div className="space-y-4">
          <p className="text-xs font-black text-slate-700">
            {fileName} — Import ചെയ്യുന്നതിന് മുമ്പ് പരിശോധിക്കുക (Preview)
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {statCards.map(([label, value, cls]) => (
              <div key={label} className="rounded-2xl border border-slate-100 bg-slate-50/80 p-3.5">
                <p className={`text-xl font-black ${cls}`}>{value}</p>
                <p className="mt-0.5 text-[10px] font-black uppercase tracking-wide text-slate-400">{label}</p>
              </div>
            ))}
          </div>

          {preview.moneyColumnsIgnored.length > 0 && (
            <p className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-bold text-amber-900">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              ഫയലിലെ തുക കോളം ({preview.moneyColumnsIgnored.join(", ")}) import ചെയ്യില്ല —
              ബാലൻസ്/കണക്കുകൾ സുരക്ഷിതമായിരിക്കാൻ പേരും നമ്പറും മാത്രമേ ചേർക്കൂ. / Money columns
              are ignored to protect the tallies.
            </p>
          )}
          {(preview.idsPreserved > 0 || preview.idsRegenerated > 0) && (
            <p className="text-xs font-bold text-slate-600">
              Customer ID: {preview.idsPreserved} എണ്ണം ഫയലിലെ അതേ ID നിലനിർത്തും
              {preview.idsRegenerated > 0 &&
                `, ${preview.idsRegenerated} എണ്ണത്തിന് പുതിയ ID ഉണ്ടാക്കും (ഫയലിൽ ID ആവർത്തിച്ചതോ വേറെ കസ്റ്റമറുടേതോ ആയതിനാൽ)`}
              .
            </p>
          )}
          {centralChecked === false && (
            <p className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-bold text-amber-900">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              Central list ഇപ്പോൾ വായിക്കാൻ കഴിഞ്ഞില്ല — duplicate പരിശോധന ഈ കമ്പ്യൂട്ടറിലെ
              list വെച്ച് മാത്രമാണ്. Import ചെയ്താൽ ഈ കമ്പ്യൂട്ടറിൽ save ആകും; Service Entry
              തുറക്കുമ്പോൾ മറ്റ് കമ്പ്യൂട്ടറുകളിലേക്ക് sync ആകും.
            </p>
          )}
          {preview.reviewCount > 0 && (
            <p className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-bold text-amber-900">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              {preview.reviewCount} നമ്പർ വേറെ പേരിലും ഉണ്ട് (Review എന്ന് അടയാളപ്പെടുത്തിയവ).
              അവ വേറെ കസ്റ്റമറായി ചേർക്കും — ഒരാളുടെ തന്നെ പേരിന്റെ വ്യത്യാസമാണെങ്കിൽ ഫയൽ
              തിരുത്തി വീണ്ടും തിരഞ്ഞെടുക്കുക.
            </p>
          )}

          <div className="max-h-96 overflow-auto rounded-2xl border border-slate-200">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="sticky top-0 bg-slate-100">
                <tr>
                  {["വരി", "പേര് · Name", "മൊബൈൽ · Mobile", "Customer ID", "സ്ഥിതി · Status", "കുറിപ്പ്"].map((h) => (
                    <th key={h} className="p-3 font-black text-slate-600">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((r) => (
                  <tr key={r.rowNumber} className="border-t border-slate-100">
                    <td className="p-3 font-semibold text-slate-400">{r.rowNumber}</td>
                    <td className="p-3 font-black text-slate-800">{r.name || "—"}</td>
                    <td className="p-3 font-mono font-semibold text-slate-600">{r.mobile || r.mobileRaw || "—"}</td>
                    <td className="p-3 font-mono text-[11px] text-slate-500">
                      {r.plannedId || r.fileId || "—"}
                      {r.idPreserved && <span className="ml-1 font-sans font-bold text-emerald-600">(ഫയലിലേത്)</span>}
                    </td>
                    <td className="p-3">
                      <span className={`inline-block rounded-full border px-2.5 py-1 text-[10px] font-black ${STATUS_LABEL[r.status].cls}`}>
                        {STATUS_LABEL[r.status].text}
                      </span>
                    </td>
                    <td className="max-w-[320px] p-3 font-medium text-slate-500">{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy || preview.newCount + preview.existingCount === 0}
              onClick={runImport}
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-cyan-600 px-5 py-3 text-xs font-black text-white shadow-lg shadow-emerald-500/20 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? <RefreshCw size={15} className="animate-spin" /> : <Upload size={15} />}
              {busy ? "Import ചെയ്യുന്നു…" : `Import ചെയ്യുക (${preview.newCount} പുതിയത്)`}
            </button>
            {(preview.invalidCount > 0 || preview.reviewCount > 0 || preview.duplicateCount > 0) && (
              <button
                type="button"
                onClick={downloadAttentionCsv}
                className="inline-flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-black text-amber-800 transition hover:bg-amber-100"
              >
                <FileWarning size={15} /> ശ്രദ്ധിക്കേണ്ട വരികൾ CSV
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => { setPreview(null); setSheetRows([]); setFileName(""); }}
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-black text-slate-600 transition hover:bg-slate-50"
            >
              <X size={15} /> ഒഴിവാക്കുക · Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
