import "server-only";

/* AI Usage & Balance — server side (2026-12-31).
 *
 * Aggregates live in the EXISTING site_connections table, one row
 * per provider: id "usage:<provider>", config = ProviderUsage.
 * No new migration. Only counts are stored — never prompt/response
 * content, never customer data, never a full key (masked hint only).
 *
 * Tracking must never break or noticeably slow an AI call: callers
 * fire-and-forget recordAiUsage(), and every failure here is
 * swallowed. If the migration has not run yet, tracking simply
 * does nothing and tools keep working exactly as before. */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AiProviderId } from "@/lib/connections-core";
import { maskApiKey } from "@/lib/connections-core";
import {
  applyUsageEvent,
  balanceBaseline,
  buildUsageSummaries,
  parseProviderUsage,
  type AiUsageEvent,
  type ManualBalance,
  type ProviderUsage,
  type ProviderUsageSummary,
} from "@/lib/ai-usage-core";
import type { StoredConnection } from "@/lib/connections-server";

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

export const usageRowId = (provider: AiProviderId) => "usage:" + provider;

/** Read one provider's aggregates (empty when not tracked yet). */
export async function loadProviderUsage(
  provider: AiProviderId,
): Promise<ProviderUsage> {
  const client = db();
  if (!client) return parseProviderUsage(null);
  try {
    const { data, error } = await client
      .from("site_connections")
      .select("config")
      .eq("id", usageRowId(provider))
      .maybeSingle();
    if (error) return parseProviderUsage(null);
    return parseProviderUsage(data?.config);
  } catch {
    return parseProviderUsage(null);
  }
}

/** Record one AI call's aggregates. Fire-and-forget from callers;
 *  never throws. Read-modify-write of one small row — under heavy
 *  parallel calls a count could rarely be lost, which is acceptable
 *  for an estimate and never affects the AI answer itself. */
export async function recordAiUsage(event: AiUsageEvent): Promise<void> {
  try {
    const client = db();
    if (!client) return;
    const current = await loadProviderUsage(event.provider);
    const next = applyUsageEvent(current, event);
    await client.from("site_connections").upsert(
      {
        id: usageRowId(event.provider),
        secret_ciphertext: null,
        masked_hint: null,
        config: next as unknown as Record<string, unknown>,
        updated_by: "ai-usage-tracker",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
  } catch {
    /* tracking must never break an AI call */
  }
}

/** Convenience for call sites: build the event from a resolved key
 *  (masked hint only) and record without awaiting. */
export function trackAiCall(input: Omit<AiUsageEvent, "keyHint" | "at"> & { apiKey?: string | null }): void {
  const { apiKey, ...event } = input;
  void recordAiUsage({
    ...event,
    keyHint: apiKey ? maskApiKey(apiKey) : null,
    at: new Date(),
  }).catch(() => undefined);
}

/** Usage summaries for the Connections page, from rows already
 *  loaded by the status payload (no extra query). */
export function usageSummariesFromRows(
  rows: Map<string, StoredConnection> | null,
  connectedByProvider: Partial<Record<AiProviderId, boolean>>,
  now: Date = new Date(),
): ProviderUsageSummary[] {
  const byProvider: Partial<Record<AiProviderId, ProviderUsage>> = {};
  if (rows) {
    for (const [id, row] of rows) {
      if (id.startsWith("usage:"))
        byProvider[id.slice("usage:".length) as AiProviderId] = parseProviderUsage(row.config);
    }
  }
  return buildUsageSummaries(byProvider, connectedByProvider, now);
}

/** Save/clear the admin-entered manual balance or limit for one
 *  provider, preserving the tracked aggregates in the same row. */
export async function saveManualBalance(
  provider: AiProviderId,
  input: {
    kind: ManualBalance["kind"];
    amount: number;
    date: string;
    costPer1kTokens: number | null;
  } | null,
  actor: string,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const client = db();
  if (!client)
    return { ok: false, status: 503, message: "Settings database is not configured." };
  try {
    const current = await loadProviderUsage(provider);
    const next: ProviderUsage = {
      ...current,
      balance: input
        ? {
            ...input,
            ...balanceBaseline(current, input.date),
            setAt: new Date().toISOString(),
          }
        : null,
    };
    const { error } = await client.from("site_connections").upsert(
      {
        id: usageRowId(provider),
        secret_ciphertext: null,
        masked_hint: null,
        config: next as unknown as Record<string, unknown>,
        updated_by: actor,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
    if (error)
      return {
        ok: false,
        status: 503,
        message:
          "Could not save. If the site_connections migration has not run yet (Jan 1 manual step), save again after it.",
      };
    return { ok: true };
  } catch {
    return { ok: false, status: 500, message: "Could not save. Try again." };
  }
}
