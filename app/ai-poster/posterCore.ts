/* AI Poster — shared pure logic (client + server).
   Prompt building, size definitions, banner geometry and friendly
   error mapping live here so they can be unit-tested without any
   AI key or browser. No secrets, no network in this file. */

export type PosterLanguage = "ml" | "en";

export interface PosterSize {
  id: string;
  label: string;
  sub: string;
  width: number;
  height: number;
  /** Aspect ratio string sent to the image model. */
  aspect: string;
}

export const POSTER_SIZES: PosterSize[] = [
  { id: "poster", label: "Poster 3:4", sub: "1500 × 2000", width: 1500, height: 2000, aspect: "3:4" },
  { id: "status", label: "WhatsApp Status 9:16", sub: "1080 × 1920", width: 1080, height: 1920, aspect: "9:16" },
  { id: "square", label: "Square 1:1", sub: "1600 × 1600", width: 1600, height: 1600, aspect: "1:1" },
  { id: "a4", label: "A4 Portrait", sub: "2480 × 3508 · print", width: 2480, height: 3508, aspect: "3:4" },
];

export function posterSizeById(id: unknown): PosterSize {
  return POSTER_SIZES.find((s) => s.id === id) || POSTER_SIZES[0];
}

export const OCCASIONS = [
  "New Year",
  "Onam",
  "Eid",
  "Christmas",
  "Holiday Notice",
  "Service Alert",
  "New Service",
  "General",
] as const;

export function cleanOccasion(v: unknown): string {
  return typeof v === "string" && (OCCASIONS as readonly string[]).includes(v)
    ? v
    : "General";
}

/** Bottom centre-banner height for a final export size. The banner
    is composited by us (official logo + centre name + phone), so
    those details are always correct even if the AI image text is
    not. Roughly 11% of height, clamped for square/status. */
export function bannerHeight(size: PosterSize): number {
  const ratio = size.id === "square" ? 0.13 : size.id === "status" ? 0.1 : 0.11;
  return Math.round(size.height * ratio);
}

export interface ContentRequest {
  subject: string;
  occasion: string;
  language: PosterLanguage;
  centreName: string;
  phone: string;
  /** suggest = rewrite with staff suggestion; picture = new picture prompt only */
  action: "generate" | "suggest" | "picture";
  heading?: string;
  content?: string;
  suggestion?: string;
}

/** Prompt for the text model. Hard rules fix the reference tool's
    two failures: centre name/phone were dropped, and a greeting
    drifted into a services pitch. */
export function buildContentPrompt(req: ContentRequest): string {
  const langName = req.language === "ml" ? "Malayalam" : "English";
  const lines = [
    "You are a poster copywriter for an Akshaya e-Centre in Kerala, India.",
    `Write poster copy in ${langName}. Occasion: ${req.occasion}.`,
    "STRICT RULES:",
    `- Keep the meaning of the subject exactly. A greeting must stay a greeting; a holiday notice must stay a notice. Do not turn it into a services advertisement unless the subject asks for that.`,
    `- The centre name is "${req.centreName}". Mention it naturally in the content. Never drop it, never rename it.`,
  ];
  if (req.phone) {
    lines.push(
      `- The centre phone number is ${req.phone}. Include it exactly as written in the content. Never drop or change a digit.`
    );
  }
  lines.push(
    "- Preserve every date, day, time, venue and amount from the subject exactly.",
    "- Never invent dates, offers, prices or facts that are not in the subject.",
    "- Heading: short and bold, maximum 8 words. Content: 2-4 short lines suitable for a poster, warm and clear.",
    "- Picture subject: one structured English image prompt with exactly these parts: 'Subject: ... Subject style: ... Details: ...'. Describe a beautiful poster scene for the occasion. Do not ask the image model to draw the centre name or phone number (a banner is added separately).",
    ""
  );
  if (req.action === "suggest") {
    lines.push(
      "Revise the existing poster copy using ONLY the staff suggestion below. Keep everything else, including centre name and phone.",
      `Staff suggestion: ${req.suggestion || ""}`,
      `Existing heading: ${req.heading || ""}`,
      `Existing content: ${req.content || ""}`,
      `Original subject: ${req.subject}`
    );
  } else if (req.action === "picture") {
    lines.push(
      "Write a NEW picture subject (different scene/style) for this existing poster copy. Return the same heading and content unchanged.",
      `Existing heading: ${req.heading || ""}`,
      `Existing content: ${req.content || ""}`,
      `Original subject: ${req.subject}`
    );
  } else {
    lines.push(`Poster subject and details from staff: ${req.subject}`);
  }
  lines.push(
    "",
    'Reply with ONLY a JSON object, no markdown fences: {"heading":"...","content":"...","pictureSubject":"..."}'
  );
  return lines.join("\n");
}

export interface PosterContent {
  heading: string;
  content: string;
  pictureSubject: string;
}

/** Parse the text model's JSON reply, tolerating code fences. */
export function parseContentReply(raw: string): PosterContent | null {
  if (!raw) return null;
  const stripped = raw.replace(/```(?:json)?/gi, "").trim();
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(stripped.slice(start, end + 1));
    const heading = typeof parsed?.heading === "string" ? parsed.heading.trim() : "";
    const content = typeof parsed?.content === "string" ? parsed.content.trim() : "";
    const pictureSubject =
      typeof parsed?.pictureSubject === "string" ? parsed.pictureSubject.trim() : "";
    if (!heading || !content) return null;
    return { heading, content, pictureSubject };
  } catch {
    return null;
  }
}

export interface ImageRequest {
  heading: string;
  content: string;
  pictureSubject: string;
  occasion: string;
  language: PosterLanguage;
  size: PosterSize;
  hasReference: boolean;
}

/** Prompt for the image model. The AI draws heading + content;
    the centre banner strip is left empty for our composite. */
export function buildImagePrompt(req: ImageRequest): string {
  const langName = req.language === "ml" ? "Malayalam" : "English";
  const bannerPct = Math.round((bannerHeight(req.size) / req.size.height) * 100);
  const lines = [
    `Design a beautiful ${req.occasion} poster for an Akshaya e-Centre in Kerala, India. Portrait ${req.size.aspect} composition.`,
    "",
    "TEXT TO RENDER ON THE POSTER (copy exactly, character by character, correct spelling):",
    `Heading (large, bold, at the top): ${req.heading}`,
    `Content (clear, readable, below the heading): ${req.content}`,
    "",
    `The heading and content are in ${langName}. Render every ${langName} character correctly — do not transliterate, translate, shorten or invent extra words. No other text, no logos, no phone numbers, no watermarks anywhere in the image.`,
    "",
    `Picture: ${req.pictureSubject}`,
    "",
    `Layout: heading at top, picture scene in the middle, content below it. Leave the bottom ${bannerPct}% of the poster as a clean, plain, empty strip (solid colour or gentle gradient, no text, no objects) — a centre banner will be placed there afterwards. Keep all important content above that strip.`,
    "Style: premium, festive, high contrast, print-quality, rich colours, clean typography with generous spacing.",
  ];
  if (req.hasReference) {
    lines.push(
      "Follow the attached reference image's layout, colour palette and typography style closely, but with the new heading, content and picture described above."
    );
  }
  return lines.join("\n");
}

/** Friendly staff-facing message for an upstream AI failure.
    Never exposes raw provider errors, keys or model internals. */
export function mapAiError(status: number, providerMessage = "", provider: string = "gemini"): string {
  const m = providerMessage.toLowerCase();
  if (
    status === 402 ||
    m.includes("billing") ||
    m.includes("paid tier") ||
    m.includes("payment") ||
    m.includes("prepay")
  ) {
    return provider === "openai"
      ? "AI poster service-inu billing enable cheyyanam. ChatGPT (OpenAI) account-il billing on aakkiyittu veendum try cheyyu. (AI image generation needs billing enabled on the OpenAI account.)"
      : provider === "claude"
        ? "AI service-inu credits venam. Claude account-il credits vaangiyittu veendum try cheyyu. (AI needs credits on the Claude account.)"
        : provider === "groq" || provider === "custom"
          ? "AI service-inu billing/credits venam. Aa AI account-il billing check cheythittu veendum try cheyyu. (AI needs billing/credits on that account.)"
          : "AI poster service-inu billing enable cheyyanam. Gemini account-il billing on aakkiyittu veendum try cheyyu. (AI image generation needs billing enabled on the Gemini account.)";
  }
  if (status === 429 || m.includes("quota") || m.includes("rate limit") || m.includes("resource_exhausted")) {
    return "AI-yude innathe upayoga paridhi kazhinju. Kurachu kazhinju veendum try cheyyu. (AI quota reached — please try again later.)";
  }
  if (status === 401 || status === 403 || m.includes("api key") || m.includes("permission")) {
    return "AI service ippol labhyamalla (setting prasnam). Admin-ine ariyikku. (AI service is not available — please inform the admin.)";
  }
  if (status === 404 || m.includes("model") && m.includes("not found")) {
    return "AI poster model ippol labhyamalla. Kurachu kazhinju veendum try cheyyu. (AI poster model unavailable — try again later.)";
  }
  if (m.includes("safety") || m.includes("blocked") || m.includes("prohibited")) {
    return "Ee subject vechu poster undakkan AI sammathichilla. Subject kurachu maatti veendum try cheyyu. (AI refused this subject — please reword it.)";
  }
  if (status >= 500) {
    return "AI service thalkaalikamayi labhyamalla. Veendum try cheyyu. (AI service temporarily unavailable.)";
  }
  return "Poster undakkan kazhinjilla. Veendum try cheyyu. (Could not create the poster — please try again.)";
}

export const AI_UNAVAILABLE_MESSAGE =
  "AI service ippol labhyamalla (setting prasnam). Admin-ine ariyikku. (AI service is not available — please inform the admin.)";

/** Approx cost note shown to staff (image model ~$0.034-0.05). */
export const COST_NOTE = "Approx AI cost: ₹3–5 per poster (centre Gemini account)";

/** Validate a style-reference upload before it leaves the browser. */
export function validateReferenceImage(type: string, bytes: number): string | null {
  if (!["image/png", "image/jpeg", "image/webp"].includes(type)) {
    return "Style reference must be a PNG, JPG or WebP image.";
  }
  if (bytes > 4 * 1024 * 1024) return "Style reference image is too large (max 4 MB).";
  if (bytes <= 0) return "Style reference image is empty.";
  return null;
}
