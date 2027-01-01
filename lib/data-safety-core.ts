/* Data Safety / Backup — pure logic (2027-01-01, Irfan directed).
 * No server/DB imports so dummy tests can import it directly and the
 * admin page can reuse the labels/levels.
 *
 * Why this exists: Supabase free plan has NO automatic backups.
 * Safety = a weekly copy of the data in Google Drive + a usage
 * meter so storage never fills up by surprise. Login/database are
 * NOT split to other companies — that would add failure points;
 * the backup copy is the real safety. */

export const DATA_SAFETY_FEATURE = "Data Safety / Backup";

/** Supabase free-plan database limit. */
export const DB_LIMIT_BYTES = 500 * 1024 * 1024;

/** Keep this many weekly backups in Drive; older backup files only
 *  (exact prefix match) are deleted. */
export const BACKUP_RETENTION = 8;

export const BACKUP_FILENAME_PREFIX = "akshaya-backup-";
const BACKUP_FILENAME_RE = /^akshaya-backup-\d{8}-\d{4}\.json$/;

export function isBackupFilename(name: unknown): boolean {
  return BACKUP_FILENAME_RE.test(String(name ?? ""));
}

/** akshaya-backup-YYYYMMDD-HHmm.json in IST. */
export function backupFilename(at: Date): string {
  const ist = new Date(at.getTime() + (5 * 60 + 30) * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    BACKUP_FILENAME_PREFIX +
    ist.getUTCFullYear() + p(ist.getUTCMonth() + 1) + p(ist.getUTCDate()) +
    "-" + p(ist.getUTCHours()) + p(ist.getUTCMinutes()) + ".json"
  );
}

export type UsageLevel = "safe" | "watch" | "urgent";

export function usagePercent(usedBytes: number, limitBytes = DB_LIMIT_BYTES): number {
  if (!Number.isFinite(usedBytes) || usedBytes <= 0) return 0;
  return Math.min(100, Math.round((usedBytes / limitBytes) * 1000) / 10);
}

export function usageLevel(percent: number): UsageLevel {
  if (percent >= 90) return "urgent";
  if (percent >= 70) return "watch";
  return "safe";
}

export const USAGE_LEVEL_ML: Record<UsageLevel, string> = {
  safe: "സുരക്ഷിതം — സ്ഥലം ധാരാളം ബാക്കിയുണ്ട്",
  watch: "ശ്രദ്ധിക്കൂ — സ്ഥലം കുറഞ്ഞു വരുന്നു",
  urgent: "അടിയന്തരം — സ്ഥലം തീരാറായി, ഉടൻ നടപടി വേണം",
};

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

/** IST calendar week key (year + ISO-like week starting Monday IST).
 *  Used for the weekly-backup skip: one automatic backup per week. */
export function istWeekKey(at: Date): string {
  const ist = new Date(at.getTime() + (5 * 60 + 30) * 60 * 1000);
  const day = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
  const dow = (day.getUTCDay() + 6) % 7; // Monday = 0
  day.setUTCDate(day.getUTCDate() - dow); // Monday of this IST week
  const p = (n: number) => String(n).padStart(2, "0");
  return day.getUTCFullYear() + "-" + p(day.getUTCMonth() + 1) + "-" + p(day.getUTCDate());
}

/** Automatic backup is due when no successful backup exists in the
 *  current IST week. Manual backups always run (rate-limited). */
export function weeklyBackupDue(
  lastSuccessAt: string | Date | null | undefined,
  now: Date,
): boolean {
  if (!lastSuccessAt) return true;
  const last = lastSuccessAt instanceof Date ? lastSuccessAt : new Date(lastSuccessAt);
  if (!Number.isFinite(last.getTime())) return true;
  return istWeekKey(last) !== istWeekKey(now);
}

/** Next Sunday 20:30 IST (the Vercel cron slot) strictly after `now`. */
export function nextWeeklyBackupAt(now: Date): Date {
  const istMs = now.getTime() + (5 * 60 + 30) * 60 * 1000;
  const ist = new Date(istMs);
  const candidate = new Date(Date.UTC(
    ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 20, 30,
  ));
  // Move to Sunday (UTC day 0 in IST-shifted frame).
  let add = (7 - candidate.getUTCDay()) % 7;
  candidate.setUTCDate(candidate.getUTCDate() + add);
  if (candidate.getTime() <= istMs) candidate.setUTCDate(candidate.getUTCDate() + 7);
  return new Date(candidate.getTime() - (5 * 60 + 30) * 60 * 1000);
}

/** Retention: given backup files (name + id), return the ones to
 *  delete — only exact backup filenames, keeping the newest
 *  BACKUP_RETENTION. Anything else is never touched. */
export function backupsToDelete<T extends { name: string }>(
  files: T[],
  keep = BACKUP_RETENTION,
): T[] {
  return files
    .filter((f) => isBackupFilename(f.name))
    .sort((a, b) => b.name.localeCompare(a.name))
    .slice(Math.max(0, keep));
}

/** Tables included in the backup + shown as record counts.
 *  `columns` limits exported fields where a table also holds
 *  secrets (staff passwords are NEVER exported). Secret-holding
 *  tables (site_connections API keys, Drive refresh tokens,
 *  attendance QR tokens) are deliberately NOT in this list. */
export interface BackupTable {
  table: string;
  label: string;
  labelMl: string;
  columns?: string;
}

export const BACKUP_TABLES: BackupTable[] = [
  { table: "feature_permissions", label: "Accounts data (bills, credit, wallet, customers)", labelMl: "കണക്കുകൾ (bills, credit, wallet, customers)" },
  { table: "akshaya_shared_records", label: "Shared records & settings", labelMl: "Shared records & settings" },
  { table: "staff", label: "Staff", labelMl: "Staff", columns: "id, staff_id, name, email, phone, role, salary, upi_id, created_at" },
  { table: "staff_attendance", label: "Attendance", labelMl: "Attendance" },
  { table: "smart_contacts", label: "Smart Contacts", labelMl: "Smart Contacts" },
  { table: "home_notices", label: "Notices", labelMl: "Notices" },
  { table: "home_jobs", label: "Jobs", labelMl: "ജോബ് അറിയിപ്പുകൾ" },
  { table: "home_news", label: "News", labelMl: "വാർത്തകൾ" },
  { table: "customer_form_links", label: "Customer form links", labelMl: "Customer form links" },
  { table: "customer_form_submissions", label: "Customer form submissions", labelMl: "Customer form submissions" },
  { table: "customer_service_applications", label: "Service applications", labelMl: "Service applications" },
  { table: "income_affidavit_submissions", label: "Income affidavit submissions", labelMl: "Income affidavit submissions" },
  { table: "income_affidavit_settings", label: "Income affidavit settings", labelMl: "Income affidavit settings" },
  { table: "affidavit_form_templates", label: "Affidavit templates", labelMl: "Affidavit templates" },
  { table: "print_station_jobs", label: "Print Station jobs", labelMl: "Print Station jobs" },
  { table: "print_station_settings", label: "Print Station settings", labelMl: "Print Station settings" },
  { table: "resume_builder_resumes", label: "Resumes", labelMl: "Resumes" },
  { table: "tv_displays", label: "TV displays", labelMl: "TV displays" },
  { table: "tv_advertisements", label: "TV advertisements", labelMl: "TV advertisements" },
  { table: "tv_display_settings", label: "TV settings", labelMl: "TV settings" },
  { table: "staff_attendance_settings", label: "Attendance settings", labelMl: "Attendance settings" },
  { table: "site_visitors", label: "Visitors count", labelMl: "Visitors count" },
];

/** Never exported — holds secrets. Named here so the exclusion is
 *  explicit and testable. */
export const BACKUP_EXCLUDED_TABLES = [
  "site_connections",
  "site_connection_audit",
  "print_station_drive_connection",
  "staff_attendance_qr_tokens",
  "data_backup_log",
] as const;

export interface BackupLogEntry {
  id?: string;
  created_at: string;
  filename: string;
  size_bytes: number | null;
  table_count: number | null;
  row_count: number | null;
  destination: string;
  status: "success" | "failed" | "download-only";
  checksum: string | null;
  trigger: string;
  created_by: string | null;
  message: string | null;
  db_size_bytes?: number | null;
}

/** Tables that grow fast by nature (logs/notifications/visitors) —
 *  these, not bills, are the usual storage risk. Flagged in counts. */
export const FAST_GROWING_TABLES = new Set([
  "site_visitors",
  "home_news",
  "home_jobs",
  "home_notices",
  "print_station_jobs",
  "customer_form_submissions",
]);

export interface GrowthProjection {
  measurements: number;
  growthPerMonthBytes: number | null;
  monthsToFull: number | null;
  yearsToFull: number | null;
}

/** Growth projection from backup-history DB-size measurements.
 *  Honest by construction: needs >=2 measurements at least a week
 *  apart, otherwise growthPerMonthBytes is null and the page shows
 *  the "കുറച്ച് ആഴ്ച കഴിഞ്ഞ് കണക്ക് കാണിക്കും" note instead of a
 *  guessed number. */
export function growthProjection(
  entries: { created_at: string; db_size_bytes?: number | null }[],
  currentUsedBytes: number | null,
  limitBytes = DB_LIMIT_BYTES,
): GrowthProjection {
  const points = entries
    .filter((e) => typeof e.db_size_bytes === "number" && e.db_size_bytes > 0)
    .map((e) => ({ at: new Date(e.created_at).getTime(), size: e.db_size_bytes as number }))
    .filter((p) => Number.isFinite(p.at))
    .sort((a, b) => a.at - b.at);
  const base: GrowthProjection = {
    measurements: points.length,
    growthPerMonthBytes: null,
    monthsToFull: null,
    yearsToFull: null,
  };
  if (points.length < 2 || currentUsedBytes === null) return base;
  const first = points[0];
  const last = points[points.length - 1];
  const spanDays = (last.at - first.at) / (24 * 60 * 60 * 1000);
  if (spanDays < 7) return base;
  const growthPerMonth = ((last.size - first.size) / spanDays) * 30.44;
  if (growthPerMonth <= 0)
    return { ...base, growthPerMonthBytes: 0, monthsToFull: null, yearsToFull: null };
  const remaining = Math.max(0, limitBytes - currentUsedBytes);
  const months = remaining / growthPerMonth;
  return {
    measurements: points.length,
    growthPerMonthBytes: Math.round(growthPerMonth),
    monthsToFull: Math.round(months * 10) / 10,
    yearsToFull: Math.round((months / 12) * 10) / 10,
  };
}

/** Rough labelled scenarios while real measurements accumulate:
 *  years until full IF growth were X MB/month. Never exact. */
export function growthScenarios(
  currentUsedBytes: number,
  limitBytes = DB_LIMIT_BYTES,
): { mbPerMonth: number; years: number }[] {
  const remaining = Math.max(0, limitBytes - currentUsedBytes);
  return [1, 2, 5].map((mb) => ({
    mbPerMonth: mb,
    years: Math.round((remaining / (mb * 1024 * 1024) / 12) * 10) / 10,
  }));
}

export const ACCOUNT_SAFETY_CHECKLIST = [
  { id: "supabase-2fa", label: "Supabase account-ൽ 2-step verification (2FA) ON ആക്കി" },
  { id: "vercel-2fa", label: "Vercel account-ൽ 2FA ON ആക്കി" },
  { id: "github-2fa", label: "GitHub account-ൽ 2FA ON ആക്കി" },
  { id: "google-2fa", label: "Centre Google accounts-ൽ 2-step verification ON ആക്കി" },
  { id: "strong-passwords", label: "എല്ലാ account-കൾക്കും ശക്തമായ, വെവ്വേറെ password" },
  { id: "domain-renewal", label: "Domain renewal date ഓർമ്മയിൽ വെച്ചു (expire ആയാൽ site address പോകും, data പോകില്ല)" },
  { id: "backup-download", label: "ഒരു backup file download ചെയ്ത് centre computer / pen drive-ൽ സൂക്ഷിച്ചു" },
] as const;

export function sanitizeChecklist(raw: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  for (const item of ACCOUNT_SAFETY_CHECKLIST) out[item.id] = obj[item.id] === true;
  return out;
}
