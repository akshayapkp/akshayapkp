export type SmartContact = {
  id: string; name: string; name_ml: string | null; category: string; district: string;
  taluk: string | null; local_body: string | null; address: string | null;
  phone_numbers: string[]; whatsapp: string | null; keywords: string[] | null;
  source_url: string | null; location_url: string | null; verified: boolean; last_verified_at: string | null;
};

export const DISTRICTS = ["Thiruvananthapuram","Kollam","Pathanamthitta","Alappuzha","Kottayam","Idukki","Ernakulam","Thrissur","Palakkad","Malappuram","Kozhikode","Wayanad","Kannur","Kasaragod"];

// All 78 revenue taluks of Kerala by district (Department of Land Revenue:
// 14 districts, 27 revenue divisions, 78 taluks). Static so the taluk filter
// is complete even before contacts load or for taluks with no contacts yet.
export const TALUKS_BY_DISTRICT: Record<string, string[]> = {
  "Thiruvananthapuram": ["Neyyattinkara","Kattakkada","Nedumangad","Thiruvananthapuram","Chirayinkeezhu","Varkala"],
  "Kollam": ["Kollam","Kunnathoor","Karunagappally","Kottarakkara","Punalur","Pathanapuram"],
  "Pathanamthitta": ["Adoor","Konni","Kozhencherry","Ranni","Mallappally","Thiruvalla"],
  "Alappuzha": ["Chengannur","Mavelikkara","Karthikappally","Kuttanad","Ambalappuzha","Cherthala"],
  "Kottayam": ["Changanasserry","Kottayam","Vaikom","Meenachil","Kanjirappally"],
  "Idukki": ["Peermade","Udumbanchola","Idukki","Thodupuzha","Devikulam"],
  "Ernakulam": ["Kothamangalam","Muvattupuzha","Kunnathunad","Kanayannur","Kochi","North Paravur","Aluva"],
  "Thrissur": ["Chalakudy","Mukundapuram","Kodungallur","Thrissur","Chavakkad","Kunnamkulam","Thalapilly"],
  "Palakkad": ["Alathoor","Chittur","Palakkad","Pattambi","Ottappalam","Mannarkkad","Attappady"],
  "Malappuram": ["Perinthalmanna","Nilambur","Eranad","Kondotty","Ponnani","Tirur","Tirurangadi"],
  "Kozhikode": ["Kozhikode","Thamarassery","Koyilandy","Vatakara"],
  "Wayanad": ["Vythiri","Sulthan Bathery","Mananthavady"],
  "Kannur": ["Thalassery","Iritty","Kannur","Taliparamba","Payyanur"],
  "Kasaragod": ["Hosdurg","Vellarikund","Kasaragod","Manjeshwaram"],
};

// Includes categories already present in the database (School, Police Office,
// Registration Office, Private ITI) so every stored contact is filterable.
export const CATEGORIES = ["Emergency","Police Station","Police Control Room","Village Office","Taluk / Revenue Office","RDO Office","Collectorate / District Office","Sub Registrar Office","Registration Office","Akshaya Centre","Electricity / KSEB","Water Authority","RTO / Transport","Agriculture / Krishi Bhavan","Employment Exchange","Treasury","Post Office","Passport Seva","Court / Legal","Civil Supplies Office","Taluk Supply Office","Panchayat / Municipality","District Panchayat","Government Office","Government Hospital","PHC / CHC","Fire & Rescue","Health / Medical","School","Private ITI","Other"];

// Stored category names that should match a UI category filter.
export const CATEGORY_ALIASES: Record<string, string[]> = {
  "Police Station": ["Police Station", "Police Office"],
  "Sub Registrar Office": ["Sub Registrar Office", "Registration Office"],
  "Registration Office": ["Registration Office", "Sub Registrar Office"],
  "Taluk Supply Office": ["Taluk Supply Office", "Civil Supplies Office"],
  "Civil Supplies Office": ["Civil Supplies Office", "Taluk Supply Office"],
};

export function categoryMatches(contactCategory: string, selected: string): boolean {
  if (!selected) return true;
  const aliases = CATEGORY_ALIASES[selected] || [selected];
  return aliases.includes(contactCategory);
}

export type ContactFilter = { query: string; district: string; taluk: string; category: string };

export function filterContacts(contacts: SmartContact[], f: ContactFilter): SmartContact[] {
  const q = f.query.trim().toLocaleLowerCase();
  return contacts.filter(c => {
    const haystack = [c.name, c.name_ml, c.category, c.district, c.taluk, c.local_body, c.address,
      ...(c.phone_numbers || []), ...(c.keywords || [])].filter(Boolean).join(" ").toLocaleLowerCase();
    return (!q || haystack.includes(q)) &&
      (!f.district || c.district === f.district) &&
      (!f.taluk || c.taluk === f.taluk) &&
      categoryMatches(c.category, f.category);
  });
}

export function taluksForDistrict(district: string, contacts: SmartContact[]): string[] {
  const staticList = district ? (TALUKS_BY_DISTRICT[district] || []) : [];
  const fromData = contacts
    .filter(c => !district || c.district === district)
    .map(c => c.taluk).filter(Boolean) as string[];
  return Array.from(new Set([...staticList, ...fromData])).sort();
}
