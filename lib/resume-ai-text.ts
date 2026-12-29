// Shared text rules for the Resume Builder AI summary / skills generation.
// Behaviour matches the reference editor: one click, result replaces the
// field in place, no length/tone options. Kept dependency-free so the
// normalisation rules can be unit-tested directly.

export const SUMMARY_VALIDATION_MESSAGE =
  "Add a job title, education, or experience first, so there is something to summarize.";
export const SKILLS_VALIDATION_MESSAGE =
  "Add a job title or some experience first, so there is something to base skills on.";

// Reference summaries run ~185-255 characters in exactly 2 sentences;
// 150-300 characters is the accepted window, 300 the hard cap.
export const SUMMARY_MIN_CHARACTERS = 150;
export const SUMMARY_MAX_CHARACTERS = 300;
export const SUMMARY_SENTENCES = 2;
export const SKILLS_COUNT = 4;

export function cleanAiText(value: unknown, max = 500): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * Split a summary into sentences without miscounting abbreviations
 * ("B.Sc.", "M.Com.", "e.g.") or initials ("A. Kumar") as sentence ends.
 */
export function splitSummarySentences(raw: string): string[] {
  const DOT = "\u0001";
  let text = String(raw ?? "")
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[-*•>]|\d+[.)])\s*/, "").trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["“]|["”]$/g, "")
    .trim();
  // Protect dots that never end a sentence.
  text = text
    .replace(/\b(?:B\.Sc|M\.Sc|B\.Com|M\.Com|B\.Tech|M\.Tech|B\.A|M\.A|Ph\.D|M\.B\.B\.S|e\.g|i\.e|etc|Dr|Mr|Mrs|Ms|St|No|approx|dept)\./gi,
      (m) => m.replace(/\./g, DOT))
    .replace(/(^|\s)([A-Z])\.(?=\s+[A-Z])/g, "$1$2" + DOT) // initials
    .replace(/(\d)\.(\d)/g, "$1" + DOT + "$2"); // decimals
  const parts = text.match(/[^.!?]+[.!?]+["”']?|[^.!?]+$/g) || [];
  return parts
    .map((part) => part.split(DOT).join(".").trim())
    .filter(Boolean)
    .map((part) => (/[.!?]$/.test(part) ? part : part + "."));
}

export function countSummarySentences(raw: string): number {
  return splitSummarySentences(raw).length;
}

function trimSentenceTo(sentence: string, budget: number): string {
  const clean = sentence.replace(/[.!?]+$/, "").trim();
  if (clean.length + 1 <= budget) return clean + ".";
  const window = clean.slice(0, Math.max(20, budget - 1));
  const wordCut = window.lastIndexOf(" ");
  const cut = (wordCut > 30 ? window.slice(0, wordCut) : window)
    .replace(/[,;:]+$/, "")
    .trim();
  return cut + ".";
}

/**
 * Tidy a model-written summary into exactly two sentences, single
 * paragraph, no bullets/quotes/heading, hard-capped at
 * SUMMARY_MAX_CHARACTERS. Extra sentences are dropped; when the two
 * sentences together exceed the cap both are trimmed at word
 * boundaries so the result never collapses to one sentence.
 */
export function capSummary(raw: string): string {
  const sentences = splitSummarySentences(raw);
  if (!sentences.length) return "";
  if (sentences.length === 1) {
    return sentences[0].length <= SUMMARY_MAX_CHARACTERS
      ? sentences[0]
      : trimSentenceTo(sentences[0], SUMMARY_MAX_CHARACTERS);
  }
  const [first, second] = sentences;
  const joined = first + " " + second;
  if (joined.length <= SUMMARY_MAX_CHARACTERS) return joined;
  // Keep both sentences: the first gets at most ~55% of the cap, the
  // second takes whatever remains (a short first sentence leaves more
  // room for the second).
  const firstBudget = Math.min(
    first.length,
    Math.max(90, Math.floor(SUMMARY_MAX_CHARACTERS * 0.55)),
  );
  const firstTrimmed = trimSentenceTo(first, firstBudget);
  const secondBudget = SUMMARY_MAX_CHARACTERS - firstTrimmed.length - 1;
  return firstTrimmed + " " + trimSentenceTo(second, secondBudget);
}

export interface SummaryCheck {
  ok: boolean;
  summary: string;
  sentences: number;
  reason: "ok" | "empty" | "one-sentence" | "too-short" | "too-long";
}

/**
 * Validate a model summary against the reference shape: exactly two
 * sentences, roughly 150-300 characters. The route retries once with a
 * corrective prompt when this fails — there is no offline fallback.
 */
export function checkSummary(raw: string): SummaryCheck {
  const summary = capSummary(raw);
  const sentences = countSummarySentences(summary);
  if (!summary) return { ok: false, summary, sentences: 0, reason: "empty" };
  if (sentences !== SUMMARY_SENTENCES)
    return { ok: false, summary, sentences, reason: "one-sentence" };
  if (summary.length < SUMMARY_MIN_CHARACTERS)
    return { ok: false, summary, sentences, reason: "too-short" };
  if (summary.length > SUMMARY_MAX_CHARACTERS)
    return { ok: false, summary, sentences, reason: "too-long" };
  return { ok: true, summary, sentences, reason: "ok" };
}

/**
 * Parse a model skills reply into exactly SKILLS_COUNT distinct skills.
 * Returns null when the reply cannot yield that many usable skills, so the
 * caller can error instead of showing a short/duplicated list.
 */
export function normalizeSkills(raw: string): string[] | null {
  const seen = new Set<string>();
  const skills: string[] = [];
  for (const part of String(raw ?? "").split(/[,\n;•|]/)) {
    const skill = part
      .replace(/^\s*(?:[-*•>]|\d+[.)])\s*/, "")
      .replace(/^["“]|["”]$/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\.+$/, "")
      .trim();
    if (!skill || skill.length > 60 || skill.split(" ").length > 6) continue;
    const key = skill.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    skills.push(skill);
    if (skills.length === SKILLS_COUNT) break;
  }
  return skills.length === SKILLS_COUNT ? skills : null;
}
