"use client";

import { useCallback, useState } from "react";
import { CloudUpload, Database, RefreshCw, ShieldCheck, AlertTriangle, CheckCircle2 } from "lucide-react";

const KEYS = [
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
  "expensesData",
  "staff_attendance_logs",
  "role_feature_permissions",
  "customerApplications",
] as const;

type ScanRow = { key: string; count: number; bytes: number; valid: boolean; items: unknown[] };
type ResultRow = { key: string; localCount: number; cloudCount: number; verified: boolean };

const identity = (item: unknown) => {
  if (item === null || typeof item !== "object") return "value:" + JSON.stringify(item);
  const record = item as Record<string, unknown>;
  const stable = record.id ?? record.billId ?? record.billID ?? record.invoiceId ?? record.staffId ?? record.applicationNumber;
  if (stable !== undefined && stable !== null && String(stable).trim()) return "id:" + String(stable);
  return "value:" + JSON.stringify(item);
};

export default function DataMigrationPage() {
  const [scan, setScan] = useState<ScanRow[]>([]);
  const [results, setResults] = useState<ResultRow[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");

  const scanLocalData = useCallback(() => {
    setError("");
    setMessage("");
    setResults([]);
    const rows: ScanRow[] = KEYS.map((key) => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return { key, count: 0, bytes: 0, valid: true, items: [] };
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return { key, count: 0, bytes: new TextEncoder().encode(raw).length, valid: false, items: [] };
        return { key, count: parsed.length, bytes: new TextEncoder().encode(raw).length, valid: true, items: parsed };
      } catch {
        return { key, count: 0, bytes: 0, valid: false, items: [] };
      }
    });
    setScan(rows);
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    setMessage(`Scan complete: ${total.toLocaleString()} local records found. Nothing has been changed.`);
  }, []);

  const migrate = useCallback(async () => {
    if (!scan.length) {
      setError("ആദ്യം Scan Local Data അമർത്തുക.");
      return;
    }
    const invalid = scan.filter((row) => !row.valid);
    if (invalid.length) {
      setError("ചില Local Storage values JSON array അല്ല. അവയെ മാറ്റാതെ നിർത്തിയിട്ടുണ്ട്: " + invalid.map((row) => row.key).join(", "));
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");
    setResults([]);
    try {
      for (const row of scan) {
        if (!row.items.length) continue;
        let chunk: unknown[] = [];
        let chunkBytes = 0;
        const chunks: unknown[][] = [];
        for (const item of row.items) {
          const size = new TextEncoder().encode(JSON.stringify(item)).length;
          if (chunk.length && chunkBytes + size > 1_500_000) {
            chunks.push(chunk);
            chunk = [];
            chunkBytes = 0;
          }
          chunk.push(item);
          chunkBytes += size;
          if (size > 3_500_000) throw new Error(`A single record in ${row.key} is too large to upload safely.`);
        }
        if (chunk.length) chunks.push(chunk);

        for (let i = 0; i < chunks.length; i++) {
          setProgress(`${row.key}: chunk ${i + 1}/${chunks.length}`);
          const response = await fetch("/api/shared-storage", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "merge", records: { [row.key]: chunks[i] } }),
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(result.error || `Upload failed for ${row.key}.`);
        }
      }

      setProgress("Checking cloud records...");
      const cloudResponse = await fetch("/api/shared-storage", { cache: "no-store" });
      if (!cloudResponse.ok) throw new Error("Cloud verification could not be completed.");
      const cloud = await cloudResponse.json();
      const verified: ResultRow[] = scan.filter((row) => row.items.length > 0).map((row) => {
        const cloudItems = Array.isArray(cloud?.records?.[row.key]) ? cloud.records[row.key] as unknown[] : [];
        const cloudIds = new Set(cloudItems.map(identity));
        return {
          key: row.key,
          localCount: row.items.length,
          cloudCount: cloudItems.length,
          verified: row.items.every((item) => cloudIds.has(identity(item))),
        };
      });
      setResults(verified);
      const failed = verified.filter((row) => !row.verified);
      if (failed.length) {
        setError("ചില records cloud-ൽ verify ചെയ്യാനായില്ല: " + failed.map((row) => row.key).join(", "));
      } else {
        setMessage("Migration upload and verification completed. പഴയ Local Storage ഡാറ്റ delete ചെയ്തിട്ടില്ല.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Migration failed.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }, [scan]);

  const totalRecords = scan.reduce((sum, row) => sum + row.count, 0);
  const totalBytes = scan.reduce((sum, row) => sum + row.bytes, 0);

  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl space-y-5 p-4 text-slate-800 sm:p-6">
      <header className="rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 p-6 text-white shadow-xl sm:p-8">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-white/10 p-3"><Database size={25} /></div>
          <div>
            <h1 className="text-2xl font-black sm:text-3xl">Akshaya PKP Data Migration</h1>
            <p className="mt-1 text-sm text-blue-100/80">Move this browser's saved business data into Supabase Cloud</p>
          </div>
        </div>
      </header>

      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <div className="flex gap-2 font-bold"><AlertTriangle size={18} /> Important before migration</div>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>ഈ പേജ് പഴയ ഡാറ്റ സൂക്ഷിച്ചിരിക്കുന്ന അതേ കമ്പ്യൂട്ടറിലും browser-ലും തുറക്കണം.</li>
          <li>ഈ migration cloud-ലുള്ള പഴയ records overwrite ചെയ്യില്ല; പുതിയ records മാത്രം ചേർക്കും.</li>
          <li>Local Storage-ൽ നിന്നുള്ള ഡാറ്റ delete ചെയ്യുകയോ clear ചെയ്യുകയോ ഇല്ല.</li>
          <li>ഒരു browser-ൽ മാത്രം data ഉണ്ടെങ്കിൽ ആ browser-ൽ migration നടത്തണം. മറ്റ് കമ്പ്യൂട്ടറുകളിലും വേറെ data ഉണ്ടെങ്കിൽ അവിടെയും scan/migrate ചെയ്യണം.</li>
        </ul>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold">1. Scan Local Data</h2>
            <p className="text-sm text-slate-500">Check which records are currently stored in this browser.</p>
          </div>
          <button onClick={scanLocalData} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
            <RefreshCw size={16} /> Scan Local Data
          </button>
        </div>
        {scan.length > 0 && (
          <>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">Records found</div><div className="text-xl font-black">{totalRecords.toLocaleString()}</div></div>
              <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">Storage size</div><div className="text-xl font-black">{(totalBytes / 1024 / 1024).toFixed(2)} MB</div></div>
              <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">Data groups</div><div className="text-xl font-black">{scan.filter((row) => row.count > 0).length}</div></div>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="border-b text-xs text-slate-500"><th className="py-2">Data group</th><th className="py-2 text-right">Records</th><th className="py-2 text-right">Size</th><th className="py-2 text-right">Status</th></tr></thead>
                <tbody>{scan.map((row) => <tr key={row.key} className="border-b border-slate-100"><td className="py-2 font-semibold">{row.key}</td><td className="py-2 text-right tabular-nums">{row.count.toLocaleString()}</td><td className="py-2 text-right tabular-nums">{(row.bytes / 1024).toFixed(1)} KB</td><td className="py-2 text-right">{row.valid ? <span className="text-emerald-700">Ready</span> : <span className="text-red-600">Invalid JSON</span>}</td></tr>)}</tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-extrabold">2. Migrate to Cloud</h2>
        <p className="mt-1 text-sm text-slate-500">Upload records in small batches and verify them against the cloud copy.</p>
        <button onClick={migrate} disabled={busy || scan.length === 0 || totalRecords === 0} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
          <CloudUpload size={18} /> {busy ? "Migrating..." : "Migrate Local Data to Cloud"}
        </button>
        {progress && <p className="mt-3 text-sm font-semibold text-blue-700">{progress}</p>}
        {message && <p className="mt-3 flex items-start gap-2 text-sm font-semibold text-emerald-700"><CheckCircle2 size={18} className="shrink-0" />{message}</p>}
        {error && <p className="mt-3 flex items-start gap-2 text-sm font-semibold text-red-700"><AlertTriangle size={18} className="shrink-0" />{error}</p>}
        {results.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b text-xs text-slate-500"><th className="py-2">Data group</th><th className="py-2 text-right">Local</th><th className="py-2 text-right">Cloud</th><th className="py-2 text-right">Verification</th></tr></thead>
              <tbody>{results.map((row) => <tr key={row.key} className="border-b border-slate-100"><td className="py-2 font-semibold">{row.key}</td><td className="py-2 text-right">{row.localCount}</td><td className="py-2 text-right">{row.cloudCount}</td><td className="py-2 text-right">{row.verified ? <span className="inline-flex items-center gap-1 text-emerald-700"><ShieldCheck size={15} /> Verified</span> : <span className="text-red-600">Check needed</span>}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
