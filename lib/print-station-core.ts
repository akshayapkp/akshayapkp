/* Print Station — pure shared core (no DOM), used by the customer portal,
   the upload API and dummy tests so preview, price and stored options agree.

   Pricing rules (settings-driven, nothing invented):
   - ID Card Copy sheet: pricing.blackWhite / pricing.colour per sheet
     (defaults ₹5 / ₹15 already in settings).
   - A4 page: pricing.a4BlackWhite / pricing.a4Colour when the admin has
     set them; otherwise the A4 service price for both (today's behaviour).
   - PVC: service price × quantity (1 or 2 cards).
   - Passport: service price × pack/4 (existing 4/8 pack rule).
   - Mini: service price × sheets (unchanged). */

export const PRINT_DPI = 300;
export const MM_TO_PX = PRINT_DPI / 25.4;
export const A4_W_MM = 210;
export const A4_H_MM = 297;
export const A4_W_PX = Math.round(A4_W_MM * MM_TO_PX); // 2480
export const A4_H_PX = Math.round(A4_H_MM * MM_TO_PX); // 3508

export const CANONICAL_CUSTOMER_URL =
  "https://akshayapkp.vercel.app/print-station/customer";

/** QR/poster target: only a configured https URL is trusted; localhost,
 *  preview origins and relative paths fall back to the canonical URL so a
 *  printed poster never points at a preview deployment. */
export function canonicalCustomerUrl(configured?: string | null): string {
  const raw = String(configured || "").trim();
  if (!raw) return CANONICAL_CUSTOMER_URL;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:") return CANONICAL_CUSTOMER_URL;
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
      host.includes("-git-") ||
      host.includes("-preview")
    ) {
      return CANONICAL_CUSTOMER_URL;
    }
    if (!url.pathname.startsWith("/print-station/customer")) {
      url.pathname = "/print-station/customer";
    }
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return CANONICAL_CUSTOMER_URL;
  }
}

/* ------------------------------------------------------------------ */
/* ID Card Copy sheet geometry (exact cm sizes from the reference)     */
/* ------------------------------------------------------------------ */

export type IdLayout = "side-by-side" | "one-below";
export type IdSize = "real" | "big" | "biggest";

export const ID_CARD_SIZES_CM: Record<
  string,
  { wCm: number; hCm: number; label: string }
> = {
  "side-by-side:real": { wCm: 8.6, hCm: 5.4, label: "8.6 × 5.4 cm" },
  "side-by-side:big": { wCm: 9.6, hCm: 6.1, label: "9.6 × 6.1 cm" },
  "one-below:real": { wCm: 8.6, hCm: 5.4, label: "8.6 × 5.4 cm" },
  "one-below:big": { wCm: 12.8, hCm: 8.1, label: "12.8 × 8.1 cm" },
  "one-below:biggest": { wCm: 19.8, hCm: 12.5, label: "19.8 × 12.5 cm" },
};

export function idCardSizeCm(layout: IdLayout, size: IdSize) {
  // Biggest only exists in One below; side-by-side falls back to Big.
  const key = `${layout}:${layout === "side-by-side" && size === "biggest" ? "big" : size}`;
  return ID_CARD_SIZES_CM[key] || ID_CARD_SIZES_CM["side-by-side:big"];
}

export type Slot = {
  side: "front" | "back";
  x: number;
  y: number;
  w: number;
  h: number;
};

/** Slot rectangles on a portrait A4 sheet, in the given unit scale
 *  (pxPerMm = MM_TO_PX for 300dpi composition, or sheetWidthPx/210 for
 *  the on-screen preview — same geometry either way). */
export function idSheetSlots(
  layout: IdLayout,
  size: IdSize,
  hasBack: boolean,
  pxPerMm: number = MM_TO_PX,
): Slot[] {
  const { wCm, hCm } = idCardSizeCm(layout, size);
  const w = wCm * 10 * pxPerMm;
  const h = hCm * 10 * pxPerMm;
  const sheetW = A4_W_MM * pxPerMm;
  const topMargin = 12 * pxPerMm;
  if (!hasBack) {
    // Front only: single card centred horizontally near the top. In
    // side-by-side the demo centres it at the One-below Big width when
    // size is Big; keep the chosen size but never leave a half pair.
    const single =
      layout === "side-by-side" && size === "big"
        ? { w: 12.8 * 10 * pxPerMm, h: 8.1 * 10 * pxPerMm }
        : { w, h };
    return [
      {
        side: "front",
        x: (sheetW - single.w) / 2,
        y: topMargin,
        w: single.w,
        h: single.h,
      },
    ];
  }
  if (layout === "side-by-side") {
    const gap = Math.max(4 * pxPerMm, sheetW - 2 * w - 2 * 6 * pxPerMm);
    const totalW = 2 * w + gap;
    const x0 = (sheetW - totalW) / 2;
    return [
      { side: "front", x: x0, y: topMargin, w, h },
      { side: "back", x: x0 + w + gap, y: topMargin, w, h },
    ];
  }
  const gap = 6 * pxPerMm;
  const x = (sheetW - w) / 2;
  return [
    { side: "front", x, y: topMargin, w, h },
    { side: "back", x, y: topMargin + h + gap, w, h },
  ];
}

/* ------------------------------------------------------------------ */
/* Passport sheet geometry: 3.5×4.5cm photos on a 6×4in sheet         */
/* ------------------------------------------------------------------ */

export const PASSPORT_W_CM = 3.5;
export const PASSPORT_H_CM = 4.5;
export const PASSPORT_SHEET_W_MM = 152.4; // 6in
export const PASSPORT_SHEET_H_MM = 101.6; // 4in

export function passportSheetSlots(pack: number, pxPerMm: number = MM_TO_PX) {
  const count = Math.max(1, Math.min(8, Math.floor(pack) || 4));
  const cols = 4;
  const rows = 2;
  const w = PASSPORT_W_CM * 10 * pxPerMm;
  const h = PASSPORT_H_CM * 10 * pxPerMm;
  const sheetW = PASSPORT_SHEET_W_MM * pxPerMm;
  const sheetH = PASSPORT_SHEET_H_MM * pxPerMm;
  const gapX = (sheetW - cols * w) / (cols + 1);
  const gapY = (sheetH - rows * h) / (rows + 1);
  const slots: { x: number; y: number; w: number; h: number }[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    slots.push({
      x: gapX + col * (w + gapX),
      y: gapY + row * (h + gapY),
      w,
      h,
    });
  }
  return slots;
}

/* ------------------------------------------------------------------ */
/* A4 page selection                                                   */
/* ------------------------------------------------------------------ */

export type PageSelectionMode = "all" | "odd" | "even" | "custom";

/** Parse "1-3, 5, 8-10" into sorted unique page numbers within range. */
export function parsePageRange(text: string, totalPages: number): number[] {
  const out = new Set<number>();
  for (const part of String(text || "").split(",")) {
    const piece = part.trim();
    if (!piece) continue;
    const range = piece.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      for (let p = lo; p <= hi && p <= totalPages; p++) {
        if (p >= 1) out.add(p);
      }
    } else if (/^\d+$/.test(piece)) {
      const p = Number(piece);
      if (p >= 1 && p <= totalPages) out.add(p);
    }
  }
  return [...out].sort((a, b) => a - b);
}

export function selectPages(
  mode: PageSelectionMode,
  totalPages: number,
  customText = "",
): number[] {
  const all = Array.from({ length: Math.max(0, totalPages) }, (_, i) => i + 1);
  if (mode === "odd") return all.filter((p) => p % 2 === 1);
  if (mode === "even") return all.filter((p) => p % 2 === 0);
  if (mode === "custom") {
    const picked = parsePageRange(customText, totalPages);
    return picked.length ? picked : all;
  }
  return all;
}

/* ------------------------------------------------------------------ */
/* Pricing                                                             */
/* ------------------------------------------------------------------ */

export type PricingLike = {
  blackWhite?: number;
  colour?: number;
  a4BlackWhite?: number;
  a4Colour?: number;
  minimumCopies?: number;
  services?: { id: string; name?: string; price?: number }[];
};

const num = (v: unknown, fallback: number) => {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

export function servicePrice(pricing: PricingLike, serviceId: string): number {
  const found = (pricing.services || []).find((s) => s.id === serviceId);
  return num(found?.price, 0);
}

/** ID Card Copy: per-sheet B&W / Colour rate from settings. */
export function idSheetRate(
  pricing: PricingLike,
  colour: "bw" | "colour",
): number {
  return colour === "colour"
    ? num(pricing.colour, 15)
    : num(pricing.blackWhite, 5);
}

/** A4: per-page rate. Admin-set a4BlackWhite/a4Colour win; otherwise the
 *  A4 service price applies to both (no invented colour premium). */
export function a4PageRate(
  pricing: PricingLike,
  colour: "bw" | "colour",
): number {
  const base = servicePrice(pricing, "a4");
  return colour === "colour"
    ? num(pricing.a4Colour, base)
    : num(pricing.a4BlackWhite, base);
}

export function a4Amount(
  pricing: PricingLike,
  docs: { pages: number; copies: number; colour: "bw" | "colour" }[],
): number {
  return docs.reduce(
    (sum, d) =>
      sum +
      a4PageRate(pricing, d.colour) *
        Math.max(0, Math.floor(d.pages) || 0) *
        Math.max(1, Math.floor(d.copies) || 1),
    0,
  );
}

export function idCopyAmount(
  pricing: PricingLike,
  colour: "bw" | "colour",
  sheets: number,
): number {
  return idSheetRate(pricing, colour) * Math.max(1, Math.floor(sheets) || 1);
}

export function pvcAmount(pricing: PricingLike, quantity: number): number {
  return servicePrice(pricing, "pvc") * (quantity >= 2 ? 2 : 1);
}

export function passportAmount(pricing: PricingLike, pack: number): number {
  const p = pack === 8 ? 8 : 4;
  return (servicePrice(pricing, "passport") * p) / 4;
}

export function miniAmount(pricing: PricingLike, sheets: number): number {
  return servicePrice(pricing, "mini") * Math.max(1, Math.floor(sheets) || 1);
}

/* ------------------------------------------------------------------ */
/* Stored documentOptions — bounded, whitelisted, staff-readable       */
/* ------------------------------------------------------------------ */

const OPTION_KEYS = [
  "fileName",
  "cardSide",
  "pages",
  "pageSelection",
  "colour",
  "sides",
  "copies",
  "rotate",
  "filter",
  "fitToPage",
  "idLayout",
  "idSize",
  "idSizeCm",
  "composedSheet",
  "hasBack",
  "pvcQuantity",
  "pvcShape",
  "passportPack",
  "passportBackground",
  "sheetLayout",
  "sheets",
  "meta",
  "serviceId",
] as const;

export function sanitizeDocumentOptions(raw: unknown): Record<string, unknown> {
  const input =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const out: Record<string, unknown> = {};
  for (const key of OPTION_KEYS) {
    if (!(key in input)) continue;
    const value = input[key];
    if (key === "pages") {
      out.pages = Array.isArray(value)
        ? value
            .filter(
              (n) =>
                Number.isInteger(n) &&
                (n as number) > 0 &&
                (n as number) <= 10000,
            )
            .slice(0, 500)
        : [1];
    } else if (key === "meta") {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const meta = value as Record<string, unknown>;
        out.meta = {
          name: String(meta.name || "").slice(0, 80),
          date: String(meta.date || "").slice(0, 20),
          showNameDate: Boolean(meta.showNameDate),
        };
      }
    } else if (key === "sheetLayout") {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        const layout = value as Record<string, unknown>;
        out.sheetLayout = {
          fit: layout.fit === "fit" ? "fit" : "fill",
          sizeKey: String(layout.sizeKey || "1/8").slice(0, 10),
          emptyMode: layout.emptyMode === "repeat" ? "repeat" : "blank",
          sheets: Math.max(1, Math.min(200, Number(layout.sheets) || 1)),
        };
      }
    } else if (typeof value === "string") {
      out[key] = value.slice(0, 120);
    } else if (typeof value === "number" && Number.isFinite(value)) {
      out[key] = value;
    } else if (typeof value === "boolean") {
      out[key] = value;
    }
  }
  // Hard bound so a crafted payload cannot bloat the job row.
  if (JSON.stringify(out).length > 4000) {
    return { fileName: String(out.fileName || "").slice(0, 120) };
  }
  return out;
}

/** Human-readable option lines for Live Jobs. */
export function describeOptions(
  serviceIdOrName: string,
  options: Record<string, unknown> | null | undefined,
): string[] {
  const o = options || {};
  const lines: string[] = [];
  const colour =
    o.colour === "bw" ? "B&W" : o.colour === "colour" ? "Colour" : null;
  if (colour) lines.push(colour);
  if (o.idLayout) {
    lines.push(o.idLayout === "one-below" ? "One below" : "Side by side");
  }
  if (o.idSizeCm) lines.push(String(o.idSizeCm));
  else if (o.idSize) lines.push(`Size: ${o.idSize}`);
  if (o.composedSheet) lines.push("Print-ready A4 sheet");
  if (o.cardSide) lines.push(`Card ${o.cardSide}`);
  if (o.pvcQuantity) lines.push(`${o.pvcQuantity} card(s)`);
  if (o.pvcShape) lines.push(o.pvcShape === "upright" ? "Upright" : "Sideways");
  if (o.passportPack) lines.push(`Set of ${o.passportPack}`);
  if (o.passportBackground && o.passportBackground !== "original") {
    lines.push(`Background: ${o.passportBackground}`);
  }
  if (Array.isArray(o.pages) && o.pages.length) {
    lines.push(
      o.pageSelection && o.pageSelection !== "all"
        ? `Pages ${o.pages.join(", ")}`
        : `${o.pages.length} page(s)`,
    );
  }
  if (o.sides) lines.push(o.sides === "double" ? "2 sides" : "1 side");
  if (o.fitToPage !== undefined) {
    lines.push(o.fitToPage ? "Fit to page" : "Actual size");
  }
  if (o.sheetLayout && typeof o.sheetLayout === "object") {
    const layout = o.sheetLayout as Record<string, unknown>;
    lines.push(`Mini ${layout.sizeKey || ""} · ${layout.fit || ""}`.trim());
  }
  if (o.sheets) lines.push(`${o.sheets} sheet(s)`);
  void serviceIdOrName;
  return lines;
}

/* ------------------------------------------------------------------ */
/* Upload safety limits                                                */
/* ------------------------------------------------------------------ */

export const MAX_FILES_PER_ORDER = 20;
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 100 * 1024 * 1024;

export function validateCustomer(name: string, mobile: string): string | null {
  if (name.length > 80) return "Name is too long.";
  const digits = mobile.replace(/\D/g, "");
  if (mobile && (digits.length < 10 || digits.length > 15)) {
    return "Enter a valid mobile number.";
  }
  if (mobile.length > 20) return "Mobile number is too long.";
  return null;
}

/** Magic-byte sniff for the accepted types; returns the detected kind or
 *  null. Word .doc/.docx are OLE/ZIP containers. */
export function sniffFileKind(bytes: Uint8Array): string | null {
  const head = bytes.subarray(0, 12);
  const starts = (...sig: number[]) => sig.every((b, i) => head[i] === b);
  if (starts(0x25, 0x50, 0x44, 0x46)) return "pdf"; // %PDF
  if (starts(0xff, 0xd8, 0xff)) return "jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47)) return "png";
  if (
    starts(0x52, 0x49, 0x46, 0x46) &&
    head[8] === 0x57 &&
    head[9] === 0x45 &&
    head[10] === 0x42 &&
    head[11] === 0x50
  ) {
    return "webp";
  }
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) return "doc"; // OLE
  if (starts(0x50, 0x4b, 0x03, 0x04)) return "docx"; // ZIP
  return null;
}

export function mimeMatchesKind(mime: string, kind: string | null): boolean {
  if (!kind) return false;
  const map: Record<string, string[]> = {
    pdf: ["application/pdf"],
    jpeg: ["image/jpeg"],
    png: ["image/png"],
    webp: ["image/webp"],
    doc: ["application/msword"],
    docx: [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ],
  };
  return (map[kind] || []).includes(mime);
}
