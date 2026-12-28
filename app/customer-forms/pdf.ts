"use client";

/**
 * Malayalam PDF generation for Customer Forms.
 * Renders print-ready A4 page(s) as HTML (browser does correct Malayalam
 * shaping with the bundled Noto Sans Malayalam font), then html2canvas ->
 * jsPDF. Same generator for customer PDF Preview and staff Download.
 * Template wording is our own.
 */
import { FORMS, EARNING_CATEGORIES, type FormData, type FormType } from "./forms";

const esc = (v: any) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const F = (v: any) => esc(v) || "________________";
const money = (v: any) => {
  const n = Number(String(v ?? "").replace(/[^0-9]/g, ""));
  return n ? `₹ ${n.toLocaleString("en-IN")}/-` : "________________";
};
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

function incomePages(d: FormData): string[] {
  const family = (d.familyMembers || []).filter((m: any) => m?.name?.trim());
  const earning = EARNING_CATEGORIES
    .map(([k, label]) => `${label}: ${esc(d.earningMembers?.[k] || "0")}`)
    .join(" &nbsp;•&nbsp; ");
  const page1 = `
    <div class="cf-title">വരുമാന സർട്ടിഫിക്കറ്റിനുള്ള അപേക്ഷയോടൊപ്പം<br/>അപേക്ഷകൻ നൽകുന്ന സത്യപ്രസ്താവന</div>
    <div class="cf-sub">(അക്ഷയ പൂക്കിപ്പറമ്പ് വഴി സമർപ്പിക്കുന്നത്)</div>
    <p class="cf-p">${F(d.village)} വില്ലേജിൽ ${F(d.place)} എന്ന സ്ഥലത്ത് ${F(d.houseName)} എന്ന വീട്ടിൽ
      താമസിക്കുന്ന ${F(d.fatherName)} എന്നയാളുടെ മകൻ/മകൾ ${F(d.name)}
      (മൊബൈൽ: ${F(d.mobile)}) നൽകുന്ന പ്രസ്താവന.</p>
    <p class="cf-p"><b>1.</b> ഞാനുൾപ്പെടുന്ന കുടുംബം ഈ വില്ലേജിൽ ${F(d.yearsResiding)} വർഷമായി
      സ്ഥിരമായി താമസിച്ചു വരുന്നു. വീട്ടു നമ്പർ: ${F(d.houseNumber)},
      റേഷൻ കാർഡ് നമ്പർ: ${F(d.rationCard)}.</p>
    <p class="cf-p"><b>2.</b> എനിക്ക് ${F(d.purpose)} ആവശ്യത്തിനായി വരുമാന സർട്ടിഫിക്കറ്റ് ആവശ്യമുണ്ട്.</p>
    <div class="cf-head">3. വീട്, ഭൂമി, വാഹനം എന്നിവ സംബന്ധിച്ച വിവരങ്ങൾ</div>
    <table class="cf-table"><tbody>
      <tr><td>കുടുംബത്തിന് സ്വന്തമായി വീടുണ്ടോ</td><td>${F(d.ownHouse)}</td></tr>
      <tr><td>കുടുംബത്തിന് സ്വന്തമായി ഭൂമിയുണ്ടോ</td><td>${F(d.ownLand)}</td></tr>
      <tr><td>കുടുംബത്തിന് സ്വന്തമായി വാഹനമുണ്ടോ</td><td>${F(d.ownVehicle)}</td></tr>
    </tbody></table>
    <div class="cf-head">4. വരുമാനമുള്ള കുടുംബാംഗങ്ങൾ</div>
    <p class="cf-p">${earning}</p>`;
  const rows = family.map((m: any, i: number) =>
    `<tr><td>${i + 1}</td><td>${esc(m.name)}</td><td>${esc(m.age)}</td><td>${esc(m.relation)}</td><td>${esc(m.occupation) || "—"}</td></tr>`).join("");
  const page2 = `
    <div class="cf-head" style="margin-top:0">5. കുടുംബാംഗങ്ങളുടെ വിവരം</div>
    <table class="cf-table"><thead><tr><th>ക്രമ നം.</th><th>പേര്</th><th>വയസ്സ്</th><th>ബന്ധം</th><th>തൊഴിൽ</th></tr></thead>
    <tbody>${rows}<tr><td colspan="2"><b>ആകെ അംഗങ്ങൾ</b></td><td colspan="3">${family.length}</td></tr></tbody></table>
    <div class="cf-head">6. വരുമാനം</div>
    <p class="cf-p">എല്ലാ സ്രോതസ്സുകളിൽ നിന്നുമുള്ള കുടുംബത്തിന്റെ ആകെ വാർഷിക വരുമാനം
      <b>${money(d.annualIncome)}</b> ആകുന്നു.</p>
    <div class="cf-head" style="text-align:center;border:none">സത്യപ്രസ്താവന</div>
    <p class="cf-p">മുകളിൽ നൽകിയിട്ടുള്ള വിവരങ്ങൾ പൂർണ്ണവും ശരിയും സത്യവുമാണെന്ന് ഞാൻ
      പ്രസ്താവിക്കുന്നു. തെറ്റായ വിവരങ്ങളുടെ അടിസ്ഥാനത്തിൽ സർട്ടിഫിക്കറ്റ് ലഭിച്ചതായി
      തെളിഞ്ഞാൽ അത് റദ്ദാക്കുന്നതിനും അനുബന്ധ നടപടികൾക്കും ഞാൻ ബാധ്യസ്ഥനാണ്.</p>
    <div class="cf-sign">
      <div>സ്ഥലം: ${F(d.place)}<br/>തീയതി: ${today()}</div>
      <div class="cf-sign-right">
        ${d.signature ? `<img class="cf-sigimg" src="${d.signature}"/>` : `<div class="cf-sigline"></div>`}
        <b>${F(d.name)}</b><div>അപേക്ഷകന്റെ പേരും ഒപ്പും</div>
      </div>
    </div>`;
  return [page1, page2];
}

function policePages(d: FormData): string[] {
  return [`
    <div class="cf-title">പോലീസ് ക്ലിയറൻസ് സർട്ടിഫിക്കറ്റിനുള്ള അപേക്ഷ</div>
    <div class="cf-to">ബഹുമാനപ്പെട്ട സ്റ്റേഷൻ ഹൗസ് ഓഫീസർ,<br/>${F(d.policeStation)} പോലീസ് സ്റ്റേഷൻ.</div>
    <p class="cf-p">സർ,</p>
    <p class="cf-p">${F(d.place)} എന്ന സ്ഥലത്ത് ${F(d.houseName)} എന്ന വീട്ടിൽ താമസിക്കുന്ന
      ${F(d.name)} (മൊബൈൽ: ${F(d.mobile)}) ആയ ഞാൻ, ${F(d.institution)} എന്ന
      സ്ഥാപനത്തിൽ ${F(d.purpose)} ആവശ്യത്തിനായി സമർപ്പിക്കുന്നതിനായി പോലീസ്
      ക്ലിയറൻസ് സർട്ടിഫിക്കറ്റ് അനുവദിച്ചു തരണമെന്ന് അപേക്ഷിക്കുന്നു.</p>
    <p class="cf-p">എനിക്കെതിരെ യാതൊരു ക്രിമിനൽ കേസുകളും നിലവിലില്ലെന്ന് ഞാൻ
      സത്യപ്രസ്താവന ചെയ്യുന്നു. അപേക്ഷ പരിഗണിച്ച് സർട്ടിഫിക്കറ്റ് അനുവദിക്കണമെന്ന്
      വിനീതമായി അപേക്ഷിക്കുന്നു.</p>
    <div class="cf-sign">
      <div>സ്ഥലം: ${F(d.place)}<br/>തീയതി: ${today()}</div>
      <div class="cf-sign-right">
        ${d.signature ? `<img class="cf-sigimg" src="${d.signature}"/>` : `<div class="cf-sigline"></div>`}
        <b>${F(d.name)}</b><div>അപേക്ഷകന്റെ പേരും ഒപ്പും</div>
      </div>
    </div>`];
}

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
  if (formType === "income-affidavit") return incomePages(data);
  if (formType === "police-clearance") return policePages(data);
  return rationPages(data);
}

export async function buildCustomerFormPdf(formType: FormType, data: FormData): Promise<Blob> {
  const pages = pdfPagesHtml(formType, data);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;z-index:-1";
  host.innerHTML = `<style>${PAGE_CSS}</style>` +
    pages.map(p => `<div class="cf-page">${p}</div>`).join("");
  document.body.appendChild(host);
  try {
    if (document.fonts) {
      // Font comes from next/font (--font-malayalam); just wait for readiness,
      // but never hang PDF generation on it.
      await Promise.race([
        document.fonts.ready,
        new Promise(r => setTimeout(r, 3000)),
      ]).catch(() => undefined);
    }
    const html2canvas = (await import("html2canvas")).default;
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF({ unit: "mm", format: "a4" });
    const els = Array.from(host.querySelectorAll<HTMLElement>(".cf-page"));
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
