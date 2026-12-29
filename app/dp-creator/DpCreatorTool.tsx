"use client";

/* DP Creator — make the centre's WhatsApp/Facebook profile picture.
   Original templates drawn on canvas (dpTemplates.ts), fully
   in-browser: pick a template, edit only the fields that template
   shows, drag text to reposition, download JPG/PNG 1600x1600,
   copy or share. Staff full-page tool; English UI, Malayalam name
   supported with proper Unicode in the box and in the output. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Circle,
  Copy,
  Download,
  ImageDown,
  Move,
  RotateCcw,
  Share2,
  Square,
} from "lucide-react";
import styles from "./dp-creator.module.css";
import {
  DP_FIELD_LABELS,
  DP_SIZE,
  DP_TEMPLATES,
  defaultDpStyle,
  drawDp,
  type DpField,
  type DpStyle,
  type DpTextRect,
  type DpValues,
} from "./dpTemplates";

const STORAGE_KEY = "dp_creator_settings_v1";

/* Centre contact defaults already used on the site's document
   output (DOCUMENT_CENTER in app/dashboard/tools/
   serviceDocumentOutput.tsx). Homepage Settings contact, when set,
   overrides these on first load; staff edits are remembered. */
const CENTRE_DEFAULTS = {
  address: "Pookiparamb, Malappuram",
  phone: "9447906582",
  email: "",
};

const SWATCHES = [
  "#ffffff",
  "#f6d98a",
  "#facc15",
  "#1f2937",
  "#0b3d91",
  "#065f46",
  "#b91c1c",
  "#7c3aed",
  "#db2777",
  "#0f766e",
];

interface SavedState {
  templateId: string;
  nameLang: "en" | "ml";
  nameEn: string;
  nameMl: string;
  address: string;
  phone: string;
  email: string;
  style: DpStyle;
}

const DEFAULT_STATE: SavedState = {
  templateId: "royal-violet",
  nameLang: "en",
  nameEn: "Pookiparamb",
  nameMl: "പൂക്കിപ്പറമ്പ്",
  address: CENTRE_DEFAULTS.address,
  phone: CENTRE_DEFAULTS.phone,
  email: CENTRE_DEFAULTS.email,
  style: defaultDpStyle("#ffffff"),
};

export default function DpCreatorTool() {
  const [state, setState] = useState<SavedState>(DEFAULT_STATE);
  const [hydrated, setHydrated] = useState(false);
  const [assetsReady, setAssetsReady] = useState(false);
  const [circlePreview, setCirclePreview] = useState(false);
  const [selectedField, setSelectedField] = useState<DpField | null>(null);
  const [toast, setToast] = useState("");
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const logoRef = useRef<HTMLImageElement | null>(null);
  const rectsRef = useRef<DpTextRect[]>([]);
  const dragRef = useRef<{ field: DpField; startX: number; startY: number; orig: { x: number; y: number } } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const touchedRef = useRef(false);

  const template = useMemo(
    () => DP_TEMPLATES.find((t) => t.id === state.templateId) || DP_TEMPLATES[0],
    [state.templateId]
  );

  const values: DpValues = useMemo(
    () => ({
      name: state.nameLang === "ml" ? state.nameMl : state.nameEn,
      address: state.address,
      phone: state.phone,
      email: state.email,
    }),
    [state.nameLang, state.nameMl, state.nameEn, state.address, state.phone, state.email]
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3400);
  }, []);

  /* Load saved edits, centre contact prefill, Malayalam font + logo. */
  useEffect(() => {
    let cancelled = false;
    let hadSaved = false;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<SavedState>;
        hadSaved = true;
        setState((prev) => ({
          ...prev,
          ...parsed,
          style: {
            ...defaultDpStyle(parsed.style?.color || prev.style.color),
            ...(parsed.style || {}),
            scales: { ...defaultDpStyle("#fff").scales, ...(parsed.style?.scales || {}) },
            offsets: { ...defaultDpStyle("#fff").offsets, ...(parsed.style?.offsets || {}) },
          },
        }));
      }
    } catch {
      /* fresh start */
    }
    setHydrated(true);

    if (!hadSaved) {
      fetch("/api/homepage-settings", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((payload) => {
          const contact = payload?.homepageSettings?.contact;
          if (cancelled || !contact || touchedRef.current) return;
          setState((prev) => ({
            ...prev,
            address: contact.address || prev.address,
            phone: contact.mobile || contact.whatsapp || prev.phone,
            email: contact.email || prev.email,
          }));
        })
        .catch(() => {});
    }

    (async () => {
      try {
        const bold = new FontFace("DpMalayalam", "url(/fonts/NotoSansMalayalam-Bold.ttf)", { weight: "700 900" });
        const regular = new FontFace("DpMalayalam", "url(/fonts/NotoSansMalayalam-Regular.ttf)", { weight: "400 600" });
        await Promise.all([bold.load(), regular.load()]);
        document.fonts.add(bold);
        document.fonts.add(regular);
      } catch {
        /* system Malayalam font still renders */
      }
      const img = new Image();
      /* Official Akshaya house logo (transparent PNG) — DP
         artwork never uses the website tick logo. */
      img.src = "/logo.png";
      try {
        await img.decode();
        logoRef.current = img;
      } catch {
        logoRef.current = null;
      }
      if (!cancelled) setAssetsReady(true);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  /* Remember edits. */
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage full/blocked: tool still works */
    }
  }, [state, hydrated]);

  /* Live preview render (immediate, never a blank-white flash:
     the canvas keeps the previous frame until the new one draws). */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    rectsRef.current = drawDp(canvas, template, values, state.style, logoRef.current, {
      guides: true,
      selected: selectedField,
    });
  }, [template, values, state.style, assetsReady, selectedField]);

  /* Gallery thumbnails with the current details. */
  useEffect(() => {
    if (!assetsReady) return;
    const timer = window.setTimeout(() => {
      const next: Record<string, string> = {};
      for (const t of DP_TEMPLATES) {
        const c = document.createElement("canvas");
        c.width = 360;
        c.height = 360;
        // Thumbnails preview each template as it opens: its own
        // readable text colour and default sizes/positions.
        drawDp(c, t, values, defaultDpStyle(t.defaultColor), logoRef.current);
        next[t.id] = c.toDataURL("image/jpeg", 0.82);
      }
      setThumbs(next);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [values, state.style, assetsReady]);

  const patch = (p: Partial<SavedState>) => {
    touchedRef.current = true;
    setState((prev) => ({ ...prev, ...p }));
  };

  const pickTemplate = (id: string) => {
    const t = DP_TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    touchedRef.current = true;
    setSelectedField(null);
    setState((prev) => ({
      ...prev,
      templateId: id,
      // Each template starts from its own readable text colour;
      // sizes/positions reset so text always begins in place.
      style: defaultDpStyle(t.defaultColor),
    }));
  };

  const setFieldValue = (field: DpField, value: string) => {
    if (field === "name") {
      patch(state.nameLang === "ml" ? { nameMl: value } : { nameEn: value });
    } else {
      patch({ [field]: value } as Partial<SavedState>);
    }
  };

  const fieldValue = (field: DpField) => values[field];

  const setScale = (field: DpField, scale: number) =>
    setState((prev) => ({
      ...prev,
      style: { ...prev.style, scales: { ...prev.style.scales, [field]: scale } },
    }));

  const resetPositionsAndSizes = () =>
    setState((prev) => ({
      ...prev,
      style: { ...prev.style, scales: defaultDpStyle(prev.style.color).scales, offsets: defaultDpStyle(prev.style.color).offsets },
    }));

  const resetAll = () => {
    touchedRef.current = true;
    setSelectedField(null);
    setState({ ...DEFAULT_STATE, templateId: template.id, style: defaultDpStyle(template.defaultColor) });
    showToast("Reset to centre defaults");
  };

  /* Drag text on the preview (mouse + touch via pointer events). */
  const canvasPoint = (e: React.PointerEvent) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * DP_SIZE,
      y: ((e.clientY - rect.top) / rect.height) * DP_SIZE,
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const p = canvasPoint(e);
    const hit = [...rectsRef.current]
      .reverse()
      .find((r) => p.x >= r.x - 20 && p.x <= r.x + r.w + 20 && p.y >= r.y - 16 && p.y <= r.y + r.h + 16);
    if (!hit) {
      setSelectedField(null);
      return;
    }
    setSelectedField(hit.field);
    dragRef.current = {
      field: hit.field,
      startX: p.x,
      startY: p.y,
      orig: { ...state.style.offsets[hit.field] },
    };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const p = canvasPoint(e);
    const clamp = (v: number) => Math.max(-420, Math.min(420, v));
    setState((prev) => ({
      ...prev,
      style: {
        ...prev.style,
        offsets: {
          ...prev.style.offsets,
          [drag.field]: {
            x: clamp(drag.orig.x + (p.x - drag.startX)),
            y: clamp(drag.orig.y + (p.y - drag.startY)),
          },
        },
      },
    }));
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  /* Export helpers — always render a fresh 1600x1600 canvas. */
  const renderExport = useCallback((): HTMLCanvasElement => {
    const c = document.createElement("canvas");
    c.width = DP_SIZE;
    c.height = DP_SIZE;
    drawDp(c, template, values, state.style, logoRef.current);
    return c;
  }, [template, values, state.style]);

  const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

  const download = async (kind: "jpg" | "png") => {
    const blob = await toBlob(renderExport(), kind === "jpg" ? "image/jpeg" : "image/png", 0.94);
    if (!blob) {
      showToast("Download failed — please try again");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `akshaya-${(values.name || "pookiparamb").trim().toLowerCase().replace(/\s+/g, "-")}-dp.${kind}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(`DP downloaded (${kind.toUpperCase()} 1600×1600)`);
  };

  const copyImage = async () => {
    try {
      const blob = await toBlob(renderExport(), "image/png");
      if (!blob || !navigator.clipboard || typeof ClipboardItem === "undefined") {
        throw new Error("unsupported");
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showToast("DP copied — paste it anywhere");
    } catch {
      showToast("Copy is not supported in this browser — use Download instead");
    }
  };

  const share = async () => {
    try {
      const blob = await toBlob(renderExport(), "image/jpeg", 0.94);
      if (!blob) throw new Error("render");
      const file = new File([blob], "akshaya-dp.jpg", { type: "image/jpeg" });
      const nav = navigator as Navigator & {
        canShare?: (data: { files: File[] }) => boolean;
      };
      if (nav.canShare && nav.canShare({ files: [file] }) && navigator.share) {
        await navigator.share({ files: [file], title: "AKSHAYA POOKIPARAMB DP" });
        return;
      }
      throw new Error("unsupported");
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      showToast("Sharing is not supported here — download the DP and set it in WhatsApp");
    }
  };

  return (
    <div className={styles.root}>
      <div className={styles.layout}>
        {/* Template gallery */}
        <section className={styles.gallery} aria-label="DP templates">
          <h2 className={styles.sectionTitle}>Choose a template</h2>
          <div className={styles.galleryGrid}>
            {DP_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => pickTemplate(t.id)}
                className={`${styles.templateCard} ${t.id === template.id ? styles.templateActive : ""}`}
                aria-pressed={t.id === template.id}
              >
                {thumbs[t.id] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumbs[t.id]} alt={`${t.label} template preview`} className={styles.thumb} />
                ) : (
                  <span className={styles.thumbLoading} aria-hidden="true" />
                )}
                <span className={styles.templateLabel}>{t.label}</span>
                <span className={styles.templateTagline}>{t.tagline}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Preview */}
        <section className={styles.previewPane} aria-label="DP preview">
          <div className={styles.previewHead}>
            <h2 className={styles.sectionTitle}>{template.label}</h2>
            <div className={styles.segmented} role="group" aria-label="Preview shape">
              <button
                type="button"
                className={!circlePreview ? styles.segmentActive : ""}
                onClick={() => setCirclePreview(false)}
              >
                <Square size={14} /> Square
              </button>
              <button
                type="button"
                className={circlePreview ? styles.segmentActive : ""}
                onClick={() => setCirclePreview(true)}
              >
                <Circle size={14} /> WhatsApp circle
              </button>
            </div>
          </div>
          <div className={`${styles.canvasWrap} ${circlePreview ? styles.canvasCircle : ""}`}>
            <canvas
              ref={canvasRef}
              width={1000}
              height={1000}
              className={styles.canvas}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              aria-label="DP preview. Drag any text to move it."
            />
            {!assetsReady && <span className={styles.loadingBadge}>Preparing preview…</span>}
          </div>
          <p className={styles.hint}>
            <Move size={14} /> Drag any text on the picture to move it. Everything stays inside the
            WhatsApp circle.
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.primaryBtn} onClick={() => download("jpg")}>
              <Download size={17} /> Download JPG
            </button>
            <button type="button" className={styles.actionBtn} onClick={() => download("png")}>
              <ImageDown size={17} /> PNG
            </button>
            <button type="button" className={styles.actionBtn} onClick={copyImage}>
              <Copy size={17} /> Copy image
            </button>
            <button type="button" className={styles.actionBtn} onClick={share}>
              <Share2 size={17} /> Share
            </button>
          </div>
          <p className={styles.hint}>Output size 1600×1600 — sharp on WhatsApp and Facebook.</p>
        </section>

        {/* Editor controls: only the fields this template shows */}
        <section className={styles.controls} aria-label="DP details">
          <h2 className={styles.sectionTitle}>Centre details</h2>

          {template.fields.includes("name") && (
            <div className={styles.field}>
              <div className={styles.fieldHead}>
                <label htmlFor="dp-name">{DP_FIELD_LABELS.name}</label>
                <div className={styles.segmented} role="group" aria-label="Name language">
                  <button
                    type="button"
                    className={state.nameLang === "en" ? styles.segmentActive : ""}
                    onClick={() => patch({ nameLang: "en" })}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    className={state.nameLang === "ml" ? styles.segmentActive : ""}
                    onClick={() => patch({ nameLang: "ml" })}
                  >
                    മലയാളം
                  </button>
                </div>
              </div>
              <input
                id="dp-name"
                value={fieldValue("name")}
                onChange={(e) => setFieldValue("name", e.target.value)}
                placeholder={state.nameLang === "ml" ? "പൂക്കിപ്പറമ്പ്" : "Pookiparamb"}
                maxLength={40}
              />
              <p className={styles.fieldNote}>
                Shown as AKSHAYA {fieldValue("name") || "…"} on the DP.
              </p>
            </div>
          )}

          {template.fields
            .filter((f) => f !== "name")
            .map((field) => (
              <div className={styles.field} key={field}>
                <label htmlFor={`dp-${field}`}>{DP_FIELD_LABELS[field]}</label>
                <input
                  id={`dp-${field}`}
                  value={fieldValue(field)}
                  onChange={(e) => setFieldValue(field, e.target.value)}
                  placeholder={
                    field === "address"
                      ? "Pookiparamb, Malappuram"
                      : field === "phone"
                        ? "Mobile number"
                        : "centre email (optional)"
                  }
                  inputMode={field === "phone" ? "tel" : field === "email" ? "email" : undefined}
                  maxLength={field === "address" ? 60 : 48}
                />
              </div>
            ))}

          <div className={styles.field}>
            <label>Text colour</label>
            <div className={styles.swatches}>
              {SWATCHES.map((col) => (
                <button
                  key={col}
                  type="button"
                  aria-label={`Text colour ${col}`}
                  className={`${styles.swatch} ${state.style.color === col ? styles.swatchActive : ""}`}
                  style={{ background: col }}
                  onClick={() =>
                    setState((prev) => ({ ...prev, style: { ...prev.style, color: col } }))
                  }
                >
                  {state.style.color === col && <Check size={15} />}
                </button>
              ))}
              <label className={styles.customColor} title="Custom colour">
                <input
                  type="color"
                  value={state.style.color}
                  onChange={(e) =>
                    setState((prev) => ({ ...prev, style: { ...prev.style, color: e.target.value } }))
                  }
                  aria-label="Custom text colour"
                />
                Custom
              </label>
            </div>
          </div>

          <div className={styles.field}>
            <label>Font sizes</label>
            {template.fields.map((field) => (
              <div className={styles.sliderRow} key={field}>
                <span>{DP_FIELD_LABELS[field]}</span>
                <input
                  type="range"
                  min={60}
                  max={150}
                  step={2}
                  value={Math.round(state.style.scales[field] * 100)}
                  onChange={(e) => setScale(field, Number(e.target.value) / 100)}
                  aria-label={`${DP_FIELD_LABELS[field]} font size`}
                />
                <output>{Math.round(state.style.scales[field] * 100)}%</output>
              </div>
            ))}
          </div>

          <div className={styles.resetRow}>
            <button type="button" className={styles.actionBtn} onClick={resetPositionsAndSizes}>
              <RotateCcw size={15} /> Reset positions &amp; sizes
            </button>
            <button type="button" className={styles.actionBtn} onClick={resetAll}>
              Reset all
            </button>
          </div>
          <p className={styles.hint}>Your details are remembered on this computer for next time.</p>
        </section>
      </div>

      {toast && (
        <div className={styles.toast} role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
