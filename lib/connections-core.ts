/* Connections core — pure, dummy-testable logic for Settings →
 * Connections (2026-12-30). No env reads, no DB, no real keys here:
 * callers pass values in. Secrets are encrypted with AES-256-GCM
 * under a key derived (HMAC) from a server-only secret; the stored
 * form is "v1.<iv>.<tag>.<ciphertext>" (base64url). A full key is
 * never returned to a browser — only maskApiKey()'s last-4 hint. */

import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

export type AiProviderId = "gemini" | "openai" | "claude";

export const AI_PROVIDER_LABEL: Record<AiProviderId, string> = {
  gemini: "Gemini",
  openai: "ChatGPT (OpenAI)",
  claude: "Claude (Anthropic)",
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
  if (key.length < 20 || key.length > 300) return null;
  if (/\s/.test(key)) return null;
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
  if (input.preference === "openai" && openai) return openai;
  if (input.preference === "claude" && claude) return claude;
  return gemini ?? openai ?? claude;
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
}>;

/** Test a key against the provider's model-list endpoint. The key is
 *  sent only in the auth header; the result never contains it.
 *  fetchFn is injectable so tests use a mock — no real calls. */
export async function testAiConnection(
  provider: AiProviderId,
  apiKey: string,
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<{ ok: boolean; status: number; message: string }> {
  const label = AI_PROVIDER_LABEL[provider];
  try {
    const response =
      provider === "gemini"
        ? await fetchFn("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
            method: "GET",
            headers: { "x-goog-api-key": apiKey },
            cache: "no-store",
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
    if (response.ok)
      return { ok: true, status: response.status, message: label + " connection is working." };
    if (response.status === 401 || response.status === 403)
      return {
        ok: false,
        status: response.status,
        message: label + " rejected this key. Check the key belongs to an account with API access.",
      };
    if (response.status === 429)
      return {
        ok: false,
        status: 429,
        message: label + " limit/quota reached for this key. Wait for reset or use another account's key.",
      };
    return {
      ok: false,
      status: response.status,
      message: label + " test failed (HTTP " + response.status + "). Try again.",
    };
  } catch {
    return { ok: false, status: 0, message: label + " could not be reached. Check internet and try again." };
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
};

export function resolveToolAi(input: {
  toolMode?: string | null;
  toolProvider?: string | null;
  toolKey?: string | null;
  main: ResolvedAiKey | null;
}): ToolAiResolution | null {
  if (
    input.toolMode === "own" &&
    input.toolKey &&
    (input.toolProvider === "gemini" || input.toolProvider === "openai" || input.toolProvider === "claude")
  )
    return { provider: input.toolProvider, apiKey: input.toolKey, source: "tool" };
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
