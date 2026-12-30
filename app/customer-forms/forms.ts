import type { SuggestionListName } from "./suggestions";

export type FormType = "income-affidavit" | "police-clearance" | "ration-card-reduction" | "non-creamy-layer";

export type FieldType =
  | "text" | "tel" | "number" | "radio" | "select"
  | "counts" | "income" | "family" | "members" | "signature" | "review";

export interface StepDef {
  key: string;
  label: string;      // Malayalam-first question
  labelEn: string;
  type: FieldType;
  options?: string[];
  placeholder?: string;
  translit?: boolean; // Malayalam typing suggestions
  suggestions?: SuggestionListName; // tap-to-fill list (suggestions.ts); free text always allowed
  inputMode?: "text" | "tel" | "numeric";
  optional?: boolean; // may be left blank (prints blank/— in the exact format)
  showIf?: { key: string; equals: string | string[] }; // conditional step
}

export interface FormDef {
  type: FormType;
  name: string;
  nameMl: string;
  descMl: string;
  steps: StepDef[];
}

export type FormData = Record<string, any>;

const t = (key: string, label: string, labelEn: string, extra: Partial<StepDef> = {}): StepDef =>
  ({ key, label, labelEn, type: "text", translit: true, ...extra });


/** NCL parent block (rows 6–17 for പിതാവ്, then the same for മാതാവ്). */
function parentSteps(prefix: "father" | "mother", who: string): StepDef[] {
  const poss = who === "പിതാവ്" ? "പിതാവിന്റെ" : "മാതാവിന്റെ";
  const k = (n: string) => `${prefix}${n}`;
  return [
    t(k("Name"), `${poss} പേര് എന്താണ്?`, `${who} name`),
    t(k("BornPlace"), `${who} ജനിച്ചു വളർന്ന താലൂക്ക്, വില്ലേജ് ഏതാണ്?`, `${who} born/raised taluk, village`,
      { placeholder: "ഉദാ: തിരൂരങ്ങാടി താലൂക്ക്, എടയൂർ വില്ലേജ്" }),
    t(k("ReligionCaste"), `${poss} മതം, ജാതി ഏതാണ്?`, `${who} religion, caste`),
    { key: k("Deceased"), label: `${who} മരണപ്പെട്ടയാളാണോ?`, labelEn: `${who} deceased?`, type: "radio", options: ["അതെ", "അല്ല"] },
    { key: k("Pensioner"), label: `${who} പെൻഷണറാണോ?`, labelEn: `${who} pensioner?`, type: "radio", options: ["അതെ", "അല്ല"],
      showIf: { key: k("Deceased"), equals: "അല്ല" } },
    t(k("Occupation"), `${poss} തൊഴിൽ എന്താണ്?`, `${who} occupation`,
      { optional: true, placeholder: "സർക്കാർ/പൊതുമേഖല/ഡിഫൻസ് ആണെങ്കിൽ വകുപ്പും തസ്തികയും; ഇല്ലെങ്കിൽ ഒഴിച്ചിടുക" }),
    { key: k("WorkLocation"), label: `${who} തൊഴിൽ ചെയ്യുന്നത് സ്വദേശത്താണോ വിദേശത്താണോ?`, labelEn: `${who} work location`,
      type: "radio", options: ["സ്വദേശത്ത്", "വിദേശത്ത്"], optional: true,
      showIf: { key: k("Deceased"), equals: "അല്ല" } },
    t(k("ServiceEntry"), `${who} സർവ്വീസിൽ പ്രവേശിച്ച തസ്തിക, വകുപ്പ് ഏതാണ്?`, `${who} service entry post, department`,
      { optional: true, showIf: { key: k("Pensioner"), equals: "അതെ" } }),
    t(k("Retirement"), `${who} റിട്ടയർ ചെയ്തപ്പോൾ വഹിച്ച തസ്തിക, വകുപ്പ് ഏതാണ്?`, `${who} retirement post, department`,
      { optional: true, showIf: { key: k("Pensioner"), equals: "അതെ" } }),
    t(k("MonthlyIncome"), `${who}ക്ക് തൊഴിലിൽ നിന്ന് ലഭിക്കുന്ന മാസ വരുമാനം എത്ര രൂപയാണ്?`, `${who} monthly income (₹)`,
      { translit: false, inputMode: "numeric", optional: true, placeholder: "ഉദാ: 25000" }),
    { key: k("ItReturn"), label: `${who} ഇൻകം ടാക്സ് റിട്ടേൺ ഫയൽ ചെയ്യുന്നയാളാണോ?`, labelEn: `${who} income-tax return filer?`,
      type: "radio", options: ["അതെ", "അല്ല"] },
    t(k("TotalLand"), `${who}ക്ക് എല്ലാ വില്ലേജുകളിലും ആകെ കൈവശമുള്ള ഭൂമിയുടെ വിസ്തീർണ്ണം എത്രയാണ്?`, `${who} total land in all villages`,
      { optional: true, placeholder: "ഉദാ: 25 സെന്റ്; ഇല്ലെങ്കിൽ ഒഴിച്ചിടുക" }),
  ];
}

export const FORMS: Record<FormType, FormDef> = {
  "income-affidavit": {
    type: "income-affidavit",
    name: "Income Affidavit",
    nameMl: "വരുമാന സർട്ടിഫിക്കറ്റ് അഫിഡവിറ്റ്",
    descMl: "വരുമാന സർട്ടിഫിക്കറ്റിനുള്ള സത്യപ്രസ്താവന",
    steps: [
      t("name", "നിങ്ങളുടെ പേര് എന്താണ്?", "Your name"),
      t("fatherName", "പിതാവിന്റെ / രക്ഷാകർത്താവിന്റെ പേര് എന്താണ്?", "Father / guardian name"),
      { key: "relation", label: "നിങ്ങൾ അദ്ദേഹത്തിന്റെ മകനാണോ മകളാണോ?", labelEn: "Relation (son/daughter)", type: "radio", options: ["മകൻ", "മകൾ"] },
      t("mobile", "മൊബൈൽ നമ്പർ നൽകുക", "Mobile number", { type: "tel", translit: false, inputMode: "tel", placeholder: "10 അക്ക മൊബൈൽ നമ്പർ" }),
      t("houseName", "വീട്ടുപേര് എന്താണ്?", "House name"),
      t("houseNumber", "വീട്ടു നമ്പർ നൽകുക", "House number", { translit: false, optional: true }),
      t("place", "സ്ഥലം / പോസ്റ്റ് ഏതാണ്?", "Place / Post", { suggestions: "places" }),
      t("village", "വില്ലേജ് ഏതാണ്?", "Village", { suggestions: "villages" }),
      t("yearsResiding", "ഇവിടെ എത്ര വർഷമായി താമസിക്കുന്നു?", "Years residing here", { type: "number", translit: false, inputMode: "numeric" }),
      t("rationCard", "റേഷൻ കാർഡ് നമ്പർ നൽകുക", "Ration card number", { translit: false, optional: true }),
      t("aadhaar", "ആധാർ നമ്പർ നൽകുക", "Aadhaar number", { translit: false, inputMode: "numeric", optional: true }),
      t("voterId", "വോട്ടർ ഐഡി നമ്പർ നൽകുക", "Voter ID number", { translit: false, optional: true }),
      t("purpose", "സർട്ടിഫിക്കറ്റ് എന്ത് ആവശ്യത്തിനാണ്?", "Purpose of certificate", { placeholder: "ഉദാ: സ്കോളർഷിപ്പ്, പെൻഷൻ", suggestions: "purposes" }),
      t("applicationNumber", "അപേക്ഷാ നമ്പർ നൽകുക", "Application number", { translit: false, optional: true }),
      { key: "familyMembers", label: "കുടുംബാംഗങ്ങളുടെ വിവരങ്ങൾ നൽകുക", labelEn: "Family members", type: "family" },
      { key: "ownHouse", label: "സ്വന്തമായി വീടുണ്ടോ?", labelEn: "Own house?", type: "radio", options: ["ഉണ്ട്", "ഇല്ല"] },
      { key: "houseType", label: "വീടിന്റെ തരം ഏതാണ്?", labelEn: "House type", type: "select", optional: true,
        options: ["ഓല", "ഓട്", "ഷീറ്റ്", "ടെറസ് - ഒരു നില", "ടെറസ് - ഇരുനില"],
        showIf: { key: "ownHouse", equals: "ഉണ്ട്" } },
      t("floorArea", "വീടിന്റെ തറ വിസ്തീർണ്ണം എത്രയാണ്?", "Floor area of house", { optional: true, placeholder: "ഉദാ: 850 sq.ft", showIf: { key: "ownHouse", equals: "ഉണ്ട്" } }),
      t("rent", "വാടക എത്ര രൂപയാണ്?", "Rent (₹)", { translit: false, inputMode: "numeric", optional: true, showIf: { key: "ownHouse", equals: "ഇല്ല" } }),
      { key: "ownLand", label: "കുടുംബത്തിന് സ്വന്തമായി ഭൂമിയുണ്ടോ?", labelEn: "Own land?", type: "radio", options: ["ഉണ്ട്", "ഇല്ല"] },
      t("landTotal", "ഭൂമിയുടെ ആകെ വിസ്തീർണ്ണം എത്രയാണ്?", "Total land area", { optional: true, placeholder: "ഉദാ: 10 സെന്റ്", showIf: { key: "ownLand", equals: "ഉണ്ട്" } }),
      t("landAgri", "കൃഷിഭൂമി എത്രയാണ്?", "Agricultural land", { optional: true, placeholder: "ഉദാ: 5 സെന്റ്", showIf: { key: "ownLand", equals: "ഉണ്ട്" } }),
      t("landResidence", "വീട് സ്ഥിതിചെയ്യുന്ന ഭൂമി എത്രയാണ്?", "Residence land", { optional: true, placeholder: "ഉദാ: 5 സെന്റ്", showIf: { key: "ownLand", equals: "ഉണ്ട്" } }),
      t("crop", "ഏത് തരം കൃഷിയാണ് ചെയ്യുന്നത്?", "Type of cultivation", { optional: true, placeholder: "ഉദാ: തെങ്ങ്, റബ്ബർ", showIf: { key: "ownLand", equals: "ഉണ്ട്" } }),
      { key: "ownVehicle", label: "കുടുംബത്തിന് സ്വന്തമായി വാഹനമുണ്ടോ?", labelEn: "Own vehicle?", type: "radio", options: ["ഉണ്ട്", "ഇല്ല"] },
      { key: "vehicleType", label: "വാഹനത്തിന്റെ തരം ഏതാണ്?", labelEn: "Vehicle type", type: "select", optional: true,
        options: ["കാർ", "ബൈക്ക്", "ഓട്ടോ റിക്ഷ", "വാൻ", "ഹെവി വാഹനം"],
        showIf: { key: "ownVehicle", equals: "ഉണ്ട്" } },
      { key: "vehicleUse", label: "വാഹനം എന്തിനാണ് ഉപയോഗിക്കുന്നത്?", labelEn: "Vehicle use", type: "select", optional: true,
        options: ["സ്വകാര്യ വാഹനം", "പാസഞ്ചർ വാഹനം", "ഗുഡ്സ് വാഹനം", "കാരിയർ"],
        showIf: { key: "ownVehicle", equals: "ഉണ്ട്" } },
      { key: "incomeDetails", label: "വരുമാനം സംബന്ധിച്ച വിവരങ്ങൾ നൽകുക", labelEn: "Income details", type: "income" },
      t("documents", "തെളിവിനായി നൽകുന്ന രേഖകൾ ഏതൊക്കെയാണ്?", "Supporting documents", { optional: true, placeholder: "ഉദാ: ശമ്പള സർട്ടിഫിക്കറ്റ്, ബാങ്ക് പാസ് ബുക്ക്" }),
      t("guardianName", "രക്ഷിതാവാണ് ഒപ്പിടുന്നതെങ്കിൽ രക്ഷിതാവിന്റെ പേര് നൽകുക", "Guardian signer name (if guardian signs)", { optional: true }),
      { key: "signature", label: "ഒപ്പ് വരയ്ക്കുക", labelEn: "Signature", type: "signature", optional: true },
      { key: "review", label: "വിവരങ്ങൾ പരിശോധിക്കുക", labelEn: "Review", type: "review" },
    ],
  },
  "police-clearance": {
    type: "police-clearance",
    name: "Police Clearance Certificate",
    nameMl: "പോലീസ് ക്ലിയറൻസ് സർട്ടിഫിക്കറ്റ്",
    descMl: "പോലീസ് ക്ലിയറൻസ് സർട്ടിഫിക്കറ്റിനുള്ള അപേക്ഷ",
    steps: [
      t("policeStation", "ഏത് പോലീസ് സ്റ്റേഷനിലേക്കാണ് അപേക്ഷ?", "Police station name", { suggestions: "policeStations" }),
      t("name", "അപേക്ഷകന്റെ പേര് എന്താണ്?", "Applicant name"),
      { key: "relation", label: "നിങ്ങൾ ആരുടെ മകൻ/മകൾ/ഭാര്യ/ഭർത്താവ് ആണ്?", labelEn: "Relation", type: "radio",
        options: ["മകൻ", "മകൾ", "ഭാര്യ", "ഭർത്താവ്"] },
      t("parentSpouseName", "പിതാവിന്റെ / ഭർത്താവിന്റെ / ഭാര്യയുടെ പേര് എന്താണ്?", "Father / spouse name"),
      t("age", "നിങ്ങളുടെ വയസ്സ് എത്രയാണ്?", "Age", { type: "number", translit: false, inputMode: "numeric" }),
      t("aadhaar", "ആധാർ നമ്പർ നൽകുക", "Aadhaar number", { translit: false, inputMode: "numeric", optional: true }),
      t("houseName", "വീട്ടുപേര് എന്താണ്?", "House name"),
      t("place", "കര / സ്ഥലം ഏതാണ്?", "Kara / Place", { suggestions: "places" }),
      t("village", "വില്ലേജ് ഏതാണ്?", "Village", { suggestions: "villages" }),
      t("taluk", "താലൂക്ക് ഏതാണ്?", "Taluk", { suggestions: "taluks" }),
      t("district", "ജില്ല ഏതാണ്?", "District", { suggestions: "districts" }),
      t("institution", "ജോലി ആവശ്യത്തിനായി സർട്ടിഫിക്കറ്റ് എവിടെയാണ് സമർപ്പിക്കേണ്ടത്?", "Institution / office to submit to"),
      t("mobile", "ഫോൺ നമ്പർ നൽകുക", "Phone number", { type: "tel", translit: false, inputMode: "tel", placeholder: "10 അക്ക മൊബൈൽ നമ്പർ" }),
      { key: "signature", label: "ഒപ്പ് വരയ്ക്കുക", labelEn: "Signature", type: "signature", optional: true },
      { key: "review", label: "വിവരങ്ങൾ പരിശോധിക്കുക", labelEn: "Review", type: "review" },
    ],
  },
  "ration-card-reduction": {
    type: "ration-card-reduction",
    name: "Ration Card Reduction",
    nameMl: "റേഷൻ കാർഡിൽ നിന്ന് അംഗങ്ങളെ ഒഴിവാക്കൽ",
    descMl: "റേഷൻ കാർഡിൽ നിന്ന് അംഗങ്ങളെ നീക്കം ചെയ്യാനുള്ള അപേക്ഷ",
    steps: [
      t("name", "റേഷൻ കാർഡ് ഉടമയുടെ പേര് എന്താണ്?", "Ration card owner name"),
      t("taluk", "താലൂക്ക് ഏതാണ്?", "Taluk", { suggestions: "taluks" }),
      t("village", "വില്ലേജ് ഏതാണ്?", "Village", { suggestions: "villages" }),
      t("rationCard", "റേഷൻ കാർഡ് നമ്പർ നൽകുക", "Ration card number", { translit: false }),
      t("mobile", "മൊബൈൽ നമ്പർ നൽകുക", "Mobile number", { type: "tel", translit: false, inputMode: "tel", placeholder: "10 അക്ക മൊബൈൽ നമ്പർ" }),
      { key: "removeMembers", label: "നീക്കം ചെയ്യേണ്ട അംഗങ്ങളുടെ വിവരങ്ങൾ നൽകുക (പരമാവധി 5 പേർ)", labelEn: "Members to remove (max 5)", type: "members" },
      { key: "signature", label: "ഒപ്പ് വരയ്ക്കുക", labelEn: "Signature", type: "signature", optional: true },
      { key: "review", label: "വിവരങ്ങൾ പരിശോധിക്കുക", labelEn: "Review", type: "review" },
    ],
  },
  "non-creamy-layer": {
    type: "non-creamy-layer",
    name: "Non-Creamy Layer Certificate",
    nameMl: "നോൺ ക്രീമിലെയർ സർട്ടിഫിക്കറ്റ്",
    descMl: "നോൺ ക്രീമിലെയർ സർട്ടിഫിക്കറ്റിനുള്ള സത്യവാങ്മൂലം",
    steps: [
      t("name", "സത്യവാങ്മൂലം സമർപ്പിക്കുന്ന നിങ്ങളുടെ പേര് എന്താണ്?", "Your name (declarant)"),
      t("age", "നിങ്ങളുടെ വയസ്സ് എത്രയാണ്?", "Your age", { type: "number", translit: false, inputMode: "numeric" }),
      t("taluk", "നിങ്ങൾ താമസിക്കുന്ന താലൂക്ക് ഏതാണ്?", "Taluk", { suggestions: "taluks" }),
      t("village", "നിങ്ങൾ താമസിക്കുന്ന വില്ലേജ് ഏതാണ്?", "Village", { suggestions: "villages" }),
      t("address", "നിങ്ങളുടെ മേൽവിലാസം നൽകുക", "Your address", { placeholder: "വീട്ടുപേര്, സ്ഥലം, പോസ്റ്റ്" }),
      t("mobile", "മൊബൈൽ നമ്പർ നൽകുക", "Mobile number", { type: "tel", translit: false, inputMode: "tel", placeholder: "10 അക്ക മൊബൈൽ നമ്പർ" }),
      t("purpose", "സർട്ടിഫിക്കറ്റ് എന്ത് ആവശ്യത്തിനാണ്?", "Purpose of certificate", { placeholder: "ഉദാ: കേന്ദ്ര സർക്കാർ ജോലി, വിദ്യാഭ്യാസം", suggestions: "purposes" }),
      t("applicantName", "സർട്ടിഫിക്കറ്റ് ആവശ്യമുള്ളയാളുടെ പേര് എന്താണ്?", "Applicant name"),
      t("applicantBornPlace", "സർട്ടിഫിക്കറ്റ് ആവശ്യമുള്ളയാൾ ജനിച്ചു വളർന്ന താലൂക്ക്, വില്ലേജ് ഏതാണ്?", "Applicant born/raised taluk, village",
        { placeholder: "ഉദാ: തിരൂരങ്ങാടി താലൂക്ക്, എടയൂർ വില്ലേജ്" }),
      t("applicantReligionCaste", "സർട്ടിഫിക്കറ്റ് ആവശ്യമുള്ളയാളുടെ മതം, ജാതി ഏതാണ്?", "Applicant religion, caste"),
      t("applicantOccupation", "സർട്ടിഫിക്കറ്റ് ആവശ്യമുള്ളയാളുടെ തൊഴിൽ എന്താണ്?", "Applicant occupation", { optional: true }),
      ...parentSteps("father", "പിതാവ്"),
      ...parentSteps("mother", "മാതാവ്"),
      { key: "signature", label: "ഒപ്പ് വരയ്ക്കുക", labelEn: "Signature", type: "signature", optional: true },
      { key: "review", label: "വിവരങ്ങൾ പരിശോധിക്കുക", labelEn: "Review", type: "review" },
    ],
  },
};

export const FORM_TYPES = Object.keys(FORMS) as FormType[];
export const isFormType = (v: string): v is FormType => v in FORMS;

export const RELATIONS = ["അപേക്ഷകൻ/അപേക്ഷക", "ഭാര്യ/ഭർത്താവ്", "പിതാവ്", "മാതാവ്", "മകൻ", "മകൾ", "സഹോദരൻ", "സഹോദരി", "മറ്റുള്ളവർ"];
export const EARNING_CATEGORIES: Array<[string, string]> = [
  ["govt", "സർക്കാർ ജോലി"], ["private", "സ്വകാര്യ ജോലി"], ["business", "കച്ചവടം / ബിസിനസ്"], ["other", "മറ്റുള്ളവ"],
];

/** Income statement §7 rows the customer fills (adults + total auto-derived). */
export const INCOME_FIELDS: Array<[string, string, string]> = [
  ["earningCount", "തൊഴിൽ ചെയ്യുന്നവർ / വരുമാനം ആർജ്ജിക്കുന്നവർ എത്ര", "count"],
  ["technicalCount", "സാങ്കേതിക പരിജ്ഞാനം ആവശ്യമുള്ള തൊഴിൽ ചെയ്യുന്നവർ എത്ര", "count"],
  ["wageCount", "കൂലിപ്പണി, കൈത്തൊഴിൽ, ദിവസക്കൂലി, താത്കാലിക തൊഴിലുകൾ ചെയ്യുന്നവർ എത്ര", "count"],
  ["unableCount", "തൊഴിൽ ചെയ്യാൻ കഴിവില്ലാത്തവർ, തൊഴിൽ പഠിക്കുന്നവർ എത്ര", "count"],
  ["fixedIncome", "ശമ്പളം, പെൻഷൻ മുതലായ സ്ഥിര വരുമാനം (₹)", "amount"],
  ["businessIncome", "കച്ചവടം, വ്യാപാരം, പ്രൊഫഷൻ, വിദേശ വരുമാനം (₹)", "amount"],
];

export function isStepVisible(step: StepDef, data: FormData): boolean {
  if (!step.showIf) return true;
  const v = String(data?.[step.showIf.key] ?? "");
  return Array.isArray(step.showIf.equals) ? step.showIf.equals.includes(v) : v === step.showIf.equals;
}
export function visibleSteps(form: FormDef, data: FormData): StepDef[] {
  return form.steps.filter(s => isStepVisible(s, data));
}

export function emptyData(form: FormDef): FormData {
  const d: FormData = {};
  for (const s of form.steps) {
    if (s.type === "counts") d[s.key] = { govt: "", private: "", business: "", other: "" };
    else if (s.type === "income") d[s.key] = Object.fromEntries(INCOME_FIELDS.map(([k]) => [k, ""]));
    else if (s.type === "family") d[s.key] = [{ name: "", age: "", relation: RELATIONS[0], occupation: "" }];
    else if (s.type === "members") d[s.key] = [{ serialNo: "", name: "", age: "", relation: "" }];
    else if (s.type !== "review") d[s.key] = "";
  }
  return d;
}

/** Human-readable value for Review / inbox. Never raw JSON. */
export function displayValue(step: StepDef, value: any): string {
  if (step.type === "signature") return value ? "ഒപ്പ് നൽകിയിട്ടുണ്ട് ✓" : "ഒപ്പില്ല — print എടുത്ത് കൈകൊണ്ട് ഒപ്പിടാം";
  if (value === undefined || value === null || value === "") return "—";
  if (step.type === "counts") {
    const parts = EARNING_CATEGORIES
      .map(([k, label]) => (Number(value?.[k]) > 0 ? `${label}: ${value[k]}` : ""))
      .filter(Boolean);
    return parts.length ? parts.join(", ") : "ആരുമില്ല";
  }
  if (step.type === "family") {
    return (value as any[]).filter(m => m?.name?.trim() || m?.age || m?.relation || m?.occupation)
      .map(m => `${m.name || "—"}${m.relation || m.age || m.occupation ? ` (${[m.relation, m.age ? `${m.age} വയസ്സ്` : "", m.occupation].filter(Boolean).join(", ")})` : ""}`)
      .join("; ") || "—";
  }
  if (step.type === "members") {
    return (value as any[]).filter(m => m?.name?.trim() || m?.age || m?.relation || m?.serialNo)
      .map(m => `${m.name || "—"}${m.serialNo ? ` (ക്രമ നമ്പർ ${m.serialNo})` : ""}${m.age ? `, ${m.age} വയസ്സ്` : ""}${m.relation ? `, ${m.relation}` : ""}`).join("; ") || "—";
  }
  if (step.type === "income") {
    const num = (k: string) => Number(String(value?.[k] ?? "").replace(/[^0-9]/g, "") || 0);
    const total = num("fixedIncome") + num("businessIncome");
    const parts = INCOME_FIELDS
      .map(([k, label, kind]) => (num(k) > 0
        ? `${label}: ${kind === "amount" ? `₹ ${num(k).toLocaleString("en-IN")}/-` : num(k)}` : ""))
      .filter(Boolean);
    if (total) parts.push(`ആകെ വാർഷിക കുടുംബ വരുമാനം: ₹ ${total.toLocaleString("en-IN")}/-`);
    return parts.length ? parts.join("; ") : "—";
  }
  if (step.key === "annualIncome") {
    const n = Number(String(value).replace(/[^0-9]/g, ""));
    return n ? `₹ ${n.toLocaleString("en-IN")}/-` : String(value);
  }
  return String(value);
}

/**
 * Hard digit caps while typing/pasting (Irfan 2026-12-30): mobile 10,
 * ration card 10, Aadhaar 12 — digits only, stop at the cap. Partial
 * numbers are fine; caps never block Continue.
 */
export function digitCapFor(step: StepDef): number | null {
  if (step.key === "mobile") return 10;
  if (step.key === "rationCard") return 10;
  if (step.key === "aadhaar") return 12;
  return null;
}

/** Apply the hard digit cap (digits only) for capped fields. */
export function capDigits(step: StepDef, value: string): string {
  const cap = digitCapFor(step);
  return cap ? String(value ?? "").replace(/[^0-9]/g, "").slice(0, cap) : value;
}

/**
 * NO mandatory fields (Irfan 2026-12-30): every step in all four forms
 * may be left blank — Continue always goes to the next step and submit
 * always works, including partial family/member rows and skipped
 * signature. Blank prints blank/—/ഇല്ല per each exact format. Kept as
 * the shared client+server hook so both sides agree.
 */
export function validateStep(_step: StepDef, _value: any, _data?: FormData): string | null {
  return null;
}
