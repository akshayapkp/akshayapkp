/**
 * Appearance Theme Studio — shared theme engine (2026-12-29).
 *
 * Two independent selections, stored inside the existing homepageSettings
 * JSON (akshaya_shared_records via /api/homepage-settings — no new SQL):
 *
 *   homepageSettings.appearance = {
 *     home:  { template, animation, custom? },   // customer homepage
 *     staff: { template, animation, custom? },   // dashboard + login + tools
 *     customThemes: [ { id, name, primary, accent, background, deep?,
 *                       animationStyle } ],     // "My Themes" library
 *   }
 *
 * A selection template is a built-in id, "custom" (quick one-off colours
 * kept on the selection itself), or "custom:<id>" referencing a saved
 * My Themes library entry. The library travels inside the same saved
 * record, so other PCs resolve it from the record alone; the localStorage
 * cache additionally carries the resolved CSS variables for pre-paint.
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
  /**
   * Built-in template id, "custom" for quick one-off colours, or
   * "custom:<id>" for a saved My Themes library theme.
   */
  template: string;
  animation: AnimationIntensity;
  custom?: CustomColours;
  /**
   * Accent variant id for templates that offer them (Soft Violet:
   * mint / coral / gold / blue). Stored inside the same selection JSON —
   * no schema change. Ignored for templates without variants.
   */
  accentVariant?: string;
}

/** A named theme the admin created in the My Themes builder. */
export interface CustomTheme {
  id: string;
  name: string;
  primary: string;
  accent: string;
  background: string;
  /** Optional manual deep colour; auto-derived from primary when absent. */
  deep?: string;
  animationStyle: AnimationStyle;
}

export interface AppearanceSettings {
  home: SurfaceSelection;
  staff: SurfaceSelection;
  customThemes: CustomTheme[];
}

export const ANIMATION_STYLES: { value: AnimationStyle; label: string; malayalam: string }[] = [
  { value: "aurora", label: "Aurora Flow", malayalam: "അറോറ" },
  { value: "bubbles", label: "Rising Bubbles", malayalam: "കുമിളകൾ" },
  { value: "hairline", label: "Hairline Lines", malayalam: "നേർത്ത വരകൾ" },
  { value: "sparkles", label: "Soft Sparkles", malayalam: "തിളക്കം" },
  { value: "wave", label: "Gradient Wave", malayalam: "തിരമാല" },
  { value: "calm", label: "Calm (no animation)", malayalam: "ശാന്തം" },
];

export function animationStyleName(style: AnimationStyle): string {
  return ANIMATION_STYLES.find((a) => a.value === style)?.label ?? "Aurora Flow";
}

/** Selection template id for a library theme. */
export function customThemeTemplateId(id: string): string {
  return `custom:${id}`;
}

export function customThemeIdFromTemplate(template: string): string | null {
  return template.startsWith("custom:") ? template.slice("custom:".length) : null;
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
  /**
   * Sidebar background (colour or gradient). Absent = the classic deep
   * ink gradient derived from `deep`, so existing templates are exact.
   * Light-sidebar templates (Soft Violet, Bluebird, Navy Sandal) set a
   * light tint here plus dark sidebarInk/sidebarMuted text.
   */
  sidebar?: string;
  sidebarInk?: string;
  sidebarMuted?: string;
  /** Soft accent tint for chips; defaults to `surface`. */
  accentSoft?: string;
  /** Decorative preview-card motif id (Planner Cream hills). */
  motif?: string;
}

/** One selectable accent colour for a template (Soft Violet variants). */
export interface AccentVariant {
  id: string;
  name: string;
  malayalam: string;
  accent: string;
  accentSoft: string;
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
  /** Optional accent sub-options shown when this template is selected. */
  accentVariants?: AccentVariant[];
  palette: ThemePalette;
  /**
   * Optional "night" palette used when staff dark mode (.dark) is on
   * (Planner Cream's Good-night variant). Other templates keep the
   * generic dark-mode surface flips.
   */
  darkPalette?: ThemePalette;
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
    // Approved 2026-12-30 night from Irfan's reel demo: light violet on
    // white, never over-dark; accent colour is his sub-choice.
    id: "soft-violet",
    name: "Soft Violet",
    malayalam: "സോഫ്റ്റ് വയലറ്റ്",
    description: "Light violet on white — soft, bright, never over-dark.",
    animationStyle: "aurora",
    animationName: "Aurora Flow",
    accentVariants: [
      { id: "mint", name: "Mint", malayalam: "മിന്റ്", accent: "#047857", accentSoft: "#d9f5e9" },
      { id: "coral", name: "Coral", malayalam: "കോറൽ", accent: "#d92d20", accentSoft: "#ffe4de" },
      { id: "gold", name: "Gold", malayalam: "സ്വർണം", accent: "#b45309", accentSoft: "#fef0d3" },
      { id: "blue", name: "Blue", malayalam: "നീല", accent: "#1d4ed8", accentSoft: "#dceaff" },
    ],
    palette: {
      primary: "#7c3aed",
      accent: "#047857",
      deep: "#6d28d9",
      background: "#fbf9ff",
      surface: "#ede9fe",
      card: "#ffffff",
      gold: "#f6d98a",
      ink: "#241243",
      muted: "#5b4b7a",
      border: "#e3d9f7",
      sidebar: "#f1ebff",
      sidebarInk: "#241243",
      sidebarMuted: "#5b4b7a",
      accentSoft: "#d9f5e9",
    },
  },
  {
    id: "velvet-room",
    name: "Velvet Room",
    malayalam: "വെൽവെറ്റ് റൂം",
    description: "Dusty purple and gold, charcoal sidebar — quiet luxury.",
    animationStyle: "hairline",
    animationName: "Hairline Lines",
    palette: {
      primary: "#6b587c",
      // Dark gold so white text on accent gradients stays readable;
      // the bright reel gold lives in `gold` for flourishes.
      accent: "#8c6d1f",
      deep: "#2c2830",
      background: "#f4f0f7",
      surface: "#e9e1ef",
      card: "#ffffff",
      gold: "#f3bf4c",
      ink: "#2c2830",
      muted: "#5f5766",
      border: "#ddd3e2",
      sidebar: "linear-gradient(172deg, #2c2830 0%, #3a3340 55%, #463d4f 100%)",
      sidebarInk: "#f4f0f7",
      sidebarMuted: "#cfc4d8",
      accentSoft: "#f7ead0",
    },
  },
  {
    id: "bluebird",
    name: "Bluebird",
    malayalam: "ബ്ലൂബേർഡ്",
    description: "Forest green and coral on warm cream.",
    animationStyle: "bubbles",
    animationName: "Rising Bubbles",
    palette: {
      primary: "#2d493b",
      // Solid coral for white text; bright coral stays in `gold`.
      accent: "#c94f24",
      deep: "#1e3329",
      background: "#faf5ea",
      surface: "#f3eadb",
      card: "#ffffff",
      gold: "#ff7e50",
      ink: "#22392e",
      muted: "#54655a",
      border: "#e3d9c6",
      sidebar: "#f3eadb",
      sidebarInk: "#22392e",
      sidebarMuted: "#54655a",
      accentSoft: "#ffe4d6",
    },
  },
  {
    id: "navy-sandal",
    name: "Navy Sandal",
    malayalam: "നേവി സാൻഡൽ",
    description: "Deep navy and orange on soft sandal cream.",
    animationStyle: "wave",
    animationName: "Gradient Wave",
    palette: {
      primary: "#1b274a",
      // Solid orange for white text; bright orange stays in `gold`.
      accent: "#b25708",
      deep: "#141d38",
      background: "#f7f1e3",
      surface: "#f1e7d2",
      card: "#ffffff",
      gold: "#f38c2b",
      ink: "#1b274a",
      muted: "#5a5f74",
      border: "#e0d2b4",
      sidebar: "#e7d7ba",
      sidebarInk: "#1b274a",
      sidebarMuted: "#4a4f63",
      accentSoft: "#fbe3c8",
    },
  },
  {
    // Approved 2026-12-30 night from Irfan's planner reel: warm cream
    // diary style; dark mode is its "Good night" variant. Theme only —
    // no planner/habit features, original hills motif in preview card.
    id: "planner-cream",
    name: "Planner Cream",
    malayalam: "പ്ലാനർ ക്രീം",
    description: "Warm cream diary — sage, terracotta, soft hills. Dark mode: Good night.",
    animationStyle: "bubbles",
    animationName: "Rising Bubbles",
    palette: {
      primary: "#5f7161",
      accent: "#c05621",
      deep: "#44543f",
      background: "#fff8ec",
      surface: "#f7ecd4",
      card: "#fffdf7",
      gold: "#e9b44c",
      ink: "#43302b",
      muted: "#7a6655",
      border: "#ebdcc0",
      sidebar: "#f7ecd4",
      sidebarInk: "#43302b",
      sidebarMuted: "#6e5847",
      accentSoft: "#fbe3d3",
      motif: "planner-hills",
    },
    darkPalette: {
      primary: "#5f7161",
      accent: "#c05621",
      deep: "#171410",
      background: "#23201a",
      surface: "#2e2a22",
      card: "#2a261f",
      gold: "#e9b44c",
      ink: "#f5ebd9",
      muted: "#cbb99f",
      border: "#4a4234",
      sidebar: "#1d1a15",
      sidebarInk: "#f5ebd9",
      sidebarMuted: "#cbb99f",
      accentSoft: "#4a3226",
      motif: "planner-hills",
    },
  },
  {
    // Approved 2027-01-01 from Irfan's Dashboard V22 reel demo: blue +
    // white glassmorphism — translucent glass cards over soft blue
    // blobs, hover lift + blue glow. The glass surfaces themselves live
    // in app/globals.css + dashboard module CSS, scoped to
    // [data-*-theme="glass-blue"] so other themes stay exact.
    id: "glass-blue",
    name: "Glass Blue",
    malayalam: "ഗ്ലാസ് ബ്ലൂ",
    description: "Blue glass cards over soft blue glow — premium, clean, floating.",
    animationStyle: "aurora",
    animationName: "Aurora Flow",
    palette: {
      primary: "#2563eb",
      accent: "#0369a1",
      deep: "#1e40af",
      background: "#e8f2fe",
      surface: "#dbeafe",
      card: "#ffffff",
      gold: "#38bdf8",
      ink: "#0f2a52",
      muted: "#42597d",
      border: "#c3dbf8",
      sidebar:
        "linear-gradient(172deg, rgba(255,255,255,0.82) 0%, rgba(219,234,254,0.66) 55%, rgba(191,219,254,0.58) 100%)",
      sidebarInk: "#12305e",
      sidebarMuted: "#42597d",
      accentSoft: "#dbeafe",
      motif: "glass-blobs",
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

/* Animation defaults (Irfan, 2027-01-01): customer homepage Full so
   Pixel Reveal/parallax show out of the box; staff side stays Soft so
   data-entry screens stay calm. DEFAULTS only — a saved Theme Studio
   choice, the visitor Animation toggle and reduced-motion still win. */
export const DEFAULT_APPEARANCE: AppearanceSettings = {
  home: { template: HOME_DEFAULT_TEMPLATE, animation: "full" },
  staff: { template: STAFF_DEFAULT_TEMPLATE, animation: "soft" },
  customThemes: [],
};

export const APPEARANCE_CACHE_KEY = "akshaya-appearance";
export const APPEARANCE_EVENT = "akshaya-appearance-change";

const HEX = /^#[0-9a-fA-F]{6}$/;
export const HEX_COLOUR = HEX;

export function templateById(id: string | undefined): AppearanceTemplate | undefined {
  return APPEARANCE_TEMPLATES.find((t) => t.id === id);
}

export function customThemeById(
  themes: CustomTheme[] | undefined,
  id: string | null | undefined,
): CustomTheme | undefined {
  if (!id) return undefined;
  return (themes ?? []).find((t) => t.id === id);
}

/* ---- Colour helpers (builder readability guard + palette deriving) ---- */

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  if (!HEX.test(hex)) return null;
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const part = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

/** WCAG relative luminance 0..1. */
export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/** Contrast ratio of white text on this colour (1..21). */
export function whiteTextContrast(hex: string): number {
  return 1.05 / (relativeLuminance(hex) + 0.05);
}

/** True when white button text would be hard to read on this colour. */
export function isTooLightForWhiteText(hex: string): boolean {
  return HEX.test(hex) && whiteTextContrast(hex) < 3;
}

export function isDarkColour(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  return 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b < 110;
}

/** Darken a colour until white text reads well on it (one-tap fix). */
export function darkenForWhiteText(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  let { r, g, b } = rgb;
  for (let i = 0; i < 24 && whiteTextContrast(rgbToHex(r, g, b)) < 3.6; i += 1) {
    r *= 0.88; g *= 0.88; b *= 0.88;
  }
  return rgbToHex(r, g, b);
}

/** Derive a full palette from a custom theme's (or quick custom) colours. */
export function paletteFromColours(colours: {
  primary: string;
  accent: string;
  background: string;
  deep?: string;
}): ThemePalette {
  const mix = (colour: string, pct: number, withColour: string) =>
    `color-mix(in srgb, ${colour} ${pct}%, ${withColour})`;
  const dark = isDarkColour(colours.background);
  return {
    primary: colours.primary,
    accent: colours.accent,
    deep:
      colours.deep && HEX.test(colours.deep)
        ? colours.deep
        : mix(colours.primary, 52, "#000000"),
    background: colours.background,
    surface: dark
      ? mix(colours.background, 86, "#ffffff")
      : mix(colours.primary, 8, colours.background),
    card: dark ? mix(colours.background, 92, "#ffffff") : "#ffffff",
    gold: "#f5c542",
    ink: dark ? mix(colours.primary, 10, "#ffffff") : "#16233c",
    muted: dark ? mix(colours.background, 42, "#ffffff") : "#55637a",
    border: dark
      ? mix(colours.primary, 32, colours.background)
      : mix(colours.primary, 18, colours.background),
  };
}

/* ---- Cleaning / normalising saved data ---- */

const CUSTOM_THEME_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ANIMATION_STYLE_VALUES: AnimationStyle[] = [
  "aurora", "bubbles", "hairline", "sparkles", "wave", "calm",
];

export function cleanCustomThemes(raw: unknown): CustomTheme[] {
  if (!Array.isArray(raw)) return [];
  const themes: CustomTheme[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const r = entry as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id : "";
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 60) : "";
    if (!CUSTOM_THEME_ID.test(id) || !name) continue;
    if (seenIds.has(id) || seenNames.has(name.toLowerCase())) continue;
    if (
      typeof r.primary !== "string" || !HEX.test(r.primary) ||
      typeof r.accent !== "string" || !HEX.test(r.accent) ||
      typeof r.background !== "string" || !HEX.test(r.background)
    ) continue;
    const theme: CustomTheme = {
      id,
      name,
      primary: r.primary.toLowerCase(),
      accent: r.accent.toLowerCase(),
      background: r.background.toLowerCase(),
      animationStyle: ANIMATION_STYLE_VALUES.includes(r.animationStyle as AnimationStyle)
        ? (r.animationStyle as AnimationStyle)
        : "aurora",
    };
    if (typeof r.deep === "string" && HEX.test(r.deep)) {
      theme.deep = r.deep.toLowerCase();
    }
    seenIds.add(id);
    seenNames.add(name.toLowerCase());
    themes.push(theme);
    if (themes.length >= 24) break;
  }
  return themes;
}

function cleanSelection(
  raw: unknown,
  fallback: SurfaceSelection,
  customThemes: CustomTheme[],
): SurfaceSelection {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const r = raw as Record<string, unknown>;
  const requested = typeof r.template === "string" ? r.template : "";
  const libraryId = customThemeIdFromTemplate(requested);
  // A selection pointing at a deleted library theme falls back safely to
  // the surface default instead of breaking rendering.
  const template =
    requested === "custom" || templateById(requested) ||
    (libraryId && customThemeById(customThemes, libraryId))
      ? requested
      : fallback.template;
  const animation: AnimationIntensity =
    r.animation === "off" || r.animation === "soft" || r.animation === "full"
      ? r.animation
      : fallback.animation;
  const selection: SurfaceSelection = { template, animation };
  const variantId = typeof r.accentVariant === "string" ? r.accentVariant : "";
  if (
    variantId &&
    templateById(template)?.accentVariants?.some((v) => v.id === variantId)
  ) {
    selection.accentVariant = variantId;
  }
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
    const customThemes = cleanCustomThemes(a.customThemes);
    return {
      home: cleanSelection(a.home, DEFAULT_APPEARANCE.home, customThemes),
      staff: cleanSelection(a.staff, DEFAULT_APPEARANCE.staff, customThemes),
      customThemes,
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
      // Old 3-colour theme never had an animation choice — homepage default.
      animation: DEFAULT_APPEARANCE.home.animation,
      custom: { primary, accent, background },
    },
    staff: { ...DEFAULT_APPEARANCE.staff },
    customThemes: [],
  };
}

function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Resolve a selection to a full palette (custom colours derive the rest). */
export function resolvePalette(
  selection: SurfaceSelection,
  customThemes: CustomTheme[] = [],
  dark = false,
): ThemePalette {
  const libraryTheme = customThemeById(
    customThemes,
    customThemeIdFromTemplate(selection.template),
  );
  if (libraryTheme) return paletteFromColours(libraryTheme);
  if (selection.template !== "custom") {
    const template = templateById(selection.template);
    if (template) {
      if (dark && template.darkPalette) return template.darkPalette;
      const variant = template.accentVariants?.find(
        (v) => v.id === selection.accentVariant,
      );
      // Accent variant recolours accent only — base palette untouched.
      return variant
        ? { ...template.palette, accent: variant.accent, accentSoft: variant.accentSoft }
        : template.palette;
    }
    // Deleted library theme / unknown id: safe default palette.
    return APPEARANCE_TEMPLATES[0].palette;
  }
  return paletteFromColours(
    selection.custom ?? { primary: "#0b4fd6", accent: "#06b6d4", background: "#f7faff" },
  );
}

export function animationStyleFor(
  selection: SurfaceSelection,
  customThemes: CustomTheme[] = [],
): AnimationStyle {
  const libraryTheme = customThemeById(
    customThemes,
    customThemeIdFromTemplate(selection.template),
  );
  if (libraryTheme) return libraryTheme.animationStyle;
  if (selection.template === "custom") return "aurora";
  return templateById(selection.template)?.animationStyle ?? "calm";
}

export function isDarkSelection(
  selection: SurfaceSelection,
  customThemes: CustomTheme[] = [],
): boolean {
  const libraryTheme = customThemeById(
    customThemes,
    customThemeIdFromTemplate(selection.template),
  );
  if (libraryTheme) return isDarkColour(libraryTheme.background);
  if (selection.template === "custom") {
    return isDarkColour(selection.custom?.background ?? "#f7faff");
  }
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
  "/customer-forms-staff",
  "/dp-creator",
  "/ai-poster",
  "/pdf-signer",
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

/** Per-device animation on/off key (staff panel preference). */
export const ANIMATION_TOGGLE_KEY = "akshaya-animation"; // "on" | "off"

/**
 * Is animation switched off for this route?
 * Customer/home surface: NO visible Animation ON/OFF button anymore
 * (Irfan, 2027-01-01) — the admin Theme Studio intensity (default Full)
 * and prefers-reduced-motion govern, and a stale "off" saved by the old
 * button must not leave a customer stuck with no way to undo it.
 * Staff surface: unchanged — the staff login's saved on/off still wins.
 */
export function isAnimationOffForPath(
  pathname: string,
  stored?: string | null,
): boolean {
  if (surfaceForPath(pathname) === "home") return false;
  let value = stored;
  if (value === undefined) {
    try {
      value = localStorage.getItem(ANIMATION_TOGGLE_KEY);
    } catch {
      value = null;
    }
  }
  return value === "off";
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
    // Sidebar: templates without an explicit sidebar keep the classic
    // deep-ink gradient + near-white text exactly as before.
    [`--${prefix}-sidebar`]:
      palette.sidebar ??
      `linear-gradient(172deg, color-mix(in srgb, ${palette.deep} 62%, #000000) 0%, color-mix(in srgb, ${palette.deep} 48%, #000000) 46%, color-mix(in srgb, ${palette.deep} 36%, #000000) 100%)`,
    [`--${prefix}-sidebar-ink`]:
      palette.sidebarInk ?? `color-mix(in srgb, ${palette.primary} 11%, #ffffff)`,
    [`--${prefix}-sidebar-muted`]:
      palette.sidebarMuted ?? `color-mix(in srgb, ${palette.primary} 28%, #ffffff)`,
    [`--${prefix}-accent-soft`]: palette.accentSoft ?? palette.surface,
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

export function buildCache(appearance: AppearanceSettings, dark = false): AppearanceCache {
  return {
    v: 1,
    appearance,
    vars: {
      ...paletteVars("home", resolvePalette(appearance.home, appearance.customThemes)),
      ...paletteVars("staff", resolvePalette(appearance.staff, appearance.customThemes, dark)),
    },
    homeTemplate: appearance.home.template,
    staffTemplate: appearance.staff.template,
    homeDark: isDarkSelection(appearance.home, appearance.customThemes),
    staffDark: isDarkSelection(appearance.staff, appearance.customThemes),
    homeAnimStyle: animationStyleFor(appearance.home, appearance.customThemes),
    staffAnimStyle: animationStyleFor(appearance.staff, appearance.customThemes),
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
  const root = document.documentElement;
  const cache = buildCache(appearance, root.classList.contains("dark"));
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
var r=document.documentElement;
var p=location.pathname||'/';
var home=['/print-station/customer','/customer-forms','/income-affidavit/customer','/income-update','/smart-scan','/tv'];
var staff=['/login','/dashboard','/print-station-admin','/portal-websites','/pdf-editor','/pdf-tool','/passport-size','/photo-studio','/resume-builder','/status-center','/aadhaar-enrollment','/aadhaar-name-check','/affidavit-writer','/application-writer','/document-auto-crop','/service-document-generator','/smart-contacts','/image-to-text','/translator','/converter','/calculator','/cash-counter','/sslc-percentage','/attendance','/tools','/income-affidavit','/customer-forms-staff','/dp-creator','/ai-poster','/pdf-signer'];
function hit(list){for(var i=0;i<list.length;i++){if(p===list[i]||p.indexOf(list[i]+'/')===0)return true}return false}
var surface=p==='/'?'home':(hit(home)?'home':(hit(staff)?'staff':'home'));
r.dataset.surface=surface;
/* Fresh profile (no cache yet): default intensity per surface —
   homepage Full, staff Soft. Cached/saved choice below overrides. */
r.dataset.animIntensity=surface==='home'?'${DEFAULT_APPEARANCE.home.animation}':'${DEFAULT_APPEARANCE.staff.animation}';
var raw=localStorage.getItem('${APPEARANCE_CACHE_KEY}');if(!raw)return;
var c=JSON.parse(raw);if(!c||c.v!==1||!c.vars)return;
for(var k in c.vars){r.style.setProperty(k,c.vars[k])}
r.dataset.homeTheme=c.homeTemplate;r.dataset.staffTheme=c.staffTemplate;
r.dataset.homeDark=c.homeDark?'true':'false';r.dataset.staffDark=c.staffDark?'true':'false';
r.dataset.animStyle=surface==='home'?c.homeAnimStyle:c.staffAnimStyle;
r.dataset.animIntensity=surface==='home'?c.homeAnim:c.staffAnim;
}catch(e){}})();`;
