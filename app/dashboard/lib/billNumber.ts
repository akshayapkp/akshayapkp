// Human-readable sequential Bill Number for every bill.
//
// Format: AKS-MMYY-#####  (e.g. AKS-1226-00042), sequence resets monthly.
// Monthly matches the reference Centre Invoices form and keeps numbers
// short and easy to read out / search.
//
// The number lives in `displayBillNumber`, NOT `billNumber`: legacy code
// already uses `billNumber` as an alias of the internal bill id
// (BILL-<timestamp>-<random>) in credit/edit/delete matching, so reusing
// that field would break money references. The internal billId is never
// changed anywhere; this is a display/serial layer only.
//
// Allocation: next sequence = max sequence already used that month across
// all bill stores + the `billNumberRegistry` (synced shared key listing
// every number ever allocated, so a deleted bill's number is not reused).
// Backfill: bills without a number are numbered deterministically in
// chronological order (creation time, then internal id) per month, after
// any already-used sequences — same input data gives the same numbers on
// every PC, and re-running changes nothing (idempotent).
// Collision (two PCs allocate the same number before syncing): on merge,
// the earlier-created bill keeps the number and the newer bill is
// renumbered to the next free sequence in that month. Residual race: a
// receipt printed on the second PC before the merge can carry the
// pre-merge number; the internal billId still identifies the bill.

export const BILL_NUMBER_FIELD = "displayBillNumber";
export const BILL_NUMBER_REGISTRY_KEY = "billNumberRegistry";

export const BILL_STORES = [
  "serviceEntries",
  "billedServicesData",
  "performanceRecords",
  "smart_akshaya_bills",
  "savedBillsList",
] as const;

const BILL_NUMBER_RE = /^AKS-(\d{2})(\d{2})-(\d{5,})$/;

export function isBillNumber(value: unknown): boolean {
  return BILL_NUMBER_RE.test(String(value ?? "").trim());
}

export function parseBillNumber(
  value: unknown,
): { monthKey: string; seq: number } | null {
  const match = String(value ?? "").trim().match(BILL_NUMBER_RE);
  if (!match) return null;
  return { monthKey: `${match[1]}${match[2]}`, seq: Number(match[3]) };
}

/** MMYY in Asia/Kolkata so every PC agrees on the month boundary. */
export function monthKeyForMs(ms: number): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    month: "2-digit",
    year: "2-digit",
  }).formatToParts(new Date(ms));
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const year = parts.find((p) => p.type === "year")?.value ?? "00";
  return `${month}${year}`;
}

export function formatBillNumber(monthKey: string, seq: number): string {
  return `AKS-${monthKey}-${String(seq).padStart(5, "0")}`;
}

/** Creation time of a bill row: embedded id timestamp first (most
 *  reliable), then ISO fields, then locale date strings (DD/MM/YYYY). */
export function billCreatedMs(row: any): number {
  for (const candidate of [row?.billId, row?.billID, row?.invoiceId, row?.id]) {
    const match = String(candidate ?? "").match(/-(\d{13})-/);
    if (match) return Number(match[1]);
  }
  for (const candidate of [row?.createdAt, row?.timestamp]) {
    const ms = new Date(String(candidate ?? "")).getTime();
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  for (const candidate of [row?.dateTime, row?.date]) {
    const raw = String(candidate ?? "").trim();
    if (!raw) continue;
    const match = raw.match(
      /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?/i,
    );
    if (match) {
      let hours = Number(match[4] || 0);
      const meridiem = String(match[7] || "").toUpperCase();
      if (meridiem === "PM" && hours < 12) hours += 12;
      if (meridiem === "AM" && hours === 12) hours = 0;
      // Interpret as IST wall time (centre timezone).
      const utc =
        Date.UTC(
          Number(match[3]),
          Number(match[2]) - 1,
          Number(match[1]),
          hours,
          Number(match[5] || 0),
          Number(match[6] || 0),
        ) -
        (5 * 60 + 30) * 60 * 1000;
      if (Number.isFinite(utc) && utc > 0) return utc;
    }
    const direct = new Date(raw).getTime();
    if (Number.isFinite(direct) && direct > 0) return direct;
  }
  return NaN;
}

export function billIdentity(row: any): string {
  const id = String(
    row?.billId || row?.billID || row?.invoiceId || row?.id || "",
  ).trim();
  // Entry/record row ids are not bills by themselves.
  if (!row?.billId && !row?.billID && !row?.invoiceId && /^(SE|PERF)-/.test(id)) {
    return "";
  }
  return id;
}

export interface BillRef {
  billId: string;
  createdMs: number;
  displayBillNumber?: string;
}

/** Unique bills across the bill stores (earliest creation time wins,
 *  first valid stored number wins). */
export function collectBillRefs(
  stores: Record<string, any[]>,
  deletedIds: Set<string> = new Set(),
): BillRef[] {
  const byId = new Map<string, BillRef>();
  for (const key of BILL_STORES) {
    for (const row of Array.isArray(stores[key]) ? stores[key] : []) {
      if (!row || typeof row !== "object") continue;
      const billId = billIdentity(row);
      if (!billId || deletedIds.has(billId)) continue;
      const createdMs = billCreatedMs(row);
      const existing = byId.get(billId);
      if (!existing) {
        byId.set(billId, {
          billId,
          createdMs,
          displayBillNumber: isBillNumber(row[BILL_NUMBER_FIELD])
            ? String(row[BILL_NUMBER_FIELD]).trim()
            : undefined,
        });
      } else {
        if (
          Number.isFinite(createdMs) &&
          (!Number.isFinite(existing.createdMs) || createdMs < existing.createdMs)
        ) {
          existing.createdMs = createdMs;
        }
        if (!existing.displayBillNumber && isBillNumber(row[BILL_NUMBER_FIELD])) {
          existing.displayBillNumber = String(row[BILL_NUMBER_FIELD]).trim();
        }
      }
    }
  }
  return Array.from(byId.values());
}

/**
 * Assign a number to every bill. Pure and deterministic:
 * - valid stored numbers are kept (earliest bill wins a collision,
 *   later colliding bills are renumbered to the next free sequence);
 * - unnumbered bills are numbered chronologically per creation month,
 *   starting after the highest sequence already used that month
 *   (registry numbers count as used, so deleted numbers stay retired).
 */
export function assignBillNumbers(
  bills: BillRef[],
  registryNumbers: Iterable<string> = [],
): Map<string, string> {
  const usedSeqByMonth = new Map<string, Set<number>>();
  const markUsed = (number: string) => {
    const parsed = parseBillNumber(number);
    if (!parsed) return;
    if (!usedSeqByMonth.has(parsed.monthKey)) {
      usedSeqByMonth.set(parsed.monthKey, new Set());
    }
    usedSeqByMonth.get(parsed.monthKey)!.add(parsed.seq);
  };
  for (const number of registryNumbers) markUsed(String(number));

  const nextSeq = (monthKey: string): number => {
    const used = usedSeqByMonth.get(monthKey);
    let seq = used && used.size ? Math.max(...used) + 1 : 1;
    while (used?.has(seq)) seq += 1;
    return seq;
  };

  const byAge = [...bills].sort((a, b) => {
    const am = Number.isFinite(a.createdMs) ? a.createdMs : Number.MAX_SAFE_INTEGER;
    const bm = Number.isFinite(b.createdMs) ? b.createdMs : Number.MAX_SAFE_INTEGER;
    return am - bm || a.billId.localeCompare(b.billId);
  });

  const result = new Map<string, string>();
  const claimed = new Set<string>();
  const needsNumber: BillRef[] = [];

  for (const bill of byAge) {
    const stored = bill.displayBillNumber;
    if (stored && isBillNumber(stored) && !claimed.has(stored)) {
      claimed.add(stored);
      markUsed(stored);
      result.set(bill.billId, stored);
    } else {
      // No number yet, or a collision loser (renumbered below).
      needsNumber.push(bill);
    }
  }

  for (const bill of needsNumber) {
    const storedParsed = parseBillNumber(bill.displayBillNumber);
    const monthKey =
      storedParsed?.monthKey ??
      monthKeyForMs(
        Number.isFinite(bill.createdMs) ? bill.createdMs : Date.now(),
      );
    const number = formatBillNumber(monthKey, nextSeq(monthKey));
    markUsed(number);
    claimed.add(number);
    result.set(bill.billId, number);
  }

  return result;
}

/* ------------------------- localStorage layer ------------------------ */

const readArray = (key: string): any[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const readStores = (): Record<string, any[]> => {
  const stores: Record<string, any[]> = {};
  for (const key of BILL_STORES) stores[key] = readArray(key);
  return stores;
};

const registryNumbers = (): string[] =>
  readArray(BILL_NUMBER_REGISTRY_KEY)
    .map((entry: any) => String(entry?.id || entry?.displayBillNumber || ""))
    .filter(isBillNumber);

/** billId -> Bill Number for everything currently in storage.
 *  Read-only: derives backfill numbers without writing. */
export function billNumberMapFromStorage(): Map<string, string> {
  const deletedIds = new Set(readArray("deletedBillIds").map(String));
  return assignBillNumbers(
    collectBillRefs(readStores(), deletedIds),
    registryNumbers(),
  );
}

export function existingBillNumber(billId: string): string {
  return billNumberMapFromStorage().get(String(billId)) || "";
}

/**
 * Backfill + collision-fix, persisted: writes `displayBillNumber` onto
 * every row of each bill in every store (only that field; no money or
 * identity fields touched) and records every number in the registry.
 * Idempotent — a second run writes nothing. Returns the full map.
 */
export function ensureBillNumbersInStorage(): Map<string, string> {
  const stores = readStores();
  const deletedIds = new Set(readArray("deletedBillIds").map(String));
  const map = assignBillNumbers(
    collectBillRefs(stores, deletedIds),
    registryNumbers(),
  );

  for (const key of BILL_STORES) {
    let changed = false;
    const rows = stores[key].map((row: any) => {
      if (!row || typeof row !== "object") return row;
      const number = map.get(billIdentity(row));
      if (number && row[BILL_NUMBER_FIELD] !== number) {
        changed = true;
        return { ...row, [BILL_NUMBER_FIELD]: number };
      }
      return row;
    });
    if (changed) localStorage.setItem(key, JSON.stringify(rows));
  }

  const registry = readArray(BILL_NUMBER_REGISTRY_KEY);
  const known = new Set(
    registry.map((entry: any) => String(entry?.id || "")),
  );
  let registryChanged = false;
  for (const [billId, number] of map) {
    if (!known.has(number)) {
      registry.push({ id: number, billRef: billId, createdAt: new Date().toISOString() });
      known.add(number);
      registryChanged = true;
    }
  }
  if (registryChanged) {
    localStorage.setItem(BILL_NUMBER_REGISTRY_KEY, JSON.stringify(registry));
  }
  return map;
}

/**
 * Allocate the number for a brand-new bill (or return the existing one
 * for edit/resume). Backfills old bills first so the sequence accounts
 * for them, then records the new number in the registry immediately.
 * The caller writes the returned number onto the bill's own records.
 */
export function allocateBillNumber(billId: string, createdMs: number): string {
  const map = ensureBillNumbersInStorage();
  const existing = map.get(String(billId));
  if (existing) return existing;

  const monthKey = monthKeyForMs(
    Number.isFinite(createdMs) ? createdMs : Date.now(),
  );
  const used = new Set<number>();
  for (const number of [...map.values(), ...registryNumbers()]) {
    const parsed = parseBillNumber(number);
    if (parsed?.monthKey === monthKey) used.add(parsed.seq);
  }
  let seq = used.size ? Math.max(...used) + 1 : 1;
  while (used.has(seq)) seq += 1;
  const number = formatBillNumber(monthKey, seq);

  const registry = readArray(BILL_NUMBER_REGISTRY_KEY);
  registry.push({
    id: number,
    billRef: String(billId),
    createdAt: new Date().toISOString(),
  });
  localStorage.setItem(BILL_NUMBER_REGISTRY_KEY, JSON.stringify(registry));
  return number;
}
