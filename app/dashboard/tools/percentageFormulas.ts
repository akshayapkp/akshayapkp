/* Per-institution percentage conversion rules.
   Researched 2026-12-29 from university/board regulations and orders
   (official sources preferred). There is NO universal Indian formula:
   several universities changed the rule by scheme/admission year, so
   scheme variants are first-class here and the student's own grade
   card / regulation always prevails over this calculator.

   Confidence labels:
   - "official": stated in a regulation / ordinance / university order.
   - "common": widely used equivalence, not printed as an official rule.
   - "none": no official formula found; estimate shown with a warning. */

export type PercentageMode = "grades" | "marks" | "cgpa";
export type FormulaConfidence = "official" | "common" | "none";

export interface FormulaVariant {
  id: string;
  /** Scheme / regulation label shown in the Scheme select. */
  label: string;
  /** Human formula, e.g. "Percentage = (CGPA − 0.5) × 10". */
  formulaText: string;
  /** percentage = (cgpa - subtract) * factor + add, capped at cap. */
  subtract: number;
  factor: number;
  add: number;
  cap?: number;
  confidence: FormulaConfidence;
  note: string;
  source: string;
}

export interface InstitutionRule {
  name: string;
  defaultMode: PercentageMode;
  variants: FormulaVariant[];
}

const v = (
  id: string,
  label: string,
  formulaText: string,
  subtract: number,
  factor: number,
  add: number,
  confidence: FormulaConfidence,
  note: string,
  source: string,
  cap?: number,
): FormulaVariant => ({ id, label, formulaText, subtract, factor, add, confidence, note, source, cap });

export const INSTITUTION_RULES: InstitutionRule[] = [
  {
    name: "Kerala SSLC",
    defaultMode: "grades",
    variants: [
      v("tgp90", "Grade points (10 subjects)", "Percentage ≈ (Total Grade Points ÷ 90) × 100", 0, 100 / 9, 0, "common",
        "Kerala SSLC certificate-ൽ official percentage ഇല്ല. ഇത് grade-point equivalence estimate മാത്രമാണ്; ഓരോ grade-ഉം 10-mark band ആയതിനാൽ exact marks percentage ആകില്ല.",
        "Kerala SSLC 9-point grading (A+=9 … E=1, max TGP 90); no official % conversion published."),
    ],
  },
  {
    name: "Kerala THSLC",
    defaultMode: "grades",
    variants: [
      v("tgp90", "Grade points (10 subjects)", "Percentage ≈ (Total Grade Points ÷ 90) × 100", 0, 100 / 9, 0, "common",
        "THSLC certificate-ലും official percentage ഇല്ല. Grade-point equivalence estimate മാത്രമാണ്.",
        "Kerala THSLC 9-point grading; no official % conversion published."),
    ],
  },
  {
    name: "Kerala Higher Secondary (+1)",
    defaultMode: "marks",
    variants: [
      v("marks", "Marks (printed on marksheet)", "Percentage = (Obtained ÷ Maximum) × 100", 0, 10, 0, "official",
        "HSE marksheet-ൽ marks ഉണ്ട്; percentage marks-ൽ നിന്ന് തന്നെ കണക്കാക്കുക (+1 മാത്രം സാധാരണ 600, +1+2 ചേർത്ത് 1200).",
        "Kerala HSE: each subject 100 marks/year, grade on combined 200."),
    ],
  },
  {
    name: "Kerala Higher Secondary (+2)",
    defaultMode: "marks",
    variants: [
      v("marks", "Marks (printed on marksheet)", "Percentage = (Obtained ÷ Maximum) × 100", 0, 10, 0, "official",
        "HSE marksheet-ൽ marks ഉണ്ട്; percentage marks-ൽ നിന്ന് തന്നെ കണക്കാക്കുക (+2 മാത്രം സാധാരണ 600, +1+2 ചേർത്ത് 1200).",
        "Kerala HSE: each subject 100 marks/year, grade on combined 200."),
    ],
  },
  {
    name: "CBSE Class X",
    defaultMode: "cgpa",
    variants: [
      v("cbse95", "CGPA (2010–2017 grading era)", "Indicative Percentage = CGPA × 9.5", 0, 9.5, 0, "official",
        "CBSE-യുടെ indicative percentage ആണ്; Board official percentage declare ചെയ്യുന്നില്ല. 2018 മുതൽ marks തന്നെ ഉണ്ട്.",
        "CBSE Circular No.24, 28 May 2010: indicative % = 9.5 × CGPA."),
    ],
  },
  {
    name: "CBSE Class XII",
    defaultMode: "marks",
    variants: [
      v("marks", "Marks (no CGPA)", "Percentage = (Obtained ÷ Maximum) × 100", 0, 10, 0, "official",
        "Class XII-ൽ CGPA ഇല്ല; marks-ൽ നിന്ന് കണക്കാക്കുക (5 subjects = 500, 6 = 600).",
        "CBSE XII is marks-based; Board does not print aggregate %."),
    ],
  },
  {
    name: "KTU",
    defaultMode: "cgpa",
    variants: [
      v("ktu-current", "Current — all schemes (2023 orders)", "Percentage = CGPA × 10", 0, 10, 0, "official",
        "2023 university orders എല്ലാ UG/PG scheme-കൾക്കും ×10 ആക്കി.",
        "KTU U.O.1584/2023, U.O.1867/2023, U.O.3078/2023."),
      v("ktu-2019-old", "B.Tech 2019 — before Jun 2023 order", "Percentage = (CGPA × 10) − 2.5", 0.25, 10, 0, "official",
        "പഴയ grade card-ൽ ഈ formula ആണെങ്കിൽ മാത്രം ഉപയോഗിക്കുക.",
        "KTU B.Tech 2019 R6.21 before U.O.1584/2023."),
      v("ktu-2017", "2017 norm", "Percentage = (CGPA × 10) − 3.75", 0.375, 10, 0, "official",
        "2017 norm; പഴയ രേഖകൾക്ക് മാത്രം.",
        "KTU 2017 conversion norm."),
    ],
  },
  {
    name: "KTU 2019 Regulation",
    defaultMode: "cgpa",
    variants: [
      v("ktu-current", "Current — 2023 orders apply", "Percentage = CGPA × 10", 0, 10, 0, "official",
        "B.Tech 2019-നും 2023 order പ്രകാരം ഇപ്പോൾ ×10 ആണ്.",
        "KTU U.O.1584/2023 amending R6.21."),
      v("ktu-2019-old", "Before Jun 2023 order", "Percentage = (CGPA × 10) − 2.5", 0.25, 10, 0, "official",
        "പഴയ grade card-ൽ ഈ formula ആണെങ്കിൽ മാത്രം.",
        "KTU B.Tech 2019 R6.21 (original)."),
    ],
  },
  {
    name: "Kerala University",
    defaultMode: "cgpa",
    variants: [
      v("ku-pg", "PG CSS Regulations 2020", "Percentage = CGPA × 10", 0, 10, 0, "official",
        "University-ക്ക് ഒറ്റ universal formula ഇല്ല; programme അനുസരിച്ച് മാറും. Official ആവശ്യത്തിന് University Percentage Certificate വാങ്ങുക.",
        "University of Kerala PG CSS Regulations 2020."),
      v("ku-btech", "B.Tech 2020 scheme", "Percentage = (CGPA × 10) − 2.5", 0.25, 10, 0, "official",
        "B.Tech 2020 scheme-ന് മാത്രം.",
        "University of Kerala B.Tech 2020 scheme regulation."),
    ],
  },
  {
    name: "Mahatma Gandhi University (MGU)",
    defaultMode: "cgpa",
    variants: [
      v("mgu", "PG CSS / UG CBCSS / UGP Honours", "Percentage = CGPA × 10", 0, 10, 0, "official",
        "Equivalent Percentage = CGPA × 100 ÷ 10.",
        "MGU PG CSS cl.11; UG CBCSS U.O.15/2018; MGU-UGP 2024."),
    ],
  },
  {
    name: "University of Calicut",
    defaultMode: "cgpa",
    variants: [
      v("cu-current", "Current (2023 order / B.Tech 2024)", "Percentage = CGPA × 10", 0, 10, 0, "official",
        "2023 order-ന് ശേഷം ×10.",
        "Calicut U.O.13085/2023/Admn; B.Tech 2024 U.O.1685/2024/Admn."),
      v("cu-old", "B.Tech 2019 — before Aug 2023", "Percentage = (CGPA − 0.5) × 10", 0.5, 10, 0, "official",
        "പഴയ B.Tech grade card-ന് മാത്രം.",
        "Calicut B.Tech 2019 (original), changed 19 Aug 2023."),
    ],
  },
  {
    name: "Kannur University (CCSS)",
    defaultMode: "cgpa",
    variants: [
      v("kannur-2023", "PG CBCSS — 2023 admission onwards", "Percentage = CGPA × 10", 0, 10, 0, "official",
        "2023 admission മുതൽ ×10.",
        "Kannur PG CBCSS Regulations w.e.f. 2023 admission."),
      v("kannur-2020", "PG CBCSS — 2020 admission", "Percentage = (CGPA × 10) + 5 (max 100)", 0, 10, 5, "official",
        "2020 admission empirical formula; 100-ൽ കൂടില്ല.",
        "Kannur PG CBCSS Regulations w.e.f. 2020 admission.", 100),
    ],
  },
  {
    name: "CUSAT",
    defaultMode: "cgpa",
    variants: [
      v("cusat", "B.Tech 2019/2023/2024, PG CBCS", "Percentage = (CGPA − 0.5) × 10", 0.5, 10, 0, "official",
        "2025 admission മുതൽ ×10 എന്ന് ചില sources പറയുന്നു — grade card/regulation verify ചെയ്യുക.",
        "CUSAT regulations cl.12.5: (CGPA − 0.5) × 10."),
      v("cusat-2025", "2025 admission onwards (verify)", "Percentage = CGPA × 10", 0, 10, 0, "common",
        "2025 മാറ്റം secondary sources മാത്രം; official regulation ഉറപ്പാക്കിയ ശേഷം ഉപയോഗിക്കുക.",
        "Reported 2025 change; not verified in CUSAT regulation text."),
    ],
  },
  {
    name: "Anna University",
    defaultMode: "cgpa",
    variants: [
      v("anna", "R2015/2018/2019/2021/2023/2025", "Percentage = CGPA × 10", 0, 10, 0, "official",
        "Autonomous colleges-ന് സ്വന്തം rules ആകാം.",
        "Anna University regulations (R2021 cl.15.5.3, R2023/R2025 cl.21.10)."),
    ],
  },
  {
    name: "Dr. A.P.J. Abdul Kalam Technical University (AKTU)",
    defaultMode: "cgpa",
    variants: [
      v("aktu-revised", "Revised Ordinance (current)", "Percentage = CGPA × 10", 0, 10, 0, "official",
        "രണ്ട് ordinance versions ഉണ്ട്; consolidated marksheet-ലെ formula തന്നെ ഉറപ്പാക്കുക.",
        "AKTU B.Tech Revised Ordinance 2018-19 cl.15."),
      v("aktu-original", "Original 2018-19 Ordinance", "Percentage = (CGPA − 0.75) × 10", 0.75, 10, 0, "official",
        "ചില marksheets-ൽ ഇപ്പോഴും ഈ formula ആണ്; grade card നോക്കുക.",
        "AKTU B.Tech Ordinance 2018-19 cl.15 (original)."),
    ],
  },
  {
    name: "Bangalore University",
    defaultMode: "cgpa",
    variants: [
      v("bu-general", "General UG (no official formula)", "Percentage ≈ CGPA × 10 (estimate)", 0, 10, 0, "none",
        "University-wide official formula ഇല്ല; marksheet-ൽ printed percentage തന്നെ quote ചെയ്യുക. ഇത് estimate മാത്രം.",
        "BU CGPA bands imply ×10; no conversion rule stated."),
      v("bu-uvce", "UVCE B.Tech CBCS 2021", "Percentage = (CGPA − 0.75) × 10", 0.75, 10, 0, "official",
        "UVCE constituent college B.Tech-ന് മാത്രം.",
        "UVCE B.Tech CBCS 2021 §12.5."),
    ],
  },
  {
    name: "University of Calcutta",
    defaultMode: "cgpa",
    variants: [
      v("calcutta", "UG CCF (2024 notification)", "Percentage = CGPA × 10", 0, 10, 0, "official",
        "CCF UG-ന്; പഴയ dual formula supersede ചെയ്തു.",
        "Calcutta Notification CSR/143/2024."),
    ],
  },
  {
    name: "University of Delhi (UG)",
    defaultMode: "cgpa",
    variants: [
      v("du-ugcf", "UGCF-2022 / NEP (2022-23 onwards)", "Percentage = Grand CGPA × 10", 0, 10, 0, "official",
        "UGCF graduating batches-ന് ×10.",
        "DU Notification CNC-II/093/1(22)/2022-23."),
      v("du-cbcs", "CBCS (pre-UGCF)", "Percentage = CGPA × 9.5", 0, 9.5, 0, "official",
        "പഴയ CBCS 6-semester CGPA-ക്ക് ×9.5.",
        "DU CBCS conversion notification."),
    ],
  },
  {
    name: "University of Delhi (PG)",
    defaultMode: "cgpa",
    variants: [
      v("du-pg", "CBCS PG (M.A./M.Sc./M.Com/M.B.A.)", "Percentage = CGPA × 9.5", 0, 9.5, 0, "official",
        "4-semester CGPA × 9.5; transcript-ൽ percentage print ചെയ്യില്ല.",
        "DU Ordinance IX(8) amendment, 18 Oct 2019."),
    ],
  },
  {
    name: "Gujarat Technological University (GTU)",
    defaultMode: "cgpa",
    variants: [
      v("gtu", "CPI / CGPA (Notification 1/2012)", "Percentage = (CGPA − 0.5) × 10", 0.5, 10, 0, "official",
        "Degree CGPA (>2 yr programmes) അവസാന 4 semesters ആണ്.",
        "GTU Notification 1/2012."),
    ],
  },
  {
    name: "JNTU",
    defaultMode: "cgpa",
    variants: [
      v("jntuh", "JNTU Hyderabad (R16/R18/R22/R25)", "Percentage = (CGPA − 0.5) × 10", 0.5, 10, 0, "official",
        "JNTUH എല്ലാ recent regulations-ലും ഇതേ formula.",
        "JNTUH R22 cl.11.2; R25 cl.19.1."),
      v("jntuk-r23", "JNTU Kakinada R23", "Percentage = (CGPA − 0.5) × 10", 0.5, 10, 0, "official",
        "JNTUK R23 മുതൽ −0.5.",
        "JNTUK R23 amendment proceedings 02.12.2025."),
      v("jntuk-old", "JNTU Kakinada R16/R19/R20", "Percentage = (CGPA − 0.75) × 10", 0.75, 10, 0, "official",
        "JNTUK പഴയ regulations-ന് −0.75.",
        "JNTUK R16/R19/R20 regulations."),
    ],
  },
  {
    name: "University of Madras",
    defaultMode: "cgpa",
    variants: [
      v("madras", "CBCS (derived estimate)", "Percentage ≈ CGPA × 10 (estimate)", 0, 10, 0, "common",
        "Explicit conversion rule regulation-ൽ ഇല്ല; grade point = marks ÷ 10 ആയതിനാൽ ×10 notional estimate മാത്രം. Formal ആവശ്യത്തിന് actual marks total ഉപയോഗിക്കുക.",
        "Madras CBCS-2019 grade-point table (90–100 → 9.0–10.0)."),
    ],
  },
  {
    name: "MAKAUT",
    defaultMode: "cgpa",
    variants: [
      v("makaut", "DGPA / CGPA", "Percentage = (CGPA − 0.75) × 10", 0.75, 10, 0, "official",
        "Class/division award ചെയ്യുന്നില്ല.",
        "MAKAUT COE letter COE/MAKAUT,WB/2021-22/0357."),
    ],
  },
  {
    name: "Osmania University",
    defaultMode: "cgpa",
    variants: [
      v("ou-mba", "Management / MBA regulations", "Percentage = (CGPA − 0.5) × 10", 0.5, 10, 0, "official",
        "MBA/management programmes-ന് മാത്രം official.",
        "Osmania MBA regulations 2023-24."),
      v("ou-general", "General UG / B.E. (no official formula)", "Percentage ≈ CGPA × 10 (estimate)", 0, 10, 0, "none",
        "UG/B.E.-ക്ക് universal official formula ഇല്ല; Examination Branch conversion certificate വാങ്ങുക. ഇത് estimate മാത്രം.",
        "No OU UG/B.E. conversion rule published."),
    ],
  },
  {
    name: "Visvesvaraya Technological University (VTU)",
    defaultMode: "cgpa",
    variants: [
      v("vtu-2022", "2022 scheme", "Percentage = CGPA × 10", 0, 10, 0, "official",
        "2022 scheme മുതൽ ×10.",
        "VTU 2022 scheme cl.22OB6.7."),
      v("vtu-2021", "2021 scheme", "Percentage = CGPA × 10", 0, 10, 0, "official",
        "2021 scheme-ൽ formula prescribe ചെയ്തിട്ടില്ല; jobs/higher studies-ന് ×10 ഉപയോഗിക്കാം.",
        "VTU 2021 scheme cl.21OB13.2."),
      v("vtu-old", "2015 / 2017 / 2018 schemes", "Percentage = (CGPA − 0.75) × 10", 0.75, 10, 0, "official",
        "പഴയ schemes-ന് −0.75.",
        "VTU 2015/2017/2018 scheme regulations."),
    ],
  },
  {
    name: "Other Board / University",
    defaultMode: "cgpa",
    variants: [
      v("other-x10", "CGPA × 10", "Percentage = CGPA × 10", 0, 10, 0, "common",
        "Institution-ന്റെ regulation verify ചെയ്യുക.", "Generic."),
      v("other-x95", "CGPA × 9.5", "Percentage = CGPA × 9.5", 0, 9.5, 0, "common",
        "CBSE/DU CBCS style; institution verify ചെയ്യുക.", "Generic."),
      v("other-m05", "(CGPA − 0.5) × 10", "Percentage = (CGPA − 0.5) × 10", 0.5, 10, 0, "common",
        "GTU/JNTUH/CUSAT style; verify ചെയ്യുക.", "Generic."),
      v("other-m075", "(CGPA − 0.75) × 10", "Percentage = (CGPA − 0.75) × 10", 0.75, 10, 0, "common",
        "MAKAUT/VTU-old style; verify ചെയ്യുക.", "Generic."),
      v("other-custom", "Custom multiplier", "Percentage = CGPA × multiplier", 0, 10, 0, "common",
        "സ്വന്തം multiplier നൽകുക.", "User supplied."),
    ],
  },
];

export const INSTITUTION_NAMES = INSTITUTION_RULES.map((r) => r.name);

export function ruleFor(name: string): InstitutionRule {
  return INSTITUTION_RULES.find((r) => r.name === name) || INSTITUTION_RULES[INSTITUTION_RULES.length - 1];
}

export function variantFor(name: string, variantId?: string): FormulaVariant {
  const rule = ruleFor(name);
  return rule.variants.find((x) => x.id === variantId) || rule.variants[0];
}

const round2 = (n: number) => Number(n.toFixed(2));

export function cgpaToPercentage(
  cgpa: number,
  variant: FormulaVariant,
  customMultiplier?: number,
): { percentage: number; clamped: boolean } {
  const factor = variant.id === "other-custom" && customMultiplier ? customMultiplier : variant.factor;
  let pct = (cgpa - variant.subtract) * factor + variant.add;
  let clamped = false;
  if (pct < 0) { pct = 0; clamped = true; }
  const cap = variant.cap ?? 100;
  if (pct > cap) { pct = cap; clamped = true; }
  return { percentage: round2(pct), clamped };
}

export function marksToPercentage(obtained: number, maximum: number): number {
  return round2((obtained / maximum) * 100);
}

export function gradePointsToPercentage(totalGradePoints: number, subjects = 10): number {
  return round2((totalGradePoints / (subjects * 9)) * 100);
}
