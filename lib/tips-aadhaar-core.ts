/* Tips & Tricks + Aadhaar Desk — pure core (2027-01-01, Irfan).
 * Staff full-page tool: error-code/problem search with Malayalam
 * step-by-step fixes, staff-added tips with admin approval, and an
 * Aadhaar Desk (UCL morning/QC checklists, latest-SOP entries,
 * document checker, rejection recovery) for the Aadhaar staff.
 * Seeded tips/SOP entries come from the approved demo; SOP entries
 * carry source + date and are admin-editable. Fees are NEVER stated
 * as fact here — staff are told to confirm from the rate chart.
 * Pure module (no DB/DOM) so scripts/test-tips-aadhaar.mjs can
 * exercise search, approval flow and the Aadhaar-number block. */

export interface Tip {
  id: string;
  cat: string;
  icon: string;
  title: string;
  keys: string[];
  what: string;
  why: string;
  steps: string[];
  dont: string[];
  esc: string;
}

export type TipStatus = "pending" | "approved" | "rejected";

export interface StaffTip extends Tip {
  status: TipStatus;
  submittedBy: string;
  submittedAt: string;
  decidedBy: string;
  decidedAt: string;
}

export interface SopEntry {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD of the SOP/OM
  detail: string;
  source: string;
  link: string;
  isNew: boolean;
}

export interface WatcherAlert {
  id: string;
  title: string;
  link: string;
  foundAt: string;
  page: string;
}

export interface TipsDeskData {
  staffTips: StaffTip[];
  sopEntries: SopEntry[];
  watcher: { lastCheckedAt: string; seenTitles: string[]; pendingAlerts: WatcherAlert[] };
}

export const TIP_CATEGORIES = [
  "Computer / Windows",
  "Printer",
  "Internet & Website",
  "Scanner / Camera / Biometric",
  "Aadhaar UCL",
] as const;

export const CATEGORY_ICONS: Record<string, string> = {
  "Computer / Windows": "💻",
  Printer: "🖨️",
  "Internet & Website": "🌐",
  "Scanner / Camera / Biometric": "📷",
  "Aadhaar UCL": "🪪",
};

export const EXAMPLE_CHIPS = [
  "blue screen",
  "printer offline",
  "0x0000011b",
  "ERR_CONNECTION_TIMED_OUT",
  "UCL sync failed",
  "RD service not running",
];

export const SEED_TIPS: Tip[] = [
 {
  "id": "bsod",
  "cat": "Computer / Windows",
  "icon": "💙",
  "title": "Blue Screen (BSOD) — Stop Code",
  "keys": [
   "blue screen",
   "bsod",
   "stop code",
   "memory_management",
   "irql",
   "dpc_watchdog",
   "0x000000"
  ],
  "what": "Windows crash ആയി blue screen-ൽ നിൽക്കുന്നു.",
  "why": "Driver തെറ്റ്, RAM പ്രശ്നം, Windows update പകുതിയിൽ നിന്നത്, അല്ലെങ്കിൽ hard disk error.",
  "steps": [
   "Stop code note ചെയ്യൂ (ഉദാ: MEMORY_MANAGEMENT).",
   "Restart ചെയ്ത് വീണ്ടും വരുന്നുണ്ടോ നോക്കൂ.",
   "Recent ആയി install ചെയ്ത driver/software ഉണ്ടെങ്കിൽ Safe Mode-ൽ uninstall ചെയ്യൂ.",
   "Windows Update full complete ആക്കൂ.",
   "Admin ആയി Command Prompt: sfc /scannow എന്ന് run ചെയ്യൂ.",
   "ആവർത്തിച്ചാൽ RAM test (Windows Memory Diagnostic) ചെയ്യൂ."
  ],
  "dont": [
   "Stop code note ചെയ്യാതെ format ചെയ്യരുത്.",
   "Random driver-updater site-കളിൽ നിന്ന് driver ഇടരുത്."
  ],
  "esc": "Computer technician / admin-ന് stop code-ന്റെ photo അയക്കൂ."
 },
 {
  "id": "slow",
  "cat": "Computer / Windows",
  "icon": "🐢",
  "title": "Computer വളരെ Slow",
  "keys": [
   "slow",
   "hang",
   "lag",
   "not responding"
  ],
  "what": "Computer തുറക്കാനും software load ആകാനും സമയമെടുക്കുന്നു.",
  "why": "Startup programs കൂടുതൽ, disk full, പഴയ HDD, അല്ലെങ്കിൽ background update.",
  "steps": [
   "Task Manager (Ctrl+Shift+Esc) → ഏത് app ആണ് CPU/Disk കൂടുതൽ എടുക്കുന്നത് നോക്കൂ.",
   "C: drive-ൽ കുറഞ്ഞത് 15 GB free ഉണ്ടോ നോക്കൂ.",
   "Startup apps ആവശ്യമില്ലാത്തത് disable ചെയ്യൂ.",
   "Restart ചെയ്യൂ (shutdown അല്ല, Restart തന്നെ)."
  ],
  "dont": [
   "Registry cleaner apps install ചെയ്യരുത്."
  ],
  "esc": "SSD upgrade വേണോ എന്ന് admin-നോട് ചോദിക്കൂ."
 },
 {
  "id": "nodisplay",
  "cat": "Computer / Windows",
  "icon": "🖥️",
  "title": "No Display / Monitor കാണുന്നില്ല",
  "keys": [
   "no display",
   "black screen",
   "monitor",
   "no signal"
  ],
  "what": "Computer on ആണെങ്കിലും screen-ൽ ഒന്നും കാണുന്നില്ല.",
  "why": "HDMI/VGA cable loose, RAM loose, അല്ലെങ്കിൽ monitor input തെറ്റ്.",
  "steps": [
   "Monitor power light ഉണ്ടോ, input source ശരിയാണോ നോക്കൂ.",
   "Cable രണ്ട് അറ്റവും ഊരി വീണ്ടും ഉറപ്പിച്ച് ഇടൂ.",
   "Caps Lock അമർത്തുമ്പോൾ keyboard light മാറുന്നുണ്ടോ നോക്കൂ — മാറുന്നെങ്കിൽ display side പ്രശ്നം.",
   "Power off ചെയ്ത് RAM ഊരി clean ചെയ്ത് വീണ്ടും ഇടൂ (അറിയാമെങ്കിൽ മാത്രം)."
  ],
  "dont": [
   "Power on ആയിരിക്കുമ്പോൾ RAM/cable ഊരരുത്."
  ],
  "esc": "Technician-ന് beep sound ഉണ്ടോ എന്ന് പറയൂ."
 },
 {
  "id": "usb",
  "cat": "Computer / Windows",
  "icon": "🔌",
  "title": "USB / Pendrive Detect ആകുന്നില്ല",
  "keys": [
   "usb",
   "pendrive",
   "not detecting",
   "device not recognized"
  ],
  "what": "Pendrive/device കുത്തിയിട്ടും computer കാണുന്നില്ല.",
  "why": "USB port പ്രശ്നം, driver, അല്ലെങ്കിൽ pendrive തന്നെ കേട്.",
  "steps": [
   "വേറെ USB port-ൽ (പിന്നിലെ port) കുത്തി നോക്കൂ.",
   "വേറെ computer-ൽ pendrive work ചെയ്യുന്നുണ്ടോ check ചെയ്യൂ.",
   "Device Manager-ൽ yellow mark ഉണ്ടോ നോക്കൂ.",
   "Disk Management-ൽ drive കാണുന്നുണ്ടോ നോക്കൂ — letter ഇല്ലെങ്കിൽ assign ചെയ്യൂ."
  ],
  "dont": [
   "Format ചെയ്യാൻ പറഞ്ഞാൽ ഉടൻ ചെയ്യരുത് — data പോകും."
  ],
  "esc": "Data important ആണെങ്കിൽ admin-നെ വിളിക്കൂ, format ചെയ്യരുത്."
 },
 {
  "id": "poffline",
  "cat": "Printer",
  "icon": "🖨️",
  "title": "Printer Offline കാണിക്കുന്നു",
  "keys": [
   "printer offline",
   "offline",
   "printer not printing",
   "print varunnilla"
  ],
  "what": "Printer on ആണെങ്കിലും Windows \"Offline\" എന്ന് കാണിക്കുന്നു.",
  "why": "Printer sleep mode, cable/Wi-Fi വിട്ടത്, അല്ലെങ്കിൽ spooler stuck.",
  "steps": [
   "Printer off/on ചെയ്യൂ, paper ഉണ്ടോ നോക്കൂ.",
   "Settings → Printers → printer select → \"Use printer offline\" tick ഉണ്ടെങ്കിൽ മാറ്റൂ.",
   "Print queue-ൽ stuck job ഉണ്ടെങ്കിൽ cancel ചെയ്യൂ.",
   "Services-ൽ Print Spooler restart ചെയ്യൂ.",
   "USB ആണെങ്കിൽ cable മാറ്റി കുത്തൂ; Wi-Fi ആണെങ്കിൽ printer-ന്റെ IP ping ചെയ്യൂ."
  ],
  "dont": [
   "ഒരേ document പല തവണ print കൊടുക്കരുത് — queue നിറയും."
  ],
  "esc": "Printer model + error photo admin-ന് അയക്കൂ."
 },
 {
  "id": "p11b",
  "cat": "Printer",
  "icon": "⚠️",
  "title": "0x0000011b — Network Printer Error",
  "keys": [
   "0x0000011b",
   "11b",
   "network printer",
   "shared printer",
   "connect printer"
  ],
  "what": "Shared/network printer connect ചെയ്യുമ്പോൾ 0x0000011b error.",
  "why": "Windows security update-ന് ശേഷം printer sharing-ന്റെ RPC authentication മാറിയതാണ് കാരണം.",
  "steps": [
   "ആദ്യം രണ്ട് computer-ലും Windows Update complete ആക്കൂ.",
   "Printer share ചെയ്ത computer-ൽ printer വീണ്ടും share ചെയ്യൂ (Properties → Sharing).",
   "Connect ചെയ്യുന്ന computer-ൽ പഴയ printer remove ചെയ്ത് വീണ്ടും add ചെയ്യൂ.",
   "എന്നിട്ടും വന്നാൽ printer-നെ IP address വെച്ച് direct add ചെയ്യൂ (Add printer → TCP/IP)."
  ],
  "dont": [
   "Internet-ൽ കാണുന്ന registry edit blind ആയി ചെയ്യരുത് — admin മാത്രം."
  ],
  "esc": "Admin-ന് രണ്ട് computer-ന്റെയും Windows version അയക്കൂ."
 },
 {
  "id": "jam",
  "cat": "Printer",
  "icon": "📄",
  "title": "Paper Jam / Spooler Stuck",
  "keys": [
   "paper jam",
   "jam",
   "spooler",
   "print queue stuck"
  ],
  "what": "Paper കുടുങ്ങി, അല്ലെങ്കിൽ print queue മുന്നോട്ട് പോകുന്നില്ല.",
  "why": "Paper വളഞ്ഞത്, tray-ൽ paper കൂടുതൽ, അല്ലെങ്കിൽ corrupted print job.",
  "steps": [
   "Printer off ചെയ്ത് jam ആയ paper പതുക്കെ വലിച്ചെടുക്കൂ (print direction-ൽ തന്നെ).",
   "Tray-ൽ paper നേരെ വെച്ച് limit-ന് മുകളിൽ ഇടരുത്.",
   "Queue stuck ആണെങ്കിൽ Print Spooler service restart ചെയ്യൂ."
  ],
  "dont": [
   "ബലം പ്രയോഗിച്ച് paper വലിക്കരുത് — roller കേടാകും."
  ],
  "esc": "Paper കഷണം ഉള്ളിൽ കുടുങ്ങിയാൽ service വിളിക്കൂ."
 },
 {
  "id": "timeout",
  "cat": "Internet & Website",
  "icon": "🌐",
  "title": "ERR_CONNECTION_TIMED_OUT — Site തുറക്കുന്നില്ല",
  "keys": [
   "err_connection_timed_out",
   "timed out",
   "site open",
   "website not opening",
   "this site cant be reached"
  ],
  "what": "Website load ആകാതെ timeout error.",
  "why": "Internet മന്ദം/വിച്ഛേദം, DNS പ്രശ്നം, അല്ലെങ്കിൽ ആ site-ന്റെ server down.",
  "steps": [
   "വേറെ site (google.com) തുറക്കുന്നുണ്ടോ നോക്കൂ — ഇല്ലെങ്കിൽ നമ്മുടെ net പ്രശ്നം.",
   "Modem/router restart ചെയ്യൂ, 2 minute കാത്തിരിക്കൂ.",
   "Browser cache clear / വേറെ browser-ൽ നോക്കൂ.",
   "Site മാത്രം പ്രശ്നമാണെങ്കിൽ കുറച്ച് കഴിഞ്ഞ് വീണ്ടും നോക്കൂ (server down ആകാം)."
  ],
  "dont": [
   "VPN/proxy random ആയി ഇടരുത് — govt site block ആകും."
  ],
  "esc": "ഏത് site, ഏത് സമയം, error photo — admin-ന് അയക്കൂ."
 },
 {
  "id": "captcha",
  "cat": "Internet & Website",
  "icon": "🔤",
  "title": "Captcha വരുന്നില്ല / തെറ്റാണെന്ന് പറയുന്നു",
  "keys": [
   "captcha",
   "security pin",
   "image not loading"
  ],
  "what": "Captcha image load ആകുന്നില്ല അല്ലെങ്കിൽ ശരിയായി അടിച്ചിട്ടും തെറ്റ്.",
  "why": "Browser cache, zoom, അല്ലെങ്കിൽ session പഴയത്.",
  "steps": [
   "Captcha refresh button അമർത്തി പുതിയത് എടുക്കൂ.",
   "Browser zoom 100% ആക്കൂ.",
   "Incognito window-ൽ site തുറക്കൂ.",
   "Caps Lock ശ്രദ്ധിക്കൂ — captcha case-sensitive ആകാം."
  ],
  "dont": [
   "ഒരേ captcha പല തവണ submit ചെയ്യരുത് — session block ആകാം."
  ],
  "esc": "Site name + screenshot admin-ന് അയക്കൂ."
 },
 {
  "id": "otp",
  "cat": "Internet & Website",
  "icon": "📱",
  "title": "OTP വരുന്നില്ല",
  "keys": [
   "otp",
   "otp varunnilla",
   "sms not coming"
  ],
  "what": "Mobile-ലേക്ക് OTP SMS വരുന്നില്ല.",
  "why": "Mobile-ൽ recharge/SMS pack ഇല്ല, DND, network, അല്ലെങ്കിൽ site-ന്റെ SMS delay.",
  "steps": [
   "Mobile-ൽ signal + recharge ഉണ്ടോ ഉറപ്പാക്കൂ (incoming SMS-ന് validity വേണം).",
   "2–3 minute കാത്തിരിക്കൂ, Resend ഒരിക്കൽ മാത്രം.",
   "Number ശരിയാണോ വീണ്ടും നോക്കൂ.",
   "വേറെ സമയത്ത് try ചെയ്യൂ — site load കൂടുതലാകാം."
  ],
  "dont": [
   "OTP ആരോടും പറയരുത്; പല തവണ Resend അമർത്തരുത് — lock ആകും."
  ],
  "esc": "Customer-നോട് recharge check ചെയ്യാൻ പറയൂ; എന്നിട്ടും ഇല്ലെങ്കിൽ പിന്നീട് വരാൻ പറയൂ."
 },
 {
  "id": "session",
  "cat": "Internet & Website",
  "icon": "⏰",
  "title": "Session Expired / വീണ്ടും Login ചോദിക്കുന്നു",
  "keys": [
   "session expired",
   "session",
   "login again",
   "logged out"
  ],
  "what": "Form പകുതിയിൽ session expired ആയി പുറത്തായി.",
  "why": "Site-ൽ കുറേ നേരം ഒന്നും ചെയ്യാതിരുന്നത്, അല്ലെങ്കിൽ രണ്ട് tab-ൽ login.",
  "steps": [
   "ഒരു tab-ൽ മാത്രം login ചെയ്യൂ.",
   "Form നീളമുള്ളതാണെങ്കിൽ വിവരങ്ങൾ ആദ്യം note ചെയ്ത് വെക്കൂ.",
   "വീണ്ടും login ചെയ്ത് draft ഉണ്ടോ നോക്കൂ."
  ],
  "dont": [
   "Back button അമർത്തി submit ചെയ്യരുത് — duplicate ആകും."
  ],
  "esc": "ഏത് site-ൽ, എപ്പോൾ എന്ന് note ചെയ്യൂ."
 },
 {
  "id": "uclsync",
  "cat": "Aadhaar UCL",
  "icon": "🔄",
  "title": "UCL Sync Failed / Data Upload ആകുന്നില്ല",
  "keys": [
   "ucl sync",
   "sync failed",
   "ucl",
   "upload failed",
   "packet"
  ],
  "what": "UCL-ൽ packet sync/upload fail ആകുന്നു.",
  "why": "Internet വിച്ഛേദം, static IP മാറിയത്, അല്ലെങ്കിൽ UIDAI server തിരക്ക്.",
  "steps": [
   "Internet ഉണ്ടോ, static IP ശരിയാണോ check ചെയ്യൂ.",
   "UCL close ചെയ്ത് വീണ്ടും തുറന്ന് sync try ചെയ്യൂ.",
   "Pending packet count note ചെയ്യൂ — delete ചെയ്യരുത്.",
   "കുറച്ച് സമയം കഴിഞ്ഞ് (തിരക്ക് കുറഞ്ഞപ്പോൾ) വീണ്ടും sync ചെയ്യൂ."
  ],
  "dont": [
   "Pending packet delete ചെയ്യരുത്; UCL reinstall ചെയ്യരുത് (data പോകും)."
  ],
  "esc": "Registrar/technical support-ന് packet count + error photo അയക്കൂ. Helpline 1947."
 },
 {
  "id": "rd",
  "cat": "Aadhaar UCL",
  "icon": "👆",
  "title": "RD Service Not Running / Fingerprint എടുക്കുന്നില്ല",
  "keys": [
   "rd service",
   "rd not running",
   "fingerprint not",
   "biometric device",
   "mantra",
   "morpho"
  ],
  "what": "Fingerprint device UCL-ൽ detect ആകുന്നില്ല / RD service error.",
  "why": "RD service നിർത്തിയത്, device cable, അല്ലെങ്കിൽ driver.",
  "steps": [
   "Device cable ഊരി വീണ്ടും കുത്തൂ, light വരുന്നുണ്ടോ നോക്കൂ.",
   "Services-ൽ RD service (device brand അനുസരിച്ച്) Running ആണോ നോക്കൂ, restart ചെയ്യൂ.",
   "Device-ന്റെ official RD/driver മാത്രം reinstall ചെയ്യൂ.",
   "വേറെ USB port try ചെയ്യൂ."
  ],
  "dont": [
   "Random site-ൽ നിന്ന് RD driver download ചെയ്യരുത്."
  ],
  "esc": "Device model + error photo support-ന് അയക്കൂ."
 },
 {
  "id": "scanner",
  "cat": "Scanner / Camera / Biometric",
  "icon": "📷",
  "title": "Scanner / Camera Detect ആകുന്നില്ല",
  "keys": [
   "scanner",
   "camera not",
   "webcam",
   "twain"
  ],
  "what": "Scanner അല്ലെങ്കിൽ camera software-ൽ കാണുന്നില്ല.",
  "why": "Cable, driver, അല്ലെങ്കിൽ വേറെ app camera ഉപയോഗിക്കുന്നത്.",
  "steps": [
   "Cable/port മാറ്റി നോക്കൂ.",
   "Camera ഉപയോഗിക്കുന്ന വേറെ app close ചെയ്യൂ.",
   "Device Manager-ൽ device ഉണ്ടോ നോക്കൂ.",
   "Official driver reinstall ചെയ്യൂ."
  ],
  "dont": [
   "Driver updater apps ഉപയോഗിക്കരുത്."
  ],
  "esc": "Device model admin-ന് അയക്കൂ."
 }
];

/* Latest-SOP entries (official UIDAI page listings checked
 * 2027-01-01; admin can edit/add as new SOPs come — rules change
 * only after admin confirms, per Irfan's latest-SOP rule). */
export const SEED_SOP_ENTRIES: SopEntry[] = [
  {
    id: "sop-name-20260918",
    title: "📜 SOP for Updating Name in Aadhaar — 18-09-2026 ⭐ ഏറ്റവും പുതിയത്",
    date: "2026-09-18",
    detail:
      "UIDAI Circulars page-ലെ ഒന്നാമത്തെ item. Minor change (spelling/initials/order) = PoI; data-entry error = Annexure B (adult)/C (minor); marriage surname = Annexure D; alias removal = Annexure E/F; major change = Gazette. എല്ലാ പേര് മാറ്റ work-ഉം ഈ SOP പ്രകാരം മാത്രം.",
    source: "Source: UIDAI Circulars page (official listing, checked 2027-01-01)",
    link: "https://uidai.gov.in/en/about-uidai/legal-framework/circulars.html",
    isNew: true,
  },
  {
    id: "sop-dob-corrigendum-20260928",
    title: "Corrigendum to Annexures to DoB Update SOP — 28-09-2026",
    date: "2026-09-28",
    detail:
      "ജനനത്തീയതി (DoB) മാറ്റ SOP-യുടെ annexure-കളിൽ തിരുത്ത്. DOB work ഈ corrigendum കൂടി ചേർത്ത് വായിക്കണം.",
    source: "Source: UIDAI Official Memorandums page (checked 2027-01-01)",
    link: "https://uidai.gov.in/en/about-uidai/legal-framework/office-memorandums.html",
    isNew: true,
  },
  {
    id: "sop-email-waiver-20261231",
    title: "Email Update Fee Waiver Extension — 31-12-2026",
    date: "2026-12-31",
    detail:
      "Aadhaar app വഴി email update fee ഒഴിവാക്കിയത് നീട്ടിയ OM. Customer-നോട് fee പറയുമ്പോൾ ഇത് ശ്രദ്ധിക്കൂ — നിലവിലെ rate chart-മായി ഉറപ്പിക്കൂ.",
    source: "Source: UIDAI Official Memorandums page (checked 2027-01-01)",
    link: "https://uidai.gov.in/en/about-uidai/legal-framework/office-memorandums.html",
    isNew: false,
  },
  {
    id: "sop-mbu1-waiver-202609",
    title: "MBU-1 Fee Waiver — Sep 2026",
    date: "2026-09-29",
    detail:
      "കുട്ടികളുടെ Mandatory Biometric Update (MBU-1) fee ഒഴിവാക്കിയ OM. MBU-ക്ക് വരുന്ന കുട്ടികളോട് fee ചോദിക്കുന്നതിന് മുമ്പ് നിലവിലെ നിർദ്ദേശം ഉറപ്പിക്കൂ.",
    source: "Source: UIDAI Circulars / Official Memorandums pages (checked 2027-01-01)",
    link: "https://uidai.gov.in/en/about-uidai/legal-framework/circulars.html",
    isNew: false,
  },
];

export const MORNING_CHECKLIST = [
  "Static IP ശരിയാണോ (IP മാറിയിട്ടില്ല)",
  "Internet stable ആണോ",
  "RD service Running ആണോ",
  "Fingerprint device light + test capture OK",
  "Camera clear ആണോ, light ശരിയാണോ",
  "Printer + scanner test print/scan OK",
  "Operator login work ചെയ്യുന്നുണ്ടോ",
  "ഇന്നലത്തെ sync pending packet ഉണ്ടോ — ഉണ്ടെങ്കിൽ ആദ്യം sync",
];

export const PRESUBMIT_CHECKLIST = [
  "Photo live capture തന്നെയാണോ, മുഖം clear ആണോ",
  "Document scan clear ആണോ, മുഴുവൻ page കാണുന്നുണ്ടോ",
  "പേര്: document-ലെ spelling = typed spelling (transliteration)",
  "DOB / gender document-മായി match ആണോ",
  "Mobile number customer-നോട് വീണ്ടും ചോദിച്ച് ഉറപ്പാക്കിയോ",
  "Submit-ന് മുമ്പ് preview customer-നെ കാണിച്ചോ",
];

export const QC_CODES: { code: string; meaning: string }[] = [
  { code: "POP", meaning: "Proof of Presence — ആള് നേരിട്ട് ഉണ്ടായിരുന്നില്ല / photo live അല്ല എന്ന സംശയം" },
  { code: "DOE-1 / DOE-2", meaning: "Document error — document clear അല്ല, പഴയത്, അല്ലെങ്കിൽ വിവരം match അല്ല" },
  { code: "DE", meaning: "Data entry error — പേര്/DOB/gender typing തെറ്റ്" },
  { code: "BE", meaning: "Biometric error — fingerprint/iris quality മോശം" },
  { code: "RSV", meaning: "Resident verification പ്രശ്നം — വിവരങ്ങൾ തമ്മിൽ പൊരുത്തമില്ല" },
  { code: "TR", meaning: "Transliteration — മലയാളം പേര് English spelling-മായി match അല്ല" },
];

/* Document checker. No fee amounts are stated as fact — the centre
 * rate chart / latest UIDAI instruction decides the fee. */
export const DOC_CHECKER: Record<string, string[]> = {
  "പേര് മാറ്റം": [
    "📜 UIDAI Name SOP 18 Sep 2026 പ്രകാരം മാത്രം",
    "Minor (spelling/initials/order) = PoI മാത്രം; data-entry error = Annexure B (adult)/C (minor); marriage surname = Annexure D; alias = Annexure E/F; major = Gazette",
    "Fee: നിലവിലെ rate chart പ്രകാരം ഉറപ്പിക്കൂ; പേര് മാറ്റത്തിന് ജീവിതകാല limit ഉണ്ട്",
    "ആദ്യം Aadhaar Name Check tool-ൽ case അടിച്ച് report നോക്കൂ",
  ],
  "ജനനത്തീയതി (DOB)": [
    "📜 DoB SOP + Corrigendum 28 Sep 2026 പ്രകാരം",
    "Birth certificate / SSLC certificate / passport പോലുള്ള DOB proof",
    "Fee: rate chart പ്രകാരം ഉറപ്പിക്കൂ; DOB മാറ്റത്തിന് limit ഉണ്ട്",
  ],
  "വിലാസം (Address)": [
    "Ration card / electricity bill / bank passbook / voter ID പോലുള്ള address proof",
    "Fee: rate chart പ്രകാരം ഉറപ്പിക്കൂ",
  ],
  "മൊബൈൽ നമ്പർ": [
    "Document വേണ്ട — biometric verification മതി",
    "പുതിയ number-ൽ OTP വരും, recharge ഉറപ്പാക്കൂ",
  ],
  "ഫോട്ടോ മാറ്റം": ["Document വേണ്ട — live photo capture", "Fee: rate chart പ്രകാരം ഉറപ്പിക്കൂ"],
  "കുട്ടിയുടെ പുതിയ ആധാർ": [
    "Birth certificate",
    "Parent-ന്റെ Aadhaar + parent biometric",
    "കുട്ടിയുടെ photo live capture",
  ],
  "MBU — Biometric Update (5/15 വയസ്സ്)": [
    "നിലവിലെ Aadhaar",
    "Document സാധാരണ വേണ്ട (വിവരം മാറ്റമുണ്ടെങ്കിൽ proof)",
    "5, 15 വയസ്സിൽ mandatory update — MBU-1 fee waiver OM ശ്രദ്ധിക്കൂ (Sep 2026), fee ഉറപ്പിച്ച ശേഷം മാത്രം പറയൂ",
  ],
};

/** Rejection/status message → next step (Malayalam). */
export function rejectionGuidance(raw: string): string {
  const t = String(raw || "").toLowerCase();
  if (t.includes("document") || t.includes("doe"))
    return "📄 Document പ്രശ്നം: clear ആയ, പേരും വിവരവും match ആകുന്ന document-മായി വീണ്ടും submit ചെയ്യൂ. Scan മുഴുവൻ page കാണണം.";
  if (t.includes("biometric") || t.includes("fingerprint") || t.includes("iris") || /\bbe\b/.test(t))
    return "👆 Biometric പ്രശ്നം: വിരൽ clean ചെയ്ത്, device glass തുടച്ച് വീണ്ടും capture ചെയ്യൂ. പ്രായമായവർക്ക് iris try ചെയ്യൂ.";
  if (t.includes("name") || t.includes("transliteration") || /\btr\b/.test(t))
    return "🔤 പേര്/transliteration: document-ലെ spelling അതേപടി type ചെയ്യൂ. Gazette വേണോ എന്ന് Aadhaar Name Check tool-ൽ നോക്കൂ.";
  if (t.includes("photo") || t.includes("pop"))
    return "📷 Photo/POP: live capture വീണ്ടും എടുക്കൂ, നല്ല light-ൽ, background plain ആയി.";
  if (t.includes("data entry") || /\bde\b/.test(t))
    return "⌨️ Data entry error: typed വിവരം document-മായി ഒത്തുനോക്കി തിരുത്തി വീണ്ടും submit ചെയ്യൂ. പേര് data-entry error ആണെങ്കിൽ Name SOP 18-09-2026 പ്രകാരം Annexure B (adult)/C (minor).";
  return "Status message വായിച്ച് കാരണം note ചെയ്യൂ. Document mismatch ആണെങ്കിൽ ശരിയായ document-മായി വീണ്ടും apply ചെയ്യൂ. സംശയമെങ്കിൽ 1947-ൽ വിളിക്കൂ.";
}

/** True when the text carries a 12-digit Aadhaar-like number
 *  (plain, or 4-4-4 spaced/dashed). Such input is blocked in the
 *  search and AI box — Aadhaar numbers never belong in this tool. */
export function containsAadhaarNumber(raw: string): boolean {
  const text = String(raw || "");
  if (/\b\d{4}[\s-]\d{4}[\s-]\d{4}\b/.test(text)) return true;
  const digitsOnly = text.replace(/\D/g, "");
  // A lone 12-digit run anywhere (error codes are shorter / hex).
  return /(?<!\d)\d{12}(?!\d)/.test(text) || (digitsOnly.length === 12 && /^[\d\s-]+$/.test(text.trim()));
}

export const AADHAAR_BLOCK_MESSAGE =
  "⛔ Aadhaar number ഇവിടെ അടിക്കരുത്. Error code / പ്രശ്നം മാത്രം type ചെയ്യൂ — OTP, password, Aadhaar number ഒരിക്കലും ഈ tool-ൽ ഇടരുത്.";

/** Search seeded + approved staff tips. Exact key hits rank first. */
export function searchTips(query: string, tips: Tip[]): Tip[] {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const scored = tips
    .map((tip) => {
      let score = 0;
      for (const key of tip.keys) {
        const k = key.toLowerCase();
        if (q === k) score = Math.max(score, 100);
        else if (q.includes(k) || k.includes(q)) score = Math.max(score, 80);
      }
      const hay = `${tip.title} ${tip.what} ${tip.cat}`.toLowerCase();
      if (hay.includes(q)) score = Math.max(score, 50);
      for (const word of q.split(/\s+/).filter((w) => w.length >= 3)) {
        if (hay.includes(word)) score += 5;
        if (tip.keys.some((k) => k.toLowerCase().includes(word))) score += 8;
      }
      return { tip, score };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.map((row) => row.tip);
}

export function escalationText(tip: Tip): string {
  return [
    "AKSHAYA POOKIPARAMB — Help request",
    `പ്രശ്നം: ${tip.title}`,
    "ഞാൻ try ചെയ്തത്: (ഇവിടെ എഴുതൂ)",
    "Error photo attach ചെയ്തിട്ടുണ്ട്.",
  ].join("\n");
}

/* ---- Staff tip submission + admin approval ---------------------- */

const clean = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const cleanList = (v: unknown, maxItems: number, maxLen: number) =>
  (Array.isArray(v) ? v : String(v ?? "").split("\n"))
    .map((line) => clean(line, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);

export type TipValidation = { ok: true; tip: Tip } | { ok: false; error: string };

export function validateTipFields(body: Record<string, unknown>): TipValidation {
  const title = clean(body.title, 120);
  const cat = clean(body.cat, 60);
  const what = clean(body.what, 400);
  const steps = cleanList(body.steps, 12, 300);
  if (!title) return { ok: false, error: "Tip title എഴുതൂ." };
  if (!TIP_CATEGORIES.includes(cat as (typeof TIP_CATEGORIES)[number]))
    return { ok: false, error: "Category തിരഞ്ഞെടുക്കൂ." };
  if (!what) return { ok: false, error: "പ്രശ്നം എന്താണെന്ന് ചുരുക്കി എഴുതൂ." };
  if (steps.length === 0) return { ok: false, error: "പരിഹാരം step ആയി എഴുതൂ (ഓരോ വരിയും ഓരോ step)." };
  const joined = [title, what, ...steps].join(" ");
  if (containsAadhaarNumber(joined)) return { ok: false, error: AADHAAR_BLOCK_MESSAGE };
  const keys = cleanList(body.keys, 10, 60).map((k) => k.toLowerCase());
  return {
    ok: true,
    tip: {
      id: "",
      cat,
      icon: CATEGORY_ICONS[cat] || "🛠️",
      title,
      keys: keys.length ? keys : [title.toLowerCase()],
      what,
      why: clean(body.why, 400),
      steps,
      dont: cleanList(body.dont, 6, 300),
      esc: clean(body.esc, 300) || "Admin-ന് error photo അയക്കൂ.",
    },
  };
}

/** Approval transition. Only admin decides; a decided tip cannot be
 *  re-decided (delete + resubmit instead). Returns null when the
 *  transition is not allowed. */
export function decideTip(
  tip: StaffTip,
  decision: "approved" | "rejected",
  decidedBy: string,
  isAdmin: boolean,
  nowIso: string,
): StaffTip | null {
  if (!isAdmin || tip.status !== "pending") return null;
  return { ...tip, status: decision, decidedBy, decidedAt: nowIso };
}

export function visibleTips(data: TipsDeskData, username: string, isAdmin: boolean): StaffTip[] {
  return data.staffTips.filter(
    (tip) => tip.status === "approved" || isAdmin || tip.submittedBy === username,
  );
}

/* ---- Shared-record payload sanitize ------------------------------ */

function sanitizeTip(raw: unknown): StaffTip | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const fields = validateTipFields(r);
  if (!fields.ok || !clean(r.id, 80)) return null;
  const status: TipStatus =
    r.status === "approved" || r.status === "rejected" ? r.status : "pending";
  return {
    ...fields.tip,
    id: clean(r.id, 80),
    icon: clean(r.icon, 8) || fields.tip.icon,
    status,
    submittedBy: clean(r.submittedBy, 60),
    submittedAt: clean(r.submittedAt, 40),
    decidedBy: clean(r.decidedBy, 60),
    decidedAt: clean(r.decidedAt, 40),
  };
}

function sanitizeSop(raw: unknown): SopEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = clean(r.title, 200);
  if (!title || !clean(r.id, 80)) return null;
  const link = clean(r.link, 500);
  return {
    id: clean(r.id, 80),
    title,
    date: /^\d{4}-\d{2}-\d{2}$/.test(clean(r.date, 10)) ? clean(r.date, 10) : "",
    detail: clean(r.detail, 1200),
    source: clean(r.source, 300),
    link: /^https:\/\//i.test(link) ? link : "",
    isNew: r.isNew === true,
  };
}

export function emptyDeskData(): TipsDeskData {
  return {
    staffTips: [],
    sopEntries: SEED_SOP_ENTRIES,
    watcher: { lastCheckedAt: "", seenTitles: [], pendingAlerts: [] },
  };
}

/** Payload from akshaya_shared_records → safe data. Seeds are used
 *  only until the first save (sopEntries key absent); once saved,
 *  admin edits/removals are final and seeds never resurrect. */
export function deskDataFromPayload(payload: unknown): TipsDeskData {
  const base = emptyDeskData();
  if (!payload || typeof payload !== "object") return base;
  const p = payload as Record<string, unknown>;
  const staffTips = (Array.isArray(p.staffTips) ? p.staffTips : [])
    .map(sanitizeTip)
    .filter((t): t is StaffTip => Boolean(t))
    .slice(0, 300);
  const sopEntries = Array.isArray(p.sopEntries)
    ? p.sopEntries.map(sanitizeSop).filter((s): s is SopEntry => Boolean(s)).slice(0, 60)
    : base.sopEntries;
  const w = (p.watcher && typeof p.watcher === "object" ? p.watcher : {}) as Record<string, unknown>;
  const pendingAlerts = (Array.isArray(w.pendingAlerts) ? w.pendingAlerts : [])
    .map((raw) => {
      if (!raw || typeof raw !== "object") return null;
      const r = raw as Record<string, unknown>;
      const title = clean(r.title, 300);
      if (!title) return null;
      const link = clean(r.link, 500);
      return {
        id: clean(r.id, 80) || title.slice(0, 60),
        title,
        link: /^https:\/\//i.test(link) ? link : "",
        foundAt: clean(r.foundAt, 40),
        page: clean(r.page, 60),
      } as WatcherAlert;
    })
    .filter((a): a is WatcherAlert => Boolean(a))
    .slice(0, 30);
  return {
    staffTips,
    sopEntries,
    watcher: {
      lastCheckedAt: clean(w.lastCheckedAt, 40),
      seenTitles: (Array.isArray(w.seenTitles) ? w.seenTitles : [])
        .map((t) => clean(t, 300))
        .filter(Boolean)
        .slice(0, 400),
      pendingAlerts,
    },
  };
}

/* ---- Per-login daily checklist state ----------------------------- */

export interface ChecklistState {
  day: string; // IST YYYY-MM-DD
  morning: boolean[];
  presubmit: boolean[];
  sopRead: string[];
}

export function emptyChecklist(day: string): ChecklistState {
  return {
    day,
    morning: MORNING_CHECKLIST.map(() => false),
    presubmit: PRESUBMIT_CHECKLIST.map(() => false),
    sopRead: [],
  };
}

/** Saved state for another day resets the daily checklists (SOP read
 *  marks carry over). Lengths always match the current lists. */
export function sanitizeChecklist(raw: unknown, today: string): ChecklistState {
  const base = emptyChecklist(today);
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;
  const sopRead = (Array.isArray(r.sopRead) ? r.sopRead : [])
    .map((id) => clean(id, 80))
    .filter(Boolean)
    .slice(0, 100);
  if (clean(r.day, 10) !== today) return { ...base, sopRead };
  const fit = (value: unknown, length: number) =>
    Array.from({ length }, (_, i) => Array.isArray(value) && value[i] === true);
  return {
    day: today,
    morning: fit(r.morning, MORNING_CHECKLIST.length),
    presubmit: fit(r.presubmit, PRESUBMIT_CHECKLIST.length),
    sopRead,
  };
}

export function checklistProgress(state: ChecklistState): { done: number; total: number } {
  return {
    done: state.morning.filter(Boolean).length,
    total: state.morning.length,
  };
}

/* ---- UIDAI watcher title diff ------------------------------------ */

/** Titles on the official pages that were not seen before. The first
 *  run (nothing seen yet) only records the baseline — no alert flood
 *  for old circulars. */
export function newWatcherTitles(seenTitles: string[], foundTitles: string[]): string[] {
  const seen = new Set(seenTitles.map((t) => t.trim().toLowerCase()));
  const fresh: string[] = [];
  for (const title of foundTitles) {
    const cleanTitle = title.trim();
    if (cleanTitle.length < 12) continue;
    if (!seen.has(cleanTitle.toLowerCase()) && !fresh.includes(cleanTitle)) fresh.push(cleanTitle);
  }
  return seenTitles.length === 0 ? [] : fresh;
}
