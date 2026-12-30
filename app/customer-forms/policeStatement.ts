/**
 * EXACT Police Clearance (job affidavit) format, reproduced from Irfan's
 * reference sample (reference-pcc-format.pdf, 2026-12-28): same wording,
 * dotted fill-in lines, line breaks, margins, font style/size and spacing.
 * Typed values sit level with the printed text (Irfan 2026-12-28: raised
 * values floated above the printed words; lowered back so only a small
 * ~3px / 1-2pt gap remains above the dotted line, letter bottoms clear
 * of the dots); dotted lines stay at reference positions. Do not restyle.
 * The signature wrap must keep overflow:visible — .pcc-fill clips its
 * contents, which cut the drawn signature (taller than the fill span)
 * to fragments above the ഒപ്പ് line (fixed 2026-12-30).
 */

const esc = (v: any) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const POLICE_STATEMENT_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Manjari:wght@400;700&display=swap');
.pcc-page{width:794px;height:1123px;padding:121px 72px 0;box-sizing:border-box;background:#fff;color:#111;
  font-family:'Manjari','Noto Sans Malayalam','Nirmala UI',Arial,sans-serif;font-size:16.5px;font-weight:700;line-height:1.25;overflow:hidden}
.pcc-line>span:not(.pcc-fill){flex-shrink:0}
.pcc-line{display:flex;align-items:center;gap:6px;height:47px;white-space:nowrap}
.pcc-fill{flex:1 1 auto;min-width:36px;border-bottom:3px dotted #111;text-align:center;
  line-height:1.25;padding-bottom:3px;margin-bottom:0;white-space:nowrap;overflow:hidden}
.pcc-indent{padding-left:82px}
.pcc-right{justify-content:flex-end}
.pcc-decl{padding-left:246px}
.pcc-inst{margin-top:14px}
.pcc-vinayam{margin-left:269px}
.pcc-signblock{margin-left:299px}
.pcc-signblock .pcc-fill{text-align:left;padding-left:10px}
.pcc-oppu{margin-top:24px}
.pcc-phone{margin-top:6px}
.pcc-place{width:262px}
.pcc-justify>span{flex:1;white-space:normal;text-align:justify;text-align-last:justify;font-size:14.5px;letter-spacing:-0.4px}
.pcc-sigwrap{position:relative;overflow:visible}
.pcc-sigimg{position:absolute;left:50%;transform:translateX(-50%);bottom:4px;height:46px;max-width:92%;object-fit:contain}
`;

const fill = (v: any) => `<span class="pcc-fill">${esc(v) || "&nbsp;"}</span>`;

export function policeStatementPages(d: Record<string, any>): string[] {
  const now = new Date();
  const date = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
  const relation = esc(d.relation) || "മകൻ/മകൾ/ഭാര്യ/ഭർത്താവ്";
  const sig = d.signature
    ? `<span class="pcc-fill pcc-sigwrap">&nbsp;<img class="pcc-sigimg" src="${d.signature}"/></span>`
    : fill("");
  return [`
<div class="pcc-line pcc-indent"><span>ബഹുമാനപ്പെട്ട</span>${fill(d.policeStation)}<span>പോലീസ് സ്റ്റേഷൻ ഓഫീസർ</span></div>
<div class="pcc-line"><span>അവർകൾ മുൻപാകെ</span>${fill(d.district)}<span>ജില്ലയിൽ</span>${fill(d.taluk)}</div>
<div class="pcc-line"><span>താലൂക്കിൽ</span>${fill(d.village)}<span>വില്ലേജിൽ</span>${fill(d.place)}<span>കരയിൽ</span></div>
<div class="pcc-line">${fill(d.houseName)}<span>വീട്ടിൽ</span>${fill(d.parentSpouseName)}</div>
<div class="pcc-line"><span>${relation}</span>${fill(d.name)}</div>
<div class="pcc-line"><span>വയസ്സ്</span>${fill(d.age)}<span>ആധാർ നമ്പർ</span>${fill(d.aadhaar)}</div>
<div class="pcc-line"><span>സമർപ്പിക്കുന്ന അപേക്ഷ.</span></div>
<div class="pcc-line pcc-right"><span>സർ എനിക്ക് ജോലി ആവശ്യത്തിനായ്</span></div>
<div class="pcc-line pcc-inst">${fill(d.institution)}</div>
<div class="pcc-line pcc-justify"><span>സമർപ്പിക്കുവാൻ കുറ്റകൃത്യങ്ങളിൽ ഉൾപ്പെട്ടിട്ടില്ല എന്ന സർട്ടിഫിക്കറ്റ് ആവശ്യമുണ്ട്..</span></div>
<div class="pcc-line pcc-justify"><span>ആയതിനാൽ ടി സർട്ടിഫിക്കറ്റ് അനുവദിച്ച് തരണമെന്ന് താഴ്മയായ് അപേക്ഷിക്കുന്നു.</span></div>
<div class="pcc-line pcc-decl pcc-justify"><span>ഞാൻ ക്രിമിനൽ കേസുകളിലോ മറ്റ് നടപടികളിലോ</span></div>
<div class="pcc-line"><span>ഉൾപ്പെട്ടിട്ടില്ല എന്ന് ഇതിനാൽ സാക്ഷ്യപ്പെടുത്തുന്നു..</span></div>
<div class="pcc-line pcc-vinayam"><span>എന്ന് വിനയപൂർവ്വം</span></div>
<div class="pcc-signblock">
  <div class="pcc-line"><span>പേര്</span>${fill(d.name)}</div>
  <div class="pcc-line pcc-oppu"><span>ഒപ്പ്</span>${sig}</div>
  <div class="pcc-line pcc-phone"><span>ഫോൺ</span>${fill(d.mobile)}</div>
</div>
<div class="pcc-line pcc-place"><span>സ്ഥലം</span>${fill(d.place)}</div>
<div class="pcc-line pcc-place"><span>തീയതി</span>${fill(date)}</div>`];
}
