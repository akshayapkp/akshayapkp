"use client";

/* Data Safety / Backup — full page, admin-only by default
 * (2027-01-01, Irfan directed). Database usage meter, weekly
 * Drive backup status/history, manual backup + download,
 * account-safety checklist, restore guide. No graphs, no
 * one-click restore. */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import {
  ACCOUNT_SAFETY_CHECKLIST,
  DB_LIMIT_BYTES,
  USAGE_LEVEL_ML,
  formatBytes,
  type BackupLogEntry,
  type UsageLevel,
} from "@/lib/data-safety-core";

interface Status {
  configured: boolean;
  setupNeeded: boolean;
  usage: { usedBytes: number; percent: number; level: UsageLevel; estimated: boolean } | null;
  counts: { table: string; labelMl: string; count: number | null; fastGrowing: boolean }[];
  backups: BackupLogEntry[];
  lastBackupAt: string | null;
  nextBackupAt: string;
  checklist: Record<string, boolean>;
  projection?: {
    measurements: number;
    growthPerMonthBytes: number | null;
    yearsToFull: number | null;
  };
  scenarios?: { mbPerMonth: number; years: number }[];
}

const fmtDate = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "ഇതുവരെ ഇല്ല";

export default function DataSafetyPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(() => {
    fetch("/api/data-safety")
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || "Data Safety load ചെയ്യാൻ കഴിഞ്ഞില്ല.");
        return data;
      })
      .then((data) => {
        setStatus(data);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Load നടന്നില്ല."));
  }, []);

  useEffect(load, [load]);

  const runBackup = async () => {
    setConfirm(false);
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/data-safety", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "backup" }),
      });
      const data = await r.json().catch(() => ({}));
      setMessage(data.messageMl || data.error || "Backup നടന്നില്ല.");
      load();
    } catch {
      setMessage("Backup നടന്നില്ല. Internet check ചെയ്ത് വീണ്ടും ശ്രമിക്കൂ.");
    } finally {
      setBusy(false);
    }
  };

  const toggleChecklist = async (id: string, value: boolean) => {
    if (!status) return;
    const checklist = { ...status.checklist, [id]: value };
    setStatus({ ...status, checklist });
    await fetch("/api/data-safety", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checklist }),
    }).catch(() => load());
  };

  const usage = status?.usage;
  const barColor =
    usage?.level === "urgent"
      ? "bg-rose-500"
      : usage?.level === "watch"
        ? "bg-amber-500"
        : "bg-emerald-500";
  const projection = status?.projection;

  const card =
    "rounded-2xl border border-slate-100 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/5";

  return (
    <div className="tool-page-rise min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="mx-auto w-full max-w-5xl p-4 sm:p-6">
        <Link
          href="/dashboard/settings"
          className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400"
        >
          <ArrowLeft size={16} /> Settings
        </Link>
        <h1 className="mt-3 flex items-center gap-2 text-2xl font-black text-slate-900 dark:text-white">
          <ShieldCheck className="text-emerald-500" /> Data Safety / Backup
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-500 dark:text-slate-400">
          നമ്മുടെ data-യുടെ ഒരു copy ആഴ്ചയിൽ ഒരിക്കൽ Google Drive-ലേക്ക് automatic ആയി
          സൂക്ഷിക്കും. Supabase-ന് എന്തെങ്കിലും സംഭവിച്ചാലും ആ copy-യിൽ നിന്ന് data
          തിരികെ കൊണ്ടുവരാം. Database സ്ഥലം എത്ര ബാക്കിയുണ്ടെന്നും ഇവിടെ കാണാം.
        </p>

        {error && (
          <p className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-700">{error}</p>
        )}
        {message && (
          <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
            {message}
          </p>
        )}
        {status?.setupNeeded && (
          <p className="mt-4 flex gap-2 rounded-xl bg-amber-50 p-3 text-sm font-bold leading-6 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            <TriangleAlert size={18} className="mt-0.5 shrink-0" />
            Setup ബാക്കിയുണ്ട്: Supabase-ൽ ഒരു ചെറിയ SQL file run ചെയ്യണം
            (20270101_data_safety_backup.sql). അതുവരെ backup history കാണില്ല,
            സ്ഥലത്തിന്റെ കണക്ക് ഏകദേശം മാത്രമായിരിക്കും. Backup download ഇപ്പോഴും ചെയ്യാം.
          </p>
        )}

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          {/* Usage meter */}
          <section className={card}>
            <h2 className="flex items-center gap-2 text-base font-black text-slate-800 dark:text-slate-100">
              <Database size={18} className="text-sky-500" /> Database സ്ഥലം
            </h2>
            {usage ? (
              <>
                <p className="mt-3 text-3xl font-black text-slate-900 dark:text-white">
                  {formatBytes(usage.usedBytes)}
                  <span className="text-base font-bold text-slate-400">
                    {" "}/ {formatBytes(DB_LIMIT_BYTES)} free
                  </span>
                </p>
                <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                  <div
                    className={"h-full rounded-full transition-all " + barColor}
                    style={{ width: Math.max(1, usage.percent) + "%" }}
                  />
                </div>
                <p className="mt-2 text-sm font-bold text-slate-600 dark:text-slate-300">
                  {usage.percent}% ഉപയോഗിച്ചു — {USAGE_LEVEL_ML[usage.level]}
                  {usage.estimated && " (ഏകദേശ കണക്ക്)"}
                </p>
                <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
                  Bills, customers പോലുള്ള text data മാത്രമാണ് ഇവിടെ. Photo, PDF,
                  print files എല്ലാം Drive Pool-ലാണ് — അതുകൊണ്ട് ഇത് പെട്ടെന്ന്
                  full ആകില്ല. 70% കടന്നാൽ ഇവിടെ warning കാണിക്കും, 90% ആയാൽ
                  പഴയ വർഷത്തെ data archive ചെയ്യുകയോ Supabase Pro എടുക്കുകയോ ചെയ്യാം.
                  Business data ഒരിക്കലും automatic ആയി മായ്ക്കില്ല.
                </p>
                {projection && projection.growthPerMonthBytes !== null && projection.yearsToFull !== null ? (
                  <p className="mt-2 rounded-xl bg-sky-50 p-3 text-sm font-bold leading-6 text-sky-900 dark:bg-sky-950/50 dark:text-sky-100">
                    ഇപ്പോഴത്തെ വളർച്ച പ്രകാരം (മാസം ഏകദേശം{" "}
                    {formatBytes(projection.growthPerMonthBytes)}) 500 MB full
                    ആകാൻ ഏകദേശം {projection.yearsToFull} വർഷം എടുക്കും.
                  </p>
                ) : (
                  <p className="mt-2 rounded-xl bg-sky-50 p-3 text-sm leading-6 text-sky-900 dark:bg-sky-950/50 dark:text-sky-100">
                    എത്ര വർഷം ഈ സ്ഥലം മതിയാകും എന്ന കൃത്യമായ കണക്ക് കുറച്ച്
                    ആഴ്ചത്തെ backup history വന്ന ശേഷം ഇവിടെ കാണിക്കും
                    {status?.scenarios?.length
                      ? " — ഏകദേശം: " +
                        status.scenarios
                          .map((s) => `മാസം ${s.mbPerMonth} MB വളർന്നാൽ ~${s.years} വർഷം`)
                          .join(", ") +
                        "."
                      : "."}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-3 text-sm text-slate-400">
                {status ? "സ്ഥലത്തിന്റെ കണക്ക് ഇപ്പോൾ കിട്ടുന്നില്ല." : "Loading…"}
              </p>
            )}
          </section>

          {/* Backup actions */}
          <section className={card}>
            <h2 className="flex items-center gap-2 text-base font-black text-slate-800 dark:text-slate-100">
              <HardDrive size={18} className="text-emerald-500" /> Backup
            </h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="font-bold text-slate-500">അവസാന backup</dt>
                <dd className="font-black text-slate-800 dark:text-slate-100">
                  {fmtDate(status?.lastBackupAt ?? null)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="font-bold text-slate-500">അടുത്ത automatic backup</dt>
                <dd className="font-black text-slate-800 dark:text-slate-100">
                  {status ? fmtDate(status.nextBackupAt) + " (ഞായർ രാത്രി)" : "…"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="font-bold text-slate-500">സൂക്ഷിക്കുന്നത്</dt>
                <dd className="font-black text-slate-800 dark:text-slate-100">
                  അവസാന 8 backup, Drive-ൽ
                </dd>
              </div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => setConfirm(true)}
                disabled={busy}
                className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-50"
              >
                {busy ? "Backup എടുക്കുന്നു…" : "Backup ഇപ്പോൾ എടുക്കൂ"}
              </button>
              <a
                href="/api/data-safety/download"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-black text-slate-700 transition hover:bg-slate-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
              >
                <Download size={16} /> Backup download ചെയ്യൂ
              </a>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-500 dark:text-slate-400">
              <b>മാസത്തിൽ ഒരിക്കൽ</b> ഒരു backup download ചെയ്ത് centre computer-ലോ
              pen drive-ലോ സൂക്ഷിക്കൂ — അപ്പോൾ data-യുടെ 3 copy ഉണ്ടാകും:
              Supabase, Drive, centre computer. Download ചെയ്ത file-ൽ customer
              data ഉണ്ട്, ആർക്കും അയച്ചുകൊടുക്കരുത്.
            </p>
          </section>
        </div>

        {/* What is backed up where */}
        <section className={card + " mt-4"}>
          <h2 className="text-base font-black text-slate-800 dark:text-slate-100">
            എന്ത് എവിടെ backup ആകുന്നു
          </h2>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
            <li><b>Website code → GitHub.</b> ഓരോ push-ലും code അവിടെ സൂക്ഷിക്കും. Customer data GitHub-ൽ ഒരിക്കലും ഇടില്ല — അത് private അല്ല, history-യിൽ നിന്ന് മായ്ക്കാനും പറ്റില്ല.</li>
            <li><b>Bills, customers, കണക്കുകൾ → Drive backup.</b> ആഴ്ചയിൽ ഒരിക്കൽ automatic, കൂടാതെ മാസത്തിൽ ഒരു download copy centre computer-ൽ.</li>
            <li><b>Photo, PDF, print files → Drive Pool.</b> ഓരോ mail-നും 15 GB വെച്ച്.</li>
            <li><b>Keys/settings → Vercel.</b> പേരുകൾ മാത്രം ഓർമ്മയിൽ വെക്കുക: SUPABASE keys, CRON_SECRET, CONNECTIONS_ENCRYPTION_SECRET, Drive OAuth — values ഒരിക്കലും chat-ലോ screenshot-ലോ ഇടരുത്. API keys-ഉം staff password-ഉം backup file-ലും ഉണ്ടാകില്ല.</li>
          </ul>
        </section>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {/* Counts */}
          <section className={card}>
            <h2 className="text-base font-black text-slate-800 dark:text-slate-100">
              Data എണ്ണം
            </h2>
            <div className="mt-2 divide-y divide-slate-50 dark:divide-white/5">
              {(status?.counts ?? []).map((c) => (
                <div key={c.table} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="font-bold text-slate-600 dark:text-slate-300">
                    {c.labelMl}
                    {c.fastGrowing && (
                      <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-black text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                        വേഗത്തിൽ വളരും
                      </span>
                    )}
                  </span>
                  <b className="font-black text-slate-900 dark:text-white">
                    {c.count === null ? "—" : c.count.toLocaleString("en-IN")}
                  </b>
                </div>
              ))}
              {!status && <p className="py-4 text-center text-sm text-slate-400">Loading…</p>}
            </div>
            <p className="mt-2 text-xs leading-5 text-slate-400">
              Visitors, news, notices പോലുള്ളവയാണ് വേഗത്തിൽ വളരുന്നത് — bills അല്ല.
              സ്ഥലം കൂടുതൽ എടുക്കുന്നത് അവയാണെങ്കിൽ പഴയവ മായ്ക്കാം.
            </p>
          </section>

          {/* Checklist */}
          <section className={card}>
            <h2 className="text-base font-black text-slate-800 dark:text-slate-100">
              Account safety checklist
            </h2>
            <div className="mt-2 space-y-1">
              {ACCOUNT_SAFETY_CHECKLIST.map((item) => (
                <label
                  key={item.id}
                  className="flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2 text-sm font-bold text-slate-600 transition hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-white/5"
                >
                  <input
                    type="checkbox"
                    checked={status?.checklist[item.id] === true}
                    onChange={(e) => toggleChecklist(item.id, e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-emerald-600"
                  />
                  <span className={status?.checklist[item.id] ? "text-slate-400 line-through" : ""}>
                    {item.label}
                  </span>
                </label>
              ))}
            </div>
          </section>
        </div>

        {/* History */}
        <section className={card + " mt-4"}>
          <h2 className="text-base font-black text-slate-800 dark:text-slate-100">
            Backup history
          </h2>
          {status && status.backups.length === 0 ? (
            <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
              ഇതുവരെ backup history ഇല്ല. മുകളിലെ button അമർത്തി ആദ്യ backup എടുക്കൂ,
              അല്ലെങ്കിൽ ഞായർ രാത്രി automatic ആയി എടുക്കും.
            </p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="text-xs font-black uppercase tracking-wide text-slate-400">
                    <th className="py-2 pr-3">തീയതി</th>
                    <th className="py-2 pr-3">File</th>
                    <th className="py-2 pr-3">Size</th>
                    <th className="py-2 pr-3">Records</th>
                    <th className="py-2 pr-3">എവിടെ</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50 dark:divide-white/5">
                  {(status?.backups ?? []).map((b) => (
                    <tr key={String(b.id ?? b.filename + b.created_at)}>
                      <td className="py-2 pr-3 font-bold text-slate-600 dark:text-slate-300">
                        {fmtDate(b.created_at)}
                      </td>
                      <td className="py-2 pr-3 text-slate-500">{b.filename}</td>
                      <td className="py-2 pr-3 text-slate-500">{formatBytes(b.size_bytes)}</td>
                      <td className="py-2 pr-3 text-slate-500">
                        {b.row_count === null ? "—" : b.row_count.toLocaleString("en-IN")}
                      </td>
                      <td className="py-2 pr-3 text-slate-500">{b.destination}</td>
                      <td className="py-2">
                        {b.status === "success" ? (
                          <span className="inline-flex items-center gap-1 font-black text-emerald-600">
                            <CheckCircle2 size={15} /> Success
                          </span>
                        ) : (
                          <span className="font-black text-rose-600">Failed</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Restore guide */}
        <section className={card + " mt-4"}>
          <h2 className="text-base font-black text-slate-800 dark:text-slate-100">
            Data നഷ്ടപ്പെട്ടാൽ എന്ത് ചെയ്യും (Restore guide)
          </h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-600 dark:text-slate-300">
            <li>പേടിക്കരുത് — Drive-ലെ <b>Akshaya Backups</b> folder-ൽ അവസാന 8 backup file ഉണ്ട്. Centre computer-ലെ download copy-യും ഉണ്ടാകും.</li>
            <li>ഓരോ backup file-ലും ഒരു <b>checksum</b> ഉണ്ട് — file കേടായിട്ടുണ്ടോ എന്ന് അതുവെച്ച് ഉറപ്പാക്കാം.</li>
            <li>Muse-നോട് പറയൂ: &ldquo;backup-ൽ നിന്ന് restore ചെയ്യണം&rdquo;. പുതിയ Supabase ഉണ്ടാക്കി, backup file-ലെ data അതിലേക്ക് ഇട്ട്, site അതിലേക്ക് മാറ്റുന്ന ജോലി Muse ചെയ്യും.</li>
            <li>ഒരു button അമർത്തി data overwrite ചെയ്യുന്ന option മനഃപൂർവ്വം വെച്ചിട്ടില്ല — തെറ്റായി അമർത്തിയാൽ നല്ല data പോകും. Restore എപ്പോഴും ശ്രദ്ധിച്ച്, പുതിയ സ്ഥലത്തേക്ക് മാത്രം.</li>
          </ol>
        </section>
      </div>

      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm animate-[dataSafetyPop_.25s_ease-out] rounded-3xl bg-white p-6 text-center shadow-2xl dark:bg-slate-900">
            <style>{`@keyframes dataSafetyPop{from{opacity:0;transform:scale(.92) translateY(8px)}to{opacity:1;transform:none}}`}</style>
            <ShieldCheck size={40} className="mx-auto text-emerald-500" />
            <h3 className="mt-3 text-lg font-black text-slate-900 dark:text-white">
              Backup ഇപ്പോൾ എടുക്കട്ടെ?
            </h3>
            <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
              മുഴുവൻ data-യും ഒരു file ആക്കി Google Drive-ലെ Akshaya Backups
              folder-ൽ സൂക്ഷിക്കും. കുറച്ച് സമയം എടുക്കാം.
            </p>
            <div className="mt-5 flex gap-2">
              <button
                onClick={() => setConfirm(false)}
                className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-black text-slate-600 dark:border-white/15 dark:text-slate-300"
              >
                വേണ്ട
              </button>
              <button
                onClick={runBackup}
                className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white hover:bg-emerald-500"
              >
                Backup എടുക്കൂ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
