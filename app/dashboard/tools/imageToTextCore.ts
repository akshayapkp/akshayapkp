/* Image To Text (OCR) pure helpers (unit-testable).
   The OCR engine (tesseract.js worker + core) and the English /
   Malayalam language data are downloaded from a CDN on first use
   and cached by the browser afterwards. Self-hosting was checked
   2026-12-29: node_modules/tesseract.js-core alone is ~44 MB of
   wasm variants and the eng/mal traineddata files are not in the
   repo at all, so bundling them would bloat every deploy for a
   one-time download — instead we warn before first use and fail
   friendly with a retry when the CDN is unreachable. */

export const OCR_FIRST_USE_NOTE =
  "First use downloads the OCR engine and English + Malayalam language data once (a few MB) — " +
  "keep the internet on. After that it is saved in this browser and works faster. " +
  "Your image/PDF itself is read on this computer only.";

export type FriendlyOcrError = { title: string; message: string };

/** Map any OCR/PDF failure to a friendly message. Never returns
    raw error text or JSON for the UI. */
export function friendlyOcrError(error: unknown): FriendlyOcrError {
  const raw =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown })?.message === "string"
        ? String((error as { message: string }).message)
        : String(error ?? "");
  const m = raw.toLowerCase();
  if (
    m.includes("failed to fetch") ||
    m.includes("network") ||
    m.includes("load") && (m.includes("worker") || m.includes("script") || m.includes("wasm") || m.includes("traineddata") || m.includes("language")) ||
    m.includes("traineddata") ||
    m.includes("cdn") ||
    m.includes("importscripts")
  ) {
    return {
      title: "OCR could not start — download failed",
      message:
        "The OCR engine/language data could not be downloaded. Check the internet connection and press Retry. " +
        "(ഇന്റർനെറ്റ് പരിശോധിച്ച് വീണ്ടും ശ്രമിക്കുക.)",
    };
  }
  if (m.includes("pdf") || m.includes("invalid") && m.includes("document")) {
    return {
      title: "This PDF could not be read",
      message: "The file may be damaged or password-protected. Try another PDF, or upload a photo/screenshot of the page.",
    };
  }
  return {
    title: "Text could not be extracted",
    message: "Something went wrong while reading this file. Please press Retry, or try a clearer image/PDF.",
  };
}
