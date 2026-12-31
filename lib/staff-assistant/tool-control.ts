/* Chatbot tool-control (2026-12-31): "PDF Editor open ആക്കൂ" /
 * "Service Entry open ആക്കൂ" / "Aadhaar Gazette tool open ആക്കൂ"
 * opens that tool full-page from the Staff AI Chatbot.
 *
 * Deterministic first: targets are DERIVED from the central registry
 * (lib/site-features.ts) — tool url, sidebar path, Settings-card
 * route/tab or first gated route — so every current tool, main page
 * and Settings section is covered and a future registered feature is
 * openable automatically, with its Feature Permissions toggle checked
 * before navigating. Malayalam + Roman + English aliases below only
 * add nicknames; they never define the target list.
 * AI is a fallback classifier for open-commands the matcher cannot
 * place, constrained to registry ids (parseAiToolChoice rejects
 * anything else). */

import { FEATURE_REGISTRY, type SiteFeature } from "../site-features.ts";
import { canAccessTool, type PermissionItem } from "../feature-permissions.ts";

export interface ToolTarget {
  /** Registry feature id (AI classifier must answer with one of these). */
  id: string;
  label: string;
  href: string;
  permissionName: string;
  aliases: string[];
}

/** Floating/panel features with no page of their own to open. */
const NO_PAGE = new Set([
  "Latest Billed Entry",
  "Credit — View All Staff Credits & Verify",
  "Petty Service",
  "Staff AI Chatbot",
  "Malayalam Calendar & Reminders",
]);

/** Nicknames staff actually say (Malayalam script + Roman + short
 *  forms), keyed by registry permissionName. */
const ALIASES: Record<string, string[]> = {
  Dashboard: ["ഡാഷ്ബോർഡ്", "home page", "ഹോം", "main page"],
  Tools: ["ടൂൾസ്", "tools page", "എല്ലാ tools", "tool list"],
  "Application Forms": ["അപേക്ഷ ഫോമുകൾ", "forms page", "ഫോമുകൾ"],
  "Smart Contacts": ["സ്മാർട്ട് കോൺടാക്ട്സ്", "contacts", "കോൺടാക്ട്", "phone numbers", "നമ്പറുകൾ"],
  "Quick Hub": ["ക്വിക്ക് ഹബ്", "announcements", "അറിയിപ്പ് settings"],
  Notices: ["അറിയിപ്പുകൾ", "notice", "notifications", "നോട്ടീസ്"],
  "SSLC Percentage": ["sslc", "എസ്എസ്എൽസി", "percentage calculator", "മാർക്ക് ശതമാനം"],
  "Photo Studio": ["ഫോട്ടോ സ്റ്റുഡിയോ", "photo crop", "ഫോട്ടോ crop", "signature crop"],
  "Passport Size": ["passport photo", "പാസ്പോർട്ട് സൈസ്", "പാസ്പോർട്ട് ഫോട്ടോ", "passport size photo"],
  Translator: ["തർജ്ജമ", "translate", "translation", "ഭാഷ മാറ്റം"],
  "Converter Tool": ["converter", "കൺവെർട്ടർ", "land converter", "ഭൂമി അളവ്", "cent converter"],
  "Image To Text": ["ocr", "image text", "ഫോട്ടോയിൽ നിന്ന് text", "scan text"],
  "Resume Builder": ["resume", "റെസ്യൂമെ", "cv builder", "cv", "ബയോഡാറ്റ", "biodata"],
  "Customer Forms": ["കസ്റ്റമർ ഫോമുകൾ", "form link", "income form link", "ഫോം ലിങ്ക്"],
  "Affidavit & Form Writer": ["affidavit", "അഫിഡവിറ്റ്", "സത്യവാങ്മൂലം", "one and same"],
  "Application Writer": ["അപേക്ഷ എഴുത്ത്", "letter writer", "കത്ത് എഴുത്ത്", "application letter"],
  "Aadhaar Enrollment": ["aadhar enrollment", "ആധാർ എൻറോൾമെന്റ്", "aadhaar update", "ആധാർ പുതുക്കൽ"],
  "Portal Websites": ["portals", "പോർട്ടൽ", "govt portals", "website list", "സർക്കാർ വെബ്സൈറ്റുകൾ"],
  "Aadhaar Name Check": ["aadhaar name", "ആധാർ പേര്", "name check", "aadhar name change"],
  "PDF Editor": ["pdf edit", "പിഡിഎഫ് എഡിറ്റർ", "pdf തിരുത്തൽ"],
  "Document Auto Crop": ["auto crop", "document crop", "ഡോക്യുമെന്റ് crop", "scan crop"],
  "Status Center": ["status", "സ്റ്റാറ്റസ്", "application status", "അപേക്ഷ status"],
  "DP Creator": ["dp", "ഡിപി", "profile photo dp", "whatsapp dp"],
  "AI Poster": ["poster", "പോസ്റ്റർ", "ai പോസ്റ്റർ"],
  "PDF Signer": ["pdf sign", "പിഡിഎഫ് സൈനർ", "signature pdf", "pdf ഒപ്പ്"],
  "Customer Screen Share": ["screen share", "സ്ക്രീൻ ഷെയർ", "customer screen"],
  "Service Entry": ["സർവീസ് എൻട്രി", "billing", "ബില്ലിംഗ്", "new bill", "പുതിയ ബിൽ", "bill entry"],
  "Saved Bills": ["സേവ് ചെയ്ത ബില്ലുകൾ", "saved bill", "പഴയ ബില്ലുകൾ"],
  "Work Status": ["വർക്ക് സ്റ്റാറ്റസ്", "pending work", "ജോലി status"],
  "App Services": ["ആപ്പ് സർവീസുകൾ", "app service"],
  "Customer Details": ["കസ്റ്റമർ വിവരങ്ങൾ", "customers", "customer list"],
  "Print Station": ["print", "പ്രിന്റ് സ്റ്റേഷൻ", "live jobs", "print jobs"],
  "TV Advertisement Management": ["tv", "ടിവി", "tv management", "tv posters"],
  "Billed Services": ["ബിൽ ചെയ്ത സർവീസുകൾ", "billed", "bill list", "ബില്ലുകൾ"],
  "Wallet Management": ["wallet", "വാലറ്റ്", "wallets"],
  "Transaction History": ["transactions", "ട്രാൻസാക്ഷൻ", "transaction"],
  Expenses: ["ചെലവുകൾ", "expense", "ചെലവ്"],
  "Credit Details": ["credit", "ക്രെഡിറ്റ്", "credit list", "കടം"],
  Calculator: ["കാൽക്കുലേറ്റർ", "calc"],
  "Cash Counter": ["cash", "ക്യാഷ് കൗണ്ടർ", "പണം എണ്ണൽ", "cash count"],
  "Mascot Buddy": ["mascot", "ചേച്ചി settings", "മാസ്കോട്ട്", "avatar settings"],
  "Service Management": ["സർവീസ് മാനേജ്മെന്റ്", "service rates", "fee settings"],
  "Staff Management": ["സ്റ്റാഫ് മാനേജ്മെന്റ്", "staff accounts", "staff login settings"],
  "Staff Performance": ["സ്റ്റാഫ് പെർഫോമൻസ്", "performance", "bonus report", "salary"],
  "Feature Permissions": ["permissions", "പെർമിഷൻ", "access settings", "ആക്സസ്"],
  Settings: ["സെറ്റിംഗ്സ്", "settings page"],
  "Customer Homepage": ["homepage settings", "ഹോംപേജ് settings"],
  "Homepage Services": ["homepage services settings"],
  "Posters & Notices": ["poster settings", "പോസ്റ്റർ settings"],
  "Service Forms": ["service forms settings", "required documents settings"],
  Appearance: ["theme", "തീം", "colour theme", "appearance settings", "theme studio"],
  "Attendance QR": ["attendance", "അറ്റൻഡൻസ്", "qr settings", "ഹാജർ"],
  Connections: ["api keys", "gemini key", "connections settings", "ai keys", "drive settings"],
};

/** Curated sub-pages staff name directly; permission stays the parent
 *  feature's toggle. */
const EXTRA_TARGETS: ToolTarget[] = [
  {
    id: "aadhaar-gazette",
    label: "Aadhaar Gazette",
    href: "/tools/aadhaar-gazette",
    permissionName: "Aadhaar Enrollment",
    aliases: ["aadhaar gazette", "aadhar gazette", "ആധാർ ഗസറ്റ്", "gazette tool", "ഗസറ്റ് tool"],
  },
  {
    id: "kerala-gazette",
    label: "Kerala Gazette Status",
    href: "/dashboard/tools/kerala-gazette",
    permissionName: "Status Center",
    aliases: ["kerala gazette", "കേരള ഗസറ്റ്", "gazette status"],
  },
];

function hrefFor(feature: SiteFeature): string | null {
  if (feature.tool) return feature.tool.url;
  if (feature.sidebar) return feature.sidebar.path;
  const action = feature.settingsCard?.action;
  if (action?.startsWith("route:")) return action.slice("route:".length);
  if (action?.startsWith("tab:")) return `/dashboard/settings?tab=${action.slice("tab:".length)}`;
  return feature.routes?.[0] ?? null;
}

export function toolTargets(registry: SiteFeature[] = FEATURE_REGISTRY): ToolTarget[] {
  const targets: ToolTarget[] = [];
  for (const feature of registry) {
    if (NO_PAGE.has(feature.permissionName)) continue;
    const href = hrefFor(feature);
    if (!href) continue;
    const label =
      feature.tool?.name ?? feature.sidebar?.label ?? feature.settingsCard?.title ?? feature.permissionName;
    const aliases = new Set<string>([
      feature.permissionName,
      label,
      ...(ALIASES[feature.permissionName] ?? []),
    ]);
    targets.push({ id: feature.id, label, href, permissionName: feature.permissionName, aliases: [...aliases] });
  }
  return [...targets, ...EXTRA_TARGETS];
}

/* ---------------- matching ---------------- */

const OPEN_VERBS = [
  "open", "തുറക്കൂ", "തുറക്കുക", "തുറക്ക്", "ആക്കൂ", "ആക്കുക", "കാണിക്കൂ", "കാണിക്കുക",
  "thura", "thurakku", "thurakkuka", "aakku", "akku", "kaanikku", "kanikku",
  "launch", "start", "show", "go to", "goto", "പോകൂ", "പോകുക", "poku", "pokuka",
  "എടുക്കൂ", "edukku", "വേണം", "venam",
];
const STOPWORDS = new Set([
  "tool", "ടൂൾ", "page", "പേജ്", "please", "ദയവായി", "ഒന്ന്", "onnu", "the", "എനിക്ക്", "enikku",
  "ചെയ്യൂ", "cheyyu", "ചെയ്യുക", "ആക്കി", "തരൂ", "tharu", "തരിക",
]);

export const normalizeCommand = (text: string): string =>
  String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Collapse doubled letters so "aadhar"/"aadhaar", "thurakku" variants meet. */
const squash = (token: string) => token.replace(/(.)\1+/g, "$1");

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return dp[a.length][b.length];
}

const tokenMatch = (a: string, b: string): boolean =>
  a === b || squash(a) === squash(b) || (a.length >= 5 && b.length >= 5 && editDistance(a, b) <= 1);

export function isOpenIntent(text: string): boolean {
  const q = ` ${normalizeCommand(text)} `;
  if (OPEN_VERBS.some((v) => q.includes(` ${v} `) || q.includes(` ${v}`))) return true;
  // Bare tool name alone ("PDF Editor") also opens it.
  const bare = normalizeCommand(text);
  return toolTargets().some((t) => t.aliases.some((a) => normalizeCommand(a) === bare));
}

/** Query with open-verbs/stopwords removed — what the staff named. */
export function commandSubject(text: string): string {
  let q = ` ${normalizeCommand(text)} `;
  for (const verb of [...OPEN_VERBS].sort((a, b) => b.length - a.length))
    q = q.split(` ${verb} `).join(" ");
  return q
    .trim()
    .split(/\s+/)
    .filter((t) => t && !STOPWORDS.has(t))
    .join(" ");
}

interface Scored {
  target: ToolTarget;
  score: number;
  exact: boolean;
}

function scoreTarget(subject: string, target: ToolTarget): Scored {
  const subjectTokens = subject.split(/\s+/).filter(Boolean);
  let best = 0;
  let exact = false;
  for (const aliasRaw of target.aliases) {
    const alias = normalizeCommand(aliasRaw);
    if (!alias) continue;
    if (alias === subject) {
      exact = true;
      best = Math.max(best, 100 + alias.length);
      continue;
    }
    const aliasTokens = alias.split(/\s+/);
    const matched = aliasTokens.filter((at) => subjectTokens.some((st) => tokenMatch(st, at))).length;
    if (!matched) continue;
    const subjectCovered = subjectTokens.every((st) =>
      aliasTokens.some((at) => tokenMatch(st, at)),
    );
    // All alias words named = strong; partial = weaker, longer alias wins ties.
    const score =
      matched === aliasTokens.length
        ? 70 + aliasTokens.length * 5 - Math.max(0, subjectTokens.length - aliasTokens.length) * 8
        : (matched / aliasTokens.length) * 50 +
          (subjectTokens.length === 1 && matched === 1 ? 25 : 0);
    best = Math.max(best, subjectCovered ? Math.max(score, 60 + matched * 5) : score);
  }
  return { target, score: best, exact };
}

export type ToolCommandResult =
  | { type: "open"; target: ToolTarget }
  | { type: "denied"; target: ToolTarget }
  | { type: "ambiguous"; choices: ToolTarget[] }
  | { type: "unknown" }
  | { type: "not-a-command" };

const MATCH_FLOOR = 45;

export function matchToolCommand(
  text: string,
  registry: SiteFeature[] = FEATURE_REGISTRY,
): Exclude<ToolCommandResult, { type: "denied" }> {
  if (!isOpenIntent(text)) return { type: "not-a-command" };
  const subject = commandSubject(text);
  if (!subject) return { type: "unknown" };
  const scored = toolTargets(registry)
    .map((t) => scoreTarget(subject, t))
    .filter((s) => s.score >= MATCH_FLOOR)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return { type: "unknown" };
  const [top, second] = scored;
  if (second && !top.exact && top.score - second.score <= 10) {
    const choices = scored
      .filter((s) => top.score - s.score <= 10)
      .slice(0, 4)
      .map((s) => s.target);
    if (choices.length > 1) return { type: "ambiguous", choices };
  }
  return { type: "open", target: top.target };
}

/** Full resolution incl. Feature Permissions. Dashboard home always
 *  opens as the landing page, so it is never denied here. */
export function resolveToolCommand(
  text: string,
  permissions: PermissionItem[],
  role: unknown,
  registry: SiteFeature[] = FEATURE_REGISTRY,
): ToolCommandResult {
  const matched = matchToolCommand(text, registry);
  if (matched.type !== "open") return matched;
  if (matched.target.href === "/dashboard") return matched;
  return canAccessTool(permissions, matched.target.permissionName, role)
    ? matched
    : { type: "denied", target: matched.target };
}

/* ---------------- AI fallback (constrained) ---------------- */

export function aiClassifyPrompt(text: string, targets: ToolTarget[] = toolTargets()): string {
  const list = targets.map((t) => `${t.id} = ${t.label}`).join("\n");
  return (
    `A staff member typed this command to open a page in our office website: "${text.slice(0, 200)}"\n` +
    `Which ONE page do they mean? Reply with ONLY its id from this list, or NONE if unsure:\n${list}`
  );
}

/** Accept only an exact registry id from the AI reply — never a URL. */
export function parseAiToolChoice(
  reply: string | null | undefined,
  targets: ToolTarget[] = toolTargets(),
): ToolTarget | null {
  const token = String(reply || "").trim().split(/\s+/)[0]?.replace(/[^a-z0-9-]/gi, "");
  if (!token || token.toUpperCase() === "NONE") return null;
  return targets.find((t) => t.id === token) ?? null;
}

export const TOOL_COMMAND_EXAMPLES =
  "എനിക്ക് ആ tool കണ്ടെത്താനായില്ല. ഇങ്ങനെ പറഞ്ഞു നോക്കൂ:\n• \"PDF Editor open ആക്കൂ\"\n• \"Service Entry open ആക്കൂ\"\n• \"Aadhaar Gazette tool open ആക്കൂ\"\n• \"Tools page തുറക്കൂ\"";
