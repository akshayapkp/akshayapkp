# Akshaya PKP Relational Database Migration Plan

## Safety boundary
- Work is isolated on `feature/akshayapkp-relational-database`.
- This migration file is a schema proposal only. It has **not** been applied to the Production Supabase project.
- No legacy browser data is deleted or rewritten by this phase.
- Existing `akshaya_shared_records`, `smart_contacts`, `resume_builder_resumes`, attendance, TV, affidavit, and PDF-related data remain in place.
- Do not switch application reads/writes to the new tables until the schema is reviewed, tested in a non-production database, and the migration/cutover has passed validation.

## Phase 1 schema
The migration creates normalized tables for:
- Customer master: `customers`
- Service master: `service_catalog`
- Bill headers, line items, and payments: `bills`, `bill_items`, `bill_payments`
- Service activity: `service_entries`
- Wallet master and ledger: `wallets`, `wallet_transactions`
- Expenses: `expenses`
- Staff performance and pending work: `staff_performance`, `pending_bills`
- Salary and holidays: `salary_history`, `business_holidays`
- Settings, migration tracking, and audit trail: `business_settings`, `data_migration_logs`, `audit_logs`

Every migrated business record has a `legacy_id` where appropriate and a `legacy_payload` JSONB column. The latter is a compatibility safety net: original fields are retained while typed columns support relational queries. Monetary columns use `numeric(14,2)`.

All new tables enable RLS and revoke direct `anon` and `authenticated` table privileges. Access is intended through signed server-side application routes using the Supabase service role. Never expose the service-role key to the browser.

## Initial legacy key mapping
| Existing browser key | Destination |
| --- | --- |
| `managedCustomers` | `customers` |
| `managedServices` | `service_catalog` |
| `savedBillsList`, `smart_akshaya_bills` | `bills` plus `bill_items` / `bill_payments` after source-shape inspection |
| `serviceEntries`, `billedServicesData` | `service_entries` and reconciled bill records |
| `managedWallets` | `wallets` |
| `walletTransactions` | `wallet_transactions` |
| `expensesData` | `expenses` |
| `performanceRecords` | `staff_performance` |
| `pendingBills` | `pending_bills` |
| `salaryHistory` | `salary_history` |
| `holidays` | `business_holidays` |

This is a candidate mapping, not an automatic import instruction. The final importer must inspect actual stored values and handle historical key variants, duplicates, missing IDs, and date formats before writing.

## Required rollout phases
1. Inventory all localStorage keys, actual record shapes, and data sources on each browser/computer.
2. Export and preserve a complete backup from each source browser; record counts and checksums.
3. Test this schema in a separate Supabase development project/branch, never Production first.
4. Review indexes, foreign keys, RLS, grants, and Supabase security/performance advisors.
5. Build an idempotent importer with deterministic legacy identities and per-key migration logs.
6. Import into the new tables without deleting or overwriting source localStorage.
7. Reconcile counts, IDs, bill totals, payment totals, wallet balances, expense totals, and staff performance totals.
8. Add server-side read/write APIs and move one feature at a time to relational tables while preserving existing business calculations.
9. Run Preview end-to-end tests and verify backup/restore in a separate test project.
10. Only after explicit approval, plan Production rollout and retain rollback access to legacy records.

## Known data-model cautions
- Customer details are partly synthesized from saved bills today; migration must deduplicate by a reviewed business identity, not by name alone.
- Some existing screens store both `serviceEntries` and `billedServicesData` as related representations. Do not import both as separate bill line items without reconciliation.
- Payment data may be represented as cash/GPay totals or wallet ledger transactions. Avoid generating duplicate payment rows from overlapping sources.
- Wallet current balances must be reconciled with opening balances and transactions; never recalculate or overwrite balances blindly.
- Existing staff table contains credential material. Do not copy its password column into any new table or backup.
- Existing attendance and TV records remain in their current tables and are not duplicated by this core-business migration.

## Current status
- Schema proposal committed to this feature branch.
- Not applied to Supabase.
- No application feature has been cut over.
- No legacy data has been imported or deleted.
