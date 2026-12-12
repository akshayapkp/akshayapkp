# Relational Database Migration Preflight

## Scope and safety

This branch is a preflight/documentation change only. It does not change application runtime behavior, Supabase data, Vercel environment variables, or production deployment settings.

The production relational schema exists, but the new relational tables are empty. The existing application still reads/writes the legacy shared JSON snapshot API and browser localStorage. Do not switch reads or writes to the relational tables until the source data has been collected, mapped, migrated, and reconciled.

## Verified production observations

- Production project: the canonical production Supabase project.
- The 16 relational tables exist with RLS enabled and are currently empty.
- `akshaya_shared_records` currently contains only two `admin-settings` records (`homepage` and `website-service`) in the inspected production snapshot. It does not currently contain the expected billing/customer/wallet shared snapshots.
- Therefore, the business records visible in the live application may still exist only in browser localStorage or in other legacy stores. A database-only migration cannot recover browser-only records.
- The application code on the inspected feature branch calls `/api/shared-storage` and synchronizes these localStorage keys:
  `managedServices`, `managedWallets`, `walletTransactions`, `managedCustomers`, `savedBillsList`, `serviceEntries`, `smart_akshaya_bills`, `performanceRecords`, `billedServicesData`, `deletedBillIds`, `deletedWalletIds`, `deletedExpenseIds`.
- The API also supports other groups including `expensesData`, `staff_attendance_logs`, `customerApplications`, and admin-only `role_feature_permissions`. These are not all necessarily present in the inspected client-side key list.
- The production `feature_permissions` table has a check constraint requiring `id = 1`. The inspected Service Entry code has a legacy permission/storage path that uses a different fixed identifier. That mismatch must be resolved against the actual current route and schema before relying on that path.

## Source-to-target mapping (proposed; validate against exported records)

| Legacy source key | Relational target | Mapping notes |
| --- | --- | --- |
| `managedCustomers` | `customers` | Preserve legacy ID; map name/mobile/email/address/remarks and available totals. Keep full original object in `legacy_payload`. |
| `managedServices` | `service_catalog` | Map name, service charge, department charge, active state, and ordering. Preserve original object. |
| `savedBillsList`, `smart_akshaya_bills`, `billedServicesData` | `bills`, `bill_items`, `bill_payments` | Deduplicate by stable bill identifier. Reconcile total, received, cash, UPI, pending amounts before insertion. Preserve unrecognized fields. |
| `serviceEntries` | `service_entries` | Map each service line and link to bill/customer/service only when stable identifiers resolve. |
| `managedWallets` | `wallets` | Preserve current balance; derive opening balance only when ledger history supports it. |
| `walletTransactions` | `wallet_transactions` | Preserve stable transaction IDs, wallet reference/name, type, amount, balance-after, timestamp, staff and bill references. |
| `expensesData` | `expenses` | Preserve legacy IDs; resolve wallet reference only when unambiguous. |
| `performanceRecords` | `staff_performance` | Preserve staff/bill references and all amount/attendance fields. |
| pending bill records | `pending_bills` | Identify exact source key and status semantics before migration. |
| salary history records | `salary_history` | Identify exact source key and payment semantics before migration. |
| business holidays/settings | `business_holidays`, `business_settings` | Identify exact source key and payload shape before migration. |
| deletion marker keys | No direct business row | Apply markers during reconciliation; do not re-import deleted entities. |
| `role_feature_permissions` | Existing `feature_permissions` or a separately designed permission model | Admin-only. Resolve the fixed-ID mismatch before changing this. |

This table is a mapping proposal, not proof that every source group exists in production.

## Required migration sequence

1. Export the complete legacy records from every browser/device that may hold business data. Include a generated timestamp, device identifier chosen by the operator, record counts, and a checksum. Never upload staff passwords or authentication secrets in this export.
2. Store immutable, access-controlled backups. Do not clear localStorage or alter the legacy store.
3. Validate JSON shape and required identifiers. Produce a dry-run report with counts, duplicates, invalid rows, missing relationships, deletion markers, and financial totals.
4. Migrate parent records first: customers, service catalog, wallets, and bills. Then child records: bill items, bill payments, service entries, wallet transactions, expenses, and performance records.
5. Use deterministic legacy identifiers and idempotent upserts. Keep each original source object in `legacy_payload`. Log per-key counts and failures in `data_migration_logs`.
6. Reconcile source and target counts and sums (bill totals, cash, UPI, pending, wallet balances, expenses, staff totals). Any unexplained difference blocks cutover.
7. Test all affected screens and workflows in Preview against a separate test dataset. Do not point Preview at Production.
8. Only after written approval, plan a controlled Production cutover with a fresh backup and rollback path. Keep legacy data intact until the new flow has passed an agreed observation period.

## Explicit blockers before implementation/cutover

- The inspected production shared-records table does not currently contain the billing/customer/wallet snapshots expected by the client sync code.
- Browser localStorage is not accessible to a server-side migration job. Each active workstation/browser must export its own data, or the app must first provide a safe authenticated export/import workflow.
- Exact shapes for pending bills, salary history, holidays, and business settings have not yet been proven from production source records.
- No relational read/write integration has been enabled. Do not claim the new tables are live application storage.
- The `feature_permissions` identifier mismatch must be fixed with a forward-compatible migration and matching code change, not by weakening or dropping the database constraint blindly.

## Acceptance criteria

- Every source key has a documented source location and export status.
- Dry-run reports have zero unexplained invalid records or duplicate identity conflicts.
- Counts and financial totals reconcile exactly (or each documented rounding exception is approved).
- Idempotent rerun produces no duplicate rows.
- All legacy payloads remain recoverable.
- Billing save/complete/print/PDF/WhatsApp, customer history, wallet balance/transactions, staff performance, pending bills, reports, and backup/restore pass Preview regression tests.
- Production remains unchanged until the explicit cutover approval.
