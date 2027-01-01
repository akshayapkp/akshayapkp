/* Dummy-data tests: ഇന്നത്തെ വാർത്തകൾ validation / merge / RSS parser.
   Run: node scripts/test-news-hybrid.mjs */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  dedupeNews, isNewsStale, mergeNews, newsCountsByCategory,
  nextNewsSlotLabel, relativeTimeMl, validateNews,
} from "../lib/news-core.ts";
import { NEWS_FEEDS, parseFeedXml } from "../lib/news-rss.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const NOW = new Date("2027-01-01T10:00:00+05:30").getTime();
const item = (over = {}) => ({
  id: "n1", headline: "കേരളത്തിൽ മഴ ശക്തമാകും",
  summary: "അടുത്ത രണ്ട് ദിവസം ശക്തമായ മഴയ്ക്ക് സാധ്യതയുണ്ടെന്ന് കാലാവസ്ഥാ വകുപ്പ് അറിയിച്ചു.",
  category: "കേരളം", source: "കാലാവസ്ഥാ വകുപ്പ്",
  link: "https://example.gov.in/news/1",
  publishedAt: "2027-01-01T08:00:00+05:30", ...over,
});
const rssItem = (over = {}) => ({ ...item({ id: "rss-1", headline: "RSS headline", link: "https://example.in/rss-default" }), origin: "rss", ...over });

check("valid list passes, origin instinct", () => {
  const v = validateNews({ items: [item()] });
  assert.ok("items" in v); assert.equal(v.items[0].origin, "instinct");
});
check("rejects HTML, missing source, bad category, future date, dup id, >40", () => {
  assert.ok("error" in validateNews({ items: [item({ headline: "<b>x</b>" })] }));
  assert.ok("error" in validateNews({ items: [item({ source: "" })] }));
  assert.ok("error" in validateNews({ items: [item({ category: "സിനിമ" })] }));
  assert.ok("error" in validateNews({ items: [item({ publishedAt: "2999-01-01T00:00:00Z" })] }));
  assert.ok("error" in validateNews({ items: [item(), item()] }));
  assert.ok("error" in validateNews({ items: Array.from({ length: 41 }, (_, i) => item({ id: "n" + i })) }));
  assert.ok("error" in validateNews({ items: [item({ link: "http://x.in" })] }));
});
check("stale: null and >6h stale, fresh not", () => {
  assert.equal(isNewsStale(null, NOW), true);
  assert.equal(isNewsStale(new Date(NOW - 7 * 3600e3).toISOString(), NOW), true);
  assert.equal(isNewsStale(new Date(NOW - 3600e3).toISOString(), NOW), false);
});
check("merge: fresh full instinct list excludes RSS", () => {
  const instinct = Array.from({ length: 6 }, (_, i) => ({ ...item({ id: "i" + i, headline: "വാർത്ത " + i, link: "https://example.gov.in/n" + i }), origin: "instinct" }));
  const m = mergeNews({ instinct, rss: [rssItem()], hiddenIds: [], instinctUpdatedAt: new Date(NOW - 3600e3).toISOString(), now: NOW });
  assert.equal(m.rssUsed, false); assert.equal(m.items.length, 6);
});
check("merge: stale instinct joins RSS, dedupe, hidden excluded, newest first", () => {
  const instinct = [{ ...item(), origin: "instinct" }];
  const rss = [rssItem({ link: "https://example.in/rss1", publishedAt: "2027-01-01T09:30:00+05:30" }),
    rssItem({ id: "rss-2", headline: "കേരളത്തിൽ മഴ ശക്തമാകും", link: "https://example.gov.in/other" }),
    rssItem({ id: "rss-hidden", headline: "മറയ്ക്കേണ്ടത്" })];
  const m = mergeNews({ instinct, rss, hiddenIds: ["rss-hidden"], instinctUpdatedAt: null, now: NOW });
  assert.equal(m.rssUsed, true); assert.equal(m.stale, true);
  assert.deepEqual(m.items.map((i) => i.id), ["rss-1", "n1"]);
});
check("merge: thin instinct (<5) joins RSS even when fresh", () => {
  const m = mergeNews({ instinct: [{ ...item(), origin: "instinct" }], rss: [rssItem()], hiddenIds: [], instinctUpdatedAt: new Date(NOW).toISOString(), now: NOW });
  assert.equal(m.rssUsed, true); assert.equal(m.items.length, 2);
});
check("dedupe by link and normalized title", () => {
  const out = dedupeNews([rssItem(), rssItem({ id: "x", headline: "വേറെ" }), rssItem({ id: "y", link: "https://example.gov.in/2" })]);
  assert.equal(out.length, 1);
});
check("category counts tally", () => {
  const items = [item(), item({ category: "കായികം" }), item({ category: "കായികം" })]
    .map((i) => ({ ...i, origin: "instinct" }));
  const c = newsCountsByCategory(items);
  assert.equal(c["കേരളം"], 1); assert.equal(c["കായികം"], 2);
  assert.equal(Object.values(c).reduce((a, b) => a + b, 0), 3);
});
check("relative time Malayalam", () => {
  assert.equal(relativeTimeMl(new Date(NOW - 25 * 60e3).toISOString(), NOW), "25 മിനിറ്റ് മുമ്പ്");
  assert.equal(relativeTimeMl(new Date(NOW - 90 * 60e3).toISOString(), NOW), "1 മണിക്കൂർ 30 മിനിറ്റ് മുമ്പ്");
  assert.equal(relativeTimeMl(new Date(NOW - 26 * 3600e3).toISOString(), NOW), "ഇന്നലെ");
});
check("next slot label", () => {
  assert.match(nextNewsSlotLabel(new Date("2027-01-01T08:00:00+05:30")), /ഉച്ചയ്ക്ക് 1/);
  assert.match(nextNewsSlotLabel(new Date("2027-01-01T22:00:00+05:30")), /നാളെ രാവിലെ 7/);
});
check("RSS parser: RSS fixture, entities, excerpt cap, https only", () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item><title><![CDATA[മഴ &amp; കാറ്റ്]]></title><link>https://example.in/a</link>
    <description>${"വിവരം ".repeat(80)}</description><pubDate>Fri, 01 Jan 2027 04:00:00 GMT</pubDate></item>
    <item><title>http only</title><link>http://example.in/b</link><description>x</description></item>
  </channel></rss>`;
  const out = parseFeedXml(xml, NEWS_FEEDS[0]);
  assert.equal(out.length, 1);
  assert.equal(out[0].headline, "മഴ & കാറ്റ്");
  assert.ok(out[0].summary.length <= 240);
  assert.equal(out[0].origin, "rss"); assert.equal(out[0].source, NEWS_FEEDS[0].source);
});
check("RSS parser: Atom fixture", () => {
  const xml = `<feed><entry><title>Atom headline</title><link href="https://example.in/c"/>
    <summary>ചുരുക്കം</summary><updated>2027-01-01T03:00:00Z</updated></entry></feed>`;
  const out = parseFeedXml(xml, NEWS_FEEDS[2]);
  assert.equal(out.length, 1); assert.equal(out[0].category, "സർക്കാർ അറിയിപ്പുകൾ");
});
check("wiring: public route merges + staff route session-gated + homepage card", () => {
  const pub = readFileSync(new URL("../app/api/news/route.ts", import.meta.url), "utf8");
  assert.match(pub, /mergeNews/); assert.match(pub, /hiddenIds/);
  const staff = readFileSync(new URL("../app/api/news/staff/route.ts", import.meta.url), "utf8");
  assert.match(staff, /getResumeSession/); assert.match(staff, /set-hidden/);
  const home = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(home, /<HomeNews \/>/);
  const notices = readFileSync(new URL("../app/dashboard/notices/page.tsx", import.meta.url), "utf8");
  assert.match(notices, /വാർത്തകൾ — Staff control/);
});
console.log(`\n${passed} checks passed`);
