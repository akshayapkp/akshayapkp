/**
 * EXACT Income Certificate Statement template.
 *
 * This is the existing Affidavit/Form Writer (IncomeAffidavitTool) document
 * template, extracted verbatim — same wording, layout, font, sizes, borders
 * and signature block — so the Customer Forms Income PDF (preview, final
 * download and print) is visually identical to the existing tool's output.
 * Do not restyle: Irfan asked for exactly as it is there (2026-12-28),
 * including the section numbering (7 -> 9) and the blank signature line.
 *
 * Both the old staff tool (IncomeAffidavitTool docPage) and the new
 * Customer Forms PDF generator render from this one template.
 */

export const STATEMENT_MEMBERS: Array<[string, string]> = [
  ["Applicant", "അപേക്ഷകൻ/അപേക്ഷക"], ["Spouse", "ഭാര്യ/ഭർത്താവ്"], ["Father", "പിതാവ്"], ["Mother", "മാതാവ്"],
  ["Child 1", "മകൻ/മകൾ - 1"], ["Child 2", "മകൻ/മകൾ - 2"], ["Sibling 1", "സഹോദരൻ/സഹോദരി - 1"],
  ["Sibling 2", "സഹോദരൻ/സഹോദരി - 2"], ["Dependants / others", "ആശ്രയിച്ചു കഴിയുന്നവർ/മറ്റുള്ളവർ"],
];

export interface StatementMember { name: string; age: string; job: string }

export interface IncomeStatementData {
  village: string; place: string; house: string; parent: string; rel: string;
  applicant: string; mobile: string; years: string; houseno: string; ration: string;
  aadhaar: string; voter: string; purpose: string; appno: string; fam_total: string;
  own_house: string; house_type: string; floor_area: string; rent: string;
  land_total: string; land_agri: string; land_res: string; crop: string;
  has_vehicle: string; veh_type: string; veh_use: string;
  inc_adult: string; inc_earning: string; inc_tech: string; inc_wage: string;
  inc_dis: string; inc_fixed: string; inc_biz: string; inc_total: string;
  docs: string; sign_place: string; sign_date: string; signer: string;
  signature?: string; // optional drawn signature (data URL); absent = blank hand-sign line, as before
  members: StatementMember[]; // fixed 9 slots, STATEMENT_MEMBERS order
}

const esc = (v: any) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const F = (v: string) => esc(v) || "____________________________";
const money = (v: string) => {
  const n = v.replace(/[^0-9]/g, "");
  return n ? `₹ ${Number(n).toLocaleString("en-IN")}/-` : v;
};
const dateFmt = (v: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
};

/** Verbatim document CSS from IncomeAffidavitTool (screen/PDF rendering). */
export const INCOME_STATEMENT_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Malayalam:wght@400;500;600;700;800;900&display=swap');
.ia-page{width:210mm;height:297mm;min-height:0;max-height:297mm;overflow:hidden;padding:10mm 12mm;background:#fff;box-sizing:border-box;color:#111;font-family:'Noto Sans Malayalam','Nirmala UI',Arial,sans-serif}
.ia-doc-title{text-align:center;font-weight:800;font-size:18px;line-height:1.5}
.ia-doc-sub{text-align:center;font-size:11px;margin:4px 0 11px}
.ia-doc-p{font-size:12.5px;line-height:1.65;text-align:justify;margin:9px 0}
.ia-doc-head{font-size:11.5px;font-weight:800;margin:7px 0 4px;padding:4px 5px;border-bottom:1px solid #334155}
.ia-doc-table{width:100%;border-collapse:collapse;font-size:10.5px;break-inside:avoid}
.ia-doc-table td,.ia-doc-table th{border:1px solid #334155;padding:5px 5px;vertical-align:top}
.ia-doc-table .n{width:30px;text-align:center}
.ia-doc-table .a{text-align:left}
.ia-doc-table small{display:block;color:#64748b;font-size:8px}
.ia-note{font-size:8px!important;text-align:center}
.ia-doc-small{font-size:8.5px;margin-bottom:3px}
.ia-doc-box{border:1px solid #334155;min-height:46px;padding:7px;font-size:10.5px}
.ia-doc-decl{text-align:center;font-weight:900;margin:13px 0 6px}
.ia-sign{display:flex;justify-content:space-between;gap:25px;margin-top:30px;font-size:10.5px}
.ia-sign-right{text-align:center;min-width:210px}
.ia-sigline{height:20px;border-bottom:1px solid #111;position:relative}
.ia-sigimg{position:absolute;left:50%;transform:translateX(-50%);bottom:2px;height:44px;max-width:96%;object-fit:contain}
.ia-foot{margin-top:26px;font-size:9.5px}
.ia-dash{border-top:1px dashed #64748b;margin-bottom:6px}
`;

/** The two A4 pages, byte-for-byte the existing tool's docPage markup. */
export function incomeStatementPages(form: IncomeStatementData): [string, string] {
  const land = (form.land_agri || form.land_res)
    ? `കൃഷിഭൂമി: ${form.land_agri || "—"} / വാസഗൃഹം: ${form.land_res || "—"}` : "";
  const ids = ([["വീട്ടു നം", form.houseno], ["റേഷൻ കാർഡ് നം", form.ration],
    ["ആധാർ കാർഡ് നം", form.aadhaar], ["വോട്ടർ ഐഡി നം.", form.voter]] as Array<[string, string]>)
    .filter(x => x[1]).map(x => `${x[0]} ${esc(x[1])}`).join(" • ") || "—";
  const q = (rows: Array<[number, string, string]>) =>
    `<table class="ia-doc-table"><tbody>${rows.map(r =>
      `<tr><td class="n">${r[0]}</td><td>${r[1]}</td><td class="a">${esc(r[2]) || "—"}</td></tr>`).join("")}</tbody></table>`;

  const page1 = `<div class="ia-doc-title">വരുമാന സർട്ടിഫിക്കറ്റിനുള്ള അപേക്ഷയിൽ അന്വേഷണ ഉദ്യോഗസ്ഥൻ<br/>മുൻപാകെ അപേക്ഷകൻ നൽകുന്ന സ്റ്റേറ്റ്മെന്റ്</div>
<div class="ia-doc-sub">(അപേക്ഷകൻ മൈനറാണെങ്കിൽ രക്ഷാകർത്താവ് നൽകണം)</div>
<p class="ia-doc-p">${F(form.village)} വില്ലേജിൽ ${F(form.place)} എന്ന സ്ഥലത്ത് ${F(form.house)} എന്ന വീട്ടിൽ ${F(form.parent)} <b>${esc(form.rel) || "മകൻ/മകൾ"}</b> ${F(form.applicant)} (മൊബൈൽ നമ്പർ ${F(form.mobile)}) നൽകുന്ന സ്റ്റേറ്റ്മെന്റ്.</p>
<p class="ia-doc-p"><b>1.</b> ഞാനുൾപ്പെടുന്ന കുടുംബം ഈ വില്ലേജിൽ ${F(form.years)} വർഷമായി സ്ഥിരമായി താമസിച്ചു വരുന്നു.<br/>[${ids}]</p>
<p class="ia-doc-p"><b>2.</b> എനിക്ക് ${F(form.purpose)} ആവശ്യത്തിനായി വരുമാന സർട്ടിഫിക്കറ്റ് ആവശ്യമുണ്ട്. അപേക്ഷാ നമ്പർ ${F(form.appno)} ആണ്.</p>
<p class="ia-doc-p"><b>3.</b> എന്റെ കുടുംബാംഗങ്ങളുടെ വിവരം ചുവടെ ചേർക്കുന്നു.</p>
<table class="ia-doc-table"><thead><tr><th></th><th>അംഗങ്ങളുടെ വിവരം</th><th>പേര്</th><th>വയസ്സ്</th><th>തൊഴിൽ/പ്രവൃത്തി</th></tr></thead><tbody>
${STATEMENT_MEMBERS.map((m, i) => {
    const fm = form.members[i] || { name: "", age: "", job: "" };
    return `<tr><td class="n">${i + 1}</td><td>${m[0]}<small>${m[1]}</small></td><td class="a">${esc(fm.name) || "—"}</td><td class="a">${esc(fm.age) || "—"}</td><td class="a">${esc(fm.job) || "—"}</td></tr>`;
  }).join("\n")}
<tr><td colspan="2"><b>ആകെ എണ്ണം</b></td><td class="a" colspan="3">${esc(form.fam_total) || (form.members.filter(m => m.name).length ? String(form.members.filter(m => m.name).length) : "—")}</td></tr></tbody></table>
<div class="ia-doc-head">4. താമസ സ്ഥലം സംബന്ധിച്ച വിവരങ്ങൾ</div>${q([[1, "കുടുംബത്തിന് സ്വന്തമായി വീടുണ്ടോ", form.own_house], [2, "വീടിന്റെ തരം (ഓല, ഓട്, ഷീറ്റ്, ടെറസ് - ഒരു നില, ഇരുനില)", form.house_type], [3, "വീടിന്റെ തറ വിസ്തീർണ്ണം", form.floor_area], [4, "വാടക വീടാണെങ്കിൽ വാടക എത്ര", form.rent]])}
<div class="ia-doc-head">5. കുടുംബാംഗങ്ങളുടെ കൈവശത്തിലുള്ള ഭൂമിയുടെ വിവരണം</div>${q([[1, "കുടുംബാംഗങ്ങളുടെ കൈവശത്തിലുള്ള ഭൂമിയുടെ ആകെ വിസ്തീർണ്ണം", form.land_total], [2, "കൃഷിഭൂമിയെത്ര, വാസഗൃഹം സ്ഥിതിചെയ്യുന്ന ഭൂമിയെത്ര", land], [3, "കൃഷി ഭൂമിയാണെങ്കിൽ ഏതു തരം കൃഷിയാണ് ചെയ്തു വരുന്നത്", form.crop]])}
<div class="ia-doc-head">6. കുടുംബാംഗങ്ങളുടെ ഉടമസ്ഥതയിലുള്ള വാഹനങ്ങളുടെ വിവരം</div>${q([[1, "കുടുംബാംഗങ്ങളുടെ ഉടമസ്ഥതയിൽ വാഹനങ്ങൾ ഉണ്ടോ", form.has_vehicle], [2, "വാഹനത്തിന്റെ തരം (കാർ, ബൈക്ക്, ഓട്ടോ റിക്ഷ, വാൻ, ഹെവി വാഹനം)", form.veh_type], [3, "സ്വകാര്യ വാഹനമോ, പാസഞ്ചർ വാഹനമോ, ഗുഡ്സ് വാഹനമോ, കാരിയറോ", form.veh_use]])}`;

  const incomeRows: Array<[string, string]> = [
    ["കുടുംബാംഗങ്ങളിൽ പ്രായപൂർത്തിയായവർ എത്ര", form.inc_adult],
    ["തൊഴിൽ ചെയ്യുന്നവർ / വരുമാനം ആർജ്ജിക്കുന്നവർ എത്ര", form.inc_earning],
    ["സാങ്കേതിക പരിജ്ഞാനം ആവശ്യമുള്ള തൊഴിൽ ചെയ്യുന്നവർ എത്ര", form.inc_tech],
    ["കൂലിപ്പണി, കൈത്തൊഴിൽ, ദിവസക്കൂലി, താത്കാലിക തൊഴിലുകൾ ചെയ്യുന്നവർ എത്ര", form.inc_wage],
    ["തൊഴിൽ ചെയ്യാൻ കഴിവില്ലാത്തവർ, തൊഴിൽ പഠിക്കുന്നവർ ഉണ്ടെങ്കിൽ എത്ര", form.inc_dis],
    ["ശമ്പളം, പെൻഷൻ മുതലായ സ്ഥിര വരുമാനം ഉള്ളവർ എത്ര", form.inc_fixed ? money(form.inc_fixed) : ""],
    ["കച്ചവടം, വ്യാപാരം, പ്രൊഫഷൻ, വിദേശ വരുമാനം ലഭിക്കുന്നവർ എത്ര", form.inc_biz ? money(form.inc_biz) : ""],
    ["ആകെ വാർഷിക കുടുംബ വരുമാനം എത്ര", form.inc_total ? money(form.inc_total) : ""],
  ];
  const page2 = `<div class="ia-doc-head" style="margin-top:0">7. വരുമാനം സംബന്ധിച്ച വിവരങ്ങൾ</div><table class="ia-doc-table"><tbody>
${incomeRows.map((r, i) => `<tr><td class="n">${i + 1}</td><td style="width:60%">${r[0]}</td><td class="a">${esc(r[1]) || "—"}</td></tr>`).join("\n")}<tr><td colspan="3" class="ia-note">(എല്ലാ കുടുംബാംഗങ്ങളും കഴിഞ്ഞ ഒരു വർഷം എല്ലാ സ്രോതസ്സുകളിൽ നിന്നും ആർജ്ജിച്ച വരുമാനം കൂട്ടിയെടുത്ത് ആകെ തുക എഴുതണം.)</td></tr></tbody></table>
<div class="ia-doc-head">9. തെളിവിനായി നൽകിയിട്ടുള്ള രേഖകളുടെ വിവരം</div><div class="ia-doc-small">(ശമ്പള സർട്ടിഫിക്കറ്റ്, ബാങ്ക് സ്റ്റേറ്റ്മെന്റ്, ആദായനികുതി റിട്ടേൺ, ബാങ്ക് പാസ് ബുക്ക്, കരം അടച്ച രസീത് തുടങ്ങിയവ)</div><div class="ia-doc-box">${esc(form.docs)}</div>
<div class="ia-doc-decl">സത്യപ്രസ്താവന</div><p class="ia-doc-p">മുകളിൽ നൽകിയിട്ടുള്ള വിവരങ്ങൾ പൂർണ്ണവും, ശരിയും, സത്യവുമാകുന്നു. ആയതിന് വിരുദ്ധമായി തെളിയുന്നതു വഴി സർക്കാരിനോ മറ്റാർക്കെങ്കിലുമോ എന്തെങ്കിലും കഷ്ടനഷ്ടങ്ങൾക്ക് ഇടവരികയാണെങ്കിൽ ആയത് എന്നിൽ നിന്നും ഈടാക്കുന്നതിനും, തെറ്റായ വിവരങ്ങളുടെ അടിസ്ഥാനത്തിൽ നൽകാനിടയായ സർട്ടിഫിക്കറ്റ് റദ്ദു ചെയ്യുന്നതിനും ആയതു വഴി ലഭിച്ച എല്ലാ ആനുകൂല്യങ്ങളും റദ്ദു ചെയ്യുന്നതിനും എനിക്ക് പൂർണ്ണ സമ്മതമാണ്.</p>
<div class="ia-sign"><div>സ്ഥലം - ${esc(form.sign_place) || esc(form.place) || "____________"}<br/>തീയതി - ${esc(dateFmt(form.sign_date)) || "____________"}</div><div class="ia-sign-right"><div class="ia-sigline">${form.signature?.startsWith("data:image/") ? `<img class="ia-sigimg" src="${form.signature}" alt=""/>` : ""}</div><b>${esc(form.signer) || esc(form.applicant) || "________________"}</b><div>അപേക്ഷകന്റെ / രക്ഷിതാവിന്റെ പേരും ഒപ്പും.</div></div></div>
<div class="ia-foot"><div class="ia-dash"></div><div>റിമാർക്ക്: ______________________________</div><div>[അന്വേഷണ ഉദ്യോഗസ്ഥൻ / വില്ലേജ് ഓഫീസർ]</div></div>`;

  return [page1, page2];
}

/** Old staff tool form state (fm_<slot>_name/age/job) -> statement data. */
export function statementFromToolForm(form: Record<string, string>): IncomeStatementData {
  const { ...rest } = form as any;
  return {
    ...rest,
    members: STATEMENT_MEMBERS.map((_, i) => ({
      name: form[`fm_${i}_name`] || "",
      age: form[`fm_${i}_age`] || "",
      job: form[`fm_${i}_job`] || "",
    })),
  } as IncomeStatementData;
}

/** Map wizard family rows (free relation choice) into the fixed 9 slots. */
export function familyToSlots(rows: any[]): StatementMember[] {
  const slots: StatementMember[] = STATEMENT_MEMBERS.map(() => ({ name: "", age: "", job: "" }));
  const put = (idx: number, m: any) => {
    const cur = slots[idx];
    const join = (a: string, b: string) => (a && b ? `${a}; ${b}` : a || b);
    slots[idx] = {
      name: join(cur.name, String(m?.name || "").trim()),
      age: join(cur.age, String(m?.age || "").trim()),
      job: join(cur.job, String(m?.occupation || "").trim()),
    };
  };
  const firstFree = (idxs: number[]) => idxs.find(i => !slots[i].name) ?? 8;
  for (const m of (rows || []).filter((r: any) => r?.name?.trim() || r?.age || r?.relation || r?.occupation)) {
    switch (String(m.relation || "")) {
      case "അപേക്ഷകൻ/അപേക്ഷക": put(0, m); break;
      case "ഭാര്യ/ഭർത്താവ്": put(1, m); break;
      case "പിതാവ്": put(2, m); break;
      case "മാതാവ്": put(3, m); break;
      case "മകൻ": case "മകൾ": put(firstFree([4, 5]), m); break;
      case "സഹോദരൻ": case "സഹോദരി": put(firstFree([6, 7]), m); break;
      default: put(8, m);
    }
  }
  return slots;
}

/** New Customer Forms wizard data -> exact statement data. */
export function statementFromWizard(d: Record<string, any>): IncomeStatementData {
  const s = (v: any) => String(v ?? "").trim();
  const family = (d.familyMembers || []).filter((m: any) => m?.name?.trim() || m?.age || m?.relation || m?.occupation);
  const adults = family.filter((m: any) => Number(m.age) >= 18).length;
  const inc = d.incomeDetails || {};
  const fixed = Number(String(inc.fixedIncome ?? "").replace(/[^0-9]/g, "") || 0);
  const biz = Number(String(inc.businessIncome ?? "").replace(/[^0-9]/g, "") || 0);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return {
    village: s(d.village), place: s(d.place), house: s(d.houseName),
    parent: s(d.fatherName), rel: s(d.relation), applicant: s(d.name),
    mobile: s(d.mobile), years: s(d.yearsResiding), houseno: s(d.houseNumber),
    ration: s(d.rationCard), aadhaar: s(d.aadhaar), voter: s(d.voterId),
    purpose: s(d.purpose), appno: s(d.applicationNumber),
    fam_total: family.length ? String(family.length) : "",
    own_house: s(d.ownHouse),
    house_type: d.ownHouse === "ഉണ്ട്" ? s(d.houseType) : "",
    floor_area: d.ownHouse === "ഉണ്ട്" ? s(d.floorArea) : "",
    rent: d.ownHouse === "ഇല്ല" ? s(d.rent) : "",
    land_total: d.ownLand === "ഉണ്ട്" ? s(d.landTotal) : "",
    land_agri: d.ownLand === "ഉണ്ട്" ? s(d.landAgri) : "",
    land_res: d.ownLand === "ഉണ്ട്" ? s(d.landResidence) : "",
    crop: d.ownLand === "ഉണ്ട്" ? s(d.crop) : "",
    has_vehicle: s(d.ownVehicle),
    veh_type: d.ownVehicle === "ഉണ്ട്" ? s(d.vehicleType) : "",
    veh_use: d.ownVehicle === "ഉണ്ട്" ? s(d.vehicleUse) : "",
    inc_adult: adults ? String(adults) : "",
    inc_earning: s(inc.earningCount), inc_tech: s(inc.technicalCount),
    inc_wage: s(inc.wageCount), inc_dis: s(inc.unableCount),
    inc_fixed: fixed ? String(fixed) : "", inc_biz: biz ? String(biz) : "",
    inc_total: fixed + biz ? String(fixed + biz) : "",
    docs: s(d.documents), sign_place: s(d.place), sign_date: today,
    signer: s(d.guardianName),
    signature: typeof d.signature === "string" && d.signature.startsWith("data:image/") ? d.signature : undefined,
    members: familyToSlots(family),
  };
}
