/* Custom Status Links (2026-12-30, Irfan's direction).
 *
 * Status Center built-in statuses stay in-site (his firm rule). These
 * custom link cards are his explicit exception for services that cannot
 * work in-site (RC print, licence print, and any future link staff add):
 * clicking a card opens the official site in a new tab.
 *
 * Staff can add/edit/delete (his choice, not admin-only); every change
 * records who did it. Links are shared across centre computers through
 * one akshaya_shared_records row (see app/api/status-links/route.ts).
 * Seed entries below are used only until the first save — once a row
 * exists, staff edits/removals are final and seeds never resurrect.
 */

export interface StatusCustomLink {
  id: string;
  name: string;
  url: string;
  desc: string;
  colour: string;
  icon: string;
  on: boolean;
  order: number;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
}

export const STATUS_LINK_COLOURS = [
  "#b45309", "#2563eb", "#7c3aed", "#059669",
  "#0d9488", "#e11d48", "#0891b2", "#4f46e5",
] as const;

export const STATUS_LINK_ICONS = [
  "link", "car", "id-card", "landmark",
  "shield-check", "file-text", "globe", "clipboard-check",
] as const;

export const MAX_STATUS_LINKS = 20;
export const MAX_LINK_NAME = 60;
export const MAX_LINK_DESC = 60;
export const MAX_LINK_URL = 500;

export const SEED_STATUS_LINKS: StatusCustomLink[] = [
  {
    id: "seed-rc-print",
    name: "RC Print",
    url: "https://vahan.parivahan.gov.in/vahanservice/vahan/ui/onlineservice/form_print_Rc.xhtml",
    desc: "Vehicle + chassis number",
    colour: "#b45309",
    icon: "car",
    on: true,
    order: 0,
    createdBy: "",
    createdAt: "",
    updatedBy: "",
    updatedAt: "",
  },
  {
    id: "seed-licence-print",
    name: "Driving Licence Print",
    url: "https://sarathi.parivahan.gov.in/sarathiservice/stateSelection.do",
    desc: "Application number + DOB",
    colour: "#2563eb",
    icon: "id-card",
    on: true,
    order: 1,
    createdBy: "",
    createdAt: "",
    updatedBy: "",
    updatedAt: "",
  },
];

export type LinkValidation =
  | { ok: true; url: string }
  | { ok: false; error: string };

/** https-only official-site links. Friendly Malayalam errors. */
export function validateStatusLinkUrl(raw: unknown): LinkValidation {
  const value = String(raw ?? "").trim();
  if (!value) return { ok: false, error: "Link ഇടൂ." };
  if (value.length > MAX_LINK_URL) {
    return { ok: false, error: "Link വളരെ നീളമുണ്ട്. ശരിയായ link ആണോ എന്ന് check ചെയ്യൂ." };
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, error: "Link ശരിയല്ല. https:// എന്ന് തുടങ്ങുന്ന full link ഇടൂ." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "https:// link മാത്രമേ ഇടാൻ പറ്റൂ." };
  }
  if (!parsed.hostname.includes(".") || parsed.hostname.startsWith(".") || parsed.hostname.endsWith(".")) {
    return { ok: false, error: "Link ശരിയല്ല. Official site-ന്റെ full link ഇടൂ." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Link-ൽ password ഉള്ളത് ഇടാൻ പറ്റില്ല." };
  }
  return { ok: true, url: parsed.toString() };
}

export function validateStatusLinkFields(input: {
  name?: unknown;
  url?: unknown;
  desc?: unknown;
  colour?: unknown;
  icon?: unknown;
}): { ok: true; name: string; url: string; desc: string; colour: string; icon: string }
  | { ok: false; error: string } {
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "പേര് ഇടൂ." };
  if (name.length > MAX_LINK_NAME) {
    return { ok: false, error: `പേര് ${MAX_LINK_NAME} അക്ഷരത്തിൽ കൂടരുത്.` };
  }
  const urlCheck = validateStatusLinkUrl(input.url);
  if (!urlCheck.ok) return urlCheck;
  const desc = String(input.desc ?? "").trim().replace(/\s+/g, " ");
  if (desc.length > MAX_LINK_DESC) {
    return { ok: false, error: `ചെറിയ വിവരം ${MAX_LINK_DESC} അക്ഷരത്തിൽ കൂടരുത്.` };
  }
  const colour = String(input.colour ?? STATUS_LINK_COLOURS[0]);
  if (!(STATUS_LINK_COLOURS as readonly string[]).includes(colour)) {
    return { ok: false, error: "Colour ശരിയല്ല. List-ൽ നിന്ന് തിരഞ്ഞെടുക്കൂ." };
  }
  const icon = String(input.icon ?? "link");
  if (!(STATUS_LINK_ICONS as readonly string[]).includes(icon)) {
    return { ok: false, error: "Icon ശരിയല്ല. List-ൽ നിന്ന് തിരഞ്ഞെടുക്കൂ." };
  }
  return { ok: true, name, url: urlCheck.url, desc, colour, icon };
}

function cleanStoredLink(raw: unknown, index: number): StatusCustomLink | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const fields = validateStatusLinkFields(r);
  if (!fields.ok) return null;
  const id = String(r.id ?? "").trim().slice(0, 80);
  if (!id) return null;
  return {
    id,
    name: fields.name,
    url: fields.url,
    desc: fields.desc,
    colour: fields.colour,
    icon: fields.icon,
    on: r.on !== false,
    order: Number.isFinite(Number(r.order)) ? Number(r.order) : index,
    createdBy: String(r.createdBy ?? "").slice(0, 80),
    createdAt: String(r.createdAt ?? "").slice(0, 40),
    updatedBy: String(r.updatedBy ?? "").slice(0, 80),
    updatedAt: String(r.updatedAt ?? "").slice(0, 40),
  };
}

/** Normalise a stored payload. `null` payload (no row yet) -> seeds.
 *  A saved row is final: removed seeds never come back. */
export function linksFromPayload(payload: unknown): StatusCustomLink[] {
  if (!payload || typeof payload !== "object") return [...SEED_STATUS_LINKS];
  const rawLinks = (payload as Record<string, unknown>).links;
  if (!Array.isArray(rawLinks)) return [...SEED_STATUS_LINKS];
  const seen = new Set<string>();
  const links: StatusCustomLink[] = [];
  rawLinks.forEach((raw, index) => {
    const link = cleanStoredLink(raw, index);
    if (!link || seen.has(link.id) || seen.has(link.url)) return;
    seen.add(link.id);
    seen.add(link.url);
    links.push(link);
  });
  return links
    .sort((a, b) => a.order - b.order)
    .slice(0, MAX_STATUS_LINKS)
    .map((link, index) => ({ ...link, order: index }));
}

export function visibleStatusLinks(links: StatusCustomLink[]): StatusCustomLink[] {
  return links.filter((link) => link.on).sort((a, b) => a.order - b.order);
}

export function isDuplicateUrl(
  links: StatusCustomLink[],
  url: string,
  exceptId?: string
): boolean {
  return links.some((link) => link.url === url && link.id !== exceptId);
}
