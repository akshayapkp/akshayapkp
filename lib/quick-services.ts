/**
 * Quick (formerly Petty) service options — per-login customizable
 * (Irfan, 2026-12-31).
 *
 * Every staff login edits ONLY their own Quick list: rename an option,
 * change its amount, add a new one, or remove one they don't need.
 * The list is stored as the personal "quickServices" user preference
 * (lib/user-preferences.ts, own row only — never the admin common
 * row), so it follows the login across centre computers and one
 * staff member's change never touches another's, admin included.
 *
 * Pure module (no DB/DOM) so the server sanitizer and the dummy-data
 * tests share exactly this validation.
 */

export interface QuickOption {
  name: string;
  amount: number;
}

export interface QuickServicesPref {
  options: QuickOption[];
  /** The 4 amount chips under the amount box, per login. */
  chips: number[];
}

/** Sanity cap: Quick is for tiny counter amounts; bigger work belongs
 *  in full Service Entry. Also guards against a stray extra zero. */
export const QUICK_MAX_AMOUNT = 10000;

export const MAX_QUICK_OPTIONS = 12;
export const MAX_QUICK_NAME_LENGTH = 40;

/** Defaults for a login that has never customized Quick. */
export const DEFAULT_QUICK_OPTIONS: QuickOption[] = [
  { name: "Photostat", amount: 5 },
  { name: "Print", amount: 10 },
  { name: "Lamination", amount: 60 },
  { name: "PVC", amount: 100 },
];

export const DEFAULT_QUICK_AMOUNTS = [5, 10, 20, 50];

export function defaultQuickServices(): QuickServicesPref {
  return {
    options: DEFAULT_QUICK_OPTIONS.map((o) => ({ ...o })),
    chips: [...DEFAULT_QUICK_AMOUNTS],
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function sanitizeQuickAmounts(value: unknown): number[] {
  if (!Array.isArray(value)) return [...DEFAULT_QUICK_AMOUNTS];
  const cleaned = value
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v > 0 && v <= QUICK_MAX_AMOUNT)
    .map(round2)
    .slice(0, 4);
  return cleaned.length === 4 ? cleaned : [...DEFAULT_QUICK_AMOUNTS];
}

/**
 * Validate a stored/submitted quickServices value. Returns the clean
 * value, or null when unusable (server rejects the write; client
 * falls back to defaults). Rules: 1..12 options, every name non-empty
 * (trimmed, capped), every amount > 0 and within the sanity cap, no
 * duplicate names case-insensitively. Chips fall back to the default
 * 5/10/20/50 when malformed instead of rejecting the whole list.
 */
export function sanitizeQuickServices(value: unknown): QuickServicesPref | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  if (!Array.isArray(r.options)) return null;
  if (r.options.length < 1 || r.options.length > MAX_QUICK_OPTIONS) return null;
  const seen = new Set<string>();
  const options: QuickOption[] = [];
  for (const item of r.options) {
    if (!item || typeof item !== "object") return null;
    const o = item as Record<string, unknown>;
    const name = String(o.name ?? "").trim().slice(0, MAX_QUICK_NAME_LENGTH);
    const amount = round2(Number(o.amount));
    if (!name) return null;
    if (!Number.isFinite(amount) || amount <= 0 || amount > QUICK_MAX_AMOUNT) return null;
    const key = name.toLowerCase();
    if (seen.has(key)) return null;
    seen.add(key);
    options.push({ name, amount });
  }
  return { options, chips: sanitizeQuickAmounts(r.chips) };
}

/**
 * Validate the Edit-mode draft (name/amount as typed strings) and
 * return either the clean options or a staff-readable error for the
 * in-site popup. Same rules as sanitizeQuickServices, with messages.
 */
export function validateQuickDraft(
  draft: Array<{ name: string; amount: string }>,
): { options: QuickOption[] } | { error: string } {
  if (draft.length < 1) return { error: "Keep at least one Quick option." };
  if (draft.length > MAX_QUICK_OPTIONS) {
    return { error: `Maximum ${MAX_QUICK_OPTIONS} Quick options.` };
  }
  const seen = new Set<string>();
  const options: QuickOption[] = [];
  for (const row of draft) {
    const name = String(row.name ?? "").trim();
    if (!name) return { error: "Every option needs a name." };
    if (name.length > MAX_QUICK_NAME_LENGTH) {
      return { error: `"${name.slice(0, 20)}…" is too long (max ${MAX_QUICK_NAME_LENGTH} letters).` };
    }
    const amount = round2(Number(row.amount));
    if (!String(row.amount ?? "").trim() || !Number.isFinite(amount) || amount <= 0) {
      return { error: `Enter an amount above ₹0 for "${name}".` };
    }
    if (amount > QUICK_MAX_AMOUNT) {
      return {
        error: `"${name}" amount looks too large (max ₹${QUICK_MAX_AMOUNT.toLocaleString("en-IN")}).`,
      };
    }
    const key = name.toLowerCase();
    if (seen.has(key)) return { error: `"${name}" is repeated. Each name only once.` };
    seen.add(key);
    options.push({ name, amount });
  }
  return { options };
}
