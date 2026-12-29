/**
 * Calendar reminders (dashboard Malayalam calendar) — pure helpers.
 *
 * Reminders are staff-only centre data (e.g. a customer's Passport
 * Appointment with name + application number). They are stored shared
 * across centre PCs in the existing akshaya_shared_records table behind
 * the staff-auth /api/calendar-reminders route — never on the homepage
 * or any public API. This file holds validation/sanitising and the
 * due/overdue/badge logic so it can be dummy-tested without a database.
 */

import { parseDateStr } from "./malayalam-calendar";

export const REMINDER_TYPES = [
  { id: "passport", labelMl: "Passport Appointment", labelEn: "Passport Appointment" },
  { id: "aadhaar", labelMl: "ആധാർ", labelEn: "Aadhaar" },
  { id: "income-certificate", labelMl: "വരുമാന സർട്ടിഫിക്കറ്റ്", labelEn: "Income Certificate" },
  { id: "caste-certificate", labelMl: "ജാതി സർട്ടിഫിക്കറ്റ്", labelEn: "Caste Certificate" },
  { id: "residence-certificate", labelMl: "താമസ സർട്ടിഫിക്കറ്റ്", labelEn: "Residence / Nativity Certificate" },
  { id: "possession-certificate", labelMl: "കൈവശാവകാശ സർട്ടിഫിക്കറ്റ്", labelEn: "Possession Certificate" },
  { id: "non-creamy-layer", labelMl: "Non-Creamy Layer", labelEn: "Non-Creamy Layer" },
  { id: "ration-card", labelMl: "റേഷൻ കാർഡ്", labelEn: "Ration Card" },
  { id: "voter-id", labelMl: "Voter ID", labelEn: "Voter ID" },
  { id: "pan-card", labelMl: "PAN Card", labelEn: "PAN Card" },
  { id: "driving-licence", labelMl: "Driving Licence", labelEn: "Driving Licence" },
  { id: "vehicle-rc", labelMl: "Vehicle / RC", labelEn: "Vehicle / RC" },
  { id: "police-clearance", labelMl: "Police Clearance", labelEn: "Police Clearance" },
  { id: "tharam-mattam", labelMl: "തരംമാറ്റം", labelEn: "Tharam Mattam" },
  { id: "pokkuvaravu", labelMl: "പോക്കുവരവ്", labelEn: "Pokkuvaravu" },
  { id: "pension", labelMl: "Pension", labelEn: "Pension" },
  { id: "scholarship", labelMl: "Scholarship", labelEn: "Scholarship" },
  { id: "document-collection", labelMl: "രേഖ വാങ്ങാൻ", labelEn: "Document Collection" },
  { id: "follow-up", labelMl: "Customer Follow-up", labelEn: "Customer Follow-up" },
  { id: "other", labelMl: "മറ്റുള്ളവ", labelEn: "Other" },
] as const;

/** Preset id, or a staff-added custom type id (slug). */
export type ReminderType = string;

export interface CustomReminderType {
  id: string;
  label: string;
}

export function slugifyReminderType(label: string): string {
  const slug = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\u0D00-\u0D7F]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "custom";
}

export function sanitiseCustomTypes(input: unknown): CustomReminderType[] {
  if (!Array.isArray(input)) return [];
  const out: CustomReminderType[] = [];
  const seen = new Set<string>(REMINDER_TYPES.map((t) => t.id));
  const seenLabels = new Set<string>();
  for (const row of input.slice(0, 200)) {
    const label =
      typeof row === "string"
        ? cleanText(row, 60)
        : row && typeof row === "object"
          ? cleanText((row as Record<string, unknown>).label, 60)
          : "";
    if (!label) continue;
    const id = slugifyReminderType(label);
    const labelKey = label.toLowerCase();
    if (seen.has(id) || seenLabels.has(labelKey)) continue;
    seen.add(id);
    seenLabels.add(labelKey);
    out.push({ id, label });
  }
  return out;
}

/**
 * Add a staff-typed custom type, deduped case-insensitively against
 * presets and existing custom types. Returns the (possibly unchanged)
 * list plus the type id to store on the reminder.
 */
export function addCustomType(
  list: CustomReminderType[],
  rawLabel: string,
): { customTypes: CustomReminderType[]; id: string; label: string } {
  const label = cleanText(rawLabel, 60);
  const preset = REMINDER_TYPES.find(
    (t) =>
      t.labelMl.toLowerCase() === label.toLowerCase() ||
      t.labelEn.toLowerCase() === label.toLowerCase() ||
      t.id === slugifyReminderType(label),
  );
  if (preset) return { customTypes: list, id: preset.id, label: preset.labelMl };
  const existing = list.find((t) => t.label.toLowerCase() === label.toLowerCase());
  if (existing) return { customTypes: list, id: existing.id, label: existing.label };
  const entry = { id: slugifyReminderType(label), label };
  return { customTypes: [...list, entry].slice(0, 200), id: entry.id, label: entry.label };
}

export interface CalendarReminder {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  type: ReminderType;
  /** Display label snapshot for staff-added custom types. */
  typeLabel?: string;
  /** Free-text title (mainly for type "other"). */
  title?: string;
  name: string;
  /** Application / reference number (required for passport). */
  refNo?: string;
  note?: string;
  /** HH:MM (24h) */
  time?: string;
  done: boolean;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const MAX_REMINDERS = 500;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

export function reminderTypeLabel(
  type: ReminderType,
  customTypes: CustomReminderType[] = [],
  typeLabel?: string,
): string {
  const found = REMINDER_TYPES.find((t) => t.id === type);
  if (found) {
    return found.labelMl === found.labelEn
      ? found.labelMl
      : `${found.labelMl} / ${found.labelEn}`;
  }
  const custom = customTypes.find((t) => t.id === type);
  if (custom) return custom.label;
  if (typeLabel) return typeLabel;
  return type.replace(/-/g, " ") || "Reminder";
}

/** Display heading for a reminder row. */
export function reminderHeading(
  r: CalendarReminder,
  customTypes: CustomReminderType[] = [],
): string {
  if (r.type === "other" && r.title) return r.title;
  return reminderTypeLabel(r.type, customTypes, r.typeLabel);
}

export type ReminderValidation =
  | { ok: true; reminder: CalendarReminder }
  | { ok: false; error: string };

/**
 * Validate one reminder from untrusted input (form or API body).
 * Malayalam error messages, shown to staff as-is.
 */
export function validateReminder(input: unknown): ReminderValidation {
  if (!input || typeof input !== "object") {
    return { ok: false, error: "Reminder വിവരങ്ങൾ ശരിയല്ല." };
  }
  const r = input as Record<string, unknown>;
  const date = typeof r.date === "string" ? r.date : "";
  if (!DATE_RE.test(date) || !parseDateStr(date)) {
    return { ok: false, error: "തീയതി ശരിയായി തിരഞ്ഞെടുക്കൂ." };
  }
  const rawType = cleanText(r.type, 60);
  const typeLabel = cleanText(r.typeLabel, 60);
  // Preset id, or a staff-added custom type (slug + label snapshot).
  const type: ReminderType | null = REMINDER_TYPES.some((t) => t.id === rawType)
    ? rawType
    : rawType
      ? slugifyReminderType(rawType)
      : null;
  if (!type) return { ok: false, error: "Reminder തരം തിരഞ്ഞെടുക്കൂ." };

  const name = cleanText(r.name, 80);
  if (!name) return { ok: false, error: "ആളുടെ പേര് എഴുതൂ." };

  const refNo = cleanText(r.refNo, 40);
  if (type === "passport" && !refNo) {
    return { ok: false, error: "Passport application number എഴുതൂ." };
  }
  const title = cleanText(r.title, 80);
  if (type === "other" && !title) {
    return { ok: false, error: "എന്താണ് reminder എന്ന് എഴുതൂ." };
  }
  const note = cleanText(r.note, 200);
  const time = typeof r.time === "string" ? r.time.trim() : "";
  if (time && !TIME_RE.test(time)) {
    return { ok: false, error: "സമയം ശരിയല്ല." };
  }
  const id = cleanText(r.id, 64);
  return {
    ok: true,
    reminder: {
      id: id || `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      date,
      type,
      ...(typeLabel && !REMINDER_TYPES.some((t) => t.id === type) ? { typeLabel } : {}),
      ...(title ? { title } : {}),
      name,
      ...(refNo ? { refNo } : {}),
      ...(note ? { note } : {}),
      ...(time ? { time } : {}),
      done: r.done === true,
      ...(cleanText(r.createdBy, 60) ? { createdBy: cleanText(r.createdBy, 60) } : {}),
      ...(typeof r.createdAt === "string" && r.createdAt.length <= 40
        ? { createdAt: r.createdAt }
        : {}),
      ...(typeof r.updatedAt === "string" && r.updatedAt.length <= 40
        ? { updatedAt: r.updatedAt }
        : {}),
    },
  };
}

/** Sanitise a stored/fetched list. Invalid rows are dropped, never thrown. */
export function sanitiseReminders(input: unknown): CalendarReminder[] {
  const rows = Array.isArray(input)
    ? input
    : input && typeof input === "object" && Array.isArray((input as { reminders?: unknown }).reminders)
      ? ((input as { reminders: unknown[] }).reminders)
      : [];
  const out: CalendarReminder[] = [];
  const seenIds = new Set<string>();
  for (const row of rows.slice(0, MAX_REMINDERS)) {
    const validated = validateReminder(row);
    if (!validated.ok) continue;
    if (seenIds.has(validated.reminder.id)) continue;
    seenIds.add(validated.reminder.id);
    out.push(validated.reminder);
  }
  return sortReminders(out);
}

export function sortReminders(list: CalendarReminder[]): CalendarReminder[] {
  return [...list].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.time || "99:99").localeCompare(b.time || "99:99") ||
      a.name.localeCompare(b.name),
  );
}

/* ---------------- CRUD (pure; server applies these to stored list) ---------------- */

export function addReminder(
  list: CalendarReminder[],
  reminder: CalendarReminder,
): CalendarReminder[] {
  if (list.length >= MAX_REMINDERS) return sortReminders(list);
  return sortReminders([...list.filter((r) => r.id !== reminder.id), reminder]);
}

export function updateReminder(
  list: CalendarReminder[],
  reminder: CalendarReminder,
): CalendarReminder[] {
  return sortReminders(list.map((r) => (r.id === reminder.id ? reminder : r)));
}

export function removeReminder(list: CalendarReminder[], id: string): CalendarReminder[] {
  return list.filter((r) => r.id !== id);
}

export function setReminderDone(
  list: CalendarReminder[],
  id: string,
  done: boolean,
): CalendarReminder[] {
  return list.map((r) => (r.id === id ? { ...r, done } : r));
}

/* ---------------- due / overdue / badge ---------------- */

export function remindersOn(list: CalendarReminder[], date: string): CalendarReminder[] {
  return sortReminders(list.filter((r) => r.date === date));
}

export function dueToday(list: CalendarReminder[], today: string): CalendarReminder[] {
  return remindersOn(list, today).filter((r) => !r.done);
}

export function overdueReminders(list: CalendarReminder[], today: string): CalendarReminder[] {
  return sortReminders(list.filter((r) => !r.done && r.date < today));
}

/** Topbar badge: today's not-done + overdue not-done, so nothing is missed. */
export function reminderBadgeCount(list: CalendarReminder[], today: string): number {
  return dueToday(list, today).length + overdueReminders(list, today).length;
}

/** Grid marker counts per date (not-done only), for the visible month. */
export function reminderCountsByDate(list: CalendarReminder[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const r of list) {
    if (r.done) continue;
    counts.set(r.date, (counts.get(r.date) ?? 0) + 1);
  }
  return counts;
}
