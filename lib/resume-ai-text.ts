// Shared text rules for the Resume Builder AI summary / skills generation.
// Behaviour matches the reference editor: one click, result replaces the
// field in place, no length/tone options. Kept dependency-free so the
// normalisation rules can be unit-tested directly.

export const SUMMARY_VALIDATION_MESSAGE =
  "Add a job title, education, or experience first, so there is something to summarize.";
export const SKILLS_VALIDATION_MESSAGE =
  "Add a job title or some experience first, so there is something to base skills on.";

// Reference summaries run ~185-255 characters; 300 is the hard cap.
export const SUMMARY_MAX_CHARACTERS = 300;
export const SKILLS_COUNT = 4;

export function cleanAiText(value: unknown, max = 500): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * Tidy a model-written summary: single paragraph, no bullets/quotes/heading,
 * hard-capped at SUMMARY_MAX_CHARACTERS, trimming at a sentence boundary
 * when possible so it never ends mid-sentence.
 */
export function capSummary(raw: string): string {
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
  if (text.length <= SUMMARY_MAX_CHARACTERS) return text;

  const window = text.slice(0, SUMMARY_MAX_CHARACTERS);
  // Last sentence end inside the cap (avoid cutting after abbreviations
  // like "B.Sc." by requiring a following space or end-of-window).
  let cut = -1;
  for (const match of window.matchAll(/[.!?](?=\s|$)/g)) {
    cut = (match.index ?? 0) + 1;
  }
  if (cut >= 80) return window.slice(0, cut).trim();
  const wordCut = window.lastIndexOf(" ");
  text = (wordCut > 80 ? window.slice(0, wordCut) : window).replace(/[,;:]+$/, "").trim();
  return /[.!?]$/.test(text) ? text : text + ".";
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
