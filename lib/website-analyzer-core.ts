/* Website Analyzer — pure logic (2027-01-01, Irfan approved demo).
 * No server/DB imports: dummy tests import this directly.
 *
 * Privacy rule (firm): the Analyzer records tool/feature name, IST
 * date/time, staff login + role, and sanitized error type/message
 * only. Never customer names, mobiles, documents, photos, prompts,
 * or URLs with query strings. sanitizeErrorMessage() is the gate. */

export interface AnalyzerSettings {
  trackingEnabled: boolean;
  errorBell: boolean;
  lowBalanceAlerts: boolean;
  weeklyReport: boolean;
  /** Days without use before a tool is "dead". */
  deadDays: number;
  /** Error rows older than this are cleaned up. Daily aggregates stay. */
  retentionDays: number;
  /** IST date tracking first recorded (honest "since" label). */
  trackingSince: string | null;
}

export const DEFAULT_ANALYZER_SETTINGS: AnalyzerSettings = {
  trackingEnabled: true,
  errorBell: true,
  lowBalanceAlerts: true,
  weeklyReport: true,
  deadDays: 45,
  retentionDays: 180,
  trackingSince: null,
};

export function sanitizeAnalyzerSettings(raw: unknown): AnalyzerSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  const pick = (v: unknown, allowed: number[], d: number) =>
    allowed.includes(Number(v)) ? Number(v) : d;
  return {
    trackingEnabled: bool(r.trackingEnabled, true),
    errorBell: bool(r.errorBell, true),
    lowBalanceAlerts: bool(r.lowBalanceAlerts, true),
    weeklyReport: bool(r.weeklyReport, true),
    deadDays: pick(r.deadDays, [30, 45, 60, 90], 45),
    retentionDays: pick(r.retentionDays, [90, 180, 365], 180),
    trackingSince:
      typeof r.trackingSince === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.trackingSince)
        ? r.trackingSince
        : null,
  };
}

export type DeadDecision = "keep" | "improve" | "remove";
export interface RenewalItem {
  id: string;
  label: string;
  /** YYYY-MM-DD expiry/renewal date. */
  date: string;
  note: string;
}

export function sanitizeRenewals(raw: unknown): RenewalItem[] {
  if (!Array.isArray(raw)) return [];
  const out: RenewalItem[] = [];
  for (const item of raw.slice(0, 50)) {
    const r = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const label = String(r.label || "").trim().slice(0, 80);
    const date = String(r.date || "").trim();
    if (!label || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    out.push({
      id: String(r.id || label).slice(0, 60),
      label,
      date,
      note: String(r.note || "").trim().slice(0, 160),
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function sanitizeDecisions(raw: unknown): Record<string, DeadDecision> {
  const out: Record<string, DeadDecision> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === "keep" || v === "improve" || v === "remove")
      out[String(k).slice(0, 80)] = v;
  }
  return out;
}

/* ---- IST date helpers ---- */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export function istDateKey(date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${ist.getUTCFullYear()}-${p(ist.getUTCMonth() + 1)}-${p(ist.getUTCDate())}`;
}
export function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}
/** Whole days from a to b (b - a); null on bad keys. */
export function daysBetween(a: string, b: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return null;
  const ms = Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z");
  return Number.isNaN(ms) ? null : Math.round(ms / 86400000);
}
/** Days until a renewal date from today (negative = overdue). */
export const expiryDaysLeft = (date: string, todayKey: string): number | null =>
  daysBetween(todayKey, date);

/* ---- Tool usage ---- */

export interface UsageDailyRow {
  featureId: string;
  featureName: string;
  date: string; // IST YYYY-MM-DD
  staffKey: string;
  count: number;
  lastUsedAt: string | null;
}

export type UsageStatus = "daily" | "occasional" | "rare" | "dead" | "never";
export const USAGE_STATUS_LABEL: Record<UsageStatus, string> = {
  daily: "Daily",
  occasional: "ഇടയ്ക്ക്",
  rare: "അപൂർവ്വം",
  dead: "Dead",
  never: "ഇതുവരെ ഇല്ല",
};

export interface FeatureUsage {
  featureId: string;
  featureName: string;
  group: string;
  today: number;
  week: number;
  month: number;
  quarter: number;
  total: number;
  lastUsedDate: string | null;
  lastUsedAt: string | null;
  daysSinceUse: number | null;
  status: UsageStatus;
  suggestion: string;
}

/** Classify one tool from its counts. `trackingDays` = how long
 *  tracking has run, so a brand-new Analyzer does not call every
 *  tool "dead" on day one: dead needs the full threshold of
 *  observed silence (or never-used after the threshold). */
export function classifyUsage(input: {
  week: number;
  month: number;
  total: number;
  daysSinceUse: number | null;
  deadDays: number;
  trackingDays: number;
}): UsageStatus {
  const { week, month, total, daysSinceUse, deadDays, trackingDays } = input;
  if (total === 0) return trackingDays >= deadDays ? "dead" : "never";
  if (daysSinceUse !== null && daysSinceUse >= deadDays) return "dead";
  if (week >= 5) return "daily";
  if (month >= 4 || week >= 1) return "occasional";
  return "rare";
}

export function usageSuggestion(status: UsageStatus, hasError: boolean): string {
  if (hasError) return "Fix — error ഉണ്ട്, Errors tab നോക്കൂ";
  switch (status) {
    case "daily": return "Keep — daily ഉപയോഗിക്കുന്നു";
    case "occasional": return "Keep";
    case "rare": return "ശ്രദ്ധിക്കൂ — improve ചെയ്യാമോ എന്ന് നോക്കൂ";
    case "dead": return "Remove / Improve? തീരുമാനിക്കൂ";
    case "never": return "Tracking തുടങ്ങിയിട്ടേയുള്ളൂ — കുറച്ച് ദിവസം നോക്കൂ";
  }
}

export function aggregateUsage(
  features: Array<{ id: string; name: string; group: string }>,
  rows: UsageDailyRow[],
  todayKey: string,
  deadDays: number,
  trackingSince: string | null,
  errorFeatureNames: Set<string> = new Set(),
): FeatureUsage[] {
  const weekFrom = addDaysKey(todayKey, -6);
  const monthFrom = addDaysKey(todayKey, -29);
  const quarterFrom = addDaysKey(todayKey, -89);
  const trackingDays = trackingSince
    ? Math.max(0, (daysBetween(trackingSince, todayKey) ?? 0) + 1)
    : 0;
  const byId = new Map<string, UsageDailyRow[]>();
  for (const row of rows) {
    const list = byId.get(row.featureId) || [];
    list.push(row);
    byId.set(row.featureId, list);
  }
  return features.map((f) => {
    const mine = byId.get(f.id) || [];
    const sum = (from: string) =>
      mine.filter((r) => r.date >= from && r.date <= todayKey)
        .reduce((s, r) => s + (Number(r.count) || 0), 0);
    const total = mine.reduce((s, r) => s + (Number(r.count) || 0), 0);
    const lastUsedDate = mine.length
      ? mine.map((r) => r.date).sort().slice(-1)[0]
      : null;
    const lastUsedAt = mine
      .map((r) => r.lastUsedAt || "")
      .filter(Boolean)
      .sort()
      .slice(-1)[0] || null;
    const daysSinceUse = lastUsedDate ? daysBetween(lastUsedDate, todayKey) : null;
    const week = sum(weekFrom);
    const month = sum(monthFrom);
    const status = classifyUsage({
      week, month, total, daysSinceUse, deadDays, trackingDays,
    });
    return {
      featureId: f.id,
      featureName: f.name,
      group: f.group,
      today: sum(todayKey),
      week,
      month,
      quarter: sum(quarterFrom),
      total,
      lastUsedDate,
      lastUsedAt,
      daysSinceUse,
      status,
      suggestion: usageSuggestion(status, errorFeatureNames.has(f.name)),
    };
  });
}

/* ---- Errors ---- */

export type AnalyzerErrorKind =
  | "ai-quota" | "network" | "storage-full" | "timeout" | "key" | "other";

export const ERROR_KIND_ML: Record<AnalyzerErrorKind, { cause: string; fix: string }> = {
  "ai-quota": {
    cause: "AI key-യുടെ limit / credit തീർന്നു (Gemini/ChatGPT quota).",
    fix: "Connections-ൽ രണ്ടാമത്തെ key select ചെയ്യുക അല്ലെങ്കിൽ billing/credit ചേർക്കുക. Daily limit ആണെങ്കിൽ reset വരെ wait ചെയ്യൂ.",
  },
  network: {
    cause: "Internet / server connection കിട്ടിയില്ല.",
    fix: "Centre internet check ചെയ്ത് വീണ്ടും try ചെയ്യൂ. വീണ്ടും വന്നാൽ Shuttu-ന് report അയക്കൂ.",
  },
  "storage-full": {
    cause: "Google Drive / storage-ൽ സ്ഥലം തീർന്നു.",
    fix: "Drive Storage Pool-ൽ പുതിയ account add ചെയ്യുകയോ പഴയ files ഒഴിവാക്കുകയോ ചെയ്യൂ.",
  },
  timeout: {
    cause: "Official site / server മറുപടി തരാൻ വൈകി (timeout). സർക്കാർ site slow ആകുമ്പോൾ സാധാരണമാണ്.",
    fix: "കുറച്ച് കഴിഞ്ഞ് വീണ്ടും try ചെയ്യൂ — നമ്മുടെ site-ന്റെ കുഴപ്പമാകണമെന്നില്ല.",
  },
  key: {
    cause: "API key ശരിയല്ല അല്ലെങ്കിൽ delete/revoke ആയതാണ്.",
    fix: "Connections-ൽ പുതിയ key ഉണ്ടാക്കി save ചെയ്ത് Test ചെയ്യൂ.",
  },
  other: {
    cause: "കാരണം ഉറപ്പില്ല — error message താഴെ ഉണ്ട്.",
    fix: "“Shuttu-ന് report copy ചെയ്യൂ” അമർത്തി report അയച്ചാൽ fix ചെയ്യാം.",
  },
};

export function classifyError(message: string): AnalyzerErrorKind {
  const m = String(message || "").toLowerCase();
  if (/storagequota|storage quota|insufficient storage|not enough storage|storage.*full|സ്ഥലം തീർന്നു/.test(m))
    return "storage-full";
  if (/quota|rate limit|resource_exhausted|insufficient_quota|limit.*(finish|exceed|reach)|credit.*(finish|തീർന്നു)|തീർന്നു/.test(m))
    return "ai-quota";
  if (/timeout|timed out|deadline|504|gateway/.test(m)) return "timeout";
  if (/api key|unauthorized|401|403|invalid.*key|key.*(invalid|revoked|rejected)/.test(m))
    return "key";
  if (/network|fetch failed|failed to fetch|offline|connection|econn|dns/.test(m))
    return "network";
  return "other";
}

/** Strip anything that could be customer data before storing:
 *  emails, phone-like digit runs, long numbers (ids/Aadhaar),
 *  URLs (query strings may carry tokens), quoted names after
 *  common labels. Cap length. */
export function sanitizeErrorMessage(raw: unknown): string {
  let s = String(raw ?? "").replace(/\s+/g, " ").trim();
  s = s.replace(/https?:\/\/\S+/gi, "[link]");
  s = s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]");
  s = s.replace(/\b(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, "[mobile]");
  s = s.replace(/\d{6,}/g, "[number]");
  s = s.replace(/(customer|name|mobile|phone|aadhaar|otp|password|token)\s*[:=]\s*\S+/gi, "$1: [hidden]");
  return s.slice(0, 300) || "Unknown error";
}

/** Grouping fingerprint: same feature + kind + sanitized message
 *  with volatile numbers removed = one error row. */
export function errorFingerprint(featureName: string, kind: string, message: string): string {
  const base = sanitizeErrorMessage(message)
    .toLowerCase()
    .replace(/\d+/g, "#")
    .replace(/[^a-z# ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  return `${featureName}|${kind}|${base}`.slice(0, 240);
}

export interface AnalyzerErrorRow {
  fingerprint: string;
  featureName: string;
  kind: AnalyzerErrorKind;
  message: string;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  status: "new" | "fixed";
}

/* ---- Health score + alerts ---- */

export interface HealthInput {
  totalFeatures: number;
  deadCount: number;
  newErrorKinds: number;
  errorCountWeek: number;
  walletTallyOk: boolean | null;
  lowBalanceAlertCount: number;
}

/** Explained formula (shown in UI): start 100; −4 per dead tool
 *  (max −20), −6 per distinct new error (max −24), −1 per error
 *  occurrence this week (max −10), −15 wallet tally mismatch,
 *  −3 per low-balance alert (max −12). Floor 0. */
export function healthScore(input: HealthInput): number {
  let score = 100;
  score -= Math.min(20, input.deadCount * 4);
  score -= Math.min(24, input.newErrorKinds * 6);
  score -= Math.min(10, input.errorCountWeek);
  if (input.walletTallyOk === false) score -= 15;
  score -= Math.min(12, input.lowBalanceAlertCount * 3);
  return Math.max(0, Math.round(score));
}

export interface AnalyzerAlert {
  id: string;
  level: "warn" | "bad";
  text: string;
}

export function buildAlerts(input: {
  smsBalance: number | null;
  smsLowThreshold: number;
  driveUsedPercent: number | null;
  aiQuotaErrorRecent: boolean;
  dbUsedPercent: number | null;
  renewals: RenewalItem[];
  todayKey: string;
  newErrorKinds: number;
}): AnalyzerAlert[] {
  const alerts: AnalyzerAlert[] = [];
  if (input.smsBalance !== null && input.smsBalance < input.smsLowThreshold)
    alerts.push({ id: "sms-low", level: "bad",
      text: `SMS balance കുറവാണ്: ₹${input.smsBalance.toFixed(2)} (₹${input.smsLowThreshold}-ൽ താഴെ) — recharge ചെയ്യൂ.` });
  if (input.driveUsedPercent !== null && input.driveUsedPercent >= 90)
    alerts.push({ id: "drive-full", level: input.driveUsedPercent >= 97 ? "bad" : "warn",
      text: `Google Drive ${Math.round(input.driveUsedPercent)}% നിറഞ്ഞു — പുതിയ account add ചെയ്യുകയോ പഴയ files ഒഴിവാക്കുകയോ ചെയ്യൂ.` });
  if (input.aiQuotaErrorRecent)
    alerts.push({ id: "ai-quota", level: "warn",
      text: "AI limit/credit തീർന്ന error അടുത്തിടെ വന്നു — Connections-ൽ key/balance check ചെയ്യൂ." });
  if (input.dbUsedPercent !== null && input.dbUsedPercent >= 70)
    alerts.push({ id: "db-full", level: input.dbUsedPercent >= 90 ? "bad" : "warn",
      text: `Database ${Math.round(input.dbUsedPercent)}% നിറഞ്ഞു (500 MB free limit) — Data Safety നോക്കൂ.` });
  for (const r of input.renewals) {
    const left = expiryDaysLeft(r.date, input.todayKey);
    if (left === null) continue;
    if (left < 0)
      alerts.push({ id: `renewal-${r.id}`, level: "bad",
        text: `${r.label} renewal കഴിഞ്ഞു (${-left} ദിവസം മുമ്പ്) — ഉടനെ renew ചെയ്യൂ.` });
    else if (left <= 45)
      alerts.push({ id: `renewal-${r.id}`, level: left <= 30 ? "bad" : "warn",
        text: `${r.label} renewal-ന് ${left} ദിവസം ബാക്കി (${r.date}).` });
  }
  if (input.newErrorKinds > 0)
    alerts.push({ id: "errors", level: "warn",
      text: `${input.newErrorKinds} പുതിയ error തരം Errors tab-ൽ ഉണ്ട് — കാരണവും പരിഹാരവും അവിടെ കാണാം.` });
  return alerts;
}

/** Approx SMS left from wallet balance + rate. Null when unknown. */
export function approxSmsLeft(balance: number | null, ratePerSms: number): number | null {
  if (balance === null || !Number.isFinite(balance) || balance < 0) return null;
  const rate = Number(ratePerSms) > 0 ? Number(ratePerSms) : 0.25;
  return Math.floor(balance / rate);
}

export const formatRs = (n: number): string => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return "₹" + v.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
    maximumFractionDigits: 2,
  });
};

export function maskEmail(email: string): string {
  const [user, domain] = String(email || "").split("@");
  if (!user || !domain) return email || "";
  return `${user.slice(0, 1)}•••@${domain}`;
}
