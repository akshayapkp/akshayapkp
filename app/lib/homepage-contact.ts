export const CENTRE_CONTACT_DEFAULTS = {
  email: "",
  mobile: "9447906582",
  mobile2: "",
  whatsapp: "9037296582",
  address: "അക്ഷയ സെന്റർ, പൂക്കിപ്പറമ്പ്, വാളക്കുളം, മലപ്പുറം, കേരളം 676508",
  hours: "തിങ്കൾ – ശനി: രാവിലെ 9:30 – വൈകുന്നേരം 6:30",
  mapQuery: "Akshaya Centre Pookiparamb Valakkulam Malappuram Kerala 676508",
  mapUrl: "",
  latitude: "",
  longitude: "",
};

export const BOOKING_DEFAULTS = {
  enabled: true,
  whatsapp: "9037296582",
  sameAsEnquiry: true,
  whatsappTemplate:
    "അക്ഷയ സെന്റർ പൂക്കിപ്പറമ്പ്\nപുതിയ സേവന അപേക്ഷ\n--------------------\nഅപേക്ഷ നമ്പർ: {applicationNumber}\nസേവനം: {service}\nപേര്: {name}\nമൊബൈൽ: {mobile}\nതീയതി: {date}\n\nആവശ്യമായ രേഖകൾ ഞാൻ attach ചെയ്ത് അയയ്ക്കുന്നു.",
};

export type CentreContact = typeof CENTRE_CONTACT_DEFAULTS;
export type BookingSettings = typeof BOOKING_DEFAULTS;

export function mergeContact(saved?: Partial<CentreContact> | null): CentreContact {
  const out = { ...CENTRE_CONTACT_DEFAULTS };
  if (!saved) return out;
  for (const key of Object.keys(out) as (keyof CentreContact)[]) {
    const value = String(saved[key] ?? "").trim();
    if (value) out[key] = value;
  }
  return out;
}

export function mergeBooking(saved?: Partial<BookingSettings> | null): BookingSettings {
  return {
    enabled: saved?.enabled !== false,
    whatsapp: String(saved?.whatsapp || "").trim() || BOOKING_DEFAULTS.whatsapp,
    sameAsEnquiry: saved?.sameAsEnquiry !== false,
    whatsappTemplate: String(saved?.whatsappTemplate || "").trim() || BOOKING_DEFAULTS.whatsappTemplate,
  };
}

export function normalizeIndianNumber(value: string) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 10) digits = "91" + digits;
  else if (digits.length === 11 && digits.startsWith("0")) digits = "91" + digits.slice(1);
  return digits;
}

export function telHref(value: string) {
  const digits = normalizeIndianNumber(value);
  return digits ? `tel:+${digits}` : "#contact";
}

export function whatsappHref(value: string, message?: string) {
  const digits = normalizeIndianNumber(value);
  if (!digits) return "#contact";
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}

export function mapLinks(contact: CentreContact) {
  const lat = Number(contact.latitude);
  const lng = Number(contact.longitude);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0;
  const query = hasCoords ? `${lat},${lng}` : contact.mapQuery || contact.address;
  return {
    hasCoords,
    embed: `https://www.google.com/maps?q=${encodeURIComponent(query)}&z=16&output=embed`,
    directions: contact.mapUrl || `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`,
    search: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
  };
}

export function fillTemplate(template: string, values: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? "");
}
