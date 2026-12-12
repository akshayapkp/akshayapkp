"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Cloud, Download, HardDrive, RefreshCw, ShieldCheck } from "lucide-react";

type DriveStatus = { connected: boolean; email?: string | null; lastBackupAt?: string | null; error?: string };

export default function DataBackupPage() {
  const router = useRouter();
  const [status, setStatus] = useState<DriveStatus>({ connected: false });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function refreshStatus() {
    try {
      const response = await fetch("/api/admin/google-drive/status", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Status ലഭ്യമല്ല.");
      setStatus(data);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Google Drive status ലഭ്യമല്ല.");
    }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      const response = await fetch("/api/auth/session", { cache: "no-store" });
      if (!response.ok) { router.replace("/login"); return; }
      const session = await response.json();
      if (String(session.role || "").toLowerCase() !== "admin") { router.replace("/dashboard"); return; }
      if (active) await refreshStatus();
    })();
    return () => { active = false; };
  }, [router]);

  async function downloadZip() {
    setBusy(true); setMessage("Full Data ZIP തയ്യാറാക്കുന്നു...");
    try {
      const response = await fetch("/api/admin/complete-backup", { cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "ZIP Backup പരാജയപ്പെട്ടു.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `AkshayaPKP-Full-Backup-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(link); link.click(); link.remove();
      URL.revokeObjectURL(url);
      setMessage("Full Data ZIP download ആരംഭിച്ചു.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "ZIP Backup പരാജയപ്പെട്ടു."); }
    finally { setBusy(false); }
  }

  async function backupToDrive() {
    setBusy(true); setMessage("Google Drive-ലേക്ക് Backup upload ചെയ്യുന്നു...");
    try {
      const response = await fetch("/api/admin/google-drive/backup", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Google Drive Backup പരാജയപ്പെട്ടു.");
      setMessage("Google Drive Backup വിജയകരമായി പൂർത്തിയായി.");
      await refreshStatus();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Google Drive Backup പരാജയപ്പെട്ടു."); }
    finally { setBusy(false); }
  }

  async function disconnect() {
    if (!window.confirm("കണക്ട് ചെയ്ത Google Drive അക്കൗണ്ട് disconnect ചെയ്യണോ?")) return;
    setBusy(true);
    try {
      const response = await fetch("/api/admin/google-drive/disconnect", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Disconnect ചെയ്യാനായില്ല.");
      setMessage("Google Drive disconnect ചെയ്തു.");
      await refreshStatus();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Disconnect പരാജയപ്പെട്ടു."); }
    finally { setBusy(false); }
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <button onClick={() => router.push("/dashboard/settings")} className="inline-flex items-center gap-2 text-sm text-slate-600"><ArrowLeft size={16}/> Settings-ലേക്ക് മടങ്ങുക</button>
      <header className="space-y-2">
        <div className="flex items-center gap-3"><div className="rounded-2xl bg-blue-50 p-3 text-blue-700"><ShieldCheck size={24}/></div><div><h1 className="text-2xl font-bold text-slate-900">Data Backup</h1><p className="text-sm text-slate-500">Akshaya PKP — Admin only</p></div></div>
        <p className="text-sm text-slate-600">Google Drive Automatic Backup, അല്ലെങ്കിൽ Full Data ZIP download. പഴയ Local Browser Export / Import ഇവിടെ ഇല്ല.</p>
      </header>
      <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 font-semibold"><HardDrive size={20}/> Google Drive Connection</div>
        <div className="rounded-xl bg-slate-50 p-4 space-y-1">
          <div className="font-medium">{status.connected ? "Google Drive Connected" : "Google Drive Not Connected"}</div>
          {status.connected && <p className="text-sm text-slate-600">{status.email || "Connected Google Account"}</p>}
          {status.lastBackupAt && <p className="text-xs text-slate-500">Last backup: {new Date(status.lastBackupAt).toLocaleString()}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/api/admin/google-drive/connect" className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white"><Cloud size={17}/> {status.connected ? "Change Google Account" : "Connect Google Drive"}</a>
          {status.connected && <button disabled={busy} onClick={disconnect} className="rounded-xl border px-4 py-3 text-sm">Disconnect</button>}
          <button disabled={busy} onClick={refreshStatus} className="inline-flex items-center gap-2 rounded-xl border px-4 py-3 text-sm"><RefreshCw size={15}/> Refresh</button>
        </div>
        <p className="text-xs leading-5 text-slate-500">Admin Google Sign-in വഴി അക്കൗണ്ട് തിരഞ്ഞെടുക്കാം. Password Akshaya PKP-യിൽ സൂക്ഷിക്കില്ല. Drive-ലേക്ക് backup file സൃഷ്ടിക്കാനുള്ള അനുമതി മാത്രം ആവശ്യപ്പെടും.</p>
        <button disabled={busy || !status.connected} onClick={backupToDrive} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"><Cloud size={17}/> Backup Now to Google Drive</button>
      </section>
      <section className="rounded-2xl border bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-semibold"><Download size={20}/> Download Full Data ZIP</div>
        <p className="text-sm text-slate-600">Database records, അനുവദിച്ച സുരക്ഷിത columns, Supabase Storage files, manifest, checksums, restore guide എന്നിവ ZIP ആയി download ചെയ്യുക.</p>
        <button disabled={busy} onClick={downloadZip} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"><Download size={17}/> Download Full Data ZIP</button>
      </section>
      {message && <p role="status" className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{message}</p>}
      <p className="text-xs text-slate-500">Backup ZIP-ൽ Auth users, passwords, secrets എന്നിവ ഉൾപ്പെടില്ല. Restore ആദ്യം വേറൊരു test project-ൽ പരിശോധിക്കുക.</p>
    </main>
  );
}
