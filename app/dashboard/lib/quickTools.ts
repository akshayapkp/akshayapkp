/* Quick Launch tools — shared catalogue + saved-layout loading.
   Moved verbatim from app/dashboard/page.tsx (2026-12-29) when the
   Quick Launch panel moved from the dashboard home to its own
   Tools page (/dashboard/tools-hub). The storage key, defaults,
   order, destinations and saved-layout migration are unchanged, so
   a staff member's existing custom order carries over as-is. */

export const TOOLS_HUB_PATH = "/dashboard/tools-hub";

export interface QuickLinkItem {
  id: number | string;
  name: string;
  url: string;
  bgColor: string;
  isInternal: boolean;
  /** ISO date (YYYY-MM-DD) the tool/feature was added. Drives the "NEW" ribbon for ~21 days. */
  addedOn?: string;
}

/** A tool keeps its "NEW" ribbon for 21 days after its addedOn date. */
export const isRecentlyAdded = (addedOn?: string) => {
  if (!addedOn) return false;
  const added = new Date(addedOn).getTime();
  if (!Number.isFinite(added)) return false;
  const days = (Date.now() - added) / (1000 * 60 * 60 * 24);
  return days >= 0 && days <= 21;
};

/* One short English description line per tool, shown on the Tools page. */
const TOOL_DESCRIPTIONS: Record<string, string> = {
  "/sslc-percentage": "Calculate SSLC marks percentage instantly",
  "/photo-studio": "Crop, resize and prepare photos & signatures",
  "/passport-size": "Make passport-size photo sheets for print",
  "/translator": "Translate text between Malayalam and English",
  "/converter": "Convert land area and other units",
  "/image-to-text": "Extract text from images and PDFs",
  "/resume-builder": "Create a one-page A4 resume in minutes",
  "/customer-forms-staff": "Send one-time form links to customers",
  "/affidavit-writer": "Prepare affidavits and official forms",
  "/application-writer": "Write applications in the correct format",
  "/aadhaar-enrollment": "Aadhaar enrolment and update help",
  "/portal-websites": "All government portals & documents needed",
  "/aadhaar-name-check": "Check Aadhaar name-change details",
  "/pdf-editor": "Edit PDF text and pages in the browser",
  "/document-auto-crop": "Auto-crop scanned documents neatly",
  "/status-center": "Check application and certificate status",
  "/dp-creator": "Make the centre WhatsApp/Facebook DP",
  "/ai-poster": "AI Malayalam poster in minutes",
  "/pdf-signer": "Place photo & signature on PDF pages",
};

export function toolDescriptionFor(tool: QuickLinkItem): string {
  return (
    TOOL_DESCRIPTIONS[String(tool.url || "")] ||
    (tool.isInternal ? "Internal staff tool" : "External link")
  );
}

const STATUS_QUICK_LINK: QuickLinkItem = {
  id: 12,
  name: "Status",
  url: "/status-center",
  bgColor: "from-blue-600 to-cyan-600",
  isInternal: true,
};

export const DEFAULT_QUICK_LINKS: QuickLinkItem[] = [
  {
    id: 1,
    name: "SSLC Percentage",
    url: "/sslc-percentage",
    bgColor: "from-purple-500 to-purple-600",
    isInternal: true,
  },
  {
    id: "photo-studio",
    name: "Photo Studio",
    url: "/photo-studio",
    bgColor: "from-blue-600 to-teal-600",
    isInternal: true,
  },
  {
    id: 7,
    name: "Passport Size",
    url: "/passport-size",
    bgColor: "from-rose-500 to-pink-600",
    isInternal: true,
  },
  {
    id: 8,
    name: "Translator",
    url: "/translator",
    bgColor: "from-blue-600 to-cyan-600",
    isInternal: true,
  },
  {
    id: 9,
    name: "Converter Tool",
    url: "/converter",
    bgColor: "from-emerald-500 to-green-700",
    isInternal: true,
  },
  {
    id: 10,
    name: "Image To Text",
    url: "/image-to-text",
    bgColor: "from-orange-500 to-red-600",
    isInternal: true,
  },
  {
    id: 11,
    name: "Resume Builder",
    url: "/resume-builder",
    bgColor: "from-cyan-500 to-blue-600",
    isInternal: true,
  },
  {
    id: "customer-forms",
    name: "Customer Forms",
    url: "/customer-forms-staff",
    bgColor: "from-violet-600 to-fuchsia-600",
    isInternal: true,
  },
  {
    id: "affidavit-form-writer",
    name: "Affidavit & Form Writer",
    url: "/affidavit-writer",
    bgColor: "from-sky-600 to-blue-700",
    isInternal: true,
  },
  {
    id: "application-writer",
    name: "Application Writer",
    url: "/application-writer",
    bgColor: "from-sky-500 to-violet-600",
    isInternal: true,
  },
  {
    id: "aadhaar-enrollment",
    name: "Aadhaar Enrollment",
    url: "/aadhaar-enrollment",
    bgColor: "from-orange-500 to-red-600",
    isInternal: true,
  },
  {
    id: "portal-websites",
    name: "Portal Websites",
    url: "/portal-websites",
    bgColor: "from-violet-600 to-fuchsia-600",
    isInternal: true,
    addedOn: "2026-12-28",
  },
  {
    id: "aadhaar-name-change-check",
    name: "Aadhaar Name Check",
    url: "/aadhaar-name-check",
    bgColor: "from-blue-600 to-violet-700",
    isInternal: true,
    addedOn: "2026-11-25",
  },
  {
    id: "pdf-editor",
    name: "PDF Editor",
    url: "/pdf-editor",
    bgColor: "from-violet-600 to-fuchsia-600",
    isInternal: true,
  },
  {
    id: "document-auto-crop",
    name: "Document Auto Crop",
    url: "/document-auto-crop",
    bgColor: "from-indigo-600 to-fuchsia-600",
    isInternal: true,
  },
  // Status keeps its existing position (16th); DP Creator (added
  // 2026-12-29) joins as the 17th tool. Saved layouts merge both
  // in via the newly-added-tools path below, with no dupes/loss.
  STATUS_QUICK_LINK,
  {
    id: "dp-creator",
    name: "DP Creator",
    url: "/dp-creator",
    bgColor: "from-fuchsia-600 to-pink-600",
    isInternal: true,
    addedOn: "2026-12-29",
  },
  // AI Poster (added 2026-12-29) joins as the 18th tool; saved
  // layouts merge it in via the newly-added-tools path below.
  {
    id: "ai-poster",
    name: "AI Poster",
    url: "/ai-poster",
    bgColor: "from-amber-500 to-rose-600",
    isInternal: true,
    addedOn: "2026-12-29",
  },
  // PDF Signer (added 2026-12-29) joins as the 19th tool; saved
  // layouts merge it in via the newly-added-tools path below.
  {
    id: "pdf-signer",
    name: "PDF Signer",
    url: "/pdf-signer",
    bgColor: "from-teal-500 to-emerald-600",
    isInternal: true,
    addedOn: "2026-12-29",
  },
];

/**
 * Load the Quick Launch list exactly as the dashboard home did:
 * saved order from `dashboard_quick_links_order` (with the full
 * legacy migration), new tools merged in, Status appended when
 * missing, and staff-added external links from `hub_quick_links`.
 */
export function loadQuickTools(): QuickLinkItem[] {
  const quickLinks = DEFAULT_QUICK_LINKS;
  const savedQuickLinksOrder = localStorage.getItem("dashboard_quick_links_order");
  let baseTools: QuickLinkItem[] = quickLinks;
  if (savedQuickLinksOrder) {
    try {
      const parsedOrder = JSON.parse(savedQuickLinksOrder);
      if (Array.isArray(parsedOrder) && parsedOrder.length > 0) {
        // Preserve the user's saved order, but merge in any tools added
        // in a newer version so new dashboard cards never disappear.
        // Migrate older saved layouts: Crop & Resize + PSC Creator now open one Photo Studio.
        const normalizedOrder: any[] = [];
        let photoStudioAdded = false;
        // Every tool is now a standalone full-page route; rewrite
        // old saved popup/modal ids so staff layouts keep working.
        const FULL_PAGE_ROUTES: Record<string, string> = {
          "sslc-modal": "/sslc-percentage",
          "photo-studio-modal": "/photo-studio",
          "calculator-modal": "/calculator",
          "cash-counter-modal": "/cash-counter",
          "passport-size-modal": "/passport-size",
          "translator-modal": "/translator",
          "pdf-toolkit-modal": "/pdf-editor",
          "/pdf-tool": "/pdf-editor",
          "/tools/pdf-toolkit": "/pdf-editor",
          "converter-modal": "/converter",
          "image-to-text-modal": "/image-to-text",
          "resume-builder-modal": "/resume-builder",
          "income-affidavit-modal": "/customer-forms-staff",
          "/income-affidavit": "/customer-forms-staff",
          "/income-update": "/customer-forms-staff",
          "customer-forms-modal": "/customer-forms-staff",
          "service-document-generator-modal": "/portal-websites",
          "/service-document-generator": "/portal-websites",
          "aadhaar-name-check-modal": "/aadhaar-name-check",
          "status-center": "/status-center",
          "/tools/photo-studio": "/photo-studio",
          "/tools/passport-size": "/passport-size",
          "/tools/translator": "/translator",
          "/tools/image-to-text": "/image-to-text",
          "/tools/service-document-generator": "/portal-websites",
          "/tools/aadhaar-name-change": "/aadhaar-name-check",
          "/tools/aadhaar-gazette": "/aadhaar-enrollment",
          "aadhaar-gazette-modal": "/aadhaar-enrollment",
          "/dashboard/pdf-editor": "/pdf-editor",
          "/dashboard/resume-builder": "/resume-builder",
        };
        const seenUrls = new Set<string>();
        for (const item of parsedOrder) {
          const legacyUrl = String(item?.url || "");
          const legacyName = String(item?.name || "").toLowerCase();
          const isRemovedQuickTool =
            item?.isInternal !== false &&
            (
              legacyUrl === "calculator-modal" ||
              legacyUrl === "cash-counter-modal" ||
              legacyUrl === "/document-creator" ||
              legacyUrl === "document-creator" ||
              legacyName === "calculator" ||
              legacyName === "cash counter" ||
              legacyName === "document creator"
            );
          if (isRemovedQuickTool) continue;
          const isLegacyPhotoTool =
            legacyUrl === "crop-resize-modal" ||
            legacyUrl === "psc-modal" ||
            legacyName === "crop & resize" ||
            legacyName === "psc creator";
          if (isLegacyPhotoTool) {
            if (!photoStudioAdded && !seenUrls.has("/photo-studio")) {
              normalizedOrder.push({
                id: "photo-studio",
                name: "Photo Studio",
                url: "/photo-studio",
                bgColor: "from-blue-600 to-teal-600",
                isInternal: true,
              });
              seenUrls.add("/photo-studio");
              photoStudioAdded = true;
            }
            continue;
          }
          // Saved-layout migration: every tool is a full-page route now.
          // Retired tiles repoint to their replacements (PDF Tool ->
          // PDF Editor, Income Affidavit/Update + old Customer Forms
          // modal -> Customer Forms, Aadhaar Gazette -> Enrollment),
          // and duplicates created by repointing are dropped.
          const pushMigrated = (name: string, url: string) => {
            if (seenUrls.has(url)) return;
            seenUrls.add(url);
            normalizedOrder.push({ ...item, name, url, isInternal: true });
          };
          if (legacyUrl === "customer-forms-modal" || legacyUrl === "/dashboard/customer-forms" || legacyName === "customer forms") {
            pushMigrated("Customer Forms", "/customer-forms-staff"); continue;
          }
          if (legacyUrl === "income-affidavit-modal" || legacyUrl === "/income-affidavit" || legacyUrl === "/income-update" || legacyName === "income affidavit" || legacyName === "income update") {
            pushMigrated("Customer Forms", "/customer-forms-staff"); continue;
          }
          if (legacyUrl === "pdf-toolkit-modal" || legacyUrl === "/pdf-tool" || legacyUrl === "/tools/pdf-toolkit" || legacyUrl === "/dashboard/pdf-editor" || legacyUrl === "/pdf-editor" || legacyName === "pdf tool" || legacyName === "pdf editor") {
            pushMigrated("PDF Editor", "/pdf-editor"); continue;
          }
          if (legacyUrl === "aadhaar-gazette-modal" || legacyUrl === "/tools/aadhaar-gazette" || legacyUrl === "/aadhaar-enrollment" || legacyName === "aadhaar gazette" || legacyName === "aadhaar enrollment") {
            pushMigrated("Aadhaar Enrollment", "/aadhaar-enrollment"); continue;
          }
          if (legacyUrl === "/dashboard/affidavit-writer" || legacyUrl === "/affidavit-writer" || legacyName === "affidavit & form writer") {
            pushMigrated("Affidavit & Form Writer", "/affidavit-writer"); continue;
          }
          if (legacyUrl === "service-document-generator-modal" || legacyUrl === "/service-document-generator" || legacyUrl === "/tools/service-document-generator" || legacyUrl === "/portal-websites" || legacyName === "service document generator" || legacyName === "portal websites") {
            pushMigrated("Portal Websites", "/portal-websites"); continue;
          }
          if (legacyUrl === "/application-writer" || legacyName === "application writer") {
            pushMigrated("Application Writer", "/application-writer"); continue;
          }
          if (legacyUrl === "resume-builder-modal" || legacyUrl === "/dashboard/resume-builder" || legacyName === "resume builder") {
            pushMigrated("Resume Builder", "/resume-builder"); continue;
          }
          const legacyNameRoutes: Record<string, string> = {
            "sslc percentage": "/sslc-percentage",
            "percentage calculator": "/sslc-percentage",
            "photo studio": "/photo-studio",
            "passport size": "/passport-size",
            "translator": "/translator",
            "converter tool": "/converter",
            "image to text": "/image-to-text",
            "service document generator": "/portal-websites",
            "aadhaar name check": "/aadhaar-name-check",
            "status": "/status-center",
          };
          const migratedUrl = FULL_PAGE_ROUTES[legacyUrl] || (item?.isInternal !== false ? legacyNameRoutes[legacyName] : undefined);
          const nextItem = migratedUrl ? { ...item, url: migratedUrl, isInternal: true } : item;
          const nextUrl = String(nextItem?.url || "");
          if (nextUrl.startsWith("/") && seenUrls.has(nextUrl)) continue;
          if (nextUrl) seenUrls.add(nextUrl);
          normalizedOrder.push(nextItem);
        }
        const savedKeys = new Set(
          normalizedOrder.map((item: any) => String(item?.url || item?.id || ""))
        );
        const savedIds = new Set(normalizedOrder.map((item: any) => String(item?.id || "")));
        const newlyAddedTools = quickLinks.filter(
          (item: any) => !savedKeys.has(String(item?.url || "")) && !savedIds.has(String(item?.id || ""))
        );
        baseTools = [...normalizedOrder, ...newlyAddedTools];
      }
    } catch (e) {}
  }

  // Keep the Status Center card available even when an older
  // saved dashboard layout does not contain it yet.
  if (!baseTools.some((item: any) => String(item?.url || "") === "/status-center")) {
    baseTools = [...baseTools, STATUS_QUICK_LINK];
  }

  const customHubLinks = localStorage.getItem("hub_quick_links");
  if (customHubLinks) {
    try {
      const parsedCustom = JSON.parse(customHubLinks);
      const formattedCustom = parsedCustom.map((item: any) => ({
        id: item.id || Date.now() + Math.random(),
        name: item.name || "External Tool",
        url: item.url || "#",
        bgColor: "from-indigo-500 to-violet-600",
        isInternal: false,
      }));
      return [...baseTools, ...formattedCustom];
    } catch (e) {
      return baseTools;
    }
  }
  return baseTools;
}

/** Save the customized order under the same key the dashboard used. */
export function saveQuickToolsOrder(tools: QuickLinkItem[]) {
  localStorage.setItem("dashboard_quick_links_order", JSON.stringify(tools));
}
