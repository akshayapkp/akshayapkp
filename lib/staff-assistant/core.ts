/* Staff AI Assistant core (pure, unit-testable).
   Grounding: Portal Websites catalogue (298 services + document
   checklists). Retrieval is token scoring with Roman-Malayalam /
   Malayalam synonym expansion so staff can ask in any script.
   No fee data exists in the catalogue, so answers never invent fees. */

export type AssistantService = {
  id: string;
  name: string;
  ml: string;
  docs: Array<{ en: string; ml: string }>;
  portalName?: string;
  portalUrl?: string;
};

export type ScoredService = { service: AssistantService; score: number };

/* Roman Malayalam / Malayalam words staff actually type -> catalogue terms */
const SYNONYMS: Record<string, string[]> = {
  puthukkan: ["renewal", "renew"], puthukkande: ["renewal"], puthukkuka: ["renewal"],
  puthukkal: ["renewal"], puthiya: ["new"], puthiyath: ["new"],
  "പുതുക്കാൻ": ["renewal"], "പുതുക്കൽ": ["renewal"], "പുതിയ": ["new"],
  documents: ["documents"], document: ["documents"], rekha: ["documents"],
  "രേഖകൾ": ["documents"], "രേഖ": ["documents"], entha: [], enthanu: [], enthu: [],
  "എന്താ": [], "എന്താണ്": [], "എന്തൊക്കെ": [],
  engane: [], "എങ്ങനെ": [], fee: ["fee"], fees: ["fee"], charge: ["fee"],
  "ഫീസ്": ["fee"], ethra: [], "എത്ര": [],
  varumanam: ["income"], "വരുമാന": ["income"], "വരുമാനം": ["income"],
  jathi: ["caste"], "ജാതി": ["caste"],
  thamasam: ["residence", "nativity"], "താമസം": ["residence"],
  ration: ["ration"], "റേഷൻ": ["ration"], card: ["card"], "കാർഡ്": ["card"],
  pan: ["pan"], "പാൻ": ["pan"], aadhaar: ["aadhaar"], aadhar: ["aadhaar"],
  "ആധാർ": ["aadhaar"], voter: ["voter"], "വോട്ടർ": ["voter"],
  passport: ["passport"], "പാസ്‌പോർട്ട്": ["passport"], "പാസ്പോർട്ട്": ["passport"],
  licence: ["license", "driving"], license: ["license", "driving"],
  "ലൈസൻസ്": ["license", "driving"],
  certificate: ["certificate"], "സർട്ടിഫിക്കറ്റ്": ["certificate"],
  pension: ["pension"], "പെൻഷൻ": ["pension"],
  scholarship: ["scholarship"], "സ്കോളർഷിപ്പ്": ["scholarship"],
  bill: ["bill", "payment"], "ബിൽ": ["bill"],
  correction: ["correction"], thiruthal: ["correction"], "തിരുത്തൽ": ["correction"],
  duplicate: ["duplicate"], nashtappettu: ["duplicate", "lost"],
  "നഷ്ടപ്പെട്ടു": ["duplicate", "lost"],
  apply: ["application"], application: ["application"], "അപേക്ഷ": ["application"],
  venam: [], "വേണം": [], kittan: [], "കിട്ടാൻ": [], cheyyan: [], "ചെയ്യാൻ": [],
  doubt: [], samsayam: [], "സംശയം": [], service: [], "സർവീസ്": [],
};

const STOP = new Set([
  "the", "a", "an", "for", "to", "of", "is", "what", "how", "which", "need",
  "needed", "required", "please", "tell", "me", "about", "in", "on", "and",
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9\u0D00-\u0D7F]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP.has(t));
}

/** Expand query tokens with synonyms; original tokens kept too. */
export function expandTokens(question: string): string[] {
  const out = new Set<string>();
  for (const t of tokenize(question)) {
    out.add(t);
    for (const s of SYNONYMS[t] || []) out.add(s);
  }
  return [...out];
}

/* Generic action words alone must never identify a service
   ("new service doubt" should not match AADHAAR NEW ENROLLMENT). */
const GENERIC = new Set([
  "new", "renewal", "renew", "correction", "duplicate", "application",
  "registration", "service", "services", "online", "form", "apply",
]);

export function scoreService(service: AssistantService, tokens: string[]): number {
  const name = service.name.toLowerCase();
  const ml = (service.ml || "").toLowerCase();
  const nameWords = new Set(tokenize(name));
  const mlWords = new Set(tokenize(ml));
  const docsText = service.docs.map((d) => `${d.en} ${d.ml}`).join(" ").toLowerCase();
  let score = 0;
  let distinctive = 0;
  for (const t of tokens) {
    if (t === "documents" || t === "fee") continue; // intent words, not identity
    const generic = GENERIC.has(t);
    if (nameWords.has(t) || mlWords.has(t)) {
      score += generic ? 3 : 10;
      if (!generic) distinctive += 10;
    } else if (name.includes(t) || ml.includes(t)) {
      score += generic ? 1 : 6;
      if (!generic) distinctive += 6;
    } else if (docsText.includes(t) && !generic) {
      score += 2;
    }
  }
  return distinctive >= 6 ? score : 0;
}

export function retrieveServices(
  services: AssistantService[],
  question: string,
  limit = 4,
): ScoredService[] {
  const tokens = expandTokens(question);
  if (!tokens.length) return [];
  return services
    .map((service) => ({ service, score: scoreService(service, tokens) }))
    .filter((x) => x.score >= 6)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Remove obvious personal numbers before anything leaves the centre:
    10+ digit runs (mobile/Aadhaar/account), spaced digit groups. */
export function stripPersonalNumbers(text: string): string {
  return text
    .replace(/\b\d[\d\s-]{8,}\d\b/g, "[number removed]")
    .replace(/\b\d{10,}\b/g, "[number removed]");
}

export type AnswerLanguage = "ml" | "roman-ml" | "en";

export function detectLanguage(text: string): AnswerLanguage {
  if (/[\u0D00-\u0D7F]/.test(text)) return "ml";
  const romanMarkers =
    /\b(entha|enthanu|engane|puthukkan|venam|ethra|rekha|samsayam|cheyyan|kittan|aanu|undo|parayu)\b/i;
  return romanMarkers.test(text) ? "roman-ml" : "en";
}

export function wantsFee(question: string): boolean {
  return /\b(fee|fees|charge|charges|ethra|rate|cost)\b|ഫീസ്|എത്ര/i.test(question);
}

/** Offline/local grounded answer from catalogue matches only. */
export function buildLocalAnswer(
  question: string,
  matches: ScoredService[],
): string {
  const lang = detectLanguage(question);
  if (!matches.length) {
    if (lang === "ml")
      return "ഈ service നമ്മുടെ catalogue-ൽ കണ്ടില്ല. ഇത് പുതിയ service ആണെങ്കിൽ ആദ്യം official portal-ൽ / centre-ൽ verify ചെയ്യണം — documents-ഉം fee-യും ഉറപ്പാക്കാതെ customer-നോട് പറയരുത്. Portal Websites tool-ൽ search ചെയ്ത് നോക്കൂ, അല്ലെങ്കിൽ service-ന്റെ പേര് കുറച്ചുകൂടി clear ആയി ചോദിക്കൂ.";
    if (lang === "roman-ml")
      return "Ee service nammude catalogue-il kandilla. Puthiya service aanenkil aadhyam official portal-il / centre-il verify cheyyanam — documents-um fee-yum urappakkate customer-nodu parayaruthu. Portal Websites tool-il search cheythu nokku, allenkil service name kurachude clear aayi chodiku.";
    return "This service was not found in our catalogue. If it is a new service, verify it first on the official portal / at the centre — do not confirm documents or fees to the customer until verified. Try searching the Portal Websites tool, or ask with a clearer service name.";
  }
  const top = matches[0].service;
  const lines: string[] = [];
  if (lang === "ml") {
    lines.push(`**${top.ml || top.name}** (${top.name})`);
    if (top.portalName) lines.push(`Portal: ${top.portalName}${top.portalUrl ? ` — ${top.portalUrl}` : ""}`);
    if (top.docs.length) {
      lines.push("വേണ്ട documents:");
      for (const d of top.docs) lines.push(`• ${d.ml || d.en}${d.ml && d.en ? ` (${d.en})` : ""}`);
    } else lines.push("Catalogue-ൽ document list ഇല്ല — portal-ൽ check ചെയ്യണം.");
    if (wantsFee(question))
      lines.push("Fee catalogue-ൽ ഇല്ല — service charge centre-ലെ rate അനുസരിച്ച് പറയുക, government fee portal-ൽ verify ചെയ്യുക.");
    if (matches.length > 1)
      lines.push(`സമാന services: ${matches.slice(1).map((m) => m.service.name).join(", ")}`);
  } else if (lang === "roman-ml") {
    lines.push(`**${top.name}**${top.ml ? ` (${top.ml})` : ""}`);
    if (top.portalName) lines.push(`Portal: ${top.portalName}${top.portalUrl ? ` — ${top.portalUrl}` : ""}`);
    if (top.docs.length) {
      lines.push("Venda documents:");
      for (const d of top.docs) lines.push(`• ${d.en}${d.ml ? ` (${d.ml})` : ""}`);
    } else lines.push("Catalogue-il document list illa — portal-il check cheyyanam.");
    if (wantsFee(question))
      lines.push("Fee catalogue-il illa — service charge centre rate anusarichu parayuka, government fee portal-il verify cheyyuka.");
    if (matches.length > 1)
      lines.push(`Similar services: ${matches.slice(1).map((m) => m.service.name).join(", ")}`);
  } else {
    lines.push(`**${top.name}**${top.ml ? ` (${top.ml})` : ""}`);
    if (top.portalName) lines.push(`Portal: ${top.portalName}${top.portalUrl ? ` — ${top.portalUrl}` : ""}`);
    if (top.docs.length) {
      lines.push("Documents needed:");
      for (const d of top.docs) lines.push(`• ${d.en}${d.ml ? ` (${d.ml})` : ""}`);
    } else lines.push("No document list in the catalogue — check the portal.");
    if (wantsFee(question))
      lines.push("Fee is not in the catalogue — quote the centre service charge and verify any government fee on the portal.");
    if (matches.length > 1)
      lines.push(`Similar services: ${matches.slice(1).map((m) => m.service.name).join(", ")}`);
  }
  return lines.join("\n");
}

export function buildAssistantPrompt(
  question: string,
  matches: ScoredService[],
  history: Array<{ role: "user" | "assistant"; text: string }>,
): string {
  const context = matches.length
    ? matches
        .map(({ service: s }) =>
          [
            `SERVICE: ${s.name} (${s.ml})`,
            s.portalName ? `PORTAL: ${s.portalName} ${s.portalUrl || ""}` : "",
            s.docs.length
              ? `DOCUMENTS: ${s.docs.map((d) => `${d.en} / ${d.ml}`).join("; ")}`
              : "DOCUMENTS: (not listed)",
          ]
            .filter(Boolean)
            .join("\n"),
        )
        .join("\n---\n")
    : "(no matching service in catalogue)";
  const hist = history
    .slice(-6)
    .map((h) => `${h.role === "user" ? "Staff" : "Assistant"}: ${h.text.slice(0, 500)}`)
    .join("\n");
  return [
    "You are the staff assistant for AKSHAYA POOKIPARAMB, an Akshaya centre in Kerala.",
    "Staff ask doubts about services, documents, portals and new services. Answer helpfully like a knowledgeable colleague.",
    "RULES:",
    "- Reply in the same language and script as the staff question (Malayalam script, Roman Malayalam, or English).",
    "- Service names, document lists and portal links must come ONLY from the catalogue context below. Never invent documents, fees, or links.",
    "- Fees are NOT in the catalogue: if asked, say fee is not in the catalogue and to verify government fee on the portal / use centre service charge.",
    "- If the service is not in the context, say clearly in the reply language that it is not in our catalogue (catalogue-ൽ ഇല്ല) and must be verified on the official portal before promising the customer; you may give general guidance on what to check.",
    "- Keep it short and practical. Use bullet points for documents.",
    "- Never ask for or repeat customer Aadhaar, mobile, password or OTP.",
    "",
    "CATALOGUE CONTEXT:",
    context,
    hist ? `\nRECENT CHAT:\n${hist}` : "",
    `\nStaff question: ${question}`,
  ].join("\n");
}
