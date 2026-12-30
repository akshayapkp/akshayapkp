"use client";

/**
 * Shared advanced data table (Irfan-approved demo 2026-12-30, applied to
 * every suitable staff table). One component, per-page column definitions:
 * search/chips (optional — pages may keep their own filters), sortable
 * headers, Columns show/hide (remembered on this computer), Group by with
 * subtotal rows + expand/collapse, grouped header band, sticky header +
 * sticky totals footer, density + Plain/Striped/Bordered, row expand,
 * display pagination (totals always over the full filtered set).
 *
 * Fill-down is deliberately NOT built into real tables: bulk-changing a
 * status/amount field could corrupt balances, wallets and credit. Pages
 * keep their existing single-row edit rules and permissions.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  chipCounts,
  columnTotal,
  groupRows,
  headerBands,
  paginateRows,
  sortRows,
  type SortState,
  type SortValue,
} from "@/lib/data-table";
import styles from "./DataTable.module.css";

export interface DataTableColumn<T> {
  key: string;
  label: React.ReactNode;
  /** Plain label for the Columns menu when `label` is JSX. */
  menuLabel?: string;
  /** Grouped-header band label (contiguous columns share a band). */
  group?: string;
  align?: "left" | "right" | "center";
  sortable?: boolean;
  sortValue?: (row: T) => SortValue;
  render: (row: T, index: number) => React.ReactNode;
  /** Numeric column: footer + group subtotal sum this over filtered rows. */
  total?: (row: T) => number;
  totalFormat?: (value: number) => React.ReactNode;
  hideable?: boolean;
  defaultHidden?: boolean;
  minWidth?: number;
}

export interface DataTableGroupOption<T> {
  key: string;
  label: string;
  value: (row: T) => string;
}

export interface DataTableProps<T> {
  rows: readonly T[];
  columns: DataTableColumn<T>[];
  rowKey: (row: T, index: number) => string;
  /** localStorage key for columns/density/style on this computer. */
  storageKey: string;
  groupOptions?: DataTableGroupOption<T>[];
  initialGroup?: string;
  expandRender?: (row: T) => React.ReactNode;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
  emptyText?: string;
  totalLabel?: string;
  /** Internal search over searchText(row); omit to use the page's search. */
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  /** Internal filter chips with counts; omit to use the page's filters. */
  chipValue?: (row: T) => string;
  chipAllLabel?: string;
  /** Display pagination; totals stay over all filtered rows. 0 = all. */
  pageSize?: number;
  toolbarExtra?: React.ReactNode;
  className?: string;
  minTableWidth?: number;
}

type Density = "comfortable" | "dense";
type TableStyle = "plain" | "striped" | "bordered";

interface SavedPrefs {
  hidden?: string[];
  density?: Density;
  style?: TableStyle;
  group?: string;
}

const money = (v: number) =>
  `₹${v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function DataTable<T>(props: DataTableProps<T>) {
  const {
    rows, columns, rowKey, storageKey, groupOptions = [], initialGroup = "",
    expandRender, onRowClick, rowClassName, emptyText = "No records found.",
    totalLabel = "ആകെ", searchText, searchPlaceholder = "Search…",
    chipValue, chipAllLabel = "എല്ലാം", pageSize = 0, toolbarExtra,
    className = "", minTableWidth,
  } = props;

  const [sort, setSort] = useState<SortState | null>(null);
  const [groupKey, setGroupKey] = useState(initialGroup);
  const [hidden, setHidden] = useState<Set<string>>(
    () => new Set(columns.filter((c) => c.defaultHidden).map((c) => c.key)),
  );
  const [density, setDensity] = useState<Density>("comfortable");
  const [style, setStyle] = useState<TableStyle>("plain");
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState("");
  const [page, setPage] = useState(1);
  const columnsRef = useRef<HTMLDivElement>(null);

  // Remembered on this computer (same pattern as favourites/recent forms).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`akshaya-datatable:${storageKey}`);
      if (!raw) return;
      const saved = JSON.parse(raw) as SavedPrefs;
      if (Array.isArray(saved.hidden)) setHidden(new Set(saved.hidden));
      if (saved.density) setDensity(saved.density);
      if (saved.style) setStyle(saved.style);
      if (saved.group !== undefined && groupOptions.some((g) => g.key === saved.group)) {
        setGroupKey(saved.group);
      }
    } catch { /* defaults stay */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  useEffect(() => {
    try {
      const prefs: SavedPrefs = { hidden: [...hidden], density, style, group: groupKey };
      localStorage.setItem(`akshaya-datatable:${storageKey}`, JSON.stringify(prefs));
    } catch { /* private mode etc. — table still works */ }
  }, [storageKey, hidden, density, style, groupKey]);

  useEffect(() => {
    if (!columnsOpen) return;
    const close = (e: MouseEvent) => {
      if (!columnsRef.current?.contains(e.target as Node)) setColumnsOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [columnsOpen]);

  useEffect(() => { setPage(1); }, [query, chip, rows.length, groupKey, sort]);

  const visibleColumns = columns.filter((c) => !hidden.has(c.key));
  const hasBand = visibleColumns.some((c) => c.group);
  const bands = headerBands(visibleColumns);
  const expandable = Boolean(expandRender);
  const colSpan = visibleColumns.length + (expandable ? 1 : 0);

  const chips = useMemo(
    () => (chipValue ? chipCounts(rows, chipValue) : []),
    [rows, chipValue],
  );

  const filtered = useMemo(() => {
    let out = [...rows];
    if (chipValue && chip) out = out.filter((r) => String(chipValue(r) ?? "").trim() === chip);
    if (searchText && query.trim()) {
      const q = query.trim().toLowerCase();
      out = out.filter((r) => searchText(r).toLowerCase().includes(q));
    }
    return out;
  }, [rows, chipValue, chip, searchText, query]);

  const sorted = useMemo(
    () =>
      sortRows(filtered, sort, (row, key) => {
        const col = columns.find((c) => c.key === key);
        return col?.sortValue ? col.sortValue(row) : "";
      }),
    [filtered, sort, columns],
  );

  const groupOption = groupOptions.find((g) => g.key === groupKey) ?? null;
  const groups = useMemo(
    () => groupRows(sorted, groupOption ? groupOption.value : null),
    [sorted, groupOption],
  );

  // Pagination applies to the flat list; grouped view shows all groups
  // (subtotals must match the rows staff can expand). Totals: filtered set.
  const slice = groupOption
    ? { pageItems: sorted, page: 1, pageCount: 1, from: sorted.length ? 1 : 0, to: sorted.length }
    : paginateRows(sorted, page, pageSize);
  const displayGroups = groupOption
    ? groups
    : [{ key: "__all__", label: "", rows: slice.pageItems }];

  const totalCell = (col: DataTableColumn<T>, set: readonly T[]) => {
    if (!col.total) return null;
    const value = columnTotal(set, col.total);
    return col.totalFormat ? col.totalFormat(value) : money(value);
  };
  const hasTotals = visibleColumns.some((c) => c.total);

  const toggleSort = (col: DataTableColumn<T>) => {
    if (!col.sortable) return;
    setSort((cur) =>
      cur?.key === col.key
        ? { key: col.key, direction: cur.direction === "asc" ? "desc" : "asc" }
        : { key: col.key, direction: "asc" },
    );
  };
  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, key: string) =>
    setter((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });

  const alignClass = (col: DataTableColumn<T>) =>
    col.align === "right" ? styles.right : col.align === "center" ? styles.center : "";

  let rowIndex = 0;

  return (
    <div className={`${styles.wrap} ${className}`}>
      <div className={styles.toolbar}>
        {searchText && (
          <span className={styles.searchBox}>
            🔍
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
            />
          </span>
        )}
        {chipValue && (
          <>
            <button type="button" className={`${styles.chip} ${!chip ? styles.chipActive : ""}`} onClick={() => setChip("")}>
              {chipAllLabel} <span className={styles.chipCount}>{rows.length}</span>
            </button>
            {chips.map((c) => (
              <button
                key={c.value} type="button"
                className={`${styles.chip} ${chip === c.value ? styles.chipActive : ""}`}
                onClick={() => setChip(chip === c.value ? "" : c.value)}
              >
                {c.value} <span className={styles.chipCount}>{c.count}</span>
              </button>
            ))}
          </>
        )}
        {toolbarExtra}
        <span className={styles.spacer} />
        {groupOptions.length > 0 && (
          <>
            <span className={styles.label}>Group by</span>
            <select
              className={styles.control} value={groupKey}
              onChange={(e) => setGroupKey(e.target.value)} aria-label="Group rows by"
            >
              <option value="">None</option>
              {groupOptions.map((g) => (
                <option key={g.key} value={g.key}>{g.label}</option>
              ))}
            </select>
          </>
        )}
        <button
          type="button" className={styles.control}
          onClick={() => setDensity(density === "dense" ? "comfortable" : "dense")}
          title="Row height"
        >
          {density === "dense" ? "☰ Comfortable" : "☰ Dense"}
        </button>
        <select
          className={styles.control} value={style}
          onChange={(e) => setStyle(e.target.value as TableStyle)} aria-label="Table style"
        >
          <option value="plain">Plain</option>
          <option value="striped">Striped</option>
          <option value="bordered">Bordered</option>
        </select>
        <div className={styles.columnsWrap} ref={columnsRef}>
          <button type="button" className={styles.control} onClick={() => setColumnsOpen((v) => !v)}>
            ⚙ Columns ▾
          </button>
          {columnsOpen && (
            <div className={styles.columnsMenu}>
              {columns.filter((c) => c.hideable !== false).map((col) => (
                <label key={col.key}>
                  <input
                    type="checkbox"
                    checked={!hidden.has(col.key)}
                    onChange={() => toggleSet(setHidden, col.key)}
                  />
                  {col.menuLabel ?? (typeof col.label === "string" ? col.label : col.key)}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className={styles.scroll}>
        <table
          className={`${styles.table} ${density === "dense" ? styles.dense : ""} ${style === "striped" ? styles.striped : ""} ${style === "bordered" ? styles.bordered : ""} ${hasBand ? styles.hasBand : ""}`}
          style={minTableWidth ? { minWidth: minTableWidth } : undefined}
        >
          <thead>
            {hasBand && (
              <tr className={styles.band}>
                {expandable && <th />}
                {bands.map((band, i) => (
                  <th key={i} colSpan={band.span}>{band.label}</th>
                ))}
              </tr>
            )}
            <tr className={styles.head}>
              {expandable && <th style={{ width: 40 }} aria-label="Expand" />}
              {visibleColumns.map((col) => (
                <th
                  key={col.key}
                  className={alignClass(col)}
                  style={col.minWidth ? { minWidth: col.minWidth } : undefined}
                  aria-sort={sort?.key === col.key ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}
                >
                  {col.sortable ? (
                    <button type="button" className={styles.sortBtn} onClick={() => toggleSort(col)}>
                      {col.label}
                      <span className={styles.sortMark}>
                        {sort?.key === col.key ? (sort.direction === "asc" ? "▲" : "▼") : "↕"}
                      </span>
                    </button>
                  ) : col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={styles.body}>
            {filtered.length === 0 ? (
              <tr><td colSpan={colSpan} className={styles.empty}>{emptyText}</td></tr>
            ) : displayGroups.map((group) => {
              const isCollapsed = collapsed.has(group.key);
              return (
                <React.Fragment key={group.key}>
                  {groupOption && (
                    <tr
                      className={styles.groupRow}
                      onClick={() => toggleSet(setCollapsed, group.key)}
                      title="Click to expand / collapse this group"
                    >
                      <td colSpan={colSpan}>
                        {isCollapsed ? "▶" : "▼"} {group.label}
                        <span style={{ opacity: 0.75, fontWeight: 700 }}>
                          {" "}· {group.rows.length} {group.rows.length === 1 ? "row" : "rows"}
                          {visibleColumns.filter((c) => c.total).map((col) => (
                            <span key={col.key}>
                              {" "}· {col.menuLabel ?? (typeof col.label === "string" ? col.label : col.key)}: {totalCell(col, group.rows)}
                            </span>
                          ))}
                        </span>
                      </td>
                    </tr>
                  )}
                  {!isCollapsed && group.rows.map((row) => {
                    const index = rowIndex++;
                    const key = rowKey(row, index);
                    const isOpen = expanded.has(key);
                    return (
                      <React.Fragment key={key}>
                        <tr
                          className={`${onRowClick || expandable ? styles.clickable : ""} ${rowClassName ? rowClassName(row) : ""}`}
                          onClick={() => {
                            if (expandable) toggleSet(setExpanded, key);
                            onRowClick?.(row);
                          }}
                        >
                          {expandable && (
                            <td className={styles.center} style={{ color: "var(--staff-muted, #94a3b8)", fontWeight: 900 }}>
                              {isOpen ? "▾" : "▸"}
                            </td>
                          )}
                          {visibleColumns.map((col) => (
                            <td key={col.key} className={alignClass(col)}>
                              {col.render(row, index)}
                            </td>
                          ))}
                        </tr>
                        {expandable && isOpen && (
                          <tr className={styles.expandRow}>
                            <td colSpan={colSpan}>{expandRender!(row)}</td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </tbody>
          {hasTotals && filtered.length > 0 && (
            <tfoot>
              <tr className={styles.foot}>
                {expandable && <td />}
                {visibleColumns.map((col, i) => (
                  <td key={col.key} className={alignClass(col)}>
                    {col.total ? totalCell(col, filtered) : i === 0 ? `${totalLabel} (${filtered.length})` : null}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className={styles.footerBar}>
        <span>
          കാണിക്കുന്നത് {slice.from}–{slice.to} / {filtered.length}
          {filtered.length !== rows.length ? ` (ആകെ ${rows.length})` : ""}
          {hasTotals ? " · Total filter ചെയ്ത rows-ന്റെ മാത്രം" : ""}
        </span>
        <span className={styles.spacer} style={{ flex: 1 }} />
        {slice.pageCount > 1 && (
          <>
            <button type="button" className={styles.pageBtn} disabled={slice.page <= 1} onClick={() => setPage(slice.page - 1)}>‹ Prev</button>
            <span>Page {slice.page} / {slice.pageCount}</span>
            <button type="button" className={styles.pageBtn} disabled={slice.page >= slice.pageCount} onClick={() => setPage(slice.page + 1)}>Next ›</button>
          </>
        )}
      </div>
    </div>
  );
}
