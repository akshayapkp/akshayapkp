/* AI Poster — server-only Gemini helpers.
   The API key stays on the server (never sent to the client or
   logged). Auth + rate-limit patterns follow
   app/api/application-writer/generate/route.ts. */

import { NextResponse } from "next/server";
import { getResumeSession } from "@/lib/resume-auth";
import { AI_UNAVAILABLE_MESSAGE, mapAiError } from "@/app/ai-poster/posterCore";
import { claudeTextModel, openaiTextModel, resolveToolAiKey } from "@/lib/connections-server";
import {
  openAiImageSize,
  parseOpenAiImage,
  type AiProviderId,
} from "@/lib/connections-core";

export const clean = (v: unknown, max = 2000) =>
  typeof v === "string"
    ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max)
    : "";

/* Best-effort per-user rate limit (in-memory; resets on cold
   start). Image generation costs money, so it is tighter. */
const buckets = new Map<string, number[]>();
export function rateLimited(username: string, kind: "content" | "image") {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const max = kind === "image" ? 12 : 40;
  const key = `${kind}:${username}`;
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= max) return true;
  hits.push(now);
  buckets.set(key, hits);
  return false;
}

export type StaffGate =
  | { ok: true; username: string; apiKey: string; provider: AiProviderId }
  | { ok: false; response: NextResponse };

/** Staff session + rate limit + key presence, shared by both routes. */
export async function staffGate(kind: "content" | "image"): Promise<StaffGate> {
  let session = null;
  try {
    session = await getResumeSession();
  } catch (error) {
    console.error("AI Poster session validation failed", error);
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, message: "Login parishodhanayil prasnamundu. Veendum login cheythu try cheyyu." },
        { status: 503 }
      ),
    };
  }
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, message: "Login kaalavadhi kazhinju. Veendum login cheythu try cheyyu." },
        { status: 401 }
      ),
    };
  }
  if (rateLimited(session.username, kind)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          message:
            kind === "image"
              ? "Kurachu samayathinullil orupadu poster undakki. Kurachu kazhinju veendum try cheyyu."
              : "Kurachu samayathinullil orupadu AI content undakki. Kurachu kazhinju veendum try cheyyu.",
        },
        { status: 429 }
      ),
    };
  }
  // Per-tool connection: AI Poster text and image each have their
  // own row in Settings → Connections (own key or main key).
  const resolved = await resolveToolAiKey(
    kind === "image" ? "ai-poster-image" : "ai-poster-text",
  );
  const apiKey = resolved?.apiKey;
  if (!apiKey || !resolved) {
    console.error("AI Poster: AI key not configured (Settings > Connections or server)");
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, message: AI_UNAVAILABLE_MESSAGE },
        { status: 503 }
      ),
    };
  }
  return { ok: true, username: session.username, apiKey, provider: resolved.provider };
}

interface GeminiResult {
  ok: boolean;
  status: number;
  data: any;
  providerMessage: string;
}

async function callGemini(
  apiKey: string,
  model: string,
  body: unknown,
  timeoutMs: number
): Promise<GeminiResult> {
  const upstream = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) +
      ":generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    }
  );
  const data = await upstream.json().catch(() => ({}));
  const providerMessage =
    typeof data?.error?.message === "string" ? data.error.message : "";
  return { ok: upstream.ok, status: upstream.status, data, providerMessage };
}

function errorResponse(
  kind: string,
  model: string,
  r: GeminiResult,
  provider: AiProviderId = "gemini",
) {
  console.error(`AI Poster ${kind} AI failure`, {
    status: r.status,
    provider,
    model,
    message: r.providerMessage || "No provider detail",
  });
  return NextResponse.json(
    { success: false, message: mapAiError(r.status, r.providerMessage, provider) },
    { status: r.status === 429 ? 429 : 502 }
  );
}

export function timeoutResponse() {
  return NextResponse.json(
    { success: false, message: "AI marupadi tharaan vaikunnu. Veendum try cheyyu. (AI is taking too long — try again.)" },
    { status: 504 }
  );
}

export const isTimeout = (e: unknown) =>
  e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");

/** Text generation for poster heading/content. Provider + key come
 *  from the AI Poster text row in Settings → Connections. */
export async function generatePosterText(
  provider: AiProviderId,
  apiKey: string,
  prompt: string,
) {
  if (provider === "claude") {
    const model = await claudeTextModel();
    const upstream = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        temperature: 0.4,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(45000),
      cache: "no-store",
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok)
      return {
        ok: false as const,
        response: errorResponse(
          "content",
          model,
          {
            ok: false,
            status: upstream.status,
            data,
            providerMessage:
              typeof data?.error?.message === "string" ? data.error.message : "",
          },
          "claude",
        ),
      };
    const text = (Array.isArray(data?.content) ? data.content : [])
      .filter((part: { type?: unknown }) => part?.type === "text")
      .map((part: { text?: unknown }) =>
        typeof part?.text === "string" ? part.text : "",
      )
      .join("\n")
      .trim();
    return { ok: true as const, text };
  }
  if (provider === "openai") {
    const model = await openaiTextModel();
    const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + apiKey,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.4,
        max_tokens: 2048,
      }),
      signal: AbortSignal.timeout(45000),
      cache: "no-store",
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok)
      return {
        ok: false as const,
        response: errorResponse(
          "content",
          model,
          {
            ok: false,
            status: upstream.status,
            data,
            providerMessage:
              typeof data?.error?.message === "string" ? data.error.message : "",
          },
          "openai",
        ),
      };
    const text =
      typeof data?.choices?.[0]?.message?.content === "string"
        ? data.choices[0].message.content.trim()
        : "";
    return { ok: true as const, text };
  }
  const model = clean(process.env.GEMINI_MODEL, 100) || "gemini-3.5-flash-lite";
  const r = await callGemini(
    apiKey,
    model,
    {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 2048 },
    },
    45000
  );
  if (!r.ok) return { ok: false as const, response: errorResponse("content", model, r) };
  const text = (r.data?.candidates?.[0]?.content?.parts ?? [])
    .map((part: { text?: string }) => (typeof part?.text === "string" ? part.text : ""))
    .join("\n")
    .trim();
  return { ok: true as const, text };
}

export interface ReferenceImage {
  mimeType: string;
  /** base64, no data: prefix */
  data: string;
}

/** Image generation. Primary model from GEMINI_IMAGE_MODEL
    (default gemini-nano-banana-3, paid tier); if that model is
    not found for this key, fall back once to
    gemini-3.1-flash-image. */
export async function generatePosterImage(
  provider: AiProviderId,
  apiKey: string,
  prompt: string,
  aspect: string,
  reference?: ReferenceImage
) {
  if (provider === "claude") {
    // Claude cannot draw pictures — resolution should never send
    // the image tool here; say so honestly instead of faking.
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          success: false,
          message:
            "Claude cannot draw pictures. Poster picture stays on Gemini or ChatGPT — change it in Settings → Connections.",
        },
        { status: 400 },
      ),
    };
  }
  if (provider === "openai") {
    // ChatGPT image AI (gpt-image). Reference photo goes through
    // the edits endpoint; without one, plain generation.
    const model = clean(process.env.OPENAI_IMAGE_MODEL, 100) || "gpt-image-1";
    const size = openAiImageSize(aspect);
    let upstream: Response;
    if (reference) {
      const form = new FormData();
      form.set("model", model);
      form.set("prompt", prompt);
      form.set("size", size);
      form.set(
        "image",
        new Blob([Buffer.from(reference.data, "base64")], { type: reference.mimeType }),
        "reference.png",
      );
      upstream = await fetch("https://api.openai.com/v1/images/edits", {
        method: "POST",
        headers: { Authorization: "Bearer " + apiKey },
        body: form,
        signal: AbortSignal.timeout(120000),
        cache: "no-store",
      });
    } else {
      upstream = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + apiKey,
        },
        body: JSON.stringify({ model, prompt, size, n: 1 }),
        signal: AbortSignal.timeout(120000),
        cache: "no-store",
      });
    }
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok)
      return {
        ok: false as const,
        response: errorResponse(
          "image",
          model,
          {
            ok: false,
            status: upstream.status,
            data,
            providerMessage:
              typeof data?.error?.message === "string" ? data.error.message : "",
          },
          "openai",
        ),
      };
    const image = parseOpenAiImage(data);
    if (!image) {
      console.error("AI Poster image: no image in OpenAI response", { model });
      return {
        ok: false as const,
        response: NextResponse.json(
          {
            success: false,
            message:
              "AI poster image thannilla. Subject kurachu maatti veendum try cheyyu. (AI returned no image — please reword and try again.)",
          },
          { status: 502 }
        ),
      };
    }
    return { ok: true as const, mimeType: "image/png", data: image, model };
  }
  const primary = clean(process.env.GEMINI_IMAGE_MODEL, 100) || "gemini-nano-banana-3";
  const fallback = "gemini-3.1-flash-image";
  const parts: unknown[] = [{ text: prompt }];
  if (reference) {
    parts.push({ inlineData: { mimeType: reference.mimeType, data: reference.data } });
  }
  const body = {
    contents: [{ role: "user", parts }],
    generationConfig: {
      responseModalities: ["IMAGE"],
      imageConfig: { aspectRatio: aspect },
    },
  };

  let model = primary;
  let r = await callGemini(apiKey, model, body, 120000);
  const modelMissing =
    !r.ok &&
    (r.status === 404 || /model.*(not found|not supported|unknown)/i.test(r.providerMessage));
  if (modelMissing && model !== fallback) {
    console.error("AI Poster image model fallback", { from: model, to: fallback });
    model = fallback;
    r = await callGemini(apiKey, model, body, 120000);
  }
  if (!r.ok) return { ok: false as const, response: errorResponse("image", model, r) };

  const responseParts = r.data?.candidates?.[0]?.content?.parts ?? [];
  for (const part of responseParts) {
    const inline = part?.inlineData || part?.inline_data;
    if (inline?.data) {
      return {
        ok: true as const,
        mimeType: typeof inline.mimeType === "string" ? inline.mimeType : "image/png",
        data: String(inline.data),
        model,
      };
    }
  }
  console.error("AI Poster image: no image part in response", { model });
  return {
    ok: false as const,
    response: NextResponse.json(
      {
        success: false,
        message:
          "AI poster image thannilla. Subject kurachu maatti veendum try cheyyu. (AI returned no image — please reword and try again.)",
      },
      { status: 502 }
    ),
  };
}
