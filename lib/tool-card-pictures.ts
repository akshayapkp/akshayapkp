/* Tool-card pictures — ONE central mapping for the Tools page
 * (/dashboard/tools-hub), added 2026-12-31 at Irfan's request:
 * every tool card shows its own original AI-generated picture so
 * staff recognise and pick a tool instantly by its picture.
 *
 * The artwork is our own original generation (soft 3D clay style,
 * no text/logos inside the pictures), stored as small WebP files
 * in public/tool-pictures/ (576x640 portrait, hero subject centred
 * so a square centre-crop also reads instantly, each well under
 * 80 KB). The tool name is NOT baked into the artwork — the card
 * overlays the exact name as poster lettering, so spelling is
 * always right and future tools get it automatically.
 *
 * FUTURE TOOLS: register the tool in lib/site-features.ts as usual,
 * drop its picture into public/tool-pictures/, and add ONE line
 * below keyed by the tool's url. A tool (or a staff-added external
 * link) with no entry here simply keeps the existing icon/gradient
 * card look — nothing breaks.
 *
 * The last six entries are for the reference-tools round
 * (PDF Tools, JPG Tool, PSC Photo, Couple Photo, Name Slip,
 * Break): their pictures are ready here, so when those tools are
 * registered with these urls their cards get pictures with zero
 * extra work. */

export const TOOL_CARD_PICTURES: Record<string, string> = {
  "/sslc-percentage": "/tool-pictures/sslc-percentage.webp",
  "/photo-studio": "/tool-pictures/photo-studio.webp",
  "/passport-size": "/tool-pictures/passport-size.webp",
  "/translator": "/tool-pictures/translator.webp",
  "/converter": "/tool-pictures/converter.webp",
  "/image-to-text": "/tool-pictures/image-to-text.webp",
  "/resume-builder": "/tool-pictures/resume-builder.webp",
  "/customer-forms-staff": "/tool-pictures/customer-forms.webp",
  "/affidavit-writer": "/tool-pictures/affidavit-writer.webp",
  "/application-writer": "/tool-pictures/application-writer.webp",
  "/aadhaar-enrollment": "/tool-pictures/aadhaar-enrollment.webp",
  "/portal-websites": "/tool-pictures/portal-websites.webp",
  "/aadhaar-name-check": "/tool-pictures/aadhaar-name-check.webp",
  "/pdf-editor": "/tool-pictures/pdf-editor.webp",
  "/document-auto-crop": "/tool-pictures/document-auto-crop.webp",
  "/status-center": "/tool-pictures/status-center.webp",
  "/dp-creator": "/tool-pictures/dp-creator.webp",
  "/ai-poster": "/tool-pictures/ai-poster.webp",
  "/pdf-signer": "/tool-pictures/pdf-signer.webp",
  "/customer-screen-share": "/tool-pictures/customer-screen-share.webp",
  // Reference-tools round (pictures ready ahead of registration):
  "/pdf-tools": "/tool-pictures/pdf-tools.webp",
  "/jpg-tool": "/tool-pictures/jpg-tool.webp",
  "/psc-photo": "/tool-pictures/psc-photo.webp",
  "/couple-photo": "/tool-pictures/couple-photo.webp",
  "/name-slip": "/tool-pictures/name-slip.webp",
  "/break": "/tool-pictures/break.webp",
  // Final round (2027-01-01):
  "/lamination": "/tool-pictures/lamination.webp",
  "/travel-desk-staff": "/tool-pictures/travel-desk.webp",
  "/tips-aadhaar-desk": "/tool-pictures/tips-aadhaar-desk.webp",
  "/sms-notifications": "/tool-pictures/sms-notifications.webp",
};

/** Picture for a tool card, or undefined for the icon/gradient fallback. */
export function toolPictureFor(url: string): string | undefined {
  return TOOL_CARD_PICTURES[String(url || "")];
}
