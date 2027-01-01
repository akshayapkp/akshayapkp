/* Dummy-data tests: ജോബ് തിരയാം validation / public stripping / counts.
   Run: node scripts/test-job-notifications.mjs
   No real data touched. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  activeJobs,
  customerFieldLeak,
  isClosingSoon,
  isEligible,
  isJobExpired,
  isJobNew,
  jobCountsBySource,
  paginateJobs,
  MAX_JOBS,
  toPublicJob,
  validateJobs,
} from "../lib/jobs-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

const TODAY = "2027-01-01";
const job = (over = {}) => ({
  postTitle: "പോലീസ് കോൺസ്റ്റബിൾ",
  staffTitle: "Kerala PSC Police Constable",
  source: "PSC",
  categoryCode: "503/2027",
  vacancies: 1200,
  qualificationLevel: "PlusTwo",
  qualification: "Plus Two പാസ്",
  age: "18-26",
  startDate: "2026-12-28",
  lastDate: "2027-01-27",
  description: "പോലീസ് സേനയിൽ കോൺസ്റ്റബിൾ ഒഴിവുകൾ. അപേക്ഷിക്കാൻ സെന്ററിൽ വരൂ.",
  documents: ["SSLC സർട്ടിഫിക്കറ്റ്", "ആധാർ കാർഡ്", "ഫോട്ടോ"],
  link: "https://www.keralapsc.gov.in",
  sourceCheckedDate: "2027-01-01",
  ...over,
});

check("valid list passes and keeps staff fields", () => {
  const r = validateJobs({ jobs: [job()] });
  assert.ok("jobs" in r, JSON.stringify(r));
  assert.equal(r.jobs[0].source, "PSC");
  assert.equal(r.jobs[0].categoryCode, "503/2027");
});

check("public stripping removes source/staffTitle/categoryCode/link/checked", () => {
  const pub = toPublicJob(validateJobs({ jobs: [job()] }).jobs[0]);
  for (const key of ["source", "staffTitle", "categoryCode", "link", "sourceCheckedDate"]) {
    assert.ok(!(key in pub), `${key} leaked`);
  }
  const text = JSON.stringify(pub);
  assert.ok(!/PSC|503\/2027|keralapsc/i.test(text), text);
  assert.equal(pub.postTitle, "പോലീസ് കോൺസ്റ്റബിൾ");
});

for (const [field, over] of [
  ["postTitle", { postTitle: "PSC Police Constable" }],
  ["postTitle", { postTitle: "റെയിൽവേ അസിസ്റ്റന്റ്" }],
  ["description", { description: "SSC വഴി അപേക്ഷിക്കാം" }],
  ["description", { description: "Category 503/2027 പ്രകാരം അപേക്ഷിക്കൂ" }],
  ["documents[0]", { documents: ["ബാങ്ക് പാസ്ബുക്ക്"] }],
  ["documents[0]", { documents: ["Forest department certificate"] }],
  ["qualification", { qualification: "UPSC യോഗ്യത" }],
]) {
  check(`source leak rejected in ${field}: ${Object.values(over)[0]}`, () => {
    const r = validateJobs({ jobs: [job(over)] });
    assert.ok("error" in r && r.error.includes(field), JSON.stringify(r));
  });
}

check("customerFieldLeak clean text passes", () => {
  assert.equal(customerFieldLeak("കോൺസ്റ്റബിൾ ഒഴിവുകൾ, Plus Two യോഗ്യത"), null);
  assert.ok(customerFieldLeak("GD Constable"));
  assert.ok(customerFieldLeak("ഫോറസ്റ്റ് ഗാർഡ്"));
});

check("bad dates, start>last, bad enum, non-https link rejected", () => {
  for (const over of [
    { startDate: "2027-02-30" },
    { lastDate: "27-01-2027" },
    { startDate: "2027-02-01", lastDate: "2027-01-01" },
    { source: "KPSC" },
    { qualificationLevel: "BTech" },
    { link: "http://example.com" },
    { vacancies: 0 },
    { vacancies: 12.5 },
    { unknownField: 1 },
  ]) {
    const r = validateJobs({ jobs: [job(over)] });
    assert.ok("error" in r, JSON.stringify(over));
  }
  assert.ok("error" in validateJobs({ jobs: [] }));
  assert.equal(MAX_JOBS, 200);
  assert.ok("jobs" in validateJobs({ jobs: Array(190).fill(job()) }), "190 must pass");
  assert.ok("jobs" in validateJobs({ jobs: Array(200).fill(job()) }), "200 must pass");
  const over = validateJobs({ jobs: Array(201).fill(job()) });
  assert.ok("error" in over && /1-200/.test(over.error), JSON.stringify(over));
  assert.ok("error" in validateJobs({ notices: [job()] }));
});

check("expired hiding, closing soon, new badge", () => {
  const expired = job({ lastDate: "2026-12-31", startDate: "2026-12-01" });
  const soon = job({ postTitle: "ക്ലർക്ക്", lastDate: "2027-01-12" });
  const fresh = job({ postTitle: "ഗാർഡ്", startDate: "2026-12-30", lastDate: "2027-02-18" });
  assert.ok(isJobExpired(expired, TODAY));
  assert.ok(isClosingSoon(soon, TODAY));
  assert.ok(isJobNew(fresh, TODAY));
  const active = activeJobs([fresh, expired, soon], TODAY);
  assert.deepEqual(active.map((j) => j.postTitle), ["ക്ലർക്ക്", "ഗാർഡ്"]);
});

check("qualification eligibility ladder", () => {
  const sslc = { qualificationLevel: "SSLC" };
  const plus = { qualificationLevel: "PlusTwo" };
  const degree = { qualificationLevel: "Degree" };
  const other = { qualificationLevel: "Other" };
  assert.ok(isEligible(sslc, "SSLC") && !isEligible(plus, "SSLC"));
  assert.ok(isEligible(sslc, "PlusTwo") && isEligible(plus, "PlusTwo") && !isEligible(degree, "PlusTwo"));
  assert.ok(isEligible(degree, "Degree"));
  assert.ok(!isEligible(other, "Degree") && isEligible(other, "All"));
});

check("counts by source tally (demo shape 10 active)", () => {
  const mk = (source, n) => Array.from({ length: n }, (_, i) =>
    job({ source, staffTitle: `${source} ${i}`, postTitle: `തസ്തിക ${source}${i}`.replace(source, "x") }));
  const list = [
    ...mk("PSC", 2), ...mk("UPSC", 1), ...mk("SSC", 1), ...mk("Railway", 2),
    ...mk("Forest", 1), ...mk("GD", 1), ...mk("Bank", 1), ...mk("Defence", 1),
    job({ source: "PSC", startDate: "2026-11-01", lastDate: "2026-12-01" }),
  ];
  const counts = jobCountsBySource(list, TODAY);
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 10);
  assert.equal(counts.PSC, 2);
  assert.equal(counts.Railway, 2);
  assert.equal(jobCountsBySource(list, TODAY, true).PSC, 3);
});

check("wiring: public API strips, staff API session-gated, update token-gated", () => {
  const pub = readFileSync(new URL("../app/api/jobs/route.ts", import.meta.url), "utf8");
  assert.ok(pub.includes("toPublicJob") && pub.includes("activeJobs"));
  const staff = readFileSync(new URL("../app/api/jobs/staff/route.ts", import.meta.url), "utf8");
  assert.ok(staff.includes("getResumeSession") && staff.includes("401"));
  const update = readFileSync(new URL("../app/api/jobs/update/route.ts", import.meta.url), "utf8");
  assert.ok(update.includes("NOTICES_UPDATE_TOKEN") && update.includes("validateJobs"));
  const home = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.ok(home.includes("<HomeJobs />"));
  const staffPage = readFileSync(new URL("../app/dashboard/notices/page.tsx", import.meta.url), "utf8");
  assert.ok(staffPage.includes("ജോലി അറിയിപ്പുകൾ — വിഭാഗം തിരിച്ച്"));
  assert.ok(staffPage.includes("/api/jobs/staff"));
});


check("pagination: 190 customer jobs in pages of 20", () => {
  const list = Array.from({ length: 190 }, (_, i) => i);
  let page = paginateJobs(list, 20, 20);
  assert.equal(page.shownCount, 20); assert.equal(page.total, 190); assert.ok(page.hasMore);
  page = paginateJobs(list, 180, 20);
  assert.equal(page.shownCount, 180); assert.ok(page.hasMore);
  page = paginateJobs(list, 200, 20);
  assert.equal(page.shownCount, 190); assert.equal(page.hasMore, false);
  assert.equal(page.items.length, 190);
});

check("pagination: staff category 95 in pages of 10, small list unchanged", () => {
  const list = Array.from({ length: 95 }, (_, i) => i);
  assert.equal(paginateJobs(list, 10, 10).shownCount, 10);
  assert.equal(paginateJobs(list, 90, 10).hasMore, true);
  assert.equal(paginateJobs(list, 100, 10).shownCount, 95);
  const small = paginateJobs([1, 2, 3], 10, 10);
  assert.equal(small.shownCount, 3); assert.equal(small.hasMore, false);
});

console.log(`\n${passed} job-notification tests passed`);
