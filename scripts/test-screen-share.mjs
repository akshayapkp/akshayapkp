/* Dummy-data logic tests for Customer Screen Share (2026-12-30).
   Run: node scripts/test-screen-share.mjs */
import assert from "node:assert";
import {
  HostSession, RECONNECT_GRACE_MS, SESSION_TTL_MS,
  channelNameForToken, createShareToken, formatCountdown,
  isEntireScreen, isValidShareToken, normalizeIndianMobile,
  shareLinkFor, whatsappShareUrl,
} from "../lib/screen-share-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const acheck = async (name, fn) => { await fn(); passed++; console.log("ok -", name); };

check("token: 128-bit base64url, unique, validated", () => {
  const a = createShareToken();
  const b = createShareToken();
  assert.equal(a.length, 22);
  assert.ok(isValidShareToken(a));
  assert.notEqual(a, b);
  assert.equal(isValidShareToken("short"), false);
  assert.equal(isValidShareToken(a + "x"), false);
  assert.equal(isValidShareToken("!!!!!!invalid!!!!!!!"), false);
  assert.equal(isValidShareToken(null), false);
});

await acheck("channel name is a hash, never the token", async () => {
  const token = createShareToken();
  const name = await channelNameForToken(token);
  assert.ok(name.startsWith("css-"));
  assert.ok(!name.includes(token));
  assert.equal(name, await channelNameForToken(token)); // stable
  assert.notEqual(name, await channelNameForToken(createShareToken()));
});

check("link carries token in fragment only", () => {
  const token = createShareToken();
  const link = shareLinkFor("https://example.test/", token);
  assert.equal(link, `https://example.test/share-view#${token}`);
});

check("entire screen refused, window/tab allowed", () => {
  assert.equal(isEntireScreen("monitor"), true);
  assert.equal(isEntireScreen("window"), false);
  assert.equal(isEntireScreen("browser"), false);
  assert.equal(isEntireScreen(undefined), false);
});

check("mobile normalisation + WhatsApp Web URL (dummy numbers)", () => {
  assert.deepEqual(normalizeIndianMobile("98765 43210"), { ok: true, phone: "919876543210" });
  assert.deepEqual(normalizeIndianMobile("+91 9876543210"), { ok: true, phone: "919876543210" });
  assert.deepEqual(normalizeIndianMobile("09876543210"), { ok: true, phone: "919876543210" });
  assert.equal(normalizeIndianMobile("12345").ok, false);
  assert.equal(normalizeIndianMobile("1234567890").ok, false); // not a mobile series
  assert.equal(normalizeIndianMobile("").ok, false);
  const url = whatsappShareUrl("9876543210", "https://example.test/share-view#abc");
  assert.ok(url.startsWith("https://web.whatsapp.com/send?phone=919876543210&text="));
  assert.ok(decodeURIComponent(url).includes("AKSHAYA POOKIPARAMB"));
  assert.ok(decodeURIComponent(url).includes("https://example.test/share-view#abc"));
  assert.equal(whatsappShareUrl("123", "https://example.test/"), null);
});

check("one viewer only; second viewer refused", () => {
  const s = new HostSession(1000);
  assert.equal(s.hello("viewer-a", 1000), "accept");
  assert.equal(s.hello("viewer-b", 2000), "reject-in-use");
  assert.equal(s.hello("viewer-a", 3000), "accept"); // retry/reconnect
  assert.equal(s.phase, "connected");
});

check("customer close (bye) kills the link for everyone", () => {
  const s = new HostSession(0);
  s.hello("viewer-a", 0);
  assert.equal(s.bye("viewer-b"), false); // stranger cannot kill it
  assert.equal(s.bye("viewer-a"), true);
  assert.equal(s.phase, "ended");
  assert.equal(s.endReason, "customer-closed");
  assert.equal(s.hello("viewer-a", 1000), "reject-ended");
  assert.equal(s.hello("viewer-c", 1000), "reject-ended");
});

check("drop + same viewer reconnects inside grace; after grace link dies", () => {
  const s = new HostSession(0);
  s.hello("viewer-a", 0);
  s.viewerDropped("viewer-a", 10_000);
  assert.equal(s.phase, "away");
  assert.equal(s.hello("viewer-b", 20_000), "reject-in-use"); // still claimed
  assert.equal(s.hello("viewer-a", 10_000 + RECONNECT_GRACE_MS - 1), "accept");
  assert.equal(s.phase, "connected");

  const s2 = new HostSession(0);
  s2.hello("viewer-a", 0);
  s2.viewerDropped("viewer-a", 10_000);
  assert.equal(s2.tick(10_000 + RECONNECT_GRACE_MS), true);
  assert.equal(s2.endReason, "customer-closed");
  assert.equal(s2.hello("viewer-a", 10_000 + RECONNECT_GRACE_MS + 1), "reject-ended");
});

check("expiry kills the link at 10 minutes", () => {
  const s = new HostSession(0);
  assert.equal(s.expiresAt, SESSION_TTL_MS);
  s.hello("viewer-a", 0);
  assert.equal(s.tick(SESSION_TTL_MS - 1), false);
  assert.equal(s.tick(SESSION_TTL_MS), true);
  assert.equal(s.endReason, "expired");
  assert.equal(s.hello("viewer-a", SESSION_TTL_MS + 1), "reject-ended");
});

check("staff stop kills the link; response only from the claimed viewer", () => {
  const s = new HostSession(0);
  s.hello("viewer-a", 0);
  assert.equal(s.respond("viewer-b", "ok", 1000), false);
  assert.equal(s.respond("viewer-a", "correction", 2000), true);
  assert.deepEqual(s.response, { value: "correction", at: 2000 });
  assert.equal(s.respond("viewer-a", "ok", 3000), true); // latest wins
  assert.equal(s.response.value, "ok");
  s.stop();
  assert.equal(s.endReason, "staff-stopped");
  assert.equal(s.respond("viewer-a", "ok", 4000), false);
  assert.equal(s.hello("viewer-a", 4000), "reject-ended");
});

check("countdown formatting", () => {
  assert.equal(formatCountdown(600_000), "10:00");
  assert.equal(formatCountdown(61_000), "1:01");
  assert.equal(formatCountdown(0), "0:00");
  assert.equal(formatCountdown(-5), "0:00");
});

console.log(`\n${passed} checks passed`);
