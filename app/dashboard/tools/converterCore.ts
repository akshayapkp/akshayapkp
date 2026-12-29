/* Land Area Converter pure helpers (unit-testable).
   Exact factors: 1 sq ft = 0.09290304 sq m, 1 acre = 43560 sq ft
   = 4046.8564224 sq m, 1 cent = 435.6 sq ft. */

export const UNIT_SQM: Record<string, number> = {
  "Square Meter": 1,
  "Square Feet": 0.09290304,
  Cent: 40.468564224,
  Are: 100,
  Hectare: 10000,
  Acre: 4046.8564224,
};

/** Sensible display: no 6-decimal noise, no trailing zeros.
    43560 -> "43560", 10.7639104 -> "10.7639", 0.000123456 -> "0.000123". */
export function formatConverted(value: number): string {
  if (!Number.isFinite(value)) return "";
  if (value === 0) return "0";
  const abs = Math.abs(value);
  const decimals = abs >= 1000 ? 2 : abs >= 1 ? 4 : abs >= 0.01 ? 5 : 6;
  const rounded = Number(value.toFixed(decimals));
  if (rounded === 0) return value.toPrecision(2).replace(/\.?0+$/, "");
  return String(rounded);
}

export type Conversion =
  | { ok: true; result: string }
  | { ok: false; error: string };

export function convertArea(raw: string, fromUnit: string, toUnit: string): Conversion {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "" };
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { ok: false, error: "Please enter a valid number." };
  if (value < 0)
    return { ok: false, error: "Area cannot be negative. Please enter 0 or a positive value." };
  const from = UNIT_SQM[fromUnit];
  const to = UNIT_SQM[toUnit];
  if (!from || !to) return { ok: false, error: "Please choose both units." };
  return { ok: true, result: formatConverted((value * from) / to) };
}
