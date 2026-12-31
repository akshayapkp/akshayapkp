/* Dummy tests for chatbot tool-control (2026-12-31).
   Run: node scripts/test-chatbot-tool-control.mjs
   Malayalam/English/Roman intent, aliases, ambiguous choices,
   permission block, AI-fallback constraint, future-tool auto-cover. */
import assert from "node:assert";
import {
  isOpenIntent,
  matchToolCommand,
  parseAiToolChoice,
  resolveToolCommand,
  toolTargets,
} from "../lib/staff-assistant/tool-control.ts";
import { defaultPermissions } from "../lib/feature-permissions.ts";
import { FEATURE_REGISTRY } from "../lib/site-features.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const href = (text) => matchToolCommand(text).target?.href;

check("English/Malayalam/Roman open commands", () => {
  assert.equal(href("PDF Editor open ആക്കൂ"), "/pdf-editor");
  assert.equal(href("Service Entry open ആക്കൂ"), "/dashboard/service-entry");
  assert.equal(href("Aadhaar Gazette tool open ആക്കൂ"), "/tools/aadhaar-gazette");
  assert.equal(href("pdf editor thurakku"), "/pdf-editor");
  assert.equal(href("സർവീസ് എൻട്രി തുറക്കൂ"), "/dashboard/service-entry");
  assert.equal(href("resume builder open cheyyu"), "/resume-builder");
  assert.equal(href("Tools page തുറക്കൂ"), "/dashboard/tools-hub");
  assert.equal(href("dashboard open aakku"), "/dashboard");
  assert.equal(href("Appearance open ആക്കൂ"), "/dashboard/settings?tab=appearance");
  assert.equal(href("connections settings open aakku"), "/dashboard/settings/connections");
  assert.equal(href("credit details thurakku"), "/dashboard/credit-details");
  assert.equal(href("aadhar name check open"), "/aadhaar-name-check"); // fuzzy spelling
  assert.equal(href("PDF Editor"), "/pdf-editor"); // bare name
});

check("questions are not commands", () => {
  assert.equal(isOpenIntent("PDF Editor എങ്ങനെ ഉപയോഗിക്കാം?"), false);
  assert.equal(matchToolCommand("ഇന്നത്തെ service charge എത്ര?").type, "not-a-command");
  assert.equal(matchToolCommand("PAN card fee എത്ര?").type, "not-a-command");
});

check("ambiguous -> choices, unknown -> unknown", () => {
  const pdf = matchToolCommand("PDF open ആക്കൂ");
  assert.equal(pdf.type, "ambiguous");
  assert.deepEqual(pdf.choices.map((c) => c.label).sort(), ["PDF Editor", "PDF Signer", "PDF Tools"]);
  const aadhaar = matchToolCommand("Aadhaar open ആക്കൂ");
  assert.equal(aadhaar.type, "ambiguous");
  assert.ok(aadhaar.choices.length >= 2);
  assert.equal(matchToolCommand("xyzzy plugh open ആക്കൂ").type, "unknown");
  assert.equal(matchToolCommand("open ആക്കൂ").type, "unknown");
});

check("permission block (dummy permissions)", () => {
  const perms = defaultPermissions();
  // Staff default: Billed Services OFF, PDF Editor ON.
  assert.equal(resolveToolCommand("Billed Services open ആക്കൂ", perms, "staff").type, "denied");
  assert.equal(resolveToolCommand("PDF Editor open ആക്കൂ", perms, "staff").type, "open");
  assert.equal(resolveToolCommand("Billed Services open ആക്കൂ", perms, "admin").type, "open");
  // Tools master OFF blocks every tool even if its own switch is ON.
  const noTools = perms.map((p) =>
    p.featureName === "Tools" ? { ...p, staffAccess: false } : p);
  assert.equal(resolveToolCommand("PDF Editor open ആക്കൂ", noTools, "staff").type, "denied");
  // Dashboard landing never denied.
  assert.equal(resolveToolCommand("dashboard open aakku", perms, "online_staff").type, "open");
});

check("AI fallback constrained to registry ids", () => {
  assert.equal(parseAiToolChoice("43")?.href, "/pdf-editor");
  assert.equal(parseAiToolChoice("NONE"), null);
  assert.equal(parseAiToolChoice("https://evil.example/phish"), null);
  assert.equal(parseAiToolChoice("99999"), null);
  assert.equal(parseAiToolChoice(""), null);
});

check("every registry tool/page/settings is a target; future tool auto-covered", () => {
  const targets = toolTargets();
  for (const f of FEATURE_REGISTRY.filter((x) => x.tool))
    assert.ok(targets.some((t) => t.href === f.tool.url), f.permissionName);
  const future = [...FEATURE_REGISTRY, {
    id: "900", permissionName: "Future Demo Tool", group: "Tools", description: "x",
    icon: "sparkles", defaults: [true, true, true],
    tool: { id: "future-demo", name: "Future Demo Tool", url: "/future-demo", bgColor: "", cardDescription: "" },
  }];
  assert.equal(matchToolCommand("Future Demo Tool open ആക്കൂ", future).target?.href, "/future-demo");
});

console.log(`\n${passed}/6 chatbot tool-control checks passed`);
