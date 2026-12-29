/**
 * Appearance Theme Studio — shared theme engine (2026-12-29).
 *
 * Two independent selections, stored inside the existing homepageSettings
 * JSON (akshaya_shared_records via /api/homepage-settings — no new SQL):
 *
 *   homepageSettings.appearance = {
 *     home:  { template, animation, custom? },   // customer homepage
 *     staff: { template, animation, custom? },   // dashboard + login + tools
 *   }
 *
 * The legacy homepageSettings.theme {primary, accent, background} fields are
 * kept in sync with the resolved home palette so older code keeps working,
 * and an old saved theme (no appearance key) is mapped to a home "custom"
 * selection so nothing the admin picked before is lost.
 *
 * A resolved copy is cached in localStorage ("akshaya-appearance") so the
 * pre-paint script in app/layout.tsx can apply colours before first paint.
 */

export type AnimationIntensity = "off" | "soft" | "full";
export type AnimationStyle =
  | "aurora"
  | "bubbles"
  | "hairline"
  | "sparkles"
  | "wave"
  | "calm";

export interface CustomColours {
  primary: string;
  accent: string;
  background: string;
}

export interface SurfaceSelection {
  /** Template id, or "custom" for the admin's own colours. */
  template: string;
  animation: AnimationIntensity;
  custom?: CustomColours;
}

export interface AppearanceSettings {
  home: SurfaceSelection;
  staff: SurfaceSelection;
}

export interface ThemePalette {
  primary: string;
  accent: string;
  deep: string;
  background: string;
  /** Soft tinted surface (chips, section bands). */
  surface: string;
  /** Card surface. */
  card: string;
  /** Highlight / gold-ish accent used for small flourishes. */
  gold: string;
  ink: string;
  muted: string;
  border: string;
}

export interface AppearanceTemplate {
  id: string;
  name: string;
  malayalam: string;
  description: string;
  animationStyle: AnimationStyle;
  animationName: string;
  /** Dark luxury template: surfaces flip dark on both sides. */
  dark?: boolean;
  palette: ThemePalette;
}

/**
 * Template catalogue. The first two reproduce the current approved look:
 * Trust Blue is today's customer homepage, Royal Violet is today's staff
 * dashboard (royal ink / violet / magenta / gold).
 */
export const APPEARANCE_TEMPLATES: AppearanceTemplate[] = [
  {
    id: "trust-blue",
    name: "Trust Blue",
    malayalam: "വിശ്വാസ നീല",
    description: "Current homepage look — calm blue with a cyan glow.",
    animationStyle: "aurora",
    animationName: "Aurora Flow",
    palette: {
      primary: "#0b4fd6",
      accent: "#06b6d4",
      deep: "#0d2c66",
      background: "#f7faff",
      surface: "#eaf2ff",
      card: "#ffffff",
      gold: "#f5c542",
      ink: "#10213f",
      muted: "#52637d",
      border: "#dbe7f5",
    },
  },
  {
    id: "royal-violet",
    name: "Royal Violet",
    malayalam: "രാജകീയ വയലറ്റ്",
    description: "Current staff look — royal violet, magenta and gold.",
    animationStyle: "hairline",
    animationName: "Hairline Lines",
    palette: {
      primary: "#6d28d9",
      accent: "#c026d3",
      deep: "#2a1458",
      background: "#f7f3ff",
      surface: "#f3efff",
      card: "#ffffff",
      gold: "#f6d98a",
      ink: "#241a45",
      muted: "#5b5470",
      border: "#e4d9fb",
    },
  },
  {
    id: "kerala-green",
    name: "Kerala Green",
    malayalam: "കേരള പച്ച",
    description: "Fresh green like the paddy fields, with rising bubbles.",
    animationStyle: "bubbles",
    animationName: "Rising Bubbles",
    palette: {
      primary: "#047857",
      accent: "#65a30d",
      deep: "#064e3b",
      background: "#f4fbf6",
      surface: "#e2f5e9",
      card: "#ffffff",
      gold: "#f5c542",
      ink: "#0c2b21",
      muted: "#4d6359",
      border: "#cdeeda",
    },
  },
  {
    id: "ocean-teal",
    name: "Ocean Teal",
    malayalam: "കടൽ ടീൽ",
    description: "Deep sea teal with a slow gradient wave.",
    animationStyle: "wave",
    animationName: "Gradient Wave",
    palette: {
      primary: "#0e7490",
      accent: "#14b8a6",
      deep: "#164e63",
      background: "#f2fbfc",
      surface: "#e0f5f7",
      card: "#ffffff",
      gold: "#fbbf24",
      ink: "#0b2e3a",
      muted: "#4c6470",
      border: "#c8e8ee",
    },
  },
  {
    id: "sunset-marigold",
    name: "Sunset Marigold",
    malayalam: "സന്ധ്യ ചെണ്ടുമല്ലി",
    description: "Warm marigold orange with soft sparkles.",
    animationStyle: "sparkles",
    animationName: "Soft Sparkles",
    palette: {
      primary: "#ea580c",
      accent: "#f59e0b",
      deep: "#7c2d12",
      background: "#fff8f0",
      surface: "#ffedd5",
      card: "#ffffff",
      gold: "#fde68a",
      ink: "#3a1d0c",
      muted: "#75543c",
      border: "#f6ddc4",
    },
  },
  {
    id: "rose-magenta",
    name: "Rose Magenta",
    malayalam: "റോസ് മജന്ത",
    description: "Rose pink and magenta with an aurora glow.",
    animationStyle: "aurora",
    animationName: "Aurora Flow",
    palette: {
      primary: "#be185d",
      accent: "#ec4899",
      deep: "#831843",
      background: "#fdf4f8",
      surface: "#fce7f3",
      card: "#ffffff",
      gold: "#fbbf24",
      ink: "#3d0f26",
      muted: "#71505f",
      border: "#f5d3e4",
    },
  },
  {
    id: "midnight-gold",
    name: "Midnight Gold",
    malayalam: "അർദ്ധരാത്രി സ്വർണം",
    description: "Dark luxury — midnight ink with gold sparkles.",
    animationStyle: "sparkles",
    animationName: "Soft Sparkles",
    dark: true,
    palette: {
      primary: "#d9a441",
      accent: "#f6d98a",
      deep: "#0d0a1a",
      background: "#12101f",
      surface: "#1e1a33",
      card: "#1a1730",
      gold: "#f6d98a",
      ink: "#f5eedd",
      muted: "#b8b0a0",
      border: "#37304f",
    },
  },
];

export const HOME_DEFAULT_TEMPLATE = "trust-blue";
export const STAFF_DEFAULT_TEMPLATE = "royal-violet";

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  home: { template: HOME_DEFAULT_TEMPLATE, animation: "soft" },
  staff: { template: STAFF_DEFAULT_TEMPLATE, animation: "soft" },
};

export const APPEARANCE_CACHE_KEY = "akshaya-appearance";
export const APPEARANCE_EVENT = "akshaya-appearance-change";

const HEX = /^#[0-9a-fA-F]{6}$/;

export function templateById(id: string | undefined): AppearanceTemplate | undefined {
  return APPEARANCE_TEMPLATES.find((t) => t.id === id);
}

function cleanSelection(
  raw: unknown,
  fallback: SurfaceSelection,
): SurfaceSelection {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const r = raw as Record<string, unknown>;
  const template =
    typeof r.template === "string" && (r.template === "custom" || templateById(r.template))
      ? r.template
      : fallback.template;
  const animation: AnimationIntensity =
    r.animation === "off" || r.animation === "soft" || r.animation === "full"
      ? r.animation
      : fallback.animation;
  const selection: SurfaceSelection = { template, animation };
  const custom = r.custom as Record<string, unknown> | undefined;
  if (
    custom &&
    typeof custom.primary === "string" && HEX.test(custom.primary) &&
    typeof custom.accent === "string" && HEX.test(custom.accent) &&
    typeof custom.background === "string" && HEX.test(custom.background)
  ) {
    selection.custom = {
      primary: custom.primary,
      accent: custom.accent,
      background: custom.background,
    };
  }
  if (selection.template === "custom" && !selection.custom) {
    const base = templateById(fallback.template)?.palette;
    selection.custom = {
      primary: base?.primary ?? "#0b4fd6",
      accent: base?.accent ?? "#06b6d4",
      background: base?.background ?? "#f7faff",
    };
  }
  return selection;
}

/**
 * Read appearance from a saved homepageSettings object, migrating the old
 * 3-colour homepage theme when no appearance key exists yet. The old
 * settings defaults (#155eef / #06b6d4 / #f7fbff) and the homepage defaults
 * (#0b4fd6 / #06b6d4 / #f7faff) both mean "never customised" → Trust Blue.
 */
export function normalizeAppearance(settings: unknown): AppearanceSettings {
  const s = (settings && typeof settings === "object" ? settings : {}) as Record<string, unknown>;
  if (s.appearance && typeof s.appearance === "object") {
    const a = s.appearance as Record<string, unknown>;
    return {
      home: cleanSelection(a.home, DEFAULT_APPEARANCE.home),
      staff: cleanSelection(a.staff, DEFAULT_APPEARANCE.staff),
    };
  }
  const theme = (s.theme && typeof s.theme === "object" ? s.theme : {}) as Record<string, unknown>;
  const primary = typeof theme.primary === "string" ? theme.primary : "";
  const accent = typeof theme.accent === "string" ? theme.accent : "";
  const background = typeof theme.background === "string" ? theme.background : "";
  const untouched =
    ["", "#155eef", "#0b4fd6"].includes(primary.toLowerCase()) &&
    ["", "#06b6d4"].includes(accent.toLowerCase()) &&
    ["", "#f7fbff", "#f7faff"].includes(background.toLowerCase());
  if (untouched || !HEX.test(primary) || !HEX.test(accent) || !HEX.test(background)) {
    return structuredCloneSafe(DEFAULT_APPEARANCE);
  }
  return {
    home: {
      template: "custom",
      animation: "soft",
      custom: { primary, accent, background },
    },
    staff: { ...DEFAULT_APPEARANCE.staff },
  };
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Resolve a selection to a full palette (custom colours derive the rest). */
export function resolvePalette(selection: SurfaceSelection): ThemePalette {
  if (selection.template !== "custom") {
    const template = templateById(selection.template);
    if (template) return template.palette;
  }
  const custom = selection.custom ?? { primary: "#0b4fd6", accent: "#06b6d4", background: "#f7faff" };
  const mix = (colour: string, pct: number, withColour: string) =>
    `color-mix(in srgb, ${colour} ${pct}%, ${withColour})`;
  return {
    primary: custom.primary,
    accent: custom.accent,
    deep: mix(custom.primary, 52, "#000000"),
    background: custom.background,
    surface: mix(custom.primary, 8, "#ffffff"),
    card: "#ffffff",
    gold: "#f5c542",
    ink: "#16233c",
    muted: "#55637a",
    border: mix(custom.primary, 18, "#ffffff"),
  };
}

export function animationStyleFor(selection: SurfaceSelection): AnimationStyle {
  if (selection.template === "custom") return "aurora";
  return templateById(selection.template)?.animationStyle ?? "calm";
}

export function isDarkSelection(selection: SurfaceSelection): boolean {
  return Boolean(templateById(selection.template)?.dark);
}

/* ------------------------------------------------------------------ */
/* Route surface classification                                        */
/* ------------------------------------------------------------------ */

/** Customer-facing routes use the homepage theme. */
const HOME_PREFIXES = [
  "/print-station/customer",
  "/customer-forms",
  "/income-affidavit/customer",
  "/income-update",
  "/smart-scan",
  "/tv",
];

/** Staff routes: dashboard, login and every full-page staff tool. */
const STAFF_PREFIXES = [
  "/login",
  "/dashboard",
  "/print-station-admin",
  "/portal-websites",
  "/pdf-editor",
  "/pdf-tool",
  "/passport-size",
  "/photo-studio",
  "/resume-builder",
  "/status-center",
  "/aadhaar-enrollment",
  "/aadhaar-name-check",
  "/affidavit-writer",
  "/application-writer",
  "/document-auto-crop",
  "/service-document-generator",
  "/smart-contacts",
  "/image-to-text",
  "/translator",
  "/converter",
  "/calculator",
  "/cash-counter",
  "/sslc-percentage",
  "/attendance",
  "/tools",
  "/income-affidavit",
];

export type Surface = "home" | "staff";

export function surfaceForPath(pathname: string): Surface {
  const path = pathname || "/";
  if (path === "/") return "home";
  // Customer prefixes win over staff ones (e.g. /income-affidavit/customer).
  if (HOME_PREFIXES.some((p) => path === p || path.startsWith(p + "/"))) return "home";
  if (STAFF_PREFIXES.some((p) => path === p || path.startsWith(p + "/"))) return "staff";
  // Unknown route: treat as customer-facing so a new public page never
  // accidentally inherits the staff theme.
  return "home";
}

/* ------------------------------------------------------------------ */
/* Applying to the document                                            */
/* ------------------------------------------------------------------ */

function paletteVars(prefix: "home" | "staff", palette: ThemePalette): Record<string, string> {
  return {
    [`--${prefix}-primary`]: palette.primary,
    [`--${prefix}-accent`]: palette.accent,
    [`--${prefix}-deep`]: palette.deep,
    [`--${prefix}-background`]: palette.background,
    [`--${prefix}-surface`]: palette.surface,
    [`--${prefix}-card`]: palette.card,
    [`--${prefix}-gold`]: palette.gold,
    [`--${prefix}-ink`]: palette.ink,
    [`--${prefix}-muted`]: palette.muted,
    [`--${prefix}-border`]: palette.border,
  };
}

export interface AppearanceCache {
  v: 1;
  appearance: AppearanceSettings;
  vars: Record<string, string>;
  homeTemplate: string;
  staffTemplate: string;
  homeDark: boolean;
  staffDark: boolean;
  homeAnimStyle: AnimationStyle;
  staffAnimStyle: AnimationStyle;
  homeAnim: AnimationIntensity;
  staffAnim: AnimationIntensity;
}

export function buildCache(appearance: AppearanceSettings): AppearanceCache {
  return {
    v: 1,
    appearance,
    vars: {
      ...paletteVars("home", resolvePalette(appearance.home)),
      ...paletteVars("staff", resolvePalette(appearance.staff)),
    },
    homeTemplate: appearance.home.template,
    staffTemplate: appearance.staff.template,
    homeDark: isDarkSelection(appearance.home),
    staffDark: isDarkSelection(appearance.staff),
    homeAnimStyle: animationStyleFor(appearance.home),
    staffAnimStyle: animationStyleFor(appearance.staff),
    homeAnim: appearance.home.animation,
    staffAnim: appearance.staff.animation,
  };
}

export function readAppearanceCache(): AppearanceCache | null {
  try {
    const raw = localStorage.getItem(APPEARANCE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppearanceCache;
    if (!parsed || parsed.v !== 1 || !parsed.vars) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Apply an appearance to <html>: CSS variables for both surfaces, data
 * attributes for the current route's surface, and (unless previewing) the
 * localStorage cache the pre-paint script reads on the next load.
 */
export function applyAppearance(
  appearance: AppearanceSettings,
  pathname: string,
  options: { cache?: boolean } = {},
): void {
  if (typeof document === "undefined") return;
  const cache = buildCache(appearance);
  const root = document.documentElement;
  for (const [name, value] of Object.entries(cache.vars)) {
    root.style.setProperty(name, value);
  }
  const surface = surfaceForPath(pathname);
  root.dataset.surface = surface;
  root.dataset.homeTheme = cache.homeTemplate;
  root.dataset.staffTheme = cache.staffTemplate;
  root.dataset.homeDark = cache.homeDark ? "true" : "false";
  root.dataset.staffDark = cache.staffDark ? "true" : "false";
  root.dataset.animStyle = surface === "home" ? cache.homeAnimStyle : cache.staffAnimStyle;
  root.dataset.animIntensity = surface === "home" ? cache.homeAnim : cache.staffAnim;
  if (options.cache !== false) {
    try {
      localStorage.setItem(APPEARANCE_CACHE_KEY, JSON.stringify(cache));
    } catch {
      /* storage unavailable — theme still applies for this page view */
    }
  }
}

/** Notify the ThemeManager (same tab) that the appearance changed. */
export function dispatchAppearance(
  appearance: AppearanceSettings,
  options: { preview?: boolean } = {},
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(APPEARANCE_EVENT, {
      detail: { appearance, preview: Boolean(options.preview) },
    }),
  );
}

/**
 * Compact pre-paint script for app/layout.tsx: applies the cached theme
 * (variables + surface + animation attributes) before first paint so there
 * is no colour flash. Keep the prefix lists in sync with the ones above.
 */
export const APPEARANCE_PREPAINT_SCRIPT = `(function(){try{
var raw=localStorage.getItem('${APPEARANCE_CACHE_KEY}');if(!raw)return;
var c=JSON.parse(raw);if(!c||c.v!==1||!c.vars)return;
var r=document.documentElement;
for(var k in c.vars){r.style.setProperty(k,c.vars[k])}
var p=location.pathname||'/';
var home=['/print-station/customer','/customer-forms','/income-affidavit/customer','/income-update','/smart-scan','/tv'];
var staff=['/login','/dashboard','/print-station-admin','/portal-websites','/pdf-editor','/pdf-tool','/passport-size','/photo-studio','/resume-builder','/status-center','/aadhaar-enrollment','/aadhaar-name-check','/affidavit-writer','/application-writer','/document-auto-crop','/service-document-generator','/smart-contacts','/image-to-text','/translator','/converter','/calculator','/cash-counter','/sslc-percentage','/attendance','/tools','/income-affidavit'];
function hit(list){for(var i=0;i<list.length;i++){if(p===list[i]||p.indexOf(list[i]+'/')===0)return true}return false}
var surface=p==='/'?'home':(hit(home)?'home':(hit(staff)?'staff':'home'));
r.dataset.surface=surface;
r.dataset.homeTheme=c.homeTemplate;r.dataset.staffTheme=c.staffTemplate;
r.dataset.homeDark=c.homeDark?'true':'false';r.dataset.staffDark=c.staffDark?'true':'false';
r.dataset.animStyle=surface==='home'?c.homeAnimStyle:c.staffAnimStyle;
r.dataset.animIntensity=surface==='home'?c.homeAnim:c.staffAnim;
}catch(e){}})();`;
