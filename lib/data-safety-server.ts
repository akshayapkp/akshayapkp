import "server-only";

/* Data Safety / Backup — server side (2027-01-01, Irfan directed).
 *
 * Exports the important Supabase tables to one JSON file with a
 * SHA-256 checksum and uploads it to the connected Google Drive
 * (Storage Pool account with the most free space when available,
 * else the active Drive account) inside an "Akshaya Backups"
 * folder. Retention keeps the last 8 backup files.
 *
 * Security rules baked in:
 *  - admin session + Feature Permission on every entry point
 *    (cron uses CRON_SECRET instead);
 *  - secret-holding tables are never exported (API keys, Drive
 *    refresh tokens, QR tokens) and staff passwords are excluded
 *    by column list;
 *  - no customer data in logs; errors are plain Malayalam;
 *  - manual backup rate-limited to once per hour;
 *  - NO restore/overwrite path exists anywhere in this module.
 *
 * Until migration 20270101_data_safety_backup.sql is run, the
 * backup log table + DB-size function are missing: status still
 * loads (setup-needed note), size falls back to an honest estimate
 * from the shared-records payload, and backups can still be
 * downloaded manually. */

import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import { hasFeatureAccess } from "@/lib/feature-permissions";
import {
  BACKUP_TABLES,
  DATA_SAFETY_FEATURE,
  backupFilename,
  backupsToDelete,
  isBackupFilename,
  nextWeeklyBackupAt,
  sanitizeChecklist,
  FAST_GROWING_TABLES,
  growthProjection,
  growthScenarios,
  usageLevel,
  usagePercent,
  weeklyBackupDue,
  type BackupLogEntry,
} from "@/lib/data-safety-core";
import {
  getDriveAccessToken,
  getDrivePoolUploadCandidates,
} from "@/lib/print-station-drive";

const BACKUP_FOLDER_NAME = "Akshaya Backups";
const CHECKLIST_KEY = "data-safety-checklist";
const MANUAL_MIN_GAP_MS = 60 * 60 * 1000;

export function dataSafetyDb(): SupabaseClient | null {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    process.env.PRINT_STATION_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Admin always; other roles only when admin ticked them in
 *  Feature Permissions (default OFF for every non-admin role). */
export async function requireDataSafetyAccess() {
  const session = await getResumeSession().catch(() => null);
  if (!session) return null;
  if (session.role.toLowerCase() === "admin") return session;
  const db = dataSafetyDb();
  if (!db) return null;
  try {
    const { data } = await db
      .from("feature_permissions")
      .select("permissions")
      .eq("id", 1)
      .maybeSingle();
    const permissions = Array.isArray(data?.permissions) ? data.permissions : [];
    return hasFeatureAccess(permissions, DATA_SAFETY_FEATURE, session.role)
      ? session
      : null;
  } catch {
    return null;
  }
}

async function tableCount(db: SupabaseClient, table: string): Promise<number | null> {
  try {
    const { count, error } = await db
      .from(table)
      .select("*", { count: "exact", head: true });
    if (error) return null;
    return count ?? 0;
  } catch {
    return null;
  }
}

/** Real DB size via migration RPC; null until the migration runs. */
async function rpcDbSize(db: SupabaseClient): Promise<number | null> {
  try {
    const { data, error } = await db.rpc("data_safety_db_size");
    if (error) return null;
    const n = Number(data);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** Honest estimate before the migration: byte size of the two blob
 *  tables that hold nearly all business data. Labelled estimate. */
async function estimateDbSize(db: SupabaseClient): Promise<number | null> {
  try {
    let total = 0;
    for (const table of ["feature_permissions", "akshaya_shared_records"]) {
      const { data, error } = await db.from(table).select("*").limit(2000);
      if (error) return null;
      total += Buffer.byteLength(JSON.stringify(data ?? []), "utf8");
    }
    return total > 0 ? total : null;
  } catch {
    return null;
  }
}

async function readBackupLog(db: SupabaseClient): Promise<{
  entries: BackupLogEntry[];
  setupNeeded: boolean;
}> {
  try {
    const { data, error } = await db
      .from("data_backup_log")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) return { entries: [], setupNeeded: true };
    return { entries: (data ?? []) as BackupLogEntry[], setupNeeded: false };
  } catch {
    return { entries: [], setupNeeded: true };
  }
}

async function readChecklist(db: SupabaseClient): Promise<Record<string, boolean>> {
  try {
    const { data } = await db
      .from("akshaya_shared_records")
      .select("payload")
      .eq("storage_key", CHECKLIST_KEY)
      .eq("record_id", "checklist")
      .maybeSingle();
    return sanitizeChecklist(data?.payload);
  } catch {
    return sanitizeChecklist(null);
  }
}

export async function saveChecklist(
  db: SupabaseClient,
  raw: unknown,
  username: string,
): Promise<Record<string, boolean>> {
  const checklist = sanitizeChecklist(raw);
  const { error } = await db.from("akshaya_shared_records").upsert(
    {
      storage_key: CHECKLIST_KEY,
      record_id: "checklist",
      payload: checklist,
      updated_by: username,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "storage_key,record_id" },
  );
  if (error) throw new Error("Checklist save ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ.");
  return checklist;
}

export async function getDataSafetyStatus() {
  const db = dataSafetyDb();
  const now = new Date();
  if (!db) {
    return {
      configured: false,
      setupNeeded: true,
      usage: null,
      counts: [],
      backups: [],
      lastBackupAt: null,
      nextBackupAt: nextWeeklyBackupAt(now).toISOString(),
      checklist: sanitizeChecklist(null),
    };
  }
  const [realSize, log, checklist, counts] = await Promise.all([
    rpcDbSize(db),
    readBackupLog(db),
    readChecklist(db),
    Promise.all(
      BACKUP_TABLES.map(async (t) => ({
        table: t.table,
        label: t.label,
        labelMl: t.labelMl,
        count: await tableCount(db, t.table),
        fastGrowing: FAST_GROWING_TABLES.has(t.table),
      })),
    ),
  ]);
  const usedBytes = realSize ?? (await estimateDbSize(db));
  const percent = usedBytes === null ? null : usagePercent(usedBytes);
  const lastSuccess = log.entries.find((e) => e.status === "success");
  return {
    configured: true,
    setupNeeded: log.setupNeeded,
    usage:
      usedBytes === null || percent === null
        ? null
        : {
            usedBytes,
            percent,
            level: usageLevel(percent),
            estimated: realSize === null,
          },
    counts,
    backups: log.entries,
    lastBackupAt: lastSuccess?.created_at ?? null,
    nextBackupAt: nextWeeklyBackupAt(now).toISOString(),
    checklist,
    projection: growthProjection(log.entries, usedBytes),
    scenarios: usedBytes === null ? [] : growthScenarios(usedBytes),
  };
}

/* ---- Backup engine ------------------------------------------------ */

async function exportTable(
  db: SupabaseClient,
  table: string,
  columns?: string,
): Promise<{ rows: unknown[]; error: string | null }> {
  const rows: unknown[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db
      .from(table)
      .select(columns ?? "*")
      .range(from, from + pageSize - 1);
    if (error) return { rows, error: error.message };
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return { rows, error: null };
}

export interface BackupPayload {
  meta: {
    site: string;
    created_at: string;
    created_at_ist: string;
    version: number;
    tables: { table: string; rows: number; error: string | null }[];
    excluded: string;
  };
  data: Record<string, unknown[]>;
  checksum: string;
}

export async function buildBackup(db: SupabaseClient): Promise<{
  filename: string;
  json: string;
  checksum: string;
  tableCount: number;
  rowCount: number;
}> {
  const now = new Date();
  const data: Record<string, unknown[]> = {};
  const tableMeta: BackupPayload["meta"]["tables"] = [];
  let rowCount = 0;
  for (const t of BACKUP_TABLES) {
    const { rows, error } = await exportTable(db, t.table, t.columns);
    data[t.table] = rows;
    rowCount += rows.length;
    tableMeta.push({ table: t.table, rows: rows.length, error });
  }
  const body = {
    meta: {
      site: "AKSHAYA POOKIPARAMB",
      created_at: now.toISOString(),
      created_at_ist: now.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
      version: 1,
      tables: tableMeta,
      excluded:
        "API keys, Drive tokens, QR tokens and staff passwords are never included in backups.",
    },
    data,
  };
  const checksum = createHash("sha256")
    .update(JSON.stringify(body), "utf8")
    .digest("hex");
  const json = JSON.stringify({ ...body, checksum }, null, 1);
  return {
    filename: backupFilename(now),
    json,
    checksum,
    tableCount: BACKUP_TABLES.length,
    rowCount,
  };
}

/** Verify a backup JSON string: checksum over {meta, data} must
 *  match the stored checksum. Pure check — changes nothing. */
export function verifyBackupJson(json: string): {
  ok: boolean;
  messageMl: string;
  tables?: number;
  rows?: number;
} {
  try {
    const parsed = JSON.parse(json);
    if (!parsed?.meta || !parsed?.data || typeof parsed.checksum !== "string")
      return { ok: false, messageMl: "ഇത് ശരിയായ backup file അല്ല." };
    const { checksum, ...body } = parsed;
    const actual = createHash("sha256")
      .update(JSON.stringify(body), "utf8")
      .digest("hex");
    if (actual !== checksum)
      return { ok: false, messageMl: "Backup file കേടായിട്ടുണ്ട് (checksum ചേരുന്നില്ല). പുതിയ backup എടുക്കൂ." };
    const tables = Object.keys(parsed.data).length;
    const rows = Object.values(parsed.data).reduce(
      (sum: number, v) => sum + (Array.isArray(v) ? v.length : 0),
      0,
    );
    return { ok: true, messageMl: "Backup file ശരിയാണ് ✓", tables, rows };
  } catch {
    return { ok: false, messageMl: "Backup file വായിക്കാൻ കഴിഞ്ഞില്ല." };
  }
}

/* ---- Drive upload -------------------------------------------------- */

async function ensureBackupFolder(accessToken: string, parentId: string): Promise<string> {
  const q = encodeURIComponent(
    `name = '${BACKUP_FOLDER_NAME}' and '${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
  );
  const found = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`,
    { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" },
  );
  const foundJson = await found.json().catch(() => ({}));
  if (found.ok && foundJson.files?.[0]?.id) return foundJson.files[0].id;
  const created = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + accessToken,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: BACKUP_FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
      parents: [parentId],
    }),
    cache: "no-store",
  });
  const createdJson = await created.json().catch(() => ({}));
  if (!created.ok || !createdJson.id)
    throw new Error("Drive-ൽ backup folder ഉണ്ടാക്കാൻ കഴിഞ്ഞില്ല.");
  return createdJson.id;
}

async function uploadBackupToDrive(
  filename: string,
  json: string,
): Promise<{ destination: string; folderId: string; accessToken: string }> {
  const bytes = new TextEncoder().encode(json);
  let candidates: { accessToken: string; connection: { drive_folder_id: string; google_email?: string } }[];
  try {
    const pool = await getDrivePoolUploadCandidates(bytes.length);
    candidates = pool.candidates;
  } catch {
    const single = await getDriveAccessToken();
    candidates = [single];
  }
  let lastError: Error | null = null;
  for (const candidate of candidates.slice(0, 2)) {
    try {
      const folderId = await ensureBackupFolder(
        candidate.accessToken,
        candidate.connection.drive_folder_id,
      );
      const boundary = "----AkshayaBackup" + crypto.randomUUID().replace(/-/g, "");
      const head = new TextEncoder().encode(
        "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
          JSON.stringify({ name: filename, parents: [folderId] }) +
          "\r\n--" + boundary + "\r\nContent-Type: application/json\r\n\r\n",
      );
      const tail = new TextEncoder().encode("\r\n--" + boundary + "--");
      const body = new Uint8Array(head.length + bytes.length + tail.length);
      body.set(head);
      body.set(bytes, head.length);
      body.set(tail, head.length + bytes.length);
      const response = await fetch(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + candidate.accessToken,
            "Content-Type": "multipart/related; boundary=" + boundary,
          },
          body,
          cache: "no-store",
        },
      );
      const uploaded = await response.json().catch(() => ({}));
      if (!response.ok || !uploaded.id)
        throw new Error("Drive upload failed.");
      return {
        destination:
          "Google Drive" +
          (candidate.connection.google_email
            ? " (" + candidate.connection.google_email + ")"
            : "") +
          " / " + BACKUP_FOLDER_NAME,
        folderId,
        accessToken: candidate.accessToken,
      };
    } catch (e) {
      lastError = e instanceof Error ? e : new Error("Drive upload failed.");
    }
  }
  throw lastError ?? new Error("Drive upload failed.");
}

/** Delete backup files beyond retention — exact filename pattern
 *  inside the backup folder only. Other Drive files never touched. */
async function pruneOldBackups(accessToken: string, folderId: string): Promise<number> {
  try {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const response = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=100`,
      { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" },
    );
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(payload.files)) return 0;
    const files = (payload.files as { id: string; name: string }[]).filter((f) =>
      isBackupFilename(f.name),
    );
    let deleted = 0;
    for (const file of backupsToDelete(files)) {
      const del = await fetch(
        `https://www.googleapis.com/drive/v3/files/${file.id}`,
        {
          method: "DELETE",
          headers: { Authorization: "Bearer " + accessToken },
          cache: "no-store",
        },
      );
      if (del.ok || del.status === 404) deleted++;
    }
    return deleted;
  } catch {
    return 0;
  }
}

async function logBackup(db: SupabaseClient, entry: BackupLogEntry): Promise<boolean> {
  try {
    const { error } = await db.from("data_backup_log").insert(entry);
    return !error;
  } catch {
    return false;
  }
}

export async function runBackup(input: {
  trigger: "manual" | "cron" | "download";
  actor: string;
}): Promise<{
  ok: boolean;
  messageMl: string;
  filename?: string;
  sizeBytes?: number;
  rowCount?: number;
  destination?: string;
  skipped?: boolean;
  json?: string;
}> {
  const db = dataSafetyDb();
  if (!db)
    return { ok: false, messageMl: "Database setup ആയിട്ടില്ല. Supabase settings check ചെയ്യൂ." };

  const log = await readBackupLog(db);
  const lastSuccess = log.entries.find((e) => e.status === "success");
  const now = new Date();

  if (input.trigger === "cron" && !weeklyBackupDue(lastSuccess?.created_at, now)) {
    return { ok: true, skipped: true, messageMl: "ഈ ആഴ്ചത്തെ backup ഇതിനകം എടുത്തിട്ടുണ്ട്." };
  }
  if (input.trigger === "manual" && lastSuccess) {
    const gap = now.getTime() - new Date(lastSuccess.created_at).getTime();
    if (gap >= 0 && gap < MANUAL_MIN_GAP_MS) {
      return {
        ok: false,
        messageMl: "അവസാന backup എടുത്തിട്ട് ഒരു മണിക്കൂർ ആയിട്ടില്ല. കുറച്ച് കഴിഞ്ഞ് ശ്രമിക്കൂ.",
      };
    }
  }

  let built;
  try {
    built = await buildBackup(db);
  } catch {
    return { ok: false, messageMl: "Backup ഉണ്ടാക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ." };
  }
  const sizeBytes = Buffer.byteLength(built.json, "utf8");

  if (input.trigger === "download") {
    return {
      ok: true,
      messageMl: "Backup download ready ആണ്.",
      filename: built.filename,
      sizeBytes,
      rowCount: built.rowCount,
      json: built.json,
    };
  }

  const dbSizeBytes = (await rpcDbSize(db)) ?? (await estimateDbSize(db));
  try {
    const uploaded = await uploadBackupToDrive(built.filename, built.json);
    const pruned = await pruneOldBackups(uploaded.accessToken, uploaded.folderId);
    await logBackup(db, {
      created_at: now.toISOString(),
      filename: built.filename,
      size_bytes: sizeBytes,
      table_count: built.tableCount,
      row_count: built.rowCount,
      destination: uploaded.destination,
      status: "success",
      checksum: built.checksum,
      trigger: input.trigger,
      created_by: input.actor,
      db_size_bytes: dbSizeBytes,
      message: pruned > 0 ? `പഴയ ${pruned} backup file മായ്ച്ചു (അവസാന 8 എണ്ണം സൂക്ഷിച്ചു).` : null,
    });
    return {
      ok: true,
      messageMl: "Backup Drive-ൽ സൂക്ഷിച്ചു ✓",
      filename: built.filename,
      sizeBytes,
      rowCount: built.rowCount,
      destination: uploaded.destination,
    };
  } catch {
    await logBackup(db, {
      created_at: now.toISOString(),
      filename: built.filename,
      size_bytes: sizeBytes,
      table_count: built.tableCount,
      row_count: built.rowCount,
      destination: "Google Drive",
      status: "failed",
      checksum: built.checksum,
      trigger: input.trigger,
      created_by: input.actor,
      db_size_bytes: dbSizeBytes,
      message: "Drive upload നടന്നില്ല.",
    });
    return {
      ok: false,
      messageMl:
        "Drive-ലേക്ക് backup അയക്കാൻ കഴിഞ്ഞില്ല. Settings → Connections-ൽ Google Drive connect ആണോ എന്ന് check ചെയ്യൂ. അതുവരെ \"Backup download ചെയ്യൂ\" ഉപയോഗിക്കാം.",
      filename: built.filename,
      sizeBytes,
      rowCount: built.rowCount,
    };
  }
}
