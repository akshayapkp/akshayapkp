"use client";

/**
 * Appearance Theme Studio (Settings > Appearance).
 *
 * - "My Themes" builder: the admin creates his own named colour themes
 *   (colours + animation style), saved to a library inside the same
 *   homepageSettings record. Saving a theme to the library is permanent
 *   immediately (its own save, labelled as such); applying it to the
 *   homepage / staff side still needs card click + Save Settings, and
 *   Discard preview never deletes a saved library theme.
 * - One section per surface: Customer Homepage / Staff Dashboard.
 *   Built-in templates, My Themes cards and a Quick Custom Colours slot
 *   are all selectable the same way: click = instant preview, nothing
 *   permanent until Save Settings is pressed.
 */

import { useState } from "react";
import {
  Check,
  Copy,
  Heart,
  Home,
  LayoutDashboard,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  ANIMATION_STYLES,
  APPEARANCE_TEMPLATES,
  DEFAULT_APPEARANCE,
  HEX_COLOUR,
  HOME_DEFAULT_TEMPLATE,
  STAFF_DEFAULT_TEMPLATE,
  animationStyleName,
  customThemeTemplateId,
  darkenForWhiteText,
  isDarkColour,
  isTooLightForWhiteText,
  paletteFromColours,
  resolvePalette,
  type AnimationIntensity,
  type AnimationStyle,
  type AppearanceSettings,
  type AppearanceTemplate,
  type CustomTheme,
  type SurfaceSelection,
  type ThemePalette,
} from "@/lib/appearance-themes";
import styles from "./appearance-studio.module.css";

const ANIMATION_OPTIONS: { value: AnimationIntensity; label: string; malayalam: string }[] = [
  { value: "off", label: "Off", malayalam: "ഇല്ല" },
  { value: "soft", label: "Soft", malayalam: "മൃദുവായി" },
  { value: "full", label: "Full", malayalam: "നന്നായി" },
];

function safeColour(value: string, fallback: string): string {
  return HEX_COLOUR.test(value) ? value : fallback;
}


/** Original sunrise-over-hills motif for the Planner Cream preview card. */
function HillsMotif({ palette }: { palette: ThemePalette }) {
  return (
    <svg viewBox="0 0 200 44" width="100%" height="34" aria-hidden="true" style={{ display: "block", borderRadius: 10 }}>
      <rect width="200" height="44" fill={palette.surface} />
      <circle cx="158" cy="14" r="8" fill={palette.gold} />
      <path d="M0 44 L0 30 Q40 12 78 26 T200 24 L200 44 Z" fill={palette.primary} opacity="0.45" />
      <path d="M0 44 L0 36 Q55 20 105 32 T200 32 L200 44 Z" fill={palette.primary} opacity="0.75" />
      <path d="M0 44 L0 41 Q70 30 130 38 T200 39 L200 44 Z" fill={palette.accent} opacity="0.55" />
    </svg>
  );
}

/** Glass Blue preview motif: soft blue blobs behind translucent glass cards. */
function GlassMotif({ palette }: { palette: ThemePalette }) {
  return (
    <svg viewBox="0 0 200 44" width="100%" height="34" aria-hidden="true" style={{ display: "block", borderRadius: 10 }}>
      <rect width="200" height="44" fill={palette.surface} />
      <circle cx="168" cy="2" r="26" fill={palette.gold} opacity="0.55" />
      <circle cx="18" cy="44" r="24" fill={palette.primary} opacity="0.4" />
      <circle cx="104" cy="48" r="18" fill={palette.accent} opacity="0.35" />
      {[14, 76, 138].map((x) => (
        <g key={x}>
          <rect x={x} y="10" width="48" height="26" rx="7" fill="#ffffff" opacity="0.62" stroke="#ffffff" strokeOpacity="0.9" />
          <circle cx={x + 11} cy="19" r="4" fill={palette.primary} />
          <rect x={x + 8} y="27" width="30" height="3.5" rx="1.75" fill={palette.ink} opacity="0.55" />
        </g>
      ))}
    </svg>
  );
}

function HomeMock({ palette }: { palette: ThemePalette }) {
  return (
    <div className={styles.mock} style={{ background: palette.background }}>
      <div className={styles.mockBar} style={{ background: palette.card, borderColor: palette.border }}>
        <span className={styles.mockLogo} style={{ background: `linear-gradient(135deg, ${palette.primary}, ${palette.accent})` }} />
        <span className={styles.mockLine} style={{ background: palette.ink, width: "34%" }} />
        <span className={styles.mockSpacer} />
        <span className={styles.mockLine} style={{ background: palette.muted, width: "14%" }} />
        <span className={styles.mockPill} style={{ background: palette.primary }} />
      </div>
      <div className={styles.mockHero}>
        <span className={styles.mockChip} style={{ background: palette.surface, color: palette.primary, borderColor: palette.border }}>
          <Sparkles size={9} /> AKSHAYA
        </span>
        <span className={styles.mockTitle} style={{ background: palette.ink, width: "72%" }} />
        <span className={styles.mockTitle} style={{ background: palette.primary, width: "52%" }} />
        <span className={styles.mockLine} style={{ background: palette.muted, width: "64%" }} />
        <div className={styles.mockButtons}>
          <span className={styles.mockButton} style={{ background: `linear-gradient(100deg, ${palette.primary}, ${palette.deep})` }} />
          <span className={styles.mockButtonGhost} style={{ borderColor: palette.border, background: palette.card }} />
        </div>
      </div>
      {palette.motif === "planner-hills" && <HillsMotif palette={palette} />}
      {palette.motif === "glass-blobs" && <GlassMotif palette={palette} />}
      <div className={styles.mockCards}>
        {[0, 1, 2].map((i) => (
          <span key={i} className={styles.mockCard} style={{ background: palette.card, borderColor: palette.border }}>
            <span className={styles.mockDot} style={{ background: i === 1 ? palette.accent : palette.primary }} />
            <span className={styles.mockLine} style={{ background: palette.ink, width: "80%" }} />
            <span className={styles.mockLine} style={{ background: palette.muted, width: "60%" }} />
          </span>
        ))}
      </div>
    </div>
  );
}

function StaffMock({ palette }: { palette: ThemePalette }) {
  return (
    <div className={styles.mockStaff} style={{ background: palette.background }}>
      <div
        className={styles.mockSidebar}
        style={{
          background:
            palette.sidebar ??
            `linear-gradient(180deg, ${palette.deep}, ${palette.primary} 130%)`,
        }}
      >
        <span className={styles.mockLogo} style={{ background: `linear-gradient(135deg, ${palette.accent}, ${palette.gold})` }} />
        {[0, 1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={styles.mockSideItem}
            style={{
              background: i === 0
                ? `linear-gradient(100deg, ${palette.primary}, ${palette.accent})`
                : palette.sidebarInk
                  ? `color-mix(in srgb, ${palette.sidebarInk} 16%, transparent)`
                  : "rgba(255,255,255,0.16)",
              width: i === 0 ? "92%" : `${70 - i * 6}%`,
            }}
          />
        ))}
      </div>
      <div className={styles.mockMain}>
        <div className={styles.mockBar} style={{ background: palette.card, borderColor: palette.border }}>
          <span className={styles.mockLine} style={{ background: palette.ink, width: "38%" }} />
          <span className={styles.mockSpacer} />
          <span className={styles.mockDot} style={{ background: palette.gold }} />
          <span className={styles.mockPill} style={{ background: `linear-gradient(100deg, ${palette.primary}, ${palette.accent})` }} />
        </div>
        <div
          className={styles.mockBanner}
          style={{ background: `linear-gradient(92deg, ${palette.deep}, ${palette.primary} 55%, ${palette.accent})` }}
        >
          <span className={styles.mockLineLight} style={{ width: "46%" }} />
          <span className={styles.mockLineLight} style={{ width: "30%", opacity: 0.65 }} />
        </div>
        {palette.motif === "planner-hills" && <HillsMotif palette={palette} />}
        {palette.motif === "glass-blobs" && <GlassMotif palette={palette} />}
        <div className={styles.mockCards}>
          {[0, 1, 2].map((i) => (
            <span key={i} className={styles.mockCard} style={{ background: palette.card, borderColor: palette.border }}>
              <span className={styles.mockDot} style={{ background: [palette.primary, palette.accent, palette.gold][i] }} />
              <span className={styles.mockLine} style={{ background: palette.ink, width: "75%" }} />
              <span className={styles.mockLine} style={{ background: palette.muted, width: "55%" }} />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* My Themes builder                                                   */
/* ------------------------------------------------------------------ */

interface ThemeDraft {
  /** Existing library id when editing; undefined for a new theme. */
  id?: string;
  name: string;
  primary: string;
  accent: string;
  background: string;
  deep: string;
  manualDeep: boolean;
  animationStyle: AnimationStyle;
  startFrom: string;
}

function draftFromColours(
  colours: { primary: string; accent: string; background: string; deep?: string },
  animationStyle: AnimationStyle,
  startFrom: string,
  name = "",
  id?: string,
  manualDeep = false,
): ThemeDraft {
  return {
    id,
    name,
    primary: colours.primary,
    accent: colours.accent,
    background: colours.background,
    deep: colours.deep && HEX_COLOUR.test(colours.deep)
      ? colours.deep
      : darkenForWhiteText(colours.primary),
    // Only an existing library theme with a saved deep colour starts in
    // manual mode; starting from a template keeps deep auto-derived so it
    // follows the primary colour as the admin changes it.
    manualDeep,
    animationStyle,
    startFrom,
  };
}

function uniqueCopyName(name: string, themes: CustomTheme[]): string {
  const base = `${name} Copy`;
  if (!themes.some((t) => t.name.toLowerCase() === base.toLowerCase())) return base;
  for (let i = 2; i < 50; i += 1) {
    const candidate = `${base} ${i}`;
    if (!themes.some((t) => t.name.toLowerCase() === candidate.toLowerCase())) return candidate;
  }
  return base;
}

function newThemeId(name: string, themes: CustomTheme[]): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
  const base = slug || "my-theme";
  let id = `${base}-${Date.now().toString(36)}`;
  while (themes.some((t) => t.id === id)) id = `${base}-${Date.now().toString(36)}x`;
  return id;
}

export interface LibrarySaveResult {
  ok: boolean;
  message: string;
}

interface StudioProps {
  appearance: AppearanceSettings;
  onSelectionChange: (surface: "home" | "staff", selection: SurfaceSelection) => void;
  /**
   * Save the My Themes library permanently right away (separate from the
   * preview + Save Settings flow for applying a theme).
   */
  onSaveCustomThemes: (next: CustomTheme[]) => Promise<LibrarySaveResult>;
}

export default function AppearanceStudio({ appearance, onSelectionChange, onSaveCustomThemes }: StudioProps) {
  const customThemes = appearance.customThemes ?? [];
  const [draft, setDraft] = useState<ThemeDraft | null>(null);
  const [draftError, setDraftError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingTheme, setSavingTheme] = useState(false);

  function openCreate() {
    const base = APPEARANCE_TEMPLATES.find((t) => t.id === "royal-violet") ?? APPEARANCE_TEMPLATES[0];
    setDraft(draftFromColours(base.palette, base.animationStyle, base.id));
    setDraftError("");
    setNotice("");
  }

  function openEdit(theme: CustomTheme) {
    setDraft(draftFromColours(theme, theme.animationStyle, "", theme.name, theme.id, Boolean(theme.deep)));
    setDraftError("");
    setNotice("");
  }

  function openDuplicate(theme: CustomTheme) {
    setDraft(
      draftFromColours(theme, theme.animationStyle, "", uniqueCopyName(theme.name, customThemes), undefined, Boolean(theme.deep)),
    );
    setDraftError("");
    setNotice("");
  }

  function applyStartFrom(startFrom: string) {
    if (!draft) return;
    const builtIn = APPEARANCE_TEMPLATES.find((t) => t.id === startFrom);
    if (builtIn) {
      setDraft({ ...draftFromColours(builtIn.palette, builtIn.animationStyle, startFrom, draft.name, draft.id) });
      return;
    }
    const mine = customThemes.find((t) => t.id === startFrom.replace(/^mine:/, ""));
    if (mine) {
      setDraft({ ...draftFromColours(mine, mine.animationStyle, startFrom, draft.name, draft.id) });
    }
  }

  async function saveDraft() {
    if (!draft || savingTheme) return;
    const name = draft.name.trim();
    if (!name) {
      setDraftError("Theme-ന് ഒരു പേര് നൽകുക — please give your theme a name.");
      return;
    }
    const duplicate = customThemes.some(
      (t) => t.id !== draft.id && t.name.toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) {
      setDraftError(`"${name}" എന്ന പേരിൽ ഒരു theme ഇതിനകം ഉണ്ട് — that name is already used. വേറെ പേര് നൽകുക.`);
      return;
    }
    const colours: [string, string][] = [
      ["Primary", draft.primary],
      ["Accent", draft.accent],
      ["Background", draft.background],
    ];
    if (draft.manualDeep) colours.push(["Deep", draft.deep]);
    const invalid = colours.find(([, value]) => !HEX_COLOUR.test(value.trim()));
    if (invalid) {
      setDraftError(`${invalid[0]} colour ശരിയല്ല — valid hex colour നൽകുക (ഉദാ: #7c3aed).`);
      return;
    }
    const theme: CustomTheme = {
      id: draft.id ?? newThemeId(name, customThemes),
      name,
      primary: draft.primary.trim().toLowerCase(),
      accent: draft.accent.trim().toLowerCase(),
      background: draft.background.trim().toLowerCase(),
      animationStyle: draft.animationStyle,
    };
    if (draft.manualDeep) theme.deep = draft.deep.trim().toLowerCase();
    const next = draft.id
      ? customThemes.map((t) => (t.id === draft.id ? theme : t))
      : [...customThemes, theme];
    setSavingTheme(true);
    setDraftError("");
    try {
      const result = await onSaveCustomThemes(next);
      if (result.ok) {
        setDraft(null);
        setNotice(result.message);
      } else {
        setDraftError(result.message);
      }
    } finally {
      setSavingTheme(false);
    }
  }

  async function deleteTheme(theme: CustomTheme) {
    const result = await onSaveCustomThemes(customThemes.filter((t) => t.id !== theme.id));
    setNotice(result.message);
    if (draft?.id === theme.id) setDraft(null);
  }

  const draftPalette = draft
    ? paletteFromColours({
        primary: safeColour(draft.primary, "#6d28d9"),
        accent: safeColour(draft.accent, "#c026d3"),
        background: safeColour(draft.background, "#f7f3ff"),
        deep: draft.manualDeep ? safeColour(draft.deep, "#2a1458") : undefined,
      })
    : null;

  const lightWarnings = draft
    ? ([
        ["primary", "Primary", draft.primary],
        ["accent", "Accent", draft.accent],
      ] as const).filter(([, , value]) => isTooLightForWhiteText(value.trim()))
    : [];

  return (
    <div>
      {/* ---- My Themes library + builder ---- */}
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <div className={styles.sectionIcon}>
            <Heart size={20} />
          </div>
          <div className={styles.sectionTitles}>
            <h3>My Themes <span className={styles.cardMalayalam}>എന്റെ തീമുകൾ</span></h3>
            <p>
              സ്വന്തം colour theme ഉണ്ടാക്കി പേര് കൊടുത്ത് save ചെയ്യാം. Theme save ചെയ്താൽ
              My Themes-ൽ <b>permanent</b> ആകും — പിന്നെ താഴെ Homepage / Staff section-ൽ
              അതിന്റെ card click ചെയ്ത് <b>Save Settings</b> അമർത്തിയാൽ apply ആകും.
              {customThemes.length > 0 && ` ഇപ്പോൾ ${customThemes.length} theme(s) ഉണ്ട്.`}
            </p>
          </div>
          {!draft && (
            <button type="button" className={styles.createButton} onClick={openCreate}>
              <Plus size={15} /> Create My Theme
            </button>
          )}
        </div>

        {notice && !draft && <div className={styles.notice}>{notice}</div>}

        {draft && draftPalette && (
          <div className={styles.builder}>
            <div className={styles.builderHead}>
              <h4>{draft.id ? "Edit Theme — theme തിരുത്തൂ" : "Create My Theme — പുതിയ theme ഉണ്ടാക്കൂ"}</h4>
              <button
                type="button"
                className={styles.iconButton}
                onClick={() => setDraft(null)}
                aria-label="Close builder"
              >
                <X size={16} />
              </button>
            </div>

            <div className={styles.builderGrid}>
              <div className={styles.builderFields}>
                <label className={styles.field}>
                  <span>Theme Name <small>തീമിന്റെ പേര്</small></span>
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    placeholder="ഉദാ: എന്റെ Festival Theme"
                    className={styles.textInput}
                    maxLength={60}
                  />
                </label>

                <label className={styles.field}>
                  <span>Start From <small>ഒരു template-ൽ നിന്ന് തുടങ്ങാം</small></span>
                  <select
                    value={draft.startFrom}
                    onChange={(e) => applyStartFrom(e.target.value)}
                    className={styles.textInput}
                  >
                    <option value="">— തിരഞ്ഞെടുക്കുക —</option>
                    {APPEARANCE_TEMPLATES.map((t) => (
                      <option key={t.id} value={t.id}>{t.name} ({t.malayalam})</option>
                    ))}
                    {customThemes
                      .filter((t) => t.id !== draft.id)
                      .map((t) => (
                        <option key={t.id} value={`mine:${t.id}`}>My Theme: {t.name}</option>
                      ))}
                  </select>
                </label>

                <div className={styles.builderPickers}>
                  {(
                    [
                      ["primary", "Primary", "പ്രധാന നിറം"],
                      ["accent", "Accent", "രണ്ടാം നിറം"],
                      ["background", "Background", "പശ്ചാത്തലം"],
                    ] as const
                  ).map(([key, label, malayalam]) => (
                    <label key={key} className={styles.picker}>
                      <span>{label} <small>{malayalam}</small></span>
                      <span className={styles.pickerRow}>
                        <input
                          type="color"
                          value={safeColour(draft[key], "#6d28d9")}
                          onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                        />
                        <input
                          value={draft[key]}
                          onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                          className={styles.hexInput}
                          spellCheck={false}
                        />
                      </span>
                    </label>
                  ))}
                </div>

                <div className={styles.deepRow}>
                  <label className={styles.deepToggle}>
                    <input
                      type="checkbox"
                      checked={draft.manualDeep}
                      onChange={(e) => setDraft({ ...draft, manualDeep: e.target.checked })}
                    />
                    Deep colour സ്വയം തിരഞ്ഞെടുക്കുക
                    <small> (ഇല്ലെങ്കിൽ Primary-ൽ നിന്ന് automatic ആയി ഉണ്ടാക്കും)</small>
                  </label>
                  {draft.manualDeep && (
                    <label className={styles.picker}>
                      <span>Deep <small>ഇരുണ്ട നിറം</small></span>
                      <span className={styles.pickerRow}>
                        <input
                          type="color"
                          value={safeColour(draft.deep, "#2a1458")}
                          onChange={(e) => setDraft({ ...draft, deep: e.target.value })}
                        />
                        <input
                          value={draft.deep}
                          onChange={(e) => setDraft({ ...draft, deep: e.target.value })}
                          className={styles.hexInput}
                          spellCheck={false}
                        />
                      </span>
                    </label>
                  )}
                </div>

                <div className={styles.field}>
                  <span>Animation Style <small>പശ്ചാത്തല animation</small></span>
                  <div className={styles.animStyleGrid} role="group" aria-label="Animation style">
                    {ANIMATION_STYLES.map((style) => (
                      <button
                        key={style.value}
                        type="button"
                        onClick={() => setDraft({ ...draft, animationStyle: style.value })}
                        className={draft.animationStyle === style.value ? styles.animStyleActive : ""}
                        aria-pressed={draft.animationStyle === style.value}
                      >
                        <Sparkles size={12} /> {style.label} <small>{style.malayalam}</small>
                      </button>
                    ))}
                  </div>
                </div>

                {lightWarnings.map(([key, label, value]) => (
                  <div key={key} className={styles.warning}>
                    <TriangleAlert size={15} />
                    <span>
                      {label} നിറം വളരെ light ആണ് — വെള്ള അക്ഷരം button-ൽ വായിക്കാൻ ബുദ്ധിമുട്ടാകും.
                      ({label} is too light for white button text.)
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, [key]: darkenForWhiteText(value.trim()) })}
                    >
                      കുറച്ച് dark ആക്കൂ
                    </button>
                  </div>
                ))}

                {isDarkColour(safeColour(draft.background, "#ffffff")) && (
                  <div className={styles.infoNote}>
                    Background dark ആണ് — ഈ theme dark look-ൽ ആയിരിക്കും (Midnight Gold പോലെ).
                  </div>
                )}

                {draftError && <div className={styles.errorNote}>{draftError}</div>}

                <div className={styles.builderActions}>
                  <button
                    type="button"
                    className={styles.saveThemeButton}
                    onClick={saveDraft}
                    disabled={savingTheme}
                  >
                    <Check size={15} /> {savingTheme ? "Saving..." : "Save Theme — My Themes-ൽ save ചെയ്യൂ"}
                  </button>
                  <button type="button" className={styles.resetButton} onClick={() => setDraft(null)}>
                    Cancel
                  </button>
                </div>
                <p className={styles.builderHelp}>
                  Save Theme അമർത്തിയാൽ theme My Themes-ൽ permanent ആയി save ആകും.
                  Apply ചെയ്യാൻ താഴെയുള്ള section-ൽ card click ചെയ്ത് Save Settings അമർത്തുക.
                </p>
              </div>

              <div className={styles.builderPreviews}>
                <div>
                  <div className={styles.previewLabel}>Customer Homepage preview</div>
                  <HomeMock palette={draftPalette} />
                </div>
                <div>
                  <div className={styles.previewLabel}>Staff Dashboard preview</div>
                  <StaffMock palette={draftPalette} />
                </div>
                <div className={styles.previewName}>
                  {draft.name.trim() || "എന്റെ Theme"} · {animationStyleName(draft.animationStyle)}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      <AppearanceStudioSection
        surface="home"
        value={appearance.home}
        defaultTemplate={HOME_DEFAULT_TEMPLATE}
        customThemes={customThemes}
        onChange={(selection) => onSelectionChange("home", selection)}
        onEditTheme={openEdit}
        onDuplicateTheme={openDuplicate}
        onDeleteTheme={deleteTheme}
      />
      <AppearanceStudioSection
        surface="staff"
        value={appearance.staff}
        defaultTemplate={STAFF_DEFAULT_TEMPLATE}
        customThemes={customThemes}
        onChange={(selection) => onSelectionChange("staff", selection)}
        onEditTheme={openEdit}
        onDuplicateTheme={openDuplicate}
        onDeleteTheme={deleteTheme}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* One surface section (homepage / staff)                              */
/* ------------------------------------------------------------------ */

interface SectionProps {
  surface: "home" | "staff";
  value: SurfaceSelection;
  defaultTemplate: string;
  customThemes: CustomTheme[];
  onChange: (next: SurfaceSelection) => void;
  onEditTheme: (theme: CustomTheme) => void;
  onDuplicateTheme: (theme: CustomTheme) => void;
  onDeleteTheme: (theme: CustomTheme) => void;
}

function AppearanceStudioSection({
  surface,
  value,
  defaultTemplate,
  customThemes,
  onChange,
  onEditTheme,
  onDuplicateTheme,
  onDeleteTheme,
}: SectionProps) {
  const isHome = surface === "home";
  const selectedPalette = resolvePalette(value, customThemes);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function pickTemplate(template: AppearanceTemplate) {
    // Keep the accent variant only when re-picking the same template.
    const { accentVariant, ...rest } = value;
    onChange({
      ...rest,
      template: template.id,
      ...(value.template === template.id && accentVariant ? { accentVariant } : {}),
    });
  }

  function pickCustomTheme(theme: CustomTheme) {
    const { accentVariant: _dropped, ...rest } = value;
    onChange({ ...rest, template: customThemeTemplateId(theme.id) });
  }

  function pickCustom() {
    onChange({
      ...value,
      template: "custom",
      custom: value.custom ?? {
        primary: selectedPalette.primary.startsWith("#") ? selectedPalette.primary : "#0b4fd6",
        accent: selectedPalette.accent.startsWith("#") ? selectedPalette.accent : "#06b6d4",
        background: selectedPalette.background.startsWith("#") ? selectedPalette.background : "#f7faff",
      },
    });
  }

  function updateCustom(key: "primary" | "accent" | "background", colour: string) {
    onChange({
      ...value,
      template: "custom",
      custom: {
        primary: value.custom?.primary ?? "#0b4fd6",
        accent: value.custom?.accent ?? "#06b6d4",
        background: value.custom?.background ?? "#f7faff",
        [key]: colour,
      },
    });
  }

  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <div className={styles.sectionIcon}>
          {isHome ? <Home size={20} /> : <LayoutDashboard size={20} />}
        </div>
        <div className={styles.sectionTitles}>
          <h3>{isHome ? "Customer Homepage Theme" : "Staff Dashboard Theme"}</h3>
          <p>
            {isHome
              ? "Customer-മാർ കാണുന്ന homepage-ന്റെ നിറവും animation-ഉം. Card click ചെയ്താൽ preview കാണാം, Save ചെയ്താൽ എല്ലാവർക്കും മാറും."
              : "Dashboard, Login page, എല്ലാ staff tools-ഉം ഒരുമിച്ച് മാറും. Card click ചെയ്താൽ ഈ screen-ൽ തന്നെ live preview കാണാം."}
          </p>
        </div>
        <button
          type="button"
          className={styles.resetButton}
          onClick={() => onChange({ template: defaultTemplate, animation: DEFAULT_APPEARANCE[surface].animation })}
          title="Default theme-ലേക്ക് മടങ്ങുക"
        >
          <RotateCcw size={14} /> Reset
        </button>
      </div>

      <div className={styles.grid}>
        {APPEARANCE_TEMPLATES.map((template) => {
          const selected = value.template === template.id;
          // Selected card previews the chosen accent variant live.
          const p = selected ? selectedPalette : template.palette;
          return (
            <button
              key={template.id}
              type="button"
              onClick={() => pickTemplate(template)}
              className={`${styles.card} ${selected ? styles.cardSelected : ""}`}
              style={selected ? { borderColor: p.primary, boxShadow: `0 14px 34px color-mix(in srgb, ${p.primary} 28%, transparent)` } : undefined}
              aria-pressed={selected}
            >
              {isHome ? <HomeMock palette={p} /> : <StaffMock palette={p} />}
              <span className={styles.cardBody}>
                <span className={styles.cardNameRow}>
                  <span className={styles.cardName}>{template.name}</span>
                  <span className={styles.cardMalayalam}>{template.malayalam}</span>
                  {selected && (
                    <span className={styles.tick} style={{ background: `linear-gradient(135deg, ${p.primary}, ${p.accent})` }}>
                      <Check size={13} strokeWidth={3.5} />
                    </span>
                  )}
                </span>
                <span className={styles.cardDesc}>{template.description}</span>
                <span className={styles.cardMeta}>
                  <span className={styles.dots}>
                    {[p.primary, p.accent, p.deep, p.gold].map((c, i) => (
                      <span key={i} className={styles.dot} style={{ background: c }} />
                    ))}
                  </span>
                  <span className={styles.animChip} style={{ background: p.surface, color: p.primary }}>
                    <Sparkles size={11} /> {template.animationName}
                  </span>
                  {template.id === defaultTemplate && <span className={styles.defaultChip}>Default</span>}
                </span>
              </span>
            </button>
          );
        })}

        {/* My Themes library cards */}
        {customThemes.map((theme) => {
          const templateId = customThemeTemplateId(theme.id);
          const selected = value.template === templateId;
          const p = paletteFromColours(theme);
          const confirming = confirmDeleteId === theme.id;
          return (
            <div
              key={theme.id}
              className={`${styles.card} ${styles.myThemeCard} ${selected ? styles.cardSelected : ""}`}
              style={selected ? { borderColor: p.primary, boxShadow: `0 14px 34px color-mix(in srgb, ${p.primary} 28%, transparent)` } : undefined}
            >
              <button
                type="button"
                onClick={() => pickCustomTheme(theme)}
                className={styles.cardSelect}
                aria-pressed={selected}
              >
                {isHome ? <HomeMock palette={p} /> : <StaffMock palette={p} />}
                <span className={styles.cardBody}>
                  <span className={styles.cardNameRow}>
                    <span className={styles.cardName}>{theme.name}</span>
                    {selected && (
                      <span className={styles.tick} style={{ background: `linear-gradient(135deg, ${p.primary}, ${p.accent})` }}>
                        <Check size={13} strokeWidth={3.5} />
                      </span>
                    )}
                  </span>
                  <span className={styles.cardDesc}>
                    <Heart size={12} /> നിങ്ങൾ ഉണ്ടാക്കിയ theme.
                  </span>
                  <span className={styles.cardMeta}>
                    <span className={styles.dots}>
                      {[theme.primary, theme.accent, theme.background].map((c, i) => (
                        <span key={i} className={styles.dot} style={{ background: c }} />
                      ))}
                    </span>
                    <span className={styles.animChip} style={{ background: p.surface, color: p.primary }}>
                      <Sparkles size={11} /> {animationStyleName(theme.animationStyle)}
                    </span>
                    <span className={styles.myThemeChip}>My Theme</span>
                  </span>
                </span>
              </button>
              {confirming ? (
                <div className={styles.cardActions}>
                  <span className={styles.confirmText}>Delete ചെയ്യണോ?</span>
                  <button
                    type="button"
                    className={styles.dangerButton}
                    onClick={() => {
                      setConfirmDeleteId(null);
                      onDeleteTheme(theme);
                    }}
                  >
                    അതെ, Delete
                  </button>
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() => setConfirmDeleteId(null)}
                  >
                    വേണ്ട
                  </button>
                </div>
              ) : (
                <div className={styles.cardActions}>
                  <button type="button" className={styles.smallButton} onClick={() => onEditTheme(theme)}>
                    <Pencil size={12} /> Edit
                  </button>
                  <button type="button" className={styles.smallButton} onClick={() => onDuplicateTheme(theme)}>
                    <Copy size={12} /> Duplicate
                  </button>
                  <button
                    type="button"
                    className={`${styles.smallButton} ${styles.smallDanger}`}
                    onClick={() => setConfirmDeleteId(theme.id)}
                  >
                    <Trash2 size={12} /> Delete
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {/* Quick custom colours card (one-off, not saved to My Themes) */}
        <button
          type="button"
          onClick={pickCustom}
          className={`${styles.card} ${value.template === "custom" ? styles.cardSelected : ""}`}
          style={value.template === "custom" ? { borderColor: selectedPalette.primary } : undefined}
          aria-pressed={value.template === "custom"}
        >
          {isHome ? <HomeMock palette={selectedPalette} /> : <StaffMock palette={selectedPalette} />}
          <span className={styles.cardBody}>
            <span className={styles.cardNameRow}>
              <span className={styles.cardName}>Quick Custom Colours</span>
              <span className={styles.cardMalayalam}>പെട്ടെന്ന് നിറം മാറ്റാം</span>
              {value.template === "custom" && (
                <span className={styles.tick} style={{ background: selectedPalette.primary }}>
                  <Check size={13} strokeWidth={3.5} />
                </span>
              )}
            </span>
            <span className={styles.cardDesc}>
              <Palette size={12} /> പേര് കൊടുക്കാതെ ഈ section-ന് മാത്രം നിറം തിരഞ്ഞെടുക്കാം. പേരോടെ save ചെയ്യാൻ മുകളിലെ My Themes ഉപയോഗിക്കൂ.
            </span>
            <span className={styles.cardMeta}>
              <span className={styles.dots}>
                {[selectedPalette.primary, selectedPalette.accent, selectedPalette.background].map((c, i) => (
                  <span key={i} className={styles.dot} style={{ background: c }} />
                ))}
              </span>
              <span className={styles.animChip}><Sparkles size={11} /> Aurora Flow</span>
            </span>
          </span>
        </button>
      </div>

      {(() => {
        const selectedTemplate = APPEARANCE_TEMPLATES.find((t) => t.id === value.template);
        if (!selectedTemplate?.accentVariants?.length) return null;
        const activeVariant =
          value.accentVariant ?? selectedTemplate.accentVariants[0].id;
        return (
          <div className={styles.controlsRow}>
            <div>
              <div className={styles.controlsLabel}>
                Accent Colour <span className={styles.cardMalayalam}>രണ്ടാം നിറം</span>
              </div>
              <div className={styles.controlsHelp}>
                {selectedTemplate.name}-ന്റെ accent നിറം തിരഞ്ഞെടുക്കാം — base നിറം മാറില്ല.
              </div>
            </div>
            <div className={styles.segmented} role="group" aria-label="Accent colour">
              {selectedTemplate.accentVariants.map((variant) => (
                <button
                  key={variant.id}
                  type="button"
                  onClick={() => onChange({ ...value, accentVariant: variant.id })}
                  className={activeVariant === variant.id ? styles.segmentActive : ""}
                  aria-pressed={activeVariant === variant.id}
                >
                  <span
                    className={styles.dot}
                    style={{ background: variant.accent, display: "inline-block", verticalAlign: "-2px", marginRight: 6 }}
                  />
                  {variant.name} <small>{variant.malayalam}</small>
                </button>
              ))}
            </div>
          </div>
        );
      })()}

      {value.template === "custom" && (
        <div className={styles.customPickers}>
          {(
            [
              ["primary", "Primary", "പ്രധാന നിറം"],
              ["accent", "Accent", "രണ്ടാം നിറം"],
              ["background", "Background", "പശ്ചാത്തലം"],
            ] as const
          ).map(([key, label, malayalam]) => (
            <label key={key} className={styles.picker}>
              <span>{label} <small>{malayalam}</small></span>
              <span className={styles.pickerRow}>
                <input
                  type="color"
                  value={safeColour(value.custom?.[key] ?? "#0b4fd6", "#0b4fd6")}
                  onChange={(e) => updateCustom(key, e.target.value)}
                />
                <input
                  value={value.custom?.[key] ?? ""}
                  onChange={(e) => updateCustom(key, e.target.value)}
                  className={styles.hexInput}
                  spellCheck={false}
                />
              </span>
            </label>
          ))}
        </div>
      )}

      <div className={styles.controlsRow}>
        <div>
          <div className={styles.controlsLabel}>Animation</div>
          <div className={styles.controlsHelp}>
            {isHome ? "Homepage-ലെ പശ്ചാത്തല animation-ന്റെ ശക്തി." : "Staff screen-കളിലെ പശ്ചാത്തല animation-ന്റെ ശക്തി."}
          </div>
        </div>
        <div className={styles.segmented} role="group" aria-label="Animation intensity">
          {ANIMATION_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => onChange({ ...value, animation: option.value })}
              className={value.animation === option.value ? styles.segmentActive : ""}
              aria-pressed={value.animation === option.value}
            >
              {option.label} <small>{option.malayalam}</small>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
