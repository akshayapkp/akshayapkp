import "server-only";

/* Settings → Connections server side (2026-12-30).
 *
 * One place that resolves every external-connection secret:
 *   stored key (Settings, encrypted in site_connections)
 *   → server key (env) fallback, so removing a stored key or not
 *     having run the migration yet never breaks a tool.
 *
 * Encryption secret: CONNECTIONS_ENCRYPTION_SECRET if set, else the
 * existing RESUME_SESSION_SECRET (already required server-side for
 * sessions + Drive tokens). If neither is set (>=32 chars), saving
 * a key is refused with a setup-needed state — never plaintext.
 *
 * Full keys never leave this module except to the provider call
 * itself: status helpers return masked last-4 hints only, and
 * nothing here logs a key value. */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import { aiConnectionFeatures } from "@/lib/site-features";
import { randomUUID } from "node:crypto";
import {
  cleanKeyName,
  decryptConnectionSecret,
  encryptConnectionSecret,
  isPrivateIpAddress,
  maskApiKey,
  parseSavedKeyRowId,
  savedKeyRowId,
  NVIDIA_DEFAULT_MODEL,
  KILO_DEFAULT_MODEL,
  resolveGeminiKey,
  resolveTextAi,
  resolveToolAi,
  validateCustomAiConfig,
  type CustomAiConfig,
  type ToolAiResolution,
  type AiProviderId,
  type ResolvedAiKey,
} from "@/lib/connections-core";
import { lookup } from "node:dns/promises";

export async function requireConnectionsAdmin() {
  const session = await getResumeSession();
  if (!session || session.role.toLowerCase() !== "admin") return null;
  return session;
}

export function connectionsEncryptionSecret(): string | null {
  const dedicated = process.env.CONNECTIONS_ENCRYPTION_SECRET;
  if (dedicated && dedicated.length >= 32) return dedicated;
  const session = process.env.RESUME_SESSION_SECRET;
  if (session && session.length >= 32) return session;
  return null;
}

function db(): SupabaseClient | null {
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

export interface StoredConnection {
  id: string;
  secret_ciphertext: string | null;
  masked_hint: string | null;
  config: Record<string, unknown>;
  updated_by: string | null;
  updated_at: string | null;
}

/** All stored rows, or null when storage is not ready (no DB config
 *  or migration not run yet). Callers fall back to env keys. */
export async function loadStoredConnections(): Promise<
  Map<string, StoredConnection> | null
> {
  const client = db();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from("site_connections")
      .select("id,secret_ciphertext,masked_hint,config,updated_by,updated_at");
    if (error) return null;
    const map = new Map<string, StoredConnection>();
    for (const row of data ?? []) {
      map.set(row.id, {
        ...row,
        config:
          row.config && typeof row.config === "object" && !Array.isArray(row.config)
            ? (row.config as Record<string, unknown>)
            : {},
      });
    }
    return map;
  } catch {
    return null;
  }
}

function decryptedKey(
  rows: Map<string, StoredConnection> | null,
  id: string,
): string | null {
  const ciphertext = rows?.get(id)?.secret_ciphertext;
  if (!ciphertext) return null;
  const secret = connectionsEncryptionSecret();
  if (!secret) return null;
  try {
    return decryptConnectionSecret(ciphertext, secret);
  } catch {
    // Wrong/rotated encryption secret: fall back to the server key
    // rather than breaking every AI tool. Admin re-saves the key in
    // Settings → Connections to repair.
    console.error("Connections: stored " + id + " key could not be decrypted; using server key.");
    return null;
  }
}


/* ---- Multiple named keys (2026-12-30) ---- */
export interface SavedKeyMeta {
  id: string; // "legacy" = old single saved key row; else uuid
  name: string;
  maskedHint: string | null;
  active: boolean;
  custom: CustomAiConfig | null;
  updatedAt: string | null;
}
function decryptRow(row: StoredConnection | undefined): string | null {
  if (!row?.secret_ciphertext) return null;
  const secret = connectionsEncryptionSecret();
  if (!secret) return null;
  try { return decryptConnectionSecret(row.secret_ciphertext, secret); }
  catch { console.error("Connections: a saved key could not be decrypted; falling back."); return null; }
}
export function activeKeyIdOf(rows: Map<string, StoredConnection> | null, provider: AiProviderId): string | null {
  const v = rows?.get(provider)?.config?.activeKeyId;
  return typeof v === "string" && v ? v : null;
}
export function savedKeysMeta(rows: Map<string, StoredConnection> | null, provider: AiProviderId): SavedKeyMeta[] {
  if (!rows) return [];
  const activeId = activeKeyIdOf(rows, provider);
  const out: SavedKeyMeta[] = [];
  const legacy = rows.get(provider);
  if (legacy?.secret_ciphertext)
    out.push({ id: "legacy", name: cleanKeyName(legacy.config?.keyName, "Saved key"), maskedHint: legacy.masked_hint,
      active: !activeId, custom: provider === "custom" ? storedCustomConfig(rows) : null, updatedAt: legacy.updated_at });
  for (const row of rows.values()) {
    const parsed = parseSavedKeyRowId(row.id);
    if (!parsed || parsed.provider !== provider || !row.secret_ciphertext) continue;
    out.push({ id: parsed.keyId, name: cleanKeyName(row.config?.name, "Saved key"), maskedHint: row.masked_hint,
      active: activeId === parsed.keyId,
      custom: provider === "custom" ? validateCustomAiConfig(row.config?.custom) : null,
      updatedAt: row.updated_at });
  }
  return out;
}
/** The provider's currently-active stored key: named active key if
 *  selected, else the old single saved key (unchanged behaviour). */
export function providerStoredKey(rows: Map<string, StoredConnection> | null, provider: AiProviderId): string | null {
  const activeId = activeKeyIdOf(rows, provider);
  if (activeId) {
    const key = decryptRow(rows?.get(savedKeyRowId(provider, activeId)));
    if (key) return key;
  }
  return decryptedKey(rows, provider);
}
export function activeCustomConfig(rows: Map<string, StoredConnection> | null): CustomAiConfig | null {
  const activeId = activeKeyIdOf(rows, "custom");
  if (activeId) {
    const cfg = validateCustomAiConfig(rows?.get(savedKeyRowId("custom", activeId))?.config?.custom);
    if (cfg) return cfg;
  }
  return storedCustomConfig(rows);
}
export function savedKeyById(rows: Map<string, StoredConnection> | null, provider: AiProviderId, keyId: string):
  { apiKey: string; name: string; custom: CustomAiConfig | null } | null {
  if (keyId === "legacy") {
    const key = decryptedKey(rows, provider);
    return key ? { apiKey: key, name: cleanKeyName(rows?.get(provider)?.config?.keyName, "Saved key"),
      custom: provider === "custom" ? storedCustomConfig(rows) : null } : null;
  }
  const row = rows?.get(savedKeyRowId(provider, keyId));
  const key = decryptRow(row);
  if (!key || !row) return null;
  return { apiKey: key, name: cleanKeyName(row.config?.name, "Saved key"),
    custom: provider === "custom" ? validateCustomAiConfig(row.config?.custom) : null };
}

const envKey = (name: string) => {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : null;
};

/** Stored Custom AI config (name/base URL/model), validated again on
 *  read so a tampered/old row can never point at an internal host. */
export function storedCustomConfig(
  rows: Map<string, StoredConnection> | null,
  rowId = "custom",
): CustomAiConfig | null {
  return validateCustomAiConfig(rows?.get(rowId)?.config?.custom);
}

/** SSRF guard for Custom AI: the hostname must resolve only to
 *  public addresses. Checked right before every custom call/test;
 *  redirects are also refused at fetch time. */
export async function assertPublicCustomHost(
  config: CustomAiConfig,
): Promise<{ ok: true } | { ok: false; message: string }> {
  let host: string;
  try {
    host = new URL(config.baseUrl).hostname;
  } catch {
    return { ok: false, message: "Custom AI base URL is invalid." };
  }
  try {
    const addresses = await lookup(host, { all: true });
    if (!addresses.length || addresses.some((a) => isPrivateIpAddress(a.address)))
      return {
        ok: false,
        message: "Custom AI address points to a private/internal host and was blocked.",
      };
    return { ok: true };
  } catch {
    return { ok: false, message: "Custom AI address could not be found. Check the base URL." };
  }
}

/** Key for text AI tools, honouring the provider choice in Settings. */
export async function resolveTextAiKey(): Promise<ResolvedAiKey | null> {
  const rows = await loadStoredConnections();
  return resolveTextAi({
    preference:
      typeof rows?.get("preferences")?.config?.textAiProvider === "string"
        ? (rows.get("preferences")!.config.textAiProvider as string)
        : null,
    geminiStored: providerStoredKey(rows, "gemini"),
    geminiServer: envKey("GEMINI_API_KEY"),
    openaiStored: providerStoredKey(rows, "openai"),
    openaiServer: envKey("OPENAI_API_KEY"),
    claudeStored: providerStoredKey(rows, "claude"),
    claudeServer: envKey("ANTHROPIC_API_KEY"),
    groqStored: providerStoredKey(rows, "groq"),
    groqServer: envKey("GROQ_API_KEY"),
    nvidiaStored: providerStoredKey(rows, "nvidia"), // testing-only: never main
    kiloStored: providerStoredKey(rows, "kilo"), // testing-only: never main
    customStored: providerStoredKey(rows, "custom"),
    customConfig: activeCustomConfig(rows),
  });
}

/** Gemini key for AI Poster (text + image stay on Gemini). */
export async function resolveGeminiApiKey(): Promise<ResolvedAiKey | null> {
  const rows = await loadStoredConnections();
  return resolveGeminiKey({
    stored: providerStoredKey(rows, "gemini"),
    server: envKey("GEMINI_API_KEY"),
  });
}

/** Current key for one provider (stored -> server), for Test. */
export async function resolveAiProviderKey(
  provider: AiProviderId,
  keyId?: string | null,
): Promise<ResolvedAiKey | null> {
  const rows = await loadStoredConnections();
  if (keyId) {
    const saved = savedKeyById(rows, provider, keyId);
    return saved ? { provider, apiKey: saved.apiKey, source: "stored",
      ...(provider === "custom" && saved.custom ? { custom: saved.custom } : {}) } : null;
  }
  const stored = providerStoredKey(rows, provider);
  if (stored)
    return {
      provider,
      apiKey: stored,
      source: "stored",
      ...(provider === "custom"
        ? { custom: activeCustomConfig(rows) ?? undefined }
        : {}),
    };
  const envName = providerEnvName(provider);
  const server = envName ? envKey(envName) : null;
  return server ? { provider, apiKey: server, source: "server" } : null;
}

export function providerEnvName(provider: AiProviderId): string {
  return provider === "gemini"
    ? "GEMINI_API_KEY"
    : provider === "claude"
      ? "ANTHROPIC_API_KEY"
      : provider === "groq"
        ? "GROQ_API_KEY"
        : provider === "custom" || provider === "nvidia" || provider === "kilo"
          ? "" // Custom + NVIDIA/Kilo (testing) live only in Settings; no env fallback
          : "OPENAI_API_KEY";
}

export async function groqTextModel(): Promise<string> {
  const rows = await loadStoredConnections();
  const stored = rows?.get("groq")?.config?.model;
  if (typeof stored === "string" && stored.trim()) return stored.trim().slice(0, 120);
  return envKey("GROQ_MODEL")?.slice(0, 120) || "openai/gpt-oss-120b";
}

export async function nvidiaTextModel(): Promise<string> {
  const rows = await loadStoredConnections();
  const stored = rows?.get("nvidia")?.config?.model;
  if (typeof stored === "string" && stored.trim()) return stored.trim().slice(0, 120);
  return envKey("NVIDIA_MODEL")?.slice(0, 120) || NVIDIA_DEFAULT_MODEL;
}

export async function kiloTextModel(): Promise<string> {
  const rows = await loadStoredConnections();
  const stored = rows?.get("kilo")?.config?.model;
  if (typeof stored === "string" && stored.trim()) return stored.trim().slice(0, 120);
  return KILO_DEFAULT_MODEL;
}

export function geminiTextModel(): string {
  return envKey("GEMINI_MODEL")?.slice(0, 100) || "gemini-3.5-flash-lite";
}

export async function openaiTextModel(): Promise<string> {
  const rows = await loadStoredConnections();
  const stored = rows?.get("openai")?.config?.model;
  if (typeof stored === "string" && stored.trim()) return stored.trim().slice(0, 100);
  return envKey("OPENAI_MODEL")?.slice(0, 100) || "gpt-4o-mini";
}

export async function claudeTextModel(): Promise<string> {
  const rows = await loadStoredConnections();
  const stored = rows?.get("claude")?.config?.model;
  if (typeof stored === "string" && stored.trim()) return stored.trim().slice(0, 100);
  return envKey("ANTHROPIC_MODEL")?.slice(0, 100) || "claude-haiku-5-5";
}

/** Legacy Drive (Application Forms / staff reports) allowed email:
 *  admin-set value in Settings wins, env is the fallback. */
export async function getAllowedDriveEmail(): Promise<string | null> {
  const rows = await loadStoredConnections();
  const stored = rows?.get("drive_legacy")?.config?.allowedEmail;
  if (typeof stored === "string" && stored.trim())
    return stored.trim().toLowerCase();
  return envKey("GOOGLE_DRIVE_ALLOWED_EMAIL")?.toLowerCase() ?? null;
}

async function audit(
  client: SupabaseClient,
  connectionId: string,
  action: string,
  actor: string,
  details: Record<string, unknown> = {},
) {
  try {
    await client.from("site_connection_audit").insert({
      connection_id: connectionId,
      action,
      actor,
      details,
    });
  } catch {
    /* audit must never block the change itself */
  }
}

export type SaveResult =
  | { ok: true; maskedHint: string }
  | { ok: false; status: number; message: string };

export async function saveConnectionKey(
  provider: AiProviderId,
  apiKey: string,
  actor: string,
): Promise<SaveResult> {
  const secret = connectionsEncryptionSecret();
  if (!secret)
    return {
      ok: false,
      status: 503,
      message:
        "Setup needed: set CONNECTIONS_ENCRYPTION_SECRET (or RESUME_SESSION_SECRET) in Vercel before saving keys. Keys are never stored unencrypted.",
    };
  const client = db();
  if (!client)
    return { ok: false, status: 503, message: "Settings database is not configured." };
  const maskedHint = maskApiKey(apiKey);
  const existing = await loadStoredConnections();
  if (existing === null)
    return {
      ok: false,
      status: 503,
      message:
        "Setup needed: run the site_connections migration in Supabase first (Jan 1 manual step), then save the key again.",
    };
  const config = { ...(existing.get(provider)?.config ?? {}) };
  const { error } = await client.from("site_connections").upsert(
    {
      id: provider,
      secret_ciphertext: encryptConnectionSecret(apiKey, secret),
      masked_hint: maskedHint,
      config,
      updated_by: actor,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
  if (error)
    return { ok: false, status: 500, message: "Could not save the key. Try again." };
  await audit(client, provider, "key_saved", actor, { maskedHint });
  return { ok: true, maskedHint };
}

/** Save main Custom AI: config (name/base URL/model, non-secret)
 *  plus optionally a new key. Blank key keeps the stored key. */
export async function saveCustomConnection(
  config: CustomAiConfig,
  apiKey: string | null,
  actor: string,
): Promise<SaveResult> {
  const client = db();
  if (!client)
    return { ok: false, status: 503, message: "Settings database is not configured." };
  const existing = await loadStoredConnections();
  if (existing === null)
    return {
      ok: false,
      status: 503,
      message:
        "Setup needed: run the site_connections migration in Supabase first (Jan 1 manual step), then save again.",
    };
  const row = existing.get("custom");
  if (!apiKey && !row?.secret_ciphertext)
    return { ok: false, status: 400, message: "Paste the Custom AI API key first." };
  let ciphertext = row?.secret_ciphertext ?? null;
  let maskedHint = row?.masked_hint ?? "";
  if (apiKey) {
    const secret = connectionsEncryptionSecret();
    if (!secret)
      return {
        ok: false,
        status: 503,
        message:
          "Setup needed: set CONNECTIONS_ENCRYPTION_SECRET (or RESUME_SESSION_SECRET) in Vercel before saving keys. Keys are never stored unencrypted.",
      };
    ciphertext = encryptConnectionSecret(apiKey, secret);
    maskedHint = maskApiKey(apiKey);
  }
  const { error } = await client.from("site_connections").upsert(
    {
      id: "custom",
      secret_ciphertext: ciphertext,
      masked_hint: maskedHint || null,
      config: { ...(row?.config ?? {}), custom: config },
      updated_by: actor,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
  if (error)
    return { ok: false, status: 500, message: "Could not save Custom AI. Try again." };
  await audit(client, "custom", "custom_saved", actor, {
    name: config.name,
    baseUrl: config.baseUrl,
    model: config.model,
    maskedHint,
  });
  return { ok: true, maskedHint };
}

export async function removeConnectionKey(
  provider: AiProviderId,
  actor: string,
): Promise<SaveResult> {
  const client = db();
  if (!client)
    return { ok: false, status: 503, message: "Settings database is not configured." };
  const existing = await loadStoredConnections();
  if (existing === null)
    return { ok: false, status: 503, message: "Connections storage is not set up yet." };
  const config = { ...(existing.get(provider)?.config ?? {}) };
  const { error } = await client.from("site_connections").upsert(
    {
      id: provider,
      secret_ciphertext: null,
      masked_hint: null,
      config,
      updated_by: actor,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
  if (error)
    return { ok: false, status: 500, message: "Could not remove the key. Try again." };
  await audit(client, provider, "key_removed", actor);
  return { ok: true, maskedHint: "" };
}

/** Non-secret config (provider choice, OpenAI model, Drive allowed
 *  email). Merges into the row's config, keeping any stored key. */
export async function saveConnectionConfig(
  id: string,
  patch: Record<string, unknown>,
  actor: string,
  action: string,
): Promise<SaveResult> {
  const client = db();
  if (!client)
    return { ok: false, status: 503, message: "Settings database is not configured." };
  const existing = await loadStoredConnections();
  if (existing === null)
    return {
      ok: false,
      status: 503,
      message:
        "Setup needed: run the site_connections migration in Supabase first (Jan 1 manual step).",
    };
  const row = existing.get(id);
  const { error } = await client.from("site_connections").upsert(
    {
      id,
      secret_ciphertext: row?.secret_ciphertext ?? null,
      masked_hint: row?.masked_hint ?? null,
      config: { ...(row?.config ?? {}), ...patch },
      updated_by: actor,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
  if (error)
    return { ok: false, status: 500, message: "Could not save. Try again." };
  await audit(client, id, action, actor, patch);
  return { ok: true, maskedHint: row?.masked_hint ?? "" };
}

export interface AiConnectionStatus {
  connected: boolean;
  source: "stored" | "server" | "none";
  maskedHint: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
  keys: SavedKeyMeta[];
  activeKeyName: string | null;
}

export function aiStatus(
  rows: Map<string, StoredConnection> | null,
  provider: AiProviderId,
): AiConnectionStatus {
  const row = rows?.get(provider);
  const keys = savedKeysMeta(rows, provider);
  const active = keys.find((k) => k.active) ?? null;
  if (active)
    return {
      connected: true,
      source: "stored",
      maskedHint: active.maskedHint,
      updatedBy: row?.updated_by ?? null,
      updatedAt: active.updatedAt,
      keys,
      activeKeyName: active.name,
    };
  const envName = providerEnvName(provider);
  const server = envName ? envKey(envName) : null;
  if (server)
    return {
      connected: true,
      source: "server",
      maskedHint: maskApiKey(server),
      updatedBy: null,
      updatedAt: null,
      keys,
      activeKeyName: null,
    };
  return { connected: false, source: "none", maskedHint: null, updatedBy: null, updatedAt: null, keys, activeKeyName: null };
}

/* ---- Per-tool AI connections ---------------------------------------
 * Each AI part (registry aiConnections) may carry its OWN provider +
 * key in row id "ai:<toolId>" (config {mode, provider}). Default is
 * mode "main": the tool uses the main connection above. Saving an
 * own key switches only that tool; removing it returns to main. */

export function isRegisteredAiTool(toolId: string): boolean {
  return aiConnectionFeatures().some((ai) => ai.toolId === toolId);
}

function toolRow(rows: Map<string, StoredConnection> | null, toolId: string) {
  return rows?.get("ai:" + toolId);
}

function decryptedToolKey(
  rows: Map<string, StoredConnection> | null,
  toolId: string,
): string | null {
  const ciphertext = toolRow(rows, toolId)?.secret_ciphertext;
  if (!ciphertext) return null;
  const secret = connectionsEncryptionSecret();
  if (!secret) return null;
  try {
    return decryptConnectionSecret(ciphertext, secret);
  } catch {
    console.error("Connections: stored key for " + toolId + " could not be decrypted; using main key.");
    return null;
  }
}

/** Effective provider+key for one AI tool. Text tools fall back to
 *  the main text-AI choice; the poster image falls back to main
 *  Gemini (image), unless its own row says ChatGPT. */
export async function resolveToolAiKey(
  toolId: string,
): Promise<ToolAiResolution | null> {
  const rows = await loadStoredConnections();
  const row = toolRow(rows, toolId);
  const kind = aiConnectionFeatures().find((ai) => ai.toolId === toolId)?.kind;
  const main =
    kind === "image"
      ? resolveGeminiKey({
          stored: providerStoredKey(rows, "gemini"),
          server: envKey("GEMINI_API_KEY"),
        })
      : resolveTextAi({
          preference:
            typeof rows?.get("preferences")?.config?.textAiProvider === "string"
              ? (rows.get("preferences")!.config.textAiProvider as string)
              : null,
          geminiStored: providerStoredKey(rows, "gemini"),
          geminiServer: envKey("GEMINI_API_KEY"),
          openaiStored: providerStoredKey(rows, "openai"),
          openaiServer: envKey("OPENAI_API_KEY"),
          claudeStored: providerStoredKey(rows, "claude"),
          claudeServer: envKey("ANTHROPIC_API_KEY"),
          groqStored: providerStoredKey(rows, "groq"),
          groqServer: envKey("GROQ_API_KEY"),
          nvidiaStored: providerStoredKey(rows, "nvidia"),
          kiloStored: providerStoredKey(rows, "kilo"),
          customStored: providerStoredKey(rows, "custom"),
          customConfig: activeCustomConfig(rows),
        });
  // Only Gemini/ChatGPT can draw the poster picture: an image tool
  // never resolves to Claude/Groq/NVIDIA/Kilo/Custom, even if an old saved row
  // says so — main Gemini is used.
  if (
    kind === "image" &&
    row?.config?.provider !== undefined &&
    row.config.provider !== "gemini" &&
    row.config.provider !== "openai"
  )
    return main;
  // Kilo keyless: free models need no key (official anonymous access).
  if (kind !== "image" && row?.config?.mode === "saved" && row.config.provider === "kilo" && row.config.keyId === "keyless")
    return { provider: "kilo", apiKey: "", source: "tool" };
  if (row?.config?.mode === "saved" && typeof row.config.keyId === "string" &&
      ["gemini","openai","claude","groq","nvidia","kilo","custom"].includes(String(row.config.provider))) {
    const provider = row.config.provider as AiProviderId;
    const saved = savedKeyById(rows, provider, row.config.keyId);
    if (saved && (provider !== "custom" || saved.custom))
      return { provider, apiKey: saved.apiKey, source: "tool",
        ...(provider === "custom" ? { custom: saved.custom! } : {}) };
    return main; // saved key removed: fall back to main, never break
  }
  return resolveToolAi({
    toolMode: typeof row?.config?.mode === "string" ? row.config.mode : null,
    toolProvider:
      typeof row?.config?.provider === "string" ? row.config.provider : null,
    toolKey: decryptedToolKey(rows, toolId),
    toolCustom: storedCustomConfig(rows, "ai:" + toolId),
    main,
  });
}

export async function saveToolConnectionKey(
  toolId: string,
  provider: AiProviderId,
  apiKey: string,
  actor: string,
  custom?: CustomAiConfig | null,
): Promise<SaveResult> {
  if (!isRegisteredAiTool(toolId))
    return { ok: false, status: 400, message: "Unknown AI tool." };
  const kind = aiConnectionFeatures().find((ai) => ai.toolId === toolId)?.kind;
  if (kind === "image" && provider !== "gemini" && provider !== "openai")
    return {
      ok: false,
      status: 400,
      message:
        "This AI cannot draw pictures. Poster picture stays on Gemini or ChatGPT.",
    };
  if (provider === "custom" && !custom)
    return {
      ok: false,
      status: 400,
      message: "Fill Custom AI name, base URL (https) and model name first.",
    };
  const secret = connectionsEncryptionSecret();
  if (!secret)
    return {
      ok: false,
      status: 503,
      message:
        "Setup needed: set CONNECTIONS_ENCRYPTION_SECRET (or RESUME_SESSION_SECRET) in Vercel before saving keys. Keys are never stored unencrypted.",
    };
  const client = db();
  if (!client)
    return { ok: false, status: 503, message: "Settings database is not configured." };
  if ((await loadStoredConnections()) === null)
    return {
      ok: false,
      status: 503,
      message:
        "Setup needed: run the site_connections migration in Supabase first (Jan 1 manual step), then save the key again.",
    };
  const maskedHint = maskApiKey(apiKey);
  const { error } = await client.from("site_connections").upsert(
    {
      id: "ai:" + toolId,
      secret_ciphertext: encryptConnectionSecret(apiKey, secret),
      masked_hint: maskedHint,
      config: {
        mode: "own",
        provider,
        ...(provider === "custom" ? { custom } : {}),
      },
      updated_by: actor,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
  if (error)
    return { ok: false, status: 500, message: "Could not save the key. Try again." };
  await audit(client, "ai:" + toolId, "tool_key_saved", actor, {
    provider,
    maskedHint,
    ...(provider === "custom" && custom
      ? { name: custom.name, baseUrl: custom.baseUrl, model: custom.model }
      : {}),
  });
  return { ok: true, maskedHint };
}

/** Back to "Use main key": own key deleted, mode main. */
export async function removeToolConnectionKey(
  toolId: string,
  actor: string,
): Promise<SaveResult> {
  if (!isRegisteredAiTool(toolId))
    return { ok: false, status: 400, message: "Unknown AI tool." };
  const client = db();
  if (!client)
    return { ok: false, status: 503, message: "Settings database is not configured." };
  if ((await loadStoredConnections()) === null)
    return { ok: false, status: 503, message: "Connections storage is not set up yet." };
  const { error } = await client.from("site_connections").upsert(
    {
      id: "ai:" + toolId,
      secret_ciphertext: null,
      masked_hint: null,
      config: { mode: "main" },
      updated_by: actor,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );
  if (error)
    return { ok: false, status: 500, message: "Could not remove the key. Try again." };
  await audit(client, "ai:" + toolId, "tool_key_removed_use_main", actor);
  return { ok: true, maskedHint: "" };
}

export interface ToolAiStatus {
  toolId: string;
  label: string;
  kind: "text" | "image";
  help: string;
  mode: "main" | "own" | "saved";
  keyId: string | null;
  keyName: string | null;
  provider: AiProviderId | null;
  maskedHint: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
  /** What will actually be used right now, in plain terms. */
  effective: { provider: AiProviderId; source: string } | null;
  /** Non-secret Custom AI details when this tool's own AI is Custom. */
  custom: CustomAiConfig | null;
}

export async function toolAiStatuses(
  rows: Map<string, StoredConnection> | null,
): Promise<ToolAiStatus[]> {
  const out: ToolAiStatus[] = [];
  for (const ai of aiConnectionFeatures()) {
    const row = toolRow(rows, ai.toolId);
    const savedMode = row?.config?.mode === "saved" && typeof row?.config?.keyId === "string";
    const keylessKilo = savedMode && row?.config?.provider === "kilo" && row?.config?.keyId === "keyless";
    const savedMeta = savedMode && !keylessKilo && ["gemini","openai","claude","groq","nvidia","kilo","custom"].includes(String(row?.config?.provider))
      ? savedKeysMeta(rows, row!.config.provider as AiProviderId).find((k) => k.id === row!.config.keyId) ?? null : null;
    const own = (row?.config?.mode === "own" && !!row?.secret_ciphertext) || !!savedMeta || keylessKilo;
    const effective = await resolveToolAiKey(ai.toolId);
    out.push({
      toolId: ai.toolId,
      label: ai.label,
      kind: ai.kind,
      help: ai.help,
      mode: savedMeta || keylessKilo ? "saved" : own ? "own" : "main",
      keyId: keylessKilo ? "keyless" : savedMeta ? savedMeta.id : null,
      keyName: keylessKilo ? "No key — free (key venda)" : savedMeta ? savedMeta.name : null,
      provider:
        own &&
        ["gemini", "openai", "claude", "groq", "nvidia", "kilo", "custom"].includes(
          String(row?.config?.provider),
        )
          ? (row!.config.provider as AiProviderId)
          : null,
      custom: savedMeta ? savedMeta.custom : own ? storedCustomConfig(rows, "ai:" + ai.toolId) : null,
      maskedHint: savedMeta ? savedMeta.maskedHint : own ? row?.masked_hint ?? null : null,
      updatedBy: own ? row?.updated_by ?? null : null,
      updatedAt: own ? row?.updated_at ?? null : null,
      effective: effective
        ? { provider: effective.provider, source: effective.source }
        : null,
    });
  }
  return out;
}

/* ---- Named key CRUD ---- */
async function readyDb(): Promise<{ client: SupabaseClient; rows: Map<string, StoredConnection> } | { error: SaveResult }> {
  const client = db();
  if (!client) return { error: { ok: false, status: 503, message: "Settings database is not configured." } };
  const rows = await loadStoredConnections();
  if (rows === null) return { error: { ok: false, status: 503, message: "Setup needed: run the site_connections migration in Supabase first, then try again." } };
  return { client, rows };
}
export async function saveNamedConnectionKey(provider: AiProviderId, name: string, apiKey: string,
  actor: string, custom?: CustomAiConfig | null, makeActive = true): Promise<SaveResult & { keyId?: string }> {
  const secret = connectionsEncryptionSecret();
  if (!secret) return { ok: false, status: 503, message: "Setup needed: set CONNECTIONS_ENCRYPTION_SECRET in Vercel before saving keys. Keys are never stored unencrypted." };
  if (provider === "custom" && !custom) return { ok: false, status: 400, message: "Fill Custom AI name, base URL (https) and model name first." };
  const ready = await readyDb(); if ("error" in ready) return ready.error;
  const keyId = randomUUID();
  const maskedHint = maskApiKey(apiKey);
  const { error } = await ready.client.from("site_connections").upsert({
    id: savedKeyRowId(provider, keyId),
    secret_ciphertext: encryptConnectionSecret(apiKey, secret),
    masked_hint: maskedHint,
    config: { name: cleanKeyName(name, "Saved key"), provider, ...(provider === "custom" ? { custom } : {}) },
    updated_by: actor, updated_at: new Date().toISOString(),
  }, { onConflict: "id" });
  if (error) return { ok: false, status: 500, message: "Could not save the key. Try again." };
  if (makeActive) await setActiveConnectionKey(provider, keyId, actor);
  await audit(ready.client, savedKeyRowId(provider, keyId), "named_key_saved", actor, { name: cleanKeyName(name, "Saved key"), maskedHint });
  return { ok: true, maskedHint, keyId };
}
export async function setActiveConnectionKey(provider: AiProviderId, keyId: string | null, actor: string): Promise<SaveResult> {
  const ready = await readyDb(); if ("error" in ready) return ready.error;
  if (keyId && keyId !== "legacy" && !savedKeyById(ready.rows, provider, keyId))
    return { ok: false, status: 400, message: "That saved key was not found. Refresh and try again." };
  const row = ready.rows.get(provider);
  const config = { ...(row?.config ?? {}) };
  if (keyId && keyId !== "legacy") config.activeKeyId = keyId; else delete config.activeKeyId;
  const { error } = await ready.client.from("site_connections").upsert({
    id: provider, secret_ciphertext: row?.secret_ciphertext ?? null, masked_hint: row?.masked_hint ?? null,
    config, updated_by: actor, updated_at: new Date().toISOString(),
  }, { onConflict: "id" });
  if (error) return { ok: false, status: 500, message: "Could not switch key. Try again." };
  await audit(ready.client, provider, "active_key_changed", actor, { keyId: keyId ?? "legacy/server" });
  return { ok: true, maskedHint: "" };
}
export async function renameConnectionKey(provider: AiProviderId, keyId: string, name: string, actor: string): Promise<SaveResult> {
  const ready = await readyDb(); if ("error" in ready) return ready.error;
  const rowId = keyId === "legacy" ? provider : savedKeyRowId(provider, keyId);
  const row = ready.rows.get(rowId);
  if (!row?.secret_ciphertext) return { ok: false, status: 400, message: "That saved key was not found." };
  const config = { ...row.config, ...(keyId === "legacy" ? { keyName: cleanKeyName(name, "Saved key") } : { name: cleanKeyName(name, "Saved key") }) };
  const { error } = await ready.client.from("site_connections").upsert({
    id: rowId, secret_ciphertext: row.secret_ciphertext, masked_hint: row.masked_hint,
    config, updated_by: actor, updated_at: new Date().toISOString(),
  }, { onConflict: "id" });
  if (error) return { ok: false, status: 500, message: "Could not rename. Try again." };
  await audit(ready.client, rowId, "key_renamed", actor, { name: cleanKeyName(name, "Saved key") });
  return { ok: true, maskedHint: row.masked_hint ?? "" };
}
export async function removeNamedConnectionKey(provider: AiProviderId, keyId: string, actor: string): Promise<SaveResult> {
  if (keyId === "legacy") {
    const removed = await removeConnectionKey(provider, actor);
    if (removed.ok) await setActiveConnectionKey(provider, activeKeyIdOf(await loadStoredConnections(), provider), actor);
    return removed;
  }
  const ready = await readyDb(); if ("error" in ready) return ready.error;
  const { error } = await ready.client.from("site_connections").delete().eq("id", savedKeyRowId(provider, keyId));
  if (error) return { ok: false, status: 500, message: "Could not remove the key. Try again." };
  if (activeKeyIdOf(ready.rows, provider) === keyId) await setActiveConnectionKey(provider, null, actor);
  await audit(ready.client, savedKeyRowId(provider, keyId), "named_key_removed", actor);
  return { ok: true, maskedHint: "" };
}
/** Give a tool a SAVED named key — no re-pasting. */
export async function saveToolSavedKey(toolId: string, provider: AiProviderId, keyId: string, actor: string): Promise<SaveResult> {
  if (!isRegisteredAiTool(toolId)) return { ok: false, status: 400, message: "Unknown AI tool." };
  const kind = aiConnectionFeatures().find((ai) => ai.toolId === toolId)?.kind;
  if (kind === "image" && provider !== "gemini" && provider !== "openai")
    return { ok: false, status: 400, message: "This AI cannot draw pictures. Poster picture stays on Gemini or ChatGPT." };
  const ready = await readyDb(); if ("error" in ready) return ready.error;
  if (provider === "kilo" && keyId === "keyless") {
    const { error } = await ready.client.from("site_connections").upsert({
      id: "ai:" + toolId, secret_ciphertext: null, masked_hint: null,
      config: { mode: "saved", provider, keyId: "keyless" },
      updated_by: actor, updated_at: new Date().toISOString(),
    }, { onConflict: "id" });
    if (error) return { ok: false, status: 500, message: "Could not save. Try again." };
    await audit(ready.client, "ai:" + toolId, "tool_kilo_keyless_selected", actor, { provider });
    return { ok: true, maskedHint: "" };
  }
  const saved = savedKeyById(ready.rows, provider, keyId);
  if (!saved) return { ok: false, status: 400, message: "That saved key was not found. Add it above first." };
  if (provider === "custom" && !saved.custom) return { ok: false, status: 400, message: "That Custom AI key has no base URL/model saved." };
  const { error } = await ready.client.from("site_connections").upsert({
    id: "ai:" + toolId, secret_ciphertext: null, masked_hint: null,
    config: { mode: "saved", provider, keyId },
    updated_by: actor, updated_at: new Date().toISOString(),
  }, { onConflict: "id" });
  if (error) return { ok: false, status: 500, message: "Could not save. Try again." };
  await audit(ready.client, "ai:" + toolId, "tool_saved_key_selected", actor, { provider, keyName: saved.name });
  return { ok: true, maskedHint: maskApiKey(saved.apiKey) };
}
