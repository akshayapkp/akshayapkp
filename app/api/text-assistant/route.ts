import { NextRequest, NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";
import {
  AI_UNAVAILABLE_MESSAGE,
  LOCAL_GRAMMAR_NOTE,
  buildAiPrompt,
  friendlyAiError,
  localGrammarFix,
  parseGeminiText,
  type AiAction,
} from "./textAssistantCore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Action = "translate" | AiAction;

/* Staff auth + best-effort per-user rate limit, same pattern as
   app/api/application-writer/generate. Translation auto-runs while
   typing, so its bucket is more generous than the AI actions. */
const rateBuckets = new Map<string, number[]>();
function rateLimited(username: string, kind: "translate" | "ai") {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const max = kind === "translate" ? 180 : 40;
  const key = `${kind}:${username}`;
  const hits = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= max) return true;
  hits.push(now);
  rateBuckets.set(key, hits);
  return false;
}

function languageCode(language: string) {
  return language === "Malayalam" ? "ml" : "en";
}

function splitIntoRequests(text: string, maxBytes = 450) {
  const encoder = new TextEncoder();
  const parts: string[] = [];

  // Split paragraphs/sentences first, then split oversized pieces by Unicode code points.
  const pieces = text.split(/(?<=[.!?。！？])\s+|\n+/).filter(Boolean);

  for (const piece of pieces) {
    let current = "";
    for (const char of Array.from(piece)) {
      const candidate = current + char;
      if (encoder.encode(candidate).length > maxBytes && current) {
        parts.push(current);
        current = char;
      } else {
        current = candidate;
      }
    }
    if (current) parts.push(current);
  }

  return parts.length ? parts : [text];
}

async function translateChunk(text: string, source: string, target: string) {
  const url = new URL("https://api.mymemory.translated.net/get");
  url.searchParams.set("q", text);
  url.searchParams.set("langpair", `${source}|${target}`);

  const response = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  const data = await response.json();

  if (!response.ok || data?.responseStatus !== 200) {
    throw new Error(data?.responseDetails || "Free translation service is temporarily unavailable.");
  }

  const translated = data?.responseData?.translatedText;
  if (!translated) throw new Error("Translation result was empty.");

  return String(translated);
}

async function translateWithMyMemory(text: string, sourceLanguage: string, targetLanguage: string) {
  const source = languageCode(sourceLanguage);
  const target = languageCode(targetLanguage);

  if (source === target) return text;

  const chunks = splitIntoRequests(text);
  const translated: string[] = [];

  for (const chunk of chunks) {
    translated.push(await translateChunk(chunk, source, target));
  }

  return translated.join(" ");
}

/* Improve/Formal/Simple/Explain/Summarize/Grammar via Gemini, same
   key/model/error pattern as Application Writer. Returns null when
   no key is configured so the caller can be honest instead of
   faking a result. */
async function runAiAction(action: AiAction, text: string) {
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
        contents: [{ role: "user", parts: [{ text: buildAiPrompt(action, text) }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 4096 },
      }),
      signal: AbortSignal.timeout(45000),
      cache: "no-store",
    }
  );
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const message = typeof data?.error?.message === "string" ? data.error.message : "No provider detail";
    console.error("Text Assistant Gemini failure", { status: upstream.status, model, message });
    throw Object.assign(new Error(friendlyAiError(upstream.status, message)), {
      status: upstream.status === 429 ? 429 : 502,
    });
  }
  const content = parseGeminiText(data);
  if (!content) throw Object.assign(new Error(AI_UNAVAILABLE_MESSAGE), { status: 502 });
  return content;
}

export async function POST(req: NextRequest) {
  let session = null;
  try {
    session = await getResumeSession();
  } catch (error) {
    console.error("Text Assistant session validation failed", error);
    return NextResponse.json(
      { error: "Login check failed. Please log in again and retry. (വീണ്ടും ലോഗിൻ ചെയ്ത് ശ്രമിക്കുക.)" },
      { status: 503 }
    );
  }
  if (!session) {
    return NextResponse.json(
      { error: "Login expired. Please log in again and retry. (ലോഗിൻ കാലാവധി കഴിഞ്ഞു; വീണ്ടും ലോഗിൻ ചെയ്യുക.)" },
      { status: 401 }
    );
  }

  try {
    const { text, action, sourceLanguage, targetLanguage } = await req.json();

    if (typeof text !== "string" || !text.trim()) {
      return NextResponse.json({ error: "Please enter some text." }, { status: 400 });
    }

    const validActions: Action[] = [
      "translate", "grammar", "improve", "formal", "simple", "explain", "summarize",
    ];

    if (!validActions.includes(action as Action)) {
      return NextResponse.json({ error: "Invalid action." }, { status: 400 });
    }

    if (rateLimited(session.username, action === "translate" ? "translate" : "ai")) {
      return NextResponse.json(
        { error: "Too many requests in a short time. Please wait a little and try again." },
        { status: 429 }
      );
    }

    if (action === "translate") {
      if (text.length > 4500) {
        return NextResponse.json(
          { error: "For the free translator, please keep each translation under 4,500 characters." },
          { status: 413 }
        );
      }

      try {
        const result = await translateWithMyMemory(
          text,
          sourceLanguage || "English",
          targetLanguage || "Malayalam"
        );
        return NextResponse.json({ result, mode: "free" });
      } catch (error) {
        return NextResponse.json(
          { error: error instanceof Error ? error.message : "Free translation failed." },
          { status: 502 }
        );
      }
    }

    if (text.length > 8000) {
      return NextResponse.json(
        { error: "Please keep AI text tools under 8,000 characters at a time." },
        { status: 413 }
      );
    }

    try {
      const result = await runAiAction(action as AiAction, text);
      if (result !== null) return NextResponse.json({ result, mode: "ai" });
      // No Gemini key configured: never fake Improve/Formal/etc.
      if (action === "grammar") {
        return NextResponse.json({
          result: localGrammarFix(text),
          mode: "local",
          note: LOCAL_GRAMMAR_NOTE,
        });
      }
      console.error("Text Assistant: GEMINI_API_KEY missing");
      return NextResponse.json({ error: AI_UNAVAILABLE_MESSAGE }, { status: 503 });
    } catch (error) {
      const status = (error as { status?: number })?.status;
      const timeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      if (action === "grammar") {
        // Honest labelled fallback rather than a dead end.
        return NextResponse.json({
          result: localGrammarFix(text),
          mode: "local",
          note: LOCAL_GRAMMAR_NOTE,
        });
      }
      return NextResponse.json(
        { error: timeout ? AI_UNAVAILABLE_MESSAGE : error instanceof Error ? error.message : AI_UNAVAILABLE_MESSAGE },
        { status: timeout ? 504 : status || 502 }
      );
    }
  } catch {
    return NextResponse.json({ error: "Text processing failed." }, { status: 500 });
  }
}
