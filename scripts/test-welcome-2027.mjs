/* Welcome 2027 first-login greeting tests (dummy logins only).
   Run: node scripts/test-welcome-2027.mjs
   Window = January 2027 IST; once per login via the shared
   user-preferences store ("welcome2027Seen", personal-only) with a
   per-username localStorage fallback key. */
import assert from "node:assert";
import {
  isWelcome2027Window,
  shouldShowWelcome2027,
  welcome2027LocalKey,
} from "../lib/welcome-2027.ts";
import {
  canWriteScope,
  isPrefKey,
  prefsFromPayload,
  resolvePreference,
  sanitizePreference,
} from "../lib/user-preferences.ts";

let n = 0;
const check = (label, cond) => { assert.ok(cond, label); n++; console.log("ok -", label); };
const at = (ist) => new Date(`${ist}T10:00:00+05:30`);
const fresh = { seenShared: false, seenLocal: false, preview: false };

// Window boundaries (IST)
check("2026-12-31: not yet", !isWelcome2027Window(at("2026-12-31")));
check("2027-01-01: window opens", isWelcome2027Window(at("2027-01-01")));
check("2027-01-31: last day", isWelcome2027Window(at("2027-01-31")));
check("2027-02-01: window closed", !isWelcome2027Window(at("2027-02-01")));
check("IST midnight edge: Dec 31 19:00Z = Jan 1 IST, open",
  isWelcome2027Window(new Date("2026-12-31T19:00:00Z")));
check("IST midnight edge: Dec 31 18:29Z = Dec 31 IST, closed",
  !isWelcome2027Window(new Date("2026-12-31T18:29:00Z")));

// Once-per-login decision
check("first login Jan 1: shows", shouldShowWelcome2027(fresh, at("2027-01-01")));
check("first login Jan 20 (late first login): shows",
  shouldShowWelcome2027(fresh, at("2027-01-20")));
check("already dismissed (shared store): never again, any computer",
  !shouldShowWelcome2027({ ...fresh, seenShared: true }, at("2027-01-05")));
check("already dismissed (this device): hidden",
  !shouldShowWelcome2027({ ...fresh, seenLocal: true }, at("2027-01-05")));
check("February first login: no stale greeting",
  !shouldShowWelcome2027(fresh, at("2027-02-10")));
check("preview override shows even after seen / outside window",
  shouldShowWelcome2027({ seenShared: true, seenLocal: true, preview: true }, at("2027-06-15")));

// Local fallback key is per login, case-insensitive
check("local key per username, case-insensitive",
  welcome2027LocalKey(" Irfan ") === welcome2027LocalKey("irfan") &&
  welcome2027LocalKey("irfan") !== welcome2027LocalKey("staff2"));

// Shared store wiring: registered, personal-only, sanitized
check("welcome2027Seen is a registered pref key", isPrefKey("welcome2027Seen"));
check("staff can save own seen flag", canWriteScope("staff", "welcome2027Seen", "own"));
check("nobody can write it as common (personal-only)",
  !canWriteScope("admin", "welcome2027Seen", "common"));
check("sanitizer accepts {seen:true, seenAt}",
  sanitizePreference("welcome2027Seen", { seen: true, seenAt: "2027-01-01T04:30:00.000Z" })?.seen === true);
check("sanitizer rejects seen:false / junk",
  sanitizePreference("welcome2027Seen", { seen: false }) === null &&
  sanitizePreference("welcome2027Seen", "yes") === null);
check("stored payload round-trips; common row never supplies it",
  prefsFromPayload({ prefs: { welcome2027Seen: { seen: true } } }).welcome2027Seen?.seen === true &&
  resolvePreference("welcome2027Seen", {}, { welcome2027Seen: { seen: true } }) === undefined);

console.log(`\n${n}/${n} welcome-2027 tests passed`);
