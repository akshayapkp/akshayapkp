/* Pure helpers for the Translator / Smart Text Assistant route.
   Kept dependency-free so they can be unit-tested with dummy data
   (no real Gemini / MyMemory calls). */

export type AiAction = "grammar" | "improve" | "formal" | "letter" | "polite" | "simple" | "explain" | "summarize";

export const AI_UNAVAILABLE_MESSAGE =
  "AI text tools are unavailable right now. Please try again later — translation still works. " +
  "(AI ടെക്സ്റ്റ് ടൂളുകൾ ഇപ്പോൾ ലഭ്യമല്ല. പിന്നീട് വീണ്ടും ശ്രമിക്കുക.)";

export const LOCAL_GRAMMAR_NOTE =
  "Basic local grammar fix used (AI unavailable) — it only fixes common spelling, spacing and punctuation. Please check the result.";

const LOCAL_FIXES: Array<[RegExp, string]> = [
  [/\bteh\b/gi, "the"],
  [/\brecieve\b/gi, "receive"],
  [/\bseperate\b/gi, "separate"],
  [/\btomorow\b/gi, "tomorrow"],
  [/\bdefinately\b/gi, "definitely"],
  [/\boccured\b/gi, "occurred"],
];

/* Tokens that must never be split by punctuation spacing:
   decimals (1.5), grouped numbers (1,500.50), dates (29-12-2026,
   29/12/2026), times (10:30), abbreviations with a number (Rs.500,
   No.5), and dotted abbreviations (e.g. / i.e. / U.S.A.). */
const PROTECTED =
  /\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b|\b\d{1,2}:\d{2}(?::\d{2})?\b|\b\d[\d,]*(?:\.\d+)?\b|\b(?:Rs|No|Dr|Mr|Mrs|Ms|St)\.(?=\s?\d)|\b(?:[A-Za-z]\.){2,}/g;

/** Honest local grammar fallback: spelling list + spacing only.
    Never inserts a space inside decimals/dates/numbers. */
export function localGrammarFix(text: string): string {
  let value = text.trim();
  for (const [pattern, replacement] of LOCAL_FIXES) value = value.replace(pattern, replacement);

  const stash: string[] = [];
  value = value.replace(PROTECTED, (m) => {
    stash.push(m);
    return `\u0001${stash.length - 1}\u0002`;
  });

  value = value
    .replace(/[ \t]+([,.!?;:])/g, "$1") // no space before punctuation
    .replace(/([.!?])(?=[A-Za-z\u0D00-\u0D7F])/g, "$1 ") // space after sentence end
    .replace(/,([A-Za-z])/g, ", $1")
    .replace(/[ \t]{2,}/g, " ");

  value = value.replace(/\u0001(\d+)\u0002/g, (_m, i) => stash[Number(i)] ?? _m);
  return value.trim();
}

const INSTRUCTIONS: Record<AiAction, string> = {
  grammar:
    "Correct the grammar, spelling and punctuation of the text. Keep the same language, meaning, names, numbers, dates and facts exactly. Return only the corrected text.",
  improve:
    "Rewrite the text so it reads clearly and well, in the same language. Keep every fact, name, number and date exactly; do not add new information. Return only the improved text.",
  formal:
    "Rewrite the text in a formal, respectful official style suitable for a Kerala government-office letter, in the same language. Keep every fact, name, number and date exactly; do not invent details. Return only the rewritten text.",
  letter:
    "Turn the text into a proper, respectful application/letter in the same language, suitable to submit at a Kerala government office. Use a clear subject line and polite opening and closing. Keep every fact, name, number and date exactly; do not invent a name, address, date or any detail that is not in the text — leave a blank line where the sender must fill it by hand. Return only the letter.",
  polite:
    "Rewrite the text as a short, polite, friendly message suitable to send a customer on WhatsApp, in the same language. Keep every fact, name, number and date exactly; do not add new information or promises. Return only the message.",
  simple:
    "Rewrite the text in very simple, easy-to-understand words, in the same language, keeping every fact, name, number and date exactly. Return only the rewritten text.",
  explain:
    "Explain the meaning of the text in simple words, in the same language as the text (Malayalam if the text is Malayalam, otherwise English). Be brief and clear. Return only the explanation.",
  summarize:
    "Summarize the text briefly in the same language, keeping the important facts, names, numbers and dates. Return only the summary.",
};

export function buildAiPrompt(action: AiAction, text: string): string {
  return [
    "You are a careful text assistant for an Akshaya service centre in Kerala, India.",
    INSTRUCTIONS[action],
    "Do not add explanations, headings or markdown unless the instruction asks for an explanation.",
    "Text:\n" + text,
  ].join("\n");
}

/** Friendly staff-facing message for a Gemini failure. Never leaks
    provider detail; that is logged server-side only. */
export function friendlyAiError(status: number, providerMessage = ""): string {
  const m = providerMessage.toLowerCase();
  if (status === 429 || m.includes("quota") || m.includes("rate"))
    return "AI usage limit reached for now. Please try again after some time. (AI ഉപയോഗപരിധി തീർന്നു; കുറച്ച് കഴിഞ്ഞ് ശ്രമിക്കുക.)";
  return AI_UNAVAILABLE_MESSAGE;
}

/** Extract text from a Gemini generateContent reply (dummy-testable). */
export function parseGeminiText(data: unknown): string {
  const parts = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> })
    ?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .join("\n")
    .trim()
    .slice(0, 20000);
}
