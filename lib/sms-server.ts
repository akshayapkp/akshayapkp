import "server-only";

/* SMS Notifications server side (2027-01-01).
 *
 * Storage reuses the Connections mechanism: the Fast2SMS API key
 * is AES-256-GCM encrypted (lib/connections-core) in the existing
 * site_connections table, row "sms_fast2sms"; settings live in
 * row "sms_settings" config. Only a masked last-4 hint ever
 * reaches a browser. Sent log goes to the sms_log table
 * (migration 20270101_sms_notifications.sql — run manually with
 * Irfan before real use; until then sends are blocked with a
 * plain Malayalam setup message, and nothing is lost).
 *
 * Master switch default OFF: no real SMS can leave this module
 * until admin saves key + DLT details and switches it ON.
 * Mock sends never call Fast2SMS. */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getResumeSession } from "@/lib/resume-auth";
import {
  decryptConnectionSecret,
  encryptConnectionSecret,
  maskApiKey,
} from "@/lib/connections-core";
import { connectionsEncryptionSecret } from "@/lib/connections-server";
import { canAccessTool, type PermissionItem } from "@/lib/feature-permissions";
import {
  SMS_BLOCK_MESSAGE,
  applyStaffSmsSettings,
  cleanRecipients,
  estimateSmsCost,
  fillSmsTemplate,
  normalizeSmsSettings,
  smsParts,
  smsSendBlock,
  validateFast2SmsKey,
  type RecipientInput,
  type SmsSettings,
  type SmsTemplateType,
} from "@/lib/sms-core";

export const SMS_FEATURE_NAME = "SMS Notifications";
const KEY_ROW = "sms_fast2sms";
const SETTINGS_ROW = "sms_settings";

function db(): SupabaseClient | null {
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

export interface SmsSession {
  name: string;
  role: string;
  isAdmin: boolean;
}

/** Signed-in staff with SMS Notifications permission (admin always). */
export async function requireSmsStaff(): Promise<SmsSession | null> {
  const session = await getResumeSession();
  if (!session) return null;
  const role = String(session.role || "");
  const isAdmin = role.toLowerCase() === "admin";
  if (!isAdmin) {
    const client = db();
    let permissions: PermissionItem[] = [];
    if (client) {
      const { data } = await client
        .from("feature_permissions")
        .select("permissions")
        .eq("id", 1)
        .maybeSingle();
      if (Array.isArray(data?.permissions)) permissions = data.permissions;
    }
    if (!canAccessTool(permissions, SMS_FEATURE_NAME, role)) return null;
  }
  return { name: String(session.username || "Staff"), role, isAdmin };
}

export async function requireSmsAdmin(): Promise<SmsSession | null> {
  const session = await getResumeSession();
  if (!session || String(session.role).toLowerCase() !== "admin") return null;
  return {
    name: String(session.username || "Admin"),
    role: String(session.role),
    isAdmin: true,
  };
}

interface SmsState {
  settings: SmsSettings;
  hasApiKey: boolean;
  maskedHint: string | null;
  storageReady: boolean;
}

async function loadRows(): Promise<Map<string, Record<string, unknown>> | null> {
  const client = db();
  if (!client) return null;
  const { data, error } = await client
    .from("site_connections")
    .select("id,secret_ciphertext,masked_hint,config")
    .in("id", [KEY_ROW, SETTINGS_ROW]);
  if (error) return null;
  const map = new Map<string, Record<string, unknown>>();
  for (const row of data ?? []) map.set(row.id, row as Record<string, unknown>);
  return map;
}

export async function loadSmsState(): Promise<SmsState> {
  const rows = await loadRows();
  const settingsRow = rows?.get(SETTINGS_ROW);
  const keyRow = rows?.get(KEY_ROW);
  return {
    settings: normalizeSmsSettings(settingsRow?.config),
    hasApiKey: Boolean(keyRow?.secret_ciphertext),
    maskedHint: typeof keyRow?.masked_hint === "string" ? keyRow.masked_hint : null,
    storageReady: rows !== null,
  };
}

function decryptedApiKey(rows: Map<string, Record<string, unknown>> | null): string | null {
  const ciphertext = rows?.get(KEY_ROW)?.secret_ciphertext;
  if (typeof ciphertext !== "string" || !ciphertext) return null;
  const secret = connectionsEncryptionSecret();
  if (!secret) return null;
  try {
    return decryptConnectionSecret(ciphertext, secret);
  } catch {
    console.error("SMS: stored Fast2SMS key could not be decrypted; admin should re-save it.");
    return null;
  }
}

const SETUP_NEEDED =
  "Setup ബാക്കിയുണ്ട്: Supabase-ൽ site_connections / sms_log migration run ചെയ്ത ശേഷം വീണ്ടും ശ്രമിക്കൂ (Jan 1 manual step).";

export type SmsAdminResult =
  | { ok: true; message: string; maskedHint?: string | null }
  | { ok: false; status: number; message: string };

export async function saveSmsSettings(
  raw: unknown,
  actor: string,
): Promise<SmsAdminResult> {
  const client = db();
  if (!client) return { ok: false, status: 503, message: SETUP_NEEDED };
  const settings = normalizeSmsSettings(raw);
  const { error } = await client.from("site_connections").upsert({
    id: SETTINGS_ROW,
    config: settings,
    updated_by: actor,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, status: 503, message: SETUP_NEEDED };
  return {
    ok: true,
    message: settings.enabled
      ? "SMS settings save ആയി. Master switch ON ആണ് — key-ഉം DLT details-ഉം ഉണ്ടെങ്കിൽ SMS പോകും."
      : "SMS settings save ആയി. Master switch OFF ആയതിനാൽ SMS ഒന്നും പോകില്ല.",
  };
}

/** Staff settings save: ONLY the low-balance threshold can change
 *  (applyStaffSmsSettings preserves master/events/DLT/templates/
 *  rate/cap from current settings). Caller must already have
 *  checked requireSmsStaff(). Admin uses saveSmsSettings(). */
export async function saveStaffSmsSettings(
  raw: unknown,
  actor: string,
): Promise<SmsAdminResult> {
  const client = db();
  if (!client) return { ok: false, status: 503, message: SETUP_NEEDED };
  const current = (await loadSmsState()).settings;
  const settings = applyStaffSmsSettings(current, raw);
  const { error } = await client.from("site_connections").upsert({
    id: SETTINGS_ROW,
    config: settings,
    updated_by: actor,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, status: 503, message: SETUP_NEEDED };
  return {
    ok: true,
    message: `Low-balance warning save ആയി: wallet ₹${settings.lowBalanceThreshold}-ൽ താഴെ ആയാൽ warning കാണിക്കും.`,
  };
}

export async function saveFast2SmsKey(
  rawKey: unknown,
  actor: string,
): Promise<SmsAdminResult> {
  const key = validateFast2SmsKey(rawKey);
  if (!key)
    return {
      ok: false,
      status: 400,
      message: "API key ശരിയായ രൂപത്തിലല്ല. Fast2SMS dashboard-ൽ നിന്ന് key അതേപടി copy ചെയ്ത് paste ചെയ്യൂ.",
    };
  const secret = connectionsEncryptionSecret();
  if (!secret)
    return {
      ok: false,
      status: 503,
      message: "Server-ൽ encryption secret set ചെയ്തിട്ടില്ല, അതുകൊണ്ട് key save ചെയ്യാൻ പറ്റില്ല. (CONNECTIONS_ENCRYPTION_SECRET)",
    };
  const client = db();
  if (!client) return { ok: false, status: 503, message: SETUP_NEEDED };
  const maskedHint = maskApiKey(key);
  const { error } = await client.from("site_connections").upsert({
    id: KEY_ROW,
    secret_ciphertext: encryptConnectionSecret(key, secret),
    masked_hint: maskedHint,
    config: {},
    updated_by: actor,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, status: 503, message: SETUP_NEEDED };
  return { ok: true, message: "Fast2SMS key save ആയി (encrypted).", maskedHint };
}

export async function removeFast2SmsKey(actor: string): Promise<SmsAdminResult> {
  const client = db();
  if (!client) return { ok: false, status: 503, message: SETUP_NEEDED };
  const { error } = await client.from("site_connections").upsert({
    id: KEY_ROW,
    secret_ciphertext: null,
    masked_hint: null,
    config: {},
    updated_by: actor,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, status: 503, message: SETUP_NEEDED };
  return { ok: true, message: "Fast2SMS key remove ചെയ്തു. ഇനി SMS പോകില്ല.", maskedHint: null };
}

/** Test = Fast2SMS wallet balance check. Sends NO SMS. */
export async function testFast2SmsKey(): Promise<SmsAdminResult> {
  const rows = await loadRows();
  const key = decryptedApiKey(rows);
  if (!key)
    return {
      ok: false,
      status: 400,
      message: "ആദ്യം Fast2SMS API key save ചെയ്യൂ, എന്നിട്ട് Test അമർത്തൂ.",
    };
  try {
    const res = await fetch("https://www.fast2sms.com/dev/wallet", {
      method: "POST",
      headers: { authorization: key },
      signal: AbortSignal.timeout(15000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok && body && (body.return === true || body.wallet !== undefined)) {
      const wallet = body.wallet;
      const smsCount = body.sms_count;
      return {
        ok: true,
        message:
          wallet !== undefined
            ? `Fast2SMS connection ശരിയാണ് ✅ Wallet balance: ₹${wallet}${smsCount !== undefined ? ` (ഏകദേശം ${smsCount} SMS)` : ""}`
            : "Fast2SMS connection ശരിയാണ് ✅",
      };
    }
    return {
      ok: false,
      status: 400,
      message:
        "Fast2SMS key സ്വീകരിച്ചില്ല. Key ശരിയാണോ, account active ആണോ എന്ന് Fast2SMS dashboard-ൽ നോക്കൂ.",
    };
  } catch {
    return {
      ok: false,
      status: 502,
      message: "Fast2SMS-മായി connect ചെയ്യാൻ പറ്റിയില്ല. Internet/server പ്രശ്നമാകാം, കുറച്ച് കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കൂ.",
    };
  }
}

export interface SmsWallet {
  balance: number;
  smsCount: number | null;
  checkedAt: string;
}

/** Live Fast2SMS wallet balance (POST /dev/wallet, free, sends
 *  nothing). Null + Malayalam reason when no key / unreachable. */
export async function getSmsWallet(): Promise<
  { ok: true; wallet: SmsWallet } | { ok: false; message: string }
> {
  const rows = await loadRows();
  const key = decryptedApiKey(rows);
  if (!key)
    return {
      ok: false,
      message: "Fast2SMS API key save ചെയ്തിട്ടില്ല. Key save ചെയ്താൽ wallet balance ഇവിടെ കാണാം.",
    };
  try {
    const res = await fetch("https://www.fast2sms.com/dev/wallet", {
      method: "POST",
      headers: { authorization: key },
      signal: AbortSignal.timeout(15000),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const balance = Number(body?.wallet);
    if (!res.ok || !body || body.return !== true || !Number.isFinite(balance)) {
      return {
        ok: false,
        message: "Wallet balance കിട്ടിയില്ല. API key ശരിയാണോ എന്ന് Test ചെയ്ത് നോക്കൂ.",
      };
    }
    const smsCount = Number(body.sms_count);
    return {
      ok: true,
      wallet: {
        balance,
        smsCount: Number.isFinite(smsCount) ? smsCount : null,
        checkedAt: new Date().toISOString(),
      },
    };
  } catch {
    return {
      ok: false,
      message: "Fast2SMS-മായി connect ചെയ്യാൻ പറ്റിയില്ല. കുറച്ച് കഴിഞ്ഞ് Refresh അമർത്തൂ.",
    };
  }
}

export interface SmsLogRow {
  id: number;
  created_at: string;
  staff_name: string;
  sms_type: string;
  recipients_count: number;
  parts_per_message: number;
  total_parts: number;
  estimated_cost: number;
  status: string;
  provider_id: string | null;
  message_preview: string;
}

export async function loadSmsLog(limit = 50): Promise<{ rows: SmsLogRow[]; ready: boolean }> {
  const client = db();
  if (!client) return { rows: [], ready: false };
  const { data, error } = await client
    .from("sms_log")
    .select(
      "id,created_at,staff_name,sms_type,recipients_count,parts_per_message,total_parts,estimated_cost,status,provider_id,message_preview",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { rows: [], ready: false };
  return { rows: (data ?? []) as SmsLogRow[], ready: true };
}

/** Real (sent) parts this calendar month, for the cap. Mock and
 *  failed sends do not eat the cap. */
/** IST (Asia/Kolkata) month start as a UTC instant. */
function istMonthStartIso(): string {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 5.5 * 60 * 60 * 1000,
  ).toISOString();
}

export async function smsMonthSummary(): Promise<{ parts: number; cost: number }> {
  const client = db();
  if (!client) return { parts: 0, cost: 0 };
  const { data, error } = await client
    .from("sms_log")
    .select("total_parts,estimated_cost")
    .eq("status", "sent")
    .gte("created_at", istMonthStartIso());
  if (error || !data) return { parts: 0, cost: 0 };
  return {
    parts: data.reduce((sum, row) => sum + (Number(row.total_parts) || 0), 0),
    cost: data.reduce((sum, row) => sum + (Number(row.estimated_cost) || 0), 0),
  };
}

export async function smsUsedPartsThisMonth(): Promise<number> {
  return (await smsMonthSummary()).parts;
}

export interface SmsSendInput {
  type: SmsTemplateType;
  recipients: RecipientInput[];
  vars: Record<string, string | number | undefined>;
  /** Admin-only dummy send: logs as mock, never calls Fast2SMS. */
  mock?: boolean;
}

export type SmsSendResult =
  | {
      ok: true;
      status: "sent" | "mock";
      recipients: number;
      skippedInvalid: number;
      skippedDuplicate: number;
      totalParts: number;
      estimatedCost: number;
      message: string;
    }
  | { ok: false; status: number; message: string };

async function writeLog(row: Record<string, unknown>): Promise<boolean> {
  const client = db();
  if (!client) return false;
  const { error } = await client.from("sms_log").insert(row);
  return !error;
}

export async function sendSms(
  input: SmsSendInput,
  staff: SmsSession,
): Promise<SmsSendResult> {
  const rows = await loadRows();
  const state = await loadSmsState();
  const settings = state.settings;
  const template = settings.templates[input.type];
  if (!template) return { ok: false, status: 400, message: "Message type ശരിയല്ല." };

  const cleaned = cleanRecipients(input.recipients || []);
  /* Per-recipient name variable: preview/parts use the first
   * recipient's filled text; names differ slightly per person but
   * part count is checked on the longest filled variant below. */
  const filledVariants = cleaned.valid.map((r) =>
    fillSmsTemplate(template.text, { ...input.vars, name: r.name || input.vars.name }),
  );
  const message = filledVariants[0] || fillSmsTemplate(template.text, input.vars);
  const partsPerMessage = Math.max(
    0,
    ...filledVariants.map((text) => smsParts(text).parts),
    smsParts(message).parts,
  );
  const used = await smsUsedPartsThisMonth();
  const mock = input.mock === true && staff.isAdmin;

  const block = smsSendBlock({
    settings,
    type: input.type,
    hasApiKey: state.hasApiKey,
    recipientCount: cleaned.valid.length,
    partsPerMessage,
    usedPartsThisMonth: used,
    mock,
  });
  if (block) return { ok: false, status: 400, message: SMS_BLOCK_MESSAGE[block] };

  const estimate = estimateSmsCost(cleaned.valid.length, partsPerMessage, settings.ratePerSms);
  const logBase = {
    staff_name: staff.name,
    sms_type: input.type,
    recipients_count: cleaned.valid.length,
    parts_per_message: partsPerMessage,
    total_parts: estimate.totalParts,
    estimated_cost: estimate.estimatedCost,
    message_preview: message.slice(0, 300),
  };

  if (mock) {
    const logged = await writeLog({ ...logBase, status: "mock", provider_id: null });
    return {
      ok: true,
      status: "mock",
      recipients: cleaned.valid.length,
      skippedInvalid: cleaned.skippedInvalid,
      skippedDuplicate: cleaned.skippedDuplicate,
      totalParts: estimate.totalParts,
      estimatedCost: estimate.estimatedCost,
      message: logged
        ? "Test (mock) SMS log-ൽ ചേർത്തു. ശരിക്കുള്ള SMS ഒന്നും പോയിട്ടില്ല."
        : "Test (mock) send ശരിയായി, പക്ഷേ sms_log migration run ചെയ്യാത്തതിനാൽ log save ആയില്ല.",
    };
  }

  const apiKey = decryptedApiKey(rows);
  if (!apiKey) return { ok: false, status: 400, message: SMS_BLOCK_MESSAGE.no_key };

  /* Fast2SMS DLT manual route: filled message + entity/template
   * ids. The filled text must match the DLT-approved template.
   * Untested against a real account — first real send should be
   * one SMS to Irfan's own number. */
  /* Group recipients by their filled message so {name} is correct
   * for every person; identical texts go in one API call. */
  const groups = new Map<string, string[]>();
  cleaned.valid.forEach((r, i) => {
    const text = filledVariants[i];
    groups.set(text, [...(groups.get(text) || []), r.mobile]);
  });
  let providerId: string | null = null;
  let failure: string | null = null;
  let sentCount = 0;
  for (const [text, numbers] of groups) {
    try {
      const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
        method: "POST",
        headers: { authorization: apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          route: "dlt_manual",
          sender_id: settings.senderId,
          entity_id: settings.dltEntityId,
          template_id: template.dltTemplateId,
          message: text,
          numbers: numbers.join(","),
        }),
        signal: AbortSignal.timeout(30000),
      });
      const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (res.ok && body && body.return === true) {
        sentCount += numbers.length;
        if (!providerId && typeof body.request_id === "string") providerId = body.request_id;
      } else {
        failure =
          typeof body?.message === "string"
            ? body.message
            : "Fast2SMS SMS സ്വീകരിച്ചില്ല.";
        break;
      }
    } catch {
      failure = "Fast2SMS-മായി connect ചെയ്യാൻ പറ്റിയില്ല.";
      break;
    }
  }
  if (failure && sentCount > 0) {
    failure = `${sentCount} പേർക്ക് പോയി, ബാക്കി നിന്നു: ${failure}`;
  }

  await writeLog({
    ...logBase,
    status: failure ? "failed" : "sent",
    provider_id: providerId,
  });

  if (failure) {
    return {
      ok: false,
      status: 502,
      message: `SMS പോയില്ല: ${failure} DLT Sender ID / Template ID / wallet balance Fast2SMS-ൽ check ചെയ്യൂ.`,
    };
  }
  return {
    ok: true,
    status: "sent",
    recipients: cleaned.valid.length,
    skippedInvalid: cleaned.skippedInvalid,
    skippedDuplicate: cleaned.skippedDuplicate,
    totalParts: estimate.totalParts,
    estimatedCost: estimate.estimatedCost,
    message: `${cleaned.valid.length} പേർക്ക് SMS അയച്ചു ✅ (ഏകദേശ ചെലവ് ₹${estimate.estimatedCost.toFixed(2)})`,
  };
}
