/**
 * Pure logic for the shared advanced data table (approved demo 2026-12-30,
 * "എല്ലാ table-ലും വെക്കൂ"). No React, no DOM — unit-tested with dummy data
 * in scripts/test-data-table.mjs. Money values are only summed here; the
 * pages keep owning their existing math/permissions.
 */

export type SortDirection = "asc" | "desc";

export interface SortState {
  key: string;
  direction: SortDirection;
}

export type SortValue = string | number | null | undefined;

/** Stable sort; numbers numerically, everything else locale-aware text. */
export function sortRows<T>(
  rows: readonly T[],
  sort: SortState | null,
  valueOf: (row: T, key: string) => SortValue,
): T[] {
  if (!sort) return [...rows];
  const dir = sort.direction === "asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const av = valueOf(a.row, sort.key);
      const bv = valueOf(b.row, sort.key);
      let cmp: number;
      if (typeof av === "number" && typeof bv === "number") {
        cmp = av - bv;
      } else {
        cmp = String(av ?? "").localeCompare(String(bv ?? ""), undefined, {
          numeric: true,
          sensitivity: "base",
        });
      }
      return cmp !== 0 ? cmp * dir : a.index - b.index;
    })
    .map((x) => x.row);
}

export interface RowGroup<T> {
  key: string;
  label: string;
  rows: T[];
}

/** Group rows preserving first-seen group order (sorted rows stay sorted). */
export function groupRows<T>(
  rows: readonly T[],
  groupOf: ((row: T) => string) | null,
): RowGroup<T>[] {
  if (!groupOf) return [{ key: "__all__", label: "", rows: [...rows] }];
  const groups: RowGroup<T>[] = [];
  const byKey = new Map<string, RowGroup<T>>();
  for (const row of rows) {
    const label = String(groupOf(row) ?? "").trim() || "—";
    let group = byKey.get(label);
    if (!group) {
      group = { key: label, label, rows: [] };
      byKey.set(label, group);
      groups.push(group);
    }
    group.rows.push(row);
  }
  return groups;
}

/** Sum one numeric column over rows; non-finite values count as 0. */
export function columnTotal<T>(
  rows: readonly T[],
  valueOf: (row: T) => number,
): number {
  let total = 0;
  for (const row of rows) {
    const v = Number(valueOf(row));
    if (Number.isFinite(v)) total += v;
  }
  // Paise-exact: avoid 0.1+0.2 style drift in displayed totals.
  return Math.round(total * 100) / 100;
}

/** Counts per filter-chip value, in first-seen order. */
export function chipCounts<T>(
  rows: readonly T[],
  valueOf: (row: T) => string,
): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const value = String(valueOf(row) ?? "").trim() || "—";
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()].map(([value, count]) => ({ value, count }));
}

export interface PageSlice<T> {
  pageItems: T[];
  page: number;
  pageCount: number;
  from: number;
  to: number;
}

/** Paginate for display only — totals always use the full filtered set. */
export function paginateRows<T>(
  rows: readonly T[],
  page: number,
  pageSize: number,
): PageSlice<T> {
  if (!pageSize || pageSize <= 0 || rows.length <= pageSize) {
    return {
      pageItems: [...rows],
      page: 1,
      pageCount: 1,
      from: rows.length ? 1 : 0,
      to: rows.length,
    };
  }
  const pageCount = Math.ceil(rows.length / pageSize);
  const safePage = Math.min(Math.max(1, page), pageCount);
  const start = (safePage - 1) * pageSize;
  const pageItems = rows.slice(start, start + pageSize);
  return {
    pageItems,
    page: safePage,
    pageCount,
    from: start + 1,
    to: start + pageItems.length,
  };
}

/** Contiguous grouped-header band spans from column group labels. */
export function headerBands(
  columns: readonly { key: string; group?: string }[],
): { label: string; span: number }[] {
  const bands: { label: string; span: number }[] = [];
  for (const col of columns) {
    const label = col.group ?? "";
    const last = bands[bands.length - 1];
    if (last && last.label === label) last.span += 1;
    else bands.push({ label, span: 1 });
  }
  return bands;
}
