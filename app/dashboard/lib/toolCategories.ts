/* Tools-page categories (2026-12-30, reference webadmin#favBlock
   layout). Every registry tool gets ONE home category below; it may
   additionally appear in Favourites (starred on this computer) and
   New (addedOn within 21 days). A future tool registered in
   lib/site-features.ts shows automatically: exact URL map first,
   then URL/name keywords, then "Other" — nothing is ever dropped. */

export type ToolCategoryId =
  | "favourites"
  | "new"
  | "pdf"
  | "photo"
  | "print"
  | "docs"
  | "online"
  | "marketing"
  | "games"
  | "other";

export interface ToolCategory {
  id: ToolCategoryId;
  label: string;
  /** Accent colour: dot, active pill, section tint, card outline. */
  accent: string;
}

export const TOOL_CATEGORIES: ToolCategory[] = [
  { id: "favourites", label: "Favourites", accent: "#d97706" },
  { id: "new", label: "New", accent: "#db2777" },
  { id: "photo", label: "Photo & Sign", accent: "#0891b2" },
  { id: "print", label: "Print", accent: "#2563eb" },
  { id: "pdf", label: "PDF", accent: "#dc2626" },
  { id: "online", label: "Online & Status", accent: "#059669" },
  { id: "docs", label: "Docs & Forms", accent: "#7c3aed" },
  { id: "marketing", label: "Marketing", accent: "#ea580c" },
  { id: "other", label: "Other", accent: "#64748b" },
  { id: "games", label: "Games & Fun", accent: "#4f46e5" },
];

export const categoryById = (id: ToolCategoryId): ToolCategory =>
  TOOL_CATEGORIES.find((c) => c.id === id) || TOOL_CATEGORIES[TOOL_CATEGORIES.length - 1];

/* Home category per known tool URL (current registry + the
   reference-tools round being added in parallel). */
const HOME_BY_URL: Record<string, ToolCategoryId> = {
  // PDF
  "/pdf-editor": "pdf",
  "/pdf-signer": "pdf",
  "/pdf-tools": "pdf",
  "/pdf-tool": "pdf",
  "/document-auto-crop": "pdf",
  // Photo & Sign
  "/photo-studio": "photo",
  "/passport-size": "photo",
  "/psc-photo": "photo",
  "/couple-photo": "photo",
  "/jpg-tool": "photo",
  "/jpg-tools": "photo",
  "/resize-image": "photo",
  // Print
  "/name-slip": "print",
  "/lamination": "print",
  "/nameslip": "print",
  "/name-slips": "print",
  // Docs & Forms
  "/resume-builder": "docs",
  "/customer-forms-staff": "docs",
  "/affidavit-writer": "docs",
  "/application-writer": "docs",
  "/translator": "docs",
  "/image-to-text": "docs",
  // Online & Status
  "/status-center": "online",
  "/sms-notifications": "online",
  "/portal-websites": "online",
  "/aadhaar-enrollment": "online",
  "/aadhaar-name-check": "online",
  "/travel-desk-staff": "online",
  "/tips-aadhaar-desk": "online",
  "/customer-screen-share": "online",
  // Marketing
  "/dp-creator": "marketing",
  "/ai-poster": "marketing",
  // Games & Fun
  "/break": "games",
  // Other (calculators)
  "/sslc-percentage": "other",
  "/converter": "other",
};

/* Keyword fallback for any future/unknown registry tool, checked in
   order against "url + name" so it lands somewhere sensible. */
const KEYWORD_RULES: [RegExp, ToolCategoryId][] = [
  [/game|break|quiz|puzzle|fun/, "games"],
  [/pdf/, "pdf"],
  [/poster|banner|marketing|dp-creator|whatsapp.*dp|profile-picture/, "marketing"],
  [/photo|image|jpg|jpeg|sign|psc|passport|crop|resize|picture/, "photo"],
  [/print|slip|label|sticker|id-card|pvc/, "print"],
  [/status|portal|online|aadhaar|kseb|bank|govt|government|certificate-check/, "online"],
  [/form|letter|resume|affidavit|application|doc|translat|text|writer/, "docs"],
];

export function homeCategoryForTool(tool: {
  url: string;
  name: string;
  isInternal: boolean;
}): ToolCategoryId {
  const path = String(tool.url || "").split(/[?#]/)[0].replace(/\/$/, "") || "/";
  if (HOME_BY_URL[path]) return HOME_BY_URL[path];
  const haystack = `${path} ${tool.name || ""}`.toLowerCase();
  for (const [pattern, id] of KEYWORD_RULES) {
    if (pattern.test(haystack)) return id;
  }
  return "other";
}

/* ---- Card illustration colours -------------------------------------
   Registry cards carry a Tailwind gradient ("from-blue-600
   to-teal-600"); turn it into real colours for the illustration
   area so each tool keeps its own colour identity. */
const TAILWIND_HEX: Record<string, string> = {
  slate: "#64748b", gray: "#6b7280", zinc: "#71717a", neutral: "#737373",
  stone: "#78716c", red: "#dc2626", orange: "#ea580c", amber: "#d97706",
  yellow: "#ca8a04", lime: "#65a30d", green: "#16a34a", emerald: "#059669",
  teal: "#0d9488", cyan: "#0891b2", sky: "#0284c7", blue: "#2563eb",
  indigo: "#4f46e5", violet: "#7c3aed", purple: "#9333ea",
  fuchsia: "#c026d3", pink: "#db2777", rose: "#e11d48",
};

export function gradientForTool(bgColor: string | undefined, fallback: string): [string, string] {
  const match = String(bgColor || "").match(/from-([a-z]+)-\d+\s+to-([a-z]+)-\d+/);
  const from = match ? TAILWIND_HEX[match[1]] : undefined;
  const to = match ? TAILWIND_HEX[match[2]] : undefined;
  if (from && to) return [from, to];
  if (from || to) return [from || fallback, to || fallback];
  return [fallback, fallback];
}

/** Decorative pattern variant (0-3), stable per tool URL. */
export function patternForTool(url: string): number {
  let hash = 0;
  for (let i = 0; i < url.length; i += 1) hash = (hash * 31 + url.charCodeAt(i)) >>> 0;
  return hash % 4;
}
