/* eslint-disable @typescript-eslint/no-explicit-any -- validating untrusted JSON payloads */
/**
 * Visual Form Builder — shared types, validation and overlay rendering.
 *
 * A "visual" custom form is an uploaded form background (one compressed
 * JPEG per page, rendered in the browser from a PDF/image) plus fill
 * fields positioned as PERCENTAGES of the page (x/y/w/h in 0–100), so
 * the same coordinates land exactly in the builder preview, the
 * Affidavit Writer fill preview, print, PDF and the customer-form
 * submission printout, whatever the output size.
 *
 * Storage: the visual payload rides inside the existing
 * affidavit_form_templates.fields jsonb (one "__visual" entry written by
 * /api/affidavit-form-templates), so no migration is needed for
 * templates. Customer-form links snapshot the whole visual form into
 * customer_form_links.template (migration 202612300002) so a submission
 * always prints exactly as the customer saw it, even if the template is
 * edited later.
 *
 * This module is environment-neutral (no server-only imports) so the
 * APIs, the customer wizard and the staff inbox can all share it. The
 * static Affidavit Writer (public/affidavit-writer/js/custom-forms.js)
 * mirrors overlayHtml() in plain JS — keep the two in sync.
 */

export type CustomFieldType =
  | "text" | "textarea" | "date" | "number" | "tick" | "signature";

export interface CustomField {
  id: string;
  labelMl: string;
  labelEn: string;
  type: CustomFieldType;
  /** 0-based page index. */
  page: number;
  /** Position/size as % of the page (0–100). */
  x: number; y: number; w: number; h: number;
  /** Font size in points at A4 width (595.3pt). */
  fontSize: number;
  align: "left" | "center" | "right";
}

export interface CustomPage {
  /** Compressed background image (data:image/jpeg;base64,…). */
  img: string;
  /** Page size in points (A4 = 595.3 × 841.9). */
  w: number; h: number;
}

export interface VisualForm {
  id: string;
  title: string;
  sub: string;
  pages: CustomPage[];
  fields: CustomField[];
}

export const CUSTOM_FIELD_TYPES: CustomFieldType[] =
  ["text", "textarea", "date", "number", "tick", "signature"];

/** Hard limits — the save request must stay under Vercel's ~4.5 MB body cap. */
export const VISUAL_LIMITS = {
  maxPages: 6,
  maxFields: 80,
  /** Per-page background data-URL length (~675 KB of JPEG). */
  maxPageImgChars: 900_000,
  /** Whole visual payload data-URL chars (~2.7 MB of JPEG). */
  maxTotalImgChars: 3_600_000,
};

const clamp = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};
const cleanLabel = (v: unknown, max = 160) =>
  String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);

/**
 * Validate + sanitize an untrusted visual form (builder save, customer
 * link generate). Returns null when unusable; `error` explains why in
 * staff-friendly words when provided via the object form.
 */
export function validateVisualForm(
  input: any,
): { form: VisualForm } | { error: string } {
  if (!input || typeof input !== "object") return { error: "Form data is missing." };
  const id = String(input.id || "");
  if (!/^custom_[a-zA-Z0-9_-]{5,80}$/.test(id)) return { error: "Invalid form id." };
  const title = cleanLabel(input.title, 140);
  if (!title) return { error: "Please enter a form title. / ഫോമിന്റെ പേര് നൽകുക." };

  const rawPages = Array.isArray(input.pages) ? input.pages : [];
  if (rawPages.length < 1 || rawPages.length > VISUAL_LIMITS.maxPages) {
    return { error: `Upload a form with 1–${VISUAL_LIMITS.maxPages} pages. / 1–${VISUAL_LIMITS.maxPages} പേജുള്ള ഫോം അപ്‌ലോഡ് ചെയ്യുക.` };
  }
  let totalImg = 0;
  const pages: CustomPage[] = [];
  for (const p of rawPages) {
    const img = String(p?.img || "");
    if (!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(img)) {
      return { error: "A form page image is missing or invalid. Please upload the form again." };
    }
    if (img.length > VISUAL_LIMITS.maxPageImgChars) {
      return { error: "One form page is too large. Upload a clearer/smaller scan. / ഒരു പേജ് വളരെ വലുതാണ് — ചെറിയ scan അപ്‌ലോഡ് ചെയ്യുക." };
    }
    totalImg += img.length;
    pages.push({
      img,
      w: clamp(p?.w, 200, 2000, 595.3),
      h: clamp(p?.h, 200, 3000, 841.9),
    });
  }
  if (totalImg > VISUAL_LIMITS.maxTotalImgChars) {
    return { error: "The form pages together are too large to save. Use fewer pages or a smaller scan. / ഫോം പേജുകൾ ആകെ വളരെ വലുതാണ്." };
  }

  const rawFields = Array.isArray(input.fields) ? input.fields : [];
  if (rawFields.length < 1 || rawFields.length > VISUAL_LIMITS.maxFields) {
    return { error: `Add 1–${VISUAL_LIMITS.maxFields} fields on the form. / ഫോമിൽ field-കൾ ചേർക്കുക.` };
  }
  const seen = new Set<string>();
  const fields: CustomField[] = [];
  rawFields.forEach((f: any, i: number) => {
    let fid = String(f?.id || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60);
    if (!fid || seen.has(fid)) fid = `f_${i}`;
    seen.add(fid);
    const type = CUSTOM_FIELD_TYPES.includes(f?.type) ? f.type : "text";
    const w = clamp(f?.w, 2, 100, 30);
    const h = clamp(f?.h, 1.2, 100, 4);
    fields.push({
      id: fid,
      labelMl: cleanLabel(f?.labelMl) || cleanLabel(f?.label) || `Field ${i + 1}`,
      labelEn: cleanLabel(f?.labelEn),
      type,
      page: Math.round(clamp(f?.page, 0, pages.length - 1, 0)),
      x: clamp(f?.x, 0, 100 - w, 5),
      y: clamp(f?.y, 0, 100 - h, 5),
      w, h,
      fontSize: clamp(f?.fontSize, 7, 28, 12),
      align: ["left", "center", "right"].includes(f?.align) ? f.align : "left",
    });
  });

  return {
    form: {
      id, title,
      sub: cleanLabel(input.sub, 240),
      pages, fields,
    },
  };
}

export function isVisualFormInput(input: any): boolean {
  return !!input && typeof input === "object" &&
    (Array.isArray(input.pages) || !!input.visual);
}

/** Pull the visual payload out of a stored template row shape. */
export function visualFromStored(form: any): VisualForm | null {
  if (!form || typeof form !== "object") return null;
  const candidate = form.visual ||
    (Array.isArray(form.fields)
      ? form.fields.find((f: any) => f && f.id === "__visual")?.visual
      : null);
  if (!candidate) return null;
  const checked = validateVisualForm({
    id: form.id, title: form.title, sub: form.sub || form.subtitle || "",
    pages: candidate.pages, fields: candidate.fields,
  });
  return "form" in checked ? checked.form : null;
}

/**
 * Sanitize customer/staff filled values against the field list.
 * No mandatory fields: anything may be blank.
 */
export function sanitizeCustomValues(
  fields: CustomField[], raw: any,
): Record<string, string> {
  const out: Record<string, string> = {};
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  for (const f of fields) {
    const v = src[f.id];
    switch (f.type) {
      case "signature": {
        const s = String(v ?? "");
        out[f.id] = s.startsWith("data:image/png;base64,") && s.length <= 400_000 ? s : "";
        break;
      }
      case "tick":
        out[f.id] = v === true || v === "yes" || v === "✓" ? "yes" : "";
        break;
      case "date": {
        const s = String(v ?? "").trim();
        out[f.id] = /^\d{4}-\d{2}-\d{2}$/.test(s) || /^\d{2}-\d{2}-\d{4}$/.test(s) ? s : "";
        break;
      }
      case "number":
        out[f.id] = String(v ?? "").replace(/[^0-9+.\- ]/g, "").slice(0, 30).trim();
        break;
      case "textarea":
        out[f.id] = String(v ?? "").slice(0, 2000);
        break;
      default:
        out[f.id] = String(v ?? "").slice(0, 500);
    }
  }
  return out;
}

export const escapeHtml = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

export function displayCustomValue(field: CustomField, value: string): string {
  if (!value) return "";
  if (field.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-");
    return `${d}-${m}-${y}`;
  }
  if (field.type === "tick") return "✓";
  return value;
}

/**
 * One page of filled overlay HTML: background image + values at their
 * exact % positions. `pageWidthPx` is the rendered width the HTML will
 * be shown at (794 for A4 print/PDF, pg.w*96/72 in the Affidavit
 * Writer) — font sizes scale from points at A4 width accordingly.
 * The wrapper is width:100%/height:100% of its parent; the parent must
 * carry the page aspect ratio.
 */
export function overlayPageHtml(
  form: VisualForm, pageIndex: number,
  values: Record<string, string>, pageWidthPx: number,
): string {
  const page = form.pages[pageIndex];
  if (!page) return "";
  const fontScale = (pageWidthPx / 595.3) * (96 / 72);
  const boxes = form.fields
    .filter((f) => f.page === pageIndex)
    .map((f) => {
      const value = values[f.id] || "";
      const pos =
        `position:absolute;left:${f.x}%;top:${f.y}%;width:${f.w}%;height:${f.h}%;` +
        `overflow:hidden;box-sizing:border-box;`;
      if (f.type === "signature") {
        if (!value) return "";
        return `<div style="${pos}"><img src="${value}" alt="" style="width:100%;height:100%;object-fit:contain;object-position:${f.align} bottom;display:block"></div>`;
      }
      const text = displayCustomValue(f, value);
      if (!text.trim()) return "";
      const multi = f.type === "textarea";
      return `<div style="${pos}font-family:'Noto Sans Malayalam','Noto Sans',Arial,sans-serif;` +
        `font-size:${(f.fontSize * fontScale).toFixed(2)}px;line-height:1.3;font-weight:500;` +
        `color:#0a1d52;text-align:${f.align};` +
        (multi ? "white-space:pre-wrap;overflow-wrap:anywhere" : "white-space:nowrap") +
        `">${escapeHtml(text)}</div>`;
    })
    .join("");
  return `<div style="position:relative;width:100%;height:100%;overflow:hidden;background:#fff">` +
    `<img src="${page.img}" alt="" draggable="false" style="position:absolute;inset:0;width:100%;height:100%;display:block">` +
    boxes + `</div>`;
}

/** Field label for lists/inbox: Malayalam first, English after. */
export const customFieldLabel = (f: CustomField) =>
  f.labelEn && f.labelEn !== f.labelMl ? `${f.labelMl} (${f.labelEn})` : f.labelMl;
