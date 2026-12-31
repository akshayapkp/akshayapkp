/* AI Usage & Balance — pure, dummy-testable logic (2026-12-31).
 *
 * Providers do NOT send remaining credit balance / quota to a normal
 * API key, so the site counts its OWN usage (aggregates only — never
 * prompt/response content, never customer data) and the UI labels it
 * honestly as "only counts use through this website". Day/month
 * buckets are Asia/Kolkata. No env reads, no DB here. */

import { AI_PROVIDER_LABEL, type AiProviderId } from "./connections-core.ts";

/** Every provider in the registry — a future provider added to
 *  AI_PROVIDER_LABEL automatically appears in the usage overview. */
export const AI_PROVIDER_IDS = Object.keys(AI_PROVIDER_LABEL) as AiProviderId[];

/** Official balance/usage page per provider. Only URLs already used
 *  in this codebase (Get-key / billing buttons) — no guessed deep
 *  links. Custom AI has no public page: the company gives details. */
export const PROVIDER_BALANCE_LINK: Record<
  AiProviderId,
  { url: string; label: string } | null
> = {
  gemini: {
    url: "https://aistudio.google.com/apikey",
    label: "See usage in Google AI Studio ↗ · Usage കാണാൻ ഇവിടെ click ചെയ്യൂ",
  },
  openai: {
    url: "https://platform.openai.com/settings/organization/billing/overview",
    label: "See balance / usage ↗ · Balance കാണാൻ ഇവിടെ click ചെയ്യൂ",
  },
  claude: {
    url: "https://platform.claude.com/settings/billing",
    label: "See balance / usage ↗ · Balance കാണാൻ ഇവിടെ click ചെയ്യൂ",
  },
  groq: {
    url: "https://console.groq.com/keys",
    label: "See usage / limits in Groq console ↗ · Limit കാണാൻ ഇവിടെ click ചെയ്യൂ",
  },
  nvidia: {
    url: "https://build.nvidia.com/settings/api-keys",
    label: "See account / limits at NVIDIA ↗ · Limit കാണാൻ ഇവിടെ click ചെയ്യൂ",
  },
  kilo: {
    url: "https://app.kilo.ai/profile",
    label: "See balance / usage ↗ · Balance കാണാൻ ഇവിടെ click ചെയ്യൂ",
  },
  custom: null,
};

export type AiErrorKind = "quota" | "rejected" | "network" | "other";

export function classifyAiError(status: number, message = ""): AiErrorKind {
  const m = message.toLowerCase();
  if (status === 0) return "network";
  if (status === 401 || status === 403) return "rejected";
  if (
    status === 429 ||
    status === 402 ||
    m.includes("quota") ||
    m.includes("rate limit") ||
    m.includes("too many requests") ||
    m.includes("insufficient_quota") ||
    m.includes("billing") ||
    m.includes("resource_exhausted") ||
    m.includes("resource exhausted")
  )
    return "quota";
  return "other";
}

export const AI_ERROR_PLAIN: Record<AiErrorKind, string> = {
  quota:
    "Limit / credit finished · Limit അല്ലെങ്കിൽ credit തീർന്നു — reset വരെ wait ചെയ്യൂ അല്ലെങ്കിൽ credit ചേർക്കൂ",
  rejected:
    "Key rejected — wrong, deleted or revoked · Key ശരിയല്ല അല്ലെങ്കിൽ delete/revoke ആയതാണ് — പുതിയ key ഉണ്ടാക്കൂ",
  network:
    "Could not reach the AI — network problem · Network പ്രശ്നം — internet check ചെയ്ത് വീണ്ടും try ചെയ്യൂ",
  other:
    "Last AI try failed · അവസാന ശ്രമം fail ആയി — Test key അമർത്തി check ചെയ്യൂ",
};

export interface TokenUsage {
  tokensIn: number;
  tokensOut: number;
  tokensTotal: number;
}

const num = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : 0;

/** Token usage from a provider response body, when it returns one.
 *  Gemini: usageMetadata; Claude: usage.input/output_tokens;
 *  OpenAI-compatible (ChatGPT/Groq/NVIDIA/Kilo/Custom + OpenAI images):
 *  usage.prompt/completion/total_tokens (images: input/output). */
export function extractTokenUsage(provider: AiProviderId, data: unknown): TokenUsage {
  const d = (data ?? {}) as Record<string, any>;
  if (provider === "gemini") {
    const u = d.usageMetadata ?? {};
    const tokensIn = num(u.promptTokenCount);
    const tokensOut = num(u.candidatesTokenCount);
    return { tokensIn, tokensOut, tokensTotal: num(u.totalTokenCount) || tokensIn + tokensOut };
  }
  const u = d.usage ?? {};
  const tokensIn = num(u.prompt_tokens) || num(u.input_tokens);
  const tokensOut = num(u.completion_tokens) || num(u.output_tokens);
  return { tokensIn, tokensOut, tokensTotal: num(u.total_tokens) || tokensIn + tokensOut };
}

export interface RateLimitSnapshot {
  remainingRequests: number | null;
  remainingTokens: number | null;
  /** ISO time the limit window resets, when the provider says. */
  resetAt: string | null;
  capturedAt: string;
}

type HeaderGetter = { get: (name: string) => string | null } | Record<string, string> | null | undefined;

function headerValue(headers: HeaderGetter, name: string): string | null {
  if (!headers) return null;
  if (typeof (headers as any).get === "function") {
    try {
      return (headers as any).get(name);
    } catch {
      return null;
    }
  }
  const rec = headers as Record<string, string>;
  return rec[name] ?? rec[name.toLowerCase()] ?? null;
}

const headerNum = (v: string | null): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

/** Parse an OpenAI-style reset duration ("6m0.5s", "1h2m", "30s",
 *  "500ms") into milliseconds. Null when unparseable. */
export function parseResetDurationMs(raw: string | null): number | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * 1000); // plain seconds
  let total = 0;
  let matched = false;
  const re = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let m: RegExpExecArray | null;
  let consumed = "";
  while ((m = re.exec(s)) !== null) {
    matched = true;
    consumed += m[0];
    const v = Number(m[1]);
    total += m[2] === "h" ? v * 3600000 : m[2] === "m" ? v * 60000 : m[2] === "s" ? v * 1000 : v;
  }
  return matched && consumed === s ? Math.round(total) : null;
}

/** Latest rate-limit snapshot from response headers, when present.
 *  Gemini sends none — returns null and the UI says so honestly. */
export function parseRateLimitHeaders(
  provider: AiProviderId,
  headers: HeaderGetter,
  now: Date = new Date(),
): RateLimitSnapshot | null {
  if (provider === "gemini" || !headers) return null;
  let remainingRequests: number | null;
  let remainingTokens: number | null;
  let resetAt: string | null = null;
  if (provider === "claude") {
    remainingRequests = headerNum(headerValue(headers, "anthropic-ratelimit-requests-remaining"));
    remainingTokens = headerNum(headerValue(headers, "anthropic-ratelimit-tokens-remaining"));
    const reset =
      headerValue(headers, "anthropic-ratelimit-requests-reset") ||
      headerValue(headers, "anthropic-ratelimit-tokens-reset");
    if (reset && !Number.isNaN(Date.parse(reset))) resetAt = new Date(reset).toISOString();
  } else {
    // OpenAI-compatible: ChatGPT, Groq, NVIDIA, Kilo, Custom.
    remainingRequests = headerNum(headerValue(headers, "x-ratelimit-remaining-requests"));
    remainingTokens = headerNum(headerValue(headers, "x-ratelimit-remaining-tokens"));
    const resetRaw =
      headerValue(headers, "x-ratelimit-reset-requests") ||
      headerValue(headers, "x-ratelimit-reset-tokens");
    const ms = parseResetDurationMs(resetRaw);
    if (ms !== null) resetAt = new Date(now.getTime() + ms).toISOString();
    if (!resetAt) {
      const retryAfter = headerValue(headers, "retry-after");
      const retryMs = parseResetDurationMs(retryAfter);
      if (retryMs !== null) resetAt = new Date(now.getTime() + retryMs).toISOString();
      else if (retryAfter && !Number.isNaN(Date.parse(retryAfter)))
        resetAt = new Date(retryAfter).toISOString();
    }
  }
  if (remainingRequests === null && remainingTokens === null && !resetAt) return null;
  return { remainingRequests, remainingTokens, resetAt, capturedAt: now.toISOString() };
}

/* ---- IST day/month buckets ---- */

const IST = "Asia/Kolkata";
const istParts = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { year: get("year"), month: get("month"), day: get("day") };
};
export const istDayKey = (date: Date): string => {
  const p = istParts(date);
  return `${p.year}-${p.month}-${p.day}`;
};
export const istMonthKey = (date: Date): string => {
  const p = istParts(date);
  return `${p.year}-${p.month}`;
};

/** Next midnight in a timezone, as a Date. Gemini's daily quota
 *  resets at midnight Pacific; Groq's daily window at 00:00 UTC. */
export function nextMidnightInZone(now: Date, timeZone: string): Date {
  // Offset of the zone at `now`, via Intl parts rendered as UTC.
  const offsetMs = (at: Date): number => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(at);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
    return asUtc - Math.floor(at.getTime() / 1000) * 1000;
  };
  const local = new Date(now.getTime() + offsetMs(now));
  const nextLocalMidnightUtc = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() + 1,
  );
  // Recompute offset at the target (DST-safe enough: iterate twice).
  let target = nextLocalMidnightUtc - offsetMs(now);
  target = nextLocalMidnightUtc - offsetMs(new Date(target));
  return new Date(target);
}

/** Next known daily reset for a provider, or null when the provider
 *  is balance-based (no daily reset to promise). */
export function nextDailyReset(provider: AiProviderId, now: Date = new Date()): Date | null {
  if (provider === "gemini") return nextMidnightInZone(now, "America/Los_Angeles");
  if (provider === "groq") return nextMidnightInZone(now, "UTC");
  // Kilo free limit is hourly/per-IP, not a daily reset — null here;
  // the UI says so honestly instead of promising a reset time.
  return null;
}

/* ---- Aggregates ---- */

export interface UsageBucket {
  requests: number;
  ok: number;
  errors: Record<AiErrorKind, number>;
  tokensIn: number;
  tokensOut: number;
  tokensTotal: number;
  tools: Record<string, number>;
  models: Record<string, number>;
  keys: Record<string, number>;
}
export const emptyBucket = (): UsageBucket => ({
  requests: 0,
  ok: 0,
  errors: { quota: 0, rejected: 0, network: 0, other: 0 },
  tokensIn: 0,
  tokensOut: 0,
  tokensTotal: 0,
  tools: {},
  models: {},
  keys: {},
});

export interface UsageLast {
  at: string;
  ok: boolean;
  errorKind: AiErrorKind | null;
  tool: string;
  model: string;
  keyHint: string | null;
}

export interface ManualBalance {
  kind: "usd" | "requests" | "tokens";
  amount: number;
  /** IST date (YYYY-MM-DD) the balance/limit was added. */
  date: string;
  /** Optional admin-entered price for USD estimates. Never invented. */
  costPer1kTokens: number | null;
  /** Site-counted totals at the moment the balance was set (or
   *  back-computed to `date` from day buckets), so the estimate is
   *  amount − usage since then. */
  baselineRequests: number;
  baselineTokens: number;
  setAt: string;
}

export interface ProviderUsage {
  days: Record<string, UsageBucket>;
  months: Record<string, UsageBucket>;
  allTime: UsageBucket;
  last: UsageLast | null;
  lastCheckedAt: string | null;
  rateLimit: RateLimitSnapshot | null;
  balance: ManualBalance | null;
  trackingSince: string | null;
}
export const emptyProviderUsage = (): ProviderUsage => ({
  days: {},
  months: {},
  allTime: emptyBucket(),
  last: null,
  lastCheckedAt: null,
  rateLimit: null,
  balance: null,
  trackingSince: null,
});

export interface AiUsageEvent {
  provider: AiProviderId;
  tool: string;
  model: string;
  keyHint: string | null;
  ok: boolean;
  errorKind: AiErrorKind | null;
  tokens: TokenUsage;
  rateLimit: RateLimitSnapshot | null;
  at: Date;
  /** Test-key press: refreshes status/snapshot; counted as a request
   *  with tool "connection-test" (NVIDIA's test really spends quota). */
  isTest?: boolean;
}

function addToBucket(bucket: UsageBucket, event: AiUsageEvent) {
  bucket.requests += 1;
  if (event.ok) bucket.ok += 1;
  else if (event.errorKind) bucket.errors[event.errorKind] += 1;
  bucket.tokensIn += event.tokens.tokensIn;
  bucket.tokensOut += event.tokens.tokensOut;
  bucket.tokensTotal += event.tokens.tokensTotal;
  const tool = (event.tool || "unknown").slice(0, 60);
  bucket.tools[tool] = (bucket.tools[tool] ?? 0) + 1;
  if (event.model) {
    const model = event.model.slice(0, 120);
    bucket.models[model] = (bucket.models[model] ?? 0) + 1;
  }
  if (event.keyHint) bucket.keys[event.keyHint] = (bucket.keys[event.keyHint] ?? 0) + 1;
}

const MAX_DAYS = 92;
const MAX_MONTHS = 14;

/** Fold one event into a provider's aggregates (pure; returns a new
 *  object). Old day/month buckets are pruned so the stored row stays
 *  small. */
export function applyUsageEvent(prev: ProviderUsage, event: AiUsageEvent): ProviderUsage {
  const next: ProviderUsage = JSON.parse(JSON.stringify(prev)) as ProviderUsage;
  const dayKey = istDayKey(event.at);
  const monthKey = istMonthKey(event.at);
  next.days[dayKey] ??= emptyBucket();
  next.months[monthKey] ??= emptyBucket();
  addToBucket(next.days[dayKey], event);
  addToBucket(next.months[monthKey], event);
  addToBucket(next.allTime, event);
  next.last = {
    at: event.at.toISOString(),
    ok: event.ok,
    errorKind: event.ok ? null : event.errorKind,
    tool: event.tool,
    model: event.model,
    keyHint: event.keyHint,
  };
  if (event.isTest) next.lastCheckedAt = event.at.toISOString();
  if (event.rateLimit) next.rateLimit = event.rateLimit;
  next.trackingSince ??= event.at.toISOString();
  const dayKeys = Object.keys(next.days).sort();
  while (dayKeys.length > MAX_DAYS) delete next.days[dayKeys.shift()!];
  const monthKeys = Object.keys(next.months).sort();
  while (monthKeys.length > MAX_MONTHS) delete next.months[monthKeys.shift()!];
  return next;
}

/** Defensive read of a stored usage config (old/tampered rows must
 *  never crash the page). */
export function parseProviderUsage(raw: unknown): ProviderUsage {
  const base = emptyProviderUsage();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, any>;
  const bucket = (v: unknown): UsageBucket => {
    const b = emptyBucket();
    if (!v || typeof v !== "object") return b;
    const o = v as Record<string, any>;
    b.requests = num(o.requests);
    b.ok = num(o.ok);
    for (const k of ["quota", "rejected", "network", "other"] as AiErrorKind[])
      b.errors[k] = num(o.errors?.[k]);
    b.tokensIn = num(o.tokensIn);
    b.tokensOut = num(o.tokensOut);
    b.tokensTotal = num(o.tokensTotal);
    for (const field of ["tools", "models", "keys"] as const) {
      if (o[field] && typeof o[field] === "object")
        for (const [k, val] of Object.entries(o[field]))
          if (typeof val === "number" && val > 0) b[field][k.slice(0, 120)] = Math.round(val);
    }
    return b;
  };
  if (r.days && typeof r.days === "object")
    for (const [k, v] of Object.entries(r.days)) if (/^\d{4}-\d{2}-\d{2}$/.test(k)) base.days[k] = bucket(v);
  if (r.months && typeof r.months === "object")
    for (const [k, v] of Object.entries(r.months)) if (/^\d{4}-\d{2}$/.test(k)) base.months[k] = bucket(v);
  base.allTime = bucket(r.allTime);
  if (r.last && typeof r.last === "object" && typeof r.last.at === "string")
    base.last = {
      at: r.last.at,
      ok: r.last.ok === true,
      errorKind: ["quota", "rejected", "network", "other"].includes(r.last.errorKind)
        ? r.last.errorKind
        : null,
      tool: String(r.last.tool ?? ""),
      model: String(r.last.model ?? ""),
      keyHint: typeof r.last.keyHint === "string" ? r.last.keyHint : null,
    };
  base.lastCheckedAt = typeof r.lastCheckedAt === "string" ? r.lastCheckedAt : null;
  if (r.rateLimit && typeof r.rateLimit === "object")
    base.rateLimit = {
      remainingRequests: headerNum(r.rateLimit.remainingRequests ?? null),
      remainingTokens: headerNum(r.rateLimit.remainingTokens ?? null),
      resetAt: typeof r.rateLimit.resetAt === "string" ? r.rateLimit.resetAt : null,
      capturedAt: String(r.rateLimit.capturedAt ?? ""),
    };
  base.balance = parseManualBalance(r.balance);
  base.trackingSince = typeof r.trackingSince === "string" ? r.trackingSince : null;
  return base;
}

export function parseManualBalance(raw: unknown): ManualBalance | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, any>;
  if (!["usd", "requests", "tokens"].includes(r.kind)) return null;
  if (typeof r.amount !== "number" || !Number.isFinite(r.amount) || r.amount <= 0) return null;
  if (typeof r.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return null;
  return {
    kind: r.kind,
    amount: r.amount,
    date: r.date,
    costPer1kTokens:
      typeof r.costPer1kTokens === "number" && r.costPer1kTokens > 0 ? r.costPer1kTokens : null,
    baselineRequests: num(r.baselineRequests),
    baselineTokens: num(r.baselineTokens),
    setAt: typeof r.setAt === "string" ? r.setAt : "",
  };
}

/** Baseline for a balance added on `date` (IST): all-time totals
 *  minus the day buckets from that date onward, so usage since the
 *  balance was added is what gets subtracted. */
export function balanceBaseline(
  usage: ProviderUsage,
  date: string,
): { baselineRequests: number; baselineTokens: number } {
  let sinceRequests = 0;
  let sinceTokens = 0;
  for (const [day, bucket] of Object.entries(usage.days)) {
    if (day >= date) {
      sinceRequests += bucket.requests;
      sinceTokens += bucket.tokensTotal;
    }
  }
  return {
    baselineRequests: Math.max(0, usage.allTime.requests - sinceRequests),
    baselineTokens: Math.max(0, usage.allTime.tokensTotal - sinceTokens),
  };
}

export interface BalanceEstimate {
  kind: ManualBalance["kind"];
  amount: number;
  date: string;
  usedRequests: number;
  usedTokens: number;
  /** Remaining in the balance's own unit; null for USD without an
   *  admin-entered cost (we never invent prices). */
  remaining: number | null;
  spentUsd: number | null;
}

export function estimateRemaining(usage: ProviderUsage): BalanceEstimate | null {
  const b = usage.balance;
  if (!b) return null;
  const usedRequests = Math.max(0, usage.allTime.requests - b.baselineRequests);
  const usedTokens = Math.max(0, usage.allTime.tokensTotal - b.baselineTokens);
  let remaining: number | null = null;
  let spentUsd: number | null = null;
  if (b.kind === "requests") remaining = b.amount - usedRequests;
  else if (b.kind === "tokens") remaining = b.amount - usedTokens;
  else if (b.costPer1kTokens) {
    spentUsd = (usedTokens / 1000) * b.costPer1kTokens;
    remaining = b.amount - spentUsd;
  }
  return { kind: b.kind, amount: b.amount, date: b.date, usedRequests, usedTokens, remaining, spentUsd };
}

export type UsageStatus =
  | "working"
  | "limit"
  | "key-problem"
  | "failed"
  | "not-tested"
  | "no-key";

export function deriveUsageStatus(input: {
  connected: boolean;
  usage: ProviderUsage;
}): UsageStatus {
  if (!input.connected) return "no-key";
  const last = input.usage.last;
  if (!last) return "not-tested";
  if (last.ok) return "working";
  if (last.errorKind === "quota") return "limit";
  if (last.errorKind === "rejected") return "key-problem";
  return "failed";
}

export interface ProviderUsageSummary {
  provider: AiProviderId;
  label: string;
  status: UsageStatus;
  today: { requests: number; ok: number; tokensTotal: number };
  month: { requests: number; ok: number; tokensTotal: number };
  lastUsedAt: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  rateLimit: RateLimitSnapshot | null;
  nextResetAt: string | null;
  balance: (BalanceEstimate & { costPer1kTokens: number | null }) | null;
  balanceLink: { url: string; label: string } | null;
  trackingSince: string | null;
}

/** Summary for EVERY registry provider (auto-appear guard). */
export function buildUsageSummaries(
  usageByProvider: Partial<Record<AiProviderId, ProviderUsage>>,
  connectedByProvider: Partial<Record<AiProviderId, boolean>>,
  now: Date = new Date(),
): ProviderUsageSummary[] {
  const todayKey = istDayKey(now);
  const monthKey = istMonthKey(now);
  return AI_PROVIDER_IDS.map((provider) => {
    const usage = usageByProvider[provider] ?? emptyProviderUsage();
    const today = usage.days[todayKey] ?? emptyBucket();
    const month = usage.months[monthKey] ?? emptyBucket();
    const estimate = estimateRemaining(usage);
    const reset = nextDailyReset(provider, now);
    return {
      provider,
      label: AI_PROVIDER_LABEL[provider],
      status: deriveUsageStatus({
        connected: connectedByProvider[provider] === true,
        usage,
      }),
      today: { requests: today.requests, ok: today.ok, tokensTotal: today.tokensTotal },
      month: { requests: month.requests, ok: month.ok, tokensTotal: month.tokensTotal },
      lastUsedAt: usage.last?.at ?? null,
      lastCheckedAt: usage.lastCheckedAt,
      lastError:
        usage.last && !usage.last.ok && usage.last.errorKind
          ? AI_ERROR_PLAIN[usage.last.errorKind]
          : null,
      rateLimit: usage.rateLimit,
      nextResetAt: reset ? reset.toISOString() : null,
      balance: estimate
        ? { ...estimate, costPer1kTokens: usage.balance?.costPer1kTokens ?? null }
        : null,
      balanceLink: PROVIDER_BALANCE_LINK[provider],
      trackingSince: usage.trackingSince,
    };
  });
}
