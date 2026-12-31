/* Mascot Buddy — അക്ഷയ ചേച്ചി & friends (2026-12-30).
 *
 * Pure core (no DOM, no DB) so scripts/test-mascot-buddy.mjs can
 * exercise the randomness, note-topic mapping, login-timing maths
 * and route rules with dummy data.
 *
 * RANDOMNESS (Irfan, emphasised): every arrival/exit side, stop
 * spot, wander target, idle action, note order and timer is a fresh
 * Math.random() roll — never alternation, never a pattern. The
 * helpers below take an injectable rng ONLY so tests can prove both
 * sides occur; production always passes Math.random.
 *
 * Settings persistence (no new SQL):
 *   - Admin common settings live in the existing
 *     akshaya_shared_records table (storage_key "mascot-buddy",
 *     record_id "settings") via /api/mascot-settings — public GET
 *     (customer homepage + login page read them signed-out),
 *     admin-only PUT. Same pattern as homepage-settings.
 *   - Per-login staff override (on/off, size, frequency, water) is
 *     the "mascotBuddy" user-preference (lib/user-preferences.ts):
 *     own panel only, admin common default underneath.
 *   - Customer visitors keep their own on/off + size + game best
 *     in localStorage (per-visitor, never sent anywhere).
 */

export type MascotMode = "customer" | "login" | "staff";
/* Only the true-3D avatars (Irfan, 2026-12-31): the old SVG
 * characters were removed from the library; saved selections using
 * their ids migrate to the matching 3D avatar (see
 * migrateMascotCharacterId). */
export type MascotCharacterId =
  | "chechi3d" | "aadhaar3d" | "akku3d" | "police3d" | "doctor3d"
  | "kseb3d" | "farmer3d" | "student3d" | "postman3d"
  | "firefighter3d" | "nurse3d" | "naadan3d";
export type MascotState =
  | "idle" | "walk" | "run" | "wave" | "namaste" | "jump" | "laugh"
  | "cry" | "dizzy" | "dance" | "sit" | "sleep" | "drag" | "scold";
export type MascotFace =
  | "normal" | "happy" | "laugh" | "cry" | "dizzy" | "love" | "sleep" | "wow" | "scold";
export type MascotAreaChoice = MascotCharacterId | "mixed";
export type MascotCharacterMode = "chechi3d" | "mixed" | "fixed";
export type MascotSize = "small" | "normal" | "large";
export type MascotFrequency = "low" | "normal" | "high";
export type MascotWaterInterval = 0 | 30 | 60; // minutes; 0 = off

export interface MascotSettings {
  /** Master switch (admin). Off = nobody sees the mascot anywhere. */
  enabled: boolean;
  characterMode: MascotCharacterMode;
  customerCharacter: MascotAreaChoice;
  staffCharacter: MascotAreaChoice;
  /** Centre open/close, "HH:MM" IST. Login/logout reactions use these. */
  openTime: string;
  closeTime: string;
  size: MascotSize;
  frequency: MascotFrequency;
  waterInterval: MascotWaterInterval;
  /** Staff smart comments (credit / notifications / evening bonus).
   *  Admin common switch; staff-only, never customer homepage. */
  smartComments: boolean;
  /** Set once the Mixed-by-default migration has run (2026-12-31).
   *  Without it, a saved triple-"chechi3d" is the OLD untouched
   *  default (Irfan: character never changed, only Chechi seen) and
   *  migrates to Mixed; with it, an admin re-choosing Chechi-only
   *  in Settings is respected forever. */
  mixedDefaultV2?: boolean;
}

export const DEFAULT_MASCOT_SETTINGS: MascotSettings = {
  enabled: true,
  // Mixed out of the box (Irfan, 2026-12-31): characters visibly
  // change by note topic + rotation without digging in Settings.
  // Admin can still fix one character in Settings -> Mascot Buddy.
  characterMode: "mixed",
  customerCharacter: "mixed",
  staffCharacter: "mixed",
  mixedDefaultV2: true,
  openTime: "10:00",
  closeTime: "17:30",
  size: "normal",
  frequency: "normal",
  waterInterval: 60,
  smartComments: true,
};

/** Per-login / per-visitor override. Undefined field = use common. */
export interface MascotPersonalPref {
  enabled?: boolean;
  size?: MascotSize;
  frequency?: MascotFrequency;
  waterInterval?: MascotWaterInterval;
  /** Own-panel smart comments on/off (under the admin common switch). */
  smartComments?: boolean;
  /** Own character choice from the mascot ⚙️ panel: a fixed 3D
   *  character, or "mixed" to keep changing. Undefined = admin
   *  common choice. Visitor (localStorage) and staff login
   *  (user-preference) are separate stores, never cross-applying. */
  character?: MascotAreaChoice;
}

export const MASCOT_CHARACTERS: Record<
  MascotCharacterId,
  { name: string; label: string; desc: string; accusative: string; withName: string }
> = {
  chechi3d: { name: "3D ചേച്ചി", label: "✨ 3D ചേച്ചി", desc: "ശരിക്കും 3D — drag ചെയ്ത് 360° തിരിക്കാം", accusative: "ചേച്ചിയെ", withName: "ചേച്ചിയൊപ്പം" },
  aadhaar3d: { name: "3D ആധാർ കുട്ടി", label: "✨ 3D ആധാർ കുട്ടി", desc: "സൂര്യ headband, fingerprint tee — drag ചെയ്ത് 360° തിരിക്കാം", accusative: "ആധാർ കുട്ടിയെ", withName: "ആധാർ കുട്ടിയൊപ്പം" },
  akku3d: { name: "3D അക്കു", label: "✨ 3D അക്കു", desc: "മഞ്ഞ polo, teal shorts — drag ചെയ്ത് 360° തിരിക്കാം", accusative: "അക്കുവിനെ", withName: "അക്കുവിനൊപ്പം" },
  police3d: { name: "3D പോലീസ് സാർ", label: "✨ 3D പോലീസ് സാർ", desc: "ഖാക്കി യൂണിഫോം, cap — drag ചെയ്ത് 360° തിരിക്കാം", accusative: "പോലീസ് സാറിനെ", withName: "പോലീസ് സാറിനൊപ്പം" },
  doctor3d: { name: "3D ഡോക്ടർ", label: "✨ 3D ഡോക്ടർ", desc: "വെള്ള coat, stethoscope — drag ചെയ്ത് 360° തിരിക്കാം", accusative: "ഡോക്ടറെ", withName: "ഡോക്ടറൊപ്പം" },
  kseb3d: { name: "3D KSEB സാർ", label: "✨ 3D KSEB സാർ", desc: "നീല helmet, മഞ്ഞ vest, bill — drag ചെയ്ത് 360° തിരിക്കാം", accusative: "KSEB സാറിനെ", withName: "KSEB സാറിനൊപ്പം" },
  farmer3d: { name: "3D കർഷകൻ", label: "✨ 3D കർഷകൻ", desc: "വൈക്കോൽ തൊപ്പി, മുണ്ട്, പഴക്കുല — drag ചെയ്ത് 360° തിരിക്കാം", accusative: "കർഷകനെ", withName: "കർഷകനൊപ്പം" },
  student3d: { name: "3D വിദ്യാർത്ഥിനി", label: "✨ 3D വിദ്യാർത്ഥിനി", desc: "യൂണിഫോം, ചുവന്ന bag, പുസ്തകങ്ങൾ — drag ചെയ്ത് 360° തിരിക്കാം", accusative: "വിദ്യാർത്ഥിനിയെ", withName: "വിദ്യാർത്ഥിനിയൊപ്പം" },
  postman3d: { name: "3D പോസ്റ്റ്മാൻ", label: "✨ 3D പോസ്റ്റ്മാൻ", desc: "ഖാക്കി യൂണിഫോം, ചുവന്ന satchel, കത്ത് — drag ചെയ്ത് 360° തിരിക്കാം", accusative: "പോസ്റ്റ്മാനെ", withName: "പോസ്റ്റ്മാനൊപ്പം" },
  firefighter3d: { name: "3D ഫയർഫോഴ്സ് സാർ", label: "✨ 3D ഫയർഫോഴ്സ് സാർ", desc: "ഓറഞ്ച് യൂണിഫോം, മഞ്ഞ helmet, extinguisher — drag ചെയ്ത് 360° തിരിക്കാം", accusative: "ഫയർഫോഴ്സ് സാറിനെ", withName: "ഫയർഫോഴ്സ് സാറിനൊപ്പം" },
  nurse3d: { name: "3D നഴ്സ് ചേച്ചി", label: "✨ 3D നഴ്സ് ചേച്ചി", desc: "വെള്ള യൂണിഫോം, red-cross cap, stethoscope — drag ചെയ്ത് 360° തിരിക്കാം", accusative: "നഴ്സ് ചേച്ചിയെ", withName: "നഴ്സ് ചേച്ചിയൊപ്പം" },
  naadan3d: { name: "3D നാടൻ ചേട്ടൻ", label: "✨ 3D നാടൻ ചേട്ടൻ", desc: "ബനിയൻ, മുണ്ട്, തോർത്ത്, സ്വർണ്ണമാല — drag ചെയ്ത് 360° തിരിക്കാം", accusative: "നാടൻ ചേട്ടനെ", withName: "നാടൻ ചേട്ടനൊപ്പം" },
};

export const MASCOT_CHARACTER_IDS = Object.keys(MASCOT_CHARACTERS) as MascotCharacterId[];

/** Every library character is a true-3D avatar (three.js, drag 360°). */
export function is3DCharacter(id: MascotCharacterId): id is MascotCharacterId {
  return MASCOT_CHARACTER_IDS.includes(id);
}

/** Old SVG character ids → their 3D replacement (saved settings). */
export const LEGACY_MASCOT_CHARACTER_IDS: Record<string, MascotCharacterId> = {
  chechi: "chechi3d",
  akku: "akku3d",
  udai: "aadhaar3d",
  police: "police3d",
  doctor: "doctor3d",
};

/**
 * A stored character id (shared settings, localStorage cache,
 * per-login) → current 3D id. Old SVG ids migrate to their 3D
 * twin; unknown values return null so callers fall back to default.
 */
export function migrateMascotCharacterId(value: unknown): MascotCharacterId | null {
  const id = String(value ?? "");
  if ((MASCOT_CHARACTER_IDS as string[]).includes(id)) return id as MascotCharacterId;
  return LEGACY_MASCOT_CHARACTER_IDS[id] ?? null;
}

/* ------------------------------------------------------------------ */
/* Customer service notes — exact voice from the approved demo:        */
/* "നിങ്ങൾ ഇതുവരെ ___ എടുത്തില്ലേ? മറന്നുപോയോ? ഞങ്ങൾ സഹായിക്കാം!"   */
/* Water / food / tea reminders are STAFF ONLY, never customer.        */
/* ------------------------------------------------------------------ */

export type MascotNoteTopic =
  | "aadhaar" | "police" | "health" | "nurse" | "kseb" | "farmer" | "student" | "postal" | "fire" | "naadan" | "general";

export interface MascotNote {
  text: string;
  topic: MascotNoteTopic;
}

export const CUSTOMER_NOTES: MascotNote[] = [
  { topic: "aadhaar", text: "നിങ്ങൾ ഇതുവരെ ആധാർ പുതുക്കിയില്ലേ? മറന്നുപോയോ? പുതുക്കിയില്ലെങ്കിൽ ഞങ്ങൾ സഹായിക്കാം! 🪪" },
  { topic: "postal", text: "നിങ്ങൾ ഇതുവരെ പാസ്പോർട്ട് എടുത്തില്ലേ? മറന്നുപോയോ? എടുത്തില്ലെങ്കിൽ ഞങ്ങൾ സഹായിക്കാം! ✈️" },
  { topic: "general", text: "നിങ്ങൾക്ക് PAN card ഇതുവരെ എടുത്തില്ലേ? എടുത്തില്ലെങ്കിൽ ഞങ്ങൾ സഹായിക്കാം! 🪪" },
  { topic: "general", text: "നിങ്ങൾ ഇതുവരെ വോട്ടർ ID എടുത്തില്ലേ? മറന്നുപോയോ? എടുത്തില്ലെങ്കിൽ ഞങ്ങൾ സഹായിക്കാം! 🗳️" },
  { topic: "general", text: "റേഷൻ കാർഡിൽ കുട്ടിയുടെ പേര് ഇതുവരെ ചേർത്തില്ലേ? മറന്നുപോയോ? ചേർത്തില്ലെങ്കിൽ ഞങ്ങൾ സഹായിക്കാം! 🍚" },
  { topic: "general", text: "Driving licence ഇതുവരെ renew ചെയ്തില്ലേ? കാലാവധി കഴിയാറായോ? ചെയ്തില്ലെങ്കിൽ ഞങ്ങൾ സഹായിക്കാം! 🚗" },
  { topic: "general", text: "വരുമാന സർട്ടിഫിക്കറ്റ് ഇതുവരെ എടുത്തില്ലേ? മറന്നുപോയോ? എടുത്തില്ലെങ്കിൽ ഞങ്ങൾ സഹായിക്കാം! 📄" },
  { topic: "general", text: "പെൻഷന് ഇതുവരെ അപേക്ഷിച്ചില്ലേ? മറന്നുപോയോ? അപേക്ഷിച്ചില്ലെങ്കിൽ ഞങ്ങൾ സഹായിക്കാം! 👵" },
  { topic: "student", text: "കുട്ടികളുടെ scholarship-ന് ഇതുവരെ അപേക്ഷിച്ചില്ലേ? മറന്നുപോയോ? അപേക്ഷിച്ചില്ലെങ്കിൽ ഞങ്ങൾ സഹായിക്കാം! 🎓" },
  { topic: "aadhaar", text: "ആധാർ photo മാറ്റാൻ സുവർണ്ണ അവസരം! 📸 പഴയ photo മാറ്റണ്ടേ? ഞങ്ങൾ സഹായിക്കാം!" },
  { topic: "general", text: "അക്ഷയയിൽ വന്നാൽ നികുതി അടയ്ക്കാം — പഞ്ചായത്ത് നികുതിയും വില്ലേജ് നികുതിയും ഇവിടെ അടയ്ക്കാം! 🏠" },
  { topic: "kseb", text: "KSEB bill അടയ്ക്കാൻ മറന്നോ? അക്ഷയ വഴി അടയ്ക്കാം! 💡" },
  { topic: "general", text: "വെള്ളത്തിന്റെ bill അടയ്ക്കാനുണ്ടോ? അതും ഇവിടെ അടയ്ക്കാം! 💧" },
  { topic: "police", text: "പോലീസ് ക്ലിയറൻസ് സർട്ടിഫിക്കറ്റ് ഇതുവരെ എടുത്തില്ലേ? മറന്നുപോയോ? എടുത്തില്ലെങ്കിൽ ഞങ്ങൾ സഹായിക്കാം! 👮" },
  { topic: "nurse", text: "ആരോഗ്യ ഇൻഷുറൻസ് ഇതുവരെ എടുത്തില്ലേ? മറന്നുപോയോ? ചികിത്സാ സഹായത്തിന് ഞങ്ങൾ സഹായിക്കാം! 🩺" },
  { topic: "health", text: "വയസ്സായവർക്കുള്ള pension-ഉം ചികിത്സാ സഹായവും ഇതുവരെ അപേക്ഷിച്ചില്ലേ? ഞങ്ങൾ സഹായിക്കാം! 🏥" },
  { topic: "farmer", text: "കർഷകർക്ക് PM-KISAN സഹായം ഇതുവരെ കിട്ടിയില്ലേ? മറന്നുപോയോ? അപേക്ഷിക്കാൻ ഞങ്ങൾ സഹായിക്കാം! 🌾" },
  { topic: "postal", text: "Passport / Aadhaar തപാലിൽ വീട്ടിൽ എത്തും, postman കൊണ്ടുവരും! 📮 അപേക്ഷിക്കാൻ ഞങ്ങൾ സഹായിക്കാം!" },
  { topic: "fire", text: "വീട്ടിൽ fire extinguisher ഉണ്ടോ? 🔥 സുരക്ഷയ്ക്ക് നല്ലതാണ് — license / NOC കാര്യങ്ങൾക്ക് ഞങ്ങൾ സഹായിക്കാം!" },
  { topic: "naadan", text: "നാടൻ ചേട്ടൻ പറയുന്നു: രേഖകൾ എല്ലാം ready ആക്കി വെക്കൂ, ജോലി വേഗം തീരും! 😄" },
  { topic: "general", text: "സംശയം ഉണ്ടോ? WhatsApp-ൽ ചോദിക്കൂ, ഞങ്ങൾ സഹായിക്കാം! 💬" },
];

/** Mixed mode: the character swaps by note topic. */
export const TOPIC_CHARACTER: Record<MascotNoteTopic, MascotCharacterId> = {
  aadhaar: "aadhaar3d",
  police: "police3d",
  health: "doctor3d",
  kseb: "kseb3d",
  farmer: "farmer3d",
  student: "student3d",
  postal: "postman3d",
  nurse: "nurse3d",
  fire: "firefighter3d",
  naadan: "naadan3d",
  general: "chechi3d",
};

/* ------------------------------------------------------------------ */
/* Speech lines (from the approved demo)                               */
/* ------------------------------------------------------------------ */

export const MASCOT_LINES: Record<MascotMode, Record<string, string[]>> = {
  customer: {
    greet: ["സ്വാഗതം! 🙏", "ഹായ്! എന്ത് സഹായം വേണം? 😊", "AKSHAYA POOKIPARAMB-ലേക്ക് സ്വാഗതം!"],
    idle: ["സേവനങ്ങൾ താഴെ കാണാം 👇", "സംശയം ഉണ്ടോ? WhatsApp-ൽ ചോദിക്കൂ 💬", "Booking ചെയ്താൽ കാത്തിരിപ്പ് കുറയും 📅"],
    morning: ["സുപ്രഭാതം! ☀️ സ്വാഗതം 🙏"],
    evening: ["ശുഭ സായാഹ്നം! 🌇 സ്വാഗതം 🙏"],
    night: ["ശുഭരാത്രി! 🌙 നാളെ കാണാം"],
  },
  login: {
    greet: ["ഹായ്! Login ചെയ്യൂ 😊", "ഞാൻ കാത്തിരിക്കുകയായിരുന്നു! 👋", "വേഗം login ചെയ്യൂ, ജോലി തുടങ്ങാം 💪"],
    idle: ["Password മറന്നോ? സൂക്ഷിച്ച് ടൈപ്പ് ചെയ്യൂ 🔐", "ഇന്ന് നല്ല ദിവസമാകട്ടെ! ✨"],
    morning: ["സുപ്രഭാതം! ☀️ Login ചെയ്യൂ"],
    water: ["വെള്ളം കുടിച്ചോ? 💧"],
    lunch: ["ഭക്ഷണം കഴിച്ചിട്ട് login ചെയ്യൂ 🍛"],
    tea: ["ചായ കുടിച്ചോ? ☕ പിന്നെ login!"],
    evening: ["വൈകുന്നേരമായി! 🌇"],
    night: ["ഇനിയും ജോലിയോ? 🌙 വിശ്രമിക്കൂ"],
  },
  staff: {
    greet: ["ഹായ്! 🙏 ജോലി തുടങ്ങാം", "ജോലി തുടങ്ങാം! 💪"],
    idle: ["കുറച്ച് എഴുന്നേറ്റ് നടക്കൂ 🚶", "കണ്ണിന് വിശ്രമം കൊടുക്കൂ 👀", "നല്ല ജോലി! തുടരൂ ⭐", "ഞാൻ ഇവിടെത്തന്നെയുണ്ട് 😊", "ഒരു ചിരി ആകട്ടെ 😄"],
    morning: ["സുപ്രഭാതം! ☀️ ഇന്ന് ഉഷാറാകട്ടെ"],
    water: ["വെള്ളം കുടിച്ചോ? 💧 കുടിക്കൂ!"],
    lunch: ["ഉച്ചയായി! ഭക്ഷണം കഴിച്ചോ? 🍛"],
    tea: ["4:30 ആയി! ചായ കുടിച്ചോ? ☕"],
    evening: ["വൈകുന്നേരമായി 🌇 ജോലി തീരാറായോ?"],
    night: ["രാത്രിയായി 🌙 വീട്ടിൽ പോകാം!"],
  },
};

/* ------------------------------------------------------------------ */
/* Randomness — fresh roll every time, no alternation                  */
/* ------------------------------------------------------------------ */

export type Rng = () => number;

/** Entry/exit side. True coin flip on EVERY arrival/departure. */
export function randomSide(rng: Rng = Math.random): "left" | "right" {
  return rng() < 0.5 ? "left" : "right";
}

export function pickRandom<T>(items: readonly T[], rng: Rng = Math.random): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

/** Fisher–Yates shuffle (note order, game holes…). Returns a copy. */
export function shuffled<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Timing jitter: base × (0.7 … 1.4), so timers never feel metronomic. */
export function jitter(baseMs: number, rng: Rng = Math.random): number {
  return Math.round(baseMs * (0.7 + rng() * 0.7));
}

/**
 * Random stop spot (x in px) after entering from `side`: somewhere in
 * the half she entered from, never the same place twice in a row by
 * design — it is a fresh roll, so repeats are possible but unlikely.
 */
export function randomStopSpot(side: "left" | "right", maxX: number, rng: Rng = Math.random): number {
  const m = Math.max(24, maxX);
  return side === "left"
    ? 14 + rng() * Math.max(20, m * 0.46 - 14)
    : m * 0.54 + rng() * Math.max(20, m * 0.46 - 14);
}

/** Random wander target anywhere along the bottom lane. */
export function randomWanderTarget(maxX: number, rng: Rng = Math.random): number {
  return 16 + rng() * Math.max(20, maxX - 24);
}

export type MascotIdleAction = "greet" | "sit" | "sleep" | "idle" | "dance" | "wave";

/** What she does when she stops — weighted random, staff may nap. */
export function pickIdleAction(mode: MascotMode, rng: Rng = Math.random): MascotIdleAction {
  const roll = rng();
  if (roll < 0.2) return "greet";
  if (roll < 0.36) return "sit";
  if (roll < 0.44 && mode === "staff") return "sleep";
  if (roll < 0.52) return "dance";
  if (roll < 0.62) return "wave";
  return "idle";
}

/**
 * Click-run direction: mostly away from where she stands, but she may
 * turn back toward the clicker — unpredictable on purpose.
 * Returns the x she runs to.
 */
export function clickRunTarget(x: number, maxX: number, rng: Rng = Math.random): number {
  const away = x < maxX / 2 ? maxX - 14 : 14;
  const turnBack = x < maxX / 2 ? 14 : maxX - 14;
  // 25% of the time she doubles back; the landing spot is jittered too.
  const base = rng() < 0.25 ? turnBack : away;
  const jittered = base + (rng() * 90 - 45);
  return Math.max(10, Math.min(maxX - 6, jittered));
}

/* ------------------------------------------------------------------ */
/* Route classification                                                */
/* ------------------------------------------------------------------ */

/**
 * Surfaces where the mascot NEVER mounts:
 * TV display, customer screen-share view, Print Station customer
 * pages, customer form fill/print links, attendance scan (staff
 * phone), and any dedicated print/PDF route. Exact-format print
 * previews inside staff tools are covered by print:hidden CSS.
 */
export const MASCOT_EXCLUDED_PREFIXES = [
  "/tv",
  "/share-view",
  "/print-station/customer",
  "/customer-forms/",
  "/income-affidavit/customer",
  "/attendance/scan",
] as const;

const STAFF_TOOL_PREFIXES = [
  "/dashboard", "/tools", "/sslc-percentage", "/photo-studio", "/passport-size",
  "/translator", "/converter", "/image-to-text", "/resume-builder",
  "/customer-forms-staff", "/affidavit-writer", "/application-writer",
  "/aadhaar-enrollment", "/portal-websites", "/aadhaar-name-check",
  "/pdf-editor", "/pdf-signer", "/pdf-tool", "/document-auto-crop",
  "/status-center", "/dp-creator", "/ai-poster", "/calculator",
  "/cash-counter", "/customer-screen-share", "/service-document-generator",
  "/income-affidavit", "/income-update", "/print-station-admin",
] as const;

/**
 * Which mascot mode a route gets, or null = never mount.
 * Public/customer surfaces are never permission-gated; staff mode is
 * gated by the "Mascot Buddy" Feature Permission in the component.
 */
export function mascotModeForPath(pathname: string, loggedIn: boolean): MascotMode | null {
  const path = String(pathname || "/").split(/[?#]/)[0] || "/";
  if (MASCOT_EXCLUDED_PREFIXES.some((p) => path === p || path.startsWith(p.endsWith("/") ? p : p + "/"))) {
    return null;
  }
  // Dedicated print / PDF-export routes (…/print, …/pdf) never get her.
  if (/\/(print|pdf)(\/|$)/.test(path)) return null;
  if (path === "/login") return "login";
  if (STAFF_TOOL_PREFIXES.some((p) => path === p || path.startsWith(p + "/"))) {
    // A staff tool opened signed-out (direct link) shows the login
    // face of the mascot, not staff reminders.
    return loggedIn ? "staff" : "login";
  }
  // Homepage and every other public page (Smart Contacts, Smart Scan…).
  return "customer";
}

/* ------------------------------------------------------------------ */
/* Character resolution                                                */
/* ------------------------------------------------------------------ */

/**
 * The character for an area. "chechi3d" mode = 3D Chechi everywhere
 * (admin-chosen only; no longer the default). "mixed" (default) =
 * customer swaps by note topic, staff rotates through the library;
 * a fixed per-area choice inside Mixed still wins for that area.
 * "fixed" = per-area choice, where "mixed" as an area choice still
 * swaps/rotates. Returns "mixed" when the caller must swap.
 */
export function resolveAreaCharacter(
  settings: MascotSettings,
  area: "customer" | "staff"
): MascotAreaChoice {
  if (settings.characterMode === "chechi3d") return "chechi3d";
  const choice = area === "customer" ? settings.customerCharacter : settings.staffCharacter;
  if (settings.characterMode === "mixed") {
    // Customer always topic-swaps in Mixed (customerCharacter is
    // only the main character for general notes); staff fixed
    // choice wins, staff "mixed" rotates.
    if (area === "customer") return "mixed";
    return choice === "mixed" ? "mixed" : choice;
  }
  return choice;
}

/**
 * Next character in the Mixed rotation: a fresh random pick from
 * the whole 12-character library, never the same one twice in a
 * row (so the change is always visible). Includes Akku, who has
 * no note topic of his own.
 */
export function nextRotationCharacter(
  previous?: MascotCharacterId | null,
  rng: Rng = Math.random
): MascotCharacterId {
  const pool = MASCOT_CHARACTER_IDS.filter((id) => id !== previous);
  return pickRandom(pool, rng);
}

/**
 * Effective area choice with the personal ⚙️-panel override on top:
 * personal fixed character wins, personal "mixed" forces changing,
 * undefined follows the admin common settings.
 */
export function resolvePersonalCharacter(
  settings: MascotSettings,
  personal: MascotPersonalPref | null | undefined,
  area: "customer" | "staff"
): MascotAreaChoice {
  if (personal?.character) return personal.character;
  return resolveAreaCharacter(settings, area);
}

/** Concrete character to draw right now (mixed → topic character;
 *  general notes rotate through the whole library). */
export function characterForNote(
  settings: MascotSettings,
  note: MascotNote,
  rng: Rng = Math.random,
  previous?: MascotCharacterId | null
): MascotCharacterId {
  const area = resolveAreaCharacter(settings, "customer");
  if (area === "mixed") {
    if (note.topic === "general") {
      return settings.customerCharacter !== "mixed"
        ? settings.customerCharacter
        : nextRotationCharacter(previous, rng);
    }
    return TOPIC_CHARACTER[note.topic];
  }
  return area;
}

/** characterForNote with the personal ⚙️ choice applied. */
export function characterForNotePersonal(
  settings: MascotSettings,
  personal: MascotPersonalPref | null | undefined,
  note: MascotNote,
  rng: Rng = Math.random,
  previous?: MascotCharacterId | null
): MascotCharacterId {
  const choice = resolvePersonalCharacter(settings, personal, "customer");
  if (choice !== "mixed") return choice;
  if (note.topic === "general") return nextRotationCharacter(previous, rng);
  return TOPIC_CHARACTER[note.topic];
}

/* ------------------------------------------------------------------ */
/* IST clock + login/logout timing                                     */
/* ------------------------------------------------------------------ */

/** Minutes since midnight in Asia/Kolkata for a Date. */
export function istMinutes(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

/** "10:00" → 600. Invalid → fallback. */
export function parseTimeToMinutes(value: string, fallback: number): number {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(value || "").trim());
  if (!match) return fallback;
  return Number(match[1]) * 60 + Number(match[2]);
}

export type LoginTimingKind = "early" | "on-time" | "late";
export interface LoginTiming {
  kind: LoginTimingKind;
  /** Minutes after open time (negative = before open). */
  minutesLate: number;
  message: string;
}

/** Reaction to a real staff login, judged against centre open time. */
export function loginTiming(nowMinutes: number, settings: MascotSettings): LoginTiming {
  const open = parseTimeToMinutes(settings.openTime, 600);
  const minutesLate = nowMinutes - open;
  if (minutesLate > 10) {
    return {
      kind: "late",
      minutesLate,
      message: `എന്താ ഇത്ര വൈകിയത്? 😏 ${formatTimeMl(settings.openTime)}ക്ക് തുറക്കണ്ടേ? ${minutesLate} മിനിറ്റ് late!`,
    };
  }
  if (minutesLate < -15) {
    return {
      kind: "early",
      minutesLate,
      message: `അമ്പോ, നേരത്തെ എത്തിയല്ലോ! 👏 ${-minutesLate} മിനിറ്റ് മുമ്പേ! സുപ്രഭാതം!`,
    };
  }
  return {
    kind: "on-time",
    minutesLate,
    message: "കൃത്യസമയത്ത് എത്തി! 👏 സുപ്രഭാതം, ജോലി തുടങ്ങാം!",
  };
}

export type LogoutTimingKind = "early-out" | "on-time" | "after-close";
export interface LogoutTiming {
  kind: LogoutTimingKind;
  /** Minutes before close (negative = after close). */
  minutesLeft: number;
  message: string;
}

/** Reaction to a real staff logout, judged against centre close time. */
export function logoutTiming(nowMinutes: number, settings: MascotSettings): LogoutTiming {
  const close = parseTimeToMinutes(settings.closeTime, 17 * 60 + 30);
  const minutesLeft = close - nowMinutes;
  if (minutesLeft > 15) {
    return {
      kind: "early-out",
      minutesLeft,
      message: `നേരത്തെ പോകുകയാണോ? 🤨 ${formatTimeMl(settings.closeTime)} വരെ ഉണ്ടല്ലോ! ${minutesLeft} മിനിറ്റ് ബാക്കി!`,
    };
  }
  if (minutesLeft < 0) {
    return {
      kind: "after-close",
      minutesLeft,
      message: "ഇന്നത്തെ ജോലി കഴിഞ്ഞു, നാളെ കാണാം! 🌙 സൂക്ഷിച്ച് പോകൂ!",
    };
  }
  return {
    kind: "on-time",
    minutesLeft,
    message: "ഇന്നത്തെ ജോലി കഴിഞ്ഞു! 👏 നാളെ കാണാം! 🌙",
  };
}

/** "17:30" → "5:30" for speech. */
export function formatTimeMl(value: string): string {
  const mins = parseTimeToMinutes(value, 0);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return m === 0 ? `${h12} മണി` : `${h12}:${String(m).padStart(2, "0")}`;
}

/** Which greeting/reminder fits the IST clock right now. */
export function clockLineKey(nowMinutes: number): "morning" | "lunch" | "tea" | "evening" | "night" | "water" {
  if (nowMinutes >= 16 * 60 + 15 && nowMinutes < 17 * 60) return "tea";
  if (nowMinutes >= 12 * 60 && nowMinutes < 14 * 60) return "lunch";
  if (nowMinutes < 11 * 60 && nowMinutes >= 5 * 60) return "morning";
  if (nowMinutes >= 17 * 60 && nowMinutes < 20 * 60) return "evening";
  if (nowMinutes >= 20 * 60 || nowMinutes < 5 * 60) return "night";
  return "water";
}

/* ------------------------------------------------------------------ */
/* Sanitizers (server validates every write; client re-validates)      */
/* ------------------------------------------------------------------ */

const CHARACTER_IDS = new Set<string>(MASCOT_CHARACTER_IDS);

/** Stored area choice → current choice, migrating old SVG ids. */
function cleanAreaChoice(value: unknown, fallback: MascotAreaChoice): MascotAreaChoice {
  if (value === "mixed") return "mixed";
  return migrateMascotCharacterId(value) ?? fallback;
}

function cleanTime(value: unknown, fallback: string): string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
    ? value
    : fallback;
}

function cleanSize(value: unknown): MascotSize | undefined {
  return value === "small" || value === "normal" || value === "large" ? value : undefined;
}

function cleanFrequency(value: unknown): MascotFrequency | undefined {
  return value === "low" || value === "normal" || value === "high" ? value : undefined;
}

function cleanWater(value: unknown): MascotWaterInterval | undefined {
  return value === 0 || value === 30 || value === 60 ? value : undefined;
}

export function sanitizeMascotSettings(value: unknown): MascotSettings {
  const r = (value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {}) as Record<string, unknown>;
  const d = DEFAULT_MASCOT_SETTINGS;
  const rawMode =
    r.characterMode === "mixed" || r.characterMode === "fixed" || r.characterMode === "chechi3d"
      ? r.characterMode
      : r.characterMode === "chechi"
        ? "chechi3d" // old saved SVG-Chechi-only mode
        : "mixed"; // absent/unknown = fresh install = Mixed default
  const rawCustomer = cleanAreaChoice(r.customerCharacter, d.customerCharacter);
  const rawStaff = cleanAreaChoice(r.staffCharacter, d.staffCharacter);
  // Legacy untouched default (mode + both areas Chechi, saved before
  // Mixed became the default) migrates to Mixed so characters
  // actually change; mixedDefaultV2 marks it done so a later admin
  // choice of Chechi-only is kept. Missing fields (fresh install)
  // already land on the Mixed defaults via cleanAreaChoice fallback
  // only when the mode is absent too — treat that as migrated.
  const legacyDefault =
    r.mixedDefaultV2 !== true &&
    rawMode === "chechi3d" &&
    rawCustomer === "chechi3d" &&
    rawStaff === "chechi3d";
  return {
    enabled: r.enabled !== false,
    characterMode: legacyDefault ? "mixed" : rawMode,
    customerCharacter: legacyDefault ? "mixed" : rawCustomer,
    staffCharacter: legacyDefault ? "mixed" : rawStaff,
    mixedDefaultV2: true,
    openTime: cleanTime(r.openTime, d.openTime),
    closeTime: cleanTime(r.closeTime, d.closeTime),
    size: cleanSize(r.size) ?? d.size,
    frequency: cleanFrequency(r.frequency) ?? d.frequency,
    waterInterval: cleanWater(r.waterInterval) ?? d.waterInterval,
    smartComments: r.smartComments !== false,
  };
}

/** Personal override; returns null when nothing usable is present. */
export function sanitizeMascotPersonalPref(value: unknown): MascotPersonalPref | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  const out: MascotPersonalPref = {};
  if (typeof r.enabled === "boolean") out.enabled = r.enabled;
  const size = cleanSize(r.size);
  if (size) out.size = size;
  const frequency = cleanFrequency(r.frequency);
  if (frequency) out.frequency = frequency;
  const water = cleanWater(r.waterInterval);
  if (water !== undefined) out.waterInterval = water;
  if (typeof r.smartComments === "boolean") out.smartComments = r.smartComments;
  if (r.character === "mixed") out.character = "mixed";
  else {
    const character = migrateMascotCharacterId(r.character);
    if (character) out.character = character;
  }
  return Object.keys(out).length ? out : null;
}

export function isMascotCharacterId(value: unknown): value is MascotCharacterId {
  return CHARACTER_IDS.has(String(value));
}

/** Effective display options: personal override wins over admin common. */
export function effectiveMascotOptions(
  settings: MascotSettings,
  personal: MascotPersonalPref | null | undefined
): { enabled: boolean; size: MascotSize; frequency: MascotFrequency; waterInterval: MascotWaterInterval; smartComments: boolean } {
  return {
    // Admin master OFF wins over everything; personal OFF hides own panel.
    enabled: settings.enabled && personal?.enabled !== false,
    size: personal?.size ?? settings.size,
    frequency: personal?.frequency ?? settings.frequency,
    waterInterval: personal?.waterInterval ?? settings.waterInterval,
    // Admin common OFF = no smart comments for anyone; own OFF = own panel only.
    smartComments: settings.smartComments && personal?.smartComments !== false,
  };
}

/** Base wander interval per frequency (jitter applied by caller). */
export function frequencyBaseMs(frequency: MascotFrequency, mode: MascotMode): number {
  const base = frequency === "low" ? 16000 : frequency === "high" ? 5000 : 9000;
  // Customer homepage stays calmer so she never distracts from services.
  return mode === "customer" ? Math.round(base * 1.6) : base;
}

/** Pixel scale for the 141×180 rig. */
export function sizeScale(size: MascotSize, viewportWidth: number): number {
  const base = size === "small" ? 0.72 : size === "large" ? 1.3 : 1;
  // Smaller on phones so she never covers the service cards.
  return viewportWidth < 640 ? base * 0.78 : base;
}

/* ---------------- 3D canvas framing (head never cut) ----------------
 * Irfan 2026-12-31: head cut while WALKING, fine standing. Root
 * cause was canvas framing, not page layering: with the old camera
 * (adult z 3.7 / lookY 0.86, fov 31°) the frame top at the character
 * plane was y≈1.89, while standing tops are Chechi 1.87, Police cap
 * 1.89, Postman cap 1.90, Nurse cap 1.89, Farmer hat 1.91 — and the
 * walk bob (+0.028), run bob (+0.045) and jump bob (+0.09) lift the
 * whole body, pushing hair/headgear out of the canvas top. The kid
 * frame top was y≈1.77 vs Aadhaar sunrise spikes at 1.81.
 * The frame below keeps >=0.03 world units (~3px) above the tallest
 * top even at jump-bob peak, for every character. Container grew
 * 132x168 -> 141x180 in step so on-screen character size is kept. */
export const MASCOT_FOV_DEG = 31;
export const MASCOT_FRAME = {
  adult: { camY: 1.0, lookY: 0.94, z: 4.0 },
  kid: { camY: 0.94, lookY: 0.87, z: 3.9 },
} as const;
/** Highest body point (hair/headgear top) per character, standing,
 *  in model units — measured from the builders in Mascot3DAvatar. */
export const MASCOT_TOP_Y: Record<MascotCharacterId, number> = {
  chechi3d: 1.867,
  aadhaar3d: 1.813,
  akku3d: 1.666,
  police3d: 1.892,
  doctor3d: 1.812,
  kseb3d: 1.836,
  farmer3d: 1.911,
  student3d: 1.792,
  postman3d: 1.903,
  firefighter3d: 1.856,
  nurse3d: 1.886,
  naadan3d: 1.826,
};
/** Peak upward body bob per state (Mascot3DAvatar tick). */
export const MASCOT_BOB_PEAK = { walk: 0.028, run: 0.045, dance: 0.05, jump: 0.09 } as const;
/** Visible frame top/bottom at the character plane (z=0). */
export function mascotFrameBounds(kind: "adult" | "kid"): { top: number; bottom: number } {
  const f = MASCOT_FRAME[kind];
  const half = Math.tan(((MASCOT_FOV_DEG / 2) * Math.PI) / 180) * f.z;
  return { top: f.lookY + half, bottom: f.lookY - half };
}
