/**
 * EXACT Non-Creamy Layer (NCL) Certificate affidavit format, reproduced
 * from Irfan's reference sample (reference-ncl-format.pdf, 2026-12-28):
 * same heading, italic instruction, intro fill lines, rows 1–5 table,
 * parents table rows 6–17 (പിതാവ് / മാതാവ് columns), declaration,
 * തീയതി / പേര് / ഒപ്പ് line, ആവശ്യമായ രേഖകൾ list 1–8 and the
 * "VOMPM OCT 2022" footer. Reference is a large-format scan; fitted to
 * one A4 page like the other exact formats. Typed values sit level with the printed text with only a small
 * ~3px / 1-2pt gap above the intro lines and cell borders (Irfan
 * 2026-12-28: raised values floated above the printed words, lowered back);
 * blank details print "ഇല്ല" per the form's own instruction.
 * Font: Noto Sans Malayalam (loaded locally by the app) — the reference's
 * traditional serif face clipped letter bottoms in html2canvas at this
 * dense A4 size; Sans keeps every letter clear like Irfan asked for Police.
 * Do not restyle.
 */

const esc = (v: any) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const val = (v: any) => esc(String(v ?? "").trim()) || "ഇല്ല";
const money = (v: any) => {
  const n = Number(String(v ?? "").replace(/[^0-9]/g, ""));
  return n ? `₹ ${n.toLocaleString("en-IN")}/-` : "ഇല്ല";
};

export const NCL_STATEMENT_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Malayalam:wght@400;500;600;700;800;900&family=Noto+Serif+Malayalam:wght@400;600;700;800&display=swap');
.ncl-page{width:794px;height:1123px;padding:20px 38px 0;box-sizing:border-box;background:#fff;color:#111;
  font-family:'Noto Sans Malayalam','Noto Serif Malayalam','Nirmala UI',sans-serif;font-size:11.96px;font-weight:600;line-height:1.35;overflow:hidden}
.ncl-head{text-align:center}
.ncl-head .ncl-title{font-size:14.72px;font-weight:800;line-height:1.75}
.ncl-head .ncl-title span{text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:7px}
.ncl-instr{margin-top:2px;font-size:10.12px;font-style:italic;font-weight:600;line-height:1.6}
.ncl-intro{margin-top:8px;font-size:12.42px}
.ncl-line{display:flex;align-items:center;gap:5px;height:26px;white-space:nowrap}
.ncl-line>span:not(.ncl-fill){flex-shrink:0}
.ncl-fill{flex:1 1 auto;min-width:30px;border-bottom:2px solid #111;text-align:center;font-weight:700;
  line-height:1.35;padding-bottom:3px;margin-bottom:0;white-space:nowrap;overflow:hidden}
.ncl-fill.ncl-age{flex:0 0 74px}
.ncl-table{width:100%;border-collapse:collapse;font-size:10.58px;line-height:1.55;margin-top:7px}
.ncl-table th,.ncl-table td{border:1.4px solid #111;padding:4.5px 7px 2.5px;vertical-align:middle;text-align:left}
.ncl-table .ncl-num{width:32px;text-align:center}
.ncl-table .ncl-label{width:298px}
.ncl-table td.ncl-value{font-weight:700}
.ncl-parents-head{margin-top:6px;font-size:13.34px;line-height:1.65;font-weight:800}
.ncl-table2{margin-top:3px}
.ncl-table2 th{font-style:italic;font-weight:700}
.ncl-decl{margin-top:5px;font-size:10.58px;font-style:italic;text-align:justify;text-align-last:center;line-height:1.6}
.ncl-sign{margin-top:6px;display:flex;align-items:flex-end;gap:10px;font-size:12.88px}
.ncl-sign .ncl-fill{font-size:11.96px}
.ncl-sign .ncl-date{flex:0 0 150px}
.ncl-sign .ncl-signer{flex:1 1 auto}
.ncl-sign .ncl-sig{flex:0 0 190px;position:relative;border-bottom:2px solid #111;height:26px}
.ncl-sign .ncl-sig img{position:absolute;left:50%;transform:translateX(-50%);bottom:4px;height:42px;max-width:180px;object-fit:contain}
.ncl-docs-head{margin-top:8px;font-size:12.88px;line-height:1.65;font-weight:800}
.ncl-docs-head span{text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:5px}
.ncl-docs{margin-top:2px;font-size:10.12px;font-weight:600;line-height:1.48;text-align:justify}
.ncl-footer{margin-top:2px;text-align:right;font-size:10.58px;font-weight:600;letter-spacing:.4px}
`;

const fill = (v: any, cls = "") => `<span class="ncl-fill ${cls}">${esc(v) || "&nbsp;"}</span>`;
const row = (n: number, label: string, value: string) =>
  `<tr><td class="ncl-num">${n}</td><td class="ncl-label">${label}</td><td class="ncl-value">${value}</td></tr>`;
const prow = (n: number, label: string, father: string, mother: string) =>
  `<tr><td class="ncl-num">${n}</td><td class="ncl-label">${label}</td>` +
  `<td class="ncl-value">${father}</td><td class="ncl-value">${mother}</td></tr>`;

export function nclStatementPages(d: Record<string, any>): string[] {
  const today = new Date();
  const date = `${String(today.getDate()).padStart(2, "0")}/${String(today.getMonth() + 1).padStart(2, "0")}/${today.getFullYear()}`;
  const parent = (p: "father" | "mother") => ({
    name: val(d[`${p}Name`]),
    born: val(d[`${p}BornPlace`]),
    religion: val(d[`${p}ReligionCaste`]),
    deceased: val(d[`${p}Deceased`]),
    // Pensioner step is skipped when deceased: print അല്ല, never blank.
    pensioner: d[`${p}Deceased`] === "അതെ" && !d[`${p}Pensioner`] ? "അല്ല" : val(d[`${p}Pensioner`]),
    occupation: val(d[`${p}Occupation`]),
    workLocation: val(d[`${p}WorkLocation`]),
    serviceEntry: val(d[`${p}ServiceEntry`]),
    retirement: val(d[`${p}Retirement`]),
    monthlyIncome: money(d[`${p}MonthlyIncome`]),
    itReturn: val(d[`${p}ItReturn`]),
    totalLand: val(d[`${p}TotalLand`]),
  });
  const f = parent("father"), m = parent("mother");
  return [`
<div class="ncl-head">
<div class="ncl-title"><span>നോൺ ക്രീമിലെയർ സർട്ടിഫിക്കറ്റിനായി സമർപ്പിക്കുന്ന അപേക്ഷയിൽ</span><br/>
<span>വില്ലേജ് ഓഫീസർ മുൻപാകെ സമർപ്പിക്കുന്ന സത്യവാങ്മൂലം</span></div>
<div class="ncl-instr">(എല്ലാ കോളങ്ങളും പൂരിപ്പിക്കുക. വിവരങ്ങൾ ഇല്ലാത്ത കോളങ്ങളിൽ ഇല്ല എന്ന് രേഖപ്പെടുത്തുക. 18 വയസ്സ്<br/>
പൂർത്തിയാകാത്ത അപേക്ഷകനാണെങ്കിൽ രക്ഷാകർത്താവ് ഒപ്പുവച്ച് സത്യവാങ്മൂലം സമർപ്പിക്കുക)</div>
</div>
<div class="ncl-intro">
<div class="ncl-line">${fill(d.taluk)}<span>താലൂക്കിൽ</span>${fill(d.village)}<span>വില്ലേജിൽ</span></div>
<div class="ncl-line">${fill(d.address)}<span>എന്ന&nbsp;&nbsp;മേൽവിലാസത്തിൽ</span></div>
<div class="ncl-line"><span>താമസിക്കുന്ന</span>${fill(d.name)}<span>എന്ന ഞാൻ&nbsp; (</span>${fill(d.age, "ncl-age")}<span>വയസ്സ്)&nbsp; വില്ലേജ് ഓഫീസർ</span></div>
<div class="ncl-line"><span>മുൻപാകെ സമർപ്പിക്കുന്ന സത്യവാങ്മൂലം.</span></div>
</div>
<table class="ncl-table"><tbody>
${row(1, "സർട്ടിഫിക്കറ്റ് എന്ത് ആവശ്യത്തിന്", val(d.purpose))}
${row(2, "സർട്ടിഫിക്കറ്റ് ആവശ്യമുള്ളയാളുടെ പേര്", val(d.applicantName || d.name))}
${row(3, "സർട്ടിഫിക്കറ്റ് ആവശ്യമുള്ളയാൾ ജനിച്ചു വളർന്ന താലൂക്ക്, വില്ലേജ്", val(d.applicantBornPlace))}
${row(4, "സർട്ടിഫിക്കറ്റ് ആവശ്യമുള്ളയാളുടെ മതം, ജാതി", val(d.applicantReligionCaste))}
${row(5, "സർട്ടിഫിക്കറ്റ് ആവശ്യമുള്ളയാളുടെ തൊഴിൽ", val(d.applicantOccupation))}
</tbody></table>
<div class="ncl-parents-head">സർട്ടിഫിക്കറ്റ് ആവശ്യമുള്ളയാളുടെ മാതാപിതാക്കളുടെ വിവരങ്ങൾ</div>
<table class="ncl-table ncl-table2">
<thead><tr><th class="ncl-num"></th><th class="ncl-label"></th><th>പിതാവ്</th><th>മാതാവ്</th></tr></thead>
<tbody>
${prow(6, "പേര്", f.name, m.name)}
${prow(7, "ജനിച്ചു വളർന്ന താലൂക്ക്, വില്ലേജ്", f.born, m.born)}
${prow(8, "മതം, ജാതി", f.religion, m.religion)}
${prow(9, "മരണപ്പെട്ടയാളാണോ (അതെ/അല്ല)", f.deceased, m.deceased)}
${prow(10, "പെൻഷണറാണോ (അതെ/അല്ല)", f.pensioner, m.pensioner)}
${prow(11, "തൊഴിൽ<br/>(സർക്കാർ - പൊതുമേഖലാ - ഡിഫൻസ് ജീവനക്കാരനാണെങ്കിൽ വകുപ്പും തസ്തികയും രേഖപ്പെടുത്തുക. മരണപ്പെട്ടയാളാണെങ്കിൽ ചെയ്തു വന്നിരുന്ന തൊഴിൽ രേഖപ്പെടുത്തുക.)", f.occupation, m.occupation)}
${prow(12, "തൊഴിൽ ചെയ്യുന്നത് സ്വദേശത്തോ വിദേശത്തോ", f.workLocation, m.workLocation)}
${prow(13, "ജീവനക്കാരൻ/പെൻഷണറാണെങ്കിൽ സർവ്വീസിൽ പ്രവേശിച്ച തസ്തിക, വകുപ്പ്", f.serviceEntry, m.serviceEntry)}
${prow(14, "പെൻഷണറാണെങ്കിൽ റിട്ടയർ ചെയ്തപ്പോൾ വഹിച്ച തസ്തിക, വകുപ്പ്", f.retirement, m.retirement)}
${prow(15, "തൊഴിലിൽ നിന്ന് ലഭിക്കുന്ന മാസ വരുമാനം (രൂപ)", f.monthlyIncome, m.monthlyIncome)}
${prow(16, "ഇൻകം ടാക്സ് റിട്ടേൺ ഫയൽ ചെയ്യുന്നയാളാണോ (അതെ/അല്ല)", f.itReturn, m.itReturn)}
${prow(17, "എല്ലാ വില്ലേജുകളിലും ആകെ കൈവശമുള്ള ഭൂമിയുടെ വിസ്തീർണ്ണം", f.totalLand, m.totalLand)}
</tbody></table>
<div class="ncl-decl">മേൽ പ്രസ്താവിച്ച വിവരങ്ങൾ എന്റെ അറിവിലും ഉത്തമവിശ്വാസത്തിലും ശരിയാണ് എന്ന വിവരം സത്യവാങ്മൂലം ചെയ്യുന്നു. വാസ്തവവിരുദ്ധമായി എന്തെങ്കിലും പ്രസ്താവന കണ്ടെത്തിയാൽ സർട്ടിഫിക്കറ്റ് റദ്ദുചെയ്യുന്നതാണെന്നും ആയത് സംബന്ധിച്ച ശിക്ഷാനടപടികൾക്ക് ഞാൻ വിധേയനുമാണ് എന്ന് എനിക്ക് ബോധ്യമുള്ളതുമാണ്.</div>
<div class="ncl-sign"><span>തീയതി</span>${fill(date, "ncl-date")}<span>പേര്</span>${fill(d.name, "ncl-signer")}<span>ഒപ്പ്</span><span class="ncl-sig">${d.signature ? `<img src="${esc(d.signature)}" alt=""/>` : ""}</span></div>
<div class="ncl-docs-head"><span>ആവശ്യമായ രേഖകൾ</span></div>
<div class="ncl-docs">1. സർട്ടിഫിക്കറ്റ് ആവശ്യമുള്ളയാളുടെ ആധാർ പകർപ്പ് 2. സർട്ടിഫിക്കറ്റ് ആവശ്യമുള്ളയാളുടെയും മാതാപിതാക്കളുടെയും സ്കൂൾ സർട്ടിഫിക്കറ്റുകൾ 3. റേഷൻ കാർഡ് 4. സർട്ടിഫിക്കറ്റ് ആവശ്യമുള്ളയാളുടെ മാതാപിതാക്കളുടെ എല്ലാ വില്ലേജിലെയും ഭൂനികുതി രസീതുകൾ 5. മാതാപിതാക്കൾ ബിസിനസ്സ്/പ്രൊഫഷണൽ വിഭാഗമാണെങ്കിൽ കഴിഞ്ഞ മൂന്ന് വർഷത്തെ ഇൻകം ടാക്സ് റിട്ടേൺ 6. മാതാപിതാക്കൾ സർക്കാർ/പൊതുമേഖല/ഡിഫൻസ് ജീവനക്കാരാണെങ്കിൽ തസ്തിക സൂചിപ്പിക്കുന്ന സാലറി സ്ലിപ്പ്/രേഖ. 7. മാതാപിതാക്കൾ പെൻഷണർമാരാണെങ്കിൽ അവസാനം വഹിച്ച തസ്തിക കാണിക്കുന്ന രേഖ 8. മാതാപിതാക്കൾ എ, ബി ക്ലാസ്സിൽ പെട്ട ജീവനക്കാരാണെങ്കിൽ ഓഫീസ് മേധാവിയിൽ നിന്ന് ലഭ്യമാക്കിയ സർവ്വീസ് സർട്ടിഫിക്കറ്റ്.</div>
<div class="ncl-footer">VOMPM OCT 2022</div>`];
}
