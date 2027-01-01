import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  aiStatus,
  assertPublicCustomHost,
  claudeTextModel,
  connectionsEncryptionSecret,
  geminiTextModel,
  groqTextModel,
  nvidiaTextModel,
  kiloTextModel,
  loadStoredConnections,
  openaiTextModel,
  removeConnectionKey,
  removeNamedConnectionKey,
  renameConnectionKey,
  saveNamedConnectionKey,
  saveToolSavedKey,
  setActiveConnectionKey,
  removeToolConnectionKey,
  requireConnectionsAdmin,
  resolveAiProviderKey,
  resolveToolAiKey,
  saveConnectionConfig,
  saveConnectionKey,
  saveCustomConnection,
  storedCustomConfig,
  saveToolConnectionKey,
  toolAiStatuses,
} from "@/lib/connections-server";
import {
  AI_PROVIDER_LABEL,
  DRIVE_LEGACY_CHANGE_ACCOUNT_PATH,
  DRIVE_LEGACY_USED_IN,
  DRIVE_MAIN_CHANGE_ACCOUNT_PATH,
  DRIVE_MAIN_USED_IN,
  CLAUDE_USED_IN,
  CUSTOM_USED_IN,
  GEMINI_USED_IN,
  GROQ_USED_IN,
  NVIDIA_USED_IN,
  KILO_USED_IN,
  OPENAI_USED_IN,
  testAiConnection,
  validateApiKeyFormat,
  validateCustomAiConfig,
  type AiProviderId,
} from "@/lib/connections-core";
import { saveManualBalance, trackAiCall, usageSummariesFromRows } from "@/lib/ai-usage-server";
import {
  classifyAiError,
  extractTokenUsage,
  parseRateLimitHeaders,
} from "@/lib/ai-usage-core";
import { getDriveConnection, getDrivePoolStatus, listDriveAccounts, removeDriveAccount, renameDriveAccount, saveDrivePoolConfig, switchDriveAccount } from "@/lib/print-station-drive";
import { normalizeDrivePoolConfig } from "@/lib/drive-storage-pool-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* Settings → Connections API. Admin-only on every method. Responses
 * contain masked last-4 hints and status only — never a full key,
 * token, or secret value. */

const noStore = { headers: { "Cache-Control": "no-store, max-age=0" } };

const rateBuckets = new Map<string, number[]>();
function rateLimited(username: string) {
  const now = Date.now();
  const hits = (rateBuckets.get(username) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (hits.length >= 30) return true;
  hits.push(now);
  rateBuckets.set(username, hits);
  return false;
}

async function statusPayload() {
  const rows = await loadStoredConnections();
  const pref = rows?.get("preferences")?.config?.textAiProvider;
  const preference =
    pref === "openai" || pref === "claude" || pref === "groq" || pref === "custom"
      ? pref
      : "gemini";

  let driveMain: Record<string, unknown> = {
    connected: false,
    email: null,
    folderName: null,
    usedIn: DRIVE_MAIN_USED_IN,
    changeAccountPath: DRIVE_MAIN_CHANGE_ACCOUNT_PATH,
  };
  try {
    const connection = await getDriveConnection();
    if (connection)
      driveMain = {
        ...driveMain,
        connected: true,
        email: connection.google_email,
        folderName: connection.drive_folder_name,
      };
    try { driveMain = { ...driveMain, accounts: await listDriveAccounts() }; }
    catch { driveMain = { ...driveMain, accounts: [] }; }
    try { driveMain = { ...driveMain, pool: await getDrivePoolStatus() }; }
    catch { driveMain = { ...driveMain, pool: null }; }
  } catch {
    driveMain = { ...driveMain, statusError: "Could not read Drive status." };
  }

  const jar = await cookies();
  const legacyCookie = !!jar.get("gdrive_refresh_token")?.value;
  const storedAllowed = rows?.get("drive_legacy")?.config?.allowedEmail;
  const envAllowed = process.env.GOOGLE_DRIVE_ALLOWED_EMAIL?.trim().toLowerCase();

  return {
    storageReady: rows !== null,
    encryptionReady: !!connectionsEncryptionSecret(),
    textAiProvider: preference,
    gemini: {
      ...aiStatus(rows, "gemini"),
      model: geminiTextModel(),
      imageModel:
        process.env.GEMINI_IMAGE_MODEL?.trim().slice(0, 100) || "gemini-nano-banana-3",
      usedIn: GEMINI_USED_IN,
    },
    openai: {
      ...aiStatus(rows, "openai"),
      model: await openaiTextModel(),
      usedIn: OPENAI_USED_IN,
    },
    claude: {
      ...aiStatus(rows, "claude"),
      model: await claudeTextModel(),
      usedIn: CLAUDE_USED_IN,
    },
    groq: {
      ...aiStatus(rows, "groq"),
      model: await groqTextModel(),
      usedIn: GROQ_USED_IN,
    },
    nvidia: {
      ...aiStatus(rows, "nvidia"),
      model: await nvidiaTextModel(),
      usedIn: NVIDIA_USED_IN,
    },
    kilo: {
      ...aiStatus(rows, "kilo"),
      model: await kiloTextModel(),
      usedIn: KILO_USED_IN,
    },
    custom: {
      ...aiStatus(rows, "custom"),
      model: storedCustomConfig(rows)?.model || "",
      custom: storedCustomConfig(rows),
      usedIn: CUSTOM_USED_IN,
    },
    driveMain,
    driveLegacy: {
      connectedInThisBrowser: legacyCookie,
      allowedEmail:
        typeof storedAllowed === "string" && storedAllowed.trim()
          ? storedAllowed.trim().toLowerCase()
          : envAllowed || null,
      allowedEmailSource:
        typeof storedAllowed === "string" && storedAllowed.trim()
          ? "settings"
          : envAllowed
            ? "server"
            : "none",
      usedIn: DRIVE_LEGACY_USED_IN,
      changeAccountPath: DRIVE_LEGACY_CHANGE_ACCOUNT_PATH,
    },
    tools: await toolAiStatuses(rows),
    usage: usageSummariesFromRows(rows, {
      gemini: aiStatus(rows, "gemini").connected,
      openai: aiStatus(rows, "openai").connected,
      claude: aiStatus(rows, "claude").connected,
      groq: aiStatus(rows, "groq").connected,
      nvidia: aiStatus(rows, "nvidia").connected,
      kilo: true, // free models work keyless — always available to test
      custom: aiStatus(rows, "custom").connected,
    }),
    instinct: {
      configured:
        !!process.env.NOTICES_UPDATE_TOKEN &&
        process.env.NOTICES_UPDATE_TOKEN.length >= 16,
    },
    database: {
      configured: !!(
        process.env.NEXT_PUBLIC_SUPABASE_URL &&
        (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)
      ),
    },
  };
}

export async function GET() {
  const session = await requireConnectionsAdmin();
  if (!session)
    return NextResponse.json({ error: "Admin access required." }, { status: 403, ...noStore });
  return NextResponse.json(await statusPayload(), noStore);
}

const isProvider = (v: unknown): v is AiProviderId =>
  v === "gemini" || v === "openai" || v === "claude" || v === "groq" || v === "nvidia" || v === "kilo" || v === "custom";

/** A Test press refreshes that provider's usage status + rate-limit
 *  snapshot (and counts as one request — NVIDIA's test really spends
 *  quota). Fire-and-forget; never changes the test answer. */
function recordTestResult(
  provider: AiProviderId,
  apiKey: string,
  model: string,
  result: Awaited<ReturnType<typeof testAiConnection>>,
) {
  trackAiCall({
    provider,
    tool: "connection-test",
    model,
    apiKey,
    ok: result.ok,
    errorKind: result.ok
      ? null
      : result.reason === "quota" || result.reason === "rejected" || result.reason === "network"
        ? result.reason
        : classifyAiError(result.status, result.message),
    tokens: extractTokenUsage(provider, result.usageData),
    rateLimit: parseRateLimitHeaders(provider, result.rateLimitHeaders),
    isTest: true,
  });
}

export async function POST(request: Request) {
  const session = await requireConnectionsAdmin();
  if (!session)
    return NextResponse.json({ error: "Admin access required." }, { status: 403, ...noStore });
  if (rateLimited(session.username))
    return NextResponse.json(
      { error: "Too many connection changes. Wait a little and try again." },
      { status: 429, ...noStore },
    );

  const body = await request.json().catch(() => ({}));
  const action = typeof body?.action === "string" ? body.action : "";

  try {
    if (action === "test-key" || action === "save-key") {
      if (!isProvider(body?.provider))
        return NextResponse.json({ error: "Unknown provider." }, { status: 400, ...noStore });
      const provider: AiProviderId = body.provider;
      const provided = validateApiKeyFormat(provider, body?.apiKey);
      if (body?.apiKey && !provided) {
        const message = "That does not look like a complete " + AI_PROVIDER_LABEL[provider] +
          " API key. Paste the full key, with no spaces. · Key മുഴുവൻ paste ചെയ്യൂ, space ഉണ്ടാകരുത്.";
        return action === "test-key"
          ? NextResponse.json({ ok: false, reason: "rejected", message }, noStore)
          : NextResponse.json({ error: message }, { status: 400, ...noStore });
      }
      const customConfig =
        provider === "custom"
          ? validateCustomAiConfig(body?.custom) ??
            storedCustomConfig(await loadStoredConnections())
          : null;
      if (provider === "custom" && body?.custom && !validateCustomAiConfig(body.custom))
        return NextResponse.json(
          {
            error:
              "Custom AI details look invalid. Name, an https base URL (public address only) and a model name are needed.",
          },
          { status: 400, ...noStore },
        );
      if (action === "test-key") {
        const resolved = await resolveAiProviderKey(provider, typeof body?.keyId === "string" ? body.keyId : null);
        // Kilo free models work keyless: Test with no key saved is fine.
        const key = provided ?? resolved?.apiKey ?? (provider === "kilo" ? "" : null);
        if (key === null)
          return NextResponse.json(
            { ok: false, reason: "rejected", message: "No " + AI_PROVIDER_LABEL[provider] + " key is connected yet. Paste a key first. · ആദ്യം key paste ചെയ്യൂ." },
            noStore,
          );
        if (provider === "custom") {
          if (!customConfig)
            return NextResponse.json(
              { ok: false, message: "Fill Custom AI name, base URL (https) and model name first." },
              noStore,
            );
          const guard = await assertPublicCustomHost(customConfig);
          if (!guard.ok) return NextResponse.json({ ok: false, message: guard.message }, noStore);
        }
        const testModel =
          provider === "nvidia" || provider === "kilo"
            ? (typeof body?.model === "string" && /^[A-Za-z0-9._\/-]+$/.test(body.model.trim())
                ? body.model.trim().slice(0, 120)
                : provider === "nvidia" ? await nvidiaTextModel() : await kiloTextModel())
            : undefined;
        const result = await testAiConnection(provider, key, undefined, customConfig, { model: testModel });
        recordTestResult(provider, key, testModel ?? customConfig?.model ?? "", result);
        const { rateLimitHeaders: _rh, usageData: _ud, ...publicResult } = result;
        return NextResponse.json({ ...publicResult, status: await statusPayload() }, noStore);
      }
      if (provider === "custom" && provided) {
        if (!customConfig)
          return NextResponse.json({ error: "Fill Custom AI name, base URL (https) and model name first." }, { status: 400, ...noStore });
        const guard = await assertPublicCustomHost(customConfig);
        if (!guard.ok) return NextResponse.json({ error: guard.message }, { status: 400, ...noStore });
        const savedNamed = await saveNamedConnectionKey("custom", typeof body?.name === "string" ? body.name : customConfig.name, provided, session.username, customConfig, true);
        if (!savedNamed.ok) return NextResponse.json({ error: savedNamed.message }, { status: savedNamed.status, ...noStore });
        return NextResponse.json({ success: true, message: "Custom AI saved (" + savedNamed.maskedHint + ") and set as main Custom AI.", status: await statusPayload() }, noStore);
      }
      if (provider === "custom") {
        if (!customConfig)
          return NextResponse.json(
            { error: "Fill Custom AI name, base URL (https) and model name first." },
            { status: 400, ...noStore },
          );
        const savedCustom = await saveCustomConnection(
          customConfig,
          provided,
          session.username,
        );
        if (!savedCustom.ok)
          return NextResponse.json({ error: savedCustom.message }, { status: savedCustom.status, ...noStore });
        return NextResponse.json(
          {
            success: true,
            message:
              customConfig.name +
              " saved (" +
              savedCustom.maskedHint +
              "). Choose Custom AI below or give it to one tool only.",
            status: await statusPayload(),
          },
          noStore,
        );
      }
      if (!provided)
        return NextResponse.json({ error: "Paste the new API key first." }, { status: 400, ...noStore });
      const saved = await saveNamedConnectionKey(provider, typeof body?.name === "string" && body.name.trim() ? body.name : AI_PROVIDER_LABEL[provider] + " key", provided, session.username, null, true);
      if (!saved.ok)
        return NextResponse.json({ error: saved.message }, { status: saved.status, ...noStore });
      return NextResponse.json(
        {
          success: true,
          message:
            provider === "nvidia" || provider === "kilo"
              ? AI_PROVIDER_LABEL[provider] + " key saved (" + saved.maskedHint + "). It is NOT main AI — Test it, then give it to one text tool below if OK. · Testing key save ചെയ്തു; main AI മാറിയിട്ടില്ല."
              : AI_PROVIDER_LABEL[provider] +
                " key saved (" +
                saved.maskedHint +
                ") and set as the main key. Other saved keys stay saved — switch any time above.",
          status: await statusPayload(),
        },
        noStore,
      );
    }

    if (action === "remove-key") {
      if (!isProvider(body?.provider))
        return NextResponse.json({ error: "Unknown provider." }, { status: 400, ...noStore });
      const removed = await removeConnectionKey(body.provider, session.username);
      if (!removed.ok)
        return NextResponse.json({ error: removed.message }, { status: removed.status, ...noStore });
      return NextResponse.json(
        {
          success: true,
          message:
            "Saved " +
            AI_PROVIDER_LABEL[body.provider as AiProviderId] +
            " key removed." + (body.provider === "nvidia" ? " NVIDIA testing is off; main AI is unchanged." : body.provider === "kilo" ? " Kilo free models still work keyless; main AI is unchanged." : " The server key (if any) is used again."),
          status: await statusPayload(),
        },
        noStore,
      );
    }

    if (action === "set-provider") {
      if (body?.provider === "nvidia" || body?.provider === "kilo")
        return NextResponse.json({ error: (body.provider === "nvidia" ? "NVIDIA" : "Kilo") + " is testing-only and cannot be main AI. Give it to one text tool below instead. · Testing AI main AI ആക്കാൻ പറ്റില്ല." }, { status: 400, ...noStore });
      if (!isProvider(body?.provider))
        return NextResponse.json({ error: "Unknown provider." }, { status: 400, ...noStore });
      const saved = await saveConnectionConfig(
        "preferences",
        { textAiProvider: body.provider },
        session.username,
        "provider_changed",
      );
      if (!saved.ok)
        return NextResponse.json({ error: saved.message }, { status: saved.status, ...noStore });
      return NextResponse.json(
        {
          success: true,
          message:
            "Text AI tools now use " +
            AI_PROVIDER_LABEL[body.provider as AiProviderId] +
            ". Poster picture stays on Gemini/ChatGPT only.",
          status: await statusPayload(),
        },
        noStore,
      );
    }

    if (
      action === "set-openai-model" ||
      action === "set-claude-model" ||
      action === "set-groq-model" ||
      action === "set-nvidia-model" ||
      action === "set-kilo-model"
    ) {
      const modelProvider =
        action === "set-claude-model"
          ? "claude"
          : action === "set-groq-model"
            ? "groq"
            : action === "set-nvidia-model"
              ? "nvidia"
              : action === "set-kilo-model"
                ? "kilo"
              : "openai";
      const model =
        typeof body?.model === "string" ? body.model.trim().slice(0, 120) : "";
      if (model && !/^[A-Za-z0-9._\/-]+$/.test(model))
        return NextResponse.json({ error: "Model name looks invalid." }, { status: 400, ...noStore });
      const saved = await saveConnectionConfig(
        modelProvider,
        { model },
        session.username,
        modelProvider + "_model_changed",
      );
      if (!saved.ok)
        return NextResponse.json({ error: saved.message }, { status: saved.status, ...noStore });
      return NextResponse.json(
        { success: true, message: AI_PROVIDER_LABEL[modelProvider] + " model saved.", status: await statusPayload() },
        noStore,
      );
    }

    if (action === "set-drive-allowed-email") {
      const email =
        typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        return NextResponse.json({ error: "Enter a valid Google account email." }, { status: 400, ...noStore });
      const saved = await saveConnectionConfig(
        "drive_legacy",
        { allowedEmail: email },
        session.username,
        "drive_allowed_email_changed",
      );
      if (!saved.ok)
        return NextResponse.json({ error: saved.message }, { status: saved.status, ...noStore });
      return NextResponse.json(
        {
          success: true,
          message: email
            ? "Application Forms Drive will accept " + email + ". Now use Change Google account to connect it."
            : "Allowed email cleared; the server setting is used again.",
          status: await statusPayload(),
        },
        noStore,
      );
    }

    if (action === "save-tool-key" || action === "test-tool-key" || action === "remove-tool-key") {
      const toolId = typeof body?.toolId === "string" ? body.toolId : "";
      if (!toolId)
        return NextResponse.json({ error: "Unknown AI tool." }, { status: 400, ...noStore });
      if (action === "remove-tool-key") {
        const removed = await removeToolConnectionKey(toolId, session.username);
        if (!removed.ok)
          return NextResponse.json({ error: removed.message }, { status: removed.status, ...noStore });
        return NextResponse.json(
          { success: true, message: "This tool now uses the main key again.", status: await statusPayload() },
          noStore,
        );
      }
      if (!isProvider(body?.provider))
        return NextResponse.json({ error: "Choose an AI first (Gemini, ChatGPT, Claude, Groq, NVIDIA (Testing), Kilo (Testing) or Custom AI)." }, { status: 400, ...noStore });
      const provider: AiProviderId = body.provider;
      const provided = validateApiKeyFormat(provider, body?.apiKey);
      if (body?.apiKey && !provided) {
        const message = "That does not look like a complete " + AI_PROVIDER_LABEL[provider] + " API key. Paste the full key, with no spaces. · Key മുഴുവൻ paste ചെയ്യൂ.";
        return action === "test-tool-key"
          ? NextResponse.json({ ok: false, reason: "rejected", message }, noStore)
          : NextResponse.json({ error: message }, { status: 400, ...noStore });
      }
      const toolCustom =
        provider === "custom" ? validateCustomAiConfig(body?.custom) : null;
      if (provider === "custom" && !toolCustom)
        return NextResponse.json(
          {
            error:
              "Custom AI details look invalid. Name, an https base URL (public address only) and a model name are needed.",
          },
          { status: 400, ...noStore },
        );
      if (action === "test-tool-key") {
        const resolvedTool = await resolveToolAiKey(toolId);
        // Kilo chosen with no key pasted = keyless free test.
        const key = provided ?? (provider === "kilo" ? "" : resolvedTool?.apiKey ?? null);
        if (key === null)
          return NextResponse.json(
            { ok: false, message: "No key is connected for this tool yet. Paste a key first." },
            noStore,
          );
        // Test with the provider that owns the key being tested.
        const testProvider = provided || provider === "kilo" ? provider : resolvedTool!.provider;
        const testCustom = provided ? toolCustom : resolvedTool?.custom ?? null;
        if (testProvider === "custom") {
          if (!testCustom)
            return NextResponse.json(
              { ok: false, message: "Fill Custom AI name, base URL (https) and model name first." },
              noStore,
            );
          const guard = await assertPublicCustomHost(testCustom);
          if (!guard.ok) return NextResponse.json({ ok: false, message: guard.message }, noStore);
        }
        const toolTestModel = testProvider === "nvidia" ? await nvidiaTextModel() : testProvider === "kilo" ? await kiloTextModel() : undefined;
        const toolResult = await testAiConnection(testProvider, key, undefined, testCustom, {
          model: toolTestModel,
        });
        recordTestResult(testProvider, key, toolTestModel ?? testCustom?.model ?? "", toolResult);
        const { rateLimitHeaders: _rh2, usageData: _ud2, ...publicToolResult } = toolResult;
        return NextResponse.json({ ...publicToolResult, status: await statusPayload() }, noStore);
      }
      if (!provided && provider === "kilo") {
        const keyless = await saveToolSavedKey(toolId, "kilo", "keyless", session.username);
        if (!keyless.ok)
          return NextResponse.json({ error: keyless.message }, { status: keyless.status, ...noStore });
        return NextResponse.json(
          { success: true, message: "Saved. Only this tool uses Kilo free models now (no key needed); other tools and main AI are unchanged. · ഈ tool മാത്രം Kilo free ഉപയോഗിക്കും ✅", status: await statusPayload() },
          noStore,
        );
      }
      if (!provided)
        return NextResponse.json({ error: "Paste the new API key first." }, { status: 400, ...noStore });
      const saved = await saveToolConnectionKey(
        toolId,
        provider,
        provided,
        session.username,
        toolCustom,
      );
      if (!saved.ok)
        return NextResponse.json({ error: saved.message }, { status: saved.status, ...noStore });
      return NextResponse.json(
        {
          success: true,
          message:
            "Saved (" + saved.maskedHint + "). Only this tool uses this " +
            AI_PROVIDER_LABEL[provider] + " key now; other tools are unchanged.",
          status: await statusPayload(),
        },
        noStore,
      );
    }

    if (action === "set-active-key" || action === "rename-key" || action === "remove-named-key") {
      if (!isProvider(body?.provider)) return NextResponse.json({ error: "Unknown provider." }, { status: 400, ...noStore });
      const keyId = typeof body?.keyId === "string" ? body.keyId : "";
      const result = action === "set-active-key"
        ? await setActiveConnectionKey(body.provider, keyId || null, session.username)
        : action === "rename-key"
          ? await renameConnectionKey(body.provider, keyId, typeof body?.name === "string" ? body.name : "", session.username)
          : await removeNamedConnectionKey(body.provider, keyId, session.username);
      if (!result.ok) return NextResponse.json({ error: result.message }, { status: result.status, ...noStore });
      return NextResponse.json({ success: true, message: action === "set-active-key" ? (body.provider === "nvidia" || body.provider === "kilo" ? "Testing key selected. · Testing key select ചെയ്തു ✅" : "Main key changed. · Main key മാറ്റി ✅") : action === "rename-key" ? "Name saved." : "Saved key removed.", status: await statusPayload() }, noStore);
    }
    if (action === "set-tool-saved-key") {
      if (!isProvider(body?.provider)) return NextResponse.json({ error: "Choose an AI first." }, { status: 400, ...noStore });
      const result = await saveToolSavedKey(typeof body?.toolId === "string" ? body.toolId : "", body.provider,
        typeof body?.keyId === "string" ? body.keyId : "", session.username);
      if (!result.ok) return NextResponse.json({ error: result.message }, { status: result.status, ...noStore });
      return NextResponse.json({ success: true, message: body.provider === "kilo" && body.keyId === "keyless" ? "Kilo free (no key) selected for this tool only. · ഈ tool-ന് Kilo free select ചെയ്തു ✅" : "Saved key selected for this tool — no need to paste again. · ഈ tool-ന് saved key select ചെയ്തു ✅", status: await statusPayload() }, noStore);
    }
    if (action === "set-usage-balance") {
      if (!isProvider(body?.provider))
        return NextResponse.json({ error: "Unknown provider." }, { status: 400, ...noStore });
      const provider: AiProviderId = body.provider;
      if (body?.balance === null) {
        const cleared = await saveManualBalance(provider, null, session.username);
        if (!cleared.ok) return NextResponse.json({ error: cleared.message }, { status: cleared.status, ...noStore });
        return NextResponse.json({ success: true, message: "Balance / limit cleared. · Balance clear ചെയ്തു.", status: await statusPayload() }, noStore);
      }
      const kind = body?.balance?.kind;
      const amount = Number(body?.balance?.amount);
      const date = typeof body?.balance?.date === "string" ? body.balance.date : "";
      const costRaw = body?.balance?.costPer1kTokens;
      const costPer1kTokens = costRaw === null || costRaw === undefined || costRaw === "" ? null : Number(costRaw);
      if (
        !["usd", "requests", "tokens"].includes(kind) ||
        !Number.isFinite(amount) || amount <= 0 || amount > 1e9 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        (costPer1kTokens !== null && (!Number.isFinite(costPer1kTokens) || costPer1kTokens <= 0))
      )
        return NextResponse.json({ error: "Fill amount and date correctly. · Amount-ഉം date-ഉം ശരിയായി fill ചെയ്യൂ." }, { status: 400, ...noStore });
      const saved = await saveManualBalance(provider, { kind, amount, date, costPer1kTokens }, session.username);
      if (!saved.ok) return NextResponse.json({ error: saved.message }, { status: saved.status, ...noStore });
      return NextResponse.json({ success: true, message: "Balance / limit saved. Remaining shown is an estimate from website use only. · Save ചെയ്തു ✅ ബാക്കി ഏകദേശ കണക്കാണ്.", status: await statusPayload() }, noStore);
    }
    if (action === "drive-pool-config") {
      try {
        await saveDrivePoolConfig(normalizeDrivePoolConfig(body?.pool));
      } catch {
        return NextResponse.json({ error: "Storage Pool setting save ആയില്ല. വീണ്ടും ശ്രമിക്കൂ." }, { status: 500, ...noStore });
      }
      return NextResponse.json({ success: true, message: "Drive Storage Pool setting saved. · Storage Pool setting save ചെയ്തു ✅", status: await statusPayload() }, noStore);
    }
    if (action === "drive-switch" || action === "drive-rename" || action === "drive-remove-account") {
      const rowId = typeof body?.rowId === "string" ? body.rowId : "";
      if (!rowId) return NextResponse.json({ error: "Unknown Drive account." }, { status: 400, ...noStore });
      try {
        if (action === "set-usage-balance") {
      if (!isProvider(body?.provider))
        return NextResponse.json({ error: "Unknown provider." }, { status: 400, ...noStore });
      const provider: AiProviderId = body.provider;
      if (body?.balance === null) {
        const cleared = await saveManualBalance(provider, null, session.username);
        if (!cleared.ok) return NextResponse.json({ error: cleared.message }, { status: cleared.status, ...noStore });
        return NextResponse.json({ success: true, message: "Balance / limit cleared. · Balance clear ചെയ്തു.", status: await statusPayload() }, noStore);
      }
      const kind = body?.balance?.kind;
      const amount = Number(body?.balance?.amount);
      const date = typeof body?.balance?.date === "string" ? body.balance.date : "";
      const costRaw = body?.balance?.costPer1kTokens;
      const costPer1kTokens = costRaw === null || costRaw === undefined || costRaw === "" ? null : Number(costRaw);
      if (
        !["usd", "requests", "tokens"].includes(kind) ||
        !Number.isFinite(amount) || amount <= 0 || amount > 1e9 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        (costPer1kTokens !== null && (!Number.isFinite(costPer1kTokens) || costPer1kTokens <= 0))
      )
        return NextResponse.json({ error: "Fill amount and date correctly. · Amount-ഉം date-ഉം ശരിയായി fill ചെയ്യൂ." }, { status: 400, ...noStore });
      const saved = await saveManualBalance(provider, { kind, amount, date, costPer1kTokens }, session.username);
      if (!saved.ok) return NextResponse.json({ error: saved.message }, { status: saved.status, ...noStore });
      return NextResponse.json({ success: true, message: "Balance / limit saved. Remaining shown is an estimate from website use only. · Save ചെയ്തു ✅ ബാക്കി ഏകദേശ കണക്കാണ്.", status: await statusPayload() }, noStore);
    }
    if (action === "drive-switch") await switchDriveAccount(rowId);
        else if (action === "drive-rename") await renameDriveAccount(rowId, typeof body?.name === "string" ? body.name : "");
        else await removeDriveAccount(rowId);
      } catch (e) {
        return NextResponse.json({ error: e instanceof Error ? e.message : "Drive change failed." }, { status: 500, ...noStore });
      }
      return NextResponse.json({ success: true, message: action === "drive-switch" ? "Drive account switched. New uploads go to this account; old files stay in the old account. · Drive account മാറ്റി ✅" : action === "drive-rename" ? "Name saved." : "Drive account removed from this site (files stay in that Google account).", status: await statusPayload() }, noStore);
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400, ...noStore });
  } catch (error) {
    console.error("Connections API failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json(
      { error: "Connection change failed. Try again." },
      { status: 500, ...noStore },
    );
  }
}
