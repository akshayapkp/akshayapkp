export type FormType = "income-affidavit" | "police-clearance" | "ration-card-reduction";

export type FieldType =
  | "text" | "tel" | "number" | "radio" | "select"
  | "counts" | "family" | "members" | "signature" | "review";

export interface StepDef {
  key: string;
  label: string;      // Malayalam-first question
  labelEn: string;
  type: FieldType;
  options?: string[];
  placeholder?: string;
  translit?: boolean; // Malayalam typing suggestions
  inputMode?: "text" | "tel" | "numeric";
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

export const FORMS: Record<FormType, FormDef> = {
  "income-affidavit": {
    type: "income-affidavit",
    name: "Income Affidavit",
    nameMl: "വരുമാന സർട്ടിഫിക്കറ്റ് അഫിഡവിറ്റ്",
    descMl: "വരുമാന സർട്ടിഫിക്കറ്റിനുള്ള സത്യപ്രസ്താവന",
    steps: [
      t("name", "നിങ്ങളുടെ പേര് എന്താണ്?", "Your name"),
      t("fatherName", "പിതാവിന്റെ പേര് എന്താണ്?", "Father's name"),
      t("mobile", "മൊബൈൽ നമ്പർ നൽകുക", "Mobile number", { type: "tel", translit: false, inputMode: "tel", placeholder: "10 അക്ക മൊബൈൽ നമ്പർ" }),
      t("houseName", "വീട്ടുപേര് എന്താണ്?", "House name"),
      t("houseNumber", "വീട്ടു നമ്പർ നൽകുക", "House number", { translit: false, inputMode: "text" }),
      t("place", "സ്ഥലം / പോസ്റ്റ് ഏതാണ്?", "Place / Post"),
      t("village", "വില്ലേജ് ഏതാണ്?", "Village"),
      t("rationCard", "റേഷൻ കാർഡ് നമ്പർ നൽകുക", "Ration card number", { translit: false }),
      t("yearsResiding", "ഇവിടെ എത്ര വർഷമായി താമസിക്കുന്നു?", "Years residing here", { type: "number", translit: false, inputMode: "numeric" }),
      t("purpose", "സർട്ടിഫിക്കറ്റ് എന്ത് ആവശ്യത്തിനാണ്?", "Purpose of certificate", { placeholder: "ഉദാ: സ്കോളർഷിപ്പ്, പെൻഷൻ" }),
      { key: "ownHouse", label: "സ്വന്തമായി വീടുണ്ടോ?", labelEn: "Own house?", type: "radio", options: ["ഉണ്ട്", "ഇല്ല"] },
      { key: "ownLand", label: "സ്വന്തമായി ഭൂമിയുണ്ടോ?", labelEn: "Own land?", type: "radio", options: ["ഉണ്ട്", "ഇല്ല"] },
      { key: "ownVehicle", label: "സ്വന്തമായി വാഹനമുണ്ടോ?", labelEn: "Own vehicle?", type: "radio", options: ["ഉണ്ട്", "ഇല്ല"] },
      { key: "earningMembers", label: "വരുമാനമുള്ള കുടുംബാംഗങ്ങൾ എത്ര പേർ?", labelEn: "Income-earning members", type: "counts" },
      { key: "familyMembers", label: "കുടുംബാംഗങ്ങളുടെ വിവരങ്ങൾ നൽകുക", labelEn: "Family members", type: "family" },
      t("annualIncome", "കുടുംബത്തിന്റെ വാർഷിക വരുമാനം എത്ര രൂപയാണ്?", "Annual family income (₹)", { type: "number", translit: false, inputMode: "numeric", placeholder: "₹" }),
      { key: "signature", label: "ഒപ്പ് വരയ്ക്കുക", labelEn: "Signature", type: "signature" },
      { key: "review", label: "വിവരങ്ങൾ പരിശോധിക്കുക", labelEn: "Review", type: "review" },
    ],
  },
  "police-clearance": {
    type: "police-clearance",
    name: "Police Clearance Certificate",
    nameMl: "പോലീസ് ക്ലിയറൻസ് സർട്ടിഫിക്കറ്റ്",
    descMl: "പോലീസ് ക്ലിയറൻസ് സർട്ടിഫിക്കറ്റിനുള്ള അപേക്ഷ",
    steps: [
      t("name", "അപേക്ഷകന്റെ പേര് എന്താണ്?", "Applicant name"),
      t("houseName", "വീട്ടുപേര് എന്താണ്?", "House name"),
      t("place", "സ്ഥലം / പോസ്റ്റ് ഏതാണ്?", "Place / Post"),
      t("mobile", "മൊബൈൽ നമ്പർ നൽകുക", "Mobile number", { type: "tel", translit: false, inputMode: "tel", placeholder: "10 അക്ക മൊബൈൽ നമ്പർ" }),
      t("institution", "സർട്ടിഫിക്കറ്റ് ഏത് സ്ഥാപനത്തിലാണ് സമർപ്പിക്കേണ്ടത്?", "Institution / office to submit to"),
      t("purpose", "സർട്ടിഫിക്കറ്റ് എന്ത് ആവശ്യത്തിനാണ്?", "Purpose", { placeholder: "ഉദാ: ജോലി, വിദേശ യാത്ര" }),
      t("policeStation", "പോലീസ് സ്റ്റേഷന്റെ പേര് എന്താണ്?", "Police station name"),
      { key: "signature", label: "ഒപ്പ് വരയ്ക്കുക", labelEn: "Signature", type: "signature" },
      { key: "review", label: "വിവരങ്ങൾ പരിശോധിക്കുക", labelEn: "Review", type: "review" },
    ],
  },
  "ration-card-reduction": {
    type: "ration-card-reduction",
    name: "Ration Card Reduction",
    nameMl: "റേഷൻ കാർഡിൽ നിന്ന് അംഗങ്ങളെ ഒഴിവാക്കൽ",
    descMl: "റേഷൻ കാർഡിൽ നിന്ന് അംഗങ്ങളെ നീക്കം ചെയ്യാനുള്ള അപേക്ഷ",
    steps: [
      t("name", "അപേക്ഷകന്റെ പേര് എന്താണ്?", "Applicant name"),
      t("houseName", "വീട്ടുപേര് എന്താണ്?", "House name"),
      t("place", "സ്ഥലം / പോസ്റ്റ് ഏതാണ്?", "Place / Post"),
      t("rationCard", "റേഷൻ കാർഡ് നമ്പർ നൽകുക", "Ration card number", { translit: false }),
      t("mobile", "മൊബൈൽ നമ്പർ നൽകുക", "Mobile number", { type: "tel", translit: false, inputMode: "tel", placeholder: "10 അക്ക മൊബൈൽ നമ്പർ" }),
      { key: "removeMembers", label: "ഒഴിവാക്കേണ്ട അംഗങ്ങളുടെ വിവരങ്ങൾ നൽകുക", labelEn: "Members to remove", type: "members" },
      { key: "reason", label: "ഒഴിവാക്കാനുള്ള കാരണം എന്താണ്?", labelEn: "Reason", type: "select",
        options: ["വിവാഹം കഴിഞ്ഞു", "മരണപ്പെട്ടു", "മറ്റൊരു കാർഡിലേക്ക് മാറി", "മറ്റ് കാരണങ്ങൾ"] },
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

export function emptyData(form: FormDef): FormData {
  const d: FormData = {};
  for (const s of form.steps) {
    if (s.type === "counts") d[s.key] = { govt: "", private: "", business: "", other: "" };
    else if (s.type === "family") d[s.key] = [{ name: "", age: "", relation: RELATIONS[0], occupation: "" }];
    else if (s.type === "members") d[s.key] = [{ name: "", relation: "" }];
    else if (s.type !== "review") d[s.key] = "";
  }
  return d;
}

/** Human-readable value for Review / inbox. Never raw JSON. */
export function displayValue(step: StepDef, value: any): string {
  if (value === undefined || value === null || value === "") return "—";
  if (step.type === "counts") {
    const parts = EARNING_CATEGORIES
      .map(([k, label]) => (Number(value?.[k]) > 0 ? `${label}: ${value[k]}` : ""))
      .filter(Boolean);
    return parts.length ? parts.join(", ") : "ആരുമില്ല";
  }
  if (step.type === "family") {
    return (value as any[]).filter(m => m?.name?.trim())
      .map(m => `${m.name} (${m.relation}${m.age ? `, ${m.age} വയസ്സ്` : ""}${m.occupation ? `, ${m.occupation}` : ""})`)
      .join("; ") || "—";
  }
  if (step.type === "members") {
    return (value as any[]).filter(m => m?.name?.trim())
      .map(m => `${m.name}${m.relation ? ` (${m.relation})` : ""}`).join("; ") || "—";
  }
  if (step.type === "signature") return value ? "ഒപ്പ് നൽകിയിട്ടുണ്ട് ✓" : "—";
  if (step.key === "annualIncome") {
    const n = Number(String(value).replace(/[^0-9]/g, ""));
    return n ? `₹ ${n.toLocaleString("en-IN")}/-` : String(value);
  }
  return String(value);
}

export function validateStep(step: StepDef, value: any): string | null {
  const required = "ദയവായി ഈ വിവരം നൽകുക";
  switch (step.type) {
    case "review": return null;
    case "signature": return value ? null : "ദയവായി ഒപ്പ് വരയ്ക്കുക";
    case "counts": return null; // zero earners is a valid answer
    case "family": {
      const rows = (value as any[]).filter(m => m?.name?.trim());
      if (!rows.length) return "കുറഞ്ഞത് ഒരു കുടുംബാംഗത്തിന്റെ പേരെങ്കിലും നൽകുക";
      if (rows.some(m => !String(m.age || "").trim())) return "എല്ലാ അംഗങ്ങളുടെയും വയസ്സ് നൽകുക";
      return null;
    }
    case "members": {
      const rows = (value as any[]).filter(m => m?.name?.trim());
      if (!rows.length) return "ഒഴിവാക്കേണ്ട അംഗത്തിന്റെ പേര് നൽകുക";
      if (rows.some(m => !String(m.relation || "").trim())) return "ബന്ധം നൽകുക";
      return null;
    }
    case "tel": {
      const digits = String(value || "").replace(/\D/g, "");
      if (!digits) return required;
      if (digits.length !== 10) return "10 അക്ക മൊബൈൽ നമ്പർ നൽകുക";
      return null;
    }
    default:
      return String(value ?? "").trim() ? null : required;
  }
}
