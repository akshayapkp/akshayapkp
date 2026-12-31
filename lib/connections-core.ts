/* Connections core — pure, dummy-testable logic for Settings →
 * Connections (2026-12-30). No env reads, no DB, no real keys here:
 * callers pass values in. Secrets are encrypted with AES-256-GCM
 * under a key derived (HMAC) from a server-only secret; the stored
 * form is "v1.<iv>.<tag>.<ciphertext>" (base64url). A full key is
 * never returned to a browser — only maskApiKey()'s last-4 hint. */

import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

export type AiProviderId = "gemini" | "openai" | "claude" | "groq" | "nvidia" | "kilo" | "custom";

/** NVIDIA NIM (testing only): fixed OpenAI-compatible endpoint.
 *  Free trial for evaluation — never the main/default AI. */
export const NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
export const NVIDIA_DEFAULT_MODEL = "meta/llama-3.3-70b-instruct";

/** Kilo Gateway (testing only): fixed OpenAI-compatible endpoint.
 *  Free models (:free ids + kilo-auto/free) work keyless/anonymous
 *  per official docs; an optional account key may also be saved.
 *  Never the main/default AI. */
export const KILO_BASE_URL = "https://ai-gateway.kilo.ai/api/v1";
export const KILO_DEFAULT_MODEL = "kilo-auto/free";

/** Admin-defined OpenAI-compatible provider (e.g. a company-given
 *  endpoint). Non-secret: safe to show in Settings status. */
export interface CustomAiConfig {
  name: string;
  baseUrl: string;
  model: string;
}

export const AI_PROVIDER_LABEL: Record<AiProviderId, string> = {
  gemini: "Gemini",
  openai: "ChatGPT (OpenAI)",
  claude: "Claude (Anthropic)",
  groq: "Groq",
  nvidia: "NVIDIA (Testing)",
  kilo: "Kilo (Testing)",
  custom: "Custom AI",
};

/** Where each connection is used, shown on its Settings card. */
export const GEMINI_USED_IN = [
  "Resume Builder AI summary & skills",
  "Application Writer",
  "Translator AI actions",
  "Staff AI Chatbot",
  "AI Poster (text + image)",
];
export const OPENAI_USED_IN = [
  "Text tools when ChatGPT is chosen as main AI",
  "Any single tool set to ChatGPT below (incl. AI Poster picture)",
];
export const CLAUDE_USED_IN = [
  "Text tools when Claude is chosen as main AI",
  "Any single text tool set to Claude below (poster picture cannot use Claude)",
];
export const GROQ_USED_IN = [
  "Free backup / fast text AI when Groq is chosen as main AI",
  "Any single text tool set to Groq below (poster picture cannot use Groq)",
];
export const NVIDIA_USED_IN = [
  "Testing only — give it to ONE text tool below after Test passes",
  "Never the main AI (Gemini stays main); poster picture cannot use NVIDIA",
];
export const KILO_USED_IN = [
  "Testing only — free models, key vendaathe test cheyyaam (no key needed)",
  "Never the main AI (Gemini stays main); poster picture cannot use Kilo",
];
export const CUSTOM_USED_IN = [
  "Text tools when Custom AI is chosen as main AI",
  "Any single text tool set to Custom AI below (poster picture cannot use it)",
];
export const DRIVE_MAIN_USED_IN = [
  "Print Station customer uploads",
  "Resume Builder Drive Templates",
];
export const DRIVE_LEGACY_USED_IN = [
  "Application Forms Library upload / delete / print",
  "Monthly staff report backup upload",
];

/** Loose format check only — the real proof is Test connection.
 *  Gemini keys have had several prefixes over time (AIza…, AQ.…),
 *  so never hard-require one prefix. */
export function validateApiKeyFormat(provider: AiProviderId, raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const key = raw.trim();
  if (key.length > 300) return null;
  if (/\s/.test(key)) return null;
  if (provider === "custom") {
    // Unknown provider: accept any plausible secret token.
    if (key.length < 8) return null;
    if (!/^[A-Za-z0-9._~+\/=:-]+$/.test(key)) return null;
    return key;
  }
  if (key.length < 20) return null;
  if (provider === "nvidia") {
    if (!key.startsWith("nvapi-")) return null;
    if (!/^[A-Za-z0-9._-]+$/.test(key)) return null;
    return key;
  }
  if (provider === "kilo") {
    // Optional account key: kilo_pat_… / kilo_bot_… / legacy JWT.
    if (!/^[A-Za-z0-9._-]+$/.test(key)) return null;
    return key;
  }
  if (provider === "groq") {
    if (!key.startsWith("gsk_")) return null;
    if (!/^[A-Za-z0-9._-]+$/.test(key)) return null;
    return key;
  }
  if (provider === "claude") {
    if (!key.startsWith("sk-ant-")) return null;
    if (!/^[A-Za-z0-9._-]+$/.test(key)) return null;
    return key;
  }
  if (provider === "openai") {
    if (!key.startsWith("sk-")) return null;
    if (!/^[A-Za-z0-9._-]+$/.test(key)) return null;
    return key;
  }
  if (!/^[A-Za-z0-9._-]+$/.test(key)) return null;
  return key;
}

export function maskApiKey(key: string): string {
  const clean = String(key || "").trim();
  return clean.length >= 4 ? "••••" + clean.slice(-4) : "••••";
}


/** True for loopback / private / link-local / reserved IPs (v4+v6).
 *  Used to keep a Custom AI base URL from reaching internal hosts. */
export function isPrivateIpAddress(raw: string): boolean {
  const ip = String(raw || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (ip.includes(":")) {
    if (ip === "::1" || ip === "::") return true;
    if (ip.startsWith("fe8") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) return true; // fe80::/10
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // fc00::/7
    if (ip.startsWith("::ffff:")) return isPrivateIpAddress(ip.slice(7));
    return false;
  }
  const parts = ip.split(".");
  if (parts.length !== 4 || parts.some((x) => !/^\d{1,3}$/.test(x) || Number(x) > 255))
    return true; // not a clean IPv4 literal: treat as unsafe
  const [a, b] = parts.map(Number);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

const BLOCKED_HOST_SUFFIXES = [".local", ".internal", ".lan", ".home", ".intranet", ".corp"];

/** Validate an admin-entered Custom AI config. HTTPS public host
 *  only: no credentials/query/fragment, no localhost/internal
 *  names, no private IP literals. Returns null when invalid.
 *  (Server also DNS-checks the host before calling it.) */
export function validateCustomAiConfig(raw: unknown): CustomAiConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const name = typeof (raw as any).name === "string" ? (raw as any).name.trim().slice(0, 60) : "";
  const model = typeof (raw as any).model === "string" ? (raw as any).model.trim().slice(0, 120) : "";
  const baseRaw = typeof (raw as any).baseUrl === "string" ? (raw as any).baseUrl.trim() : "";
  if (!name || !model || !baseRaw) return null;
  if (!/^[A-Za-z0-9._\-/:]+$/.test(model)) return null;
  let url: URL;
  try { url = new URL(baseRaw); } catch { return null; }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password || url.search || url.hash) return null;
  const host = url.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost")) return null;
  if (BLOCKED_HOST_SUFFIXES.some((sfx) => host.endsWith(sfx))) return null;
  const isIpLiteral = /^[\d.]+$/.test(host) || host.includes(":");
  if (isIpLiteral) {
    if (isPrivateIpAddress(host)) return null;
  } else {
    // Public FQDN only: labels + an alphabetic TLD, no bare intranet name.
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return null;
    if (!/\.[a-z]{2,}$/.test(host)) return null;
  }
  const path = url.pathname.replace(/\/+$/, "");
  return { name, model, baseUrl: "https://" + url.host + path };
}

/** OpenAI-compatible endpoint for a custom base URL. Accepts a base
 *  like https://api.example.com, .../v1, or a full .../chat/completions. */
export function customAiEndpoint(baseUrl: string, kind: "chat" | "models"): string {
  const base = baseUrl.replace(/\/+$/, "");
  if (kind === "chat") {
    if (base.endsWith("/chat/completions")) return base;
    return base + (base.endsWith("/v1") ? "/chat/completions" : "/v1/chat/completions");
  }
  if (base.endsWith("/chat/completions")) return base.slice(0, -"/chat/completions".length) + "/models";
  return base + (base.endsWith("/v1") ? "/models" : "/v1/models");
}

function derivedKey(secret: string): Buffer {
  return createHmac("sha256", secret)
    .update("akshaya-site-connections-v1")
    .digest();
}

export function encryptConnectionSecret(plain: string, secret: string): string {
  if (!secret || secret.length < 32) throw new Error("Encryption secret is not configured.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derivedKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptConnectionSecret(stored: string, secret: string): string {
  if (!secret || secret.length < 32) throw new Error("Encryption secret is not configured.");
  const [version, iv, tag, ciphertext] = String(stored || "").split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext)
    throw new Error("Stored connection secret is invalid.");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    derivedKey(secret),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export type ResolvedAiKey = {
  provider: AiProviderId;
  apiKey: string;
  /** stored = saved in Settings → Connections; server = env default. */
  source: "stored" | "server";
  /** Present only when provider is "custom". */
  custom?: CustomAiConfig;
};

/** Text-AI provider resolution. Stored Settings key beats the server
 *  (env) key for the same provider. Preference "openai" only takes
 *  effect when an OpenAI key actually exists; otherwise Gemini is
 *  used so tools never break because of a stale preference. */
export function resolveTextAi(input: {
  preference?: string | null;
  geminiStored?: string | null;
  geminiServer?: string | null;
  openaiStored?: string | null;
  openaiServer?: string | null;
  claudeStored?: string | null;
  claudeServer?: string | null;
  groqStored?: string | null;
  groqServer?: string | null;
  /** Accepted for completeness but NEVER resolved here: NVIDIA is
   *  testing-only, per-tool only, never main/default/fallback. */
  nvidiaStored?: string | null;
  /** Accepted for completeness but NEVER resolved here: Kilo is
   *  testing-only, per-tool only, never main/default/fallback. */
  kiloStored?: string | null;
  customStored?: string | null;
  customConfig?: CustomAiConfig | null;
}): ResolvedAiKey | null {
  const gemini = input.geminiStored
    ? { provider: "gemini" as const, apiKey: input.geminiStored, source: "stored" as const }
    : input.geminiServer
      ? { provider: "gemini" as const, apiKey: input.geminiServer, source: "server" as const }
      : null;
  const openai = input.openaiStored
    ? { provider: "openai" as const, apiKey: input.openaiStored, source: "stored" as const }
    : input.openaiServer
      ? { provider: "openai" as const, apiKey: input.openaiServer, source: "server" as const }
      : null;
  const claude = input.claudeStored
    ? { provider: "claude" as const, apiKey: input.claudeStored, source: "stored" as const }
    : input.claudeServer
      ? { provider: "claude" as const, apiKey: input.claudeServer, source: "server" as const }
      : null;
  const groq = input.groqStored
    ? { provider: "groq" as const, apiKey: input.groqStored, source: "stored" as const }
    : input.groqServer
      ? { provider: "groq" as const, apiKey: input.groqServer, source: "server" as const }
      : null;
  const custom =
    input.customStored && input.customConfig
      ? {
          provider: "custom" as const,
          apiKey: input.customStored,
          source: "stored" as const,
          custom: input.customConfig,
        }
      : null;
  if (input.preference === "openai" && openai) return openai;
  if (input.preference === "claude" && claude) return claude;
  if (input.preference === "groq" && groq) return groq;
  if (input.preference === "custom" && custom) return custom;
  return gemini ?? openai ?? claude ?? groq ?? custom;
}

/** Gemini-only resolution (AI Poster text + image). */
export function resolveGeminiKey(input: {
  stored?: string | null;
  server?: string | null;
}): ResolvedAiKey | null {
  if (input.stored) return { provider: "gemini", apiKey: input.stored, source: "stored" };
  if (input.server) return { provider: "gemini", apiKey: input.server, source: "server" };
  return null;
}

type FetchLike = (url: string, init?: Record<string, unknown>) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  headers?: { get: (name: string) => string | null };
}>;

/** Rate-limit headers worth keeping from a test response (plain
 *  record so callers can parse with ai-usage-core). */
const RATE_LIMIT_HEADER_NAMES = [
  "x-ratelimit-remaining-requests", "x-ratelimit-remaining-tokens",
  "x-ratelimit-reset-requests", "x-ratelimit-reset-tokens", "retry-after",
  "anthropic-ratelimit-requests-remaining", "anthropic-ratelimit-tokens-remaining",
  "anthropic-ratelimit-requests-reset", "anthropic-ratelimit-tokens-reset",
];
function rateLimitHeaderRecord(response: { headers?: { get: (n: string) => string | null } }) {
  const out: Record<string, string> = {};
  for (const name of RATE_LIMIT_HEADER_NAMES) {
    try {
      const v = response.headers?.get(name);
      if (v) out[name] = v;
    } catch { /* ignore */ }
  }
  return out;
}

/** Test a key against the provider's model-list endpoint. The key is
 *  sent only in the auth header; the result never contains it.
 *  fetchFn is injectable so tests use a mock — no real calls. */
export type AiTestReason = "ok" | "rejected" | "quota" | "model" | "network" | "other";
export async function testAiConnection(
  provider: AiProviderId,
  apiKey: string,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
  custom?: CustomAiConfig | null,
  options?: { model?: string },
): Promise<{ ok: boolean; status: number; message: string; reason: AiTestReason;
  rateLimitHeaders: Record<string, string>; usageData: unknown }> {
  const label = provider === "custom" && custom?.name ? custom.name : AI_PROVIDER_LABEL[provider];
  if (provider === "custom" && !custom)
    return { ok: false, status: 0, reason: "other", rateLimitHeaders: {}, usageData: null, message: "Custom AI details (name, base URL, model) are missing. Fill them first. · Custom AI വിവരങ്ങൾ ആദ്യം fill ചെയ്യൂ." };
  try {
    const response =
      provider === "gemini"
        ? await fetchFn("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
            method: "GET",
            headers: { "x-goog-api-key": apiKey },
            cache: "no-store",
            signal: AbortSignal.timeout(20000),
          })
        : provider === "nvidia"
          ? await fetchFn(NVIDIA_BASE_URL + "/chat/completions", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
              body: JSON.stringify({
                model: options?.model?.trim() || NVIDIA_DEFAULT_MODEL,
                messages: [{ role: "user", content: "Reply with OK" }],
                max_tokens: 5,
                temperature: 0,
              }),
              cache: "no-store",
              redirect: "error",
              signal: AbortSignal.timeout(20000),
            })
        : provider === "kilo"
          ? await fetchFn(KILO_BASE_URL + "/chat/completions", {
              method: "POST",
              headers: { "Content-Type": "application/json",
                ...(apiKey ? { Authorization: "Bearer " + apiKey } : {}) },
              body: JSON.stringify({
                model: options?.model?.trim() || KILO_DEFAULT_MODEL,
                messages: [{ role: "user", content: "Reply with OK" }],
                max_tokens: 5,
                temperature: 0,
              }),
              cache: "no-store",
              redirect: "error",
              signal: AbortSignal.timeout(20000),
            })
        : provider === "groq"
          ? await fetchFn("https://api.groq.com/openai/v1/models", {
              method: "GET",
              headers: { Authorization: "Bearer " + apiKey },
              cache: "no-store",
              redirect: "error",
              signal: AbortSignal.timeout(20000),
            })
          : provider === "custom"
            ? await fetchFn(customAiEndpoint(custom!.baseUrl, "models"), {
                method: "GET",
                headers: { Authorization: "Bearer " + apiKey },
                cache: "no-store",
                redirect: "error",
                signal: AbortSignal.timeout(20000),
              })
            : provider === "claude"
          ? await fetchFn("https://api.anthropic.com/v1/models", {
              method: "GET",
              headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
              cache: "no-store",
              signal: AbortSignal.timeout(20000),
            })
          : await fetchFn("https://api.openai.com/v1/models", {
              method: "GET",
              headers: { Authorization: "Bearer " + apiKey },
              cache: "no-store",
              signal: AbortSignal.timeout(20000),
            });
    const rateLimitHeaders = rateLimitHeaderRecord(response);
    if (response.ok) {
      // NVIDIA's test is a real chat call — keep its usage body so
      // token counts can be tracked; other tests are model lists.
      let usageData: unknown = null;
      if (provider === "nvidia" || provider === "kilo") { try { usageData = await response.json(); } catch { /* ignore */ } }
      return { ok: true, status: response.status, reason: "ok", rateLimitHeaders, usageData, message: label + " connection is working. · Key work ചെയ്യുന്നുണ്ട് ✅" };
    }
    // Read provider error text only to classify (model vs quota);
    // never echo it back raw — plain Malayalam reason instead.
    let detail = "";
    try { detail = JSON.stringify(await response.json()).toLowerCase(); } catch { /* ignore */ }
    if (response.status === 401 || response.status === 403)
      return { ok: false, status: response.status, reason: "rejected", rateLimitHeaders, usageData: null,
        message: provider === "kilo"
          ? "Kilo rejected this key — remove it and test keyless (free models need no key), or paste a fresh key from app.kilo.ai/profile. · Key ശരിയല്ല. Key remove ചെയ്ത് key vendaathe test ചെയ്യൂ, അല്ലെങ്കിൽ പുതിയ key paste ചെയ്യൂ."
          : label + " rejected this key — it may be wrong, deleted/revoked, or the account has no API access. · ഈ key ശരിയല്ല അല്ലെങ്കിൽ delete/revoke ആയതാണ്. പുതിയ key ഉണ്ടാക്കി paste ചെയ്യൂ." };
    if (response.status === 429 || response.status === 402 || detail.includes("quota") || detail.includes("rate limit") || detail.includes("too many requests") || detail.includes("insufficient_quota") || detail.includes("billing"))
      return { ok: false, status: response.status, reason: "quota", rateLimitHeaders, usageData: null,
        message: provider === "kilo"
          ? "Kilo free limit reached for now (free models are limited per hour). Wait a little and Test again, or try another free model. · Kilo free limit ഇപ്പോൾ തീർന്നു — കുറച്ച് wait ചെയ്ത് വീണ്ടും Test ചെയ്യൂ."
          : label + " credit/quota finished for this key. Add credits, wait for the free limit to reset, or use another account's key. · ഈ key-യുടെ credit/limit തീർന്നു. Credit ചേർക്കൂ, അല്ലെങ്കിൽ മറ്റൊരു account-ന്റെ key select ചെയ്യൂ." };
    if (response.status === 404 || (response.status === 400 && detail.includes("model")) || detail.includes("model not found") || detail.includes("unknown model"))
      return { ok: false, status: response.status, reason: "model", rateLimitHeaders, usageData: null,
        message: label + " model is not available for this account/key. Check the model name" + (provider === "nvidia" ? " — copy the exact model ID from build.nvidia.com" : provider === "kilo" ? " — copy an exact free model ID (ending :free, or kilo-auto/free) from kilo.ai/models" : "") + " or use another key/model. · ഈ account-ന് ഈ model കിട്ടില്ല. Model name check ചെയ്യൂ അല്ലെങ്കിൽ വേറെ key/model ഉപയോഗിക്കൂ." };
    return { ok: false, status: response.status, reason: "other", rateLimitHeaders, usageData: null,
      message: label + " test did not pass. Try again; if it keeps failing, make a new key. · Test pass ആയില്ല. വീണ്ടും try ചെയ്യൂ; എന്നിട്ടും ആയില്ലെങ്കിൽ പുതിയ key ഉണ്ടാക്കൂ." };
  } catch {
    return { ok: false, status: 0, reason: "network", rateLimitHeaders: {}, usageData: null,
      message: label + " could not be reached — internet/network problem. Check connection and try again. · Internet/network പ്രശ്നം — connection check ചെയ്ത് വീണ്ടും try ചെയ്യൂ." };
  }
}

/** Google account-picker URL for the main Drive connection. The
 *  existing auth route already sets prompt=consent select_account;
 *  this is the path the Connections card links to. */
export const DRIVE_MAIN_CHANGE_ACCOUNT_PATH = "/api/print-station/drive/auth";
export const DRIVE_LEGACY_CHANGE_ACCOUNT_PATH =
  "/api/google-drive/auth?returnTo=/dashboard/settings/connections";

/** Per-tool resolution: a tool's OWN key (when admin set one for
 *  that tool) wins; otherwise the main connection is used exactly
 *  as resolveTextAi / resolveGeminiKey decide. `source` tells the
 *  UI plainly what is in effect. */
export type ToolAiResolution = {
  provider: AiProviderId;
  apiKey: string;
  source: "tool" | "stored" | "server";
  custom?: CustomAiConfig;
};

export function resolveToolAi(input: {
  toolMode?: string | null;
  toolProvider?: string | null;
  toolKey?: string | null;
  toolCustom?: CustomAiConfig | null;
  main: ResolvedAiKey | null;
}): ToolAiResolution | null {
  const providers: AiProviderId[] = ["gemini", "openai", "claude", "groq", "nvidia", "kilo", "custom"];
  // Kilo free models work keyless: explicit keyless mode, this tool only.
  if (input.toolMode === "keyless" && input.toolProvider === "kilo")
    return { provider: "kilo", apiKey: "", source: "tool" };
  if (
    input.toolMode === "own" &&
    input.toolKey &&
    providers.includes(input.toolProvider as AiProviderId) &&
    (input.toolProvider !== "custom" || input.toolCustom)
  )
    return {
      provider: input.toolProvider as AiProviderId,
      apiKey: input.toolKey,
      source: "tool",
      ...(input.toolProvider === "custom" ? { custom: input.toolCustom! } : {}),
    };
  return input.main;
}

/** ChatGPT image size for a poster aspect (gpt-image sizes). */
export function openAiImageSize(aspect: string): string {
  return aspect === "1:1" ? "1024x1024" : "1024x1536";
}

/** Extract base64 image from an OpenAI images reply. */
export function parseOpenAiImage(data: unknown): string | null {
  const b64 = (data as { data?: Array<{ b64_json?: unknown }> })?.data?.[0]?.b64_json;
  return typeof b64 === "string" && b64 ? b64 : null;
}

/* ---- Multiple named keys per provider (2026-12-30) ----------------
 * Extra keys live in site_connections rows "key:<provider>:<id>"
 * (config {name, provider, custom?}); the provider row config
 * {activeKeyId} picks which one is main. No activeKeyId = the old
 * single saved key / server key, exactly as before. */
export function cleanKeyName(raw: unknown, fallback: string): string {
  const name = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ").slice(0, 80) : "";
  return name || fallback;
}
export function savedKeyRowId(provider: AiProviderId, keyId: string): string {
  return "key:" + provider + ":" + keyId;
}
export function parseSavedKeyRowId(id: string): { provider: AiProviderId; keyId: string } | null {
  const m = /^key:(gemini|openai|claude|groq|nvidia|kilo|custom):([A-Za-z0-9-]{6,64})$/.exec(id);
  return m ? { provider: m[1] as AiProviderId, keyId: m[2] } : null;
}
