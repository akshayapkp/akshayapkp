import type { Notice } from "@/data/notices";

// Strict validation for notices submitted to /api/notices/update.
// The update token can ONLY replace this list; anything outside the
// shape below is rejected, never executed or rendered as HTML.

const TAGS = new Set(["പരീക്ഷ", "സ്കോളർഷിപ്പ്", "PSC", "മറ്റുള്ളവ"]);
const ALLOWED_KEYS = new Set(["title", "lastDate", "description", "tag", "link", "documents"]);
const HTML_ISH = /<[^>]*>|javascript:|data:/i;
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

function cleanString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed || trimmed.length > max || HTML_ISH.test(trimmed) || CONTROL_CHARS.test(value)) return null;
  return trimmed;
}

export function validateNotices(payload: unknown): { notices: Notice[] } | { error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { error: "Body must be JSON: {\"notices\":[...]}" };
  }
  for (const key of Object.keys(payload as Record<string, unknown>)) {
    if (key !== "notices") return { error: `unknown top-level field "${key}"` };
  }
  const list = (payload as Record<string, unknown>).notices;
  if (!Array.isArray(list) || list.length === 0 || list.length > 40) {
    return { error: "notices must be an array of 1-40 items" };
  }
  const notices: Notice[] = [];
  for (const [i, raw] of list.entries()) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { error: `notices[${i}] must be an object` };
    }
    const item = raw as Record<string, unknown>;
    for (const key of Object.keys(item)) {
      if (!ALLOWED_KEYS.has(key)) return { error: `notices[${i}]: unknown field "${key}"` };
    }
    const title = cleanString(item.title, 160);
    const description = cleanString(item.description, 400);
    if (!title) return { error: `notices[${i}].title: required, max 160 chars, no HTML` };
    if (!description) return { error: `notices[${i}].description: required, max 400 chars, no HTML` };

    const notice: Notice = { title, description };

    if (item.lastDate !== undefined && item.lastDate !== null && item.lastDate !== "") {
      if (typeof item.lastDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(item.lastDate)) {
        return { error: `notices[${i}].lastDate must be YYYY-MM-DD` };
      }
      const year = Number(item.lastDate.slice(0, 4));
      if (year < 2020 || year > 2100) return { error: `notices[${i}].lastDate year out of range` };
      const d = new Date(item.lastDate + "T00:00:00Z");
      if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== item.lastDate) {
        return { error: `notices[${i}].lastDate is not a real date` };
      }
      notice.lastDate = item.lastDate;
    }
    if (item.tag !== undefined && item.tag !== null && item.tag !== "") {
      const tag = cleanString(item.tag, 30);
      if (!tag || !TAGS.has(tag)) {
        return { error: `notices[${i}].tag must be one of: ${[...TAGS].join(", ")}` };
      }
      notice.tag = tag;
    }
    if (item.link !== undefined && item.link !== null && item.link !== "") {
      const link = cleanString(item.link, 500);
      if (!link || /\s/.test(link) || !link.startsWith("https://")) {
        return { error: `notices[${i}].link must be an https URL` };
      }
      try { new URL(link); } catch { return { error: `notices[${i}].link is not a valid URL` }; }
      notice.link = link; // stored for staff/reference; never shown publicly
    }
    if (item.documents !== undefined && item.documents !== null) {
      if (!Array.isArray(item.documents) || item.documents.length > 10) {
        return { error: `notices[${i}].documents must be an array of max 10 strings` };
      }
      const docs: string[] = [];
      for (const doc of item.documents) {
        const cleaned = cleanString(doc, 120);
        if (!cleaned) return { error: `notices[${i}].documents: each max 120 chars, no HTML` };
        docs.push(cleaned);
      }
      if (docs.length) notice.documents = docs;
    }
    notices.push(notice);
  }
  return { notices };
}
