import "server-only";

/* Website Analyzer — server side (2027-01-01, Irfan approved).
 * Settings / dead-tool decisions / renewal dates live in the
 * existing akshaya_shared_records (storage_key "website-analyzer",
 * visitors pattern — no SQL needed). Usage aggregates + grouped
 * errors live in analyzer_tool_usage_daily / analyzer_errors
 * (migration 20270101_website_analyzer.sql); until it runs every
 * call here fails soft — tracking does nothing, the Analyzer page
 * shows an honest "setup ബാക്കിയുണ്ട്" state, site works as before.
 *
 * Balance sources are read, never faked: SMS wallet only when the
 * SMS branch's key row exists, Drive quota via the merged pool
 * status, AI usage from ai-usage aggregates (providers give no
 * balance via API), DB size via the Data Safety RPC when present
 * else a labelled estimate, backup log when its table exists. */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { FEATURE_REGISTRY } from "./site-features";
import { permissionForPath } from "./feature-permissions";
import { decryptConnectionSecret } from "./connections-core";
import { connectionsEncryptionSecret } from "./connections-server";
import { AI_PROVIDER_IDS, PROVIDER_BALANCE_LINK } from "./ai-usage-core";
import { loadProviderUsage } from "./ai-usage-server";
import { AI_PROVIDER_LABEL } from "./connections-core";
import { getDrivePoolStatus } from "./print-station-drive";
import { getVisitorsStats } from "./visitors-server";
import { creditMobile, creditOwedAmount, creditStaffDisplayName } from "./credit-bills";
import { travelCounting } from "./travel-desk-core";
import { TRAVEL_TABLE, rowToRequest } from "./travel-desk-server";
import {
  DEFAULT_ANALYZER_SETTINGS,
  aggregateUsage,
  approxSmsLeft,
  buildAlerts,
  classifyError,
  daysBetween,
  errorFingerprint,
  expiryDaysLeft,
  healthScore,
  istDateKey,
  addDaysKey,
  maskEmail,
  sanitizeAnalyzerSettings,
  sanitizeDecisions,
  sanitizeErrorMessage,
  sanitizeRenewals,
  type AnalyzerErrorRow,
  type AnalyzerSettings,
  type DeadDecision,
  type RenewalItem,
  type UsageDailyRow,
} from "./website-analyzer-core";

const STORAGE_KEY = "website-analyzer";
const RECORD_ID = "settings";
const DEDUPE_SECONDS = 600; // one counted open per staff/tool/10 min

export function analyzerDb(): SupabaseClient | null {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    process.env.PRINT_STATION_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface AnalyzerState {
  settings: AnalyzerSettings;
  decisions: Record<string, DeadDecision>;
  renewals: RenewalItem[];
}

export async function readAnalyzerState(): Promise<AnalyzerState> {
  const fallback: AnalyzerState = {
    settings: { ...DEFAULT_ANALYZER_SETTINGS },
    decisions: {},
    renewals: [],
  };
  const db = analyzerDb();
  if (!db) return fallback;
  try {
    const { data, error } = await db
      .from("akshaya_shared_records")
      .select("payload")
      .eq("storage_key", STORAGE_KEY)
      .eq("record_id", RECORD_ID)
      .maybeSingle();
    if (error) throw error;
    const p = (data?.payload ?? {}) as Record<string, unknown>;
    return {
      settings: sanitizeAnalyzerSettings(p.settings),
      decisions: sanitizeDecisions(p.decisions),
      renewals: sanitizeRenewals(p.renewals),
    };
  } catch (error) {
    console.error("[analyzer] state read failed:", error);
    return fallback;
  }
}

export async function saveAnalyzerState(state: AnalyzerState, username: string): Promise<void> {
  const db = analyzerDb();
  if (!db) throw new Error("Settings database is not configured.");
  const { error } = await db.from("akshaya_shared_records").upsert(
    {
      storage_key: STORAGE_KEY,
      record_id: RECORD_ID,
      payload: state,
      updated_at: new Date().toISOString(),
      updated_by: username,
    },
    { onConflict: "storage_key,record_id" },
  );
  if (error) throw error;
}

/** Stamp trackingSince the first time a usage row is recorded. */
async function ensureTrackingSince(username: string): Promise<void> {
  const state = await readAnalyzerState();
  if (state.settings.trackingSince) return;
  state.settings.trackingSince = istDateKey();
  await saveAnalyzerState(state, username).catch(() => undefined);
}

/* ---- Tracking writes (fire-and-forget, never break a page) ---- */

export async function recordToolUse(
  pathname: string,
  staffKey: string,
  staffRole: string,
): Promise<{ counted: boolean; feature: string | null }> {
  const featureName = permissionForPath(pathname);
  if (!featureName) return { counted: false, feature: null };
  const feature = FEATURE_REGISTRY.find((f) => f.permissionName === featureName);
  if (!feature) return { counted: false, feature: null };
  const state = await readAnalyzerState();
  if (!state.settings.trackingEnabled) return { counted: false, feature: featureName };
  const db = analyzerDb();
  if (!db) return { counted: false, feature: featureName };
  try {
    const { data, error } = await db.rpc("analyzer_record_usage", {
      p_feature_id: feature.id,
      p_feature_name: feature.permissionName,
      p_date: istDateKey(),
      p_staff_key: staffKey.slice(0, 80),
      p_staff_role: staffRole.slice(0, 40),
      p_dedupe_seconds: DEDUPE_SECONDS,
    });
    if (error) throw error;
    const counted = data === true;
    if (counted) void ensureTrackingSince(staffKey);
    return { counted, feature: featureName };
  } catch {
    // Migration not run yet: inert-but-safe.
    return { counted: false, feature: featureName };
  }
}

export async function recordAnalyzerError(
  pathname: string,
  rawMessage: unknown,
): Promise<{ recorded: boolean; isNew: boolean }> {
  const state = await readAnalyzerState();
  if (!state.settings.trackingEnabled) return { recorded: false, isNew: false };
  const db = analyzerDb();
  if (!db) return { recorded: false, isNew: false };
  const featureName = permissionForPath(pathname) || "Website (other page)";
  const message = sanitizeErrorMessage(rawMessage);
  const kind = classifyError(message);
  try {
    const { data, error } = await db.rpc("analyzer_record_error", {
      p_fingerprint: errorFingerprint(featureName, kind, message),
      p_feature_name: featureName,
      p_kind: kind,
      p_message: message,
    });
    if (error) throw error;
    return { recorded: true, isNew: data === true };
  } catch {
    return { recorded: false, isNew: false };
  }
}

/* ---- Report pieces ---- */

async function loadUsageRows(db: SupabaseClient): Promise<{ rows: UsageDailyRow[]; ready: boolean }> {
  try {
    const { data, error } = await db
      .from("analyzer_tool_usage_daily")
      .select("feature_id,feature_name,usage_date,staff_key,open_count,last_used_at")
      .order("usage_date", { ascending: false })
      .limit(20000);
    if (error) throw error;
    return {
      ready: true,
      rows: (data ?? []).map((r: any) => ({
        featureId: String(r.feature_id),
        featureName: String(r.feature_name),
        date: String(r.usage_date),
        staffKey: String(r.staff_key),
        count: Number(r.open_count) || 0,
        lastUsedAt: r.last_used_at ? String(r.last_used_at) : null,
      })),
    };
  } catch {
    return { rows: [], ready: false };
  }
}

async function loadErrors(db: SupabaseClient, retentionDays: number): Promise<{ errors: AnalyzerErrorRow[]; ready: boolean }> {
  try {
    // Retention cleanup: fixed/old error rows beyond the window go.
    const cutoff = new Date(Date.now() - retentionDays * 86400000).toISOString();
    await db.from("analyzer_errors").delete().lt("last_seen_at", cutoff);
    const { data, error } = await db
      .from("analyzer_errors")
      .select("fingerprint,feature_name,kind,message,error_count,first_seen_at,last_seen_at,status")
      .order("last_seen_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    return {
      ready: true,
      errors: (data ?? []).map((r: any) => ({
        fingerprint: String(r.fingerprint),
        featureName: String(r.feature_name),
        kind: r.kind,
        message: String(r.message),
        count: Number(r.error_count) || 0,
        firstSeenAt: String(r.first_seen_at),
        lastSeenAt: String(r.last_seen_at),
        status: r.status === "fixed" ? "fixed" : "new",
      })),
    };
  } catch {
    return { errors: [], ready: false };
  }
}

async function smsBalance(db: SupabaseClient) {
  const notSet = {
    configured: false as const,
    message:
      "SMS set ചെയ്തിട്ടില്ല — SMS tool-ൽ Fast2SMS key save ചെയ്താൽ wallet balance ഇവിടെ കാണാം.",
  };
  try {
    const { data, error } = await db
      .from("site_connections")
      .select("id,secret_ciphertext,config")
      .in("id", ["sms_fast2sms", "sms_settings"]);
    if (error || !data?.length) return notSet;
    const keyRow = data.find((r: any) => r.id === "sms_fast2sms");
    const settingsRow = data.find((r: any) => r.id === "sms_settings");
    if (!keyRow?.secret_ciphertext) return notSet;
    const cfg = (settingsRow?.config ?? {}) as Record<string, unknown>;
    const rate = Number(cfg.ratePerSms) > 0 ? Number(cfg.ratePerSms) : 0.25;
    const monthlyCap = Number(cfg.monthlyCap) >= 0 ? Number(cfg.monthlyCap) : 1000;
    const lowThreshold = Number(cfg.lowBalanceThreshold) >= 0 ? Number(cfg.lowBalanceThreshold) : 100;

    let balance: number | null = null;
    let smsCount: number | null = null;
    let walletMessage: string | null = null;
    const secret = connectionsEncryptionSecret();
    let apiKey: string | null = null;
    if (secret) {
      try { apiKey = decryptConnectionSecret(String(keyRow.secret_ciphertext), secret); }
      catch { apiKey = null; }
    }
    if (apiKey) {
      try {
        const res = await fetch("https://www.fast2sms.com/dev/wallet", {
          method: "POST",
          headers: { authorization: apiKey },
          signal: AbortSignal.timeout(10000),
          cache: "no-store",
        });
        const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        const bal = Number(body?.wallet);
        if (res.ok && body?.return === true && Number.isFinite(bal)) {
          balance = bal;
          const sc = Number(body.sms_count);
          smsCount = Number.isFinite(sc) ? sc : approxSmsLeft(bal, rate);
        } else {
          walletMessage = "Wallet balance കിട്ടിയില്ല. SMS settings-ൽ key Test ചെയ്ത് നോക്കൂ.";
        }
      } catch {
        walletMessage = "Fast2SMS-മായി connect ചെയ്യാൻ പറ്റിയില്ല. കുറച്ച് കഴിഞ്ഞ് Refresh അമർത്തൂ.";
      }
    } else {
      walletMessage = "SMS key വായിക്കാൻ കഴിഞ്ഞില്ല — SMS settings-ൽ key വീണ്ടും save ചെയ്യൂ.";
    }

    // Sent this IST month from sms_log when that table exists.
    let sentMonth: number | null = null;
    let sentCostMonth: number | null = null;
    try {
      const ist = new Date(Date.now() + 5.5 * 3600000);
      const monthStart = new Date(
        Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 5.5 * 3600000,
      ).toISOString();
      const { data: log, error: logErr } = await db
        .from("sms_log")
        .select("total_parts,estimated_cost")
        .eq("status", "sent")
        .gte("created_at", monthStart);
      if (!logErr && log) {
        sentMonth = log.reduce((s: number, r: any) => s + (Number(r.total_parts) || 0), 0);
        sentCostMonth = log.reduce((s: number, r: any) => s + (Number(r.estimated_cost) || 0), 0);
      }
    } catch { /* sms_log not migrated yet */ }

    return {
      configured: true as const,
      balance,
      smsCount,
      ratePerSms: rate,
      monthlyCap,
      lowThreshold,
      sentMonth,
      sentCostMonth,
      message: walletMessage,
    };
  } catch {
    return notSet;
  }
}

async function driveBalance() {
  try {
    const pool = await getDrivePoolStatus();
    if (!pool.accounts.length)
      return { configured: false as const, message: "Google Drive connect ചെയ്തിട്ടില്ല — Connections-ൽ connect ചെയ്താൽ storage balance ഇവിടെ കാണാം." };
    return {
      configured: true as const,
      accounts: pool.accounts.map((a) => ({
        id: a.id,
        name: a.name,
        emailMasked: maskEmail(a.email || ""),
        active: a.active,
        quota: a.quota,
        error: a.error,
      })),
      totals: pool.totals,
    };
  } catch {
    return { configured: false as const, message: "Drive storage വിവരം ഇപ്പോൾ കിട്ടിയില്ല. കുറച്ച് കഴിഞ്ഞ് Refresh അമർത്തൂ." };
  }
}

async function aiBalance() {
  const todayKey = istDateKey();
  const monthKey = todayKey.slice(0, 7);
  const usageByProvider = new Map(
    await Promise.all(
      AI_PROVIDER_IDS.map(async (provider) =>
        [provider, await loadProviderUsage(provider)] as const),
    ),
  );
  const providers = AI_PROVIDER_IDS.map((provider) => {
      const usage = usageByProvider.get(provider)!;
      const today = usage.days[todayKey];
      const month = usage.months[monthKey];
      return {
        provider,
        label: AI_PROVIDER_LABEL[provider],
        todayRequests: today?.requests ?? 0,
        monthRequests: month?.requests ?? 0,
        monthTokens: month?.tokensTotal ?? 0,
        monthErrors: month
          ? month.errors.quota + month.errors.rejected + month.errors.network + month.errors.other
          : 0,
        quotaErrorsMonth: month?.errors.quota ?? 0,
        keysMonth: month ? Object.entries(month.keys).map(([hint, count]) => ({ hint, count })) : [],
        lastUsedAt: usage.last?.at ?? null,
        lastOk: usage.last ? usage.last.ok : null,
        lastErrorKind: usage.last && !usage.last.ok ? usage.last.errorKind : null,
        trackingSince: usage.trackingSince,
        balanceLink: PROVIDER_BALANCE_LINK[provider],
      };
  });
  // Chatbot + top AI tools from month buckets across providers.
  const toolCounts = new Map<string, number>();
  for (const provider of AI_PROVIDER_IDS) {
    const usage = usageByProvider.get(provider)!;
    const month = usage.months[monthKey];
    if (!month) continue;
    for (const [tool, count] of Object.entries(month.tools))
      toolCounts.set(tool, (toolCounts.get(tool) || 0) + count);
  }
  const topTools = [...toolCounts.entries()]
    .map(([tool, count]) => ({ tool, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  const chatbotMonth = toolCounts.get("staff-chatbot") ?? 0;
  let chatbotToday = 0;
  for (const provider of AI_PROVIDER_IDS) {
    const usage = usageByProvider.get(provider)!;
    chatbotToday += usage.days[todayKey]?.tools["staff-chatbot"] ?? 0;
  }
  return { providers, topTools, chatbotToday, chatbotMonth };
}

async function dbBalance(db: SupabaseClient, centreCounts: Record<string, number>) {
  const LIMIT = 500 * 1024 * 1024;
  let usedBytes: number | null = null;
  let estimated = false;
  try {
    const { data, error } = await db.rpc("data_safety_db_size");
    const n = Number(data);
    if (!error && Number.isFinite(n) && n > 0) usedBytes = n;
  } catch { /* Data Safety migration not run */ }
  if (usedBytes === null) {
    // Honest labelled estimate: byte size of the two blob tables.
    try {
      let total = 0;
      for (const table of ["feature_permissions", "akshaya_shared_records"]) {
        const { data, error } = await db.from(table).select("*").limit(2000);
        if (error) throw error;
        total += Buffer.byteLength(JSON.stringify(data ?? []), "utf8");
      }
      if (total > 0) { usedBytes = total; estimated = true; }
    } catch { usedBytes = null; }
  }
  let lastBackupAt: string | null = null;
  let backupReady = false;
  try {
    const { data, error } = await db
      .from("data_backup_log")
      .select("created_at,status")
      .eq("status", "success")
      .order("created_at", { ascending: false })
      .limit(1);
    if (!error) {
      backupReady = true;
      lastBackupAt = data?.[0]?.created_at ? String(data[0].created_at) : null;
    }
  } catch { /* table not migrated */ }
  const counts: Array<{ label: string; count: number | null }> = [
    { label: "Bills / entries", count: centreCounts.performanceRecords ?? null },
    { label: "Customers", count: centreCounts.managedCustomers ?? null },
    { label: "Credit bills", count: centreCounts.smart_akshaya_bills ?? null },
  ];
  for (const [table, label] of [
    ["staff_attendance", "Attendance records"],
    ["smart_contacts", "Smart Contacts"],
    ["print_station_jobs", "Print jobs"],
  ] as const) {
    try {
      const { count, error } = await db.from(table).select("*", { count: "exact", head: true });
      counts.push({ label, count: error ? null : count ?? 0 });
    } catch {
      counts.push({ label, count: null });
    }
  }
  return {
    usedBytes,
    limitBytes: LIMIT,
    usedPercent: usedBytes === null ? null : Math.min(100, (usedBytes / LIMIT) * 100),
    estimated,
    counts,
    lastBackupAt,
    backupReady,
  };
}

async function countingCounts(db: SupabaseClient) {
  const todayKey = istDateKey();
  const ist = new Date(Date.now() + 5.5 * 3600000);
  const dayStart = new Date(
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 5.5 * 3600000,
  ).toISOString();
  const monthStart = new Date(
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 5.5 * 3600000,
  ).toISOString();
  const countSince = async (table: string, since: string, status?: string) => {
    try {
      let q = db.from(table).select("*", { count: "exact", head: true }).gte("created_at", since);
      if (status) q = q.eq("status", status);
      const { count, error } = await q;
      return error ? null : count ?? 0;
    } catch { return null; }
  };
  const [visitors, printToday, printMonth, printPending, formsToday] = await Promise.all([
    getVisitorsStats().catch(() => null),
    countSince("print_station_jobs", dayStart),
    countSince("print_station_jobs", monthStart),
    (async () => {
      try {
        const { count, error } = await db
          .from("print_station_jobs")
          .select("*", { count: "exact", head: true })
          .eq("status", "pending");
        return error ? null : count ?? 0;
      } catch { return null; }
    })(),
    countSince("customer_form_submissions", dayStart),
  ]);
  // Travel Desk counting (final-merge hook): null until its
  // migration runs — never faked.
  let travel = null;
  try {
    const { data, error } = await db
      .from(TRAVEL_TABLE)
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1000);
    if (!error && data) travel = travelCounting(data.map(rowToRequest), todayKey);
  } catch { /* travel desk not migrated yet */ }
  void todayKey;
  return { visitors, printToday, printMonth, printPending, formsToday, travel };
}

/* ---- Centre accounts (central shared store) ---- */

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const recDateKey = (r: any): string => {
  const raw = String(r?.date || r?.dateTime || r?.createdAt || r?.timestamp || "");
  const m = raw.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? "" : istDateKey(d);
};
const recHourIst = (r: any): number | null => {
  const raw = String(r?.createdAt || r?.dateTime || r?.timestamp || "");
  if (!raw) return null;
  const naive = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})/.exec(raw);
  if (naive && !/(z|[+-]\d{2}:?\d{2})$/i.test(raw)) return Number(naive[4]);
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + 5.5 * 3600000).getUTCHours();
};

async function loadCentralStore(db: SupabaseClient): Promise<Record<string, any> | null> {
  try {
    const { data, error } = await db
      .from("feature_permissions")
      .select("permissions")
      .eq("id", 999999)
      .maybeSingle();
    if (error || !data) return null;
    const payload = data.permissions as any;
    const store = payload?.data;
    return store && typeof store === "object" ? store : null;
  } catch {
    return null;
  }
}

function centreReport(store: Record<string, any> | null, todayKey: string) {
  if (!store) return { available: false as const };
  const arr = (k: string): any[] => (Array.isArray(store[k]) ? store[k] : []);
  const performance = arr("performanceRecords");
  const entries = arr("serviceEntries");
  const creditBills = arr("smart_akshaya_bills");
  const wallets = arr("managedWallets");
  const walletTx = arr("walletTransactions");
  const tombstones = arr("billingTombstones");
  const monthKey = todayKey.slice(0, 7);
  const weekFrom = addDaysKey(todayKey, -6);

  const perfToday = performance.filter((r) => recDateKey(r) === todayKey);
  const perfMonth = performance.filter((r) => recDateKey(r).startsWith(monthKey));
  const collection = (rows: any[]) =>
    rows.reduce((s, r) => s + num(r.cashAmount) + num(r.gpayUpiAmount), 0);

  // Wallet tally: opening + IN − OUT vs currentBalance, per wallet.
  const walletChecks = wallets
    .filter((w) => w && String(w.name || "").trim())
    .map((w) => {
      const name = String(w.name).trim();
      const tx = walletTx.filter(
        (t) => String(t.walletName || t.wallet || "").trim().toLowerCase() === name.toLowerCase(),
      );
      const net = tx.reduce(
        (s, t) => s + (String(t.type).toUpperCase() === "OUT" ? -num(t.amount) : num(t.amount)),
        0,
      );
      const expected = Math.round((num(w.openingBalance) + net) * 100) / 100;
      const current = Math.round(num(w.currentBalance) * 100) / 100;
      return { name, current, expected, diff: Math.round((current - expected) * 100) / 100, txCount: tx.length };
    });
  const walletTallyOk = walletChecks.length
    ? walletChecks.every((w) => Math.abs(w.diff) <= 0.01)
    : null;
  const walletTotal = walletChecks.reduce((s, w) => s + w.current, 0);

  // Credit pending, incl. 30+ days old.
  const outstanding = creditBills.filter((b) => creditOwedAmount(b) > 0);
  const oldCredit = outstanding.filter((b) => {
    const d = recDateKey(b);
    const age = d ? daysBetween(d, todayKey) : null;
    return age !== null && age > 30;
  });

  // Edited bills this week: billVersion > 1 with billUpdatedAt in window.
  const editedMap = new Map<string, any>();
  for (const r of [...entries, ...performance]) {
    if (num(r.billVersion) > 1 && num(r.billUpdatedAt) > 0) {
      const when = istDateKey(new Date(num(r.billUpdatedAt)));
      if (when >= weekFrom && when <= todayKey) {
        const id = String(r.billId || r.id || "");
        if (id && !editedMap.has(id))
          editedMap.set(id, {
            billRef: String(r.billNumber || r.billId || id).slice(0, 40),
            staff: creditStaffDisplayName(r) || String(r.staffName || r.staff || ""),
            at: new Date(num(r.billUpdatedAt)).toISOString(),
            amount: num(r.totalAmount),
          });
      }
    }
  }
  const deletedWeek = tombstones.filter((t) => {
    const at = num(t.at);
    if (!at) return false;
    const when = istDateKey(new Date(at));
    return when >= weekFrom && when <= todayKey;
  });

  const entriesWeek = entries.filter((r) => {
    const d = recDateKey(r);
    return d >= weekFrom && d <= todayKey;
  });
  const missingMobile = entriesWeek.filter((r) => !creditMobile(r)).length;
  const afterHours = entriesWeek.filter((r) => {
    const h = recHourIst(r);
    return h !== null && (h >= 22 || h < 7);
  }).length;

  const staffCounts = new Map<string, number>();
  for (const r of perfMonth) {
    const name = String(r.staffName || r.staff || "").trim();
    if (name) staffCounts.set(name, (staffCounts.get(name) || 0) + 1);
  }
  const topStaff = [...staffCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return {
    available: true as const,
    todayEntries: perfToday.length,
    monthEntries: perfMonth.length,
    todayCollection: collection(perfToday),
    monthCollection: collection(perfMonth),
    creditPendingTotal: outstanding.reduce((s, b) => s + creditOwedAmount(b), 0),
    creditPendingCount: outstanding.length,
    oldCreditCount: oldCredit.length,
    oldCreditTotal: oldCredit.reduce((s, b) => s + creditOwedAmount(b), 0),
    walletTotal,
    walletChecks,
    walletTallyOk,
    editedThisWeek: [...editedMap.values()].slice(0, 20),
    editedCount: editedMap.size,
    deletedThisWeek: deletedWeek.length,
    missingMobileWeek: missingMobile,
    entriesWeekCount: entriesWeek.length,
    afterHoursWeek: afterHours,
    topStaff,
    counts: {
      performanceRecords: performance.length,
      managedCustomers: arr("managedCustomers").length,
      smart_akshaya_bills: creditBills.length,
    },
  };
}

/* ---- Full report ---- */

export async function buildAnalyzerReport() {
  const todayKey = istDateKey();
  const state = await readAnalyzerState();
  const db = analyzerDb();
  const emptyUsage = aggregateUsage(
    FEATURE_REGISTRY.map((f) => ({ id: f.id, name: f.permissionName, group: f.group })),
    [], todayKey, state.settings.deadDays, state.settings.trackingSince,
  );
  if (!db) {
    return {
      configured: false as const,
      todayKey,
      state,
      usageReady: false,
      usage: emptyUsage,
      errors: [] as AnalyzerErrorRow[],
      errorsReady: false,
      health: null as number | null,
      alerts: [],
      summary: ["Database connect ചെയ്തിട്ടില്ല — Analyzer report ഇപ്പോൾ കിട്ടില്ല."],
      balances: null,
      centre: { available: false as const },
      counting: null,
    };
  }

  const [usageLoad, errorLoad, store] = await Promise.all([
    loadUsageRows(db),
    loadErrors(db, state.settings.retentionDays),
    loadCentralStore(db),
  ]);
  const centre = centreReport(store, todayKey);
  const centreCounts = centre.available ? centre.counts : {};
  const [sms, drive, ai, database, counting] = await Promise.all([
    smsBalance(db),
    driveBalance(),
    aiBalance(),
    dbBalance(db, centreCounts),
    countingCounts(db),
  ]);

  const newErrors = errorLoad.errors.filter((e) => e.status === "new");
  const errorFeatures = new Set(newErrors.map((e) => e.featureName));
  const usage = aggregateUsage(
    FEATURE_REGISTRY.map((f) => ({ id: f.id, name: f.permissionName, group: f.group })),
    usageLoad.rows, todayKey, state.settings.deadDays,
    state.settings.trackingSince, errorFeatures,
  );
  const dead = usage.filter((u) => u.status === "dead");
  const weekFrom = addDaysKey(todayKey, -6);
  const errorCountWeek = newErrors
    .filter((e) => istDateKey(new Date(e.lastSeenAt)) >= weekFrom)
    .reduce((s, e) => s + e.count, 0);
  const aiQuotaRecent =
    ai.providers.some((p) => p.quotaErrorsMonth > 0) ||
    newErrors.some((e) => e.kind === "ai-quota");
  const drivePercent =
    drive.configured && drive.totals.limitBytes > 0
      ? (drive.totals.usedBytes / drive.totals.limitBytes) * 100
      : null;

  const alerts = state.settings.lowBalanceAlerts || state.settings.errorBell
    ? buildAlerts({
        smsBalance: sms.configured ? sms.balance : null,
        smsLowThreshold: sms.configured ? sms.lowThreshold : 100,
        driveUsedPercent: drivePercent,
        aiQuotaErrorRecent: aiQuotaRecent,
        dbUsedPercent: database.usedPercent,
        renewals: state.renewals,
        todayKey,
        newErrorKinds: state.settings.errorBell ? newErrors.length : 0,
      }).filter((a) => state.settings.lowBalanceAlerts || a.id === "errors")
    : [];

  const health = healthScore({
    totalFeatures: usage.length,
    deadCount: dead.length,
    newErrorKinds: newErrors.length,
    errorCountWeek,
    walletTallyOk: centre.available ? centre.walletTallyOk : null,
    lowBalanceAlertCount: alerts.filter((a) => a.id !== "errors").length,
  });

  // Rule-based auto summary (NOT AI — plain counts, labelled as such).
  const top = [...usage].sort((a, b) => b.week - a.week).slice(0, 3).filter((u) => u.week > 0);
  const summary: string[] = [];
  if (!usageLoad.ready)
    summary.push("Tool usage tracking setup ബാക്കിയുണ്ട്: Supabase-ൽ 20270101_website_analyzer.sql migration run ചെയ്താൽ എണ്ണിത്തുടങ്ങും.");
  else if (!state.settings.trackingSince)
    summary.push("Tracking തുടങ്ങിയിട്ടേയുള്ളൂ — staff tools ഉപയോഗിക്കുമ്പോൾ കണക്ക് വന്നുതുടങ്ങും.");
  if (top.length)
    summary.push(`ഈ ആഴ്ച ഏറ്റവും കൂടുതൽ ഉപയോഗിച്ചത്: ${top.map((u) => `${u.featureName} (${u.week})`).join(", ")}.`);
  if (dead.length)
    summary.push(`${dead.length} tools ${state.settings.deadDays}+ ദിവസമായി ഉപയോഗിച്ചിട്ടില്ല — remove/improve തീരുമാനിക്കാം.`);
  if (newErrors.length)
    summary.push(`${newErrors.length} error തരം ശ്രദ്ധിക്കാനുണ്ട് — Errors tab-ൽ കാരണവും പരിഹാരവും ഉണ്ട്.`);
  if (centre.available) {
    summary.push(
      centre.walletTallyOk === false
        ? "Wallet tally-യിൽ വ്യത്യാസം ഉണ്ട് — Entry & കണക്ക് Check tab നോക്കൂ."
        : "കണക്ക് tally ശരിയാണ് — wallet balance ഒത്തുപോകുന്നു.",
    );
    if (centre.oldCreditCount > 0)
      summary.push(`${centre.oldCreditCount} credit 30 ദിവസത്തിലേറെയായി pending ആണ്.`);
  }
  if (counting.visitors)
    summary.push(`Homepage visitors ഈ ആഴ്ച ${counting.visitors.week}, ആകെ ${counting.visitors.total}.`);
  if (counting.travel && (counting.travel.bookedMonth > 0 || counting.travel.pendingNew > 0))
    summary.push(`Travel Desk: ഈ മാസം ${counting.travel.bookedMonth} tickets booked, collection ₹${counting.travel.collectionMonth}, portal commission ₹${counting.travel.commissionMonth}${counting.travel.pendingNew ? `, ${counting.travel.pendingNew} പുതിയ request pending` : ""}.`);
  const balanceBits: string[] = [];
  if (sms.configured && sms.balance !== null) balanceBits.push(`SMS ₹${sms.balance.toFixed(2)}`);
  if (drive.configured) balanceBits.push(`Drive ${(drive.totals.freeBytes / 1e9).toFixed(1)} GB free`);
  if (balanceBits.length) summary.push(`Balances: ${balanceBits.join(" · ")} — Balance & Counting tab-ൽ വിശദമായി.`);

  return {
    configured: true as const,
    todayKey,
    state,
    usageReady: usageLoad.ready,
    usage,
    errors: errorLoad.errors,
    errorsReady: errorLoad.ready,
    health,
    alerts,
    summary,
    balances: { sms, drive, ai, database },
    centre,
    counting,
    renewalsWithCountdown: state.renewals.map((r) => ({
      ...r,
      daysLeft: expiryDaysLeft(r.date, todayKey),
    })),
  };
}

export async function markErrorFixed(fingerprint: string): Promise<boolean> {
  const db = analyzerDb();
  if (!db) return false;
  const { error } = await db
    .from("analyzer_errors")
    .update({ status: "fixed", fixed_at: new Date().toISOString() })
    .eq("fingerprint", fingerprint.slice(0, 240));
  return !error;
}
