/* Dummy/mock tests: Print Station Drive IST date folders + auto-cleanup.
   Run: node scripts/test-print-drive-cleanup.mjs
   Mock Drive only — no real Drive, files, jobs or accounts touched. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  dateFolderDayNumber,
  ensureDriveDateFolder,
  isCleanupCandidate,
  istDateFolderName,
  normalizeDriveCleanup,
  runDriveDateCleanup,
} from "../lib/print-station-core.ts";

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed++;
  console.log("ok -", name);
};

/* ---- IST date folder naming + midnight boundary ---- */
await check("IST folder name rolls at IST midnight, not UTC", () => {
  // 2026-12-29 18:29 UTC = 23:59 IST Dec 29; 18:31 UTC = 00:01 IST Dec 30.
  assert.equal(istDateFolderName(new Date("2026-12-29T18:29:00Z")), "2026-12-29");
  assert.equal(istDateFolderName(new Date("2026-12-29T18:31:00Z")), "2026-12-30");
  // UTC evening is already next day in IST.
  assert.equal(istDateFolderName(new Date("2026-12-29T20:00:00Z")), "2026-12-30");
});

/* ---- Mock Drive ---- */
function mockDrive(state) {
  // state: { folders: [{id,name,parents,trashed,mimeType}], files: {folderId:[{id,name}]} }
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    calls.push({ url, init });
    const u = new URL(url);
    const q = u.searchParams.get("q") || "";
    const json = (obj, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => obj });
    if (init.method === "PATCH") {
      const id = decodeURIComponent(u.pathname.split("/").pop());
      const folder = state.folders.find((f) => f.id === id);
      const body = JSON.parse(init.body);
      if (folder && body.trashed === true) folder.trashed = true;
      return json({ id, trashed: true });
    }
    if (init.method === "POST") {
      const body = JSON.parse(init.body);
      const folder = {
        id: "folder-" + body.name,
        name: body.name,
        parents: body.parents,
        mimeType: body.mimeType,
        trashed: false,
      };
      state.folders.push(folder);
      state.files[folder.id] = [];
      return json({ id: folder.id, name: folder.name });
    }
    // GET list: parse '<parent>' in parents and optional name = '...'
    const parent = (q.match(/'([^']+)' in parents/) || [])[1];
    const nameEq = (q.match(/name = '([^']+)'/) || [])[1];
    const foldersOnly = q.includes("application/vnd.google-apps.folder");
    let items = [];
    if (foldersOnly) {
      items = state.folders.filter(
        (f) =>
          !f.trashed &&
          f.parents.includes(parent) &&
          (!nameEq || f.name === nameEq),
      );
    } else {
      items = (state.files[parent] || []).map((f) => ({ ...f, parents: [parent] }));
    }
    return json({ files: items });
  };
  return { fetchFn, calls };
}

await check("date folder created if missing, reused same day", async () => {
  const state = { folders: [], files: {} };
  const { fetchFn, calls } = mockDrive(state);
  const id1 = await ensureDriveDateFolder(fetchFn, "tok", "root", "2026-12-30");
  const id2 = await ensureDriveDateFolder(fetchFn, "tok", "root", "2026-12-30");
  assert.equal(id1, id2);
  assert.equal(state.folders.length, 1);
  assert.deepEqual(state.folders[0].parents, ["root"]);
  assert.equal(calls.filter((c) => c.init.method === "POST").length, 1);
});

await check("cleanup rule: keep 2 = today+yesterday+2-days-ago stay", () => {
  const root = "root";
  const mk = (name) => ({
    id: "f-" + name,
    name,
    parents: [root],
    mimeType: "application/vnd.google-apps.folder",
    trashed: false,
  });
  const today = "2026-12-30";
  assert.equal(isCleanupCandidate(mk("2026-12-30"), root, today, 2), false);
  assert.equal(isCleanupCandidate(mk("2026-12-29"), root, today, 2), false);
  assert.equal(isCleanupCandidate(mk("2026-12-28"), root, today, 2), false);
  assert.equal(isCleanupCandidate(mk("2026-12-27"), root, today, 2), true);
  assert.equal(isCleanupCandidate(mk("2026-12-20"), root, today, 2), true);
  assert.equal(isCleanupCandidate(mk("2027-01-05"), root, today, 2), false); // future
  // keep 1: 2026-12-28 goes, 29 stays
  assert.equal(isCleanupCandidate(mk("2026-12-28"), root, today, 1), true);
  assert.equal(isCleanupCandidate(mk("2026-12-29"), root, today, 1), false);
});

await check("non-date / other-root / file / trashed never candidates", () => {
  const base = { parents: ["root"], mimeType: "application/vnd.google-apps.folder", trashed: false };
  const today = "2026-12-30";
  assert.equal(isCleanupCandidate({ ...base, id: "a", name: "Resume Templates" }, "root", today, 2), false);
  assert.equal(isCleanupCandidate({ ...base, id: "b", name: "2026-12-01-backup" }, "root", today, 2), false);
  assert.equal(isCleanupCandidate({ ...base, id: "c", name: "2026-02-30" }, "root", today, 2), false);
  assert.equal(isCleanupCandidate({ ...base, id: "d", name: "2026-12-01", parents: ["other"] }, "root", today, 2), false);
  assert.equal(isCleanupCandidate({ ...base, id: "e", name: "2026-12-01", mimeType: "application/pdf" }, "root", today, 2), false);
  assert.equal(isCleanupCandidate({ ...base, id: "f", name: "2026-12-01", trashed: true }, "root", today, 2), false);
  assert.equal(dateFolderDayNumber("2026-13-01"), null);
});

function cleanupState() {
  const F = (name) => ({
    id: "f-" + name,
    name,
    parents: ["root"],
    mimeType: "application/vnd.google-apps.folder",
    trashed: false,
  });
  return {
    folders: [
      F("2026-12-30"), F("2026-12-29"), F("2026-12-28"),
      F("2026-12-27"), F("2026-12-26"), F("2026-12-25"),
      F("Resume Templates"), F("Important"),
    ],
    files: {
      "f-2026-12-27": [{ id: "file-a", name: "a.pdf" }],
      "f-2026-12-26": [{ id: "file-pending", name: "pending.pdf" }],
      "f-2026-12-25": [{ id: "file-b", name: "b.pdf" }, { id: "file-c", name: "c.pdf" }],
    },
  };
}

await check("dry-run preview deletes nothing, lists exact folders", async () => {
  const state = cleanupState();
  const { fetchFn, calls } = mockDrive(state);
  const results = await runDriveDateCleanup(fetchFn, {
    accessToken: "tok", rootId: "root", keepDays: 2,
    todayName: "2026-12-30",
    pendingFileIds: new Set(["file-pending"]), dryRun: true,
  });
  assert.deepEqual(
    results.map((r) => [r.name, r.action]),
    [
      ["2026-12-25", "would-trash"],
      ["2026-12-26", "skipped-pending"],
      ["2026-12-27", "would-trash"],
    ],
  );
  assert.equal(calls.filter((c) => c.init.method === "PATCH").length, 0);
  assert.ok(state.folders.every((f) => !f.trashed));
});

await check("clean trashes (PATCH trashed=true) only, skips pending", async () => {
  const state = cleanupState();
  const { fetchFn, calls } = mockDrive(state);
  const results = await runDriveDateCleanup(fetchFn, {
    accessToken: "tok", rootId: "root", keepDays: 2,
    todayName: "2026-12-30",
    pendingFileIds: new Set(["file-pending"]), dryRun: false,
  });
  const byName = Object.fromEntries(results.map((r) => [r.name, r.action]));
  assert.equal(byName["2026-12-25"], "trashed");
  assert.equal(byName["2026-12-27"], "trashed");
  assert.equal(byName["2026-12-26"], "skipped-pending");
  const patches = calls.filter((c) => c.init.method === "PATCH");
  assert.equal(patches.length, 2);
  assert.ok(patches.every((c) => JSON.parse(c.init.body).trashed === true));
  // never permanent delete
  assert.equal(calls.filter((c) => c.init.method === "DELETE").length, 0);
  const trashed = state.folders.filter((f) => f.trashed).map((f) => f.name);
  assert.deepEqual(trashed.sort(), ["2026-12-25", "2026-12-27"]);
});

await check("settings normalize: default ON keep 2, choices only", () => {
  assert.deepEqual(normalizeDriveCleanup(null), { enabled: true, keepDays: 2 });
  assert.deepEqual(normalizeDriveCleanup({ enabled: false, keepDays: 7 }), { enabled: false, keepDays: 7 });
  assert.deepEqual(normalizeDriveCleanup({ enabled: true, keepDays: 99 }), { enabled: true, keepDays: 2 });
});

await check("upload route: all services share one date-folder upload path", () => {
  const route = readFileSync(
    new URL("../app/api/print-station/customer/upload/route.ts", import.meta.url),
    "utf8",
  );
  assert.ok(route.includes("getDriveDateFolder(accessToken, connection.drive_folder_id)"));
  assert.ok(route.includes("parents: [dateFolderId]"));
  // route validates the submitted service against the configured
  // service list (no-payment round removed per-service pricing here);
  // the default service ids live in the settings route.
  assert.ok(route.includes("pricing.services"));
  assert.ok(route.includes("x.id === service"));
  const settings = readFileSync(
    new URL("../app/api/print-station/settings/route.ts", import.meta.url),
    "utf8",
  );
  for (const svc of ["idcopy", "pvc", "passport", "mini", "a4"])
    assert.ok(settings.includes(`id: "${svc}"`) || route.includes(`"${svc}"`), svc);
  const cron = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  assert.ok(cron.crons.some((c) => c.path === "/api/cron/print-drive-cleanup"));
  const cleanupRoute = readFileSync(
    new URL("../app/api/print-station/drive/cleanup/route.ts", import.meta.url),
    "utf8",
  );
  assert.ok(cleanupRoute.includes("requirePrintStationAdmin"));
});

console.log(`\n${passed}/8 print-drive-cleanup tests passed`);
