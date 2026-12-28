// അക്ഷയ സെന്റർ പൂക്കിപ്പറമ്പ് - ഹോം പേജ് അറിയിപ്പുകൾ
// ഓരോ ആഴ്ചയും വേണ്ടത്: താഴെയുള്ള ലിസ്റ്റിൽ ഇനങ്ങൾ മാറ്റുക മാത്രം.
// - lastDate: അവസാന തീയതി "YYYY-MM-DD" രൂപത്തിൽ. ഈ തീയതി കഴിഞ്ഞാൽ ഇനം സ്വയം മറയും.
//   തീയതി ഇല്ലെങ്കിൽ ആ വരി ഒഴിവാക്കുക (അപ്പോൾ "തീയതി പ്രഖ്യാപിച്ചിട്ടില്ല" എന്ന് കാണിക്കും).
// - tag: പരീക്ഷ / സ്കോളർഷിപ്പ് / PSC / മറ്റുള്ളവ (വേണ്ടെങ്കിൽ ഒഴിവാക്കാം).
// - link: ഔദ്യോഗിക വെബ്സൈറ്റ് (ഇല്ലെങ്കിൽ ഒഴിവാക്കുക).
// ഇനങ്ങൾ ഏത് ക്രമത്തിലും എഴുതാം - അവസാന തീയതി അനുസരിച്ച് സൈറ്റ് തന്നെ അടുക്കിവെക്കും.

export type Notice = {
  title: string;
  lastDate?: string;
  description: string;
  tag?: string;
  link?: string; // staff/reference only — homepage-ൽ കാണിക്കില്ല
  documents?: string[];
};

export const notices: Notice[] = [
  {
    title: "CMAT 2027 - ലേറ്റ് ഫീ വിൻഡോ",
    lastDate: "2026-12-28",
    description: "ഇന്ന് രാത്രി 11:50 വരെ ₹500 അധിക ഫീസ് നൽകി അപേക്ഷിക്കാം.",
    tag: "പരീക്ഷ",
    link: "https://cmat.nta.nic.in",
  },
  {
    title: "C-DAC PG Certificate പ്രോഗ്രാമുകൾ (C-CAT)",
    lastDate: "2026-12-29",
    description: "ഫെബ്രുവരി 2027 ബാച്ച്. ബിരുദമുള്ളവർക്ക്; പരീക്ഷ ജനുവരി 9-10.",
    tag: "പരീക്ഷ",
    link: "https://acts.cdac.in",
  },
  {
    title: "KSCSTE Research Fellowship",
    lastDate: "2026-12-30",
    description: "അവസാന തീയതി നീട്ടി. MSc / M.Tech പൂർത്തിയാക്കിയവർക്ക് ഗവേഷണ ഫെലോഷിപ്പ്.",
    tag: "സ്കോളർഷിപ്പ്",
    link: "https://www.kscste.kerala.gov.in",
  },
  {
    title: "Kerala PSC ഗസറ്റ് (നവംബർ 30)",
    lastDate: "2026-12-30",
    description: "62 ഒഴിവുകൾ. ഗസറ്റ് അനുസരിച്ച് ഓൺലൈൻ അപേക്ഷ സമർപ്പിക്കാം.",
    tag: "PSC",
    link: "https://www.keralapsc.gov.in",
  },
  {
    title: "She Star പരീക്ഷ (Suprabhaatham)",
    lastDate: "2026-12-30",
    description: "SSLC പെൺകുട്ടികൾക്ക് സൗജന്യ പരീക്ഷ. സർക്കാർ പദ്ധതിയല്ല.",
    tag: "പരീക്ഷ",
  },
  {
    title: "PM-USP Central Sector സ്കോളർഷിപ്പ് (CSSS)",
    lastDate: "2026-12-31",
    description: "ക്ലാസ് 12-ൽ 80-ാം പെർസെന്റൈലിന് മുകളിൽ, കുടുംബ വരുമാനം ₹4.5 ലക്ഷം വരെ. റിന്യൂവലും ഡിസംബർ 31.",
    tag: "സ്കോളർഷിപ്പ്",
    link: "https://scholarships.gov.in",
    // ഉറവിടം: NSP PM-USP CSSS FAQ 2025-26 (scholarships.gov.in/public/schemeGuidelines/FAQ_DOHE_CSSS.pdf), ചോദ്യം 19 & 12
    documents: ["12-ാം ക്ലാസ് മാർക്ക്ഷീറ്റ്", "കുടുംബ വരുമാന സർട്ടിഫിക്കറ്റ്", "ജാതി സർട്ടിഫിക്കറ്റ് (ബാധകമെങ്കിൽ)", "ഡിസെബിലിറ്റി സർട്ടിഫിക്കറ്റ് (ബാധകമെങ്കിൽ)", "ആധാർ (ബാങ്ക് അക്കൗണ്ടുമായി ലിങ്ക് ചെയ്തത്)"],
  },
  {
    title: "APJ Abdul Kalam സ്കോളർഷിപ്പ്",
    lastDate: "2026-12-31",
    description: "പോളിടെക്നിക് ഡിപ്ലോമ വിദ്യാർത്ഥികൾക്ക് ₹6,000.",
    tag: "സ്കോളർഷിപ്പ്",
  },
  {
    title: "Scholarship for Abroad - Degree Students",
    lastDate: "2026-12-31",
    description: "വിദേശത്ത് പഠിക്കുന്ന മൈനോറിറ്റി ബിരുദ വിദ്യാർത്ഥികൾക്ക്.",
    tag: "സ്കോളർഷിപ്പ്",
  },
  {
    title: "NORKA Care 2026-27",
    lastDate: "2026-12-31",
    description: "പ്രവാസികളുടെ കുടുംബങ്ങൾക്കുള്ള ആരോഗ്യ സഹായ പദ്ധതി.",
    tag: "മറ്റുള്ളവ",
    link: "https://norkacare.akshayagroup.net.in",
  },
  // ഒഴിവാക്കിയത്: "NORKA Directors' Scholarship" (2026-12-31) — മീഡിയ റിപ്പോർട്ട് മാത്രം,
  // ഔദ്യോഗിക സ്ഥിരീകരണം ഇല്ലാത്തതിനാൽ കാണിക്കുന്നില്ല. സ്ഥിരീകരണം കിട്ടിയാൽ ഇവിടെ ചേർക്കാം.
  {
    title: "PMSS - മുൻ സൈനികരുടെ മക്കൾക്ക്",
    lastDate: "2026-12-31",
    description: "പ്രതിമാസ ₹2,500 / ₹3,000. KSB നോട്ടീസ് പ്രകാരം.",
    tag: "സ്കോളർഷിപ്പ്",
  },
  {
    title: "Federal Bank Hormis സ്കോളർഷിപ്പ്",
    lastDate: "2026-12-31",
    description: "പരമാവധി ₹1 ലക്ഷം / വർഷം.",
    tag: "സ്കോളർഷിപ്പ്",
  },
  {
    title: "Hyderabad Central University MBA",
    lastDate: "2026-12-31",
    description: "CAT / MAT 2026 അല്ലെങ്കിൽ CMAT 2027 സ്കോർ വേണം.",
    tag: "പരീക്ഷ",
    link: "https://acad.uohyd.ac.in",
  },
  {
    title: "Kerala SET",
    lastDate: "2027-01-05",
    description: "അവസാന തീയതി നീട്ടി. അധ്യാപക യോഗ്യതാ പരീക്ഷ.",
    tag: "പരീക്ഷ",
  },
  {
    title: "C.H. Muhammedkoya സ്കോളർഷിപ്പ് (പുതിയ അപേക്ഷ)",
    lastDate: "2027-01-05",
    description: "മൈനോറിറ്റി പെൺകുട്ടികൾ, 50% മാർക്ക്. ഹോസ്റ്റൽ സ്റ്റൈപ്പെൻഡും ഉണ്ട്. 0471-2300523",
    tag: "സ്കോളർഷിപ്പ്",
  },
  {
    title: "Urdu സ്കോളർഷിപ്പ്",
    lastDate: "2027-01-14",
    description: "അവസാന തീയതി ജനുവരി 14 ആയി മാറ്റി.",
    tag: "സ്കോളർഷിപ്പ്",
  },
  {
    title: "C.H. Muhammedkoya റിന്യൂവൽ",
    lastDate: "2027-01-15",
    description: "നിലവിലുള്ള ഗുണഭോക്താക്കൾക്ക് റിന്യൂവൽ അപേക്ഷ.",
    tag: "സ്കോളർഷിപ്പ്",
  },
  {
    title: "Kerala PSC ഗസറ്റ് (ഡിസംബർ 16)",
    lastDate: "2027-01-20",
    description: "ഡിസംബർ 16-ലെ ഗസറ്റിലെ ഒഴിവുകൾ.",
    tag: "PSC",
    link: "https://www.keralapsc.gov.in",
  },
  {
    title: "KEAM 2027",
    description: "രജിസ്ട്രേഷൻ തീയതി ഇപ്പോഴും പ്രഖ്യാപിച്ചിട്ടില്ല. സർട്ടിഫിക്കറ്റുകൾ തയ്യാറാക്കി വെക്കുക.",
    tag: "പരീക്ഷ",
    link: "https://cee.kerala.gov.in",
  },
];
