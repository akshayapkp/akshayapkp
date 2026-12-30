/* Shared homepage service catalogue helpers: categories for the
   customer All Services section and the Settings -> Homepage
   Services visibility toggles, so both always agree. */

export const serviceCategory = (name: string) => {
  const n = name.toLowerCase();
  if (n.includes("aadhaar") || n.includes("aadhar")) return "Aadhaar";
  if (/\bpan\b/.test(n) || n.includes("pancard")) return "PAN";
  if (n.includes("passport")) return "Passport";
  if (n.includes("ration") || n.includes("food card")) return "Ration";
  if (n.includes("driving") || n.includes("licence") || n.includes("license") || n.includes("vehicle") || n.includes("rc ") || n.includes("fastag")) return "Driving / Vehicle";
  if (n.includes("scholarship") || n.includes("exam") || n.includes("psc") || n.includes("neet") || n.includes("keam") || n.includes("cuet") || n.includes("upsc") || n.includes("ssc") || n.includes("rrb") || n.includes("ibps") || n.includes("education") || n.includes("sslc") || n.includes("plus two") || n.includes("degree") || n.includes("abc id") || n.includes("nad /")) return "Education / Exam";
  if (n.includes("land") || n.includes("property") || n.includes("mutation") || n.includes("pokkuvaravu") || n.includes("encumbrance") || n.includes("deed") || n.includes("possession") || n.includes("building permit") || n.includes("ownership transfer of building") || n.includes("panchayat") || n.includes("municipality tax")) return "Land / Revenue";
  if (n.includes("bank") || n.includes("epf") || n.includes("esic") || n.includes("income tax") || n.includes("itr") || n.includes("gst") || n.includes("professional tax")) return "Bank / Tax";
  if (n.includes("udyam") || n.includes("fssai") || n.includes("trade license") || n.includes("food license") || n.includes("food safety") || n.includes("arms license") || n.includes("fire noc") || n.includes("tree cutting")) return "Business / Licence";
  if (n.includes("ticket") || n.includes("irctc") || n.includes("flight") || n.includes("bus")) return "Ticket / Travel";
  if (n.includes("ayushman") || n.includes("e-shram") || n.includes("pm kisan") || n.includes("lpg") || n.includes("solar") || n.includes("employment exchange") || n.includes("voter") || n.includes("digilocker") || n.includes("police") || n.includes("attestation") || n.includes("apostille") || n.includes("mea ") || n.includes("senior citizen") || n.includes("life certificate") || n.includes("k-fon") || n.includes("welfare") || n.includes("fisheries") || n.includes("handloom") || n.includes("veterinary") || n.includes("court")) return "Govt / Welfare";
  if (n.includes("bill") || n.includes("recharge") || n.includes("utility") || n.includes("electricity") || n.includes("water") || n.includes("tax payment")) return "Bill / Recharge";
  if (n.includes("certificate") || n.includes("birth") || n.includes("death") || n.includes("income") || n.includes("caste") || n.includes("community") || n.includes("residence") || n.includes("marriage")) return "Certificates";
  return "Other";
};

/* Malayalam-first category labels + display order for the customer
   All Services section. Keys stay English internally. */
export const CATEGORY_LABELS: Record<string, string> = {
  "": "എല്ലാ സേവനങ്ങളും",
  Aadhaar: "ആധാർ",
  PAN: "PAN കാർഡ്",
  Passport: "പാസ്‌പോർട്ട്",
  Certificates: "സർട്ടിഫിക്കറ്റുകൾ",
  Ration: "റേഷൻ കാർഡ്",
  "Driving / Vehicle": "ഡ്രൈവിംഗ് / വാഹനം",
  "Education / Exam": "വിദ്യാഭ്യാസം / പരീക്ഷ",
  "Land / Revenue": "ഭൂമി / റവന്യൂ",
  "Bank / Tax": "ബാങ്ക് / നികുതി",
  "Business / Licence": "ബിസിനസ് / ലൈസൻസ്",
  "Ticket / Travel": "ടിക്കറ്റ് / യാത്ര",
  "Govt / Welfare": "സർക്കാർ / ക്ഷേമം",
  "Bill / Recharge": "ബിൽ / റീചാർജ്",
  Other: "മറ്റുള്ളവ",
};
export const CATEGORY_ORDER = Object.keys(CATEGORY_LABELS).filter(Boolean);
export const categoryLabel = (category: string) => CATEGORY_LABELS[category] || category;

export const normalizeServiceKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9\u0D00-\u0D7F]+/g, "");

/** A service stopped in Settings -> Homepage Services is stored by
 *  name in homepageSettings.hiddenServices; compare normalized so
 *  case/spacing differences never resurrect it. Default: all ON. */
export const isServiceHidden = (name: string, hiddenServices?: string[] | null) =>
  Array.isArray(hiddenServices) &&
  hiddenServices.some((hidden) => normalizeServiceKey(String(hidden)) === normalizeServiceKey(name));
