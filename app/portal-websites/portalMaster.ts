/* Portal Websites master data.
   Seed portals = the essential websites an Akshaya centre uses daily.
   Seed services = the existing Service Document Generator catalogue
   (SERVICE_CATALOG) mapped to portals by name rules below — document
   lists are reused as-is, never invented. Anything unmapped lands in
   "Other Services" so no catalogue service is ever lost.
   Staff edits (Master mode) replace this seed in the shared record;
   see /api/portal-websites. */

import { SERVICE_CATALOG, type ServiceDocument } from "../dashboard/tools/serviceDocumentCatalog";

export type Portal = {
  id: string;
  name: string;
  ml: string;
  url: string; // "" = link not added yet (Master can add it)
  category: string;
  note: string;
  color: string; // tailwind gradient classes (literal, for purge)
};

export type PortalService = {
  id: string;
  name: string;
  ml: string;
  docs: ServiceDocument[];
  portalId: string;
  custom?: boolean;
};

export type PortalMaster = {
  version: number;
  portals: Portal[];
  services: PortalService[];
};

export const OTHER_PORTAL_ID = "other-services";

export const PORTAL_CATEGORIES = [
  "Kerala Govt",
  "Central Govt",
  "Bills & Utilities",
  "Education & Jobs",
  "Welfare & Pension",
  "Centre",
] as const;

type SeedPortal = Portal & { match?: RegExp };

/* Order matters: first matching portal wins for a catalogue service. */
const SEED_PORTALS: SeedPortal[] = [
  { id: "edistrict", name: "eDistrict Kerala", ml: "ഇ-ഡിസ്ട്രിക്ട് കേരള", url: "https://edistrict.kerala.gov.in/", category: "Kerala Govt", note: "Revenue certificates — income, caste, nativity…", color: "from-sky-500 to-blue-700",
    match: /CERTIFICATE|NON ?CREAMY|FAMILY MEMBERSHIP|ONE AND THE SAME|RELATIONSHIP|RESIDENCE|DOMICILE|NATIVITY|INCOME CERT|CASTE|LEGALHEIR|DEPENDENCY|DESTITUTE|WIDOW|NON REMARRIAGE|BPL|MINORITY|IDENTIFICATION|SEARCH RECEIPT|EDISTRICT/ },
  { id: "akshaya", name: "Akshaya Kerala", ml: "അക്ഷയ കേരള", url: "https://akshaya.kerala.gov.in/", category: "Centre", note: "Akshaya project — services & notifications", color: "from-violet-500 to-fuchsia-700" },
  { id: "myaadhaar", name: "myAadhaar / UIDAI", ml: "ആധാർ (UIDAI)", url: "https://myaadhaar.uidai.gov.in/", category: "Central Govt", note: "Aadhaar update, PVC card, download", color: "from-orange-500 to-rose-600",
    match: /AADHAAR|AADHAR|യു\.ഡി\.ഐ\.ഡി/ },
  { id: "passport", name: "Passport Seva", ml: "പാസ്‌പോർട്ട് സേവ", url: "https://www.passportindia.gov.in/", category: "Central Govt", note: "New passport, renewal, PCC abroad", color: "from-indigo-500 to-blue-800",
    match: /^PASSPORT|ECNR/ },
  { id: "kerala-police", name: "Kerala Police", ml: "കേരള പോലീസ്", url: "https://keralapolice.gov.in/", category: "Kerala Govt", note: "PCC, police services", color: "from-slate-600 to-slate-900",
    match: /\bPCC\b|POLICE|GD REPORT/ },
  { id: "sarathi", name: "Sarathi (Driving Licence)", ml: "സാരഥി — ഡ്രൈവിംഗ് ലൈസൻസ്", url: "https://sarathi.parivahan.gov.in/", category: "Central Govt", note: "Learner, driving licence, badge", color: "from-teal-500 to-emerald-700",
    match: /DRIVING|BADGE|LEARNER/ },
  { id: "vahan", name: "Vahan / Parivahan", ml: "വാഹൻ — വാഹന സേവനങ്ങൾ", url: "https://vahan.parivahan.gov.in/", category: "Central Govt", note: "RC, vehicle tax, permit, challan, FASTag", color: "from-cyan-500 to-teal-700",
    match: /\bRC\b|VEHICLE|FASTAG|CAMERA FINE|CHALLAN|HYPOTHECATION|RICKSHAW|CHECK POST|ONE TIME TAX|MIC PERMISSION FOR VEHICLE|GEOLOGY/ },
  { id: "kseb", name: "KSEB", ml: "കെ.എസ്.ഇ.ബി", url: "https://wss.kseb.in/selfservices", category: "Bills & Utilities", note: "Electricity bill, new connection", color: "from-amber-500 to-orange-700",
    match: /KSEB/ },
  { id: "kwa", name: "Kerala Water Authority", ml: "ജല അതോറിറ്റി", url: "https://kwa.kerala.gov.in/", category: "Bills & Utilities", note: "Water bill, new connection", color: "from-sky-400 to-cyan-700",
    match: /WATER|KWA/ },
  { id: "civil-supplies", name: "Civil Supplies (Ration Card)", ml: "സിവിൽ സപ്ലൈസ് — റേഷൻ കാർഡ്", url: "https://civilsupplieskerala.gov.in/", category: "Kerala Govt", note: "Ration card services", color: "from-emerald-500 to-green-700",
    match: /\bRATION\b/ },
  { id: "revenue", name: "Revenue Kerala / Ente Bhoomi", ml: "റവന്യൂ — എന്റെ ഭൂമി", url: "https://revenue.kerala.gov.in/", category: "Kerala Govt", note: "Land tax, tharam mattam, pokkuvaravu", color: "from-lime-600 to-emerald-800",
    match: /BHOOMI|LAND TAX|LOCATION CERT|POSSESSION|NO LAND|VALUATION|PADDY|ENTE BHOOMI|THARAM/ },
  { id: "pearl", name: "PEARL Registration (EC)", ml: "രജിസ്ട്രേഷൻ — EC", url: "https://pearl.registration.kerala.gov.in/", category: "Kerala Govt", note: "Encumbrance certificate, certified copy", color: "from-purple-500 to-indigo-700",
    match: /ENCUMBRANCE|CERTIFIED COPY/ },
  { id: "ksmart", name: "K-SMART (Panchayat / Municipality)", ml: "കെ-സ്മാർട്ട്", url: "https://ksmart.lsgkerala.gov.in/", category: "Kerala Govt", note: "Birth/death/marriage, building, licences", color: "from-fuchsia-500 to-purple-700",
    match: /BIRTH|DEATH|MARRIAGE|BUILDING|OWNERSHIP|SHOP LICENSE|DOG LICENSE|K ?SMART|NEW TAX ASSESSMENT|SANITATION|TRADE/ },
  { id: "psc", name: "Kerala PSC (Thulasi)", ml: "കേരള പി.എസ്.സി", url: "https://thulasi.psc.kerala.gov.in/", category: "Education & Jobs", note: "One-time registration, applications", color: "from-blue-600 to-indigo-800",
    match: /\bPSC\b|K ?TET|SET EXAM/ },
  { id: "employment", name: "e-Employment Exchange", ml: "എംപ്ലോയ്‌മെന്റ് എക്സ്ചേഞ്ച്", url: "https://eemployment.kerala.gov.in/", category: "Education & Jobs", note: "Registration & renewal", color: "from-teal-600 to-cyan-800",
    match: /EMPLOYMENT/ },
  { id: "sevana-pension", name: "Sevana Pension", ml: "സേവന പെൻഷൻ", url: "https://welfarepension.lsgkerala.gov.in/", category: "Welfare & Pension", note: "Social security pension, mustering", color: "from-rose-500 to-pink-700",
    match: /PENSION|MUSTERING/ },
  { id: "pan", name: "PAN Card (Protean / UTIITSL)", ml: "പാൻ കാർഡ്", url: "https://www.protean-tinpan.com/", category: "Central Govt", note: "New PAN, correction — UTI: pan.utiitsl.com", color: "from-indigo-600 to-violet-800",
    match: /\bPAN\b/ },
  { id: "voter", name: "Voter ID (ECI)", ml: "വോട്ടർ ഐ.ഡി", url: "https://voters.eci.gov.in/", category: "Central Govt", note: "New voter ID, correction", color: "from-red-500 to-rose-700",
    match: /VOTER/ },
  { id: "digilocker", name: "DigiLocker", ml: "ഡിജിലോക്കർ", url: "https://www.digilocker.gov.in/", category: "Central Govt", note: "Digital documents, NAD / ABC ID", color: "from-green-500 to-emerald-700",
    match: /DIGILOCKER|ABC|APAR|\bNAD\b/ },
  { id: "epfo", name: "EPFO (PF)", ml: "ഇ.പി.എഫ്.ഒ", url: "https://www.epfindia.gov.in/", category: "Central Govt", note: "PF withdrawal, e-nomination, UAN", color: "from-amber-600 to-yellow-700",
    match: /\bEPF\b/ },
  { id: "gst", name: "GST", ml: "ജി.എസ്.ടി", url: "https://www.gst.gov.in/", category: "Central Govt", note: "GST registration & returns", color: "from-violet-600 to-purple-900",
    match: /\bGST\b/ },
  { id: "income-tax", name: "Income Tax", ml: "ആദായ നികുതി", url: "https://www.incometax.gov.in/iec/foportal/", category: "Central Govt", note: "ITR filing, PAN-Aadhaar link status", color: "from-slate-500 to-slate-800",
    match: /INCOME TAX|\bITR\b/ },
  { id: "digital-seva", name: "Digital Seva / CSC", ml: "ഡിജിറ്റൽ സേവ", url: "https://digitalseva.csc.gov.in/", category: "Centre", note: "CSC services — eShram, Udyam, licences", color: "from-orange-600 to-amber-700",
    match: /ESHRAM|UDYAM|DIGITAL SIGNATURE|EMUDHRA|SIGNX|SVANIDHI|VISHWAKARAMA|FOOD SAFETY|KSWIFT|FACTORY|LEGAL METROLOGY|CLUB REGISTRATION|DRUG LICENCE|JE?EVAN PRAMAAN|LIFE CERTIFICATE/ },
  { id: "scholarships", name: "Scholarships (eGrantz / NSP)", ml: "സ്കോളർഷിപ്പ്", url: "https://egrantz.kerala.gov.in/", category: "Education & Jobs", note: "eGrantz, NSP: scholarships.gov.in", color: "from-pink-500 to-rose-600",
    match: /SCHOLARSHIP|GRANTZ/ },
  { id: "kerala-admissions", name: "Kerala Admissions (CEE / HSCAP)", ml: "കേരള അഡ്മിഷൻ", url: "https://cee.kerala.gov.in/", category: "Education & Jobs", note: "KEAM, HSCAP, VHSCAP, ITI, Polytechnic", color: "from-sky-600 to-indigo-700",
    match: /KEAM|HSCAP|VHSCAP|\bITI\b|POLYTECHNIC|UNIVERSITY|CUSAT|K ?MAT|GNM|ANM|NURSING|KENDRIYA|NAVODAYA|LBS/ },
  { id: "national-exams", name: "National Exams (NTA / SSC / UPSC)", ml: "ദേശീയ പരീക്ഷകൾ", url: "https://www.nta.ac.in/", category: "Education & Jobs", note: "NEET, JEE, CUET, SSC, UPSC, RRB…", color: "from-indigo-500 to-slate-700",
    match: /NEET|JEE|CUET|\bSSC\b|UPSC|RRB|CTET|UGC|CSIR|NATA|CLAT|CMAT|GPAT|INI CET|NCET|JIPMER|JIPMAT|AIIMS|IIT|IISER|IISC|ICAR|IGNOU|ALIGARH|CEPTAM|DRDO|ARMY|NAVY|AIR FORCE|ITBP|HIGH COURT|RAILWAY|BANK EXAM|ENTRANCE|EXAM/ },
  { id: "labour-welfare", name: "Labour & Welfare Boards", ml: "തൊഴിൽ / ക്ഷേമ ബോർഡുകൾ", url: "https://lc.kerala.gov.in/", category: "Welfare & Pension", note: "Labour, beedi, tailoring, fisheries welfare", color: "from-yellow-600 to-orange-800",
    match: /LABOUR|WELFARE|BEEDI|TAILORING|ARTISAN|FISHERIES|KSHEERA|AGRI|FARMER|PM KISAN|COFFEE|MILMA|MOTOR.*WORKER|MOTOR TRANSPORT|ABHAYA|BHAVANA|MANDAHASAM|CMDRF|CHITTILLAPPILLI|MALABAR GOLD|SBI ASHA/ },
  { id: "health", name: "Health (ABHA / eHealth)", ml: "ആരോഗ്യം", url: "https://abha.abdm.gov.in/", category: "Welfare & Pension", note: "ABHA health ID, disability ID", color: "from-emerald-400 to-teal-600",
    match: /ABHA|HEALTH|NIRAMAYA|DISABILITY|UDID|യു\.ഡി\.ഐ\.ഡി CARD/ },
  { id: "norka", name: "NORKA / Pravasi", ml: "നോർക്ക / പ്രവാസി", url: "https://norkaroots.kerala.gov.in/", category: "Kerala Govt", note: "NORKA ID, pravasi welfare, Hajj", color: "from-cyan-600 to-blue-800",
    match: /NORKA|PRAVASI|HAJJ|LAKSHADWEEP/ },
  { id: OTHER_PORTAL_ID, name: "Other Services", ml: "മറ്റ് സേവനങ്ങൾ", url: "", category: "Centre", note: "Services not yet grouped under a portal — move them in Master mode", color: "from-slate-400 to-slate-600" },
];

/* Matching priority (display order stays as listed above): specific
   portals win over eDistrict's broad certificate rule, so Birth/Death
   go to K-SMART, EC to PEARL, Location/Possession to Revenue, etc. */
const MATCH_ORDER: SeedPortal[] = [
  ...SEED_PORTALS.filter((p) => p.id !== "edistrict"),
  ...SEED_PORTALS.filter((p) => p.id === "edistrict"),
];

export function seedPortalMaster(): PortalMaster {
  const portals: Portal[] = SEED_PORTALS.map(({ match: _match, ...p }) => p);
  const services: PortalService[] = SERVICE_CATALOG.map((s, i) => {
    const hit = MATCH_ORDER.find((p) => p.match && p.match.test(s.name.toUpperCase()));
    return {
      id: `svc-${i}`,
      name: s.name,
      ml: s.ml,
      docs: s.docs.map((d) => ({ ...d })),
      portalId: hit ? hit.id : OTHER_PORTAL_ID,
    };
  });
  return { version: 1, portals, services };
}

/* Defensive cleanup for data coming from the shared record / storage. */
export function sanitizePortalMaster(raw: unknown): PortalMaster | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (!Array.isArray(m.portals) || !Array.isArray(m.services)) return null;
  const str = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");
  const portals: Portal[] = m.portals
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
    .slice(0, 200)
    .map((p) => ({
      id: str(p.id, 80) || `portal-${Math.random().toString(36).slice(2, 9)}`,
      name: str(p.name, 120),
      ml: str(p.ml, 120),
      url: /^https?:\/\/[^\s]+$/i.test(str(p.url, 500)) ? str(p.url, 500) : "",
      category: str(p.category, 60) || "Centre",
      note: str(p.note, 200),
      color: str(p.color, 80) || "from-slate-500 to-slate-700",
    }))
    .filter((p) => p.name);
  if (!portals.length) return null;
  const portalIds = new Set(portals.map((p) => p.id));
  const services: PortalService[] = m.services
    .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
    .slice(0, 2000)
    .map((s, i) => ({
      id: str(s.id, 80) || `svc-custom-${i}`,
      name: str(s.name, 160),
      ml: str(s.ml, 160),
      docs: Array.isArray(s.docs)
        ? s.docs
            .filter((d): d is Record<string, unknown> => !!d && typeof d === "object")
            .slice(0, 60)
            .map((d) => ({ en: str(d.en, 200), ml: str(d.ml, 200) }))
            .filter((d) => d.en || d.ml)
        : [],
      portalId: portalIds.has(str(s.portalId, 80)) ? str(s.portalId, 80) : OTHER_PORTAL_ID,
      custom: s.custom === true,
    }))
    .filter((s) => s.name);
  if (!portalIds.has(OTHER_PORTAL_ID)) {
    portals.push({
      id: OTHER_PORTAL_ID, name: "Other Services", ml: "മറ്റ് സേവനങ്ങൾ", url: "",
      category: "Centre", note: "", color: "from-slate-400 to-slate-600",
    });
  }
  return { version: 1, portals, services };
}
