import { NextRequest, NextResponse } from "next/server";
import { generateTextAi } from "@/lib/ai-text-server";
import { seedPortalMaster } from "@/app/portal-websites/portalMaster";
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

function catalogueServices(): AssistantService[] {
  const master = seedPortalMaster();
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

    const matches = retrieveServices(catalogueServices(), question, 4);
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
