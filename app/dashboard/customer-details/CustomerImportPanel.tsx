"use client";

/* Admin-only bulk import of customers (name + mobile) from Excel/CSV into
   Customer Details, so Service Entry search (4 mobile digits / 3 name
   letters) finds them. Inline panel on the page — never a popup.
   Logic lives in ./customerImport.ts (pure, dummy-tested).

   Irfan's direction 2026-12-31: keep this screen very simple — heading,
   file box, preview table (Name | Mobile | Customer ID), Import/Cancel.
   No count cards, no status/notes columns, no explanation banners.
   Messages only when a real error occurs. All protections (duplicate-safe
   merge, balance preservation, Customer ID preserve, central sync,
   money columns ignored) stay silently in the logic. */

import React, { useRef, useState } from "react";
import { Upload, Download, FileSpreadsheet, RefreshCw, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { gateLocalStoreForEpoch } from "@/app/dashboard/lib/freshStart";
import {
  applyImport, buildImportPreview, dedupeCustomers,
  type ImportCustomerRecord, type ImportPreview,
} from "./customerImport";
import {
  buildCustomerExportRows, customerExportFilename, CUSTOMER_EXPORT_HEADERS,
  type ExportCustomerRecord,
} from "./customerExport";

/* Central shared store — same row/key/keys Service Entry syncs, so imported
   customers reach every centre computer. */
const CENTRAL_STORAGE_ROW_ID = 999999;
const CENTRAL_STORAGE_VERSION = 1;
const CENTRAL_STORAGE_KEY = "__smart_akshaya_shared_storage__";
const SHARED_STORAGE_KEYS = [
  "managedServices", "managedWallets", "walletTransactions", "managedCustomers",
  "savedBillsList", "serviceEntries", "smart_akshaya_bills", "performanceRecords",
  "billedServicesData", "deletedBillIds", "billNumberRegistry", "freshStartEpoch",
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

export default function CustomerImportPanel({ onImported, customers }: {
  onImported: () => void;
  /* Full roster as the page derives it (managedCustomers + Service
     Entry customers) — the Export button downloads exactly this list,
     topped up with any central-only customers. */
  customers: ExportCustomerRecord[];
}) {
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [sheetRows, setSheetRows] = useState<unknown[][]>([]);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const localCustomers = (): ImportCustomerRecord[] =>
    readLocalArray("managedCustomers") as ImportCustomerRecord[];

  async function handleFile(file?: File) {
    if (!file) return;
    setMessage(null);
    setPreview(null);
    setBusy(true);
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: "", raw: true });
      if (!rows.length) {
        setMessage({ ok: false, text: "No customers found in this file." });
        return;
      }
      // Duplicate check includes central customers when readable, so a
      // customer added on another centre computer is not added twice.
      const central = await loadCentralStore();
      const centralCustomers = (central.store?.managedCustomers || []) as ImportCustomerRecord[];
      const existing = dedupeCustomers([centralCustomers, localCustomers()]);
      const next = buildImportPreview(rows, existing);
      if (next.newCount + next.existingCount === 0) {
        setMessage({ ok: false, text: "No valid customers in this file." });
        return;
      }
      setSheetRows(rows);
      setPreview(next);
    } catch {
      setMessage({ ok: false, text: "Could not read this file. Use .xlsx, .xls or .csv." });
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function downloadTemplate() {
    const XLSX = await import("xlsx");
    const data = [
      ["Customer ID", "Name", "Mobile"],
      ["", "Sample Customer", "9876543210"],
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data), "Customers");
    XLSX.writeFile(wb, "Customer_Import_Template.xlsx");
  }

  /* One click: download ALL customers (full numbers, no duplicates) as
     Excel. Central customers are merged in too, so a customer added on
     another centre computer is not missed even before this computer's
     next sync. Read-only — export never writes anything. */
  async function exportCustomers() {
    if (exporting) return;
    setExporting(true);
    setMessage(null);
    try {
      const central = await loadCentralStore();
      const centralCustomers = (central.store?.managedCustomers || []) as ImportCustomerRecord[];
      const all = dedupeCustomers([centralCustomers, customers as ImportCustomerRecord[]]);
      const rows = buildCustomerExportRows(all);
      if (!rows.length) {
        setMessage({ ok: false, text: "No customers to export." });
        return;
      }
      const XLSX = await import("xlsx");
      const ws = XLSX.utils.aoa_to_sheet([[...CUSTOMER_EXPORT_HEADERS], ...rows]);
      // Mobile (and Customer ID) as text cells: full digits in Excel,
      // never scientific notation or a lost leading digit.
      for (let r = 1; r <= rows.length; r++) {
        for (const col of ["A", "C"]) {
          const cell = ws[`${col}${r + 1}`];
          if (cell) { cell.t = "s"; cell.z = "@"; }
        }
      }
      ws["!cols"] = [{ wch: 22 }, { wch: 30 }, { wch: 16 }, { wch: 14 }, { wch: 14 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Customers");
      XLSX.writeFile(wb, customerExportFilename());
    } catch {
      setMessage({ ok: false, text: "Export failed. Please try again." });
    } finally {
      setExporting(false);
    }
  }

  async function runImport() {
    if (!preview || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      // Fresh central read right before writing. If it fails we save locally
      // only and NEVER overwrite central with a possibly stale snapshot.
      const central = await loadCentralStore();
      const centralCustomers = (central.store?.managedCustomers || []) as ImportCustomerRecord[];
      // Fresh Start gate: stale local balances must not come back
      // through an import; central zeroed customers win, local-only
      // customers keep their place with money zeroed.
      const localStore: SharedStore = {};
      for (const key of SHARED_STORAGE_KEYS) localStore[key] = readLocalArray(key);
      const gate = gateLocalStoreForEpoch(central.store, localStore);
      const gatedLocal = gate.local as SharedStore;
      const base = dedupeCustomers([
        centralCustomers,
        (gatedLocal.managedCustomers || []) as ImportCustomerRecord[],
      ]);
      // Rebuild the preview against the freshest list (ids/dupes rechecked).
      const freshPreview = buildImportPreview(sheetRows, base);
      const { customers } = applyImport(base, freshPreview);

      localStorage.setItem("managedCustomers", JSON.stringify(customers));

      let synced = false;
      if (central.ok) {
        const store: SharedStore = {};
        for (const key of SHARED_STORAGE_KEYS) {
          if (key === "managedCustomers") { store[key] = customers; continue; }
          store[key] = mergeSharedArrays(
            Array.isArray(central.store?.[key]) ? (central.store[key] as unknown[]) : [],
            Array.isArray(gatedLocal[key]) ? (gatedLocal[key] as unknown[]) : [],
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
          // Mirror the merged store locally (never blank out a local
          // list — except after a Fresh Start, where empty is truth).
          for (const key of SHARED_STORAGE_KEYS) {
            const value = store[key];
            if (Array.isArray(value) && (gate.isNewer || !(value.length === 0 && readLocalArray(key).length > 0))) {
              localStorage.setItem(key, JSON.stringify(value));
            }
          }
        }
      }

      const notes: string[] = [];
      if (freshPreview.invalidCount > 0) {
        notes.push(`${freshPreview.invalidCount} row${freshPreview.invalidCount === 1 ? "" : "s"} skipped — invalid mobile number.`);
      }
      if (!synced) notes.push("Saved on this computer. Open Service Entry to sync.");
      setMessage({
        ok: notes.length === 0,
        text: ["Imported ✓", ...notes].join(" "),
      });
      setPreview(null);
      setSheetRows([]);
      onImported();
    } catch {
      setMessage({ ok: false, text: "Import failed. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  // Only rows that will be kept: new + review (added) and existing.
  // Invalid and in-file duplicate rows never show in the table.
  const previewRows = preview
    ? preview.rows.filter((r) => r.status === "new" || r.status === "review" || r.status === "existing")
    : [];

  return (
    <section className="space-y-4 rounded-3xl border border-slate-200/80 bg-white/95 p-5 shadow-[0_12px_35px_rgba(15,23,42,0.06)] backdrop-blur-xl sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-base font-black text-slate-800">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-100 to-cyan-100 text-emerald-700">
            <Upload size={17} />
          </span>
          Import Customers
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={downloadTemplate}
            className="inline-flex items-center gap-2 rounded-xl border border-cyan-200 bg-cyan-50 px-3.5 py-2 text-xs font-black text-cyan-700 transition hover:-translate-y-0.5 hover:bg-cyan-100"
          >
            <Download size={15} /> Template
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={exportCustomers}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 px-3.5 py-2 text-xs font-black text-white shadow-md shadow-emerald-500/20 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {exporting ? <RefreshCw size={15} className="animate-spin" /> : <Download size={15} />}
            {exporting ? "Exporting…" : "Export Customers"}
          </button>
        </div>
      </div>

      <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-200 bg-emerald-50/50 p-6 text-center transition hover:bg-emerald-50">
        <FileSpreadsheet size={28} className="mb-2 text-emerald-600" />
        <b className="text-sm text-slate-800">Choose Excel / CSV file</b>
        <span className="mt-1 text-[11px] font-medium text-slate-500">.xlsx, .xls, .csv</span>
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </label>

      {message && (
        <p className={`rounded-2xl border p-3.5 text-xs font-bold ${
          message.ok
            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
            : "border-rose-200 bg-rose-50 text-rose-700"
        }`}>
          {message.text}
        </p>
      )}

      {preview && (
        <div className="space-y-4">
          <div className="max-h-96 overflow-auto rounded-2xl border border-slate-200">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="sticky top-0 bg-slate-100">
                <tr>
                  {["Name", "Mobile", "Customer ID"].map((h) => (
                    <th key={h} className="p-3 font-black text-slate-600">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((r) => (
                  <tr key={r.rowNumber} className="border-t border-slate-100">
                    <td className="p-3 font-black text-slate-800">{r.name || "—"}</td>
                    <td className="p-3 font-mono font-semibold text-slate-600">{r.mobile || "—"}</td>
                    <td className="p-3 font-mono text-[11px] text-slate-500">{r.plannedId || r.fileId || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {preview.invalidCount > 0 && (
            <p className="text-xs font-bold text-rose-600">
              {preview.invalidCount} row{preview.invalidCount === 1 ? "" : "s"} will be skipped — invalid mobile number.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={runImport}
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-cyan-600 px-5 py-3 text-xs font-black text-white shadow-lg shadow-emerald-500/20 transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? <RefreshCw size={15} className="animate-spin" /> : <Upload size={15} />}
              {busy ? "Importing…" : "Import"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => { setPreview(null); setSheetRows([]); }}
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-black text-slate-600 transition hover:bg-slate-50"
            >
              <X size={15} /> Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
