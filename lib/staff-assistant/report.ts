/* Staff AI Chatbot — read-only report engine (pure, unit-testable).
 *
 * Deterministic intent parsing (Malayalam / Roman Malayalam / English)
 * + exact aggregation reusing the Staff Performance reporting math
 * (staffTotals / creditOutstanding / attendance rules). Numbers NEVER
 * come from the AI model: the route may ask Gemini only to rephrase
 * this template, and only accepts the rephrase when every number in
 * it already exists in the template.
 *
 * Permission model (Irfan's hard limit, 2026-12-30): a staff login
 * sees ONLY their own login's data; admin sees all data. The one
 * existing wider grant is honoured for credit only: a role granted
 * "Credit — View All Staff Credits & Verify" (Feature Permissions,
 * or the legacy accountant toggle) may see all-staff credit, exactly
 * as on the Credit Details page. Identity comes from the server
 * session (username = display name = staffName on records); the
 * client never supplies username/role.
 */

import {
  attendanceSummaries,
  bonusFor,
  creditOutstanding,
  dateKeyOf,
  normStaff,
  recordInRange,
  staffTotals,
} from "../../app/dashboard/staff-performance/reporting.ts";
import { creditStaffValues } from "../credit-bills.ts";
import { isAdminRole } from "../feature-permissions.ts";

export type ReportLang = "ml" | "roman" | "en";
export type ReportIntent =
  | "credit"
  | "serviceCharge"
  | "bonus"
  | "received"
  | "entries"
  | "serviceCount"
  | "topServices"
  | "staffPerformance"
  | "attendance"
  | "petty"
  | "summary";

export interface ReportPeriod {
  from: string; // yyyy-mm-dd IST
  to: string;
  label: Record<ReportLang, string>;
  explicit: boolean;
}

export interface ParsedReport {
  intent: ReportIntent;
  period: ReportPeriod;
  lang: ReportLang;
  serviceQuery: string; // raw service words for serviceCount, "" otherwise
  wantsAllStaff: boolean;
}

export interface ReportData {
  performanceRecords: any[];
  serviceEntries: any[];
  creditBills: any[];
  attendance: any[]; // presented rows: staffName, date, timestamp, lateMinutes
}

export interface ReportActor {
  username: string;
  role: string;
  /** Existing wider credit grant (see header). Credit intent only. */
  canViewAllCredits: boolean;
}

/* ------------------------------------------------------------------ */
/* Language + period parsing                                           */
/* ------------------------------------------------------------------ */

const ROMAN_ML =
  /\b(innu|innale|ethra|cheythu|cheythath|masam|maasam|kazhinja|ente|njan|kittiyath|vannath|und|undo|aano|report|balance|charge)\b/i;

export function detectLang(q: string): ReportLang {
  if (/[\u0D00-\u0D7F]/.test(q)) return "ml";
  if (ROMAN_ML.test(q)) return "roman";
  return "en";
}

const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

function shiftKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return keyOf(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function monthRange(year: number, month: number) {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: keyOf(year, month, 1), to: keyOf(year, month, last) };
}

export function parsePeriod(q: string, todayKey: string): ReportPeriod {
  const s = q.toLowerCase();
  const [ty, tm] = todayKey.split("-").map(Number);
  const specific = s.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
  if (specific) {
    const key = keyOf(Number(specific[3]), Number(specific[2]), Number(specific[1]));
    const label = `${pad(Number(specific[1]))}/${pad(Number(specific[2]))}/${specific[3]}`;
    return { from: key, to: key, explicit: true, label: { ml: label, roman: label, en: label } };
  }
  if (/ഇന്നലെ|innale|yesterday/.test(s)) {
    const key = shiftKey(todayKey, -1);
    return { from: key, to: key, explicit: true, label: { ml: "ഇന്നലെ", roman: "innale", en: "yesterday" } };
  }
  if (/കഴിഞ്ഞ മാസം|kazhinja (maasam|masam)|last month/.test(s)) {
    const r = monthRange(tm === 1 ? ty - 1 : ty, tm === 1 ? 12 : tm - 1);
    return { ...r, explicit: true, label: { ml: "കഴിഞ്ഞ മാസം", roman: "kazhinja masam", en: "last month" } };
  }
  if (/ഈ മാസം|(ee|i) (maasam|masam)|this month|monthly|മാസത്തെ/.test(s)) {
    const r = monthRange(ty, tm);
    return { ...r, from: r.from, to: todayKey, explicit: true, label: { ml: "ഈ മാസം", roman: "ee masam", en: "this month" } };
  }
  if (/ഇന്ന്|innu|today|ഇന്നത്തെ|innathe/.test(s)) {
    return { from: todayKey, to: todayKey, explicit: true, label: { ml: "ഇന്ന്", roman: "innu", en: "today" } };
  }
  // No period mentioned: credit = outstanding now; others default today
  // (handled by caller via explicit=false).
  return { from: todayKey, to: todayKey, explicit: false, label: { ml: "ഇന്ന്", roman: "innu", en: "today" } };
}

/* ------------------------------------------------------------------ */
/* Intent parsing                                                      */
/* ------------------------------------------------------------------ */

/* Catalogue questions must NOT be hijacked: "PAN card fee എത്ര?",
   "documents എന്തൊക്കെ", "എങ്ങനെ എടുക്കാം" stay with the catalogue. */
const CATALOGUE_HINT =
  /fee|fees|documents?|രേഖ|എങ്ങനെ|engane|how to|apply|അപേക്ഷിക്ക|വേണ്ടത|venam|portal|website|link/i;

const SERVICE_ALIASES: Array<[RegExp, string]> = [
  [/പാൻ|\bpan\b/i, "pan"],
  [/പിവിസി|\bpvc\b/i, "pvc"],
  [/ഫോട്ടോസ്റ്റാറ്റ്|photostat|xerox|സീറോക്സ്/i, "photostat"],
  [/ലാമിനേഷൻ|lamination/i, "lamination"],
  [/പാസ്‌?പോർട്ട്|passport/i, "passport"],
  [/റേഷൻ|ration/i, "ration"],
  [/ആധാർ|aadhaar|aadhar/i, "aadhaar"],
  [/വരുമാനം|income/i, "income"],
  [/പ്രിന്റ്|\bprint\b/i, "print"],
];

export function parseReportQuestion(
  question: string,
  todayKey: string,
): ParsedReport | null {
  const q = String(question || "").trim();
  if (!q) return null;
  const s = q.toLowerCase();
  const lang = detectLang(q);
  const period = parsePeriod(q, todayKey);
  const wantsAllStaff =
    /എല്ലാ (staff|സ്റ്റാഫ്)|ella (staff|staffum)|all staff|per staff|each staff|staff wise|സ്റ്റാഫ് തിരിച്ച്/.test(s);

  const has = (re: RegExp) => re.test(s);
  let intent: ReportIntent | null = null;
  let serviceQuery = "";

  if (has(/credit|ക്രെഡിറ്റ്/) && has(/balance|ബാലൻസ്|എത്ര|ethra|how much|pending|ബാക്കി|outstanding|report|റിപ്പോർട്ട്|ഉണ്ട്|und/)) {
    intent = "credit";
  } else if (has(/bonus|ബോണസ്/)) {
    intent = "bonus";
  } else if (has(/service charge|സർവീസ് ചാർജ്|സർവിസ് ചാർജ്|servicecharge/)) {
    intent = "serviceCharge";
  } else if (has(/petty|പെറ്റി/)) {
    intent = "petty";
  } else if (has(/attendance|ഹാജർ|hajar|late|വൈകി|present|absent|ലീവ്|leave/)) {
    intent = "attendance";
  } else if (has(/top service|കൂടുതൽ ചെയ്ത|kooduthal cheytha|most (done|used)|ഏറ്റവും കൂടുതൽ/)) {
    intent = "topServices";
  } else if (has(/staff performance|സ്റ്റാഫ് പെർഫോമൻസ്|performance report|ആരാണ് കൂടുതൽ|who did (the )?most/)) {
    intent = "staffPerformance";
  } else if (has(/total received|ആകെ കിട്ടിയ|aake kittiya|billed amount|total billed|ആകെ ബിൽ|collection|കളക്ഷൻ|കിട്ടിയത് എത്ര|kittiyath ethra/)) {
    intent = "received";
  } else if (has(/എത്ര (entry|entries|bill|bills|ബിൽ|എൻട്രി)|ethra (entry|entries|bill|bills)|how many (entries|bills)|entries count|bills count/)) {
    intent = "entries";
  } else if (has(/ഇന്നത്തെ report|innathe report|today'?s report|daily report|ഇന്നത്തെ റിപ്പോർട്ട്|report താ|report tha|full report|മൊത്തം report/)) {
    intent = "summary";
  } else {
    // Service-wise count: "ഇന്ന് എത്ര PAN card ചെയ്തു", "innu ethra PVC",
    // "how many passport today". Needs a count verb + a service word,
    // and must not be a catalogue (fee/documents/how) question.
    const countAsk = has(/എത്ര|ethra|how many|count|ചെയ്തു|cheythu|ചെയ്തത്|cheythath/);
    const alias = SERVICE_ALIASES.find(([re]) => re.test(s));
    if (countAsk && alias && !CATALOGUE_HINT.test(s)) {
      intent = "serviceCount";
      serviceQuery = alias[1];
    } else if (countAsk && has(/ഇന്ന്|innu|today|ഇന്നലെ|innale|yesterday|മാസം|masam|month/) && !CATALOGUE_HINT.test(s)) {
      // Unknown service name: strip question words, match against the
      // real service names in entries at aggregation time.
      const stripped = q
        .replace(/ഇന്ന്|ഇന്നലെ|ഈ മാസം|കഴിഞ്ഞ മാസം|എത്ര|ചെയ്തു|ചെയ്തത്|ഉണ്ട്|ആണ്|card|കാർഡ്/gi, " ")
        .replace(/\b(innu|innale|ee masam|kazhinja masam|ethra|cheythu|cheythath|today|yesterday|this month|last month|how many|did|we|do|done|count|card)\b/gi, " ")
        .replace(/[?.,!]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (stripped.length >= 3) {
        intent = "serviceCount";
        serviceQuery = stripped.toLowerCase();
      }
    }
  }
  if (!intent) return null;
  return { intent, period, lang, serviceQuery, wantsAllStaff };
}

/* ------------------------------------------------------------------ */
/* Scoping                                                             */
/* ------------------------------------------------------------------ */

const ownName = (actor: ReportActor) => normStaff(actor.username);

function staffNamesIn(data: ReportData): string[] {
  const names = new Map<string, string>();
  const add = (v: unknown) => {
    const name = String(v ?? "").trim().replace(/\s+/g, " ");
    if (name && normStaff(name) !== "unknown") names.set(normStaff(name), name);
  };
  for (const r of data.performanceRecords) add(r.staffName || r.staff);
  for (const e of data.serviceEntries) add(e.staffName || e.staff);
  for (const b of data.creditBills) for (const v of creditStaffValues(b)) add(v);
  for (const a of data.attendance) add(a.staffName);
  return [...names.values()];
}

/** Staff names mentioned in the question (full name or first name). */
function mentionedStaff(question: string, names: string[]): string[] {
  const s = ` ${question.toLowerCase().replace(/\s+/g, " ")} `;
  const fullMatches = names.filter((name) => {
    const full = normStaff(name);
    return full.length >= 3 && s.includes(full);
  });
  if (fullMatches.length) return fullMatches;
  return names.filter((name) => {
    const first = normStaff(name).split(" ")[0];
    return first.length >= 4 && new RegExp(`\\b${first}\\b`).test(s);
  });
}

export interface Scope {
  /** null = all staff (admin / credit grant); otherwise the one staff name. */
  staffName: string | null;
  refused: boolean;
  refusedName: string;
}

export function resolveScope(
  actor: ReportActor,
  parsed: ParsedReport,
  question: string,
  data: ReportData,
): Scope {
  const admin = isAdminRole(actor.role);
  const creditWide = parsed.intent === "credit" && (admin || actor.canViewAllCredits);
  const mentioned = mentionedStaff(question, staffNamesIn(data));
  const others = mentioned.filter((n) => normStaff(n) !== ownName(actor));

  if (admin || creditWide) {
    // Admin asking about one named staff gets that staff; otherwise all.
    if (others.length === 1 && !parsed.wantsAllStaff) {
      return { staffName: others[0], refused: false, refusedName: "" };
    }
    return { staffName: null, refused: false, refusedName: "" };
  }
  if (others.length > 0 || parsed.wantsAllStaff || parsed.intent === "staffPerformance") {
    return { staffName: actor.username, refused: true, refusedName: others[0] || "" };
  }
  return { staffName: actor.username, refused: false, refusedName: "" };
}

const inScope = (scope: Scope, staffValue: unknown) =>
  scope.staffName === null || normStaff(staffValue) === normStaff(scope.staffName);

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

export const fmtRs = (n: number): string => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const text = v.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `₹${text}`;
};

const T = {
  scopeAll: { ml: "എല്ലാ staff-ഉം കൂടി", roman: "ella staff-um koodi", en: "all staff together" },
  your: { ml: "നിങ്ങളുടെ", roman: "ningalude", en: "your" },
  creditBalance: { ml: "credit balance (ബാക്കി കിട്ടാനുള്ളത്)", roman: "credit balance (bakki kittanullath)", en: "credit balance outstanding" },
  bills: { ml: "bill", roman: "bill", en: "bills" },
  serviceCharge: { ml: "service charge", roman: "service charge", en: "service charge" },
  bonus: { ml: "bonus (5%)", roman: "bonus (5%)", en: "bonus (5%)" },
  received: { ml: "ആകെ കിട്ടിയത് (cash + UPI)", roman: "aake kittiyath (cash + UPI)", en: "total received (cash + UPI)" },
  billed: { ml: "ആകെ bill amount", roman: "aake bill amount", en: "total billed amount" },
  entries: { ml: "entry / bill", roman: "entry / bill", en: "entries / bills" },
  services: { ml: "service", roman: "service", en: "services" },
  petty: { ml: "petty entry", roman: "petty entry", en: "petty entries" },
  present: { ml: "present", roman: "present", en: "present" },
  late: { ml: "late", roman: "late", en: "late" },
  minutes: { ml: "minute", roman: "minute", en: "minutes" },
  days: { ml: "ദിവസം", roman: "divasam", en: "days" },
  notMarked: { ml: "attendance mark ചെയ്തിട്ടില്ല", roman: "attendance mark cheythittilla", en: "attendance not marked" },
  onTime: { ml: "സമയത്തിന് എത്തി", roman: "samayathinu ethi", en: "on time" },
  refused: {
    ml: "ക്ഷമിക്കണം — മറ്റൊരു staff-ന്റെ data കാണിക്കാൻ പറ്റില്ല. ഓരോ login-നും അവരവരുടെ data മാത്രമേ കാണൂ. നിങ്ങളുടെ സ്വന്തം report ചോദിച്ചാൽ പറഞ്ഞുതരാം.",
    roman: "Kshamikkanam — mattoru staff-inte data kaanikkan pattilla. Oro login-um avaravarude data mathrame kaanu. Ningalude swantham report chodichaal paranju tharam.",
    en: "Sorry — I can't show another staff member's data. Each login sees only its own data. Ask for your own report and I'll tell you.",
  },
  noData: {
    ml: "ഈ കാലയളവിൽ record ഒന്നും കണ്ടില്ല.",
    roman: "Ee kaalayalavil record onnum kandilla.",
    en: "No records found for this period.",
  },
} as const;

const scopeLabel = (scope: Scope, actor: ReportActor, lang: ReportLang) =>
  scope.staffName === null
    ? T.scopeAll[lang]
    : normStaff(scope.staffName) === ownName(actor)
      ? `${T.your[lang]} (${scope.staffName})`
      : scope.staffName;

/* ------------------------------------------------------------------ */
/* Aggregation + reply                                                 */
/* ------------------------------------------------------------------ */

function scopedTotals(data: ReportData, period: ReportPeriod, scope: Scope) {
  const rows = staffTotals(data.performanceRecords, period.from, period.to)
    .filter((r) => inScope(scope, r.staffName));
  const sum = (k: keyof (typeof rows)[number]) =>
    rows.reduce((s, r) => s + Number(r[k] || 0), 0);
  return {
    rows,
    bills: sum("bills"),
    services: sum("services"),
    serviceCharge: sum("serviceCharge"),
    cash: sum("cash"),
    upi: sum("upi"),
    totalAmount: sum("totalAmount"),
    deptFee: sum("deptFee"),
  };
}

function scopedEntries(data: ReportData, period: ReportPeriod, scope: Scope) {
  return data.serviceEntries.filter(
    (e) => recordInRange(e, period.from, period.to) && inScope(scope, e.staffName || e.staff),
  );
}

const serviceNameOf = (e: any) =>
  String(e.serviceName || e.service || e.name || "").trim();

function matchService(entries: any[], query: string) {
  const q = query.toLowerCase().trim();
  const byName = new Map<string, { name: string; count: number; amount: number }>();
  for (const e of entries) {
    const name = serviceNameOf(e);
    if (!name) continue;
    const key = name.toLowerCase();
    const cur = byName.get(key) || { name, count: 0, amount: 0 };
    cur.count += Number(e.quantity ?? e.qty ?? 1) || 1;
    cur.amount += Number(e.totalAmount ?? 0) || 0;
    byName.set(key, cur);
  }
  const all = [...byName.values()];
  const exact = all.filter((x) => x.name.toLowerCase().includes(q));
  if (exact.length) return { matched: exact, all };
  // Token overlap fuzzy: any query token inside the service name.
  const tokens = q.split(/\s+/).filter((t) => t.length >= 3);
  const fuzzy = all.filter((x) =>
    tokens.some((t) => x.name.toLowerCase().includes(t)),
  );
  return { matched: fuzzy, all };
}

export function buildReportReply(
  actor: ReportActor,
  parsed: ParsedReport,
  question: string,
  data: ReportData,
): { text: string; refused: boolean; scope: Scope } {
  const { lang, period } = parsed;
  const scope = resolveScope(actor, parsed, question, data);
  if (scope.refused) {
    return { text: T.refused[lang], refused: true, scope };
  }
  const who = scopeLabel(scope, actor, lang);
  const when = period.label[lang];
  const lines: string[] = [];

  switch (parsed.intent) {
    case "credit": {
      const bills = data.creditBills.filter((b) =>
        creditStaffValues(b).some((v) => inScope(scope, v)) ||
        (scope.staffName === null && creditStaffValues(b).length === 0),
      );
      const credit = creditOutstanding(bills, period.from, period.to);
      lines.push(`**${who} — ${T.creditBalance[lang]}: ${fmtRs(credit.totalAmount)}** (${credit.totalCount} ${T.bills[lang]})`);
      if (period.explicit) {
        lines.push(`${when} ${lang === "ml" ? "ഉണ്ടായ credit" : lang === "roman" ? "undaya credit" : "credit from"}: ${fmtRs(credit.periodAmount)} (${credit.periodCount} ${T.bills[lang]})`);
      }
      if (scope.staffName === null && credit.byStaff.length > 1) {
        for (const r of credit.byStaff) lines.push(`• ${r.staffName}: ${fmtRs(r.amount)} (${r.count})`);
      }
      break;
    }
    case "serviceCharge": {
      const t = scopedTotals(data, period, scope);
      lines.push(`**${when} ${who} ${T.serviceCharge[lang]}: ${fmtRs(t.serviceCharge)}**`);
      lines.push(`${t.bills} ${T.bills[lang]} · ${t.services} ${T.services[lang]} · ${T.bonus[lang]}: ${fmtRs(bonusFor(t.serviceCharge))}`);
      if (scope.staffName === null && t.rows.length > 1)
        for (const r of t.rows) lines.push(`• ${r.staffName}: ${fmtRs(r.serviceCharge)} (${r.bills} ${T.bills[lang]})`);
      break;
    }
    case "bonus": {
      // Bonus = 5% of total service charge, petty included (it is stored
      // as service charge). Same scoping as every other report.
      const t = scopedTotals(data, period, scope);
      lines.push(`**${when} ${who} ${T.bonus[lang]}: ${fmtRs(bonusFor(t.serviceCharge))}**`);
      lines.push(`${T.serviceCharge[lang]}: ${fmtRs(t.serviceCharge)} · ${t.bills} ${T.bills[lang]}`);
      if (scope.staffName === null && t.rows.length > 1)
        for (const r of t.rows) lines.push(`• ${r.staffName}: ${fmtRs(bonusFor(r.serviceCharge))} (${fmtRs(r.serviceCharge)})`);
      break;
    }
    case "received": {
      const t = scopedTotals(data, period, scope);
      lines.push(`**${when} ${who} ${T.received[lang]}: ${fmtRs(t.cash + t.upi)}**`);
      lines.push(`Cash ${fmtRs(t.cash)} · UPI ${fmtRs(t.upi)} · ${T.billed[lang]} ${fmtRs(t.totalAmount)}`);
      break;
    }
    case "entries": {
      const t = scopedTotals(data, period, scope);
      lines.push(`**${when} ${who}: ${t.bills} ${T.entries[lang]}** (${t.services} ${T.services[lang]})`);
      if (scope.staffName === null && t.rows.length > 1)
        for (const r of t.rows) lines.push(`• ${r.staffName}: ${r.bills}`);
      break;
    }
    case "serviceCount": {
      const entries = scopedEntries(data, period, scope);
      const { matched } = matchService(entries, parsed.serviceQuery);
      if (!matched.length) {
        lines.push(`${when} ${who}: "${parsed.serviceQuery}" ${lang === "en" ? "— 0 found." : "— 0."}`);
        lines.push(T.noData[lang]);
      } else {
        const count = matched.reduce((s, x) => s + x.count, 0);
        const names = matched.map((x) => x.name).join(", ");
        lines.push(`**${when} ${who} ${names}: ${count}**`);
        if (matched.length > 1)
          for (const x of matched) lines.push(`• ${x.name}: ${x.count}`);
      }
      break;
    }
    case "topServices": {
      const entries = scopedEntries(data, period, scope);
      const { all } = matchService(entries, "");
      const top = all.sort((a, b) => b.count - a.count).slice(0, 5);
      lines.push(`**${when} ${who} — top services:**`);
      if (!top.length) lines.push(T.noData[lang]);
      top.forEach((x, i) => lines.push(`${i + 1}. ${x.name}: ${x.count}`));
      break;
    }
    case "staffPerformance": {
      const t = scopedTotals(data, period, scope);
      lines.push(`**${when} staff performance (${T.serviceCharge[lang]}):**`);
      if (!t.rows.length) lines.push(T.noData[lang]);
      [...t.rows]
        .sort((a, b) => b.serviceCharge - a.serviceCharge)
        .forEach((r, i) =>
          lines.push(`${i + 1}. ${r.staffName}: ${fmtRs(r.serviceCharge)} · ${r.bills} ${T.bills[lang]} · ${r.services} ${T.services[lang]}`),
        );
      break;
    }
    case "attendance": {
      const rows = data.attendance.filter(
        (a) => inScope(scope, a.staffName) && dateKeyOf(a.date) >= period.from && dateKeyOf(a.date) <= period.to,
      );
      if (period.from === period.to) {
        const mine = rows.filter((a) => dateKeyOf(a.date) === period.from);
        if (!mine.length) {
          lines.push(`**${when} ${who}: ${T.notMarked[lang]}**`);
        } else {
          for (const a of mine) {
            const late = Number(a.lateMinutes || 0);
            lines.push(
              `**${when} ${scope.staffName === null ? a.staffName : who}: ${T.present[lang]}**${a.loginTime ? ` (${a.loginTime})` : ""} — ${late > 0 ? `${late} ${T.minutes[lang]} ${T.late[lang]}` : T.onTime[lang]}`,
            );
          }
        }
      } else {
        const summaries = attendanceSummaries(
          rows.map((a) => ({ staffName: a.staffName, date: a.date, timestamp: a.timestamp, loginTime: a.loginTime })),
          period.from,
          period.to,
        );
        // Server rows carry exact late_minutes; prefer them over the
        // timestamp-derived value (server timezone is UTC).
        for (const sum of summaries) {
          const own = rows.filter((a) => normStaff(a.staffName) === normStaff(sum.staffName));
          const lateMins = own.reduce((s, a) => s + Number(a.lateMinutes || 0), 0);
          const lateDays = own.filter((a) => Number(a.lateMinutes || 0) > 0).length;
          lines.push(
            `**${when} ${scope.staffName === null ? sum.staffName : who}: ${sum.presentDays} ${T.days[lang]} ${T.present[lang]}** · ${lateDays} ${T.days[lang]} ${T.late[lang]} (${lateMins} ${T.minutes[lang]})`,
          );
        }
        if (!summaries.length) lines.push(`**${when} ${who}: ${T.notMarked[lang]}**`);
      }
      break;
    }
    case "petty": {
      const entries = scopedEntries(data, period, scope).filter(
        (e) => e.petty === true || String(e.source || "").toLowerCase() === "petty service",
      );
      const amount = entries.reduce((s, e) => s + (Number(e.totalAmount ?? e.srvChg ?? 0) || 0), 0);
      lines.push(`**${when} ${who} ${T.petty[lang]}: ${entries.length}** (${fmtRs(amount)})`);
      const byService = new Map<string, number>();
      for (const e of entries) byService.set(serviceNameOf(e), (byService.get(serviceNameOf(e)) || 0) + 1);
      for (const [name, count] of byService) lines.push(`• ${name}: ${count}`);
      break;
    }
    case "summary": {
      const t = scopedTotals(data, period, scope);
      const bills = data.creditBills.filter((b) =>
        creditStaffValues(b).some((v) => inScope(scope, v)) ||
        (scope.staffName === null && creditStaffValues(b).length === 0),
      );
      const credit = creditOutstanding(bills, period.from, period.to);
      lines.push(`**${when} report — ${who}**`);
      lines.push(`• ${T.entries[lang]}: ${t.bills} (${t.services} ${T.services[lang]})`);
      lines.push(`• ${T.serviceCharge[lang]}: ${fmtRs(t.serviceCharge)} · ${T.bonus[lang]}: ${fmtRs(bonusFor(t.serviceCharge))}`);
      lines.push(`• ${T.received[lang]}: ${fmtRs(t.cash + t.upi)}`);
      lines.push(`• ${T.creditBalance[lang]}: ${fmtRs(credit.totalAmount)} (${credit.totalCount} ${T.bills[lang]})`);
      if (scope.staffName === null && t.rows.length > 1)
        for (const r of t.rows) lines.push(`• ${r.staffName}: ${fmtRs(r.serviceCharge)} · ${r.bills} ${T.bills[lang]}`);
      break;
    }
  }
  return { text: lines.join("\n"), refused: false, scope };
}

/** Guard for AI rephrasing: every number in the rephrase must already
 *  exist in the deterministic template. */
export function numbersPreserved(template: string, rephrased: string): boolean {
  const nums = (s: string) =>
    new Set((s.match(/\d[\d,]*\.?\d*/g) || []).map((n) => n.replace(/,/g, "")));
  const allowed = nums(template);
  for (const n of nums(rephrased)) if (!allowed.has(n)) return false;
  return true;
}
