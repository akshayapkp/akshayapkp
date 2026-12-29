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

/** A4 image sheet geometry (Document Auto Crop form): a landscape photo
 *  gets a landscape A4 sheet, portrait/square a portrait sheet; the
 *  straightened image is fitted inside a small print margin, centred,
 *  never squashed. Returns sheet + placement in 300dpi px. */
export function a4ImageSheetGeometry(
  imgW: number,
  imgH: number,
  marginMm = 5,
  fitToPage = true,
) {
  const landscape = imgW > imgH;
  const sheetW = landscape ? A4_H_PX : A4_W_PX;
  const sheetH = landscape ? A4_W_PX : A4_H_PX;
  const margin = Math.round(marginMm * MM_TO_PX);
  const innerW = sheetW - margin * 2;
  const innerH = sheetH - margin * 2;
  let scale = Math.min(innerW / Math.max(1, imgW), innerH / Math.max(1, imgH));
  if (!fitToPage) scale = Math.min(1, scale);
  const w = Math.round(imgW * scale);
  const h = Math.round(imgH * scale);
  return {
    orientation: landscape ? ("landscape" as const) : ("portrait" as const),
    sheetW,
    sheetH,
    x: Math.round((sheetW - w) / 2),
    y: Math.round((sheetH - h) / 2),
    w,
    h,
  };
}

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
/* Passport sheet geometry — EXACTLY the staff Passport Size tool     */
/* (PassportPhotoEnhancements defaults): photo 31×41mm ("Existing */
/* Size"), sheet margin 3mm, spacing 2mm, placement top-left, 6×4in   */
/* landscape, filled column-first (1 above 2, then 3 above 4).        */
/* Pack 4 therefore occupies only the left half (2 cols × 2 rows,     */
/* ending at x=67mm of 152.4mm) and the right half stays blank for    */
/* the next print; pack 8 fills 4 cols × 2 rows. The staff tool's     */
/* print/download sheet is that landscape layout rotated clockwise    */
/* to portrait (101.6×152.4mm) — the composed Drive file mirrors it.  */
/* ------------------------------------------------------------------ */

export const PASSPORT_W_MM = 31;
export const PASSPORT_H_MM = 41;
export const PASSPORT_W_CM = PASSPORT_W_MM / 10;
export const PASSPORT_H_CM = PASSPORT_H_MM / 10;
export const PASSPORT_SHEET_W_MM = 152.4; // 6in
export const PASSPORT_SHEET_H_MM = 101.6; // 4in
export const PASSPORT_SHEET_MARGIN_MM = 3;
export const PASSPORT_SHEET_SPACING_MM = 2;

export function passportSheetSlots(pack: number, pxPerMm: number = MM_TO_PX) {
  const count = pack === 8 ? 8 : 4;
  const rows = 2;
  const cols = count / rows;
  const slots: { x: number; y: number; w: number; h: number }[] = [];
  for (let i = 0; i < count; i++) {
    const col = Math.floor(i / rows); // column-first, like the staff tool
    const row = i % rows;
    slots.push({
      x: (PASSPORT_SHEET_MARGIN_MM + col * (PASSPORT_W_MM + PASSPORT_SHEET_SPACING_MM)) * pxPerMm,
      y: (PASSPORT_SHEET_MARGIN_MM + row * (PASSPORT_H_MM + PASSPORT_SHEET_SPACING_MM)) * pxPerMm,
      w: PASSPORT_W_MM * pxPerMm,
      h: PASSPORT_H_MM * pxPerMm,
    });
  }
  void cols;
  return slots;
}

/* ------------------------------------------------------------------ */
/* Mini Print / Collage sheet geometry: A4 portrait, equal cells,     */
/* same maths for the on-screen preview and the composed print sheet. */
/* ------------------------------------------------------------------ */

export const MINI_SHEET_MARGIN_MM = 8.5;

/** Exact box sizes from the reference Mini flow (cm shown to customer):
 *  Full 19.3×28, 1/2 19.3×13.8, 1/3 19.3×9.1, 1/4 9.5×13.8,
 *  1/6 9.5×9.1, 1/8 9.5×6.7, 1/9 6.2×9.1, 1/12 6.2×6.7. No 1/5. */
export const MINI_BOX_MM: Record<string, { w: number; h: number }> = {
  full: { w: 193, h: 280 },
  "1/2": { w: 193, h: 138 },
  "1/3": { w: 193, h: 91 },
  "1/4": { w: 95, h: 138 },
  "1/6": { w: 95, h: 91 },
  "1/8": { w: 95, h: 67 },
  "1/9": { w: 62, h: 91 },
  "1/12": { w: 62, h: 67 },
};

export function miniBoxLabel(sizeKey: string): string {
  const box = MINI_BOX_MM[sizeKey] || MINI_BOX_MM["1/8"];
  return `${(box.w / 10).toFixed(1)}×${(box.h / 10).toFixed(1)}cm`;
}

export function miniPerSheet(sizeKey: string): number {
  return sizeKey === "full" ? 1 : Math.max(1, Number(sizeKey.split("/")[1]) || 1);
}

export function miniCols(per: number): number {
  return per <= 3 ? 1 : per <= 8 ? 2 : 3;
}

export function miniSheetSlots(sizeKey: string, pxPerMm: number = MM_TO_PX) {
  const per = miniPerSheet(sizeKey);
  const cols = miniCols(per);
  const rows = Math.ceil(per / cols);
  const box = MINI_BOX_MM[sizeKey] || MINI_BOX_MM["1/8"];
  const areaW = 193;
  const areaH = 280;
  const gapX = cols > 1 ? (areaW - cols * box.w) / (cols - 1) : 0;
  const gapY = rows > 1 ? (areaH - rows * box.h) / (rows - 1) : 0;
  const slots: { x: number; y: number; w: number; h: number }[] = [];
  for (let i = 0; i < per; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    slots.push({
      x: (MINI_SHEET_MARGIN_MM + col * (box.w + gapX)) * pxPerMm,
      y: (MINI_SHEET_MARGIN_MM + row * (box.h + gapY)) * pxPerMm,
      w: box.w * pxPerMm,
      h: box.h * pxPerMm,
    });
  }
  return slots;
}

/* ------------------------------------------------------------------ */
/* Payment settings (admin-configured; nothing invented)              */
/* ------------------------------------------------------------------ */

export type PaymentSettings = {
  cashEnabled: boolean;
  gpayEnabled: boolean;
  gpayName: string;
  gpayUpiId: string;
  gpayNote: string;
};

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  cashEnabled: true,
  gpayEnabled: true,
  gpayName: "",
  gpayUpiId: "",
  gpayNote: "",
};

export function normalizePaymentSettings(raw: unknown): PaymentSettings {
  const input =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const out: PaymentSettings = {
    cashEnabled: input.cashEnabled !== false,
    gpayEnabled: input.gpayEnabled !== false,
    gpayName: String(input.gpayName || "").trim().slice(0, 80),
    // UPI ids are shown to customers only when admin entered one.
    gpayUpiId: String(input.gpayUpiId || "").trim().slice(0, 80),
    gpayNote: String(input.gpayNote || "").trim().slice(0, 160),
  };
  if (!out.cashEnabled && !out.gpayEnabled) out.cashEnabled = true;
  return out;
}

export function paymentMethodAllowed(
  settings: PaymentSettings,
  method: string,
): boolean {
  return method === "gpay"
    ? settings.gpayEnabled
    : method === "hand"
      ? settings.cashEnabled
      : false;
}

/* ------------------------------------------------------------------ */
/* Drive date folders (IST) + simple per-IP rate limit                */
/* ------------------------------------------------------------------ */

/** Folder name for an upload day in IST, e.g. "2026-12-29". */
export function istDateFolderName(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function driveFolderSearchQuery(name: string, parentId: string): string {
  const esc = (v: string) => v.replace(/\\/g, "\\").replace(/'/g, "\'");
  return `name = '${esc(name)}' and mimeType = 'application/vnd.google-apps.folder' and '${esc(parentId)}' in parents and trashed = false`;
}

export type DriveFolderLike = {
  id?: string;
  name?: string;
  parents?: string[];
  trashed?: boolean;
};

export function pickDriveFolder(
  files: DriveFolderLike[],
  name: string,
  parentId: string,
): string | null {
  const found = (files || []).find(
    (f) =>
      f.id &&
      f.name === name &&
      !f.trashed &&
      (!f.parents || f.parents.includes(parentId)),
  );
  return found?.id || null;
}

type FetchLike = (
  url: string,
  init?: Record<string, unknown>,
) => Promise<{
  ok: boolean;
  status?: number;
  json: () => Promise<Record<string, unknown>>;
}>;

/** Find-or-create the date subfolder inside the Print Station folder.
 *  Fetch is injected so dummy tests can mock Drive responses. On a
 *  create race (another upload created it first) it searches again. */
export async function ensureDriveDateFolder(
  fetchFn: FetchLike,
  accessToken: string,
  parentId: string,
  folderName: string,
): Promise<string> {
  const headers = { Authorization: "Bearer " + accessToken };
  const search = async (): Promise<string | null> => {
    const q = encodeURIComponent(driveFolderSearchQuery(folderName, parentId));
    const r = await fetchFn(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,parents,trashed)&pageSize=10`,
      { headers, cache: "no-store" },
    );
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) return null;
    return pickDriveFolder(
      (j.files as DriveFolderLike[]) || [],
      folderName,
      parentId,
    );
  };
  const existing = await search();
  if (existing) return existing;
  const created = await fetchFn(
    "https://www.googleapis.com/drive/v3/files?fields=id,name",
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: folderName,
        mimeType: "application/vnd.google-apps.folder",
        parents: [parentId],
      }),
      cache: "no-store",
    },
  );
  const cj = (await created.json().catch(() => ({}))) as Record<string, unknown>;
  if (created.ok && typeof cj.id === "string" && cj.id) return cj.id;
  const raced = await search();
  if (raced) return raced;
  throw new Error(
    "Google Drive date folder could not be created. Please tell the centre staff.",
  );
}

/* ------------------------------------------------------------------ */
/* Drive date-folder auto-cleanup (trash only, never permanent)       */
/* ------------------------------------------------------------------ */

export type DriveCleanupSettings = { enabled: boolean; keepDays: number };
export const DRIVE_CLEANUP_KEEP_CHOICES = [1, 2, 3, 7];
export const DEFAULT_DRIVE_CLEANUP: DriveCleanupSettings = {
  enabled: true,
  keepDays: 2,
};

export function normalizeDriveCleanup(input: unknown): DriveCleanupSettings {
  const raw = (input || {}) as Record<string, unknown>;
  const keep = Number(raw.keepDays);
  return {
    enabled: raw.enabled === undefined ? true : raw.enabled === true,
    keepDays: DRIVE_CLEANUP_KEEP_CHOICES.includes(keep) ? keep : 2,
  };
}

/** Strict "YYYY-MM-DD" folder name -> UTC day number, else null.
 *  Rejects non-date names and impossible dates (2026-02-30). */
export function dateFolderDayNumber(name: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(name || ""));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (
    back.getUTCFullYear() !== y ||
    back.getUTCMonth() !== mo - 1 ||
    back.getUTCDate() !== d
  )
    return null;
  return Math.floor(ms / 86400000);
}

/** Cleanup rule, precisely: a date folder is old enough when its age in
 *  whole IST days is MORE than keepDays. keepDays=2 on 2026-12-30 keeps
 *  2026-12-30, 2026-12-29 and 2026-12-28; 2026-12-27 and older go to
 *  Drive Trash. Future-dated folders are never touched. */
export function isCleanupCandidate(
  folder: DriveFolderLike & { mimeType?: string },
  rootId: string,
  todayName: string,
  keepDays: number,
): boolean {
  if (!folder.id || folder.trashed) return false;
  if (
    folder.mimeType &&
    folder.mimeType !== "application/vnd.google-apps.folder"
  )
    return false;
  if (!folder.parents || !folder.parents.includes(rootId)) return false;
  const day = dateFolderDayNumber(folder.name || "");
  const today = dateFolderDayNumber(todayName);
  if (day === null || today === null) return false;
  return today - day > keepDays;
}

export type CleanupFolderResult = {
  id: string;
  name: string;
  fileCount: number;
  action: "trashed" | "would-trash" | "skipped-pending" | "error";
  pendingCount?: number;
  error?: string;
};

async function driveListAll(
  fetchFn: FetchLike,
  accessToken: string,
  query: string,
  fields: string,
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  let pageToken = "";
  for (let page = 0; page < 20; page++) {
    const q = encodeURIComponent(query);
    const url =
      `https://www.googleapis.com/drive/v3/files?q=${q}` +
      `&fields=${encodeURIComponent("nextPageToken,files(" + fields + ")")}` +
      `&pageSize=100` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");
    const r = await fetchFn(url, {
      headers: { Authorization: "Bearer " + accessToken },
      cache: "no-store",
    });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok)
      throw new Error(
        String(
          (j.error as Record<string, unknown>)?.message ||
            "Google Drive list failed.",
        ),
      );
    out.push(...(((j.files as Record<string, unknown>[]) || [])));
    pageToken = String(j.nextPageToken || "");
    if (!pageToken) break;
  }
  return out;
}

/** Preview (dryRun) or trash old date folders inside the Print Station
 *  root ONLY. Safeguards: exact date-folder names, direct children of
 *  the root, age rule above, folders holding files of still-pending
 *  jobs are skipped, trash (trashed=true) never permanent delete,
 *  sequential + capped per run. Fetch injected for dummy tests. */
export async function runDriveDateCleanup(
  fetchFn: FetchLike,
  input: {
    accessToken: string;
    rootId: string;
    keepDays: number;
    todayName: string;
    pendingFileIds: Set<string>;
    dryRun: boolean;
    maxFolders?: number;
  },
): Promise<CleanupFolderResult[]> {
  const esc = (v: string) => v.replace(/\\/g, "\\").replace(/'/g, "\\'");
  const children = await driveListAll(
    fetchFn,
    input.accessToken,
    `'${esc(input.rootId)}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    "id,name,mimeType,parents,trashed",
  );
  const candidates = children
    .filter((f) =>
      isCleanupCandidate(
        f as DriveFolderLike & { mimeType?: string },
        input.rootId,
        input.todayName,
        input.keepDays,
      ),
    )
    .sort((a, b) => String(a.name).localeCompare(String(b.name)))
    .slice(0, Math.max(1, input.maxFolders ?? 20));
  const results: CleanupFolderResult[] = [];
  for (const folder of candidates) {
    const id = String(folder.id);
    const name = String(folder.name);
    try {
      const files = await driveListAll(
        fetchFn,
        input.accessToken,
        `'${esc(id)}' in parents and trashed = false`,
        "id,name",
      );
      const pendingCount = files.filter((f) =>
        input.pendingFileIds.has(String(f.id)),
      ).length;
      if (pendingCount > 0) {
        results.push({
          id,
          name,
          fileCount: files.length,
          pendingCount,
          action: "skipped-pending",
        });
        continue;
      }
      if (input.dryRun) {
        results.push({
          id,
          name,
          fileCount: files.length,
          action: "would-trash",
        });
        continue;
      }
      const r = await fetchFn(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,trashed`,
        {
          method: "PATCH",
          headers: {
            Authorization: "Bearer " + input.accessToken,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ trashed: true }),
          cache: "no-store",
        },
      );
      const j = (await r.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!r.ok)
        throw new Error(
          String(
            (j.error as Record<string, unknown>)?.message ||
              "Drive trash failed.",
          ),
        );
      results.push({ id, name, fileCount: files.length, action: "trashed" });
    } catch (e) {
      results.push({
        id,
        name,
        fileCount: 0,
        action: "error",
        error: e instanceof Error ? e.message : "Cleanup failed.",
      });
    }
  }
  return results;
}

/** Sliding-window limiter. Generous by default because many customers
 *  at the centre can share one public IP. Returns true when allowed. */
export function checkRateLimit(
  store: Map<string, number[]>,
  key: string,
  now: number,
  limit = 30,
  windowMs = 60 * 60 * 1000,
): boolean {
  const hits = (store.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    store.set(key, hits);
    return false;
  }
  hits.push(now);
  store.set(key, hits);
  return true;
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

export function miniAmount(
  pricing: PricingLike,
  sheets: number,
  copies = 1,
): number {
  return (
    servicePrice(pricing, "mini") *
    Math.max(1, Math.floor(sheets) || 1) *
    Math.max(1, Math.floor(copies) || 1)
  );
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
  "autoCrop",
  "sheetOrientation",
  "hasBack",
  "pvcQuantity",
  "pvcShape",
  "passportPack",
  "passportBackground",
  "sheetLayout",
  "sheets",
  "miniCopies",
  "miniPhotos",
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
          cutLines: layout.cutLines !== false,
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
  if (o.composedSheet) {
    lines.push(
      serviceIdOrName === "passport"
        ? "Print-ready 6×4 sheet"
        : serviceIdOrName === "mini"
          ? "Print-ready A4 collage sheet"
          : "Print-ready A4 sheet",
    );
  }
  if (o.autoCrop) {
    lines.push(
      `Auto crop${o.sheetOrientation ? ` · A4 ${o.sheetOrientation}` : ""}`,
    );
  }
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
    lines.push(
      `Mini ${layout.sizeKey === "full" ? "Full" : layout.sizeKey || ""} · ${
        layout.fit === "fit" ? "Fit" : "Fill"
      }${layout.emptyMode === "repeat" ? " · Repeat" : ""}`.trim(),
    );
  }
  if (o.sheets) lines.push(`${o.sheets} sheet(s)`);
  if (o.miniPhotos) lines.push(`${o.miniPhotos} photo(s)`);
  if (o.miniCopies && Number(o.miniCopies) > 1)
    lines.push(`${o.miniCopies} set(s)`);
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
