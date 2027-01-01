/* Drive Storage Pool — pure logic (2027-01-01, approved demo).
 * Multiple connected Google Drive accounts are treated as one pool
 * for uploads: each file/job goes whole to ONE account (the one with
 * the most free space that fits it). This file has no server/DB
 * imports so dummy tests can import it directly. */

export type DrivePoolScope = {
  printStation: boolean;
  /** Deferred: legacy per-browser cookie flow — see Connections UI. */
  customerForms: boolean;
  staffReports: boolean;
};

export type DrivePoolConfig = {
  autoSplit: boolean;
  scope: DrivePoolScope;
};

export const DEFAULT_DRIVE_POOL_CONFIG: DrivePoolConfig = {
  autoSplit: true,
  scope: { printStation: true, customerForms: false, staffReports: false },
};

export function normalizeDrivePoolConfig(raw: unknown): DrivePoolConfig {
  const cfg = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const scope = (cfg.scope && typeof cfg.scope === "object" ? cfg.scope : {}) as Record<string, unknown>;
  return {
    autoSplit: typeof cfg.autoSplit === "boolean" ? cfg.autoSplit : DEFAULT_DRIVE_POOL_CONFIG.autoSplit,
    scope: {
      printStation: typeof scope.printStation === "boolean" ? scope.printStation : true,
      // Customer Forms / Staff Reports stay off until their legacy
      // cookie flow is migrated and preview-checked; never honour a
      // stored true for them yet.
      customerForms: false,
      staffReports: false,
    },
  };
}

export type DriveQuota = {
  /** null = unlimited / Google did not report a limit. */
  limitBytes: number | null;
  usedBytes: number;
  /** null = unlimited. */
  freeBytes: number | null;
  usedPercent: number | null;
};

function toBytes(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Parse Drive `about?fields=storageQuota` payload. Throws on a
 *  payload with no usable usage figure so callers can show a plain
 *  per-account error instead of wrong numbers. */
export function parseDriveQuota(payload: unknown): DriveQuota {
  const quota = ((payload as Record<string, unknown>)?.storageQuota ?? {}) as Record<string, unknown>;
  const used = toBytes(quota.usage);
  if (used === null) throw new Error("storage quota missing");
  const limit = toBytes(quota.limit);
  if (limit === null || limit === 0) {
    return { limitBytes: null, usedBytes: used, freeBytes: null, usedPercent: null };
  }
  const free = Math.max(0, limit - used);
  return {
    limitBytes: limit,
    usedBytes: used,
    freeBytes: free,
    usedPercent: Math.min(100, (used / limit) * 100),
  };
}

export type PoolAccountQuota = {
  id: string;
  quota: DriveQuota | null;
  error?: string | null;
};

export type PoolTotals = {
  accountCount: number;
  /** Accounts whose quota could be read. */
  countedCount: number;
  limitBytes: number;
  usedBytes: number;
  freeBytes: number;
  hasUnlimited: boolean;
};

/** Exact tally across accounts with readable, limited quota.
 *  Unlimited accounts are flagged, not added into byte totals. */
export function poolTotals(accounts: PoolAccountQuota[]): PoolTotals {
  let limitBytes = 0;
  let usedBytes = 0;
  let freeBytes = 0;
  let countedCount = 0;
  let hasUnlimited = false;
  for (const a of accounts) {
    if (!a.quota) continue;
    if (a.quota.limitBytes === null) { hasUnlimited = true; continue; }
    countedCount++;
    limitBytes += a.quota.limitBytes;
    usedBytes += a.quota.usedBytes;
    freeBytes += a.quota.freeBytes ?? 0;
  }
  return { accountCount: accounts.length, countedCount, limitBytes, usedBytes, freeBytes, hasUnlimited };
}

export type RoutableAccount = PoolAccountQuota & { active?: boolean };

/** Rank accounts for an upload of `fileBytes`: most free space
 *  first, only accounts that fit the whole file, error/no-quota
 *  accounts skipped. Unlimited counts as infinite free. Ties break
 *  deterministically: active account first, then id order. */
export function rankPoolAccounts<T extends RoutableAccount>(accounts: T[], fileBytes: number): T[] {
  const size = Math.max(0, Number(fileBytes) || 0);
  return accounts
    .filter((a) => a.quota && !a.error)
    .filter((a) => a.quota!.freeBytes === null || a.quota!.freeBytes >= size)
    .sort((a, b) => {
      const fa = a.quota!.freeBytes === null ? Number.POSITIVE_INFINITY : a.quota!.freeBytes;
      const fb = b.quota!.freeBytes === null ? Number.POSITIVE_INFINITY : b.quota!.freeBytes;
      if (fb !== fa) return fb - fa;
      if (!!b.active !== !!a.active) return a.active ? -1 : 1;
      return a.id.localeCompare(b.id);
    });
}

export function choosePoolAccount<T extends RoutableAccount>(accounts: T[], fileBytes: number): T | null {
  return rankPoolAccounts(accounts, fileBytes)[0] ?? null;
}

/** Pool routing only changes behaviour with >1 connected account;
 *  a single account (or manual mode) is exactly today's behaviour. */
export function poolRoutingActive(config: DrivePoolConfig, accountCount: number, scopeKey: keyof DrivePoolScope): boolean {
  return config.autoSplit && config.scope[scopeKey] && accountCount > 1;
}

export function quotaStatus(quota: DriveQuota | null): "ok" | "almost-full" | "full" | "unknown" {
  if (!quota || quota.usedPercent === null) return quota ? "ok" : "unknown";
  if (quota.usedPercent >= 97) return "full";
  if (quota.usedPercent >= 90) return "almost-full";
  return "ok";
}

/** Google storage/quota upload failures that justify one retry on
 *  the next pool account. Other errors must not silently retry. */
export function isDriveStorageError(status: number, message: string): boolean {
  const m = String(message || "").toLowerCase();
  return (
    m.includes("storagequotaexceeded") ||
    m.includes("storage quota") ||
    m.includes("quota exceeded") ||
    m.includes("insufficient storage") ||
    m.includes("not enough storage") ||
    (status === 403 && m.includes("quota"))
  );
}

export function formatGb(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "Unlimited";
  const gb = bytes / 1e9;
  if (gb >= 100) return gb.toFixed(0) + " GB";
  if (gb >= 10) return gb.toFixed(1) + " GB";
  if (gb >= 1) return gb.toFixed(2) + " GB";
  return Math.max(0, Math.round(bytes / 1e6)) + " MB";
}

export const POOL_QUOTA_ERROR_ML =
  "ഈ account-ന്റെ storage വിവരം Google-ൽ നിന്ന് കിട്ടിയില്ല. Account വീണ്ടും connect ചെയ്ത് നോക്കൂ — ബാക്കി accounts സാധാരണ പോലെ പ്രവർത്തിക്കും.";
export const POOL_FULL_ML =
  "എല്ലാ Drive account-ലും സ്ഥലം തീർന്നു. പുതിയ account add ചെയ്യുകയോ പഴയ files ഒഴിവാക്കുകയോ ചെയ്യൂ.";
