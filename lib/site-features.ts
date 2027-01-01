/* Central site-feature registry — the ONE list every staff surface
 * is registered in (2026-12-29, Feature Permissions round 2).
 *
 * FUTURE-PROOFING: when anything new is added to the site — a tool,
 * a sidebar item, a Settings section, a floating feature — add ONE
 * entry here. That single entry automatically creates:
 *   - its Feature Permissions toggle (lib/feature-permissions.ts
 *     builds the catalog from this registry), with the defaults
 *     below, so access is preserved until admin ticks/unticks;
 *   - its Tools-page card (when `tool` is set — quickTools derives
 *     DEFAULT_QUICK_LINKS from here);
 *   - its sidebar item (when `sidebar` is set — dashboard layout
 *     derives the menu from here);
 *   - its Settings card (when `settingsCard` is set — Settings page
 *     derives the overview cards from here);
 *   - direct-URL gating for its routes (permissionForPath derives
 *     from `tool.url`, `sidebar.path`, `settingsCard` routes and
 *     `routes`).
 * scripts/test-feature-permissions.mjs fails if a staff page route
 * exists that is neither registered here nor on the public allowlist,
 * so a new surface cannot be forgotten like Tools / Smart Contacts /
 * Print Station were before round 1.
 *
 * Public/customer surfaces are deliberately NOT registered and never
 * gated: customer homepage, Smart Contacts public page, Smart Scan,
 * customer-form fill links (/customer-forms/[form],
 * /income-affidavit/customer), customer screen-share view link
 * (/share-view), TV display screen (/tv), attendance
 * scan (/attendance/scan), Print Station customer page, ജോബ് തിരയാം
 * public jobs page (/jobs — source-free announcements only; the staff
 * category sections live on the gated /dashboard/notices page),
 * ഇന്നത്തെ വാർത്തകൾ public news page (/news — staff control on the
 * same gated notices page), Travel Desk customer request page
 * (/travel-desk — staff desk gated via the Travel Desk tool).
 *
 * defaults = [accountant, staff, onlineStaff] access when admin has
 * never ticked the item. They preserve each surface's access as it
 * was before it got a toggle. Admin always has full access.
 */

export interface SiteFeature {
  /** Stable permission id (stored). Never reuse an id. */
  id: string;
  /** Feature Permissions toggle name (stored, matched by name). */
  permissionName: string;
  group: string;
  description: string;
  /** Lucide icon key, mapped in app/components/feature-icons.tsx. */
  icon: string;
  defaults: [boolean, boolean, boolean];
  sidebar?: { label: string; path: string; section: string; order: number };
  tool?: {
    id: number | string;
    name: string;
    url: string;
    bgColor: string;
    cardDescription: string;
    addedOn?: string;
  };
  settingsCard?: {
    key: string;
    title: string;
    desc: string;
    sub: string;
    tone: string;
    /** Settings page section heading this card sits under. */
    group: string;
    order: number;
    /** "tab:<tab>" opens a Settings tab, "route:<path>" navigates. */
    action: string;
  };
  /** Extra gated routes (legacy/alias paths) for this permission. */
  routes?: string[];
  /** AI parts of this feature. Each entry automatically becomes its
   *  own row in Settings → Connections with its own provider + key
   *  choice ("Use main key" by default). A future AI feature MUST
   *  register here — scripts/test-connections.mjs fails if an AI
   *  call site uses a tool id that is not registered. */
  aiConnections?: {
    toolId: string;
    label: string;
    kind: "text" | "image";
    help: string;
  }[];
}

const f = (feature: SiteFeature): SiteFeature => feature;
const ON: [boolean, boolean, boolean] = [true, true, true];
const OFF: [boolean, boolean, boolean] = [false, false, false];
const toolDesc = (what: string) =>
  `${what} — card on the Tools page and the full-page tool. Works only when the Tools master switch above is also ON.`;

export const FEATURE_REGISTRY: SiteFeature[] = [
  // ---- Sidebar & Dashboard -------------------------------------------
  f({ id: "1", permissionName: "Dashboard", group: "Sidebar & Dashboard", icon: "layout-dashboard",
    description: "Dashboard home page in the sidebar. The home page still opens as the landing page even when unticked.",
    defaults: [true, true, false],
    sidebar: { label: "Dashboard", path: "/dashboard", section: "Main", order: 1 } }),
  f({ id: "26", permissionName: "Tools", group: "Sidebar & Dashboard", icon: "layout-grid",
    description: "Master switch: Tools page in the sidebar and every tool below. OFF hides the Tools page and blocks all tools, whatever their own switch says.",
    defaults: ON,
    sidebar: { label: "Tools", path: "/dashboard/tools-hub", section: "Main", order: 3 },
    routes: ["/dashboard/tools"] }),
  f({ id: "2", permissionName: "Application Forms", group: "Sidebar & Dashboard", icon: "file-text",
    description: "Application Forms page in the sidebar.", defaults: [true, true, false],
    sidebar: { label: "Application Forms", path: "/dashboard/application-forms", section: "Main", order: 4 },
    settingsCard: { key: "application-forms", title: "Application Forms — Master", desc: "Master settings only: upload form PDFs, connect Google Drive, delete forms. Search/preview/print stays on the dashboard Application Forms page.", sub: "Open master settings", tone: "blue", group: "Services & Print", order: 8, action: "route:/dashboard/settings/application-forms-master" } }),
  f({ id: "27", permissionName: "Smart Contacts", group: "Sidebar & Dashboard", icon: "contact-round",
    description: "Smart Contacts link in the staff sidebar only. The public Smart Contacts page stays open for everyone — this never locks it.",
    defaults: ON,
    sidebar: { label: "Smart Contacts", path: "/dashboard/smart-contacts", section: "Main", order: 5 },
    settingsCard: { key: "smart-contacts-import", title: "Smart Contacts Import", desc: "Bulk import contacts from Excel / CSV into Smart Contacts", sub: "Open bulk import", tone: "teal", group: "Services & Print", order: 7, action: "route:/dashboard/smart-contacts/import" } }),
  f({ id: "15", permissionName: "Quick Hub", group: "Sidebar & Dashboard", icon: "share-2",
    description: "Quick Hub in Settings: dashboard top cards, announcements (dashboard bell) and team quick links. Common dashboard cards are admin-edited; each login can keep personal cards for its own panel only.", defaults: [true, true, false],
    settingsCard: { key: "quick-hub", title: "Quick Hub & Announcements", desc: "Dashboard top cards, staff announcements (dashboard bell) and team quick links", sub: "Manage cards & announcements", tone: "rose", group: "Website", order: 11, action: "route:/dashboard/quick-hub" } }),
  f({ id: "25", permissionName: "Notices", group: "Sidebar & Dashboard", icon: "bell",
    description: "Notices bell and panel on the dashboard home, and the Notices page they open — including the staff job-notification category sections (source/code/link staff-only; customer ജോബ് തിരയാം page stays public and source-free).", defaults: ON,
    routes: ["/dashboard/notices"] }),
  f({ id: "17", permissionName: "Latest Billed Entry", group: "Sidebar & Dashboard", icon: "receipt-text",
    description: "Latest Billed Entry panel/popup on the dashboard home.", defaults: [true, true, false] }),

  // ---- Tools (Tools page cards, in card order) ------------------------
  f({ id: "30", permissionName: "SSLC Percentage", group: "Tools", icon: "graduation-cap",
    description: toolDesc("SSLC Percentage calculator"), defaults: ON,
    tool: { id: 1, name: "SSLC Percentage", url: "/sslc-percentage", bgColor: "from-purple-500 to-purple-600", cardDescription: "Calculate SSLC marks percentage instantly" } }),
  f({ id: "31", permissionName: "Photo Studio", group: "Tools", icon: "camera",
    description: toolDesc("Photo Studio"), defaults: ON,
    tool: { id: "photo-studio", name: "Photo Studio", url: "/photo-studio", bgColor: "from-blue-600 to-teal-600", cardDescription: "Crop, resize and prepare photos & signatures" },
    routes: ["/tools/photo-studio", "/dashboard/tools/photo-studio"] }),
  f({ id: "32", permissionName: "Passport Size", group: "Tools", icon: "id-card",
    description: toolDesc("Passport Size photo maker"), defaults: ON,
    tool: { id: 7, name: "Passport Size", url: "/passport-size", bgColor: "from-rose-500 to-pink-600", cardDescription: "Make passport-size photo sheets for print" },
    routes: ["/tools/passport-size", "/dashboard/tools/passport-size"] }),
  f({ id: "33", permissionName: "Translator", group: "Tools", icon: "languages",
    description: toolDesc("Translator"), defaults: ON,
    aiConnections: [{ toolId: "translator", label: "Translator — AI actions", kind: "text", help: "Improve / Formal / Letter / Polite / Simple / Explain / Summarize / Grammar buttons. Normal translation needs no key." }],
    tool: { id: 8, name: "Translator", url: "/translator", bgColor: "from-blue-600 to-cyan-600", cardDescription: "Translate text between Malayalam and English" },
    routes: ["/tools/translator", "/dashboard/tools/translator"] }),
  f({ id: "34", permissionName: "Converter Tool", group: "Tools", icon: "ruler",
    description: toolDesc("Converter Tool"), defaults: ON,
    tool: { id: 9, name: "Converter Tool", url: "/converter", bgColor: "from-emerald-500 to-green-700", cardDescription: "Convert land area and other units" } }),
  f({ id: "35", permissionName: "Image To Text", group: "Tools", icon: "scan-text",
    description: toolDesc("Image To Text"), defaults: ON,
    tool: { id: 10, name: "Image To Text", url: "/image-to-text", bgColor: "from-orange-500 to-red-600", cardDescription: "Extract text from images and PDFs" },
    routes: ["/tools/image-to-text", "/dashboard/tools/image-to-text"] }),
  f({ id: "36", permissionName: "Resume Builder", group: "Tools", icon: "file-user",
    description: toolDesc("Resume Builder"), defaults: ON,
    aiConnections: [{ toolId: "resume-builder", label: "Resume Builder — AI summary & skills", kind: "text", help: "Generate Summary (AI), Suggest Skills, cover letter and polish." }],
    tool: { id: 11, name: "Resume Builder", url: "/resume-builder", bgColor: "from-cyan-500 to-blue-600", cardDescription: "Create a one-page A4 resume in minutes" },
    routes: ["/dashboard/resume-builder"] }),
  f({ id: "37", permissionName: "Customer Forms", group: "Tools", icon: "contact-round",
    description: "Customer Forms staff page — card on the Tools page. The public one-time form links customers fill are never locked by this. Works only when the Tools master switch is also ON.",
    defaults: ON,
    tool: { id: "customer-forms", name: "Customer Forms", url: "/customer-forms-staff", bgColor: "from-violet-600 to-fuchsia-600", cardDescription: "Send one-time form links to customers" },
    routes: ["/dashboard/customer-forms", "/income-affidavit", "/income-update"] }),
  f({ id: "38", permissionName: "Affidavit & Form Writer", group: "Tools", icon: "pen-line",
    description: toolDesc("Affidavit & Form Writer"), defaults: ON,
    tool: { id: "affidavit-form-writer", name: "Affidavit & Form Writer", url: "/affidavit-writer", bgColor: "from-sky-600 to-blue-700", cardDescription: "Prepare affidavits and official forms" },
    settingsCard: { key: "form-builder", title: "Form Builder", desc: "Upload a new form, drag fill boxes to the exact places, save it to the Affidavit list and Customer Form links (admin only)", sub: "Open Form Builder", tone: "sky", group: "Services & Print", order: 10, action: "route:/affidavit-writer?builder=1" },
    routes: ["/dashboard/affidavit-writer"] }),
  f({ id: "39", permissionName: "Application Writer", group: "Tools", icon: "file-pen",
    description: toolDesc("Application Writer"), defaults: ON,
    aiConnections: [{ toolId: "application-writer", label: "Application Writer — AI letters", kind: "text", help: "AI application / complaint / affidavit letter writing and revise/translate." }],
    tool: { id: "application-writer", name: "Application Writer", url: "/application-writer", bgColor: "from-sky-500 to-violet-600", cardDescription: "Write applications in the correct format" } }),
  f({ id: "40", permissionName: "Aadhaar Enrollment", group: "Tools", icon: "badge-check",
    description: toolDesc("Aadhaar Enrollment"), defaults: ON,
    tool: { id: "aadhaar-enrollment", name: "Aadhaar Enrollment", url: "/aadhaar-enrollment", bgColor: "from-orange-500 to-red-600", cardDescription: "Aadhaar enrolment and update help" },
    routes: ["/tools/aadhaar-gazette", "/dashboard/tools/aadhaar-gazette"] }),
  f({ id: "41", permissionName: "Portal Websites", group: "Tools", icon: "globe",
    description: toolDesc("Portal Websites"), defaults: ON,
    tool: { id: "portal-websites", name: "Portal Websites", url: "/portal-websites", bgColor: "from-violet-600 to-fuchsia-600", cardDescription: "All government portals & documents needed", addedOn: "2026-12-28" },
    routes: ["/service-document-generator", "/tools/service-document-generator", "/dashboard/tools/service-document-generator", "/dashboard/settings/portal-master"],
    settingsCard: { key: "portal-master", title: "Portal Websites — Master", desc: "Master settings only: edit portals, links, services and documents. Document list print/WhatsApp stays in the dashboard Portal Websites tool.", sub: "Open master settings", tone: "violet", group: "Services & Print", order: 6, action: "route:/dashboard/settings/portal-master" } }),
  f({ id: "42", permissionName: "Aadhaar Name Check", group: "Tools", icon: "user-check",
    description: toolDesc("Aadhaar Name Check"), defaults: ON,
    tool: { id: "aadhaar-name-change-check", name: "Aadhaar Name Check", url: "/aadhaar-name-check", bgColor: "from-blue-600 to-violet-700", cardDescription: "Check Aadhaar name-change details", addedOn: "2026-11-25" },
    routes: ["/tools/aadhaar-name-change", "/dashboard/tools/aadhaar-name-change"] }),
  f({ id: "43", permissionName: "PDF Editor", group: "Tools", icon: "file-type-2",
    description: toolDesc("PDF Editor"), defaults: ON,
    tool: { id: "pdf-editor", name: "PDF Editor", url: "/pdf-editor", bgColor: "from-violet-600 to-fuchsia-600", cardDescription: "Edit PDF text and pages in the browser" },
    routes: ["/pdf-tool", "/tools/pdf-toolkit", "/dashboard/pdf-editor", "/dashboard/pdf-toolkit", "/dashboard/tools/pdf-toolkit"] }),
  f({ id: "44", permissionName: "Document Auto Crop", group: "Tools", icon: "crop",
    description: toolDesc("Document Auto Crop"), defaults: ON,
    tool: { id: "document-auto-crop", name: "Document Auto Crop", url: "/document-auto-crop", bgColor: "from-indigo-600 to-fuchsia-600", cardDescription: "Auto-crop scanned documents neatly" } }),
  f({ id: "45", permissionName: "Status Center", group: "Tools", icon: "clipboard-check",
    description: toolDesc("Status Center (Status card)"), defaults: ON,
    tool: { id: 12, name: "Status", url: "/status-center", bgColor: "from-blue-600 to-cyan-600", cardDescription: "Check application and certificate status" },
    routes: ["/dashboard/status-center", "/dashboard/tools/aadhaar-status", "/dashboard/tools/pan-status",
      "/dashboard/tools/passport-status", "/dashboard/tools/edistrict-certificate", "/dashboard/tools/kerala-gazette"],
    settingsCard: { key: "status-custom-links", title: "Status Center — Custom Links", desc: "Staff add official-site status link cards (RC print, licence print…) inside Status Center", sub: "Open Status Center", tone: "amber", group: "Services & Print", order: 9, action: "route:/status-center" } }),
  f({ id: "46", permissionName: "DP Creator", group: "Tools", icon: "circle-user-round",
    description: toolDesc("DP Creator"), defaults: ON,
    tool: { id: "dp-creator", name: "DP Creator", url: "/dp-creator", bgColor: "from-fuchsia-600 to-pink-600", cardDescription: "Make the centre WhatsApp/Facebook DP", addedOn: "2026-12-29" } }),
  f({ id: "47", permissionName: "AI Poster", group: "Tools", icon: "image-plus",
    description: toolDesc("AI Poster"), defaults: ON,
    aiConnections: [
      { toolId: "ai-poster-text", label: "AI Poster — heading & content (text)", kind: "text", help: "Writes the poster heading and Malayalam content." },
      { toolId: "ai-poster-image", label: "AI Poster — poster picture (image)", kind: "image", help: "Draws the poster picture. Gemini or ChatGPT image AI." },
    ],
    tool: { id: "ai-poster", name: "AI Poster", url: "/ai-poster", bgColor: "from-amber-500 to-rose-600", cardDescription: "AI Malayalam poster in minutes", addedOn: "2026-12-29" } }),
  f({ id: "48", permissionName: "PDF Signer", group: "Tools", icon: "file-signature",
    description: toolDesc("PDF Signer"), defaults: ON,
    tool: { id: "pdf-signer", name: "PDF Signer", url: "/pdf-signer", bgColor: "from-teal-500 to-emerald-600", cardDescription: "Place photo & signature on PDF pages", addedOn: "2026-12-29" } }),
  f({ id: "63", permissionName: "PDF Tools", group: "Tools", icon: "file-archive",
    description: toolDesc("PDF Tools (compress to exact KB, merge, split, crop, unlock)"), defaults: ON,
    tool: { id: "pdf-tools", name: "PDF Tools", url: "/pdf-tools", bgColor: "from-red-500 to-rose-600", cardDescription: "Compress PDF to exact KB, merge, split & more", addedOn: "2026-12-30" } }),
  f({ id: "64", permissionName: "JPG Tool", group: "Tools", icon: "image",
    description: toolDesc("JPG Tool (crop, filters, exact KB export)"), defaults: ON,
    tool: { id: "jpg-tool", name: "JPG Tool", url: "/jpg-tool", bgColor: "from-sky-500 to-indigo-600", cardDescription: "Crop, filter and compress images to exact KB", addedOn: "2026-12-30" } }),
  f({ id: "65", permissionName: "PSC Photo", group: "Tools", icon: "id-card",
    description: toolDesc("PSC Photo & Signature (150×200 / 150×100 under 30 KB)"), defaults: ON,
    tool: { id: "psc-photo", name: "PSC Photo", url: "/psc-photo", bgColor: "from-indigo-600 to-violet-600", cardDescription: "PSC photo with name & date, PSC signature", addedOn: "2026-12-30" } }),
  f({ id: "66", permissionName: "Couple Photo", group: "Tools", icon: "heart",
    description: toolDesc("Couple Photo (two photos joined, background removed)"), defaults: ON,
    tool: { id: "couple-photo", name: "Couple Photo", url: "/couple-photo", bgColor: "from-pink-500 to-rose-600", cardDescription: "Join two photos into one couple photo", addedOn: "2026-12-30" } }),
  f({ id: "67", permissionName: "Name Slip", group: "Tools", icon: "book-open",
    description: toolDesc("Name Slip (school name slips with photo, print sheet)"), defaults: ON,
    tool: { id: "name-slip", name: "Name Slip", url: "/name-slip", bgColor: "from-amber-500 to-orange-600", cardDescription: "School name slips with photo — print ready", addedOn: "2026-12-30" } }),
  f({ id: "68", permissionName: "Break", group: "Tools", icon: "gamepad-2",
    description: toolDesc("Break (games, brain puzzles, Malayalam quiz)"), defaults: ON,
    tool: { id: "break", name: "Break", url: "/break", bgColor: "from-slate-700 to-indigo-800", cardDescription: "2-minute break — games, puzzles & Malayalam quiz", addedOn: "2026-12-30" } }),

  f({ id: "69", permissionName: "Lamination & PVC", group: "Tools", icon: "layers",
    description: toolDesc("Lamination & PVC (Aadhaar, Voter, Licence, RC, MEDiSEP, UHID, Kathir and Misc ID lamination in one tool, type auto-detected, saved crop presets)"), defaults: ON,
    tool: { id: "lamination", name: "Lamination & PVC", url: "/lamination", bgColor: "from-indigo-600 to-teal-600", cardDescription: "ID card lamination & PVC — type detected automatically", addedOn: "2026-12-31" } }),

  f({ id: "76", permissionName: "Travel Desk", group: "Tools", icon: "ticket",
    description: "Travel Desk staff page — card on the Tools page. Bus (KSRTC + private) / Train / Flight ticket booking requests: customer asks on the public Malayalam page, staff quote on WhatsApp, take payment, book via CSC Safar / KSRTC / SeatSeller portals, and the booking lands in Service Entry. The public customer request page (/travel-desk) is never locked by this; mode on/off + service charges are admin settings. Works only when the Tools master switch is also ON.",
    defaults: ON,
    tool: { id: "travel-desk", name: "Travel Desk", url: "/travel-desk-staff", bgColor: "from-orange-500 to-rose-600", cardDescription: "Bus, train & flight ticket booking requests", addedOn: "2027-01-01" },
    routes: ["/dashboard/settings/travel-desk"],
    settingsCard: { key: "travel-desk", title: "Travel Desk — ടിക്കറ്റ് ബുക്കിംഗ്", desc: "Bus / Train / Flight booking ON/OFF, new-request bell, service charges (train charge IRCTC-capped ₹20/₹40)", sub: "Open Travel Desk settings", tone: "orange", group: "Services & Print", order: 4, action: "route:/dashboard/settings/travel-desk" } }),

  f({ id: "57", permissionName: "Customer Screen Share", group: "Tools", icon: "screen-share",
    description: "Customer Screen Share staff page — card on the Tools page. The public one-time view link the customer opens is never locked by this. Works only when the Tools master switch is also ON.",
    defaults: ON,
    tool: { id: "customer-screen-share", name: "Customer Screen Share", url: "/customer-screen-share", bgColor: "from-sky-600 to-violet-600", cardDescription: "Show your service window to the customer — view only", addedOn: "2026-12-30" } }),

  f({ id: "77", permissionName: "Tips & Tricks + Aadhaar Desk", group: "Tools", icon: "wrench",
    description: toolDesc("Tips & Tricks + Aadhaar Desk (error-code/problem search with Malayalam step-by-step fixes, staff tips with admin approval, connected-AI help box, and the Aadhaar Desk: UCL morning/QC checklists, latest UIDAI SOP entries with daily watcher alerts, document checker, rejection recovery)"),
    defaults: ON,
    aiConnections: [{ toolId: "tips-aadhaar-ai", label: "Tips & Tricks — AI help box", kind: "text", help: "Staff ask a computer/printer/UCL problem, connected AI answers step-by-step in Malayalam. Without a key the box says so honestly — seeded Tips search still works." }],
    tool: { id: "tips-aadhaar-desk", name: "Tips & Aadhaar Desk", url: "/tips-aadhaar-desk", bgColor: "from-teal-600 to-blue-700", cardDescription: "Error പരിഹാരം മലയാളത്തിൽ + Aadhaar SOP Desk", addedOn: "2027-01-01" } }),

  // ---- Services -------------------------------------------------------
  f({ id: "3", permissionName: "Service Entry", group: "Services", icon: "file-plus",
    description: "Service Entry (billing) page in the sidebar.", defaults: [true, true, false],
    sidebar: { label: "Service Entry", path: "/dashboard/service-entry", section: "Main", order: 2 } }),
  f({ id: "4", permissionName: "Saved Bills", group: "Services", icon: "receipt",
    description: "Saved Bills page in the sidebar.", defaults: [true, true, false],
    sidebar: { label: "Saved Bills", path: "/dashboard/saved-bills", section: "Services", order: 7 } }),
  f({ id: "6", permissionName: "Work Status", group: "Services", icon: "clipboard-list",
    description: "Work Status page in the sidebar.", defaults: [true, true, false],
    sidebar: { label: "Work Status", path: "/dashboard/work-status", section: "Services", order: 8 } }),
  f({ id: "18", permissionName: "App Services", group: "Services", icon: "smartphone",
    description: "App Services page in the sidebar.", defaults: OFF,
    sidebar: { label: "App Services", path: "/dashboard/app-services", section: "Services", order: 9 } }),
  f({ id: "14", permissionName: "Customer Details", group: "Services", icon: "user-check",
    description: "Customer Details page in the sidebar.", defaults: [true, true, false],
    sidebar: { label: "Customer Details", path: "/dashboard/customer-details", section: "Services", order: 10 } }),
  f({ id: "28", permissionName: "Print Station", group: "Services", icon: "printer",
    description: "Print Station in Settings — Live Jobs plus settings (services, QR poster, centre, Google Drive). Settings stay admin-only. The customer print page is never locked by this.",
    defaults: OFF,
    routes: ["/dashboard/print-station", "/print-station-admin"],
    settingsCard: { key: "print-station", title: "Print Station — Live Jobs & Settings", desc: "Live print jobs, services & rules, QR poster, centre location and Google Drive", sub: "Open Live Jobs + settings", tone: "sky", group: "Services & Print", order: 2, action: "route:/dashboard/settings/print-station" } }),
  f({ id: "24", permissionName: "TV Advertisement Management", group: "Services", icon: "tv",
    description: "TV Management in Settings — poster upload, slideshow, advertisements and display settings. The TV display screen itself is never locked by this.",
    defaults: OFF,
    routes: ["/dashboard/settings/tv-management", "/dashboard/tv-advertisement-upload"],
    settingsCard: { key: "tv", title: "TV Management", desc: "Office TV slideshow, advertisements, poster validity and auto-delete", sub: "Manage TV display", tone: "indigo", group: "Services & Print", order: 5, action: "route:/dashboard/settings/tv-management" } }),

  // ---- Accounting & Credit -------------------------------------------
  f({ id: "8", permissionName: "Billed Services", group: "Accounting & Credit", icon: "file-spreadsheet",
    description: "Billed Services page in the sidebar.", defaults: [true, false, false],
    sidebar: { label: "Billed Services", path: "/dashboard/billed-services", section: "Services", order: 6 } }),
  f({ id: "7", permissionName: "Wallet Management", group: "Accounting & Credit", icon: "wallet",
    description: "Wallet Management page in the sidebar.", defaults: [true, false, false],
    sidebar: { label: "Wallet Management", path: "/dashboard/wallet-management", section: "Finance", order: 11 } }),
  f({ id: "9", permissionName: "Transaction History", group: "Accounting & Credit", icon: "history",
    description: "Transaction History page in the sidebar.", defaults: [true, false, false],
    sidebar: { label: "Transaction History", path: "/dashboard/transaction-history", section: "Finance", order: 12 } }),
  f({ id: "10", permissionName: "Expenses", group: "Accounting & Credit", icon: "trending-down",
    description: "Expenses page in the sidebar.", defaults: [true, false, false],
    sidebar: { label: "Expenses", path: "/dashboard/expenses", section: "Finance", order: 13 } }),
  f({ id: "11", permissionName: "Credit Details", group: "Accounting & Credit", icon: "credit-card",
    description: "Credit Details page in the sidebar. Without the all-staff credit permission below, only own credits are shown.",
    defaults: [true, false, false],
    sidebar: { label: "Credit Details", path: "/dashboard/credit-details", section: "Finance", order: 14 } }),
  f({ id: "29", permissionName: "Credit — View All Staff Credits & Verify", group: "Accounting & Credit", icon: "shield-check",
    description: "First-open credit popup and Credit Details show every staff member's credits (with staff names) and Verify / Verify All works for all of them. Off = own credits only. Default off for every role.",
    defaults: OFF }),

  // ---- Extra Features --------------------------------------------------
  f({ id: "49", permissionName: "Petty Service", group: "Extra Features", icon: "coins",
    description: "Floating Quick button on staff pages (Photostat/Print/Lamination/PVC small entries, editable amount buttons).", defaults: ON }),
  f({ id: "50", permissionName: "Staff AI Chatbot", group: "Extra Features", icon: "bot",
    description: "Floating Staff AI assistant chatbot on staff pages, incl. Aadhaar name mode (SOP verdict) and Document Checklist.", defaults: ON,
    aiConnections: [{ toolId: "staff-chatbot", label: "Staff AI Chatbot (Ask AI)", kind: "text", help: "The Ask AI chatbot button on staff pages — staff ask questions, the chatbot answers." }] }),
  f({ id: "51", permissionName: "Malayalam Calendar & Reminders", group: "Extra Features", icon: "calendar-days",
    description: "Malayalam calendar button and reminders on the dashboard home.", defaults: ON }),
  f({ id: "53", permissionName: "Calculator", group: "Extra Features", icon: "calculator",
    description: "Calculator page (direct link only — not a Tools page card).", defaults: ON,
    routes: ["/calculator", "/dashboard/tools/calculator"] }),
  f({ id: "54", permissionName: "Cash Counter", group: "Extra Features", icon: "banknote",
    description: "Cash Counter page (direct link only — not a Tools page card).", defaults: ON,
    routes: ["/cash-counter"] }),
  f({ id: "58", permissionName: "Mascot Buddy", group: "Extra Features", icon: "heart-handshake",
    description: "Mascot Buddy (3D അക്ഷയ ചേച്ചി) on staff pages — she walks in with water/food/tea reminders, reacts to login/logout time, and smart-comments own pending credit, new notifications and evening service charge + bonus (admin: all-staff summary; never on the customer homepage). OFF hides her for that role on staff pages. The customer homepage mascot and her mini-game are public and never locked by this; character/timing settings stay admin-only.",
    defaults: ON,
    aiConnections: [{ toolId: "mascot-buddy", label: "Mascot Buddy smart comments", kind: "text", help: "Optional AI wording for the mascot's staff smart comments (credit / notifications / evening bonus). Numbers always come from site data; without a key she speaks the ready-made Malayalam line." }],
    settingsCard: { key: "mascot-buddy", title: "Mascot Buddy — 3D അക്ഷയ ചേച്ചി", desc: "Character (3D ചേച്ചി / Mixed / fixed), customer + staff choice, centre open/close time, on/off, size, frequency and water reminder", sub: "Open mascot settings", tone: "rose", group: "Website", order: 6, action: "route:/dashboard/settings/mascot-buddy" } }),

  // ---- Settings & Admin ------------------------------------------------
  f({ id: "5", permissionName: "Service Management", group: "Settings & Admin", icon: "settings",
    description: "Service Management (services, fees, service charge and commission) in Settings.", defaults: OFF,
    settingsCard: { key: "service-management", title: "Service Management", desc: "Services, department fee, service charge and commission rates", sub: "Manage services & rates", tone: "orange", group: "Services & Print", order: 1, action: "route:/dashboard/service-management" } }),
  f({ id: "12", permissionName: "Staff Management", group: "Settings & Admin", icon: "users-round",
    description: "Staff Management (staff accounts and logins) in Settings.", defaults: OFF,
    routes: ["/dashboard/staff-management"],
    settingsCard: { key: "staff", title: "Staff Management", desc: "Staff accounts, roles, salary and login", sub: "Open staff settings", tone: "violet", group: "Staff & Access", order: 1, action: "route:/dashboard/staff-management" } }),
  f({ id: "13", permissionName: "Staff Performance", group: "Settings & Admin", icon: "award",
    description: "Staff Performance page in the sidebar.", defaults: OFF,
    sidebar: { label: "Staff Performance", path: "/dashboard/staff-performance", section: "System", order: 15 } }),
  f({ id: "16", permissionName: "Feature Permissions", group: "Settings & Admin", icon: "shield-check",
    description: "This Feature Permissions page. Saving permissions stays admin-only on the server.", defaults: OFF,
    routes: ["/dashboard/feature-permissions"],
    settingsCard: { key: "permissions", title: "Feature Permissions", desc: "Staff / Accounting / Online access for every part of the site", sub: "Open access settings", tone: "amber", group: "Staff & Access", order: 2, action: "route:/dashboard/feature-permissions" } }),
  f({ id: "19", permissionName: "Settings", group: "Settings & Admin", icon: "settings-2",
    description: "Settings in the sidebar. The Settings page itself stays admin-only.", defaults: OFF,
    sidebar: { label: "Settings", path: "/dashboard/settings", section: "System", order: 20 } }),
  f({ id: "20", permissionName: "Customer Homepage", group: "Settings & Admin", icon: "home",
    description: "Customer Homepage settings section. The public homepage itself is never locked by this.", defaults: OFF,
    settingsCard: { key: "home", title: "Customer Homepage", desc: "Homepage, contact numbers, email, address, booking WhatsApp", sub: "Homepage settings", tone: "cyan", group: "Website", order: 1, action: "tab:home" } }),
  f({ id: "56", permissionName: "Homepage Services", group: "Settings & Admin", icon: "clipboard-list",
    description: "Homepage Services settings: stop a service and it hides from the customer homepage list, search and counts.",
    defaults: OFF,
    settingsCard: { key: "homepage-services", title: "Homepage Services", desc: "Homepage-ൽ കാണിക്കേണ്ട സേവനങ്ങൾ ON/OFF ചെയ്യാം — നിർത്തിയ സേവനം customer-ന് കാണില്ല", sub: "Manage homepage services", tone: "teal", group: "Website", order: 2, action: "tab:services" } }),
  f({ id: "21", permissionName: "Posters & Notices", group: "Settings & Admin", icon: "image-plus",
    description: "Posters & Notices settings section.", defaults: OFF,
    settingsCard: { key: "posters", title: "Posters & Notices", desc: "Homepage posters and new service notices", sub: "Manage posters", tone: "pink", group: "Website", order: 3, action: "tab:posters" } }),
  f({ id: "22", permissionName: "Service Forms", group: "Settings & Admin", icon: "file-cog",
    description: "Service Forms settings section.", defaults: OFF,
    settingsCard: { key: "forms", title: "Service Forms", desc: "Customer fields and required documents", sub: "Manage service forms", tone: "blue", group: "Website", order: 4, action: "tab:forms" } }),
  f({ id: "23", permissionName: "Appearance", group: "Settings & Admin", icon: "palette",
    description: "Appearance / Theme Studio settings section.", defaults: OFF,
    settingsCard: { key: "appearance", title: "Appearance", desc: "Homepage + staff dashboard colour themes & animation", sub: "Open Theme Studio", tone: "emerald", group: "Website", order: 5, action: "tab:appearance" } }),
  f({ id: "52", permissionName: "Attendance QR", group: "Settings & Admin", icon: "qr-code",
    description: "Attendance QR settings in Settings (office GPS geofence, QR poster, device-lock Admin PIN). The staff scan page is never locked by this.",
    defaults: OFF,
    routes: ["/dashboard/settings/attendance-qr", "/dashboard/attendance-qr"],
    settingsCard: { key: "attendance-qr", title: "Attendance QR Settings", desc: "Office GPS geofence, shift time, QR poster and staff phone-lock PIN", sub: "Open QR settings", tone: "violet", group: "Staff & Access", order: 3, action: "route:/dashboard/settings/attendance-qr" } }),
  f({ id: "59", permissionName: "Homepage Rates", group: "Settings & Admin", icon: "coins",
    description: "Homepage Rates settings: Gold / Currency / Weather strip on the customer homepage only (on/off + admin Kerala board gold rate). The public homepage itself is never locked by this.",
    defaults: OFF,
    routes: ["/dashboard/settings/homepage-rates"],
    settingsCard: { key: "homepage-rates", title: "Homepage Rates — Gold · Currency · Weather", desc: "Customer homepage-ലെ സ്വർണം / കറൻസി / കാലാവസ്ഥ നിരക്കുകൾ ON/OFF + കേരള ബോർഡ് സ്വർണ നിരക്ക്", sub: "Open rates settings", tone: "amber", group: "Website", order: 7, action: "route:/dashboard/settings/homepage-rates" } }),
  f({ id: "70", permissionName: "Visitors Count", group: "Settings & Admin", icon: "eye",
    description: "Visitors Count: dashboard card + full Visitors page (today/week/month/total, page-wise, mobile %) and the admin Settings card controlling the homepage footer counter (on/off, which numbers, auto-show threshold). Admin-only by default (Irfan 2026-12-31) — tick a role here only if that role should also see visitor numbers. Counting itself is public and privacy-safe.",
    defaults: OFF,
    routes: ["/dashboard/visitors", "/dashboard/settings/visitors-count"],
    settingsCard: { key: "visitors-count", title: "Visitors Count", desc: "Homepage footer-ലെ visitors counter ON/OFF, ഏതൊക്കെ numbers കാണിക്കണം, എത്ര visitors കഴിഞ്ഞാൽ താനേ കാണിക്കണം (threshold)", sub: "Open visitors settings", tone: "sky", group: "Website", order: 8, action: "route:/dashboard/settings/visitors-count" } }),
  f({ id: "71", permissionName: "Fresh Start", group: "Settings & Admin", icon: "rotate-ccw",
    description: "Fresh Start in Settings: admin clears ALL accounts (bills, credit, saved bills, wallet + customer balances, expenses, salary history, pending bills, attendance, Staff Performance) and starts empty from AKS-0127-00001. Customer list, services, staff, settings and other tools stay. Admin-only by default — the server also requires an admin login and typed FRESH START confirmation, whatever this toggle says.",
    defaults: OFF,
    routes: ["/dashboard/settings/fresh-start"],
    settingsCard: { key: "fresh-start", title: "Fresh Start — Clear All Accounts", desc: "എല്ലാ കണക്കുകളും clear ചെയ്ത് പൂജ്യത്തിൽ നിന്ന് തുടങ്ങാം — bills, credit, wallet, customer balance, expenses, attendance, Staff Performance. Customer list-ഉം മറ്റ് tools-ഉം പോകില്ല", sub: "Open Fresh Start", tone: "red", group: "Accounts", order: 2, action: "route:/dashboard/settings/fresh-start" } }),
  f({ id: "55", permissionName: "Connections", group: "Settings & Admin", icon: "plug-zap",
    description: "Connections settings: Gemini / ChatGPT API keys and Google Drive accounts. Admin-only — keys are encrypted and never shown in full.",
    defaults: OFF,
    routes: ["/dashboard/settings/connections"],
    settingsCard: { key: "connections", title: "Connections", desc: "Gemini / ChatGPT AI keys and Google Drive accounts — change them here when a limit ends or account changes", sub: "Open connections", tone: "teal", group: "Staff & Access", order: 4, action: "route:/dashboard/settings/connections" } }),
  f({ id: "75", permissionName: "Website Analyzer", group: "Settings & Admin", icon: "activity",
    description: "Website Analyzer in Settings → Website: whole-site report for admin — tool usage (daily/occasional/dead), errors with plain-Malayalam cause, SMS/Drive/AI/database balances and counting, Service Entry & accounts checks, renewal dates. Admin-only by default (Irfan 2027-01-01) — tick a role here only if that role should also see the report (read-only; settings stay admin). Tracking records tool name, time, staff login and error type only — never customer data.",
    defaults: OFF,
    routes: ["/dashboard/settings/website-analyzer"],
    settingsCard: { key: "website-analyzer", title: "Website Analyzer", desc: "Site മൊത്തം report: ഏത് tool daily ഉപയോഗിക്കുന്നു, ഏത് dead ആയി, എവിടെ error, SMS/Drive/AI balance, കണക്ക് tally — എല്ലാം ഒറ്റ സ്ഥലത്ത് (admin only)", sub: "Open Website Analyzer", tone: "violet", group: "Website", order: 10, action: "route:/dashboard/settings/website-analyzer" } }),
  f({ id: "72", permissionName: "Drive Storage Pool", group: "Settings & Admin", icon: "hard-drive",
    description: "Drive Storage Pool inside Settings → Connections: connect 2-4 centre Google Drive accounts and Print Station uploads automatically go to the account with the most free space (Auto Split). Admin-only by default — the Connections page itself also requires an admin login, whatever this toggle says.",
    defaults: OFF,
    routes: ["/dashboard/settings/connections"] }),
  f({ id: "73", permissionName: "Data Safety / Backup", group: "Settings & Admin", icon: "shield-check",
    description: "Data Safety full page: database usage meter (500 MB free limit), record counts, weekly automatic backup to Google Drive (last 8 kept), manual backup + download, account-safety checklist and restore guide. Admin-only by default — tick a role here only if that role should also see/download backups. No one-click restore exists.",
    defaults: OFF,
    routes: ["/data-safety"],
    settingsCard: { key: "data-safety", title: "Data Safety / Backup", desc: "Data-യുടെ copy ആഴ്ചയിൽ ഒരിക്കൽ Drive-ലേക്ക് automatic backup, database സ്ഥലം എത്ര ബാക്കി എന്ന meter, backup download", sub: "Open Data Safety", tone: "emerald", group: "Accounts", order: 1, action: "route:/data-safety" } }),
  f({ id: "74", permissionName: "SMS Notifications", group: "Tools", icon: "message-square-text",
    description: "SMS Notifications tool + Settings section: all staff roles by default (Irfan 2027-01-01 — staff must reach SMS + wallet recharge when he is not in office; admin can untick a role here). Staff send selected SMS only (work/document ready, bulk announcements, optional credit reminder) via Fast2SMS — never an SMS for every bill — and can see wallet balance + use the UPI recharge helper. Admin-only on the server whatever this toggle says: Fast2SMS API key, master ON/OFF, DLT Sender/Entity/Template IDs, monthly cap, rate. Ships OFF: nothing sends until admin saves key + DLT details and switches master ON. Cost preview + monthly cap guard every send.",
    defaults: ON,
    tool: { id: "sms-notifications", name: "SMS Notifications", url: "/sms-notifications", bgColor: "from-sky-500 to-blue-700", cardDescription: "Customer-ന് SMS: ജോലി ready, അറിയിപ്പുകൾ (bill-ന് അല്ല)", addedOn: "2027-01-01" },
    settingsCard: { key: "sms-notifications", title: "SMS Notifications", desc: "Wallet balance + UPI recharge (staff-നും), templates; key/master/DLT/cap admin മാത്രം", sub: "Open SMS settings", tone: "sky", group: "Services & Print", order: 3, action: "route:/dashboard/settings/sms" },
    routes: ["/dashboard/settings/sms"] }),
  /* Free-API / public-data features (2027-01-01, ids 79-91):
   * 79 = admin settings card; 80-91 = one Feature Permissions entry
   * per feature (Irfan's rule). Homepage cards themselves are public
   * and never gated — these toggles control staff-side visibility of
   * the staff widgets and who may open the settings page; the actual
   * customer on/off lives in Settings → Free-API Features. */
  f({ id: "79", permissionName: "Free-API Features Settings", group: "Settings & Admin", icon: "globe",
    description: "Free-API Features settings: per-feature on/off for PSC, deadlines, weather warning, fuel/LPG, train/PNR, lottery (default OFF), IFSC/RTO, bank holidays, mandi prices, Portal Health, UIDAI alerts and Deadline Radar, plus admin deadline/fuel/lottery/UIDAI entries. Admin-only by default.",
    defaults: OFF,
    routes: ["/dashboard/settings/free-api"],
    settingsCard: { key: "free-api", title: "Free-API Features — PSC · Deadlines · Fuel · Train", desc: "Homepage / Dashboard free-data cards ON/OFF (Lottery default OFF) + deadline, fuel, lottery, UIDAI entries", sub: "Open Free-API settings", tone: "teal", group: "Website", order: 9, action: "route:/dashboard/settings/free-api" } }),
  f({ id: "80", permissionName: "PSC Notifications Card", group: "Extra Features", icon: "landmark",
    description: "Homepage PSC gazette card (keralapsc.gov.in live list). Public card; admin on/off in Free-API settings.", defaults: OFF }),
  f({ id: "81", permissionName: "Deadline Calendar", group: "Extra Features", icon: "calendar-clock",
    description: "Homepage deadline calendar with countdown + category filters (admin-managed dates, auto-hide after last date).", defaults: OFF }),
  f({ id: "82", permissionName: "Weather Warning Banner", group: "Extra Features", icon: "cloud-rain-wind",
    description: "Homepage severe-weather banner for Pookiparamb (Open-Meteo); hides when no warning.", defaults: OFF }),
  f({ id: "83", permissionName: "Fuel & LPG Prices Card", group: "Extra Features", icon: "fuel",
    description: "Homepage petrol/diesel/LPG card (admin-entered dated price, auto-hides after 2 days).", defaults: OFF }),
  f({ id: "84", permissionName: "Train / PNR Check Card", group: "Extra Features", icon: "train-front",
    description: "Homepage train/PNR check opening the official Indian Railways enquiry. PNRs are never stored.", defaults: OFF }),
  f({ id: "85", permissionName: "Kerala Lottery Check Card", group: "Extra Features", icon: "ticket",
    description: "Homepage Kerala Lottery first-prize check with Gazette disclaimer. Default OFF in Free-API settings.", defaults: OFF }),
  f({ id: "86", permissionName: "IFSC / RTO Lookup Card", group: "Extra Features", icon: "banknote",
    description: "Homepage IFSC lookup (Razorpay free API) and Kerala RTO code lookup.", defaults: OFF }),
  f({ id: "87", permissionName: "Bank Holidays Card", group: "Extra Features", icon: "calendar-days",
    description: "Homepage upcoming Kerala bank/public holidays from the Gazette holiday feeds.", defaults: OFF }),
  f({ id: "88", permissionName: "Mandi Prices Card", group: "Extra Features", icon: "sprout",
    description: "Homepage Malappuram mandi prices (data.gov.in Agmarknet; needs AGMARKNET_API_KEY, card hidden until set).", defaults: OFF }),
  f({ id: "89", permissionName: "Portal Health Monitor", group: "Extra Features", icon: "heart-pulse",
    description: "Staff dashboard govt-portal up/down monitor (server ping, 5-min cache).", defaults: ON }),
  f({ id: "90", permissionName: "UIDAI SOP Alerts", group: "Extra Features", icon: "bell",
    description: "Staff dashboard UIDAI SOP/circular alerts (admin-entered, auto-hide after 60 days).", defaults: ON }),
  f({ id: "91", permissionName: "Deadline Radar", group: "Extra Features", icon: "calendar-clock",
    description: "Staff dashboard deadlines due within 7 days, from the Deadline Calendar entries.", defaults: ON }),
];

/** Sidebar menu derived from the registry, in sidebar order. */
export const sidebarFeatures = (registry: SiteFeature[] = FEATURE_REGISTRY) =>
  registry
    .filter((item) => item.sidebar)
    .sort((a, b) => (a.sidebar!.order - b.sidebar!.order));

/** Tools-page cards derived from the registry, in card order. */
export const toolFeatures = (registry: SiteFeature[] = FEATURE_REGISTRY) =>
  registry.filter((item) => item.tool);

/** Every AI-using part, derived from the registry — one Settings →
 *  Connections row each, automatically for future AI features. */
export const aiConnectionFeatures = (registry: SiteFeature[] = FEATURE_REGISTRY) =>
  registry.flatMap((item) =>
    (item.aiConnections ?? []).map((ai) => ({ ...ai, featureName: item.permissionName, icon: item.icon })),
  );

/** Settings overview cards derived from the registry, in card order:
 *  group display order first, then the per-group card order
 *  (final rearrangement 2027-01-01 — orders are per-group 1..n). */
export const SETTINGS_CARD_GROUP_ORDER = ["Website", "Staff & Access", "Services & Print", "Accounts"];
export const settingsCardFeatures = (registry: SiteFeature[] = FEATURE_REGISTRY) =>
  registry
    .filter((item) => item.settingsCard)
    .sort((a, b) =>
      (SETTINGS_CARD_GROUP_ORDER.indexOf(a.settingsCard!.group) -
        SETTINGS_CARD_GROUP_ORDER.indexOf(b.settingsCard!.group)) ||
      (a.settingsCard!.order - b.settingsCard!.order));
