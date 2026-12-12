"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Archive, CloudUpload, Database, Download, RefreshCw, ShieldCheck } from "lucide-react";

const KEYS = [
  "managedServices", "managedWallets", "walletTransactions", "managedCustomers",
  "savedBillsList", "serviceEntries", "smart_akshaya_bills", "performanceRecords",
  "billedServicesData", "deletedBillIds", "deletedWalletIds", "deletedExpenseIds", "expensesData", "staff_attendance_logs",
] as const;

type KeyName = typeof KEYS[number];
type Snapshot = Record<KeyName, unknown[]>;

function readSnapshot(): Snapshot {
  const result = {} as Snapshot;
  for (const key of KEYS) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "[]");
      result[key] = Array.isArray(value) ? value : [];
    } catch {
      result[key] = [];
    }
  }
  return result;
}

export default function DataBackupPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [remoteCounts, setRemoteCounts] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [progress, setProgress] = useState("");

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
    if (String(user.role || "").toLowerCase() !== "admin") {
      router.replace("/dashboard");
      return;
    }
    setSnapshot(readSnapshot());
    setReady(true);
    refreshRemote();
  }, [router]);

  const localTotal = useMemo(() => snapshot ? Object.values(snapshot).reduce((sum, rows) => sum + rows.length, 0) : 0, [snapshot]);

  async function refreshRemote() {
    try {
      const response = await fetch("/api/admin/data-migration", { cache: "no-store" });
      const data = await response.json();
      if (response.ok) setRemoteCounts(data.counts || {});
      else if (response.status === 401 || response.status === 403) setMessage("Admin session പരിശോധിക്കുക. വീണ്ടും login ചെയ്യുക.");
    } catch { setMessage("Cloud status ലഭ്യമല്ല. Internet connection പരിശോധിക്കുക."); }
  }


  function exportBrowserData() {
    if (!snapshot) return;
    const exportedAt = new Date().toISOString();
    const payload = {
      format: "akshaya-pkp-local-data-export",
      version: 1,
      exportedAt,
      source: "Data Backup & Migration",
      note: "Whitelisted business records only. Login details, staff PINs/passwords, tokens, and browser session data are intentionally excluded.",
      counts: Object.fromEntries(KEYS.map((key) => [key, snapshot[key].length])),
      records: snapshot,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `AkshayaPKP-Local-Data-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("ഈ browser-ലെ സുരക്ഷിത Local Data JSON download ചെയ്തു. ഫയൽ മാറ്റം വരുത്താതെ സൂക്ഷിക്കുക; ഓരോ കമ്പ്യൂട്ടറിലും വേർതിരിച്ച് Export എടുക്കണം.");
  }

  async function createBackup() {
    setBusy(true); setMessage("Supabase ഡാറ്റയും Storage ഫയലുകളും ZIP ആക്കുന്നു...");
    try {
      const response = await fetch("/api/admin/complete-backup", { cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Backup സൃഷ്ടിക്കാൻ കഴിഞ്ഞില്ല.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `AkshayaPKP-Backup-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(link); link.click(); link.remove();
      URL.revokeObjectURL(url);
      setMessage("ZIP Backup download ആരംഭിച്ചു. ഫയൽ സുരക്ഷിതമായി സൂക്ഷിക്കുക.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Backup failed."); }
    finally { setBusy(false); }
  }

  async function migrateBrowserData() {
    if (!snapshot) return;
    const total = Object.values(snapshot).reduce((sum, rows) => sum + rows.length, 0);
    if (!total) { setMessage("ഈ browser-ൽ migration ചെയ്യാനുള്ള പഴയ data കണ്ടെത്തിയില്ല."); return; }
    if (!window.confirm(`ഈ browser-ൽ ${total} records കണ്ടെത്തി. Cloud-ൽ നിലവിലുള്ള records overwrite ചെയ്യാതെ പുതിയ records മാത്രം ചേർക്കും. തുടരണോ?`)) return;

    setBusy(true); setMessage(""); let imported = 0; let skipped = 0;
    try {
      for (const key of KEYS) {
        const rows = snapshot[key];
        for (let offset = 0; offset < rows.length; offset += 100) {
          const batch = rows.slice(offset, offset + 100);
          setProgress(`${key}: ${Math.min(offset + batch.length, rows.length)} / ${rows.length}`);
          const response = await fetch("/api/admin/data-migration", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ key, records: batch }),
          });
          const data = await response.json();
          if (!response.ok || !data.success) throw new Error(data.error || `${key} migration failed`);
          imported += Number(data.inserted || 0); skipped += Number(data.skippedExisting || 0);
        }
      }
      setMessage(`Migration പൂർത്തിയായി. പുതിയതായി ചേർത്തത്: ${imported}. നിലവിലുള്ളത് മാറ്റാതെ ഒഴിവാക്കിയത്: ${skipped}. Browser-ലെ പഴയ data മാറ്റിയിട്ടില്ല.`);
      await refreshRemote();
    } catch (error) {
      setMessage((error instanceof Error ? error.message : "Migration failed.") + " വീണ്ടും തുടർന്നാൽ മുമ്പ് ചേർത്ത records duplicate ആകില്ല.");
    } finally { setBusy(false); setProgress(""); }
  }

  if (!ready) return <div className="p-8 text-sm text-slate-500">Loading...</div>;

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <button onClick={() => router.push("/dashboard/settings")} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900"><ArrowLeft size={16}/> Settings-ലേക്ക് മടങ്ങുക</button>
      <header className="space-y-2">
        <div className="flex items-center gap-3"><div className="rounded-2xl bg-blue-50 p-3 text-blue-700"><Database size={24}/></div><div><h1 className="text-2xl font-bold text-slate-900">Data Backup & Migration</h1><p className="text-sm text-slate-500">Akshaya PKP — Admin tools</p></div></div>
        <p className="text-sm leading-6 text-slate-600">ഓരോ കമ്പ്യൂട്ടറിലുമുള്ള പഴയ Browser Data ആദ്യം സുരക്ഷിതമായി JSON ആയി Export ചെയ്യുക. Cloud Database + Storage Backup ZIP ആയും download ചെയ്യാം.</p>
      </header>

      <section className="grid gap-4 md:grid-cols-2">

        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900"><Download size={19}/> Local Browser Data Export</div>
          <p className="text-sm text-slate-600">ഈ കമ്പ്യൂട്ടറിലെ Customers, Services, Wallets, Transactions, Bills, Expenses, Attendance തുടങ്ങിയ അനുവദിച്ച business records JSON ഫയലായി download ചെയ്യും.</p>
          <div className="rounded-xl bg-slate-50 p-3 text-sm">Export ചെയ്യാവുന്ന records: <strong>{localTotal}</strong></div>
          <button disabled={busy || !snapshot} onClick={exportBrowserData} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"><Download size={17}/> Export Local Data (JSON)</button>
          <p className="text-xs leading-5 text-slate-500">Staff PIN/password, login/session വിവരങ്ങൾ, tokens, API secrets എന്നിവ Export-ൽ ഉൾപ്പെടില്ല. ഇത് download മാത്രം ചെയ്യുന്നു; Browser-ലോ Database-ലോ മാറ്റമില്ല.</p>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900"><CloudUpload size={19}/> പഴയ Browser Data Migration</div>
          <p className="text-sm text-slate-600">ഈ browser-ൽ നിലവിലുള്ള Customers, Services, Wallets, Transactions, Bills, Expenses, Attendance തുടങ്ങിയ local records സുരക്ഷിതമായി Cloud-ലേക്ക് import ചെയ്യും.</p>
          <div className="rounded-xl bg-slate-50 p-3 text-sm">കണ്ടെത്തിയ local records: <strong>{localTotal}</strong></div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">Relational Database Migration തയ്യാറാക്കിക്കൊണ്ടിരിക്കുകയാണ്. പഴയ Import നടപടി ഇപ്പോൾ താൽക്കാലികമായി നിർത്തിയിരിക്കുന്നു; ഇത് പഴയ shared-records table-ലേക്കാണ് ഡാറ്റ അയക്കുന്നത്, പുതിയ 16 relational tables-ലേക്കല്ല. പരിശോധന പൂർത്തിയാകുന്നതുവരെ Import ലഭ്യമല്ല. Browser data മാറ്റുകയോ delete ചെയ്യുകയോ ചെയ്യുന്നില്ല.</div><button disabled className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-300 px-4 py-3 text-sm font-semibold text-slate-600 cursor-not-allowed"><CloudUpload size={17}/> Relational Import തയ്യാറാകുന്നു</button>
        </article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-900"><Archive size={19}/> Complete ZIP Backup</div>
          <p className="text-sm text-slate-600">നിലവിലെ Public Database tables-ഉം Supabase Storage-ലുള്ള ഫയലുകളും ZIP ആയി download ചെയ്യും. Passwords, QR tokens, API secrets എന്നിവ സുരക്ഷയ്ക്കായി ഒഴിവാക്കും.</p>
          <div className="rounded-xl bg-slate-50 p-3 text-sm">Cloud shared records: <strong>{Object.values(remoteCounts).reduce((a,b)=>a+b,0)}</strong></div>
          <button disabled={busy} onClick={createBackup} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"><Download size={17}/> ZIP Backup Download</button>
        </article>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center justify-between gap-3"><h2 className="font-semibold text-slate-900">Migration Status</h2><button disabled={busy} onClick={() => { setSnapshot(readSnapshot()); refreshRemote(); }} className="inline-flex items-center gap-2 text-sm text-blue-700"><RefreshCw size={15}/> Refresh</button></div>
        <div className="grid gap-2 sm:grid-cols-2">
          {KEYS.map(key => <div key={key} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"><span className="truncate text-slate-600">{key}</span><span className="font-semibold tabular-nums">{snapshot?.[key]?.length || 0} local / {remoteCounts[key] || 0} cloud</span></div>)}
        </div>
        {progress && <p className="text-xs text-blue-700">{progress}</p>}
        {message && <p role="status" className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{message}</p>}
      </section>

      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900"><ShieldCheck size={17} className="mt-0.5 shrink-0"/> Import duplicate-safe ആണ്; നിലവിലുള്ള Cloud records overwrite ചെയ്യില്ല. Migration കഴിയുന്നതുവരെ പഴയ browser data clear ചെയ്യരുത്. ZIP-ൽ Supabase Auth users, secrets, external Google Drive files എന്നിവ ഉൾപ്പെടില്ല. Restore ചെയ്യുന്നതിന് മുമ്പ് വേറൊരു test project-ൽ പരിശോധിക്കണം.</div>
    </main>
  );
}
