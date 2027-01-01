// Malayalam display helpers for ജോബ് തിരയാം (customer + staff).
// Pure/server-safe: API routes import todayInKerala from here, never from
// a "use client" component.

export function todayInKerala(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

const MONTHS = [
  "ജനുവരി", "ഫെബ്രുവരി", "മാർച്ച്", "ഏപ്രിൽ", "മേയ്", "ജൂൺ",
  "ജൂലൈ", "ഓഗസ്റ്റ്", "സെപ്റ്റംബർ", "ഒക്ടോബർ", "നവംബർ", "ഡിസംബർ",
];

export function formatJobDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return `${day} ${MONTHS[month - 1] || ""} ${year}`;
}

export function daysLeftLabelMl(left: number): string {
  if (left < 0) return "കാലാവധി കഴിഞ്ഞു";
  if (left === 0) return "ഇന്ന് അവസാനിക്കും";
  if (left === 1) return "നാളെ അവസാനിക്കും";
  return `ഇനി ${left} ദിവസം`;
}

export const QUALIFICATION_LABELS: Record<string, string> = {
  All: "എല്ലാം",
  SSLC: "SSLC",
  PlusTwo: "Plus Two",
  Degree: "Degree",
  Other: "മറ്റുള്ളവ",
};

export const CENTRE_WHATSAPP = "9037296582";
export const CENTRE_CALL = "9447906582";

/** WhatsApp Web chat (centre uses WhatsApp Web, not the app protocol). */
export function jobWhatsappHref(postTitle: string): string {
  const text = `നമസ്കാരം, "${postTitle}" ജോലിക്ക് അപേക്ഷിക്കണം. വിശദാംശങ്ങൾ പറയാമോ?`;
  return `https://web.whatsapp.com/send?phone=91${CENTRE_WHATSAPP}&text=${encodeURIComponent(text)}`;
}
