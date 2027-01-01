import "server-only";
import { createClient } from "@supabase/supabase-js";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import { getResumeSession } from "@/lib/resume-auth";
import {
  ensureDriveDateFolder,
  istDateFolderName,
  normalizeDriveCleanup,
  runDriveDateCleanup,
  type CleanupFolderResult,
} from "@/lib/print-station-core";
import {
  normalizeDrivePoolConfig,
  parseDriveQuota,
  poolRoutingActive,
  poolTotals,
  rankPoolAccounts,
  POOL_FULL_ML,
  POOL_QUOTA_ERROR_ML,
  type DrivePoolConfig,
  type DriveQuota,
} from "@/lib/drive-storage-pool-core";

const SCHEMA = "public";
const TABLE = "print_station_drive_connection";

export async function requirePrintStationAdmin() {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin") return null;
  return session;
}

function db() {
  const url =
    process.env.PRINT_STATION_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key)
    throw new Error("Supabase server URL and service role key are required.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).schema(SCHEMA);
}

function encryptionKey() {
  const sessionSecret = process.env.RESUME_SESSION_SECRET;
  if (!sessionSecret || sessionSecret.length < 32)
    throw new Error(
      "RESUME_SESSION_SECRET must be configured before connecting Google Drive.",
    );
  return createHmac("sha256", sessionSecret)
    .update("akshaya-print-station-drive-token-v1")
    .digest();
}

export function encryptDriveToken(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptDriveToken(value: string) {
  const [iv, tag, ciphertext] = value.split(".");
  if (!iv || !tag || !ciphertext)
    throw new Error("Stored Google Drive token is invalid.");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

/* Multiple named Drive accounts (2026-12-30): extra accounts are
 * extra rows in the same table (id "acct:<uuid>"); the active row id
 * + display names live in site_connections row "drive_main" config.
 * No pointer = the original "akshaya-pkp" row, exactly as before.
 * Switching only changes which account new uploads use; files stay
 * in the account they were uploaded to. */
export async function driveAccountsConfig(): Promise<{ activeId: string | null; names: Record<string, string>; pool: DrivePoolConfig }> {
  try {
    const { data } = await db().from("site_connections").select("config").eq("id", "drive_main").maybeSingle();
    const cfg = (data?.config ?? {}) as Record<string, unknown>;
    return {
      activeId: typeof cfg.activeAccountRowId === "string" && cfg.activeAccountRowId ? cfg.activeAccountRowId : null,
      names: cfg.driveAccountNames && typeof cfg.driveAccountNames === "object" ? (cfg.driveAccountNames as Record<string, string>) : {},
      pool: normalizeDrivePoolConfig(cfg.driveStoragePool),
    };
  } catch { return { activeId: null, names: {}, pool: normalizeDrivePoolConfig(null) }; }
}
export async function saveDrivePoolConfig(pool: DrivePoolConfig) {
  await saveDriveAccountsConfig({ driveStoragePool: normalizeDrivePoolConfig(pool) });
}
async function saveDriveAccountsConfig(patch: Record<string, unknown>) {
  const { data } = await db().from("site_connections").select("config,secret_ciphertext,masked_hint").eq("id", "drive_main").maybeSingle();
  const { error } = await db().from("site_connections").upsert({
    id: "drive_main",
    secret_ciphertext: data?.secret_ciphertext ?? null,
    masked_hint: data?.masked_hint ?? null,
    config: { ...((data?.config as Record<string, unknown>) ?? {}), ...patch },
    updated_at: new Date().toISOString(),
  }, { onConflict: "id" });
  if (error) throw error;
}
export async function listDriveAccounts() {
  const { data, error } = await db().from(TABLE).select("id,google_email,drive_folder_name,updated_at");
  if (error) throw error;
  const { activeId, names } = await driveAccountsConfig();
  const rows = data ?? [];
  const effectiveActive = activeId && rows.some((r: any) => r.id === activeId) ? activeId : "akshaya-pkp";
  return rows.map((r: any) => ({
    id: r.id as string,
    email: r.google_email as string,
    name: names[r.id] || r.google_email,
    folderName: r.drive_folder_name as string | null,
    active: r.id === effectiveActive,
    updatedAt: r.updated_at as string | null,
  }));
}
export async function switchDriveAccount(rowId: string) {
  const accounts = await listDriveAccounts();
  if (!accounts.some((a) => a.id === rowId)) throw new Error("That Drive account was not found.");
  await saveDriveAccountsConfig({ activeAccountRowId: rowId === "akshaya-pkp" ? null : rowId });
}
export async function renameDriveAccount(rowId: string, name: string) {
  const { names } = await driveAccountsConfig();
  await saveDriveAccountsConfig({ driveAccountNames: { ...names, [rowId]: name.trim().slice(0, 80) } });
}
export async function removeDriveAccount(rowId: string) {
  const { error } = await db().from(TABLE).delete().eq("id", rowId);
  if (error) throw error;
  const { activeId } = await driveAccountsConfig();
  if (activeId === rowId) await saveDriveAccountsConfig({ activeAccountRowId: null });
}
export async function getDriveConnection() {
  const { activeId } = await driveAccountsConfig();
  if (activeId) {
    const { data } = await db().from(TABLE).select("*").eq("id", activeId).maybeSingle();
    if (data) return data;
  }
  const { data, error } = await db()
    .from(TABLE)
    .select("*")
    .eq("id", "akshaya-pkp")
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveDriveConnection(input: {
  email: string;
  accountId?: string;
  refreshToken: string;
  folderId: string;
  folderName: string;
  /** add = save as an extra named account + make it active;
   *  replace (default) = overwrite the currently active account. */
  mode?: "add" | "replace";
  name?: string;
}) {
  let rowId = "akshaya-pkp";
  if (input.mode === "add") {
    const existing = await listDriveAccounts().catch(() => []);
    const same = existing.find((a) => a.email?.toLowerCase() === input.email.toLowerCase());
    rowId = same ? same.id : "acct:" + crypto.randomUUID();
  } else {
    const { activeId } = await driveAccountsConfig();
    if (activeId) rowId = activeId;
  }
  const { error } = await db()
    .from(TABLE)
    .upsert(
      {
        id: rowId,
        google_email: input.email,
        google_account_id: input.accountId || null,
        refresh_token_ciphertext: encryptDriveToken(input.refreshToken),
        drive_folder_id: input.folderId,
        drive_folder_name: input.folderName,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
  if (error) throw error;
  if (input.mode === "add") {
    await saveDriveAccountsConfig({ activeAccountRowId: rowId === "akshaya-pkp" ? null : rowId });
    if (input.name) await renameDriveAccount(rowId, input.name);
  }
}

export async function removeDriveConnection() {
  const connection = await getDriveConnection();
  if (connection) await removeDriveAccount(connection.id);
}

export type DriveConnectionRow = {
  id: string;
  google_email: string;
  drive_folder_id: string;
  drive_folder_name: string | null;
  refresh_token_ciphertext: string;
  name?: string;
  active?: boolean;
  [key: string]: unknown;
};

export async function getDriveAccessTokenForConnection(connection: DriveConnectionRow | null) {
  if (!connection) throw new Error("Google Drive is not connected.");
  const refreshToken = decryptDriveToken(connection.refresh_token_ciphertext);
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
  if (!clientId || !clientSecret)
    throw new Error("Google Drive OAuth client settings are missing.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  const payload = await response.json();
  if (!response.ok || !payload.access_token)
    throw new Error(
      "Google Drive authorization expired. Reconnect Google Drive.",
    );
  return { accessToken: payload.access_token as string, connection };
}

export async function getDriveAccessToken() {
  const connection = await getDriveConnection();
  return getDriveAccessTokenForConnection(connection);
}

/* ---- Drive Storage Pool (2027-01-01) ----
 * All connected accounts form one pool for Print Station uploads
 * when Auto Split is ON and >1 account is connected. Resume
 * Templates / pinned uses keep getDriveAccessToken() (active
 * account) exactly as before. */
export async function listDriveConnections() {
  const { data, error } = await db().from(TABLE).select("*");
  if (error) throw error;
  const { activeId, names } = await driveAccountsConfig();
  const rows = (data ?? []) as DriveConnectionRow[];
  const effectiveActive = activeId && rows.some((r) => r.id === activeId) ? activeId : "akshaya-pkp";
  return rows.map((r) => ({ ...r, name: names[r.id] || r.google_email, active: r.id === effectiveActive }));
}

const quotaCache = new Map<string, { at: number; quota: DriveQuota }>();
export async function fetchDriveQuota(accessToken: string, accountId: string): Promise<DriveQuota> {
  const cached = quotaCache.get(accountId);
  if (cached && Date.now() - cached.at < 60_000) return cached.quota;
  const response = await fetch(
    "https://www.googleapis.com/drive/v3/about?fields=storageQuota",
    { headers: { Authorization: "Bearer " + accessToken }, cache: "no-store" },
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(POOL_QUOTA_ERROR_ML);
  const quota = parseDriveQuota(payload);
  quotaCache.set(accountId, { at: Date.now(), quota });
  return quota;
}

export async function getDrivePoolStatus() {
  const { pool } = await driveAccountsConfig();
  const connections = await listDriveConnections().catch(() => []);
  const accounts = await Promise.all(connections.map(async (c) => {
    let quota: DriveQuota | null = null;
    let error: string | null = null;
    try {
      const { accessToken } = await getDriveAccessTokenForConnection(c);
      quota = await fetchDriveQuota(accessToken, c.id);
    } catch { error = POOL_QUOTA_ERROR_ML; }
    return {
      id: c.id, email: c.google_email, name: c.name || c.google_email,
      folderName: c.drive_folder_name, active: !!c.active, quota, error,
    };
  }));
  return {
    config: pool,
    serverReady: !!(process.env.GOOGLE_DRIVE_CLIENT_ID && process.env.GOOGLE_DRIVE_CLIENT_SECRET),
    accounts,
    totals: poolTotals(accounts),
    routingActive: poolRoutingActive(pool, accounts.length, "printStation"),
  };
}

/** Ordered upload targets for a Print Station job of totalBytes.
 *  Manual mode / single account = [active account] (today's exact
 *  behaviour). Pool mode = accounts ranked by free space that fit
 *  the whole job; caller retries the next candidate once on a
 *  Google storage error. */
export async function getDrivePoolUploadCandidates(totalBytes: number) {
  const { pool } = await driveAccountsConfig();
  const connections = await listDriveConnections().catch(() => []);
  if (!poolRoutingActive(pool, connections.length, "printStation")) {
    const { accessToken, connection } = await getDriveAccessToken();
    return { mode: "manual" as const, candidates: [{ accessToken, connection }] };
  }
  const withQuota = await Promise.all(connections.map(async (c) => {
    try {
      const { accessToken } = await getDriveAccessTokenForConnection(c);
      const quota = await fetchDriveQuota(accessToken, c.id);
      return { id: c.id, active: !!c.active, quota, error: null as string | null, accessToken, connection: c };
    } catch {
      return { id: c.id, active: !!c.active, quota: null, error: POOL_QUOTA_ERROR_ML, accessToken: "", connection: c };
    }
  }));
  const ranked = rankPoolAccounts(withQuota, totalBytes);
  if (!ranked.length) {
    // Every quota read failed (not "full"): fall back to the active
    // account rather than blocking the customer order.
    if (withQuota.every((a) => a.error)) {
      const { accessToken, connection } = await getDriveAccessToken();
      return { mode: "manual" as const, candidates: [{ accessToken, connection }] };
    }
    throw new Error(POOL_FULL_ML);
  }
  return { mode: "pool" as const, candidates: ranked.map((r) => ({ accessToken: r.accessToken, connection: r.connection })) };
}

/** Live Jobs access: admin always; other staff roles need the
 *  "Print Station" feature permission (same table the dashboard sidebar
 *  reads). Settings/Drive stay admin-only via requirePrintStationAdmin. */
export async function requirePrintStationStaff() {
  const session = await getResumeSession();
  if (!session) return null;
  const role = session.role.toLowerCase();
  if (role === "admin") return session;
  try {
    const url =
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.PRINT_STATION_SUPABASE_URL ||
      process.env.SUPABASE_URL;
    const key =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) return null;
    const { data } = await createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
      .from("feature_permissions")
      .select("permissions")
      .eq("id", 1)
      .maybeSingle();
    const permissions = Array.isArray(data?.permissions)
      ? data.permissions
      : [];
    const permission = permissions.find(
      (p: { featureName?: string }) => p?.featureName === "Print Station",
    ) as
      | {
          staffAccess?: boolean;
          accountantAccess?: boolean;
          onlineStaffAccess?: boolean;
        }
      | undefined;
    if (!permission) return null;
    const allowed =
      role === "accountant"
        ? permission.accountantAccess
        : role.includes("online")
          ? permission.onlineStaffAccess
          : permission.staffAccess;
    return allowed ? session : null;
  } catch {
    return null;
  }
}

/** Date subfolder inside the connected Print Station folder, cached per
 *  parent+day so a busy day does not search Drive for every order. */
const dateFolderCache = new Map<string, Promise<string>>();

export function getDriveDateFolder(
  accessToken: string,
  parentId: string,
  date: Date = new Date(),
): Promise<{ folderId: string; folderName: string }> {
  const folderName = istDateFolderName(date);
  const key = parentId + "/" + folderName;
  let pending = dateFolderCache.get(key);
  if (!pending) {
    pending = ensureDriveDateFolder(
      fetch as never,
      accessToken,
      parentId,
      folderName,
    ).catch((e) => {
      dateFolderCache.delete(key);
      throw e;
    });
    dateFolderCache.set(key, pending);
  }
  return pending.then((folderId) => ({ folderId, folderName }));
}

/* ------------------------------------------------------------------ */
/* Old date-folder auto-cleanup (Drive Trash only)                     */
/* Settings + audit log live inside print_station_settings.settings    */
/* (driveCleanup / driveCleanupLog) — no new table or migration.        */
/* ------------------------------------------------------------------ */

export type DriveCleanupLogEntry = {
  at: string;
  trigger: string;
  actor: string;
  keepDays: number;
  results: CleanupFolderResult[];
};

async function loadPrintSettings() {
  const { data, error } = await db()
    .from("print_station_settings")
    .select("settings")
    .eq("id", "akshaya-pkp")
    .maybeSingle();
  if (error) throw error;
  return (data?.settings || {}) as Record<string, unknown>;
}

async function savePrintSettings(settings: Record<string, unknown>) {
  const { error } = await db()
    .from("print_station_settings")
    .upsert(
      {
        id: "akshaya-pkp",
        settings,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
  if (error) throw error;
}

export async function getDriveCleanupState() {
  const settings = await loadPrintSettings();
  return {
    cleanup: normalizeDriveCleanup(settings.driveCleanup),
    log: (Array.isArray(settings.driveCleanupLog)
      ? settings.driveCleanupLog
      : []) as DriveCleanupLogEntry[],
    lastAutoCleanupDate: String(settings.driveCleanupLastAutoDate || ""),
  };
}

/** Run (or preview) cleanup. Auto triggers respect the ON/OFF setting
 *  and run at most once per IST day; a manual admin "Clean now" is an
 *  explicit action after preview+confirm, so it runs even if auto is
 *  OFF. Fails safe: if pending jobs cannot be read, nothing is trashed. */
export async function runPrintDriveCleanup(input: {
  dryRun: boolean;
  trigger: "cron" | "auto" | "manual" | "preview";
  actor: string;
}): Promise<{
  ran: boolean;
  reason?: string;
  keepDays: number;
  today: string;
  results: CleanupFolderResult[];
}> {
  const settings = await loadPrintSettings();
  const cleanup = normalizeDriveCleanup(settings.driveCleanup);
  const today = istDateFolderName();
  const base = { keepDays: cleanup.keepDays, today, results: [] };
  if (!input.dryRun && input.trigger !== "manual" && !cleanup.enabled)
    return { ...base, ran: false, reason: "Auto-delete is OFF." };
  if (
    (input.trigger === "auto" || input.trigger === "cron") &&
    String(settings.driveCleanupLastAutoDate || "") === today
  )
    return { ...base, ran: false, reason: "Already checked today." };

  const { data: pending, error: pendingError } = await db()
    .from("print_station_jobs")
    .select("drive_file_id")
    .eq("status", "pending")
    .limit(5000);
  if (pendingError)
    throw new Error(
      "Pending jobs could not be checked, so nothing was deleted.",
    );
  const pendingFileIds = new Set(
    (pending || [])
      .map((j: { drive_file_id?: string }) => String(j.drive_file_id || ""))
      .filter(Boolean),
  );

  /* Pool mode: clean old date folders in EVERY pool account
   * (pending-job protection unchanged). Manual/single = active
   * account only, exactly as before. One account failing never
   * stops the others; its error lands in the results/log. */
  const { pool } = await driveAccountsConfig();
  const connections = await listDriveConnections().catch(() => []);
  let results: CleanupFolderResult[];
  if (poolRoutingActive(pool, connections.length, "printStation")) {
    results = [];
    for (const c of connections) {
      try {
        const { accessToken } = await getDriveAccessTokenForConnection(c);
        const accountResults = await runDriveDateCleanup(fetch as never, {
          accessToken,
          rootId: c.drive_folder_id,
          keepDays: cleanup.keepDays,
          todayName: today,
          pendingFileIds,
          dryRun: input.dryRun,
        });
        results.push(...accountResults.map((r) => ({ ...r, name: (c.name || c.google_email) + " · " + r.name })));
      } catch (e) {
        results.push({
          id: String(c.id), name: String(c.name || c.google_email), fileCount: 0,
          action: "error", error: e instanceof Error ? e.message : POOL_QUOTA_ERROR_ML,
        });
      }
    }
  } else {
    const { accessToken, connection } = await getDriveAccessToken();
    results = await runDriveDateCleanup(fetch as never, {
      accessToken,
      rootId: connection.drive_folder_id,
      keepDays: cleanup.keepDays,
      todayName: today,
      pendingFileIds,
      dryRun: input.dryRun,
    });
  }

  if (!input.dryRun) {
    const log = (
      Array.isArray(settings.driveCleanupLog)
        ? settings.driveCleanupLog
        : []
    ) as DriveCleanupLogEntry[];
    log.unshift({
      at: new Date().toISOString(),
      trigger: input.trigger,
      actor: input.actor,
      keepDays: cleanup.keepDays,
      results,
    });
    await savePrintSettings({
      ...settings,
      driveCleanup: cleanup,
      driveCleanupLog: log.slice(0, 20),
      ...(input.trigger === "auto" || input.trigger === "cron"
        ? { driveCleanupLastAutoDate: today }
        : {}),
    }).catch(() => {
      /* Audit write failure must not break uploads/cleanup result. */
    });
  }
  return { ...base, ran: true, results };
}
