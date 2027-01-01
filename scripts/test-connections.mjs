/* Dummy-data tests for Settings → Connections (2026-12-30).
   Run: node scripts/test-connections.mjs
   Fake keys only; provider test uses an injected mock fetch —
   no real Gemini/OpenAI/Drive calls. */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  customAiEndpoint,
  isPrivateIpAddress,
  validateCustomAiConfig,
  DRIVE_LEGACY_CHANGE_ACCOUNT_PATH,
  DRIVE_MAIN_CHANGE_ACCOUNT_PATH,
  decryptConnectionSecret,
  encryptConnectionSecret,
  maskApiKey,
  openAiImageSize,
  parseOpenAiImage,
  resolveGeminiKey,
  resolveTextAi,
  resolveToolAi,
  testAiConnection,
  validateApiKeyFormat,
  cleanKeyName,
  parseSavedKeyRowId,
  savedKeyRowId,
} from "../lib/connections-core.ts";
import { PERMISSION_CATALOG, permissionForPath } from "../lib/feature-permissions.ts";
import { aiConnectionFeatures } from "../lib/site-features.ts";

let passed = 0;
const check = (name, fn) => { const r = fn(); if (r?.then) return r.then(() => { passed++; console.log("ok -", name); }); passed++; console.log("ok -", name); };

const DUMMY_GEMINI = "AIzaDummyKeyForTestsOnly1234567890abcd";
const DUMMY_OPENAI = "sk-dummykeyfortestsonly1234567890";
const DUMMY_CLAUDE = "sk-ant-DummyClaudeKeyForTestsOnly1234567890";
const DUMMY_GROQ = "gsk_DummyGroqKeyForTestsOnly1234567890";
const DUMMY_NVIDIA = "nvapi-DummyNvidiaKeyForTestsOnly1234567890";
const DUMMY_KILO = "kilo_pat_DummyKiloKeyForTestsOnly1234567890";
const DUMMY_CUSTOM = "dummy-custom-key-for-tests-1234567890";
const DUMMY_CUSTOM_CONFIG = {
  name: "Company AI (dummy)",
  baseUrl: "https://api.example.com/v1",
  model: "dummy-model-1",
};
const SECRET = "dummy-encryption-secret-for-tests-0123456789";

check("key format validation", () => {
  assert.equal(validateApiKeyFormat("gemini", "  " + DUMMY_GEMINI + " "), DUMMY_GEMINI);
  assert.equal(validateApiKeyFormat("gemini", "AQ.dummy-new-style-key-1234567890"), "AQ.dummy-new-style-key-1234567890");
  assert.equal(validateApiKeyFormat("gemini", "short"), null);
  assert.equal(validateApiKeyFormat("gemini", "has spaces in this dummy key value"), null);
  assert.equal(validateApiKeyFormat("openai", DUMMY_OPENAI), DUMMY_OPENAI);
  assert.equal(validateApiKeyFormat("openai", DUMMY_GEMINI), null);
  assert.equal(validateApiKeyFormat("openai", 42), null);
  assert.equal(validateApiKeyFormat("claude", DUMMY_CLAUDE), DUMMY_CLAUDE);
  assert.equal(validateApiKeyFormat("claude", DUMMY_OPENAI), null);
  assert.equal(validateApiKeyFormat("claude", DUMMY_GEMINI), null);
  assert.equal(validateApiKeyFormat("groq", DUMMY_GROQ), DUMMY_GROQ);
  assert.equal(validateApiKeyFormat("groq", DUMMY_OPENAI), null);
  assert.equal(validateApiKeyFormat("nvidia", DUMMY_NVIDIA), DUMMY_NVIDIA);
  assert.equal(validateApiKeyFormat("nvidia", DUMMY_OPENAI), null);
  assert.equal(validateApiKeyFormat("kilo", DUMMY_KILO), DUMMY_KILO);
  assert.equal(validateApiKeyFormat("kilo", "has spaces in this dummy key value"), null);
  assert.equal(validateApiKeyFormat("custom", DUMMY_CUSTOM), DUMMY_CUSTOM);
  assert.equal(validateApiKeyFormat("custom", "short"), null);
  assert.equal(validateApiKeyFormat("custom", "has spaces in key"), null);
});

check("mask shows last 4 only", () => {
  assert.equal(maskApiKey(DUMMY_GEMINI), "••••abcd");
  assert.ok(!maskApiKey(DUMMY_GEMINI).includes("Dummy"));
});

check("encryption round-trip, ciphertext hides key, wrong secret fails", () => {
  const stored = encryptConnectionSecret(DUMMY_GEMINI, SECRET);
  assert.ok(stored.startsWith("v1."));
  assert.ok(!stored.includes(DUMMY_GEMINI));
  assert.ok(!stored.includes("Dummy"));
  assert.equal(decryptConnectionSecret(stored, SECRET), DUMMY_GEMINI);
  assert.throws(() => decryptConnectionSecret(stored, SECRET + "-wrong"));
  assert.throws(() => encryptConnectionSecret(DUMMY_GEMINI, "too-short"));
  assert.throws(() => decryptConnectionSecret("not-a-ciphertext", SECRET));
});

check("provider resolution: stored beats server, remove falls back", () => {
  // Stored Gemini wins over server Gemini.
  assert.deepEqual(
    resolveTextAi({ preference: "gemini", geminiStored: "stored-g", geminiServer: "server-g" }),
    { provider: "gemini", apiKey: "stored-g", source: "stored" });
  // Removed stored key -> server key again.
  assert.deepEqual(
    resolveTextAi({ preference: "gemini", geminiStored: null, geminiServer: "server-g" }),
    { provider: "gemini", apiKey: "server-g", source: "server" });
  // OpenAI chosen + connected -> OpenAI.
  assert.deepEqual(
    resolveTextAi({ preference: "openai", geminiServer: "server-g", openaiStored: "stored-o" }),
    { provider: "openai", apiKey: "stored-o", source: "stored" });
  // OpenAI chosen but no OpenAI key -> Gemini, tools never break.
  assert.deepEqual(
    resolveTextAi({ preference: "openai", geminiServer: "server-g" }),
    { provider: "gemini", apiKey: "server-g", source: "server" });
  // Claude chosen + connected -> Claude; no Claude key -> Gemini.
  assert.deepEqual(
    resolveTextAi({ preference: "claude", geminiServer: "server-g", claudeStored: "stored-c" }),
    { provider: "claude", apiKey: "stored-c", source: "stored" });
  assert.deepEqual(
    resolveTextAi({ preference: "claude", geminiServer: "server-g" }),
    { provider: "gemini", apiKey: "server-g", source: "server" });
  // Nothing connected -> null (honest not-configured, no fake AI).
  assert.equal(resolveTextAi({ preference: "gemini" }), null);
  // Poster resolution is Gemini-only.
  assert.deepEqual(resolveGeminiKey({ stored: "stored-g", server: "server-g" }),
    { provider: "gemini", apiKey: "stored-g", source: "stored" });
  assert.deepEqual(resolveGeminiKey({ server: "server-g" }),
    { provider: "gemini", apiKey: "server-g", source: "server" });
  assert.equal(resolveGeminiKey({}), null);
});

await check("test connection (mock): key in header only, never in result", async () => {
  const seen = [];
  const mockOk = async (url, init) => { seen.push({ url, init }); return { ok: true, status: 200, json: async () => ({}) }; };
  const g = await testAiConnection("gemini", DUMMY_GEMINI, mockOk);
  assert.equal(g.ok, true);
  assert.equal(seen[0].init.headers["x-goog-api-key"], DUMMY_GEMINI);
  assert.ok(!JSON.stringify(g).includes(DUMMY_GEMINI));
  const o = await testAiConnection("openai", DUMMY_OPENAI, mockOk);
  assert.equal(o.ok, true);
  assert.equal(seen[1].init.headers.Authorization, "Bearer " + DUMMY_OPENAI);
  assert.ok(!JSON.stringify(o).includes(DUMMY_OPENAI));
  const c = await testAiConnection("claude", DUMMY_CLAUDE, mockOk);
  assert.equal(c.ok, true);
  assert.match(seen[2].url, /api\.anthropic\.com\/v1\/models/);
  assert.equal(seen[2].init.headers["x-api-key"], DUMMY_CLAUDE);
  assert.ok(seen[2].init.headers["anthropic-version"]);
  assert.ok(!JSON.stringify(c).includes(DUMMY_CLAUDE));

  const mock401 = async () => ({ ok: false, status: 401, json: async () => ({}) });
  const bad = await testAiConnection("gemini", DUMMY_GEMINI, mock401);
  assert.equal(bad.ok, false);
  assert.match(bad.message, /rejected/);
  const mock429 = async () => ({ ok: false, status: 429, json: async () => ({}) });
  assert.match((await testAiConnection("openai", DUMMY_OPENAI, mock429)).message, /credit\/quota/);
  const mockDown = async () => { throw new Error("network"); };
  assert.equal((await testAiConnection("gemini", DUMMY_GEMINI, mockDown)).ok, false);
});

check("registry: Connections admin-only default, route gated, card present", () => {
  const row = PERMISSION_CATALOG.find((i) => i.featureName === "Connections");
  assert.ok(row, "Connections permission exists");
  assert.deepEqual(
    [row.accountantAccess, row.staffAccess, row.onlineStaffAccess],
    [false, false, false]);
  assert.equal(permissionForPath("/dashboard/settings/connections"), "Connections");
  // Public surfaces stay ungated.
  assert.equal(permissionForPath("/"), null);
  assert.equal(permissionForPath("/tv"), null);
});

check("drive change-account paths use account picker flows", () => {
  assert.equal(DRIVE_MAIN_CHANGE_ACCOUNT_PATH, "/api/print-station/drive/auth");
  assert.match(DRIVE_LEGACY_CHANGE_ACCOUNT_PATH, /returnTo=\/dashboard\/settings\/connections/);
  const mainAuth = readFileSync("app/api/print-station/drive/auth/route.ts", "utf8");
  assert.match(mainAuth, /prompt", "consent select_account"/);
  const legacyAuth = readFileSync("app/api/google-drive/auth/route.ts", "utf8");
  assert.match(legacyAuth, /prompt", "consent select_account"/);
});

check("API + UI never expose full keys; admin-only; migration locked down", () => {
  const api = readFileSync("app/api/connections/route.ts", "utf8");
  assert.match(api, /requireConnectionsAdmin/);
  assert.ok(!api.includes("secret_ciphertext"), "status payload must not carry ciphertext");
  const page = readFileSync("app/dashboard/settings/connections/page.tsx", "utf8");
  assert.ok(!page.includes("secret_ciphertext"));
  assert.match(page, /type="password"/);
  const server = readFileSync("lib/connections-server.ts", "utf8");
  assert.ok(!/console\.(log|error)\([^)]*apiKey/.test(server), "no key logging");
  const migration = readFileSync("supabase/migrations/202612300001_site_connections.sql", "utf8");
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all on public\.site_connections from anon, authenticated/);
  assert.match(migration, /revoke all on public\.site_connection_audit from anon, authenticated/);
});

check("every Gemini call site resolves through Connections helper", () => {
  for (const file of [
    "app/api/resume-builder/ai-summary/route.ts",
    "app/api/resume-builder/ai-tools/route.ts",
    "app/api/text-assistant/route.ts",
    "app/api/application-writer/generate/route.ts",
    "app/api/staff-assistant/route.ts",
  ]) {
    const src = readFileSync(file, "utf8");
    assert.match(src, /generateTextAi/, file);
    assert.ok(!src.includes("process.env.GEMINI_API_KEY"), file);
  }
  const poster = readFileSync("lib/ai-poster-server.ts", "utf8");
  assert.match(poster, /resolveToolAiKey/);
  assert.ok(!poster.includes("process.env.GEMINI_API_KEY"));
});


check("per-tool: own key wins for that tool only, main otherwise", () => {
  const main = { provider: "gemini", apiKey: "main-g", source: "stored" };
  // Poster image with own ChatGPT key; other tools keep main Gemini.
  assert.deepEqual(
    resolveToolAi({ toolMode: "own", toolProvider: "openai", toolKey: "poster-o", main }),
    { provider: "openai", apiKey: "poster-o", source: "tool" });
  assert.deepEqual(
    resolveToolAi({ toolMode: "main", toolProvider: "openai", toolKey: "poster-o", main }),
    main);
  assert.deepEqual(resolveToolAi({ toolMode: "own", toolProvider: "openai", toolKey: null, main }), main);
  assert.equal(resolveToolAi({ toolMode: "main", main: null }), null);
});

check("two Gemini accounts: different tools hold different Gemini keys at once", () => {
  const main = { provider: "gemini", apiKey: "main-gemini-key", source: "stored" };
  // Irfan has two Gemini accounts (two emails): Resume Builder gets the
  // first account's Gemini key, AI Poster the second account's — same
  // provider, different keys, resolved independently at the same time.
  const resume = resolveToolAi({
    toolMode: "own", toolProvider: "gemini", toolKey: "gemini-key-account-1-1111", main,
  });
  const poster = resolveToolAi({
    toolMode: "own", toolProvider: "gemini", toolKey: "gemini-key-account-2-2222", main,
  });
  assert.deepEqual(resume, { provider: "gemini", apiKey: "gemini-key-account-1-1111", source: "tool" });
  assert.deepEqual(poster, { provider: "gemini", apiKey: "gemini-key-account-2-2222", source: "tool" });
  assert.notEqual(resume.apiKey, poster.apiKey);
  // A third tool left on "Use main key" still gets the shared main key.
  assert.deepEqual(resolveToolAi({ toolMode: "main", main }), main);
});

check("staff chatbot has its own Connections card and resolves per-tool", () => {
  const rows = aiConnectionFeatures();
  const chatbot = rows.find((r) => r.toolId === "staff-chatbot");
  assert.ok(chatbot, "staff-chatbot row exists");
  assert.match(chatbot.label, /Chatbot/);
  assert.match(chatbot.help, /Ask AI/);
  const route = readFileSync("app/api/staff-assistant/route.ts", "utf8");
  assert.match(route, /generateTextAi\("staff-chatbot"/);
});

check("claude per-tool: text tool own Claude key, image never Claude", () => {
  const main = { provider: "gemini", apiKey: "main-g", source: "stored" };
  assert.deepEqual(
    resolveToolAi({ toolMode: "own", toolProvider: "claude", toolKey: "tool-c", main }),
    { provider: "claude", apiKey: "tool-c", source: "tool" });
  // Server guard + UI honesty are in code: image tool rejects Claude.
  const server = readFileSync("lib/connections-server.ts", "utf8");
  assert.match(server, /This AI cannot draw pictures/);
  assert.match(server, /kind === "image" &&/);
  const page = readFileSync("app/dashboard/settings/connections/page.tsx", "utf8");
  assert.match(page, /How to get the key/);
  assert.match(page, /aistudio\.google\.com\/apikey/);
  assert.match(page, /platform\.openai\.com\/api-keys/);
  assert.match(page, /platform\.claude\.com\/settings\/keys/);
  assert.match(page, /never share it or send it in chat/);
  assert.match(page, /Custom AI/);
  assert.match(readFileSync("lib/site-features.ts", "utf8"), /Staff AI Chatbot \(Ask AI\)/);
  const textServer = readFileSync("lib/ai-text-server.ts", "utf8");
  assert.match(textServer, /api\.anthropic\.com\/v1\/messages/);
});

check("direct Get API key buttons: main cards + per-tool, billing where certain", () => {
  const page = readFileSync("app/dashboard/settings/connections/page.tsx", "utf8");
  // Official key pages for every provider with a public key page.
  assert.match(page, /https:\/\/aistudio\.google\.com\/apikey/);
  assert.match(page, /https:\/\/platform\.openai\.com\/api-keys/);
  assert.match(page, /https:\/\/platform\.claude\.com\/settings\/keys/);
  assert.match(page, /https:\/\/console\.groq\.com\/keys/);
  // Billing only where the URL is certain (OpenAI + Claude; Gemini/Groq none).
  assert.match(page, /https:\/\/platform\.openai\.com\/settings\/organization\/billing\/overview/);
  assert.match(page, /https:\/\/platform\.claude\.com\/settings\/billing/);
  assert.equal((page.match(/billingUrl:/g) || []).length, 2);
  // One shared button component, used on main cards AND per-tool Step 2.
  assert.match(page, /function GetApiKeyButtons/);
  assert.ok((page.match(/<GetApiKeyButtons provider=\{provider\} \/>/g) || []).length >= 2);
  assert.match(page, /Get \{PROVIDER_LABEL\[provider\]\} API key/);
  assert.match(page, /target="_blank"/);
  assert.match(page, /rel="noreferrer"/);
  // Custom AI has no fake link: component renders nothing without a url,
  // and the old plain-text Groq key hint is gone.
  assert.match(page, /if \(!help\.url\) return null/);
  assert.ok(!page.includes("Key: console.groq.com/keys"));
});

check("chatgpt image helpers", () => {
  assert.equal(openAiImageSize("1:1"), "1024x1024");
  assert.equal(openAiImageSize("3:4"), "1024x1536");
  assert.equal(openAiImageSize("9:16"), "1024x1536");
  assert.equal(parseOpenAiImage({ data: [{ b64_json: "abc" }] }), "abc");
  assert.equal(parseOpenAiImage({ data: [] }), null);
  assert.equal(parseOpenAiImage(null), null);
});

check("guard: every AI call site tool id is registered with a Connections row", () => {
  const rows = aiConnectionFeatures();
  const ids = rows.map((r) => r.toolId);
  assert.deepEqual(ids.sort(), [
    "ai-poster-image", "ai-poster-text", "application-writer",
    "mascot-buddy", "resume-builder", "staff-chatbot", "tips-aadhaar-ai", "translator",
  ]);
  for (const row of rows) {
    assert.ok(row.label && row.help, row.toolId);
    assert.ok(row.kind === "text" || row.kind === "image", row.toolId);
  }
  // Scan call sites: generateTextAi("<toolId>", ...) and poster gate ids.
  const files = [
    "app/api/resume-builder/ai-summary/route.ts",
    "app/api/resume-builder/ai-tools/route.ts",
    "app/api/text-assistant/route.ts",
    "app/api/application-writer/generate/route.ts",
    "app/api/staff-assistant/route.ts",
    "lib/ai-poster-server.ts",
    "app/api/mascot-smart-comments/route.ts",
    "app/api/tips-aadhaar/route.ts",
  ];
  const used = new Set();
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/generateTextAi\(\s*"([a-z0-9-]+)"/g)) used.add(m[1]);
    for (const m of src.matchAll(/"(ai-poster-(?:text|image))"/g)) used.add(m[1]);
    assert.ok(!src.includes("process.env.GEMINI_API_KEY"), file);
    assert.ok(!src.includes("process.env.OPENAI_API_KEY"), file);
  }
  for (const id of used) assert.ok(ids.includes(id), "unregistered AI tool id: " + id);
  for (const id of ids) assert.ok(used.has(id), "registered AI row with no call site: " + id);
});


check("groq + custom main resolution", () => {
  assert.deepEqual(
    resolveTextAi({ preference: "groq", geminiServer: "server-g", groqStored: "stored-gr" }),
    { provider: "groq", apiKey: "stored-gr", source: "stored" });
  // Groq chosen but no Groq key -> Gemini fallback, tools never break.
  assert.deepEqual(
    resolveTextAi({ preference: "groq", geminiServer: "server-g" }),
    { provider: "gemini", apiKey: "server-g", source: "server" });
  assert.deepEqual(
    resolveTextAi({
      preference: "custom",
      geminiServer: "server-g",
      customStored: "stored-cu",
      customConfig: DUMMY_CUSTOM_CONFIG,
    }),
    { provider: "custom", apiKey: "stored-cu", source: "stored", custom: DUMMY_CUSTOM_CONFIG });
  // Custom key without config never resolves.
  assert.deepEqual(
    resolveTextAi({ preference: "custom", geminiServer: "server-g", customStored: "stored-cu" }),
    { provider: "gemini", apiKey: "server-g", source: "server" });
});

check("groq + custom per-tool resolution; poster picture rejects them", () => {
  const main = { provider: "gemini", apiKey: "main-g", source: "stored" };
  assert.deepEqual(
    resolveToolAi({ toolMode: "own", toolProvider: "groq", toolKey: "tool-gr", main }),
    { provider: "groq", apiKey: "tool-gr", source: "tool" });
  assert.deepEqual(
    resolveToolAi({
      toolMode: "own", toolProvider: "custom", toolKey: "tool-cu",
      toolCustom: DUMMY_CUSTOM_CONFIG, main,
    }),
    { provider: "custom", apiKey: "tool-cu", source: "tool", custom: DUMMY_CUSTOM_CONFIG });
  // Custom without config falls back to main.
  assert.deepEqual(
    resolveToolAi({ toolMode: "own", toolProvider: "custom", toolKey: "tool-cu", main }),
    main);
  // Server + UI guards: image tool never Groq/Custom/Claude.
  const server = readFileSync("lib/connections-server.ts", "utf8");
  assert.match(server, /kind === "image" && provider !== "gemini" && provider !== "openai"/);
  assert.match(server, /Poster picture stays on Gemini or ChatGPT/);
  const poster = readFileSync("lib/ai-poster-server.ts", "utf8");
  assert.match(poster, /provider !== "gemini" && provider !== "openai"/);
  const page = readFileSync("app/dashboard/settings/connections/page.tsx", "utf8");
  assert.match(page, /Claude, Groq, NVIDIA, Kilo and Custom AI cannot draw pictures/);
  assert.match(page, /console\.groq\.com\/keys/);
  assert.match(page, /100 requests a day per model/);
  assert.match(page, /Custom AI — other company/);
  assert.match(page, /Ask them for 4 things: endpoint base URL \(https\), model name/);
});

check("custom base URL validation + SSRF blocks", () => {
  assert.deepEqual(validateCustomAiConfig(DUMMY_CUSTOM_CONFIG), DUMMY_CUSTOM_CONFIG);
  assert.deepEqual(
    validateCustomAiConfig({ name: "X", baseUrl: "https://api.example.com", model: "m1" }),
    { name: "X", baseUrl: "https://api.example.com", model: "m1" });
  assert.equal(validateCustomAiConfig({ ...DUMMY_CUSTOM_CONFIG, baseUrl: "http://api.example.com/v1" }), null);
  assert.equal(validateCustomAiConfig({ ...DUMMY_CUSTOM_CONFIG, baseUrl: "https://localhost/v1" }), null);
  assert.equal(validateCustomAiConfig({ ...DUMMY_CUSTOM_CONFIG, baseUrl: "https://127.0.0.1/v1" }), null);
  assert.equal(validateCustomAiConfig({ ...DUMMY_CUSTOM_CONFIG, baseUrl: "https://192.168.1.10/v1" }), null);
  assert.equal(validateCustomAiConfig({ ...DUMMY_CUSTOM_CONFIG, baseUrl: "https://10.0.0.5/v1" }), null);
  assert.equal(validateCustomAiConfig({ ...DUMMY_CUSTOM_CONFIG, baseUrl: "https://169.254.169.254/latest" }), null);
  assert.equal(validateCustomAiConfig({ ...DUMMY_CUSTOM_CONFIG, baseUrl: "https://metadata.google.internal/v1" }), null);
  assert.equal(validateCustomAiConfig({ ...DUMMY_CUSTOM_CONFIG, baseUrl: "https://intranet/v1" }), null);
  assert.equal(validateCustomAiConfig({ ...DUMMY_CUSTOM_CONFIG, baseUrl: "https://user:pass@api.example.com/v1" }), null);
  assert.equal(validateCustomAiConfig({ ...DUMMY_CUSTOM_CONFIG, baseUrl: "https://api.example.com/v1?x=1" }), null);
  assert.equal(validateCustomAiConfig({ ...DUMMY_CUSTOM_CONFIG, model: "bad model!" }), null);
  assert.equal(validateCustomAiConfig({ name: "", baseUrl: "https://api.example.com", model: "m" }), null);
  assert.equal(isPrivateIpAddress("8.8.8.8"), false);
  assert.equal(isPrivateIpAddress("172.16.0.1"), true);
  assert.equal(isPrivateIpAddress("::1"), true);
  assert.equal(isPrivateIpAddress("fe80::1"), true);
  assert.equal(customAiEndpoint("https://api.example.com/v1", "chat"), "https://api.example.com/v1/chat/completions");
  assert.equal(customAiEndpoint("https://api.example.com", "chat"), "https://api.example.com/v1/chat/completions");
  assert.equal(customAiEndpoint("https://api.example.com/v1/chat/completions", "models"), "https://api.example.com/v1/models");
  // Server DNS guard + redirect refusal are wired in.
  const server = readFileSync("lib/connections-server.ts", "utf8");
  assert.match(server, /assertPublicCustomHost/);
  assert.match(server, /lookup\(host, \{ all: true \}\)/);
  const text = readFileSync("lib/ai-text-server.ts", "utf8");
  assert.match(text, /api\.groq\.com\/openai\/v1\/chat\/completions/);
  assert.match(text, /assertPublicCustomHost\(resolved\.custom\)/);
  assert.match(text, /redirect: "error"/);
});

await check("groq + custom test connection (mock)", async () => {
  const seen = [];
  const mockOk = async (url, init) => { seen.push({ url, init }); return { ok: true, status: 200, json: async () => ({}) }; };
  const g = await testAiConnection("groq", DUMMY_GROQ, mockOk);
  assert.equal(g.ok, true);
  assert.match(seen[0].url, /api\.groq\.com\/openai\/v1\/models/);
  assert.equal(seen[0].init.headers.Authorization, "Bearer " + DUMMY_GROQ);
  assert.ok(!JSON.stringify(g).includes(DUMMY_GROQ));
  const c = await testAiConnection("custom", DUMMY_CUSTOM, mockOk, DUMMY_CUSTOM_CONFIG);
  assert.equal(c.ok, true);
  assert.equal(seen[1].url, "https://api.example.com/v1/models");
  assert.equal(seen[1].init.redirect, "error");
  assert.ok(!JSON.stringify(c).includes(DUMMY_CUSTOM));
  const missing = await testAiConnection("custom", DUMMY_CUSTOM, mockOk, null);
  assert.equal(missing.ok, false);
});

check("guard: Instinct is notices-only, never an AI provider example", () => {
  const page = readFileSync("app/dashboard/settings/connections/page.tsx", "utf8");
  // Instinct confirmed 2026-12-30: no API key / chatbot facility.
  assert.ok(!page.includes("Instinct AI"));
  assert.ok(!/Instinct[^<]{0,40}(API key|another company)/.test(page));
  assert.ok(!page.includes("If Instinct gives you an AI API key"));
  assert.match(page, /This token is ONLY for updating notices/);
  assert.match(page, /not an AI or chatbot key/);
  assert.match(page, /chatbot stays on the Gemini API/);
  assert.match(page, /example: Company AI/);
  for (const f of ["lib/connections-core.ts", "lib/ai-text-server.ts"]) {
    assert.ok(!readFileSync(f, "utf8").includes("Instinct-given"), f);
  }
});

await check("named keys: row id parse + name clean", () => {
  assert.deepEqual(parseSavedKeyRowId(savedKeyRowId("gemini", "abc123-def456")), { provider: "gemini", keyId: "abc123-def456" });
  assert.equal(parseSavedKeyRowId("gemini"), null);
  assert.equal(parseSavedKeyRowId("key:evil:abc123"), null);
  assert.equal(cleanKeyName("  irfan@gmail.com   Gemini ", "x"), "irfan@gmail.com Gemini");
  assert.equal(cleanKeyName("", "Saved key"), "Saved key");
});

await check("test-key errors: plain Malayalam reason, never only a code", async () => {
  const mock = (status, body) => async () => ({ ok: status < 300, status, json: async () => body });
  const rejected = await testAiConnection("openai", DUMMY_OPENAI, mock(401, { error: { message: "invalid" } }));
  assert.equal(rejected.reason, "rejected"); assert.match(rejected.message, /revoke/); assert.ok(!rejected.message.includes("401"));
  const quota = await testAiConnection("openai", DUMMY_OPENAI, mock(429, { error: { code: "insufficient_quota" } }));
  assert.equal(quota.reason, "quota"); assert.match(quota.message, /credit\/limit/);
  const model = await testAiConnection("claude", DUMMY_CLAUDE, mock(404, { error: { message: "model not found" } }));
  assert.equal(model.reason, "model"); assert.match(model.message, /Model name check/);
  const network = await testAiConnection("gemini", DUMMY_GEMINI, async () => { throw new Error("down"); });
  assert.equal(network.reason, "network"); assert.match(network.message, /Internet\/network/);
  for (const r of [rejected, quota, model, network]) assert.ok(!JSON.stringify(r).includes(DUMMY_OPENAI));
});

check("accordion + saved-key select UI present", () => {
  const page = readFileSync("app/dashboard/settings/connections/page.tsx", "utf8");
  assert.match(page, /function Accordion/);
  assert.match(page, /Use saved /);
  assert.match(page, /set-tool-saved-key/);
  assert.match(page, /Drive Storage Pool/);
  assert.match(page, /mode=add/);
});

check("nvidia testing: never main/default, per-tool only", () => {
  const main = { provider: "gemini", apiKey: "main-g", source: "stored" };
  // Even if preference somehow says nvidia + a key exists: Gemini main.
  assert.deepEqual(
    resolveTextAi({ preference: "nvidia", geminiServer: "server-g", nvidiaStored: "stored-nv" }),
    { provider: "gemini", apiKey: "server-g", source: "server" });
  // No Gemini either: NVIDIA still never becomes the fallback/default.
  assert.equal(resolveTextAi({ preference: "nvidia", nvidiaStored: "stored-nv" }), null);
  assert.equal(resolveTextAi({ preference: "gemini", nvidiaStored: "stored-nv" }), null);
  // Per-tool own NVIDIA key works for that one text tool only.
  assert.deepEqual(
    resolveToolAi({ toolMode: "own", toolProvider: "nvidia", toolKey: "tool-nv", main }),
    { provider: "nvidia", apiKey: "tool-nv", source: "tool" });
  assert.deepEqual(resolveToolAi({ toolMode: "main", toolProvider: "nvidia", toolKey: "tool-nv", main }), main);
  // Named-key rows parse for nvidia (save/remove/replace another key).
  assert.deepEqual(parseSavedKeyRowId(savedKeyRowId("nvidia", "abc123-def456")), { provider: "nvidia", keyId: "abc123-def456" });
  // Server/UI guards: not main, image rejects, fixed endpoint, no env fallback.
  const server = readFileSync("lib/connections-server.ts", "utf8");
  assert.match(server, /provider === "custom" \|\| provider === "nvidia"/);
  assert.match(server, /nvidiaTextModel/);
  assert.match(server, /meta\/llama-3\.3-70b-instruct|NVIDIA_DEFAULT_MODEL/);
  const route = readFileSync("app/api/connections/route.ts", "utf8");
  assert.match(route, /testing-only and cannot be main AI/);
  assert.match(route, /set-nvidia-model/);
  const text = readFileSync("lib/ai-text-server.ts", "utf8");
  assert.match(text, /integrate\.api\.nvidia\.com\/v1\/chat\/completions/);
  const page = readFileSync("app/dashboard/settings/connections/page.tsx", "utf8");
  assert.match(page, /NVIDIA \(Testing\)/);
  assert.match(page, /https:\/\/build\.nvidia\.com\/settings\/api-keys/);
  assert.match(page, /never main AI|NOT the main AI/);
  assert.match(page, /NVIDIA \(testing\)/);
  // Main-AI chooser must NOT offer nvidia.
  const mainChooser = page.slice(page.indexOf("Main AI for text tools"), page.indexOf("Each tool separately"));
  assert.ok(!mainChooser.includes('"nvidia"'), "nvidia must not be a main-AI choice");
});

await check("nvidia test connection (mock): tiny chat completion + plain errors", async () => {
  const seen = [];
  const mockOk = async (url, init) => { seen.push({ url, init }); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "OK" } }] }) }; };
  const ok = await testAiConnection("nvidia", DUMMY_NVIDIA, mockOk, null, { model: "meta/llama-3.3-70b-instruct" });
  assert.equal(ok.ok, true); assert.equal(ok.reason, "ok");
  assert.equal(seen[0].url, "https://integrate.api.nvidia.com/v1/chat/completions");
  assert.equal(seen[0].init.method, "POST");
  assert.equal(seen[0].init.headers.Authorization, "Bearer " + DUMMY_NVIDIA);
  assert.equal(seen[0].init.redirect, "error");
  const body = JSON.parse(seen[0].init.body);
  assert.equal(body.model, "meta/llama-3.3-70b-instruct");
  assert.ok(body.max_tokens <= 5);
  assert.ok(!JSON.stringify(ok).includes(DUMMY_NVIDIA));
  const mock = (status, b) => async () => ({ ok: false, status, json: async () => b });
  const rejected = await testAiConnection("nvidia", DUMMY_NVIDIA, mock(401, {}));
  assert.equal(rejected.reason, "rejected"); assert.ok(!rejected.message.includes("401"));
  const quota = await testAiConnection("nvidia", DUMMY_NVIDIA, mock(429, {}));
  assert.equal(quota.reason, "quota");
  const model = await testAiConnection("nvidia", DUMMY_NVIDIA, mock(404, { error: { message: "model not found" } }));
  assert.equal(model.reason, "model"); assert.match(model.message, /build\.nvidia\.com/);
  const model400 = await testAiConnection("nvidia", DUMMY_NVIDIA, mock(400, { error: { message: "unknown model" } }));
  assert.equal(model400.reason, "model");
  const network = await testAiConnection("nvidia", DUMMY_NVIDIA, async () => { throw new Error("down"); });
  assert.equal(network.reason, "network");
  for (const r of [rejected, quota, model, network]) assert.ok(!JSON.stringify(r).includes(DUMMY_NVIDIA));
});

check("kilo testing: never main/default, keyless per-tool only", () => {
  const main = { provider: "gemini", apiKey: "main-g", source: "stored" };
  assert.deepEqual(
    resolveTextAi({ preference: "kilo", geminiServer: "server-g", kiloStored: "stored-kilo" }),
    { provider: "gemini", apiKey: "server-g", source: "server" });
  assert.equal(resolveTextAi({ preference: "kilo", kiloStored: "stored-kilo" }), null);
  assert.equal(resolveTextAi({ preference: "gemini", kiloStored: "stored-kilo" }), null);
  // Keyless per-tool resolution + own saved key both work for one tool.
  assert.deepEqual(resolveToolAi({ toolMode: "keyless", toolProvider: "kilo", toolKey: null, main }),
    { provider: "kilo", apiKey: "", source: "tool" });
  assert.deepEqual(resolveToolAi({ toolMode: "own", toolProvider: "kilo", toolKey: "tool-kilo", main }),
    { provider: "kilo", apiKey: "tool-kilo", source: "tool" });
  assert.deepEqual(resolveToolAi({ toolMode: "main", toolProvider: "kilo", toolKey: "tool-kilo", main }), main);
  assert.deepEqual(parseSavedKeyRowId(savedKeyRowId("kilo", "abc123-def456")), { provider: "kilo", keyId: "abc123-def456" });
  const server = readFileSync("lib/connections-server.ts", "utf8");
  assert.match(server, /provider === "custom" \|\| provider === "nvidia" \|\| provider === "kilo"/);
  assert.match(server, /kiloTextModel/);
  assert.match(server, /keyless/);
  const route = readFileSync("app/api/connections/route.ts", "utf8");
  assert.match(route, /testing-only and cannot be main AI/);
  assert.match(route, /set-kilo-model/);
  assert.match(route, /kilo: true/);
  const text = readFileSync("lib/ai-text-server.ts", "utf8");
  assert.match(text, /ai-gateway\.kilo\.ai\/api\/v1\/chat\/completions/);
  const page = readFileSync("app/dashboard/settings/connections/page.tsx", "utf8");
  assert.match(page, /Kilo \(Testing\) — free models/);
  assert.match(page, /https:\/\/app\.kilo\.ai\/profile/);
  assert.match(page, /key vendaathe test cheyyaam/);
  assert.match(page, /Kilo \(testing\)/);
  assert.match(page, /Use Kilo free — no key/);
  const mainChooser = page.slice(page.indexOf("Main AI for text tools"), page.indexOf("Each tool separately"));
  assert.ok(!mainChooser.includes('"kilo"'), "kilo must not be a main-AI choice");
  // Poster picture choices stay Gemini/ChatGPT only.
  assert.match(page, /tool\.kind === "image"\s*\? \(\["gemini", "openai"\] as const\)/);
});

await check("kilo test connection (mock): keyless tiny chat + plain errors", async () => {
  const seen = [];
  const mockOk = async (url, init) => { seen.push({ url, init }); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "OK" } }], usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 } }) }; };
  const ok = await testAiConnection("kilo", "", mockOk);
  assert.equal(ok.ok, true); assert.equal(ok.reason, "ok");
  assert.equal(seen[0].url, "https://ai-gateway.kilo.ai/api/v1/chat/completions");
  assert.equal(seen[0].init.headers.Authorization, undefined, "keyless: no auth header");
  const body = JSON.parse(seen[0].init.body);
  assert.equal(body.model, "kilo-auto/free");
  assert.ok(body.max_tokens <= 5);
  assert.equal(ok.usageData.usage.total_tokens, 4);
  const seen2 = [];
  const okKey = await testAiConnection("kilo", DUMMY_KILO, async (url, init) => { seen2.push(init); return { ok: true, status: 200, json: async () => ({}) }; }, null, { model: "some/model:free" });
  assert.equal(okKey.ok, true);
  assert.equal(seen2[0].headers.Authorization, "Bearer " + DUMMY_KILO);
  assert.equal(JSON.parse(seen2[0].body).model, "some/model:free");
  const mock = (status, b) => async () => ({ ok: false, status, json: async () => b });
  const rejected = await testAiConnection("kilo", DUMMY_KILO, mock(401, {}));
  assert.equal(rejected.reason, "rejected"); assert.match(rejected.message, /keyless/); assert.ok(!rejected.message.includes("401"));
  const quota = await testAiConnection("kilo", "", mock(429, {}));
  assert.equal(quota.reason, "quota"); assert.match(quota.message, /wait/i);
  const model = await testAiConnection("kilo", "", mock(404, { error: { message: "model not found" } }));
  assert.equal(model.reason, "model"); assert.match(model.message, /:free/);
  const network = await testAiConnection("kilo", "", async () => { throw new Error("down"); });
  assert.equal(network.reason, "network");
  for (const r of [rejected, quota, model, network]) assert.ok(!JSON.stringify(r).includes(DUMMY_KILO));
});

console.log(`\n${passed} checks passed`);
