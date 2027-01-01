/* Dummy-data tests: stale-cache / Kerala date-boundary fix (2027-01-01).
   Run: node scripts/test-notices-cache-date.mjs */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  isExpiredOn, msUntilNextKeralaMidnight, todayInKerala,
} from "../lib/kerala-date.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

check("Kerala date boundary: Dec 31 23:59 IST vs Jan 1 00:01 IST", () => {
  assert.equal(todayInKerala(new Date("2026-12-31T23:59:00+05:30")), "2026-12-31");
  assert.equal(todayInKerala(new Date("2027-01-01T00:01:00+05:30")), "2027-01-01");
  // Same instants in UTC (IST = UTC+5:30)
  assert.equal(todayInKerala(new Date("2026-12-31T18:29:00Z")), "2026-12-31");
  assert.equal(todayInKerala(new Date("2026-12-31T18:31:00Z")), "2027-01-01");
  // Jan 1 09:00 IST (bug report time) is Jan 1, not Dec 31
  assert.equal(todayInKerala(new Date("2027-01-01T09:00:00+05:30")), "2027-01-01");
});

check("expired filtering: Dec 31 item gone on Jan 1, visible on Dec 31", () => {
  assert.equal(isExpiredOn("2026-12-31", "2026-12-31"), false);
  assert.equal(isExpiredOn("2026-12-31", "2027-01-01"), true);
  assert.equal(isExpiredOn("2027-01-01", "2027-01-01"), false);
  assert.equal(isExpiredOn(undefined, "2027-01-01"), false);
});

check("midnight timer: ~1h from 23:00 IST, ~24h just after midnight", () => {
  const at23 = msUntilNextKeralaMidnight(new Date("2026-12-31T23:00:00+05:30"));
  assert.ok(at23 > 59 * 60e3 && at23 < 62 * 60e3, String(at23));
  const after = msUntilNextKeralaMidnight(new Date("2027-01-01T00:01:00+05:30"));
  assert.ok(after > 23.9 * 3600e3 && after < 24.1 * 3600e3, String(after));
});

check("wiring: every client fetch of notices/jobs/news is no-store", () => {
  const files = [
    "app/components/HomeNotices.tsx", "app/components/HomeJobs.tsx",
    "app/components/HomeNews.tsx", "app/jobs/page.tsx", "app/news/page.tsx",
    "app/dashboard/notices/page.tsx", "app/dashboard/page.tsx",
  ];
  for (const f of files) {
    const src = read(f);
    for (const m of src.matchAll(/fetch\("(\/api\/(?:notices|jobs|news)[^"]*)"([^)]*)\)/gs)) {
      assert.ok(m[0].includes('cache: "no-store"'), `${f}: ${m[1]} missing no-store`);
    }
  }
});

check("wiring: public GET APIs send Cache-Control no-store, force-dynamic", () => {
  for (const f of ["app/api/notices/route.ts", "app/api/jobs/route.ts", "app/api/news/route.ts"]) {
    const src = read(f);
    assert.ok(src.includes('"Cache-Control": "no-store"'), f);
    assert.ok(!src.includes("max-age"), `${f} still cacheable`);
    assert.ok(src.includes('dynamic = "force-dynamic"'), f);
  }
  for (const f of ["app/api/notices/staff/route.ts", "app/api/jobs/staff/route.ts", "app/api/news/staff/route.ts"]) {
    assert.ok(read(f).includes("no-store"), f);
  }
});

check("wiring: update POSTs revalidate homepage + section pages", () => {
  const notices = read("app/api/notices/update/route.ts");
  assert.ok(notices.includes('from "next/cache"'));
  assert.ok(notices.includes('revalidatePath("/")'));
  assert.ok(notices.includes('revalidatePath("/dashboard/notices")'));
  const jobs = read("app/api/jobs/update/route.ts");
  assert.ok(jobs.includes('revalidatePath("/")') && jobs.includes('revalidatePath("/jobs")'));
  const news = read("app/api/news/update/route.ts");
  assert.ok(news.includes('revalidatePath("/")') && news.includes('revalidatePath("/news")'));
  for (const src of [notices, jobs, news]) {
    assert.ok(src.includes("catch"), "revalidation failure must not fail update");
  }
});

check("wiring: browser-date hook used on all date-labelled surfaces", () => {
  for (const f of [
    "app/components/HomeNotices.tsx", "app/components/HomeJobs.tsx",
    "app/jobs/page.tsx", "app/dashboard/notices/page.tsx", "app/dashboard/page.tsx",
  ]) {
    assert.ok(read(f).includes("useKeralaToday()"), f);
  }
  for (const f of ["app/components/HomeNews.tsx", "app/news/page.tsx"]) {
    assert.ok(read(f).includes("useNowTick()"), f);
  }
  const hook = read("app/components/useKeralaToday.ts");
  assert.ok(hook.includes("visibilitychange"));
  assert.ok(hook.includes("msUntilNextKeralaMidnight"));
  assert.ok(hook.includes("60 * 60 * 1000"), "hourly recompute");
});

console.log(`\n${passed}/7 passed`);
