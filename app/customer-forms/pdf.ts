"use client";

/**
 * Malayalam PDF generation for Customer Forms.
 * Renders print-ready A4 page(s) as HTML (browser does correct Malayalam
 * shaping with Noto Sans Malayalam), then captures with html-to-image
 * (browser layout; html2canvas broke Malayalam spacing under the
 * screen-fit CSS zoom — see lib/screen-fit.ts) -> jsPDF. Same
 * generator for customer PDF Preview and staff Download. All forms
 * use the EXACT existing formats (income/police/ration/ncl Statement.ts).
 */
import { FORMS, type FormData, type FormType } from "./forms";
import { overlayPageHtml, type VisualForm } from "@/lib/custom-form-builder";
import { captureElementCanvas } from "@/lib/screen-fit";
import { compressPageCanvas } from "@/lib/pdf-image-compress";
import {
  INCOME_STATEMENT_CSS, incomeStatementPages, statementFromWizard,
} from "./incomeStatement";
import { POLICE_STATEMENT_CSS, policeStatementPages } from "./policeStatement";
import { RATION_STATEMENT_CSS, rationStatementPages } from "./rationStatement";
import { NCL_STATEMENT_CSS, nclStatementPages } from "./nclStatement";

export function pdfPagesHtml(formType: FormType, data: FormData): string[] {
  // All four: EXACT existing formats (see incomeStatement.ts /
  // policeStatement.ts / rationStatement.ts) — same layout/font/wording.
  if (formType === "income-affidavit") return incomeStatementPages(statementFromWizard(data));
  if (formType === "police-clearance") return policeStatementPages(data);
  if (formType === "non-creamy-layer") return nclStatementPages(data);
  return rationStatementPages(data);
}

/** Page shell class + CSS per form (exact-format forms keep their own). */
function pageShell(formType: FormType): { css: string; cls: string } {
  if (formType === "income-affidavit") return { css: INCOME_STATEMENT_CSS, cls: "ia-page" };
  if (formType === "police-clearance") return { css: POLICE_STATEMENT_CSS, cls: "pcc-page" };
  if (formType === "non-creamy-layer") return { css: NCL_STATEMENT_CSS, cls: "ncl-page" };
  return { css: RATION_STATEMENT_CSS, cls: "rc-page" };
}

export async function buildCustomerFormPdf(formType: FormType, data: FormData): Promise<Blob> {
  const pages = pdfPagesHtml(formType, data);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;z-index:-1;width:794px";
  const shell = pageShell(formType);
  host.innerHTML = `<style>${shell.css}</style>` +
    pages.map(p => `<div class="${shell.cls}">${p}</div>`).join("");
  document.body.appendChild(host);
  try {
    // Load exact-format families via a real stylesheet link (the CSS
    // @import inside the template can land too late on customer phones,
    // giving a fallback-font Preview that differs from the final PDF).
    if (!document.getElementById("cf-exact-fonts")) {
      const link = document.createElement("link");
      link.id = "cf-exact-fonts"; link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=Manjari:wght@400;700" +
        "&family=Noto+Serif+Malayalam:wght@400;600;700;800&display=swap";
      document.head.appendChild(link);
    }
    if (document.fonts) {
      // Font comes from next/font (--font-malayalam); just wait for readiness,
      // but never hang PDF generation on it.
      await Promise.race([
        (async () => {
          // Exact-format templates use the literal 'Noto Sans Malayalam'
          // family (Google Fonts @import, same as the existing tool).
          try {
            await Promise.all([
              document.fonts.load('400 12px "Noto Sans Malayalam"'),
              document.fonts.load('600 20px "Noto Sans Malayalam"'),
              document.fonts.load('800 18px "Noto Sans Malayalam"'),
              document.fonts.load('900 12px "Noto Sans Malayalam"'),
              document.fonts.load('700 18px "Manjari"', "മലയാളം"),
              document.fonts.load('600 20px "Noto Serif Malayalam"', "മലയാളം"),
              document.fonts.load('800 27px "Noto Serif Malayalam"', "മലയാളം"),
            ]);
          } catch { /* fall through to fonts.ready */ }
          await document.fonts.ready;
          // The @import stylesheet may land after fonts.load resolves;
          // poll until the exact-format families are really usable so
          // customer-phone Preview matches staff Download/print.
          const want = formType === "police-clearance"
            ? ['700 18px "Manjari"']
            : formType === "ration-card-reduction"
              ? ['600 20px "Noto Serif Malayalam"', '800 27px "Noto Serif Malayalam"']
              : [];
          for (let i = 0; i < 30; i++) {
            const loaded = await Promise.all(
              want.map(f => document.fonts.load(f, "മലയാളം").catch(() => [])));
            if (loaded.every(faces => faces.length > 0) &&
                want.every(f => document.fonts.check(f, "മലയാളം"))) break;
            await new Promise(r => setTimeout(r, 200));
          }
        })(),
        new Promise(r => setTimeout(r, 10000)),
      ]).catch(() => undefined);
    }
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    const els = Array.from(host.querySelectorAll<HTMLElement>(`.${shell.cls}`));
    for (let i = 0; i < els.length; i++) {
      const canvas = await captureElementCanvas(els[i], { scale: 2, backgroundColor: "#ffffff" });
      if (i) pdf.addPage();
      // Adaptive compression: <95 KB/page for upload limits (see
      // lib/pdf-image-compress.ts); preview = download, same file.
      const img = await compressPageCanvas(canvas);
      pdf.addImage(img.dataUrl, img.format, 0, 0, 210, 297, undefined, "SLOW");
    }
    pdf.setProperties({ title: `${FORMS[formType].name} - AKSHAYA POOKIPARAMB` });
    return pdf.output("blob");
  } finally {
    host.remove();
  }
}

export function pdfFileName(formType: FormType, data: FormData): string {
  const name = String(data.name || "customer").replace(/[^\p{L}\p{N}]+/gu, "_").slice(0, 40);
  return `${FORMS[formType].name.replace(/\s+/g, "_")}_${name}.pdf`;
}

/* ---------- Visual Form Builder forms (custom-form) ---------- */

/** A4 page HTML for a filled visual form: background + exact % overlay. */
export function customFormPagesHtml(
  form: VisualForm, values: Record<string, string>,
): string[] {
  return form.pages.map((page, i) => {
    // Keep the page's own aspect inside A4 (fit width, then height).
    const ratio = page.h / page.w;
    const heightMm = Math.min(297, 210 * ratio);
    const widthMm = heightMm / ratio;
    return `<div style="width:${widthMm.toFixed(2)}mm;height:${heightMm.toFixed(2)}mm;` +
      `margin:0 auto;background:#fff;overflow:hidden">` +
      overlayPageHtml(form, i, values, widthMm * 96 / 25.4) + `</div>`;
  });
}

async function loadMalayalamFont() {
  if (!document.getElementById("cf-custom-fonts")) {
    const link = document.createElement("link");
    link.id = "cf-custom-fonts"; link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Noto+Sans+Malayalam:wght@400;500;600&display=swap";
    document.head.appendChild(link);
  }
  if (document.fonts) {
    await Promise.race([
      document.fonts.load('500 12px "Noto Sans Malayalam"', "മലയാളം").catch(() => []),
      new Promise(r => setTimeout(r, 4000)),
    ]);
    await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 4000))]);
  }
}

/** Downloadable PDF of a filled visual form (preview = print = PDF). */
export async function buildCustomFormPdf(
  form: VisualForm, values: Record<string, string>,
): Promise<Blob> {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;z-index:-1;width:794px;background:#fff";
  host.innerHTML = customFormPagesHtml(form, values)
    .map(p => `<div class="cf-custom-page" style="width:794px;height:1122.5px;background:#fff;overflow:hidden">${p}</div>`)
    .join("");
  document.body.appendChild(host);
  try {
    await loadMalayalamFont();
    await Promise.all(Array.from(host.querySelectorAll("img")).map(img =>
      img.complete ? Promise.resolve() : new Promise(r => { img.onload = img.onerror = () => r(null); })));
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    const els = Array.from(host.querySelectorAll<HTMLElement>(".cf-custom-page"));
    for (let i = 0; i < els.length; i++) {
      const canvas = await captureElementCanvas(els[i], { scale: 2, backgroundColor: "#ffffff" });
      if (i) pdf.addPage();
      const img = await compressPageCanvas(canvas);
      pdf.addImage(img.dataUrl, img.format, 0, 0, 210, 297, undefined, "SLOW");
    }
    pdf.setProperties({ title: `${form.title} - AKSHAYA POOKIPARAMB` });
    return pdf.output("blob");
  } finally {
    host.remove();
  }
}

/** Print a filled visual form in a hidden iframe (exact A4, no margins). */
export async function printCustomForm(
  form: VisualForm, values: Record<string, string>,
): Promise<void> {
  await loadMalayalamFont();
  const old = document.getElementById("cfCustomPrintFrame");
  if (old) old.remove();
  const fr = document.createElement("iframe");
  fr.id = "cfCustomPrintFrame";
  fr.setAttribute("aria-hidden", "true");
  fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(fr);
  const d = fr.contentWindow!.document;
  d.open();
  d.write(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${form.title}</title>` +
    `<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Malayalam:wght@400;500;600&display=swap" rel="stylesheet">` +
    `<style>@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}` +
    `.pg{width:210mm;height:297mm;overflow:hidden;page-break-after:always;break-after:page;background:#fff}` +
    `.pg:last-child{page-break-after:auto;break-after:auto}</style></head><body>` +
    customFormPagesHtml(form, values).map(p => `<div class="pg">${p}</div>`).join("") +
    `</body></html>`);
  d.close();
  await Promise.all(Array.from(d.querySelectorAll("img")).map(img =>
    (img as HTMLImageElement).complete
      ? Promise.resolve()
      : new Promise(r => { (img as HTMLImageElement).onload = (img as HTMLImageElement).onerror = () => r(null); })));
  if (d.fonts) {
    await Promise.race([
      d.fonts.load('500 12px "Noto Sans Malayalam"', "മലയാളം").catch(() => []),
      new Promise(r => setTimeout(r, 3000)),
    ]);
  }
  fr.contentWindow!.focus();
  fr.contentWindow!.print();
  fr.contentWindow!.onafterprint = () => setTimeout(() => fr.remove(), 500);
  setTimeout(() => fr.remove(), 60000);
}
