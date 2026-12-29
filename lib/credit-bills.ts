/* Credit bill record helpers (smart_akshaya_bills).
 *
 * Real credit bills written by Service Entry always carry customerName
 * (default "Walk-in"), mobileNumber, id/billId/billNumber, date/dateTime,
 * staffName, owedAmount and items[]. Older/legacy records may store the
 * same details under variant field names (customer, customerPhone/phone/
 * mobile, invoiceId, staff/createdBy/employeeName, serviceName/service),
 * so every check below looks at all known variants before judging a
 * record "empty". A phantom/old shell record with only an owedAmount and
 * no details at all must never open the credit-verification popup (it
 * showed only to admin, who sees all staff credits) and is cleaned out
 * of local + shared storage.
 */

type AnyRecord = Record<string, unknown>;

const asRecord = (bill: unknown): AnyRecord =>
  bill && typeof bill === "object" ? (bill as AnyRecord) : {};

const text = (value: unknown): string =>
  value === null || value === undefined ? "" : String(value).trim();

const firstText = (bill: AnyRecord, keys: string[]): string => {
  for (const key of keys) {
    const value = text(bill[key]);
    if (value) return value;
  }
  return "";
};

/* Placeholder values older code wrote when a field was missing. They do
 * not identify a customer on their own. */
const PLACEHOLDER_NAMES = new Set([
  "customer",
  "walk-in",
  "walk in",
  "unknown",
  "n/a",
  "na",
  "-",
  "null",
  "undefined",
]);

export const creditCustomerName = (bill: unknown): string => {
  const name = firstText(asRecord(bill), [
    "customerName",
    "customer",
    "name",
    "clientName",
  ]);
  return PLACEHOLDER_NAMES.has(name.toLowerCase()) ? "" : name;
};

export const creditMobile = (bill: unknown): string => {
  const mobile = firstText(asRecord(bill), [
    "mobileNumber",
    "customerPhone",
    "mobile",
    "phone",
    "phoneNumber",
    "contactNumber",
  ]);
  /* A real contact number has at least a few digits; "N/A"/"-" do not. */
  return mobile.replace(/\D/g, "").length >= 5 ? mobile : "";
};

export const creditBillRef = (bill: unknown): string => {
  const ref = firstText(asRecord(bill), [
    "billNumber",
    "billId",
    "billID",
    "invoiceId",
    "invoiceNumber",
    "id",
  ]);
  return PLACEHOLDER_NAMES.has(ref.toLowerCase()) ? "" : ref;
};

const STAFF_KEYS = [
  "staffName",
  "staff",
  "staffUsername",
  "username",
  "createdBy",
  "employeeName",
  "employee",
  "addedBy",
];

/** All staff identity values on a bill, flattening object-shaped staff. */
export const creditStaffValues = (bill: unknown): string[] => {
  const record = asRecord(bill);
  const values: string[] = [];
  for (const key of STAFF_KEYS) {
    const value = record[key];
    if (value && typeof value === "object") {
      const obj = value as AnyRecord;
      for (const sub of ["username", "name", "fullName", "displayName", "staffName"]) {
        const subText = text(obj[sub]);
        if (subText) values.push(subText);
      }
    } else {
      const valueText = text(value);
      if (valueText) values.push(valueText);
    }
  }
  return values;
};

/** Best staff name to display, or "" when none was recorded. */
export const creditStaffDisplayName = (bill: unknown): string => {
  const record = asRecord(bill);
  for (const key of ["staffName", "employeeName", "staff", "createdBy", "addedBy", "staffUsername", "username", "employee"]) {
    const value = record[key];
    if (value && typeof value === "object") {
      const obj = value as AnyRecord;
      const name = firstText(obj, ["name", "fullName", "displayName", "staffName", "username"]);
      if (name) return name;
    } else if (text(value)) {
      return text(value);
    }
  }
  return "";
};

const itemHasService = (item: unknown): boolean => {
  if (typeof item === "string") return item.trim().length > 0;
  const record = asRecord(item);
  if (firstText(record, ["name", "serviceName", "service", "title"])) return true;
  return ["totalAmount", "total", "walletChg", "srvChg", "amount", "price"].some(
    (key) => Number(record[key] ?? 0) > 0
  );
};

export const creditHasService = (bill: unknown): boolean => {
  const record = asRecord(bill);
  if (firstText(record, ["serviceName", "service", "serviceTitle"])) return true;
  for (const key of ["items", "services", "serviceItems", "billItems"]) {
    const list = record[key];
    if (Array.isArray(list) && list.some(itemHasService)) return true;
  }
  return false;
};

export const creditOwedAmount = (bill: unknown): number =>
  Number(asRecord(bill).owedAmount ?? 0) || 0;

/** At least one of customer name / mobile / bill number is present. */
export const creditHasIdentifiableDetails = (bill: unknown): boolean =>
  Boolean(creditCustomerName(bill) || creditMobile(bill) || creditBillRef(bill));

/**
 * Truly empty shell: no customer, no mobile, no bill number/id, no
 * service/items and no staff identity. Only these are removed from
 * storage; anything with real details is kept untouched.
 */
export const isEmptyShellCreditBill = (bill: unknown): boolean =>
  !creditHasIdentifiableDetails(bill) &&
  !creditHasService(bill) &&
  creditStaffValues(bill).length === 0;

/** A bill belongs in the credit popup / Credit Details list only when
 * money is owed AND it has identifiable details. */
export const isOutstandingCreditBill = (bill: unknown): boolean =>
  creditOwedAmount(bill) > 0 && creditHasIdentifiableDetails(bill);

export const cleanCreditBills = <T,>(bills: T[]): { kept: T[]; removed: T[] } => {
  const kept: T[] = [];
  const removed: T[] = [];
  for (const bill of bills) {
    (isEmptyShellCreditBill(bill) ? removed : kept).push(bill);
  }
  return { kept, removed };
};
