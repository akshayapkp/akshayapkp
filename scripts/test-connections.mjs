/* Dummy-data tests for Settings → Connections (2026-12-30).
   Run: node scripts/test-connections.mjs
   Fake keys only; provider test uses an injected mock fetch —
   no real Gemini/OpenAI/Drive calls. */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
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
} from "../lib/connections-core.ts";
import { PERMISSION_CATALOG, permissionForPath } from "../lib/feature-permissions.ts";
import { aiConnectionFeatures } from "../lib/site-features.ts";

let passed = 0;
const check = (name, fn) => { const r = fn(); if (r?.then) return r.then(() => { passed++; console.log("ok -", name); }); passed++; console.log("ok -", name); };

const DUMMY_GEMINI = "AIzaDummyKeyForTestsOnly1234567890abcd";
const DUMMY_OPENAI = "sk-dummykeyfortestsonly1234567890";
const SECRET = "dummy-encryption-secret-for-tests-0123456789";

check("key format validation", () => {
  assert.equal(validateApiKeyFormat("gemini", "  " + DUMMY_GEMINI + " "), DUMMY_GEMINI);
  assert.equal(validateApiKeyFormat("gemini", "AQ.dummy-new-style-key-1234567890"), "AQ.dummy-new-style-key-1234567890");
  assert.equal(validateApiKeyFormat("gemini", "short"), null);
  assert.equal(validateApiKeyFormat("gemini", "has spaces in this dummy key value"), null);
  assert.equal(validateApiKeyFormat("openai", DUMMY_OPENAI), DUMMY_OPENAI);
  assert.equal(validateApiKeyFormat("openai", DUMMY_GEMINI), null);
  assert.equal(validateApiKeyFormat("openai", 42), null);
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

  const mock401 = async () => ({ ok: false, status: 401, json: async () => ({}) });
  const bad = await testAiConnection("gemini", DUMMY_GEMINI, mock401);
  assert.equal(bad.ok, false);
  assert.match(bad.message, /rejected/);
  const mock429 = async () => ({ ok: false, status: 429, json: async () => ({}) });
  assert.match((await testAiConnection("openai", DUMMY_OPENAI, mock429)).message, /limit\/quota/);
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
    "resume-builder", "staff-chatbot", "translator",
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
  ];
  const used = new Set();
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/generateTextAi\("([a-z0-9-]+)"/g)) used.add(m[1]);
    for (const m of src.matchAll(/"(ai-poster-(?:text|image))"/g)) used.add(m[1]);
    assert.ok(!src.includes("process.env.GEMINI_API_KEY"), file);
    assert.ok(!src.includes("process.env.OPENAI_API_KEY"), file);
  }
  for (const id of used) assert.ok(ids.includes(id), "unregistered AI tool id: " + id);
  for (const id of ids) assert.ok(used.has(id), "registered AI row with no call site: " + id);
});

console.log(`\n${passed} checks passed`);
