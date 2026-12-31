/* Dummy-data logic tests for Mascot Buddy (അക്ഷയ ചേച്ചി, 2026-12-30).
   Run: node scripts/test-mascot-buddy.mjs
   Covers: true-random entry/exit sides (both occur, no alternation
   logic), shuffled note order, note-topic → character mapping,
   login/logout timing maths vs centre open/close, route exclusions,
   settings sanitizers, and the Feature Permissions registry entry. */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  CUSTOMER_NOTES,
  DEFAULT_MASCOT_SETTINGS,
  MASCOT_CHARACTERS,
  MASCOT_CHARACTER_IDS,
  TOPIC_CHARACTER,
  characterForNote,
  characterForNotePersonal,
  nextRotationCharacter,
  clickRunTarget,
  clockLineKey,
  effectiveMascotOptions,
  frequencyBaseMs,
  is3DCharacter,
  istMinutes,
  jitter,
  loginTiming,
  migrateMascotCharacterId,
  logoutTiming,
  mascotModeForPath,
  parseTimeToMinutes,
  pickIdleAction,
  randomSide,
  randomStopSpot,
  resolveAreaCharacter,
  resolvePersonalCharacter,
  sanitizeMascotPersonalPref,
  sanitizeMascotSettings,
  shuffled,
  sizeScale,
  MASCOT_BOB_PEAK,
  MASCOT_TOP_Y,
  mascotFrameBounds,
} from "../lib/mascot-buddy.ts";
import { PERMISSION_CATALOG, hasFeatureAccess, mergePermissions } from "../lib/feature-permissions.ts";
import { FEATURE_REGISTRY, settingsCardFeatures } from "../lib/site-features.ts";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok -", name); };

/* ---- 🎲 randomness: both sides occur, no alternation pattern ---- */
check("randomSide: both sides occur over many rolls", () => {
  const sides = Array.from({ length: 400 }, () => randomSide());
  assert.ok(sides.includes("left") && sides.includes("right"));
  const lefts = sides.filter((s) => s === "left").length;
  assert.ok(lefts > 120 && lefts < 280, `roughly balanced, got ${lefts}/400 left`);
});

check("randomSide: NOT alternating (same side repeats happen)", () => {
  // With alternation logic, L/R would strictly take turns and a
  // repeat would be impossible. True random must repeat sometimes.
  const sides = Array.from({ length: 200 }, () => randomSide());
  let repeats = 0;
  for (let i = 1; i < sides.length; i++) if (sides[i] === sides[i - 1]) repeats++;
  assert.ok(repeats > 40, `expected many same-side repeats, got ${repeats}`);
});

check("randomSide: seeded rng proves pure coin flip (no memory)", () => {
  assert.equal(randomSide(() => 0.1), "left");
  assert.equal(randomSide(() => 0.9), "right");
  // Same rng value twice = same side twice: no alternation state.
  assert.equal(randomSide(() => 0.1), randomSide(() => 0.1));
});

check("component source: entry/exit use randomSide, no alternation state", () => {
  const src = readFileSync("app/components/mascot/MascotBuddy.tsx", "utf8");
  assert.ok(src.includes("enterFrom(randomSide()"), "entry side random");
  assert.ok(src.includes("exitTo(randomSide()"), "exit side random");
  assert.ok(!/lastSide|toggleSide|sideRef|prevSide/.test(src), "no alternation logic");
});

check("stop spot: random within the entry half", () => {
  const leftSpots = new Set(Array.from({ length: 60 }, () => Math.round(randomStopSpot("left", 1200))));
  const rightSpots = new Set(Array.from({ length: 60 }, () => Math.round(randomStopSpot("right", 1200))));
  assert.ok(leftSpots.size > 30, "left spots vary");
  assert.ok(rightSpots.size > 30, "right spots vary");
  assert.ok([...leftSpots].every((x) => x < 600), "left entry stops in left half");
  assert.ok([...rightSpots].every((x) => x >= 600), "right entry stops in right half");
});

check("click-run: mostly away, sometimes turns back", () => {
  // Standing left of centre: away = right side, turn-back = left.
  let away = 0, back = 0;
  for (let i = 0; i < 400; i++) {
    const t = clickRunTarget(100, 1200);
    if (t > 600) away++; else back++;
  }
  assert.ok(away > back, `away ${away} should beat turn-back ${back}`);
  assert.ok(back > 30, `turn-back must really happen, got ${back}`);
});

check("note order shuffled: same notes, different order each round", () => {
  const a = shuffled(CUSTOMER_NOTES).map((n) => n.text);
  const b = shuffled(CUSTOMER_NOTES).map((n) => n.text);
  assert.equal(a.length, CUSTOMER_NOTES.length);
  assert.deepEqual([...a].sort(), [...b].sort(), "same set of notes");
  // Two shuffles of 16 items matching exactly is ~impossible.
  const orders = new Set(
    Array.from({ length: 8 }, () => shuffled(CUSTOMER_NOTES).map((n) => n.topic + n.text.slice(0, 6)).join("|"))
  );
  assert.ok(orders.size > 4, "orders vary between rounds");
});

check("timing jitter: 0.7x–1.4x, not fixed", () => {
  const values = new Set(Array.from({ length: 80 }, () => jitter(10000)));
  assert.ok(values.size > 40, "jittered values vary");
  assert.ok([...values].every((v) => v >= 7000 && v <= 14000));
});

check("idle action: random incl. dance/wave/sit; sleep staff-only", () => {
  const staff = new Set(Array.from({ length: 300 }, () => pickIdleAction("staff")));
  assert.ok(staff.has("dance") && staff.has("wave") && staff.has("sit") && staff.has("sleep"));
  const customer = new Set(Array.from({ length: 300 }, () => pickIdleAction("customer")));
  assert.ok(!customer.has("sleep"), "customer never sleeps");
});

/* ---- customer notes: exact voice, topics, no staff reminders ---- */
check("21 customer notes in the ഇതുവരെ…എടുത്തില്ലേ voice", () => {
  assert.equal(CUSTOMER_NOTES.length, 21);
  const joined = CUSTOMER_NOTES.map((n) => n.text).join(" ");
  for (const must of ["ആധാർ photo മാറ്റാൻ സുവർണ്ണ അവസരം", "പഞ്ചായത്ത് നികുതിയും വില്ലേജ് നികുതിയും",
    "KSEB bill", "വെള്ളത്തിന്റെ bill", "പോലീസ് ക്ലിയറൻസ്", "ആരോഗ്യ ഇൻഷുറൻസ്", "PAN card", "പാസ്പോർട്ട്"])
    assert.ok(joined.includes(must), must);
  assert.ok(CUSTOMER_NOTES.slice(0, 9).every((n) => n.text.includes("ഇതുവരെ") && n.text.includes("ഞങ്ങൾ സഹായിക്കാം")));
  // Water/food/tea REMINDERS are staff-only (water BILL note is fine).
  assert.ok(!joined.includes("വെള്ളം കുടിച്ചോ"), "no water reminder for customers");
  assert.ok(!joined.includes("ഭക്ഷണം കഴിച്ചോ"), "no lunch reminder for customers");
  assert.ok(!joined.includes("ചായ കുടിച്ചോ"), "no tea reminder for customers");
});

check("note-topic mapping: aadhaar/police/health/kseb→3D avatars, else Chechi", () => {
  assert.equal(TOPIC_CHARACTER.aadhaar, "aadhaar3d");
  assert.equal(TOPIC_CHARACTER.police, "police3d");
  assert.equal(TOPIC_CHARACTER.health, "doctor3d");
  assert.equal(TOPIC_CHARACTER.kseb, "kseb3d");
  assert.equal(TOPIC_CHARACTER.farmer, "farmer3d");
  assert.equal(TOPIC_CHARACTER.student, "student3d");
  assert.equal(TOPIC_CHARACTER.postal, "postman3d");
  assert.equal(TOPIC_CHARACTER.fire, "firefighter3d");
  assert.equal(TOPIC_CHARACTER.nurse, "nurse3d");
  assert.equal(TOPIC_CHARACTER.health, "doctor3d");
  assert.equal(TOPIC_CHARACTER.naadan, "naadan3d");
  const postalNotes = CUSTOMER_NOTES.filter((n) => n.topic === "postal");
  assert.equal(postalNotes.length, 2, "passport + postman delivery");
  assert.ok(postalNotes.some((n) => n.text.includes("postman കൊണ്ടുവരും")));
  assert.equal(TOPIC_CHARACTER.general, "chechi3d");
  const mixed = { ...DEFAULT_MASCOT_SETTINGS, characterMode: "mixed" };
  for (const note of CUSTOMER_NOTES) {
    if (note.topic === "general") {
      const got = characterForNote(mixed, note, () => 0, "chechi3d");
      assert.notEqual(got, "chechi3d", "general note rotates away from previous");
      assert.ok(MASCOT_CHARACTER_IDS.includes(got));
    } else {
      assert.equal(characterForNote(mixed, note), TOPIC_CHARACTER[note.topic], note.text);
    }
  }
  const aadhaarNotes = CUSTOMER_NOTES.filter((n) => n.topic === "aadhaar");
  assert.equal(aadhaarNotes.length, 2, "aadhaar update + aadhaar photo");
  assert.ok(aadhaarNotes.every((n) => n.text.includes("ആധാർ")));
});

check("character resolution: Mixed default / chechi-only / fixed per area", () => {
  const d = DEFAULT_MASCOT_SETTINGS;
  assert.equal(d.characterMode, "mixed", "Mixed is the out-of-box default");
  assert.equal(d.customerCharacter, "mixed");
  assert.equal(d.staffCharacter, "mixed");
  assert.equal(resolveAreaCharacter(d, "customer"), "mixed");
  assert.equal(resolveAreaCharacter(d, "staff"), "mixed", "staff rotates too, not Chechi-fixed");
  const mixed = { ...d, characterMode: "mixed", staffCharacter: "akku3d" };
  assert.equal(resolveAreaCharacter(mixed, "customer"), "mixed");
  assert.equal(resolveAreaCharacter(mixed, "staff"), "akku3d");
  const mixedStaffMixed = { ...d, characterMode: "mixed", staffCharacter: "mixed" };
  assert.equal(resolveAreaCharacter(mixedStaffMixed, "staff"), "mixed");
  const fixed = { ...d, characterMode: "fixed", customerCharacter: "doctor3d", staffCharacter: "police3d" };
  assert.equal(resolveAreaCharacter(fixed, "customer"), "doctor3d");
  assert.equal(resolveAreaCharacter(fixed, "staff"), "police3d");
  // Admin-chosen Chechi-only ignores a stray note topic.
  const chechiOnly = { ...d, characterMode: "chechi3d" };
  assert.equal(characterForNote(chechiOnly, CUSTOMER_NOTES.find((n) => n.topic === "police")), "chechi3d");
  // Default Mixed: police note brings Police, Aadhaar brings the kid.
  assert.equal(characterForNote(d, CUSTOMER_NOTES.find((n) => n.topic === "police")), "police3d");
  assert.equal(characterForNote(d, CUSTOMER_NOTES.find((n) => n.topic === "aadhaar")), "aadhaar3d");
  // Mixed: general notes use the selected main character (incl. 3D Chechi),
  // Aadhaar notes always bring the 3D Aadhaar kid.
  const mixed3d = { ...d, characterMode: "mixed", customerCharacter: "chechi3d" };
  assert.equal(characterForNote(mixed3d, CUSTOMER_NOTES.find((n) => n.topic === "general")), "chechi3d");
  assert.equal(characterForNote(mixed3d, CUSTOMER_NOTES.find((n) => n.topic === "aadhaar")), "aadhaar3d");
  assert.equal(is3DCharacter("chechi3d"), true);
  assert.equal(is3DCharacter("aadhaar3d"), true);
  assert.equal(is3DCharacter("akku3d"), true);
  assert.equal(is3DCharacter("police3d"), true);
  assert.equal(is3DCharacter("doctor3d"), true);
  assert.equal(is3DCharacter("kseb3d"), true);
  assert.equal(is3DCharacter("farmer3d"), true);
  assert.equal(is3DCharacter("student3d"), true);
  assert.equal(is3DCharacter("postman3d"), true);
  assert.equal(is3DCharacter("firefighter3d"), true);
  assert.equal(is3DCharacter("nurse3d"), true);
  assert.equal(is3DCharacter("naadan3d"), true);
});

check("library: exactly the 12 true-3D avatars, no old SVG characters", () => {
  assert.deepEqual(MASCOT_CHARACTER_IDS, [
    "chechi3d", "aadhaar3d", "akku3d", "police3d",
    "doctor3d", "kseb3d", "farmer3d", "student3d", "postman3d",
    "firefighter3d", "nurse3d", "naadan3d",
  ]);
  assert.deepEqual(Object.keys(MASCOT_CHARACTERS), MASCOT_CHARACTER_IDS);
  for (const old of ["chechi", "akku", "udai", "police", "doctor"])
    assert.ok(!MASCOT_CHARACTER_IDS.includes(old), `${old} removed`);
  assert.ok(MASCOT_CHARACTER_IDS.every((id) => is3DCharacter(id)));
  // Settings page offers the 12 + Mixed; mode default is Mixed.
  const page = readFileSync("app/dashboard/settings/mascot-buddy/page.tsx", "utf8");
  for (const old of ['value: "chechi"', 'value: "akku"', 'value: "udai"', 'value: "police"', 'value: "doctor"'])
    assert.ok(!page.includes(old), `settings has no ${old}`);
  assert.ok(page.includes('value: "mixed", title: "🎭 Mixed (default)"'), "Mixed named as default");
  // SVG rig code is gone; game/settings thumbnails are the 3D stills.
  const rig = readFileSync("app/components/mascot/MascotCharacter.tsx", "utf8");
  assert.ok(!/<svg|function Chechi|function Akku|function Udai/.test(rig), "no SVG rigs left");
  assert.ok(rig.includes("MASCOT_THUMBNAIL"), "3D thumbnails for cards/game");
});

check("migration: saved old SVG selections become their 3D twin", () => {
  const cases = {
    chechi: "chechi3d", akku: "akku3d", udai: "aadhaar3d",
    police: "police3d", doctor: "doctor3d",
  };
  for (const [old, next] of Object.entries(cases)) {
    assert.equal(migrateMascotCharacterId(old), next, old);
    const clean = sanitizeMascotSettings({
      characterMode: "fixed", customerCharacter: old, staffCharacter: old,
    });
    assert.equal(clean.customerCharacter, next, `customer ${old}`);
    assert.equal(clean.staffCharacter, next, `staff ${old}`);
  }
  // Current 3D ids pass through; junk falls back, never breaks.
  for (const id of MASCOT_CHARACTER_IDS) assert.equal(migrateMascotCharacterId(id), id);
  assert.equal(migrateMascotCharacterId("bogus"), null);
  assert.equal(migrateMascotCharacterId(null), null);
  assert.equal(migrateMascotCharacterId(undefined), null);
  // Old saved mode "chechi" (SVG Chechi only) → 3D Chechi mode,
  // and a full old-shape saved settings object loads clean.
  const oldSaved = sanitizeMascotSettings({
    enabled: true, characterMode: "chechi",
    customerCharacter: "chechi", staffCharacter: "udai",
    openTime: "10:00", closeTime: "17:30",
    size: "normal", frequency: "normal", waterInterval: 60,
  });
  assert.equal(oldSaved.characterMode, "chechi3d");
  assert.equal(oldSaved.customerCharacter, "chechi3d");
  assert.equal(oldSaved.staffCharacter, "aadhaar3d");
  assert.equal(resolveAreaCharacter(oldSaved, "customer"), "chechi3d");
  // Mixed choice itself is untouched by migration.
  assert.equal(sanitizeMascotSettings({ customerCharacter: "mixed" }).customerCharacter, "mixed");
});

/* ---- login/logout timing vs centre open 10:00 / close 17:30 ---- */
check("login timing: late scold with minutes, on-time praise, early praise", () => {
  const s = DEFAULT_MASCOT_SETTINGS;
  const late = loginTiming(parseTimeToMinutes("10:25", 0), s);
  assert.equal(late.kind, "late");
  assert.equal(late.minutesLate, 25);
  assert.ok(late.message.includes("25 മിനിറ്റ് late"), late.message);
  assert.ok(late.message.includes("വൈകിയത്"), late.message);
  const onTime = loginTiming(parseTimeToMinutes("09:55", 0), s);
  assert.equal(onTime.kind, "on-time");
  assert.ok(onTime.message.includes("കൃത്യസമയത്ത്"), onTime.message);
  assert.equal(loginTiming(parseTimeToMinutes("10:10", 0), s).kind, "on-time");
  assert.equal(loginTiming(parseTimeToMinutes("10:11", 0), s).kind, "late");
  const early = loginTiming(parseTimeToMinutes("09:30", 0), s);
  assert.equal(early.kind, "early");
  assert.ok(early.message.includes("30 മിനിറ്റ് മുമ്പേ"), early.message);
  // Admin-changed open time is honoured.
  const custom = { ...s, openTime: "09:00" };
  assert.equal(loginTiming(parseTimeToMinutes("09:25", 0), custom).minutesLate, 25);
});

check("logout timing: early-out question, after-close goodbye", () => {
  const s = DEFAULT_MASCOT_SETTINGS;
  const earlyOut = logoutTiming(parseTimeToMinutes("16:45", 0), s);
  assert.equal(earlyOut.kind, "early-out");
  assert.equal(earlyOut.minutesLeft, 45);
  assert.ok(earlyOut.message.includes("നേരത്തെ പോകുകയാണോ?"), earlyOut.message);
  assert.ok(earlyOut.message.includes("45 മിനിറ്റ് ബാക്കി"), earlyOut.message);
  const after = logoutTiming(parseTimeToMinutes("17:35", 0), s);
  assert.equal(after.kind, "after-close");
  assert.ok(after.message.includes("നാളെ കാണാം"), after.message);
  assert.equal(logoutTiming(parseTimeToMinutes("17:30", 0), s).kind, "on-time");
  const custom = { ...s, closeTime: "18:00" };
  assert.equal(logoutTiming(parseTimeToMinutes("17:30", 0), custom).kind, "early-out");
});

check("IST clock helpers", () => {
  // 04:30 UTC = 10:00 IST.
  assert.equal(istMinutes(new Date("2026-12-30T04:30:00Z")), 600);
  // 12:00 UTC = 17:30 IST.
  assert.equal(istMinutes(new Date("2026-12-30T12:00:00Z")), 1050);
  assert.equal(clockLineKey(9 * 60), "morning");
  assert.equal(clockLineKey(13 * 60), "lunch");
  assert.equal(clockLineKey(16 * 60 + 30), "tea");
  assert.equal(clockLineKey(18 * 60), "evening");
  assert.equal(clockLineKey(21 * 60), "night");
});

/* ---- route modes + exclusions ---- */
check("route modes: customer / login / staff", () => {
  assert.equal(mascotModeForPath("/", false), "customer");
  assert.equal(mascotModeForPath("/smart-contacts", false), "customer");
  assert.equal(mascotModeForPath("/login", false), "login");
  assert.equal(mascotModeForPath("/dashboard", true), "staff");
  assert.equal(mascotModeForPath("/dashboard/tools-hub", true), "staff");
  assert.equal(mascotModeForPath("/photo-studio", true), "staff");
  assert.equal(mascotModeForPath("/dashboard/settings/mascot-buddy", true), "staff");
  // Staff tool opened signed-out = login face, not staff reminders.
  assert.equal(mascotModeForPath("/dashboard", false), "login");
});

check("exclusions: TV / share-view / print-station customer / forms / scan / print routes", () => {
  for (const p of ["/tv", "/tv/abc123", "/share-view", "/print-station/customer",
    "/customer-forms/income", "/customer-forms/police", "/income-affidavit/customer",
    "/attendance/scan", "/dashboard/billed-services/print", "/api/print"])
    assert.equal(mascotModeForPath(p, true), null, p);
  // Staff print-station admin still gets her (print:hidden covers paper).
  assert.equal(mascotModeForPath("/print-station-admin", true), "staff");
});

/* ---- settings sanitizers + effective options ---- */
check("settings sanitizer: defaults + invalid values rejected", () => {
  assert.deepEqual(sanitizeMascotSettings(null), DEFAULT_MASCOT_SETTINGS);
  assert.deepEqual(sanitizeMascotSettings("junk"), DEFAULT_MASCOT_SETTINGS);
  const clean = sanitizeMascotSettings({
    enabled: false, characterMode: "mixed", customerCharacter: "mixed",
    staffCharacter: "bogus", openTime: "25:99", closeTime: "18:00",
    size: "huge", frequency: "high", waterInterval: 45,
  });
  assert.equal(clean.enabled, false);
  assert.equal(clean.characterMode, "mixed");
  assert.equal(clean.customerCharacter, "mixed");
  assert.equal(clean.staffCharacter, "mixed");
  assert.equal(clean.openTime, "10:00");
  assert.equal(clean.closeTime, "18:00");
  assert.equal(clean.size, "normal");
  assert.equal(clean.frequency, "high");
  assert.equal(clean.waterInterval, 60);
  assert.equal(DEFAULT_MASCOT_SETTINGS.openTime, "10:00");
  assert.equal(DEFAULT_MASCOT_SETTINGS.closeTime, "17:30");
  assert.equal(DEFAULT_MASCOT_SETTINGS.waterInterval, 60);
  // 3D characters survive sanitizing (per-area selectable).
  const clean3d = sanitizeMascotSettings({
    characterMode: "fixed", customerCharacter: "chechi3d", staffCharacter: "akku3d",
  });
  assert.equal(clean3d.customerCharacter, "chechi3d");
  assert.equal(clean3d.staffCharacter, "akku3d");
});

check("personal pref + effective options: personal wins, admin master OFF wins all", () => {
  assert.equal(sanitizeMascotPersonalPref(null), null);
  assert.equal(sanitizeMascotPersonalPref({ size: "huge" }), null);
  assert.deepEqual(
    sanitizeMascotPersonalPref({ enabled: false, size: "small", waterInterval: 0, extra: 1 }),
    { enabled: false, size: "small", waterInterval: 0 }
  );
  const s = DEFAULT_MASCOT_SETTINGS;
  assert.deepEqual(effectiveMascotOptions(s, null),
    { enabled: true, size: "normal", frequency: "normal", waterInterval: 60, smartComments: true });
  assert.equal(effectiveMascotOptions(s, { enabled: false }).enabled, false);
  assert.equal(effectiveMascotOptions(s, { size: "large" }).size, "large");
  assert.equal(
    effectiveMascotOptions({ ...s, enabled: false }, { enabled: true }).enabled,
    false,
    "personal cannot re-enable past admin master OFF"
  );
  assert.ok(frequencyBaseMs("normal", "customer") > frequencyBaseMs("normal", "staff"),
    "customer calmer than staff");
  assert.ok(sizeScale("normal", 390) < sizeScale("normal", 1536), "smaller on phone");
});

/* ---- registry: Feature Permissions + Settings card auto-created ---- */
check("registry entry: Mascot Buddy permission defaults ON, settings card present", () => {
  const entry = FEATURE_REGISTRY.find((f) => f.permissionName === "Mascot Buddy");
  assert.ok(entry, "registered in lib/site-features.ts");
  assert.equal(entry.group, "Extra Features");
  assert.deepEqual(entry.defaults, [true, true, true]);
  assert.ok(entry.settingsCard, "settings card");
  assert.equal(entry.settingsCard.action, "route:/dashboard/settings/mascot-buddy");
  const catalog = PERMISSION_CATALOG.find((p) => p.featureName === "Mascot Buddy");
  assert.ok(catalog, "permission toggle auto-created");
  const merged = mergePermissions([]);
  assert.equal(hasFeatureAccess(merged, "Mascot Buddy", "staff"), true);
  assert.equal(hasFeatureAccess(merged, "Mascot Buddy", "admin"), true);
  const off = merged.map((p) =>
    p.featureName === "Mascot Buddy" ? { ...p, staffAccess: false } : p);
  assert.equal(hasFeatureAccess(off, "Mascot Buddy", "staff"), false);
  assert.equal(hasFeatureAccess(off, "Mascot Buddy", "accountant"), true);
  assert.ok(settingsCardFeatures().some((f) => f.permissionName === "Mascot Buddy"));
});

/* ---- bubble: comment only, never the character name (Irfan) ---- */
check("bubble shows only the comment — no name label anywhere", () => {
  const buddy = readFileSync(new URL("../app/components/mascot/MascotBuddy.tsx", import.meta.url), "utf8");
  assert.ok(!buddy.includes("nameLabel"), "no name label element");
  assert.ok(!buddy.includes("showName"), "no showName()");
  assert.ok(!/label\}: \$\{note\.text\}/.test(buddy), "note text has no name prefix");
  assert.ok(buddy.includes("const text = note.text;"), "bubble text is the note alone");
  const lib = readFileSync(new URL("../lib/mascot-buddy.ts", import.meta.url), "utf8");
  assert.ok(!lib.includes("ഞാൻ അക്ഷയ ചേച്ചി"), "greetings do not announce a name");
});


check("rotation: whole library incl Akku, never same twice in a row", () => {
  const seen = new Set();
  let prev = null;
  for (let i = 0; i < 600; i++) {
    const next = nextRotationCharacter(prev);
    assert.notEqual(next, prev);
    seen.add(next);
    prev = next;
  }
  assert.deepEqual([...seen].sort(), [...MASCOT_CHARACTER_IDS].sort());
});

check("legacy triple-Chechi default migrates to Mixed; re-chosen Chechi kept", () => {
  const legacy = sanitizeMascotSettings({
    characterMode: "chechi3d", customerCharacter: "chechi3d", staffCharacter: "chechi3d",
  });
  assert.equal(legacy.characterMode, "mixed");
  assert.equal(legacy.customerCharacter, "mixed");
  assert.equal(legacy.staffCharacter, "mixed");
  assert.equal(legacy.mixedDefaultV2, true);
  const rechosen = sanitizeMascotSettings({
    characterMode: "chechi3d", customerCharacter: "chechi3d", staffCharacter: "chechi3d",
    mixedDefaultV2: true,
  });
  assert.equal(rechosen.characterMode, "chechi3d", "admin re-choice respected");
  const fresh = sanitizeMascotSettings({});
  assert.equal(fresh.characterMode, "mixed");
  assert.equal(resolveAreaCharacter(fresh, "customer"), "mixed");
});

check("personal character choice: fixed wins, mixed forces change, persists", () => {
  const d = DEFAULT_MASCOT_SETTINGS;
  assert.equal(resolvePersonalCharacter(d, { character: "doctor3d" }, "customer"), "doctor3d");
  assert.equal(resolvePersonalCharacter(d, { character: "mixed" }, "staff"), "mixed");
  assert.equal(resolvePersonalCharacter(d, null, "customer"), "mixed");
  const chechiOnly = { ...d, characterMode: "chechi3d" };
  assert.equal(resolvePersonalCharacter(chechiOnly, { character: "akku3d" }, "staff"), "akku3d");
  const police = CUSTOMER_NOTES.find((n) => n.topic === "police");
  assert.equal(characterForNotePersonal(d, { character: "nurse3d" }, police), "nurse3d");
  assert.equal(characterForNotePersonal(chechiOnly, { character: "mixed" }, police), "police3d");
  assert.equal(sanitizeMascotPersonalPref({ character: "akku3d" }).character, "akku3d");
  assert.equal(sanitizeMascotPersonalPref({ character: "mixed" }).character, "mixed");
  assert.equal(sanitizeMascotPersonalPref({ character: "akku" }).character, "akku3d", "legacy id migrates");
  assert.equal(sanitizeMascotPersonalPref({ character: "bogus" }), null);
  // Panel offers the character select; game select unchanged.
  const buddy = readFileSync("app/components/mascot/MascotBuddy.tsx", "utf8");
  assert.ok(buddy.includes("Character തിരഞ്ഞെടുക്കൂ"), "panel character select");
  assert.ok(buddy.includes("Mixed / Auto"), "panel Mixed/Auto option");
});

check("head never cut: frame top clears every character at bob peak", () => {
  // Irfan 2026-12-31: head cut while walking, fine standing. The old
  // frame top (adult y~1.89, kid y~1.77) sat below several standing
  // headgear tops; walk/run/jump bob pushed hair out of the canvas.
  for (const id of MASCOT_CHARACTER_IDS) {
    const kind = id === "aadhaar3d" || id === "akku3d" ? "kid" : "adult";
    const { top, bottom } = mascotFrameBounds(kind);
    for (const [state, bob] of Object.entries(MASCOT_BOB_PEAK)) {
      assert.ok(
        MASCOT_TOP_Y[id] + bob + 0.03 <= top,
        `${id} ${state}: top ${MASCOT_TOP_Y[id]} + bob ${bob} must clear frame top ${top.toFixed(3)}`
      );
    }
    assert.ok(bottom <= -0.05, `${kind} frame bottom ${bottom.toFixed(3)} keeps feet/sit in frame`);
  }
  // Avatar + container actually use the tested framing.
  const avatar = readFileSync("app/components/mascot/Mascot3DAvatar.tsx", "utf8");
  assert.ok(avatar.includes("MASCOT_FRAME"), "avatar uses MASCOT_FRAME");
  const buddy = readFileSync("app/components/mascot/MascotBuddy.tsx", "utf8");
  assert.ok(buddy.includes("const W = 141") && buddy.includes("const H = 180"), "141x180 rig");
  const css = readFileSync("app/components/mascot/mascot.module.css", "utf8");
  assert.ok(css.includes("z-index: 85"), "root stays above page cards");
  assert.ok(css.includes("pointer-events: none"), "root never blocks buttons");
});

console.log(`\n${passed} checks passed`);
