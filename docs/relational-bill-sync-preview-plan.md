# Relational Bill Sync — Preview Implementation Plan

## Scope

Implement a server-side, idempotent sync for a completed Service Entry bill into the normalized relational tables. Work only on the Development/Preview path. Do not change Production environment variables, apply schema migrations to Production, merge to the production branch, or delete/clear browser data.

## Verified current behavior

- Service Entry keeps business data in browser localStorage and syncs whitelisted snapshots through the existing shared-storage API.
- `handleCompleteBill` creates a bill ID, customer record, service-entry rows, optional credit-ledger row, and a staff-performance row, then calls `pushCurrentLocalStorageToCentral()`.
- `handleSaveBill` creates a draft only; it must not create completed bill/payment records.
- Wallet balances and wallet transactions are updated locally by the existing `processWalletUpdates()` path before the completed bill is saved.
- The local JSON export test returned 121 services, 2 wallets, 1 customer, 1 service entry and 1 performance record. It did not include any wallet transaction rows or smart-credit bill rows for the test.

## Proposed first integration slice

Use an authenticated Next.js server route and a single Postgres RPC transaction. The RPC should be idempotent by the existing bill ID and should atomically upsert:

1. `customers`
2. `bills`
3. `bill_items`
4. `bill_payments` (cash and UPI/GPay split)
5. `service_entries`
6. `staff_performance`

For an edited bill, replace only that bill's child line/payment/service-entry records within the same transaction. Preserve the original legacy payload on each normalized row for reconciliation.

## Wallet safety — separate gated slice

Do not dual-write wallet balance mutations in the first slice. The legacy client applies wallet deductions and cash/UPI credits using its existing business rules, including wallet-selection fallbacks. Mirroring those mutations without a reviewed transaction mapping risks duplicate deductions or stale-balance overwrites when multiple PCs are in use.

Before wallet integration, map each generated legacy wallet transaction to a stable bill/item identity and implement atomic, idempotent ledger application and reversal for edited bills. Do not derive or overwrite wallet balances from a stale browser snapshot.

## Security requirements

- Require the existing signed server session; reject unauthenticated requests.
- Use the Supabase service-role key only on the server.
- Keep RLS enabled and do not grant browser roles access.
- Validate request size, IDs, numeric values, item counts and required fields.
- Do not accept staff passwords, PINs, cookies, tokens or secrets.
- Do not change existing billing calculations, wallet calculations, print/PDF, WhatsApp, save/complete/clear behavior.
- If relational sync fails after the legacy save, report a clear warning and retain the original bill; never ask the user to complete the bill again.

## Required validation before enabling

1. Apply schema and RPC migrations to the Development Supabase project only.
2. Build the Preview deployment and verify the API uses Development Supabase environment variables.
3. Complete one test bill and verify exactly one customer, bill, bill item(s), payment row(s), service-entry row(s), and performance row.
4. Retry the same bill payload and verify no duplicates.
5. Edit a test bill and verify its child rows are replaced without duplicates.
6. Test a credit bill, a fully-paid bill, multiple services, cash-only, UPI-only and split payment.
7. Reconcile bill totals against item totals and payment totals.
8. Regression-test existing Service Entry, Save Bill, Complete Bill, wallet screen, customer directory, print/PDF, WhatsApp and other existing flows.
9. Only after review and explicit approval should a separate Production rollout be considered.

## Explicitly out of scope

- Importing the uploaded local JSON into Production.
- Changing or deleting any existing Production rows.
- Switching Preview to Production.
- Enabling relational reads as the primary source of truth.
- Wallet ledger dual-write until its idempotency and edit/reversal behavior are separately verified.
- Staff credential migration.
