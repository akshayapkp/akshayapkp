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
