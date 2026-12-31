/* Dummy-data tests for AI Usage & Balance (2026-12-31).
   Run: node scripts/test-ai-usage.mjs
   No real keys, no provider calls — pure logic + mocked shapes. */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  AI_PROVIDER_IDS,
  applyUsageEvent,
  balanceBaseline,
  buildUsageSummaries,
  classifyAiError,
  deriveUsageStatus,
  emptyProviderUsage,
  estimateRemaining,
  extractTokenUsage,
  istDayKey,
  istMonthKey,
  nextDailyReset,
  parseManualBalance,
  parseProviderUsage,
  parseRateLimitHeaders,
  parseResetDurationMs,
} from "../lib/ai-usage-core.ts";
import { AI_PROVIDER_LABEL } from "../lib/connections-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const ev = (over = {}) => ({
  provider: "gemini", tool: "staff-chatbot", model: "gemini-test",
  keyHint: "••••1111", ok: true, errorKind: null,
  tokens: { tokensIn: 100, tokensOut: 50, tokensTotal: 150 },
  rateLimit: null, at: new Date("2026-12-31T04:30:00Z"), // 10:00 IST
  ...over,
});

check("IST day/month buckets at boundaries", () => {
  // 2026-12-31 18:29 UTC = 23:59 IST same day; 18:30 UTC = 2027-01-01 IST.
  assert.equal(istDayKey(new Date("2026-12-31T18:29:00Z")), "2026-12-31");
  assert.equal(istDayKey(new Date("2026-12-31T18:30:00Z")), "2027-01-01");
  assert.equal(istMonthKey(new Date("2026-12-31T18:30:00Z")), "2027-01");
  assert.equal(istMonthKey(new Date("2026-12-01T00:00:00Z")), "2026-12");
});

check("aggregation per provider bucket: today/month/all, tools, models, keys, errors", () => {
  let u = emptyProviderUsage();
  u = applyUsageEvent(u, ev());
  u = applyUsageEvent(u, ev({ tool: "translator", ok: false, errorKind: "quota",
    tokens: { tokensIn: 0, tokensOut: 0, tokensTotal: 0 } }));
  u = applyUsageEvent(u, ev({ at: new Date("2026-11-15T04:30:00Z") })); // last month
  assert.equal(u.days["2026-12-31"].requests, 2);
  assert.equal(u.days["2026-12-31"].ok, 1);
  assert.equal(u.days["2026-12-31"].errors.quota, 1);
  assert.equal(u.days["2026-12-31"].tokensTotal, 150);
  assert.equal(u.months["2026-12"].requests, 2);
  assert.equal(u.months["2026-11"].requests, 1);
  assert.equal(u.allTime.requests, 3);
  assert.equal(u.allTime.tokensIn, 200);
  assert.equal(u.allTime.tools["staff-chatbot"], 2);
  assert.equal(u.allTime.models["gemini-test"], 3);
  assert.equal(u.allTime.keys["••••1111"], 3);
  assert.equal(u.last.ok, true);
  assert.ok(u.trackingSince);
});

check("token extraction per provider shape + missing usage", () => {
  assert.deepEqual(
    extractTokenUsage("gemini", { usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 } }),
    { tokensIn: 10, tokensOut: 5, tokensTotal: 15 });
  assert.deepEqual(
    extractTokenUsage("claude", { usage: { input_tokens: 20, output_tokens: 7 } }),
    { tokensIn: 20, tokensOut: 7, tokensTotal: 27 });
  assert.deepEqual(
    extractTokenUsage("groq", { usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 } }),
    { tokensIn: 3, tokensOut: 4, tokensTotal: 7 });
  assert.deepEqual(extractTokenUsage("openai", {}), { tokensIn: 0, tokensOut: 0, tokensTotal: 0 });
  assert.deepEqual(extractTokenUsage("nvidia", null), { tokensIn: 0, tokensOut: 0, tokensTotal: 0 });
});

check("error classification", () => {
  assert.equal(classifyAiError(429), "quota");
  assert.equal(classifyAiError(402), "quota");
  assert.equal(classifyAiError(400, "insufficient_quota"), "quota");
  assert.equal(classifyAiError(401), "rejected");
  assert.equal(classifyAiError(403), "rejected");
  assert.equal(classifyAiError(0), "network");
  assert.equal(classifyAiError(500), "other");
});

check("rate-limit header parsing: OpenAI/Groq, Claude, missing, Gemini none", () => {
  const now = new Date("2026-12-31T00:00:00Z");
  const openai = parseRateLimitHeaders("openai", {
    "x-ratelimit-remaining-requests": "42",
    "x-ratelimit-remaining-tokens": "9000",
    "x-ratelimit-reset-requests": "6m0s",
  }, now);
  assert.equal(openai.remainingRequests, 42);
  assert.equal(openai.remainingTokens, 9000);
  assert.equal(openai.resetAt, "2026-12-31T00:06:00.000Z");
  const groq = parseRateLimitHeaders("groq", new Headers({
    "x-ratelimit-remaining-requests": "99", "retry-after": "30",
  }), now);
  assert.equal(groq.remainingRequests, 99);
  assert.equal(groq.resetAt, "2026-12-31T00:00:30.000Z");
  const claude = parseRateLimitHeaders("claude", {
    "anthropic-ratelimit-requests-remaining": "10",
    "anthropic-ratelimit-tokens-remaining": "5000",
    "anthropic-ratelimit-requests-reset": "2026-12-31T01:00:00Z",
  }, now);
  assert.equal(claude.remainingTokens, 5000);
  assert.equal(claude.resetAt, "2026-12-31T01:00:00.000Z");
  assert.equal(parseRateLimitHeaders("openai", {}, now), null);
  assert.equal(parseRateLimitHeaders("openai", null, now), null);
  assert.equal(parseRateLimitHeaders("gemini", { "x-ratelimit-remaining-requests": "5" }, now), null);
  assert.equal(parseResetDurationMs("1h2m3s"), 3723000);
  assert.equal(parseResetDurationMs("500ms"), 500);
  assert.equal(parseResetDurationMs("nonsense"), null);
});

check("daily reset computation: Gemini Pacific, Groq UTC, others none", () => {
  const now = new Date("2026-12-31T08:00:00Z"); // 13:30 IST, 00:00 PST
  const gemini = nextDailyReset("gemini", now);
  // Next midnight Pacific = 2027-01-01 08:00 UTC (PST, UTC-8).
  assert.equal(gemini.toISOString(), "2027-01-01T08:00:00.000Z");
  // Summer (PDT, UTC-7): 2026-07-01 12:00 UTC -> next PT midnight 07:00 UTC next day.
  assert.equal(nextDailyReset("gemini", new Date("2026-07-01T12:00:00Z")).toISOString(),
    "2026-07-02T07:00:00.000Z");
  assert.equal(nextDailyReset("groq", now).toISOString(), "2027-01-01T00:00:00.000Z"); // 05:30 IST
  assert.equal(nextDailyReset("openai", now), null);
  assert.equal(nextDailyReset("claude", now), null);
  assert.equal(nextDailyReset("nvidia", now), null);
  assert.equal(nextDailyReset("kilo", now), null); // hourly, not daily
  assert.equal(nextDailyReset("custom", now), null);
});

check("manual balance estimate: requests, tokens, USD with/without cost", () => {
  let u = emptyProviderUsage();
  u = applyUsageEvent(u, ev({ at: new Date("2026-12-30T04:30:00Z") })); // before balance date
  const base = balanceBaseline(u, "2026-12-31");
  assert.equal(base.baselineRequests, 1);
  assert.equal(base.baselineTokens, 150);
  u = applyUsageEvent(u, ev()); // on/after date: 1 request, 150 tokens
  u.balance = { kind: "requests", amount: 100, date: "2026-12-31", costPer1kTokens: null, ...base, setAt: "" };
  let est = estimateRemaining(u);
  assert.equal(est.usedRequests, 1);
  assert.equal(est.remaining, 99);
  u.balance = { kind: "tokens", amount: 1000, date: "2026-12-31", costPer1kTokens: null, ...base, setAt: "" };
  assert.equal(estimateRemaining(u).remaining, 850);
  u.balance = { kind: "usd", amount: 5, date: "2026-12-31", costPer1kTokens: null, ...base, setAt: "" };
  est = estimateRemaining(u);
  assert.equal(est.remaining, null); // never invent prices
  assert.equal(est.usedTokens, 150);
  u.balance = { kind: "usd", amount: 5, date: "2026-12-31", costPer1kTokens: 2, ...base, setAt: "" };
  est = estimateRemaining(u);
  assert.equal(est.spentUsd, 0.3);
  assert.equal(est.remaining, 4.7);
  assert.equal(parseManualBalance({ kind: "usd", amount: -5, date: "2026-12-31" }), null);
  assert.equal(parseManualBalance(null), null);
});

check("status derivation", () => {
  const empty = emptyProviderUsage();
  assert.equal(deriveUsageStatus({ connected: false, usage: empty }), "no-key");
  assert.equal(deriveUsageStatus({ connected: true, usage: empty }), "not-tested");
  const ok = applyUsageEvent(empty, ev());
  assert.equal(deriveUsageStatus({ connected: true, usage: ok }), "working");
  const quota = applyUsageEvent(ok, ev({ ok: false, errorKind: "quota" }));
  assert.equal(deriveUsageStatus({ connected: true, usage: quota }), "limit");
  const rejected = applyUsageEvent(ok, ev({ ok: false, errorKind: "rejected" }));
  assert.equal(deriveUsageStatus({ connected: true, usage: rejected }), "key-problem");
  const network = applyUsageEvent(ok, ev({ ok: false, errorKind: "network" }));
  assert.equal(deriveUsageStatus({ connected: true, usage: network }), "failed");
});

check("summaries auto-appear for every registry provider + balance links", () => {
  const summaries = buildUsageSummaries({}, {}, new Date("2026-12-31T04:30:00Z"));
  assert.deepEqual(summaries.map((x) => x.provider), AI_PROVIDER_IDS);
  assert.deepEqual(AI_PROVIDER_IDS, Object.keys(AI_PROVIDER_LABEL));
  for (const s of summaries) {
    if (s.provider === "custom") assert.equal(s.balanceLink, null);
    else {
      assert.ok(s.balanceLink.url.startsWith("https://"), s.provider);
      assert.ok(s.balanceLink.label.includes("click"), s.provider);
    }
    assert.equal(s.today.requests, 0);
  }
  const gemini = summaries.find((x) => x.provider === "gemini");
  assert.ok(gemini.nextResetAt);
  assert.equal(summaries.find((x) => x.provider === "openai").nextResetAt, null);
});

check("stored usage parsing is defensive", () => {
  assert.equal(parseProviderUsage(null).allTime.requests, 0);
  assert.equal(parseProviderUsage("junk").allTime.requests, 0);
  const parsed = parseProviderUsage({
    days: { "2026-12-31": { requests: 3, tokensTotal: 90, errors: { quota: 1 } }, bad: { requests: 9 } },
    allTime: { requests: 3, tokensTotal: 90 },
    last: { at: "2026-12-31T00:00:00Z", ok: false, errorKind: "quota", tool: "x", model: "y" },
  });
  assert.equal(parsed.days["2026-12-31"].requests, 3);
  assert.equal(parsed.days.bad, undefined);
  assert.equal(parsed.last.errorKind, "quota");
});

check("tracking wired into every AI call path, fire-and-forget", () => {
  const text = readFileSync(new URL("../lib/ai-text-server.ts", import.meta.url), "utf8");
  assert.ok((text.match(/track\(toolId/g) || []).length >= 3, "text branches tracked");
  assert.ok(text.includes("trackNetwork"), "network errors tracked");
  const poster = readFileSync(new URL("../lib/ai-poster-server.ts", import.meta.url), "utf8");
  assert.ok(poster.includes('"ai-poster-image"'), "poster image tracked");
  assert.ok(poster.includes('generateTextAi("ai-poster-text"'), "poster text via tracked helper");
  const server = readFileSync(new URL("../lib/ai-usage-server.ts", import.meta.url), "utf8");
  assert.ok(server.includes("void recordAiUsage"), "fire-and-forget");
  assert.ok(server.includes("catch"), "tracking errors swallowed");
  // No prompt/content fields in the stored event shape.
  const core = readFileSync(new URL("../lib/ai-usage-core.ts", import.meta.url), "utf8");
  assert.ok(!/prompt:|content:|responseText/.test(core), "no content stored");
});

check("kilo usage card auto-appears with counting + balance link", () => {
  let u = emptyProviderUsage();
  u = applyUsageEvent(u, ev({ provider: "kilo", model: "kilo-auto/free", keyHint: "" }));
  const summaries = buildUsageSummaries({ kilo: u }, { kilo: true }, new Date("2026-12-31T04:30:00Z"));
  const kilo = summaries.find((x) => x.provider === "kilo");
  assert.ok(kilo, "kilo summary present via registry");
  assert.equal(kilo.label, "Kilo (Testing)");
  assert.equal(kilo.today.requests, 1);
  assert.equal(kilo.month.tokensTotal, 150);
  assert.equal(kilo.status, "working");
  assert.equal(kilo.balanceLink.url, "https://app.kilo.ai/profile");
  assert.match(kilo.balanceLink.label, /Balance/);
  assert.equal(kilo.nextResetAt, null);
  assert.deepEqual(extractTokenUsage("kilo", { usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 } }),
    { tokensIn: 10, tokensOut: 2, tokensTotal: 12 });
});

console.log(`\n${passed} checks passed`);
