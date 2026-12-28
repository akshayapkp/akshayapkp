"use client";

/**
 * Malayalam PDF generation for Customer Forms.
 * Renders print-ready A4 page(s) as HTML (browser does correct Malayalam
 * shaping with Noto Sans Malayalam), then html2canvas -> jsPDF. Same
 * generator for customer PDF Preview and staff Download. Income and Police
 * use the EXACT existing formats (incomeStatement.ts / policeStatement.ts).
 */
import { FORMS, type FormData, type FormType } from "./forms";
import {
  INCOME_STATEMENT_CSS, incomeStatementPages, statementFromWizard,
} from "./incomeStatement";
import { POLICE_STATEMENT_CSS, policeStatementPages } from "./policeStatement";

const esc = (v: any) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const F = (v: any) => esc(v) || "________________";
const today = () => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

const PAGE_CSS = `
  .cf-page{width:794px;height:1123px;padding:56px 64px;box-sizing:border-box;background:#fff;color:#111;
    font-family:var(--font-malayalam),'Noto Sans Malayalam','Nirmala UI',sans-serif;font-size:15px;line-height:1.75;overflow:hidden}
  .cf-title{text-align:center;font-size:21px;font-weight:800;line-height:1.5;margin-bottom:6px}
  .cf-sub{text-align:center;font-size:13px;color:#444;margin-bottom:22px}
  .cf-p{text-align:justify;margin:12px 0}
  .cf-head{font-weight:800;margin:18px 0 8px;border-bottom:1px solid #333;padding-bottom:4px}
  .cf-table{width:100%;border-collapse:collapse;font-size:13.5px;margin:8px 0}
  .cf-table th,.cf-table td{border:1px solid #333;padding:6px 8px;text-align:left;vertical-align:top}
  .cf-sign{display:flex;justify-content:space-between;gap:40px;margin-top:36px;font-size:14px}
  .cf-sign-right{text-align:center;min-width:220px}
  .cf-sigimg{max-height:64px;max-width:220px;display:block;margin:0 auto}
  .cf-sigline{height:56px;border-bottom:1px solid #111}
  .cf-to{margin:14px 0}
`;

function rationPages(d: FormData): string[] {
  const members = (d.removeMembers || []).filter((m: any) => m?.name?.trim());
  const rows = members.map((m: any, i: number) =>
    `<tr><td>${i + 1}</td><td>${esc(m.name)}</td><td>${esc(m.relation)}</td></tr>`).join("");
  return [`
    <div class="cf-title">റേഷൻ കാർഡിൽ നിന്ന് അംഗങ്ങളെ ഒഴിവാക്കുന്നതിനുള്ള അപേക്ഷ</div>
    <div class="cf-to">ബഹുമാനപ്പെട്ട താലൂക്ക് സപ്ലൈ ഓഫീസർ / റേഷനിംഗ് ഇൻസ്പെക്ടർ.</div>
    <p class="cf-p">സർ,</p>
    <p class="cf-p">${F(d.place)} എന്ന സ്ഥലത്ത് ${F(d.houseName)} എന്ന വീട്ടിൽ താമസിക്കുന്ന
      ${F(d.name)} (മൊബൈൽ: ${F(d.mobile)}) ആയ എന്റെ ${F(d.rationCard)} നമ്പർ
      റേഷൻ കാർഡിൽ നിന്ന് താഴെ പറയുന്ന അംഗങ്ങളെ ഒഴിവാക്കി തരണമെന്ന് അപേക്ഷിക്കുന്നു.</p>
    <div class="cf-head">ഒഴിവാക്കേണ്ട അംഗങ്ങൾ</div>
    <table class="cf-table"><thead><tr><th>ക്രമ നം.</th><th>അംഗത്തിന്റെ പേര്</th><th>ബന്ധം</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <p class="cf-p"><b>കാരണം:</b> ${F(d.reason)}</p>
    <p class="cf-p">മുകളിൽ പറഞ്ഞ കാരണത്താൽ ഈ അംഗങ്ങളെ കാർഡിൽ നിന്ന് നീക്കം ചെയ്ത്
      പുതുക്കിയ കാർഡ് അനുവദിച്ചു തരണമെന്ന് അപേക്ഷിക്കുന്നു.</p>
    <div class="cf-sign">
      <div>സ്ഥലം: ${F(d.place)}<br/>തീയതി: ${today()}</div>
      <div class="cf-sign-right"><div class="cf-sigline"></div>
        <b>${F(d.name)}</b><div>അപേക്ഷകന്റെ പേരും ഒപ്പും</div>
      </div>
    </div>`];
}

export function pdfPagesHtml(formType: FormType, data: FormData): string[] {
  // Income + Police: EXACT existing formats (see incomeStatement.ts /
  // policeStatement.ts) — same layout/font/wording, no restyling.
  if (formType === "income-affidavit") return incomeStatementPages(statementFromWizard(data));
  if (formType === "police-clearance") return policeStatementPages(data);
  return rationPages(data);
}

/** Page shell class + CSS per form (exact-format forms keep their own). */
function pageShell(formType: FormType): { css: string; cls: string } {
  if (formType === "income-affidavit") return { css: INCOME_STATEMENT_CSS, cls: "ia-page" };
  if (formType === "police-clearance") return { css: POLICE_STATEMENT_CSS, cls: "pcc-page" };
  return { css: PAGE_CSS, cls: "cf-page" };
}

export async function buildCustomerFormPdf(formType: FormType, data: FormData): Promise<Blob> {
  const pages = pdfPagesHtml(formType, data);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;z-index:-1";
  const shell = pageShell(formType);
  host.innerHTML = `<style>${shell.css}</style>` +
    pages.map(p => `<div class="${shell.cls}">${p}</div>`).join("");
  document.body.appendChild(host);
  try {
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
              document.fonts.load('700 18px "Manjari"'),
            ]);
          } catch { /* fall through to fonts.ready */ }
          await document.fonts.ready;
        })(),
        new Promise(r => setTimeout(r, 4000)),
      ]).catch(() => undefined);
    }
    const html2canvas = (await import("html2canvas")).default;
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    const els = Array.from(host.querySelectorAll<HTMLElement>(`.${shell.cls}`));
    for (let i = 0; i < els.length; i++) {
      const canvas = await html2canvas(els[i], { scale: 2, backgroundColor: "#ffffff", useCORS: true });
      if (i) pdf.addPage();
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.97), "JPEG", 0, 0, 210, 297);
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
