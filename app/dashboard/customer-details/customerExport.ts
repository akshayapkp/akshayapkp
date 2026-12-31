/* Customer Details export — pure logic (no React, no browser APIs),
   dummy-tested in scripts/test-customer-export.mjs.

   Irfan's direction 2026-12-31: Customer Details should have both Import
   and Export — one click takes out the full list of all customer numbers
   currently added. Columns: Customer ID, Name, Mobile, Total Paid,
   Balance (no email/address). Full mobile numbers, no duplicates
   (same mobile + name once, richer record kept). */

export interface ExportCustomerRecord {
  id?: string;
  name?: string;
  mobile?: string;
  totalPaid?: number;
  balance?: number;
  visits?: number;
}

export const CUSTOMER_EXPORT_HEADERS = [
  "Customer ID",
  "Name",
  "Mobile",
  "Total Paid",
  "Balance",
] as const;

const digitsOnly = (v: unknown): string => String(v ?? "").replace(/\D/g, "");

const richness = (c: ExportCustomerRecord): number =>
  (Number(c.visits) || 0) * 1000 +
  (Number(c.totalPaid) || 0) +
  (Number(c.balance) || 0);

const round2 = (n: unknown): number =>
  Math.round((Number(n) || 0) * 100) / 100;

/** Rows for the export sheet (without header), sorted by name A–Z.
    Mobile stays a string so Excel keeps every digit (no scientific
    notation, no lost leading digits). */
export function buildCustomerExportRows(
  customers: ExportCustomerRecord[],
): (string | number)[][] {
  const byIdentity = new Map<string, ExportCustomerRecord>();
  for (const c of customers || []) {
    const name = String(c?.name ?? "").trim();
    const mobile = String(c?.mobile ?? "").trim();
    if (!name || !mobile || name.toLowerCase() === "walk-in") continue;
    const identity = `${digitsOnly(mobile)}-${name.toLowerCase()}`;
    const kept = byIdentity.get(identity);
    if (!kept || richness(c) > richness(kept)) byIdentity.set(identity, c);
  }
  return Array.from(byIdentity.values())
    .sort(
      (a, b) =>
        String(a.name).localeCompare(String(b.name)) ||
        String(a.mobile).localeCompare(String(b.mobile)),
    )
    .map((c) => [
      String(c.id ?? "").trim() || `CUST-${digitsOnly(c.mobile)}`,
      String(c.name ?? "").trim(),
      String(c.mobile ?? "").trim(),
      round2(c.totalPaid),
      round2(Math.max(Number(c.balance) || 0, 0)),
    ]);
}

/** customers-YYYY-MM-DD.xlsx in IST (centre timezone), whatever the
    computer's own timezone is set to. */
export function customerExportFilename(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return `customers-${parts}.xlsx`;
}
