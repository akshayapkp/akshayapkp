import "server-only";

/* One text-AI call for every text tool, keyed by tool id so each
 * tool can carry its own provider + key in Settings → Connections
 * (Resume Builder, Application
 * Writer, Translator, Staff Chatbot). Provider + key come from
 * Settings → Connections (stored key first, server/env fallback;
 * ChatGPT/OpenAI only when admin connected it and chose it).
 * Prompts, temperature and token limits stay exactly as each tool
 * set them. AI Poster does NOT use this — it stays on Gemini.
 * Never returns or logs a key value. */

import {
  assertPublicCustomHost,
  claudeTextModel,
  geminiTextModel,
  groqTextModel,
  nvidiaTextModel,
  openaiTextModel,
  resolveToolAiKey,
} from "@/lib/connections-server";
import { customAiEndpoint } from "@/lib/connections-core";
import type { AiProviderId } from "@/lib/connections-core";

export type TextAiResult =
  | { ok: true; text: string; provider: AiProviderId; model: string; truncated: boolean }
  | {
      ok: false;
      provider: AiProviderId | null;
      model: string;
      /** Upstream HTTP status, 0 = network, 503 = not configured. */
      status: number;
      notConfigured: boolean;
      providerMessage: string;
    };

export async function generateTextAi(
  toolId: string,
  prompt: string,
  options: {
    temperature?: number;
    maxOutputTokens?: number;
    timeoutMs?: number;
    /** Tool-specific Gemini model override (e.g. Resume Builder's
     *  pinned Flash-Lite). Ignored when provider is OpenAI. */
    geminiModel?: string;
  } = {},
): Promise<TextAiResult> {
  const resolved = await resolveToolAiKey(toolId);
  if (!resolved)
    return {
      ok: false,
      provider: null,
      model: "",
      status: 503,
      notConfigured: true,
      providerMessage: "",
    };
  const timeoutMs = options.timeoutMs ?? 45000;

  if (resolved.provider === "claude") {
    const model = await claudeTextModel();
    const upstream = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": resolved.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: options.maxOutputTokens ?? 2048,
        ...(options.temperature !== undefined
          ? { temperature: options.temperature }
          : {}),
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok)
      return {
        ok: false,
        provider: "claude",
        model,
        status: upstream.status,
        notConfigured: false,
        providerMessage:
          typeof data?.error?.message === "string" ? data.error.message : "",
      };
    const text = (Array.isArray(data?.content) ? data.content : [])
      .filter((part: { type?: unknown }) => part?.type === "text")
      .map((part: { text?: unknown }) =>
        typeof part?.text === "string" ? part.text : "",
      )
      .join("\n");
    return {
      ok: true,
      text,
      provider: "claude",
      model,
      truncated: data?.stop_reason === "max_tokens",
    };
  }

  if (
    resolved.provider === "openai" ||
    resolved.provider === "groq" ||
    resolved.provider === "nvidia" ||
    resolved.provider === "custom"
  ) {
    // OpenAI-compatible chat completions: ChatGPT, Groq, NVIDIA
    // (testing, per-tool only) and any
    // admin-defined Custom AI (e.g. a company-given endpoint).
    const provider = resolved.provider;
    let endpoint = "https://api.openai.com/v1/chat/completions";
    let model = await openaiTextModel();
    if (provider === "groq") {
      endpoint = "https://api.groq.com/openai/v1/chat/completions";
      model = await groqTextModel();
    } else if (provider === "nvidia") {
      endpoint = "https://integrate.api.nvidia.com/v1/chat/completions";
      model = await nvidiaTextModel();
    } else if (provider === "custom") {
      if (!resolved.custom)
        return {
          ok: false,
          provider,
          model: "",
          status: 503,
          notConfigured: true,
          providerMessage: "",
        };
      const guard = await assertPublicCustomHost(resolved.custom);
      if (!guard.ok)
        return {
          ok: false,
          provider,
          model: resolved.custom.model,
          status: 400,
          notConfigured: false,
          providerMessage: guard.message,
        };
      endpoint = customAiEndpoint(resolved.custom.baseUrl, "chat");
      model = resolved.custom.model;
    }
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + resolved.apiKey,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        ...(options.temperature !== undefined
          ? { temperature: options.temperature }
          : {}),
        ...(options.maxOutputTokens !== undefined
          ? { max_tokens: options.maxOutputTokens }
          : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
      redirect: "error",
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok)
      return {
        ok: false,
        provider,
        model,
        status: upstream.status,
        notConfigured: false,
        providerMessage:
          typeof data?.error?.message === "string" ? data.error.message : "",
      };
    const text =
      typeof data?.choices?.[0]?.message?.content === "string"
        ? data.choices[0].message.content
        : "";
    return {
      ok: true,
      text,
      provider,
      model,
      truncated: data?.choices?.[0]?.finish_reason === "length",
    };
  }

  const model = options.geminiModel || geminiTextModel();
  const upstream = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) +
      ":generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": resolved.apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          ...(options.temperature !== undefined
            ? { temperature: options.temperature }
            : {}),
          ...(options.maxOutputTokens !== undefined
            ? { maxOutputTokens: options.maxOutputTokens }
            : {}),
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    },
  );
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok)
    return {
      ok: false,
      provider: "gemini",
      model,
      status: upstream.status,
      notConfigured: false,
      providerMessage:
        typeof data?.error?.message === "string" ? data.error.message : "",
    };
  const text = (data?.candidates?.[0]?.content?.parts ?? [])
    .map((part: { text?: unknown }) => (typeof part?.text === "string" ? part.text : ""))
    .join("\n");
  return {
    ok: true,
    text,
    provider: "gemini",
    model,
    truncated: data?.candidates?.[0]?.finishReason === "MAX_TOKENS",
  };
}
