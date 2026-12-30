/* Dummy-data tests for the Application Forms Drive key fix (2026-12-30).
   Run: node scripts/test-drive-forms.mjs
   Fake values only — no real key, no Google calls. */
import assert from "node:assert";
import { readFileSync, existsSync } from "node:fs";
import {
  DRIVE_FORMS_SETUP_MESSAGE,
  buildDriveFormsListUrl,
  driveFormsApiKey,
  driveFormsConfig,
  sanitizeDriveFiles,
} from "../lib/drive-forms-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

const DUMMY_KEY = "dummy-drive-key-for-tests-only";
const DUMMY_FOLDER = "dummy-folder-id-for-tests";

check("config reads server env names", () => {
  const cfg = driveFormsConfig({ DRIVE_FORMS_API_KEY: DUMMY_KEY, DRIVE_FORMS_FOLDER_ID: DUMMY_FOLDER });
  assert.deepEqual(cfg, { apiKey: DUMMY_KEY, folderId: DUMMY_FOLDER });
});

check("config falls back to existing env names", () => {
  const cfg = driveFormsConfig({ GOOGLE_DRIVE_API_KEY: DUMMY_KEY, GOOGLE_DRIVE_APPLICATION_FORMS_FOLDER_ID: DUMMY_FOLDER });
  assert.deepEqual(cfg, { apiKey: DUMMY_KEY, folderId: DUMMY_FOLDER });
  assert.equal(driveFormsApiKey({ GOOGLE_DRIVE_API_KEY: DUMMY_KEY }), DUMMY_KEY);
});

check("missing env = setup-needed state, not a crash", () => {
  assert.equal(driveFormsConfig({}), null);
  assert.equal(driveFormsConfig({ DRIVE_FORMS_API_KEY: DUMMY_KEY }), null);
  assert.match(DRIVE_FORMS_SETUP_MESSAGE, /DRIVE_FORMS_API_KEY/);
  assert.match(DRIVE_FORMS_SETUP_MESSAGE, /DRIVE_FORMS_FOLDER_ID/);
});

check("list URL targets the folder (server-side only)", () => {
  const url = buildDriveFormsListUrl({ apiKey: DUMMY_KEY, folderId: DUMMY_FOLDER });
  assert.ok(url.startsWith("https://www.googleapis.com/drive/v3/files?"));
  assert.ok(decodeURIComponent(url.replace(/\+/g, " ")).includes(`'${DUMMY_FOLDER}' in parents`));
});

check("sanitize keeps only page metadata, drops extras", () => {
  const files = sanitizeDriveFiles({ files: [
    { id: "a1", name: "Income form.pdf", mimeType: "application/pdf", size: "123", modifiedTime: "2026-12-01", webViewLink: "https://example.invalid/view", thumbnailLink: "https://example.invalid/t", secretField: "drop-me", owners: [{ emailAddress: "x@example.invalid" }] },
    { id: "", name: "no id" },
    "junk",
  ]});
  assert.equal(files.length, 1);
  assert.equal(files[0].name, "Income form.pdf");
  assert.equal(files[0].size, "123");
  assert.ok(!("secretField" in files[0]));
  assert.ok(!("owners" in files[0]));
  assert.deepEqual(sanitizeDriveFiles(null), []);
  assert.deepEqual(sanitizeDriveFiles({}), []);
});

check("hard-coded config files are gone", () => {
  assert.ok(!existsSync("app/lib/googledrive.ts"));
  assert.ok(!existsSync("app/lib/google-drive.ts"));
});

check("forms page calls internal route, no Google key in client code", () => {
  const page = readFileSync("app/dashboard/application-forms/ApplicationFormsLibrary.tsx", "utf8");
  assert.ok(page.includes('fetch("/api/google-drive/forms"'));
  assert.ok(page.includes("setupNeeded"));
  assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(page));
  assert.ok(!page.includes("googleapis.com"));
});

check("forms route is staff-only and env-driven", () => {
  const route = readFileSync("app/api/google-drive/forms/route.ts", "utf8");
  assert.ok(route.includes("requireStaff()"));
  assert.ok(route.includes("driveFormsConfig(process.env)"));
  assert.ok(route.includes("setupNeeded"));
  assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(route));
});

check("print route is staff-only and env-driven", () => {
  const route = readFileSync("app/api/print/[id]/route.ts", "utf8");
  assert.ok(route.includes("requireStaff()"));
  assert.ok(route.includes("driveFormsApiKey(process.env)"));
  assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(route));
});

console.log(`\n${passed} checks passed`);
