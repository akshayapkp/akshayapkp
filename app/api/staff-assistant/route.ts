import { NextRequest, NextResponse } from "next/server";
import { generateTextAi } from "@/lib/ai-text-server";
import { createClient } from "@supabase/supabase-js";
import { sanitizePortalMaster, seedPortalMaster } from "@/app/portal-websites/portalMaster";
import {
  AADHAAR_NUMBER_WARNING,
  aadhaarExplainPrompt,
  buildAadhaarReport,
  containsAadhaarNumber,
  createChecklist,
  findChecklistService,
  parseAadhaarNameQuery,
  type AadhaarAnswers,
} from "@/lib/staff-assistant/aadhaar-assistant";
import { getIstDayKey, getResumeSession } from "@/lib/resume-auth";
import {
  buildReportReply,
  numbersPreserved,
  parseReportQuestion,
} from "@/lib/staff-assistant/report";
import { loadChatbotPermissions, loadReportContext } from "@/lib/staff-assistant/report-server";
import {
  aiClassifyPrompt,
  isOpenIntent,
  parseAiToolChoice,
  resolveToolCommand,
  TOOL_COMMAND_EXAMPLES,
  type ToolTarget,
} from "@/lib/staff-assistant/tool-control";
import { canAccessTool } from "@/lib/feature-permissions";
import {
  buildAssistantPrompt,
  buildLocalAnswer,
  retrieveServices,
  stripPersonalNumbers,
  type AssistantService,
} from "@/lib/staff-assistant/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* Staff-only AI assistant. Grounding = Portal Websites catalogue.
   Text AI (Gemini/ChatGPT via Settings > Connections) when a key
   is set; otherwise (and on AI failure) a local catalogue answer
   so staff still get the
   document list. Never fakes an AI reply. */

const rateBuckets = new Map<string, number[]>();
function rateLimited(username: string) {
  const now = Date.now();
  const hits = (rateBuckets.get(username) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (hits.length >= 60) return true;
  hits.push(now);
  rateBuckets.set(username, hits);
  return false;
}

/* Portal Websites catalogue: staff-edited master from the shared
   record when available, built-in seed otherwise (same fallback as
   /api/portal-websites). Cached briefly; checklist edits in the
   Assistant never write back to this master. */
let catalogueCache: { at: number; services: AssistantService[] } | null = null;
async function catalogueServices(): Promise<AssistantService[]> {
  if (catalogueCache && Date.now() - catalogueCache.at < 60_000)
    return catalogueCache.services;
  let master = seedPortalMaster();
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && key) {
      const db = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data } = await db
        .from("akshaya_shared_records")
        .select("payload")
        .eq("storage_key", "portal-websites")
        .eq("record_id", "master")
        .maybeSingle();
      const edited = data?.payload ? sanitizePortalMaster(data.payload) : null;
      if (edited && edited.services.length) master = edited;
    }
  } catch {
    /* seed fallback — assistant still answers */
  }
  const services = masterToServices(master);
  catalogueCache = { at: Date.now(), services };
  return services;
}

function masterToServices(
  master: ReturnType<typeof seedPortalMaster>,
): AssistantService[] {
  const portals = new Map(master.portals.map((p) => [p.id, p]));
  return master.services.map((s) => ({
    id: s.id,
    name: s.name,
    ml: s.ml,
    docs: s.docs,
    portalName: portals.get(s.portalId)?.name || "",
    portalUrl: portals.get(s.portalId)?.url || "",
  }));
}

async function askGemini(prompt: string): Promise<string | null> {
  const result = await generateTextAi("staff-chatbot", prompt, {
    temperature: 0.3,
    maxOutputTokens: 1500,
    timeoutMs: 40000,
  });
  if (!result.ok) {
    if (!result.notConfigured)
      console.error("Staff Assistant AI failure", {
        status: result.status,
        provider: result.provider,
        model: result.model,
        message: result.providerMessage || "No provider detail",
      });
    return null;
  }
  return result.text.trim() || null;
}

async function askAiExplain(
  prompt: string,
): Promise<{ text: string | null; notConfigured: boolean }> {
  const result = await generateTextAi("staff-chatbot", prompt, {
    temperature: 0.3,
    maxOutputTokens: 500,
    timeoutMs: 30000,
  });
  if (!result.ok) return { text: null, notConfigured: result.notConfigured };
  return { text: result.text.trim() || null, notConfigured: false };
}

export async function POST(req: NextRequest) {
  let session = null;
  try {
    session = await getResumeSession();
  } catch (error) {
    console.error("Staff Assistant session validation failed", error);
    return NextResponse.json(
      { error: "Login check failed. Please log in again. (വീണ്ടും ലോഗിൻ ചെയ്യുക.)" },
      { status: 503 },
    );
  }
  if (!session) {
    return NextResponse.json(
      { error: "Login expired. Please log in again. (ലോഗിൻ കാലാവധി കഴിഞ്ഞു.)" },
      { status: 401 },
    );
  }
  const username =
    (session as { username?: string; name?: string }).username ||
    (session as { name?: string }).name ||
    "staff";
  if (rateLimited(username)) {
    return NextResponse.json(
      { error: "Too many questions. Please wait a little. (കുറച്ച് കഴിഞ്ഞ് ചോദിക്കൂ.)" },
      { status: 429 },
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const rawQuestion = typeof body?.question === "string" ? body.question.slice(0, 1000) : "";
    const question = stripPersonalNumbers(rawQuestion).trim();
    if (!question) {
      return NextResponse.json({ error: "Question is empty." }, { status: 400 });
    }
    const history = Array.isArray(body?.history)
      ? body.history
          .filter(
            (h: unknown): h is { role: "user" | "assistant"; text: string } =>
              !!h &&
              typeof h === "object" &&
              ((h as { role?: string }).role === "user" ||
                (h as { role?: string }).role === "assistant") &&
              typeof (h as { text?: string }).text === "string",
          )
          .slice(-6)
          .map((h: { role: "user" | "assistant"; text: string }) => ({
            role: h.role,
            text: stripPersonalNumbers(h.text).slice(0, 500),
          }))
      : [];

    /* Aadhaar number typed: reject outright — never stored, never
       sent to AI, never echoed back. Checked on the RAW question,
       before stripPersonalNumbers could mangle it. */
    if (containsAadhaarNumber(rawQuestion)) {
      return NextResponse.json({
        answer: AADHAAR_NUMBER_WARNING,
        sources: [],
        mode: "aadhaar-blocked",
      });
    }

    /* Aadhaar mode: verdict from the fixed SOP engine (same as
       Aadhaar Name Check); AI only explains it in Malayalam. */
    const clarifyPayload =
      body?.aadhaar && typeof body.aadhaar === "object" ? body.aadhaar : null;
    const nameQuery = clarifyPayload
      ? {
          oldName: String(clarifyPayload.oldName || "").slice(0, 80),
          newName: String(clarifyPayload.newName || "").slice(0, 80),
        }
      : parseAadhaarNameQuery(question);
    if (
      nameQuery &&
      nameQuery.oldName &&
      nameQuery.newName &&
      !/\d/.test(nameQuery.oldName + nameQuery.newName)
    ) {
      const { chatbotAllowed } = await loadChatbotPermissions(session);
      if (!chatbotAllowed) {
        return NextResponse.json(
          { error: "Ask AI is turned off for your role. (നിങ്ങളുടെ role-ന് Ask AI OFF ആണ്.)" },
          { status: 403 },
        );
      }
      const rawAnswers =
        clarifyPayload?.answers && typeof clarifyPayload.answers === "object"
          ? clarifyPayload.answers
          : {};
      const answers: AadhaarAnswers = {
        marriage: typeof rawAnswers.marriage === "boolean" ? rawAnswers.marriage : undefined,
        operatorError:
          typeof rawAnswers.operatorError === "boolean" ? rawAnswers.operatorError : undefined,
        adult: typeof rawAnswers.adult === "boolean" ? rawAnswers.adult : undefined,
      };
      const report = buildAadhaarReport(nameQuery.oldName, nameQuery.newName, answers);
      let answer =
        `🪪 **${report.oldName} → ${report.newName}**\n${report.headline}\n${report.sopStrip}`;
      let mode = "aadhaar";
      if (!report.clarify) {
        const explained = await askAiExplain(aadhaarExplainPrompt(report)).catch(
          () => ({ text: null, notConfigured: false }),
        );
        if (explained.text) {
          answer += `\n\n${explained.text}`;
          mode = "aadhaar-ai";
        } else if (explained.notConfigured) {
          answer +=
            "\n\nℹ AI key Connections-ൽ set ചെയ്തിട്ടില്ല — അതുകൊണ്ട് AI explanation ഇല്ല. മുകളിലെ verdict SOP rule പ്രകാരം ഉറപ്പുള്ളതാണ്.";
          mode = "aadhaar-local";
        }
      }
      return NextResponse.json({ answer, sources: [], mode, aadhaarReport: report });
    }

    /* Document Checklist: editable copy from the Portal catalogue.
       Staff edits apply to this customer only; master is untouched. */
    const services = await catalogueServices();
    const checklistService = findChecklistService(services, question);
    if (checklistService) {
      const { chatbotAllowed } = await loadChatbotPermissions(session);
      if (!chatbotAllowed) {
        return NextResponse.json(
          { error: "Ask AI is turned off for your role. (നിങ്ങളുടെ role-ന് Ask AI OFF ആണ്.)" },
          { status: 403 },
        );
      }
      const checklist = createChecklist(checklistService);
      const seen = new Set<string>();
      const docPool: Array<{ en: string; ml: string }> = [];
      for (const svc of services)
        for (const d of svc.docs) {
          const k = d.en.toLowerCase();
          if (!seen.has(k)) {
            seen.add(k);
            docPool.push(d);
          }
        }
      return NextResponse.json({
        answer:
          `📋 **${checklist.serviceMl}** (${checklist.serviceName}) — document checklist താഴെ. ` +
          "കൊണ്ടുവന്നത് tick ചെയ്യൂ, വേണ്ടത് add/remove ചെയ്യൂ (ഈ customer-ന് മാത്രം), " +
          "ശേഷം Print slip / Copy / WhatsApp.",
        sources: [],
        mode: "checklist",
        checklist,
        docPool,
      });
    }

    /* Tool control: "PDF Editor open ആക്കൂ" opens that tool full-page.
       Deterministic registry matching first; AI only classifies an
       open-command the matcher cannot place, constrained to registry
       ids. Feature Permissions checked before any navigation. */
    if (isOpenIntent(question)) {
      const { permissions, chatbotAllowed } = await loadChatbotPermissions(session);
      if (!chatbotAllowed) {
        return NextResponse.json(
          { error: "Ask AI is turned off for your role. (നിങ്ങളുടെ role-ന് Ask AI OFF ആണ്.)" },
          { status: 403 },
        );
      }
      const openReply = (target: ToolTarget) =>
        NextResponse.json({
          answer: `${target.label} തുറക്കുന്നു…`,
          sources: [],
          mode: "tool-open",
          action: { href: target.href, label: target.label },
        });
      const deniedReply = (target: ToolTarget) =>
        NextResponse.json({
          answer: `ക്ഷമിക്കണം, ${target.label} തുറക്കാൻ നിങ്ങളുടെ role-ന് permission ഇല്ല. Admin Feature Permissions-ൽ ON ആക്കിയാൽ തുറക്കാം.`,
          sources: [],
          mode: "tool-denied",
        });
      const resolved = resolveToolCommand(question, permissions, session.role);
      if (resolved.type === "open") return openReply(resolved.target);
      if (resolved.type === "denied") return deniedReply(resolved.target);
      if (resolved.type === "ambiguous") {
        return NextResponse.json({
          answer: "ഏതാണ് തുറക്കേണ്ടത്? താഴെ ഒന്ന് തിരഞ്ഞെടുക്കൂ 👇",
          sources: [],
          mode: "tool-ambiguous",
          choices: resolved.choices.map((c) => ({
            label: c.label,
            command: `${c.label} open ആക്കൂ`,
          })),
        });
      }
      // Unknown open-command: AI fallback classification, registry ids only.
      const aiChoice = parseAiToolChoice(
        await askGemini(aiClassifyPrompt(question)).catch(() => null),
      );
      if (aiChoice) {
        return aiChoice.href === "/dashboard" ||
          canAccessTool(permissions, aiChoice.permissionName, session.role)
          ? openReply(aiChoice)
          : deniedReply(aiChoice);
      }
      return NextResponse.json({
        answer: TOOL_COMMAND_EXAMPLES,
        sources: [],
        mode: "tool-unknown",
      });
    }

    /* Report control: deterministic server-side engine over real site
       data. Staff see only their own login's data; admin sees all.
       Numbers come from the engine, never from the AI model. */
    const report = parseReportQuestion(question, getIstDayKey());
    if (report) {
      const ctx = await loadReportContext(session);
      if (!ctx.chatbotAllowed) {
        return NextResponse.json(
          { error: "Ask AI is turned off for your role. (നിങ്ങളുടെ role-ന് Ask AI OFF ആണ്.)" },
          { status: 403 },
        );
      }
      if (!ctx.dataAvailable) {
        return NextResponse.json({
          answer:
            report.lang === "en"
              ? "Report data is unavailable right now. Please try again in a little while."
              : "ഇപ്പോൾ report data കിട്ടുന്നില്ല. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും ചോദിക്കൂ.",
          sources: [],
          mode: "report",
        });
      }
      const reply = buildReportReply(ctx.actor, report, question, ctx.data);
      let answer = reply.text;
      let mode = "report";
      if (!reply.refused) {
        const rephrased = await askGemini(
          `Rephrase this staff report reply in the same language and script, friendly and short. ` +
            `Keep EVERY number, amount, name and date exactly as written — do not add, remove or change any number. ` +
            `Reply with the rephrased text only.\n\n${reply.text}`,
        ).catch(() => null);
        if (rephrased && rephrased.length < 1200 && numbersPreserved(reply.text, rephrased)) {
          answer = rephrased;
          mode = "report-ai";
        }
      }
      return NextResponse.json({ answer, sources: [], mode });
    }

    const matches = retrieveServices(services, question, 4);
    const sources = matches.map(({ service: s }) => ({
      name: s.name,
      ml: s.ml,
      portalName: s.portalName || "",
      portalUrl: s.portalUrl || "",
      toolHref: "/portal-websites",
    }));

    const aiAnswer = await askGemini(buildAssistantPrompt(question, matches, history)).catch(
      () => null,
    );
    if (aiAnswer) {
      return NextResponse.json({ answer: aiAnswer, sources, mode: "ai" });
    }
    return NextResponse.json({
      answer: buildLocalAnswer(question, matches),
      sources,
      mode: "local",
    });
  } catch (error) {
    console.error("Staff Assistant failed", error);
    return NextResponse.json(
      { error: "Assistant is unavailable right now. (ഇപ്പോൾ ലഭ്യമല്ല, വീണ്ടും ശ്രമിക്കൂ.)" },
      { status: 502 },
    );
  }
}
