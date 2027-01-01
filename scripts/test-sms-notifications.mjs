/* Dummy-data logic tests for SMS Notifications (2027-01-01).
   Run: node scripts/test-sms-notifications.mjs
   No real SMS, no real numbers (all 9xxxxxxxxx dummies). */
import assert from "node:assert";
import {
  SMS_ADMIN_ONLY_MESSAGE,
  SMS_BLOCK_MESSAGE,
  applyStaffSmsSettings,
  checkMonthlyCap,
  cleanRecipients,
  defaultSmsSettings,
  estimateSmsCost,
  fillSmsTemplate,
  isUnicodeSms,
  normalizeIndianMobile,
  isLowBalance,
  normalizeSmsSettings,
  rechargeEstimate,
  smsParts,
  eventEnabled,
  smsSendBlock,
  validateFast2SmsKey,
} from "../lib/sms-core.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

check("defaults: master OFF, credit OFF, no bill event", () => {
  const s = defaultSmsSettings();
  assert.equal(s.enabled, false);
  assert.equal(s.events.workReady, true);
  assert.equal(s.events.bulkAnnouncement, true);
  assert.equal(s.events.creditReminder, false);
  assert.equal("bill" in s.events, false);
  assert.equal(s.ratePerSms, 0.25);
  assert.equal(s.monthlyCap, 1000);
});

check("normalize: stored junk falls back, master only on explicit true", () => {
  assert.equal(normalizeSmsSettings(null).enabled, false);
  assert.equal(normalizeSmsSettings({ enabled: "yes" }).enabled, false);
  assert.equal(normalizeSmsSettings({ enabled: true }).enabled, true);
  assert.equal(normalizeSmsSettings({ ratePerSms: -5 }).ratePerSms, 0.25);
  assert.equal(normalizeSmsSettings({ senderId: " akshya " }).senderId, "AKSHYA");
  const s = normalizeSmsSettings({ templates: { work_ready: { text: "Hi {name}", dltTemplateId: " 123 " } } });
  assert.equal(s.templates.work_ready.text, "Hi {name}");
  assert.equal(s.templates.work_ready.dltTemplateId, "123");
  assert.ok(s.templates.announcement.text.includes("AKSHAYA"));
});

check("default templates fit one GSM part after variables", () => {
  const s = defaultSmsSettings();
  const ready = fillSmsTemplate(s.templates.work_ready.text, { name: "Dummy Customer", service: "PAN Card" });
  assert.equal(smsParts(ready).parts, 1);
  assert.equal(smsParts(ready).unicode, false);
  const credit = fillSmsTemplate(s.templates.credit_reminder.text, { name: "Dummy", amount: 1250 });
  assert.equal(smsParts(credit).parts, 1);
});

check("part count: GSM 160/153, Unicode 70/67", () => {
  assert.equal(smsParts("").parts, 0);
  assert.equal(smsParts("a".repeat(160)).parts, 1);
  assert.equal(smsParts("a".repeat(161)).parts, 2);
  assert.equal(smsParts("a".repeat(306)).parts, 2);
  assert.equal(smsParts("a".repeat(307)).parts, 3);
  assert.equal(isUnicodeSms("അക്ഷയ"), true);
  assert.equal(smsParts("അ".repeat(70)).parts, 1);
  assert.equal(smsParts("അ".repeat(71)).parts, 2);
  assert.equal(smsParts("അ".repeat(134)).parts, 2);
  assert.equal(smsParts("അ".repeat(135)).parts, 3);
});

check("mobile normalize: +91/0/spaces, rejects invalid", () => {
  assert.equal(normalizeIndianMobile("98765 43210"), "9876543210");
  assert.equal(normalizeIndianMobile("+91 98765-43210"), "9876543210");
  assert.equal(normalizeIndianMobile("09876543210"), "9876543210");
  assert.equal(normalizeIndianMobile("1234567890"), null);
  assert.equal(normalizeIndianMobile("98765"), null);
  assert.equal(normalizeIndianMobile(""), null);
  assert.equal(normalizeIndianMobile(null), null);
});

check("recipients dedupe + skip counts", () => {
  const cleaned = cleanRecipients([
    { name: "A", mobile: "9876543210" },
    { name: "A again", mobile: "+91 9876543210" },
    { name: "Bad", mobile: "123" },
    { name: "B", mobile: "8765432109" },
  ]);
  assert.equal(cleaned.valid.length, 2);
  assert.equal(cleaned.valid[0].name, "A");
  assert.equal(cleaned.skippedDuplicate, 1);
  assert.equal(cleaned.skippedInvalid, 1);
});

check("cost estimate: recipients x parts x rate", () => {
  const est = estimateSmsCost(100, 2, 0.25);
  assert.equal(est.totalParts, 200);
  assert.equal(est.estimatedCost, 50);
  assert.equal(estimateSmsCost(3, 1, 0.25).estimatedCost, 0.75);
});

check("monthly cap blocks beyond cap", () => {
  assert.deepEqual(checkMonthlyCap(900, 100, 1000), { ok: true, remaining: 100 });
  assert.equal(checkMonthlyCap(900, 101, 1000).ok, false);
  assert.equal(checkMonthlyCap(0, 1, 0).ok, false);
});

check("send guardrails: master off / event off / no key / cap", () => {
  const base = { type: "work_ready", hasApiKey: true, recipientCount: 1, partsPerMessage: 1, usedPartsThisMonth: 0 };
  assert.equal(smsSendBlock({ ...base, settings: defaultSmsSettings() }), "master_off");

  const on = normalizeSmsSettings({
    enabled: true, senderId: "AKSHYA",
    templates: { work_ready: { text: "x", dltTemplateId: "111" }, credit_reminder: { text: "x", dltTemplateId: "222" } },
  });
  assert.equal(smsSendBlock({ ...base, settings: on }), null);
  assert.equal(smsSendBlock({ ...base, settings: on, type: "credit_reminder" }), "event_off");
  assert.equal(smsSendBlock({ ...base, settings: on, hasApiKey: false }), "no_key");
  assert.equal(smsSendBlock({ ...base, settings: on, recipientCount: 0 }), "no_recipients");
  assert.equal(smsSendBlock({ ...base, settings: on, recipientCount: 501 }), "too_many");
  assert.equal(smsSendBlock({ ...base, settings: on, usedPartsThisMonth: 1000 }), "cap_reached");
  // Mock sends skip key/sender/template requirements but not master/cap.
  assert.equal(smsSendBlock({ ...base, settings: on, hasApiKey: false, mock: true }), null);
  assert.equal(smsSendBlock({ ...base, settings: defaultSmsSettings(), mock: true }), "master_off");
});

check("every block reason has a plain Malayalam message", () => {
  for (const [reason, message] of Object.entries(SMS_BLOCK_MESSAGE)) {
    assert.ok(message.length > 20, reason);
    assert.ok(/[ഀ-ൿ]/.test(message), reason);
  }
});

check("Fast2SMS key format check", () => {
  assert.equal(validateFast2SmsKey("dummykey1234567890abcd"), "dummykey1234567890abcd");
  assert.equal(validateFast2SmsKey("short"), null);
  assert.equal(validateFast2SmsKey("has space in the key value"), null);
  assert.equal(validateFast2SmsKey(42), null);
});

check("recharge helper: GST 18% on top, approx SMS, minimum", () => {
  const r = rechargeEstimate(500, 0.25);
  assert.equal(r.gst, 90);
  assert.equal(r.totalToPay, 590);
  assert.equal(r.approxSms, 2000);
  assert.equal(r.belowMinimum, false);
  assert.equal(rechargeEstimate(50, 0.25).belowMinimum, true);
  assert.equal(rechargeEstimate(100, 0.25).totalToPay, 118);
});

check("low balance threshold", () => {
  assert.equal(isLowBalance(80, 100), true);
  assert.equal(isLowBalance(100, 100), false);
  assert.equal(defaultSmsSettings().lowBalanceThreshold, 100);
});

check("staff settings: only low-balance threshold changes, admin fields preserved", () => {
  const current = normalizeSmsSettings({
    enabled: true,
    senderId: "AKSHYA",
    dltEntityId: "ENTITY1",
    events: { workReady: true, bulkAnnouncement: false, creditReminder: false },
    ratePerSms: 0.25,
    monthlyCap: 1000,
    lowBalanceThreshold: 100,
    templates: { work_ready: { text: "Ready {name}", dltTemplateId: "111" } },
  });
  // Staff request trying to change everything admin-only:
  const after = applyStaffSmsSettings(current, {
    enabled: false,
    senderId: "HACKED",
    dltEntityId: "HACKED",
    events: { workReady: false, bulkAnnouncement: true, creditReminder: true },
    ratePerSms: 0.01,
    monthlyCap: 999999,
    lowBalanceThreshold: 250,
    templates: { work_ready: { text: "Changed", dltTemplateId: "999" } },
  });
  assert.equal(after.lowBalanceThreshold, 250); // staff-editable
  assert.equal(after.enabled, true);
  assert.equal(after.senderId, "AKSHYA");
  assert.equal(after.dltEntityId, "ENTITY1");
  assert.deepEqual(after.events, current.events);
  assert.equal(after.ratePerSms, 0.25);
  assert.equal(after.monthlyCap, 1000);
  assert.equal(after.templates.work_ready.text, "Ready {name}");
  assert.equal(after.templates.work_ready.dltTemplateId, "111");
  // Junk threshold keeps current; master OFF stays OFF for staff.
  assert.equal(applyStaffSmsSettings(current, { lowBalanceThreshold: "abc" }).lowBalanceThreshold, 100);
  assert.equal(applyStaffSmsSettings(defaultSmsSettings(), { enabled: true }).enabled, false);
  assert.ok(/[ഀ-ൿ]/.test(SMS_ADMIN_ONLY_MESSAGE));
});

check("travel update template + event (final-merge hook)", () => {
  const s = defaultSmsSettings();
  assert.equal(s.events.travelUpdate, true);
  assert.ok(s.templates.travel_update.text.includes("AKSHAYA POOKIPARAMB"));
  assert.equal(eventEnabled(s, "travel_update"), true);
  assert.equal(eventEnabled(normalizeSmsSettings({ events: { travelUpdate: false } }), "travel_update"), false);
  // Old saved settings without the new field keep it ON, master still OFF.
  const old = normalizeSmsSettings({ events: { workReady: true } });
  assert.equal(old.events.travelUpdate, true);
  assert.equal(old.enabled, false);
  const filled = fillSmsTemplate(s.templates.travel_update.text,
    { name: "Dummy", service: "Bus", message: "Booked: A to B. Ref TD-2027-0001" });
  assert.equal(smsParts(filled).parts, 1);
});

console.log(`\n${passed} checks passed`);
