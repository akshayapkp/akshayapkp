import type { WorkItem } from "./types";
import { parsePanReceipt } from "./parsers/pan";
import { parseAadhaarReceipt } from "./parsers/aadhaar";
import { parseRationCardReceipt } from "./parsers/ration";
import { parseEdistrictCertificateReceipt } from "./parsers/edistrictcertificate";

/* Work Status receipt/paste parser.
   Specific receipt parsers run first (strong markers only, so one
   service's receipt is never hijacked by another parser), then a
   generic labelled-data parser for pasted service-centre data / QR
   text: Name, Mobile, Application/Reference No, Service, Date.
   Missing name/phone/date from a specific parser are filled from
   the generic labelled extraction. Nothing is logged. */

const currentStaff = () => {
  try {
    if (typeof window === "undefined") return "";
    const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
    return String(user.username || "");
  } catch {
    return "";
  }
};

export function extractPhone(text: string): string {
  const labelled = text.match(
    /(?:mobile|phone|contact|mob\.?|അപേക്ഷകന്റെ\s*നമ്പര്?|മൊബൈൽ)[^\d+]{0,30}(?:\+?91[\s-]?|0)?([6-9]\d{4}[\s-]?\d{5})\b/i
  );
  if (labelled) return labelled[1].replace(/\D/g, "");
  const intl = text.match(/\+91[\s-]?([6-9]\d{9})\b/);
  if (intl) return intl[1];
  const spaced = text.match(/\b([6-9]\d{4})[\s-](\d{5})\b/);
  if (spaced) return spaced[1] + spaced[2];
  const plain = text.match(/\b([6-9]\d{9})\b/);
  return plain ? plain[1] : "";
}

export function extractLabelledName(text: string): string {
  const patterns = [
    /(?:applicant\s*name|customer\s*name|name\s*of\s*applicant|name)\s*[:\-]\s*([A-Za-z][A-Za-z .'-]{1,60})/i,
    /അപേക്ഷകന്റെ\s*പേര്[^\n:]*[:：–-]\s*([A-Za-z][A-Za-z .'-]{1,60})/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      const name = match[1]
        .split(/\s+(?:mobile|phone|application|reference|service|date|address)\b/i)[0]
        .replace(/\s+/g, " ")
        .trim()
        .replace(/[^A-Za-z .'-]+$/, "")
        .trim();
      if (name.length >= 2) return name;
    }
  }
  return "";
}

const extractDate = (text: string) => {
  const labelled = text.match(
    /(?:\bdate(?!\s+of\s+birth)|തീയതി)[^\d]{0,20}(\d{2}[\/\-]\d{2}[\/\-]\d{4})/i
  );
  if (labelled) return labelled[1].replace(/-/g, "/");
  const dob = text.match(/date\s+of\s+birth[^\d]{0,20}(\d{2}[\/\-]\d{2}[\/\-]\d{4})/i)?.[1]?.replace(/-/g, "/");
  const any = [...text.matchAll(/\b(\d{2}[\/\-]\d{2}[\/\-]\d{4})\b/g)]
    .map(m => m[1].replace(/-/g, "/"))
    .find(d => d !== dob);
  return any || "";
};

function parseGeneric(text: string): WorkItem | null {
  const clean = text.replace(/\r/g, "").trim();
  if (!clean) return null;

  const referenceMatch =
    clean.match(
      /(?:application\s*(?:no|number|id)|appl\.?\s*no|reference\s*(?:no|number|id)|registration\s*(?:no|number)|acknowledgement\s*(?:no|number)?|enrol+ment\s*(?:no|number)?|file\s*(?:no|number)|token\s*(?:no|number)?|receipt\s*(?:no|number)|അപേക്ഷ\s*നമ്പര്?)\s*[:\-#]?\s*([A-Za-z0-9][A-Za-z0-9\-\/]{3,30})/i
    ) || clean.match(/\b(\d{4}\/\d{5}\/\d{5})\b/);
  const reference = referenceMatch ? referenceMatch[1].trim() : "";
  const phone = extractPhone(clean);
  const name = extractLabelledName(clean);

  // Need something identifiable: a reference, or name + mobile.
  if (!reference && !(name && phone)) return null;

  const serviceMatch = clean.match(
    /(?:service|transaction|സേവനം)\s*[:\-]\s*([^\n]{2,70})/i
  );
  let service = serviceMatch ? serviceMatch[1].trim() : "";
  if (!service) {
    const upper = clean.toUpperCase();
    if (upper.includes("AADHAAR") || upper.includes("UIDAI")) service = "Aadhaar";
    else if (/\bPAN\b/.test(upper)) service = "PAN";
    else if (upper.includes("RATION")) service = "Ration Card";
    else if (upper.includes("PASSPORT")) service = "Passport";
    else if (upper.includes("CERTIFICATE")) service = "Certificate";
    else service = "General Service";
  }

  const staff = currentStaff();
  return {
    id: crypto.randomUUID(),
    service,
    name,
    phone,
    reference,
    date: extractDate(clean),
    staff,
    addedBy: staff,
    receiptUrl: "",
    receiptType: "image",
    status: "Pending",
  };
}

export function extractWorkData(text: string): WorkItem | null {
  if (!text || !text.trim()) return null;

  // Strong-marker parsers first; e-District last among specifics
  // because its labels (Application No etc.) appear on many receipts.
  const parsed =
    parsePanReceipt(text) ||
    parseRationCardReceipt(text) ||
    parseAadhaarReceipt(text) ||
    parseEdistrictCertificateReceipt(text) ||
    parseGeneric(text);
  if (!parsed) return null;

  const staff = currentStaff();
  return {
    ...parsed,
    name: parsed.name && parsed.name !== "Unknown Name" ? parsed.name : extractLabelledName(text),
    phone: parsed.phone || extractPhone(text),
    date: parsed.date && parsed.date !== "N/A" ? parsed.date : extractDate(text),
    reference: parsed.reference && parsed.reference !== "N/A" ? parsed.reference : "",
    staff: staff || (parsed.staff !== "Current User" ? parsed.staff : ""),
    addedBy: staff || parsed.addedBy || "",
  };
}
