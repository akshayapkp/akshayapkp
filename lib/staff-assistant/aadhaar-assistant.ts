/* AI Assistant — Aadhaar mode + Document Checklist (pure core).
   Irfan direction 2027-01-01, from the approved demo
   (~/workspace/akshaya/aadhaar-assistant-demo).
   The verdict ALWAYS comes from the fixed SOP rule engine shared
   with Aadhaar Name Check (lib/aadhaar-name-check.ts) — never from
   AI. AI only explains the fixed verdict in Malayalam.
   Aadhaar annexures (B/C/D/E/F) are UIDAI forms — never to be
   confused with Passport Annexure C/D/J in Affidavit Writer. */

import { checkAadhaarName, type NameCheckResult } from "../aadhaar-name-check.ts";
import { retrieveServices, type AssistantService } from "./core.ts";

export const SOP_STRIP = "📜 UIDAI Name SOP 18 Sep 2026 പ്രകാരം";
export const CENTRE_NAME = "AKSHAYA POOKIPARAMB";
export const CENTRE_MOBILE = "9447906582";
export const CENTRE_WHATSAPP = "9037296582";

/** A typed 12-digit Aadhaar number (plain or 4-4-4 grouped).
    Such input is rejected outright: never stored, never sent to AI. */
export function containsAadhaarNumber(text: string): boolean {
  return /\b\d{12}\b/.test(text) || /\b\d{4}[\s-]\d{4}[\s-]\d{4}\b/.test(text);
}

export const AADHAAR_NUMBER_WARNING =
  "⚠ Aadhaar number ഇവിടെ type ചെയ്യരുത്. Number ഞാൻ save ചെയ്യില്ല, AI-ക്കും അയക്കില്ല. " +
  "Name check-ന് പേരുകൾ മാത്രം മതി — ഉദാ: \"Aadhaar name: RaMesh -> Ramesh\".";

const NAME_LIKE = /^[A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*){0,5}$/;
const cleanName = (s: string) =>
  s.trim().replace(/^(aadhaar(il|ile)?|name|peru|old|new|wanted|vendathu?)\s*[:=-]?\s*/i, "").trim();

/** Parse "Aadhaar name: X -> Y", "X -> Y", "aadhaaril X, Y aakkanam",
    "X ennu Y aakkamo", "old: X new: Y" into the two names. */
export function parseAadhaarNameQuery(
  text: string,
): { oldName: string; newName: string } | null {
  const q = text.trim();
  if (!q || containsAadhaarNumber(q)) return null;
  const hasContext = /aadhaar|aadhar|ആധാർ|name|peru|പേര്/i.test(q);

  const labelled = q.match(
    /(?:old|aadhaar(?:il|ile)?(?:\s*name)?|ippol(?:athe)?)\s*[:=-]\s*([A-Za-z][A-Za-z.' ]*?)\s*[,;]\s*(?:new|wanted|vendathu?|aakkanam|aakkendathu?)\s*[:=-]\s*([A-Za-z][A-Za-z.' ]*)$/i,
  );
  if (labelled) {
    const oldName = cleanName(labelled[1]);
    const newName = cleanName(labelled[2]);
    if (NAME_LIKE.test(oldName) && NAME_LIKE.test(newName)) return { oldName, newName };
  }

  const arrow = q.split(/\s*(?:->|→|=>)\s*/);
  if (arrow.length === 2) {
    const oldName = cleanName(arrow[0].replace(/^.*?(?:name|peru|പേര്)\s*[:=-]\s*/i, ""));
    const newName = cleanName(arrow[1].replace(/\s*(aakkanam|aakkamo|aakkuka|venam|please)\s*$/i, ""));
    if (NAME_LIKE.test(oldName) && NAME_LIKE.test(newName)) return { oldName, newName };
    return null;
  }

  if (!hasContext) return null;
  // Roman Malayalam: "aadhaaril Suresh ennu Suresh Kumar aakkanam"
  const roman = q.match(
    /(?:aadhaar(?:il|ile)?|name|peru)\s+(?:ippol\s+)?([A-Za-z][A-Za-z.' ]*?)\s+(?:ennu|ennathu|ennu\s+ulla|ninnu)\s+([A-Za-z][A-Za-z.' ]*?)\s+(?:aakkanam|aakkamo|aakkuka|aakkendathu?|maattanam|maattamo)\b/i,
  );
  if (roman) {
    const oldName = cleanName(roman[1]);
    const newName = cleanName(roman[2]);
    if (NAME_LIKE.test(oldName) && NAME_LIKE.test(newName)) return { oldName, newName };
  }
  return null;
}

export type AadhaarAnswers = {
  marriage?: boolean;
  operatorError?: boolean;
  adult?: boolean;
};

export type ClarifyKind = "marriage" | "operatorError" | "adult";
export type Clarification = {
  kind: ClarifyKind;
  question: string;
  options: Array<{ label: string; value: boolean }>;
};

export type AadhaarReport = {
  oldName: string;
  newName: string;
  category: string;
  categoryLabel: string;
  verdict: string;
  headline: string;
  documents: string[];
  nextSteps: string[];
  notes: string[];
  annexure: string | null;
  gazetteNeeded: boolean;
  sopStrip: string;
  clarify: Clarification | null;
  answers: AadhaarAnswers;
};

const HEADLINES: Record<string, string> = {
  "no-change": "✅ മാറ്റം വേണ്ട — പേരുകൾ ഒരേപോലെ തന്നെ",
  "no-document": "✅ Document വേണ്ട — capital / dot തിരുത്തൽ മാത്രം",
  "minor-poi": "🟢 Minor change — PoI മാത്രം മതി, Gazette വേണ്ട",
  "affidavit-poi": "🟡 Affidavit + PoI വേണം",
  "major-gazette": "🔴 Major change — Gazette നിർബന്ധം",
};

const NEXT_STEPS: Record<string, string[]> = {
  "no-change": ["Update ആവശ്യമില്ല."],
  "no-document": [
    "Document ഇല്ലാതെ തന്നെ Aadhaar centre-ൽ name correction കൊടുക്കാം.",
    "പുതിയ spelling BLOCK letters-ൽ, title/alias ഇല്ലാതെ കൊടുക്കുക.",
  ],
  "minor-poi": [
    "ശരിയായ പേരുള്ള original PoI കൊണ്ടുവരിക (photocopy പോരാ).",
    "PoI-യിലെ spelling-ഉം വേണ്ട പേരും letter-for-letter ഒന്നായിരിക്കണം.",
    "Aadhaar centre-ൽ update കൊടുക്കുക; Gazette/affidavit വേണ്ട.",
  ],
  "affidavit-poi": [
    "Annexure affidavit minimum ₹10 non-judicial stamp paper-ൽ തയ്യാറാക്കുക.",
    "Original PoI/PoR കൂടെ കൊണ്ടുവരിക.",
    "ഒപ്പും attestation-ഉം കൈകൊണ്ട് പൂരിപ്പിക്കുക — form-ൽ blank ആയി വെക്കുക.",
  ],
  "major-gazette": [
    "ആദ്യം Kerala Gazette-ൽ name change notification പ്രസിദ്ധീകരിക്കുക.",
    "Gazette copy + പുതിയ പേരുള്ള PoI സഹിതം Aadhaar update കൊടുക്കുക.",
    "Gazette ഇല്ലാതെ ഈ മാറ്റം UIDAI സ്വീകരിക്കില്ല.",
  ],
};

/** Build the Malayalam report card from the shared SOP engine,
    applying staff answers to clarifying questions. */
export function buildAadhaarReport(
  oldName: string,
  newName: string,
  answers: AadhaarAnswers = {},
): AadhaarReport {
  const base: NameCheckResult = checkAadhaarName(oldName, newName);
  let verdict = base.verdict as string;
  let headline = HEADLINES[verdict] || base.verdictLabel;
  let documents = [...base.documentsToCarry];
  let notes = [...base.notes];
  let annexure: string | null = base.affidavitNeeded;
  let gazetteNeeded = base.gazetteNeeded;
  let clarify: Clarification | null = null;

  const askAdult = (why: string): Clarification => ({
    kind: "adult",
    question: `${why} — customer പ്രായപൂർത്തിയായ ആളാണോ (18+), അതോ minor ആണോ?`,
    options: [
      { label: "Adult (18+)", value: true },
      { label: "Minor", value: false },
    ],
  });

  if (answers.operatorError === true) {
    // Data-entry error: document already carries the correct name.
    if (answers.adult === undefined) {
      clarify = askAdult("Operator typing mistake ആണെങ്കിൽ Annexure B (adult) / C (minor) ആണ് വേണ്ടത്");
    } else {
      annexure = answers.adult ? "Annexure B" : "Annexure C";
      verdict = "affidavit-poi";
      gazetteNeeded = false;
      headline = `🟡 Operator data-entry error — ${annexure} affidavit + PoI/PoR`;
      documents = [
        `${annexure} affidavit (data-entry correction), minimum ₹10 non-judicial stamp paper`,
        "Original PoI/PoR showing the correct name already in the document",
        "Current Aadhaar card",
      ];
      notes = [
        "നിബന്ധന: document-ൽ ഇപ്പോൾ തന്നെ ശരിയായ പേരായിരിക്കണം — operator typing-ൽ വന്ന തെറ്റാണ് തിരുത്തുന്നത്.",
        "ശരിക്കും identity മാറ്റമാണെങ്കിൽ Annexure B/C പോരാ, Gazette തന്നെ വേണം.",
      ];
    }
  } else if (base.category === "surname-change") {
    if (answers.marriage === undefined) {
      clarify = {
        kind: "marriage",
        question:
          "ഇത് വിവാഹം / divorce കഴിഞ്ഞ് സ്ത്രീ surname മാറ്റുന്നതാണോ? അങ്ങനെയെങ്കിൽ Annexure D മതി; അല്ലെങ്കിൽ Gazette വേണ്ടിവരും.",
        options: [
          { label: "അതെ, marriage/divorce", value: true },
          { label: "അല്ല", value: false },
        ],
      };
    } else if (answers.marriage) {
      annexure = "Annexure D";
      headline = "🟡 Marriage/divorce surname change — Annexure D affidavit + PoI";
    } else {
      verdict = "major-gazette";
      gazetteNeeded = true;
      annexure = null;
      headline = "🔴 Marriage അല്ലെങ്കിൽ Gazette വേണ്ടിവരും — officer-നോട് ഉറപ്പാക്കുക";
      documents = [
        "Government Gazette notification (marriage/divorce അല്ലാത്ത surname change-ന് സാധാരണ വേണം)",
        "Proof of Identity (PoI) showing the new name — original",
        "Current Aadhaar card",
      ];
      notes = [
        "Annexure D marriage/divorce surname change-ന് മാത്രമാണ്. മറ്റ് കാരണമെങ്കിൽ verifying officer Gazette ചോദിക്കാം — apply ചെയ്യുന്നതിന് മുമ്പ് ഉറപ്പാക്കുക.",
      ];
    }
  } else if (base.category === "alias-removal") {
    if (answers.adult === undefined) {
      clarify = askAdult("Alias / urf നീക്കം ചെയ്യാൻ Annexure E (adult) / F (minor) ആണ് വേണ്ടത്");
    } else {
      annexure = answers.adult ? "Annexure E" : "Annexure F";
      headline = `🟡 Alias / urf removal — ${annexure} affidavit + PoI/PoR`;
      documents = [
        `${annexure} affidavit, minimum ₹10 non-judicial stamp paper`,
        "PoI / PoR showing the name to retain — original",
        "Current Aadhaar card",
      ];
    }
  } else if (
    answers.operatorError === undefined &&
    verdict === "major-gazette"
  ) {
    clarify = {
      kind: "operatorError",
      question:
        "ഒരു കാര്യം ഉറപ്പാക്കാം: ഇത് operator typing mistake ആണോ — അതായത് document-ൽ ശരിയായ പേരുണ്ടായിട്ടും Aadhaar-ൽ തെറ്റായി അടിച്ചതാണോ? അങ്ങനെയെങ്കിൽ Gazette-ന് പകരം Annexure B/C മതിയാകും.",
      options: [
        { label: "അതെ, typing mistake", value: true },
        { label: "അല്ല, ശരിക്കും പേര് മാറ്റം", value: false },
      ],
    };
  }

  if (annexure) {
    notes = [
      ...notes,
      `ഇത് Aadhaar ${annexure} ആണ് — Passport Annexure C/D/J അല്ല.`,
    ];
  }

  return {
    oldName: base.aadhaarName,
    newName: base.requestedName,
    category: base.category,
    categoryLabel: base.categoryLabel,
    verdict,
    headline,
    documents,
    nextSteps: NEXT_STEPS[verdict] || [],
    notes,
    annexure,
    gazetteNeeded,
    sopStrip: SOP_STRIP,
    clarify,
    answers,
  };
}

/** Prompt for the real connected AI: explain the FIXED verdict only. */
export function aadhaarExplainPrompt(report: AadhaarReport): string {
  return [
    "You explain an Aadhaar name-change verdict to Akshaya centre staff in Malayalam.",
    "The verdict below is FINAL, decided by the UIDAI SOP rule engine. Do NOT change, soften or contradict it, and do not invent documents, fees or annexures.",
    "Write 2-4 short friendly Malayalam sentences: what this means for the customer and what to tell them to bring. Plain text only.",
    "",
    `Aadhaar name: ${report.oldName}`,
    `Wanted name: ${report.newName}`,
    `Verdict: ${report.headline}`,
    report.annexure ? `Annexure: ${report.annexure} (Aadhaar annexure, not Passport)` : "",
    `Documents: ${report.documents.join("; ")}`,
    report.sopStrip,
  ]
    .filter(Boolean)
    .join("\n");
}

/* ---------------- Document Checklist ---------------- */

export type ChecklistItem = { en: string; ml: string; brought: boolean; added?: boolean };
export type Checklist = {
  serviceName: string;
  serviceMl: string;
  portalName: string;
  items: ChecklistItem[];
};

export const CHECKLIST_CHIPS: Array<{ label: string; catalogueName: string; query: string }> = [
  { label: "📋 PAN Card", catalogueName: "NEW PAN CARD", query: "PAN card-inu enthu venam checklist" },
  { label: "📋 Passport", catalogueName: "PASSPORT MAJOR", query: "Passport-inu enthu venam checklist" },
  { label: "📋 Voter ID", catalogueName: "NEW VOTER ID", query: "Voter ID-ku enthu venam checklist" },
  { label: "📋 Income Certificate", catalogueName: "INCOME CERTIFICATE", query: "Income certificate-inu enthu venam checklist" },
  { label: "📋 Ration Card", catalogueName: "NEW RATION CARD", query: "Ration card-inu enthu venam checklist" },
  { label: "📋 Driving Licence", catalogueName: "DRIVING LICENCE NEW", query: "Driving licence-inu enthu venam checklist" },
  { label: "📋 Birth Certificate", catalogueName: "BIRTH CERTIFICATE", query: "Birth certificate-inu enthu venam checklist" },
  { label: "📋 Aadhaar Update", catalogueName: "AADHAAR DOCUMENT UPDATE", query: "Aadhaar update-inu enthu venam checklist" },
];

const CHECKLIST_INTENT =
  /checklist|enthu venam|enthokke venam|documents? (venam|entha|list)|rekha(kal)? (venam|entha)|എന്തൊക്കെ വേണം|എന്ത് വേണം|രേഖകൾ|ഡോക്യുമെന്റ്/i;

/** Find the catalogue service for a checklist request, or null.
    Chip queries map to exact catalogue entries; free text uses the
    same retrieval as the assistant. Fee-only questions are left to
    the normal assistant answer. */
export function findChecklistService(
  services: AssistantService[],
  question: string,
): AssistantService | null {
  const chip = CHECKLIST_CHIPS.find(
    (c) => c.query.toLowerCase() === question.trim().toLowerCase(),
  );
  if (chip) {
    const exact = services.find(
      (s) => s.name.toUpperCase() === chip.catalogueName,
    );
    if (exact && exact.docs.length) return exact;
  }
  if (!CHECKLIST_INTENT.test(question)) return null;
  const matches = retrieveServices(services, question, 4).filter(
    (m) => m.service.docs.length > 0,
  );
  return matches.length ? matches[0].service : null;
}

/** Fresh checklist copy from a catalogue service. Editing it never
    touches the master catalogue (items are copies). */
export function createChecklist(service: AssistantService): Checklist {
  return {
    serviceName: service.name,
    serviceMl: service.ml || service.name,
    portalName: service.portalName || "",
    items: service.docs.map((d) => ({ en: d.en, ml: d.ml, brought: false })),
  };
}

export function toggleChecklistItem(list: Checklist, index: number): Checklist {
  return {
    ...list,
    items: list.items.map((it, i) =>
      i === index ? { ...it, brought: !it.brought } : it,
    ),
  };
}

/** Add a document for THIS customer only. Empty/duplicate blocked. */
export function addChecklistItem(
  list: Checklist,
  en: string,
  ml = "",
): { list: Checklist; error: string | null } {
  const name = en.trim().replace(/\s+/g, " ");
  if (!name) return { list, error: "Document പേര് type ചെയ്യൂ." };
  const dupe = list.items.some(
    (it) => it.en.toLowerCase() === name.toLowerCase(),
  );
  if (dupe) return { list, error: "ഈ document list-ൽ ഇപ്പോൾ തന്നെയുണ്ട്." };
  return {
    list: {
      ...list,
      items: [...list.items, { en: name, ml: ml.trim(), brought: false, added: true }],
    },
    error: null,
  };
}

export function removeChecklistItem(list: Checklist, index: number): Checklist {
  return { ...list, items: list.items.filter((_, i) => i !== index) };
}

export function checklistProgress(list: Checklist): { done: number; total: number } {
  return {
    done: list.items.filter((i) => i.brought).length,
    total: list.items.length,
  };
}

/** Suggestions while typing an added document, from the whole
    catalogue document pool (unique), excluding ones already listed. */
export function documentSuggestions(
  services: AssistantService[],
  query: string,
  existing: ChecklistItem[],
  limit = 6,
): Array<{ en: string; ml: string }> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const have = new Set(existing.map((i) => i.en.toLowerCase()));
  const seen = new Set<string>();
  const out: Array<{ en: string; ml: string }> = [];
  for (const s of services) {
    for (const d of s.docs) {
      const key = d.en.toLowerCase();
      if (seen.has(key) || have.has(key)) continue;
      if (key.includes(q) || (d.ml && d.ml.includes(query.trim()))) {
        seen.add(key);
        out.push({ en: d.en, ml: d.ml });
        if (out.length >= limit) return out;
      }
    }
  }
  return out;
}

/* ---------------- Share / print text ---------------- */

export function reportShareText(report: AadhaarReport): string {
  const lines = [
    `🪪 Aadhaar Name Check — ${CENTRE_NAME}`,
    `ഇപ്പോഴത്തെ പേര്: ${report.oldName}`,
    `വേണ്ട പേര്: ${report.newName}`,
    report.headline,
    "",
    "കൊണ്ടുവരേണ്ടത്:",
    ...report.documents.map((d) => `• ${d}`),
    "",
    report.sopStrip,
    `📞 ${CENTRE_MOBILE} • WhatsApp ${CENTRE_WHATSAPP}`,
  ];
  return lines.join("\n");
}

export function checklistShareText(list: Checklist): string {
  const { done, total } = checklistProgress(list);
  const lines = [
    `📋 ${list.serviceMl} (${list.serviceName}) — വേണ്ട രേഖകൾ`,
    `${CENTRE_NAME}`,
    "",
    ...list.items.map(
      (i) => `${i.brought ? "✅" : "⬜"} ${i.ml || i.en}${i.ml && i.en ? ` (${i.en})` : ""}`,
    ),
    "",
    `കൊണ്ടുവന്നത്: ${done}/${total}`,
    `📞 ${CENTRE_MOBILE} • WhatsApp ${CENTRE_WHATSAPP}`,
  ];
  return lines.join("\n");
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const printShell = (title: string, body: string) =>
  `<!doctype html><html lang="ml"><head><meta charset="utf-8"><title>${esc(title)}</title>` +
  `<style>body{font-family:system-ui,'Noto Sans Malayalam',sans-serif;margin:28px;color:#111;line-height:1.55}` +
  `h1{font-size:19px;margin:0}h2{font-size:15px;margin:14px 0 6px}.head{border-bottom:2px solid #6d28d9;padding-bottom:8px}` +
  `.sop{background:#fef3c7;border:1px solid #f59e0b;border-radius:8px;padding:6px 10px;font-weight:700}` +
  `li{margin:4px 0}.blank{border-bottom:1px dotted #555;display:inline-block;min-width:220px}` +
  `.foot{margin-top:18px;font-size:12px;color:#444}@media print{button{display:none}}</style></head><body>${body}` +
  `<script>window.onload=()=>window.print()</script></body></html>`;

export function reportPrintHtml(report: AadhaarReport): string {
  const body =
    `<div class="head"><h1>${CENTRE_NAME}</h1><div>Aadhaar Name Check Report</div></div>` +
    `<p>ഇപ്പോഴത്തെ പേര് (Aadhaar): <b>${esc(report.oldName)}</b><br>വേണ്ട പേര്: <b>${esc(report.newName)}</b></p>` +
    `<h2>${esc(report.headline)}</h2>` +
    `<p class="sop">${esc(report.sopStrip)}</p>` +
    `<h2>കൊണ്ടുവരേണ്ട documents</h2><ul>${report.documents.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` +
    (report.nextSteps.length
      ? `<h2>അടുത്ത steps</h2><ol>${report.nextSteps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`
      : "") +
    (report.notes.length
      ? `<h2>കുറിപ്പ്</h2><ul>${report.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`
      : "") +
    `<p class="foot">Guidance only — final decision UIDAI / verifying officer. 📞 ${CENTRE_MOBILE} • WhatsApp ${CENTRE_WHATSAPP}</p>`;
  return printShell("Aadhaar Name Check Report", body);
}

export function checklistPrintHtml(list: Checklist): string {
  const { done, total } = checklistProgress(list);
  const body =
    `<div class="head"><h1>${CENTRE_NAME}</h1><div>📞 ${CENTRE_MOBILE} • WhatsApp ${CENTRE_WHATSAPP}</div></div>` +
    `<h2>📋 ${esc(list.serviceMl)} (${esc(list.serviceName)}) — വേണ്ട രേഖകൾ</h2>` +
    `<ul style="list-style:none;padding:0">${list.items
      .map(
        (i) =>
          `<li>${i.brought ? "☑" : "☐"} ${esc(i.ml || i.en)}${i.ml && i.en ? ` (${esc(i.en)})` : ""}</li>`,
      )
      .join("")}</ul>` +
    `<p>കൊണ്ടുവന്നത്: <b>${done}/${total}</b></p>` +
    `<p class="foot">Tick ഇല്ലാത്ത രേഖകൾ കൊണ്ടുവന്ന ശേഷം centre-ൽ വരിക.</p>`;
  return printShell(`${list.serviceName} — Document Checklist`, body);
}

/** Pre-filled Aadhaar annexure affidavit draft for printing.
    Signature / attestation stay blank for hand completion.
    This is a draft aid, not the official UIDAI format — staff must
    verify the current annexure format before use. */
export function annexureDraftHtml(report: AadhaarReport): string {
  const annexure = report.annexure || "Annexure";
  const body =
    `<div class="head"><h1>Aadhaar ${esc(annexure)} — Affidavit Draft</h1>` +
    `<div>${CENTRE_NAME} • ${esc(report.sopStrip)}</div></div>` +
    `<p>I, <b>${esc(report.newName)}</b>, solemnly affirm and declare as follows:</p>` +
    `<ol><li>My name as recorded in Aadhaar is <b>${esc(report.oldName)}</b>.</li>` +
    `<li>My correct / requested name is <b>${esc(report.newName)}</b>.</li>` +
    `<li>I request UIDAI to update my name in Aadhaar accordingly, as per ${esc(annexure)}.</li></ol>` +
    `<p>Address: <span class="blank"></span></p>` +
    `<p>Place: <span class="blank"></span>&nbsp;&nbsp;Date: <span class="blank"></span></p>` +
    `<p style="margin-top:36px">Signature of deponent: <span class="blank"></span></p>` +
    `<p style="margin-top:36px">Attested by (Gazetted Officer / Notary): <span class="blank"></span></p>` +
    `<p>Seal:</p>` +
    `<p class="foot">Draft only — verify the current official UIDAI ${esc(annexure)} format and stamp-paper requirement before signing. ` +
    `Signature and attestation must be completed by hand. This is an Aadhaar annexure, not a Passport annexure.</p>`;
  return printShell(`Aadhaar ${annexure} Draft`, body);
}
