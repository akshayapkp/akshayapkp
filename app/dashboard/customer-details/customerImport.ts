/* Customer Details bulk import — pure logic (no React, no browser APIs),
   unit-tested with dummy data in scripts/test-customer-import.mjs.

   Identity of a customer = normalized 10-digit mobile + lowercase trimmed
   name (the same key Customer Details / Service Entry already use).
   Import NEVER touches money: totalPaid / gpayPaid / cashPaid / balance /
   visits / lastVisit / recentServices of an existing customer are preserved
   exactly, and any balance/amount column in the file is ignored + flagged. */

export interface ImportCustomerRecord {
  id: string;
  name: string;
  mobile: string;
  email: string;
  address: string;
  remarks: string;
  totalPaid: number;
  gpayPaid: number;
  cashPaid: number;
  balance: number;
  visits: number;
  lastVisit: string;
  recentServices: { date: string; label: string; amount: number }[];
  [key: string]: unknown;
}

export type ImportRowStatus =
  | "new" // will be added
  | "review" // new, but same mobile exists under a different name — added as separate, flagged
  | "existing" // already a customer (same mobile + name) — profile blanks filled only
  | "duplicate" // same mobile + name repeated inside the file — skipped
  | "invalid"; // never imported

export interface ParsedImportRow {
  rowNumber: number; // 1-based row in the sheet, for messages
  name: string;
  mobileRaw: string;
  mobile: string; // normalized 10-digit, "" when invalid
  email: string;
  address: string;
  remarks: string;
  fileId: string; // Customer ID column value, "" when absent
  status: ImportRowStatus;
  reason: string; // Malayalam + English explanation for invalid / review / info
  sameNameDifferentMobile: boolean;
  idPreserved: boolean; // file Customer ID will be used as the record id
  plannedId: string; // id the new record will get ("" unless new/review)
}

export interface ImportPreview {
  rows: ParsedImportRow[];
  total: number;
  newCount: number; // status new + review (both will be added)
  reviewCount: number;
  existingCount: number;
  duplicateCount: number;
  invalidCount: number;
  sameNameCount: number;
  idsPreserved: number;
  idsRegenerated: number;
  moneyColumnsIgnored: string[];
  headerDetected: boolean;
}

const normHeader = (v: unknown): string =>
  String(v ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_\-./()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const HEADER_ALIASES: Record<string, string[]> = {
  id: ["customer id", "cust id", "id", "customer code", "code", "കസ്റ്റമർ ഐഡി", "ഐഡി"],
  name: ["name", "customer name", "customer", "full name", "പേര്", "കസ്റ്റമറുടെ പേര്", "പേര"],
  mobile: [
    "mobile", "mobile number", "mobile no", "phone", "phone number", "phone no",
    "whatsapp", "whatsapp number", "contact", "contact number", "contact no",
    "telephone", "mob", "മൊബൈൽ", "മൊബൈൽ നമ്പർ", "ഫോൺ", "ഫോൺ നമ്പർ", "നമ്പർ",
  ],
  email: ["email", "e mail", "mail", "email id", "ഇമെയിൽ"],
  address: ["address", "place", "location", "വിലാസം", "സ്ഥലം", "അഡ്രസ്"],
  remarks: ["remarks", "remark", "note", "notes", "കുറിപ്പ്", "റിമാർക്സ്"],
};

/* Money columns are recognised only so they can be flagged as ignored —
   importing balances would break the money tallies. */
const MONEY_HEADERS = [
  "balance", "amount", "total", "total paid", "paid", "credit", "debit",
  "due", "pending", "outstanding", "ബാലൻസ്", "തുക", "കടം",
];

/** Normalize an Indian mobile from any spreadsheet cell shape.
    Returns the 10-digit number, or "" when it is not a valid mobile. */
export function normalizeMobile(value: unknown): string {
  if (value === null || value === undefined) return "";
  let digits: string;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return "";
    // Excel numeric / scientific-notation cells arrive as JS numbers;
    // a 10–12 digit integer is exact in a double.
    digits = String(Math.round(value));
  } else {
    const text = String(value).trim();
    if (!text) return "";
    if (/^[+-]?\d+(\.\d+)?[eE][+-]?\d+$/.test(text.replace(/\s/g, ""))) {
      const n = Number(text.replace(/\s/g, ""));
      if (!Number.isFinite(n) || n <= 0) return "";
      digits = String(Math.round(n));
    } else {
      digits = text.replace(/\D/g, "");
      // A trailing ".0" from a text-exported numeric cell.
      if (/^\d+\.0+$/.test(text.replace(/[\s\-()]/g, ""))) {
        digits = text.replace(/[\s\-()]/g, "").split(".")[0];
      }
    }
  }
  if (digits.length === 13 && digits.startsWith("091")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : "";
}

export const customerIdentity = (name: unknown, mobile: unknown): string =>
  `${normalizeMobile(mobile) || String(mobile ?? "").replace(/\D/g, "")}|${String(name ?? "").trim().toLowerCase()}`;

/** Deterministic id so re-importing the same file on any centre computer
    dedupes instead of creating a second copy. */
export function deterministicCustomerId(name: string, mobile: string): string {
  const key = `${mobile}|${name.trim().toLowerCase()}`;
  let hash = 5381;
  for (let i = 0; i < key.length; i++) hash = ((hash << 5) + hash + key.charCodeAt(i)) >>> 0;
  return `CUST-${mobile}-${hash.toString(36).toUpperCase().padStart(6, "0").slice(-6)}`;
}

const cellText = (v: unknown): string =>
  v === null || v === undefined ? "" : String(v).trim();

interface ColumnMap {
  id: number; name: number; mobile: number;
  email: number; address: number; remarks: number;
  moneyColumns: string[];
}

function detectHeader(row: unknown[]): ColumnMap | null {
  const map: ColumnMap = { id: -1, name: -1, mobile: -1, email: -1, address: -1, remarks: -1, moneyColumns: [] };
  row.forEach((cell, idx) => {
    const h = normHeader(cell);
    if (!h) return;
    if (MONEY_HEADERS.includes(h)) { map.moneyColumns.push(cellText(cell)); return; }
    for (const field of Object.keys(HEADER_ALIASES)) {
      if (HEADER_ALIASES[field].includes(h) && (map as unknown as Record<string, number>)[field] === -1) {
        (map as unknown as Record<string, number>)[field] = idx;
        break;
      }
    }
  });
  // A header row must identify at least the mobile column, or name + one more.
  const known = [map.id, map.name, map.mobile, map.email, map.address].filter((i) => i >= 0).length;
  if (map.mobile >= 0 || (map.name >= 0 && known >= 2)) return map;
  return null;
}

/**
 * Parse sheet rows (array-of-arrays, first sheet) into a preview, checked
 * against the customers that already exist (local + central when readable).
 */
export function buildImportPreview(
  sheetRows: unknown[][],
  existingCustomers: ImportCustomerRecord[],
): ImportPreview {
  const rows = (sheetRows || []).filter(
    (r) => Array.isArray(r) && r.some((c) => cellText(c) !== ""),
  );

  // Header may sit below a title row — scan the first few rows.
  let headerIndex = -1;
  let columns: ColumnMap | null = null;
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    const found = detectHeader(rows[i]);
    if (found && found.name >= 0 && found.mobile >= 0) { headerIndex = i; columns = found; break; }
    if (found && !columns) { headerIndex = i; columns = found; }
  }
  const headerDetected = !!columns && columns.name >= 0 && columns.mobile >= 0;
  const dataRows = headerDetected ? rows.slice(headerIndex + 1) : rows;
  const firstDataRowNumber = headerDetected ? headerIndex + 2 : 1;

  const existingByIdentity = new Map<string, ImportCustomerRecord>();
  const existingMobiles = new Map<string, string[]>(); // mobile -> names
  const existingNames = new Map<string, string[]>(); // lowercase name -> mobiles
  const existingIdOwner = new Map<string, string>(); // id -> identity
  for (const c of existingCustomers || []) {
    if (!c?.name || !c?.mobile) continue;
    const identity = customerIdentity(c.name, c.mobile);
    if (!existingByIdentity.has(identity)) existingByIdentity.set(identity, c);
    const mob = normalizeMobile(c.mobile) || String(c.mobile).replace(/\D/g, "");
    existingMobiles.set(mob, [...(existingMobiles.get(mob) || []), String(c.name)]);
    const lname = String(c.name).trim().toLowerCase();
    existingNames.set(lname, [...(existingNames.get(lname) || []), mob]);
    if (c.id) existingIdOwner.set(String(c.id), identity);
  }

  // Customer IDs in the file: preserved only when unique within the file.
  const fileIdCounts = new Map<string, number>();
  if (headerDetected && columns && columns.id >= 0) {
    for (const r of dataRows) {
      const fid = cellText(r[columns.id]);
      if (fid) fileIdCounts.set(fid, (fileIdCounts.get(fid) || 0) + 1);
    }
  }

  const seenInFile = new Map<string, ParsedImportRow>();
  const fileMobiles = new Map<string, string[]>();
  const fileNames = new Map<string, string[]>();
  const plannedIds = new Map<string, string>(); // id -> identity
  const parsed: ParsedImportRow[] = [];

  dataRows.forEach((r, i) => {
    const rowNumber = firstDataRowNumber + i;
    let name = "", mobileCell: unknown = "", email = "", address = "", remarks = "", fileId = "";
    if (headerDetected && columns) {
      name = cellText(r[columns.name]);
      mobileCell = r[columns.mobile];
      if (columns.id >= 0) fileId = cellText(r[columns.id]);
      if (columns.email >= 0) email = cellText(r[columns.email]);
      if (columns.address >= 0) address = cellText(r[columns.address]);
      if (columns.remarks >= 0) remarks = cellText(r[columns.remarks]);
    } else {
      // Headerless file: the phone-like cell is the mobile (either order),
      // the first other non-empty cell is the name.
      const cells = r.map((c) => ({ raw: c, text: cellText(c) })).filter((c) => c.text !== "");
      const phoneCell = cells.find((c) => normalizeMobile(c.raw) !== "");
      if (phoneCell) {
        mobileCell = phoneCell.raw;
        name = cells.find((c) => c !== phoneCell)?.text || "";
      } else {
        name = cells[0]?.text || "";
        mobileCell = cells[1]?.raw ?? "";
      }
    }

    const mobile = normalizeMobile(mobileCell);
    const row: ParsedImportRow = {
      rowNumber, name, mobileRaw: cellText(mobileCell), mobile,
      email, address, remarks, fileId,
      status: "invalid", reason: "", sameNameDifferentMobile: false,
      idPreserved: false, plannedId: "",
    };

    if (!name || name.toLowerCase() === "walk-in" || !/[^\d\s+\-()]/.test(name)) {
      row.reason = "പേര് ഇല്ല / Name is missing";
      parsed.push(row); return;
    }
    if (!mobile) {
      row.reason = row.mobileRaw
        ? `മൊബൈൽ നമ്പർ ശരിയല്ല (${row.mobileRaw}) / Invalid mobile number`
        : "മൊബൈൽ നമ്പർ ഇല്ല / Mobile number is missing";
      parsed.push(row); return;
    }

    const identity = customerIdentity(name, mobile);
    const lname = name.trim().toLowerCase();
    const otherMobilesForName = [
      ...(existingNames.get(lname) || []),
      ...(fileNames.get(lname) || []),
    ].filter((m) => m !== mobile);
    row.sameNameDifferentMobile = otherMobilesForName.length > 0;

    if (seenInFile.has(identity)) {
      row.status = "duplicate";
      row.reason = "ഫയലിൽ തന്നെ ആവർത്തിച്ചതാണ് / Repeated in this file";
      parsed.push(row); return;
    }
    seenInFile.set(identity, row);
    fileMobiles.set(mobile, [...(fileMobiles.get(mobile) || []), name]);
    fileNames.set(lname, [...(fileNames.get(lname) || []), mobile]);

    if (existingByIdentity.has(identity)) {
      row.status = "existing";
      row.reason = "നിലവിലുള്ള കസ്റ്റമർ / Already in Customer Details";
      parsed.push(row); return;
    }

    const otherNamesForMobile = [
      ...(existingMobiles.get(mobile) || []),
      ...(fileMobiles.get(mobile) || []).filter((n) => n.trim().toLowerCase() !== lname),
    ];
    if (otherNamesForMobile.length > 0) {
      row.status = "review";
      row.reason = `ഇതേ നമ്പർ "${otherNamesForMobile[0]}" എന്ന പേരിലും ഉണ്ട് — വേറെ കസ്റ്റമറായി ചേർക്കും / Same mobile also under "${otherNamesForMobile[0]}" — will be added as a separate customer`;
    } else {
      row.status = "new";
      if (row.sameNameDifferentMobile) {
        row.reason = "ഇതേ പേര് വേറെ നമ്പറിലും ഉണ്ട് / Same name exists with a different mobile";
      }
    }

    // Decide the record id: keep the file's Customer ID when it is unique in
    // the file and does not belong to a different existing customer.
    const fileIdUsable =
      fileId !== "" &&
      fileIdCounts.get(fileId) === 1 &&
      (!existingIdOwner.has(fileId) || existingIdOwner.get(fileId) === identity) &&
      !plannedIds.has(fileId);
    if (fileIdUsable) {
      row.plannedId = fileId;
      row.idPreserved = true;
    } else {
      let candidate = deterministicCustomerId(name, mobile);
      let suffix = 2;
      while (
        (existingIdOwner.has(candidate) && existingIdOwner.get(candidate) !== identity) ||
        (plannedIds.has(candidate) && plannedIds.get(candidate) !== identity)
      ) {
        candidate = `${deterministicCustomerId(name, mobile)}-${suffix++}`;
      }
      row.plannedId = candidate;
    }
    plannedIds.set(row.plannedId, identity);
    parsed.push(row);
  });

  const count = (s: ImportRowStatus) => parsed.filter((r) => r.status === s).length;
  return {
    rows: parsed,
    total: parsed.length,
    newCount: count("new") + count("review"),
    reviewCount: count("review"),
    existingCount: count("existing"),
    duplicateCount: count("duplicate"),
    invalidCount: count("invalid"),
    sameNameCount: parsed.filter((r) => r.sameNameDifferentMobile && r.status !== "invalid").length,
    idsPreserved: parsed.filter((r) => r.idPreserved).length,
    idsRegenerated: parsed.filter(
      (r) => (r.status === "new" || r.status === "review") && r.fileId !== "" && !r.idPreserved,
    ).length,
    moneyColumnsIgnored: columns?.moneyColumns || [],
    headerDetected,
  };
}

const isBlankProfile = (v: unknown): boolean => {
  const t = String(v ?? "").trim();
  return t === "" || t.toLowerCase() === "not provided";
};

/**
 * Merge a preview into the existing customer list. Existing records keep
 * every money/visit field exactly; only blank email/address/remarks are
 * filled. Returns a NEW array; inputs are not mutated.
 */
export function applyImport(
  existingCustomers: ImportCustomerRecord[],
  preview: ImportPreview,
): { customers: ImportCustomerRecord[]; added: number; profileFilled: number } {
  const byIdentity = new Map<string, ImportCustomerRecord>();
  const result: ImportCustomerRecord[] = [];
  for (const c of existingCustomers || []) {
    if (!c?.name || !c?.mobile) continue;
    const copy = { ...c };
    const identity = customerIdentity(copy.name, copy.mobile);
    if (byIdentity.has(identity)) {
      // Same customer twice in the stored list (e.g. different ids from two
      // computers): keep the richer record so totals are never lost.
      const kept = byIdentity.get(identity) as ImportCustomerRecord;
      const merged = mergeCustomerRecords(kept, copy);
      result[result.indexOf(kept)] = merged;
      byIdentity.set(identity, merged);
    } else {
      byIdentity.set(identity, copy);
      result.push(copy);
    }
  }

  let added = 0;
  let profileFilled = 0;
  for (const row of preview.rows) {
    if (row.status === "invalid" || row.status === "duplicate") continue;
    const identity = customerIdentity(row.name, row.mobile);
    const existing = byIdentity.get(identity);
    if (existing) {
      let filled = false;
      if (row.email && isBlankProfile(existing.email)) { existing.email = row.email; filled = true; }
      if (row.address && isBlankProfile(existing.address)) { existing.address = row.address; filled = true; }
      if (row.remarks && isBlankProfile(existing.remarks)) { existing.remarks = row.remarks; filled = true; }
      if (filled) profileFilled++;
      continue;
    }
    const record: ImportCustomerRecord = {
      id: row.plannedId || deterministicCustomerId(row.name, row.mobile),
      name: row.name,
      mobile: row.mobile,
      email: row.email || "Not provided",
      address: row.address || "Not provided",
      remarks: row.remarks || "Imported from file",
      totalPaid: 0, gpayPaid: 0, cashPaid: 0, balance: 0,
      visits: 0, lastVisit: "", recentServices: [],
    };
    byIdentity.set(identity, record);
    result.push(record);
    added++;
  }
  return { customers: result, added, profileFilled };
}

/** Richness score: the record carrying real money/visit history wins. */
function richness(c: ImportCustomerRecord): number {
  return (
    (Number(c.visits) || 0) * 1000 +
    (Number(c.totalPaid) || 0) +
    (Number(c.balance) || 0) +
    (Array.isArray(c.recentServices) ? c.recentServices.length : 0) * 10 +
    (isBlankProfile(c.email) ? 0 : 1) +
    (isBlankProfile(c.address) ? 0 : 1) +
    (c.lastVisit ? 1 : 0)
  );
}

/** Merge two records of the SAME customer (same mobile + name, maybe
    different ids from different computers). The richer record's money,
    visits and id are kept; blank profile fields are filled from the other. */
export function mergeCustomerRecords(
  a: ImportCustomerRecord,
  b: ImportCustomerRecord,
): ImportCustomerRecord {
  const [rich, other] = richness(a) >= richness(b) ? [a, b] : [b, a];
  const merged: ImportCustomerRecord = { ...other, ...rich };
  if (isBlankProfile(merged.email) && !isBlankProfile(other.email)) merged.email = other.email;
  if (isBlankProfile(merged.address) && !isBlankProfile(other.address)) merged.address = other.address;
  if (isBlankProfile(merged.remarks) && !isBlankProfile(other.remarks)) merged.remarks = other.remarks;
  if (!merged.id) merged.id = other.id;
  return merged;
}

/** Dedupe a combined list (remote + local + imported) by mobile + name,
    preserving the richer record. Order: first-seen identity order. */
export function dedupeCustomers(
  lists: ImportCustomerRecord[][],
): ImportCustomerRecord[] {
  const byIdentity = new Map<string, ImportCustomerRecord>();
  const order: string[] = [];
  for (const list of lists) {
    for (const c of list || []) {
      if (!c?.name || !c?.mobile) continue;
      const identity = customerIdentity(c.name, c.mobile);
      const kept = byIdentity.get(identity);
      if (!kept) {
        byIdentity.set(identity, { ...c });
        order.push(identity);
      } else {
        byIdentity.set(identity, mergeCustomerRecords(kept, c));
      }
    }
  }
  return order.map((k) => byIdentity.get(k) as ImportCustomerRecord);
}

/** CSV of the rows that need attention (invalid / review / duplicate). */
export function attentionRowsCsv(preview: ImportPreview): string {
  const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [["Row", "Name", "Mobile", "Status", "Reason"].map(esc).join(",")];
  for (const r of preview.rows) {
    if (r.status === "new" || r.status === "existing") continue;
    lines.push(
      [String(r.rowNumber), r.name, r.mobile || r.mobileRaw, r.status, r.reason].map(esc).join(","),
    );
  }
  return lines.join("\n");
}
