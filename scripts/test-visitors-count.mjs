/* Dummy-data logic tests for Visitors Count (2026-12-31).
   Run: node scripts/test-visitors-count.mjs */
import assert from "node:assert";
import {
  DEFAULT_VISITORS_SETTINGS,
  aggregateStats,
  deviceType,
  formatPlus,
  isBotUserAgent,
  istDateKey,
  pageGroupForPath,
  sanitizeVisitorsSettings,
  shouldShowOnHomepage,
} from "../lib/visitors-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

// IST day boundary: 18:29 UTC = 23:59 IST same day; 18:31 UTC = next IST day.
check("IST day boundary", () => {
  assert.equal(istDateKey(new Date("2026-12-31T18:29:00Z")), "2026-12-31");
  assert.equal(istDateKey(new Date("2026-12-31T18:31:00Z")), "2027-01-01");
  assert.equal(istDateKey(new Date("2026-12-31T00:00:00Z")), "2026-12-31");
});

// Public allowlist only; staff surfaces never counted.
check("page groups / staff exclusion", () => {
  assert.equal(pageGroupForPath("/"), "homepage");
  assert.equal(pageGroupForPath("/smart-contacts"), "smart-contacts");
  assert.equal(pageGroupForPath("/automation/sslc-result"), "automation");
  assert.equal(pageGroupForPath("/customer-tools/resume"), "customer-tools");
  assert.equal(pageGroupForPath("/customer-forms/income-affidavit"), "customer-forms");
  assert.equal(pageGroupForPath("/print-station/customer"), "print-station");
  assert.equal(pageGroupForPath("/dashboard"), null);
  assert.equal(pageGroupForPath("/dashboard/visitors"), null);
  assert.equal(pageGroupForPath("/login"), null);
  assert.equal(pageGroupForPath("/photo-studio"), null);
  assert.equal(pageGroupForPath("/status-center"), null);
});

check("bot filtering + device", () => {
  assert.equal(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)"), true);
  assert.equal(isBotUserAgent("WhatsApp/2.23.20.0"), true);
  assert.equal(isBotUserAgent(""), true);
  assert.equal(isBotUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"), false);
  assert.equal(deviceType("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Mobile"), "mobile");
  assert.equal(deviceType("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120"), "desktop");
});

// Threshold show/hide (approved: default 1,000, staff-only before).
check("threshold show/hide", () => {
  const s = DEFAULT_VISITORS_SETTINGS;
  assert.equal(shouldShowOnHomepage(s, 999), false);
  assert.equal(shouldShowOnHomepage(s, 1000), true);
  assert.equal(shouldShowOnHomepage({ ...s, threshold: 0 }, 0), true);
  assert.equal(shouldShowOnHomepage({ ...s, homepageEnabled: false }, 99999), false);
  assert.equal(shouldShowOnHomepage({ ...s, showToday: false, showTotal: false, showOnline: false }, 99999), false);
  assert.equal(sanitizeVisitorsSettings({ threshold: -5 }).threshold, 1000);
  assert.equal(sanitizeVisitorsSettings({ threshold: 250 }).threshold, 250);
  assert.equal(sanitizeVisitorsSettings(null).threshold, 1000);
});

// Aggregation with dummy rows: once-per-day dedupe is by hash+date+
// group in the DB; here the same person (same daily hash) on two
// page groups counts once for today but once in each page row.
check("stats aggregation + dedupe", () => {
  const now = new Date("2026-12-31T10:00:00Z"); // 15:30 IST
  const row = (hash, date, group, device, minsAgo) => ({
    visitor_hash: hash, visit_date: date, page_group: group, device,
    last_seen_at: new Date(now.getTime() - minsAgo * 60000).toISOString(),
  });
  const rows = [
    row("a", "2026-12-31", "homepage", "mobile", 1),
    row("a", "2026-12-31", "smart-contacts", "mobile", 1), // same person, 2nd page
    row("b", "2026-12-31", "homepage", "desktop", 30),
    row("c", "2026-12-30", "homepage", "mobile", 60 * 24),
    row("d", "2026-12-25", "customer-tools", "mobile", 60 * 24 * 6), // in week
    row("e", "2026-12-01", "homepage", "desktop", 60 * 24 * 30), // month only
    row("f", "2026-11-15", "homepage", "mobile", 60 * 24 * 46), // total only
  ];
  const stats = aggregateStats(rows, "2026-12-31", now);
  assert.equal(stats.today, 2); // a + b (a counted once)
  assert.equal(stats.week, 4); // a b c d
  assert.equal(stats.month, 5); // + e
  assert.equal(stats.total, 6); // + f
  assert.equal(stats.online, 1); // only a within 5 min
  assert.equal(stats.mobilePercent, 60); // a c d of a b c d e
  const byGroup = Object.fromEntries(stats.pages.map((p) => [p.group, p.count]));
  assert.equal(byGroup.homepage, 4); // a b c e
  assert.equal(byGroup["smart-contacts"], 1);
  assert.equal(byGroup["customer-tools"], 1);
  assert.equal(byGroup.automation, 0);
  assert.equal(stats.pages[0].group, "homepage"); // sorted desc
});

check("formatPlus", () => {
  assert.equal(formatPlus(1234567), "12,34,567+");
  assert.equal(formatPlus(0), "0+");
});

console.log(`\n${passed} visitors-count checks passed`);
