"use client";

/**
 * Appearance Theme Studio section (Settings > Appearance).
 * One section per surface: Customer Homepage / Staff Dashboard.
 * Clicking a template card previews instantly (staff side recolours the
 * current screen live; homepage shows in the mock preview) — nothing is
 * permanent until Save Settings is pressed.
 */

import { Check, Home, LayoutDashboard, Palette, RotateCcw, Sparkles } from "lucide-react";
import {
  APPEARANCE_TEMPLATES,
  resolvePalette,
  type AnimationIntensity,
  type AppearanceTemplate,
  type SurfaceSelection,
  type ThemePalette,
} from "@/lib/appearance-themes";
import styles from "./appearance-studio.module.css";

const ANIMATION_OPTIONS: { value: AnimationIntensity; label: string; malayalam: string }[] = [
  { value: "off", label: "Off", malayalam: "ഇല്ല" },
  { value: "soft", label: "Soft", malayalam: "മൃദുവായി" },
  { value: "full", label: "Full", malayalam: "നന്നായി" },
];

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
        style={{ background: `linear-gradient(180deg, ${palette.deep}, ${palette.primary} 130%)` }}
      >
        <span className={styles.mockLogo} style={{ background: `linear-gradient(135deg, ${palette.accent}, ${palette.gold})` }} />
        {[0, 1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={styles.mockSideItem}
            style={{
              background: i === 0
                ? `linear-gradient(100deg, ${palette.primary}, ${palette.accent})`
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

interface SectionProps {
  surface: "home" | "staff";
  value: SurfaceSelection;
  defaultTemplate: string;
  onChange: (next: SurfaceSelection) => void;
}

export default function AppearanceStudioSection({ surface, value, defaultTemplate, onChange }: SectionProps) {
  const isHome = surface === "home";
  const selectedPalette = resolvePalette(value);

  function pickTemplate(template: AppearanceTemplate) {
    onChange({ ...value, template: template.id });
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
          onClick={() => onChange({ template: defaultTemplate, animation: "soft" })}
          title="Default theme-ലേക്ക് മടങ്ങുക"
        >
          <RotateCcw size={14} /> Reset
        </button>
      </div>

      <div className={styles.grid}>
        {APPEARANCE_TEMPLATES.map((template) => {
          const selected = value.template === template.id;
          const p = template.palette;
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
                    {[p.primary, p.accent, p.deep, p.gold].map((c) => (
                      <span key={c} className={styles.dot} style={{ background: c }} />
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

        {/* Custom colours card */}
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
              <span className={styles.cardName}>Custom Colours</span>
              <span className={styles.cardMalayalam}>സ്വന്തം നിറങ്ങൾ</span>
              {value.template === "custom" && (
                <span className={styles.tick} style={{ background: selectedPalette.primary }}>
                  <Check size={13} strokeWidth={3.5} />
                </span>
              )}
            </span>
            <span className={styles.cardDesc}>
              <Palette size={12} /> Primary, accent, background നിറങ്ങൾ സ്വയം തിരഞ്ഞെടുക്കാം.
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
                  value={value.custom?.[key] ?? "#0b4fd6"}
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
