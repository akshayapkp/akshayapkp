/**
 * EXACT Ration Card Reduction format (സമ്മതപത്രം consent letter),
 * reproduced from Irfan's reference sample (reference-ration-format.pdf,
 * 2026-12-28): same wording, dotted fill-in lines, 5-row members table,
 * margins, font style/size and spacing. Typed values sit level with the printed text with only a small
 * ~3px / 1-2pt gap above the dotted lines (lowered back 2026-12-28,
 * like Police/NCL, so they do not float above the printed words and
 * letter bottoms are not cut by the dots). Do not restyle.
 */

const esc = (v: any) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const RATION_STATEMENT_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Noto+Serif+Malayalam:wght@400;600;700;800&display=swap');
.rc-page{width:794px;height:1123px;padding:54px 64px 0;box-sizing:border-box;background:#fff;color:#111;
  font-family:'Noto Serif Malayalam','Noto Sans Malayalam','Nirmala UI',serif;font-size:20px;font-weight:600;line-height:1.3;overflow:hidden}
.rc-head{text-align:center;margin-bottom:40px}
.rc-head span{font-size:27px;font-weight:800;border-bottom:2.5px solid #111;padding-bottom:9px}
.rc-text{padding-left:24px}
.rc-line>span:not(.rc-fill){flex-shrink:0}
.rc-line{display:flex;align-items:center;gap:5px;height:40px;white-space:nowrap}
.rc-fill{flex:1 1 auto;min-width:36px;border-bottom:3px dotted #111;text-align:center;
  line-height:1.3;padding-bottom:3px;margin-bottom:0;white-space:nowrap;overflow:hidden}
.rc-gap{height:20px}
.rc-indent{padding-left:40px}
.rc-justify>span{flex:1;white-space:normal;text-align:justify;text-align-last:justify}
.rc-table{width:100%;border-collapse:collapse;margin-top:26px;font-size:19px}
.rc-table th,.rc-table td{border:1.5px solid #111;padding:4px 8px;text-align:center;vertical-align:middle}
.rc-table th{font-weight:700;height:64px;line-height:1.25}
.rc-table td{height:42px}
.rc-table .rc-name{text-align:left;padding-left:14px}
.rc-close{margin-top:44px;text-align:right;padding-right:96px}
.rc-sig{margin-top:6px;text-align:right;padding-right:64px}
.rc-sig img{height:58px;max-width:240px;object-fit:contain;margin-left:auto}
`;

const fill = (v: any) => `<span class="rc-fill">${esc(v) || "&nbsp;"}</span>`;

export function rationStatementPages(d: Record<string, any>): string[] {
  const members = (Array.isArray(d.removeMembers) ? d.removeMembers : [])
    .filter((m: any) => m?.name?.trim() || m?.age || m?.relation || m?.serialNo).slice(0, 5);
  const rows = Array.from({ length: 5 }, (_, i) => {
    const m = members[i] || {};
    return `<tr><td>${i + 1}</td><td>${esc(m.serialNo)}</td>` +
      `<td class="rc-name">${esc(m.name)}</td><td>${esc(m.age)}</td><td>${esc(m.relation)}</td></tr>`;
  }).join("");
  return [`
<div class="rc-head"><span>സമ്മതപത്രം</span></div>
<div class="rc-text">
<div class="rc-line">${fill(d.taluk)}<span>താലൂക്ക് സപ്ലൈ ഓഫീസർക്ക്,</span></div>
<div class="rc-line">${fill(d.taluk)}<span>താലൂക്കിൽ</span>${fill(d.village)}<span>വില്ലേജിൽ</span></div>
<div class="rc-line"><span>താമസിക്കുന്ന</span>${fill(d.rationCard)}<span>നമ്പർ റേഷൻ കാർഡ് ഉടമ</span></div>
<div class="rc-line">${fill(d.name)}<span>ബോധിപ്പിക്കുന്നത്.</span></div>
<div class="rc-gap"></div>
<div class="rc-line"><span>സാർ,</span></div>
<div class="rc-line rc-indent"><span>എന്റെ പേരിലുള്ള</span>${fill(d.rationCard)}<span>നമ്പർ റേഷൻ കാർഡിൽ</span></div>
<div class="rc-line rc-justify"><span>നിന്നും താഴെ പറയുന്നവരെ നീക്കംചെയ്ത് അവർക്ക്</span></div>
<div class="rc-line rc-justify"><span>പുതിയ കാർഡ് ഉണ്ടാക്കുന്നതിന് / മാറ്റുന്നതിന് എനിക്ക്</span></div>
<div class="rc-line"><span>പൂർണ്ണ സമ്മതമാണ്.</span></div>
</div>
<table class="rc-table">
<thead><tr><th style="width:74px">Mem<br/>ID</th><th style="width:74px">ക്രമ<br/>നമ്പർ</th><th>പേര്</th><th style="width:82px">വയസ്സ്</th><th style="width:150px">ബന്ധം</th></tr></thead>
<tbody>${rows}</tbody>
</table>
<div class="rc-close">വിശ്വസ്തതയോടെ,</div>${typeof d.signature === "string" && d.signature.startsWith("data:image/") ? `<div class="rc-sig"><img src="${d.signature}" alt=""/></div>` : ""}`];
}
