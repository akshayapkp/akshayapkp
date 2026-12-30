/**
 * Tap-to-fill suggestion lists for Customer Forms place/office fields
 * (Irfan 2026-12-30). ONE central place — to add a village / station /
 * place later, just add a line to the matching list below (nearest /
 * most-used first). `ml` is the Malayalam value filled into the form;
 * `en` is only for search matching when the customer types in English
 * (e.g. "then" -> തെന്നല). Suggestions never restrict typing: any
 * free-text value not in the list works exactly as before, and every
 * field stays optional. No PIN code list (not needed).
 */
export interface SuggestionItem { ml: string; en: string }

export const SUGGESTIONS = {
  villages: [
    { ml: "തെന്നല", en: "Thennala" },
    { ml: "എടരിക്കോട്", en: "Edarikode" },
    { ml: "വേങ്ങര", en: "Vengara" },
    { ml: "കണ്ണമംഗലം", en: "Kannamangalam" },
    { ml: "ഊരകം", en: "Oorakam" },
    { ml: "പറപ്പൂർ", en: "Parappur" },
    { ml: "ഒതുക്കുങ്ങൽ", en: "Othukkungal" },
    { ml: "എ.ആർ. നഗർ", en: "A R Nagar" },
    { ml: "മൂന്നിയൂർ", en: "Moonniyur" },
    { ml: "നന്നമ്പ്ര", en: "Nannambra" },
    { ml: "തിരൂരങ്ങാടി", en: "Tirurangadi" },
    { ml: "പെരുവള്ളൂർ", en: "Peruvallur" },
    { ml: "പരപ്പനങ്ങാടി", en: "Parappanangadi" },
    { ml: "നെടുവ", en: "Neduva" },
    { ml: "അരിയല്ലൂർ", en: "Ariyallur" },
    { ml: "വള്ളിക്കുന്ന്", en: "Vallikkunnu" },
    { ml: "തേഞ്ഞിപ്പലം", en: "Thenhipalam" },
    { ml: "താനൂർ", en: "Tanur" },
    { ml: "താനാളൂർ", en: "Tanalur" },
    { ml: "പൊന്മുണ്ടം", en: "Ponmundam" },
    { ml: "കൽപകഞ്ചേരി", en: "Kalpakanchery" },
    { ml: "വളവന്നൂർ", en: "Valavannur" },
    { ml: "തിരൂർ", en: "Tirur" },
  ],
  taluks: [
    { ml: "തിരൂരങ്ങാടി", en: "Tirurangadi" },
    { ml: "തിരൂർ", en: "Tirur" },
    { ml: "കൊണ്ടോട്ടി", en: "Kondotty" },
    { ml: "ഏറനാട്", en: "Eranad" },
    { ml: "പെരിന്തൽമണ്ണ", en: "Perinthalmanna" },
    { ml: "പൊന്നാനി", en: "Ponnani" },
    { ml: "നിലമ്പൂർ", en: "Nilambur" },
  ],
  districts: [
    { ml: "മലപ്പുറം", en: "Malappuram" },
    { ml: "കോഴിക്കോട്", en: "Kozhikode" },
    { ml: "പാലക്കാട്", en: "Palakkad" },
    { ml: "തൃശൂർ", en: "Thrissur" },
    { ml: "വയനാട്", en: "Wayanad" },
  ],
  policeStations: [
    { ml: "തിരൂരങ്ങാടി", en: "Tirurangadi" },
    { ml: "വേങ്ങര", en: "Vengara" },
    { ml: "പരപ്പനങ്ങാടി", en: "Parappanangadi" },
    { ml: "താനൂർ", en: "Tanur" },
    { ml: "കോട്ടക്കൽ", en: "Kottakkal" },
    { ml: "കടമ്പുഴ", en: "Kadampuzha" },
    { ml: "കൽപകഞ്ചേരി", en: "Kalpakanchery" },
    { ml: "തേഞ്ഞിപ്പലം", en: "Thenhipalam" },
    { ml: "കൊണ്ടോട്ടി", en: "Kondotty" },
    { ml: "മലപ്പുറം", en: "Malappuram" },
    { ml: "തിരൂർ", en: "Tirur" },
    { ml: "വാഴക്കാട്", en: "Vazhakkad" },
    { ml: "കരിപ്പൂർ", en: "Karipur" },
  ],
  places: [
    { ml: "പൂക്കിപ്പറമ്പ്", en: "Pookiparamb" },
    { ml: "തെന്നല", en: "Thennala" },
    { ml: "വാളക്കുളം", en: "Valakkulam" },
    { ml: "വെണ്ണിയൂർ", en: "Venniyur" },
    { ml: "എടരിക്കോട്", en: "Edarikode" },
    { ml: "കോട്ടക്കൽ", en: "Kottakkal" },
    { ml: "വേങ്ങര", en: "Vengara" },
    { ml: "കണ്ണമംഗലം", en: "Kannamangalam" },
    { ml: "ഊരകം", en: "Oorakam" },
    { ml: "പറപ്പൂർ", en: "Parappur" },
    { ml: "ഒതുക്കുങ്ങൽ", en: "Othukkungal" },
    { ml: "മൂന്നിയൂർ", en: "Moonniyur" },
    { ml: "നന്നമ്പ്ര", en: "Nannambra" },
    { ml: "തിരൂരങ്ങാടി", en: "Tirurangadi" },
    { ml: "ചെമ്മാട്", en: "Chemmad" },
    { ml: "പരപ്പനങ്ങാടി", en: "Parappanangadi" },
    { ml: "താനൂർ", en: "Tanur" },
    { ml: "തിരൂർ", en: "Tirur" },
    { ml: "മലപ്പുറം", en: "Malappuram" },
  ],
  purposes: [
    { ml: "സ്കോളർഷിപ്പ്", en: "Scholarship" },
    { ml: "വിദ്യാഭ്യാസം", en: "Education" },
    { ml: "ജോലി", en: "Job" },
    { ml: "കേന്ദ്ര സർക്കാർ ജോലി", en: "Central Government Job" },
    { ml: "പെൻഷൻ", en: "Pension" },
    { ml: "ചികിത്സ", en: "Treatment Medical" },
    { ml: "വീട് നിർമ്മാണം", en: "House Construction" },
  ],
} satisfies Record<string, SuggestionItem[]>;

export type SuggestionListName = keyof typeof SUGGESTIONS;

/**
 * Chips to show for the current input: nearest ~8 when empty; while
 * typing, Malayalam-substring or English-alias matches. Hidden once
 * the value exactly equals a list item (already filled). Free text
 * that matches nothing simply shows no chips and continues normally.
 */
export function filterSuggestions(
  list: SuggestionListName, value: string, limit = 8,
): SuggestionItem[] {
  const items = SUGGESTIONS[list];
  const q = String(value ?? "").trim();
  if (!q) return items.slice(0, limit);
  if (items.some(i => i.ml === q)) return [];
  const ql = q.toLowerCase();
  return items
    .filter(i => i.ml.includes(q) || i.en.toLowerCase().includes(ql))
    .slice(0, limit);
}
