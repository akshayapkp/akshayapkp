import { NextRequest, NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";
import { seedPortalMaster } from "@/app/portal-websites/portalMaster";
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
   Gemini Flash-Lite when GEMINI_API_KEY is set; otherwise (and on
   Gemini failure) a local catalogue answer so staff still get the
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
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const model =
    (typeof process.env.GEMINI_MODEL === "string" && process.env.GEMINI_MODEL.trim().slice(0, 100)) ||
    "gemini-3.5-flash-lite";
  const upstream = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) +
      ":generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 1500 },
      }),
      signal: AbortSignal.timeout(40000),
      cache: "no-store",
    },
  );
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    console.error("Staff Assistant Gemini failure", {
      status: upstream.status,
      model,
      message: typeof data?.error?.message === "string" ? data.error.message : "No provider detail",
    });
    return null;
  }
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.map((p: { text?: string }) => p?.text || "").join("").trim()
    : "";
  return text || null;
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
