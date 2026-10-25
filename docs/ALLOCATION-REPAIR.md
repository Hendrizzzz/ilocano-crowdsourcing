# Allocation compatibility and startup repair — 2026-10-25

Production had `allocate_validation_batch_v3`, while PR #247 changed the application to call
v5. PostgREST refused the missing function with PGRST202. PR #248 restores the complete v3
application contract before promoting this optimization. Clean-database tests alone did not
detect a migration missing from the hosted database.

The new public start path performs two database calls: the existing shared quota check, then
`start_validation_batch_v1`. The quota transaction commits first because its network-origin
advisory lock must not span allocation for an entire classroom sharing Wi-Fi. The start RPC
checks screening and consent, resumes pending work or allocates, and returns the first stored
entry. No profile, recovery, batch, answer-list or dataset readback requests follow it.

The start transaction serializes retries for the same attempt, rather than all participants.
A lost HTTP acknowledgment can be retried to recover the same pending batch. Recovery renews
pending leases atomically; if another attempt holds any of them, partial renewals roll back
and the participant receives different eligible work. Prior batches and responses remain. Direct batch-URL reloads use the same lease-renewal
arbitration before reading a sentence; reclaimed work returns to allocation.

Allocation v6 uses pooled completion, randomized selection with `SKIP LOCKED`, primary-key
reservation arbitration and ordered claim locking. It restores the exact JavaScript whitespace
set and returns ordered `transit_modes` pairs. Five entries and the 1,800-second lease remain
configured as before. Contention is retriable and distinct from exhaustion. No heartbeat is
introduced, so reservation protection remains time-bounded by that lease.

## Release order

1. Keep the deployed v3-compatible application serving traffic.
2. Apply the two missing October 24 migration files unchanged, in filename order, each in
   its own transaction. These install indexes and the historical v5 function; public traffic
   continues to use v3, never the faulty historical v5.
3. Apply `20261025100000_atomic_validation_start.sql`, then
   `20261025110000_allocation_readiness.sql`, each in its own transaction.
4. Verify service-role execute permissions and anonymous/authenticated refusal, PostgREST
   schema visibility, `allocation_readiness_v1()` and a rollback-only allocation probe.
5. Promote the matching application only after CI and the disposable concurrency job pass.
   Production builds call readiness through PostgREST and fail if the contract is absent.
6. Verify the deployed commit, Seoul function execution, and unchanged exports. Preserve
   the v3 application commit as the rollback target; forward schema changes retain v3.

`vercel.json` selects Seoul (`icn1`) near the existing Seoul Supabase database. It does not
move the database or change static asset delivery.

## Verification scope

Unit, DOM and PGlite tests cover the application contract and methodology. The CI job
`allocation concurrency (40 and 100 starts)` additionally uses disposable PostgreSQL 17
and PostgREST with 20 database connections. Both empty and 4,800-response fixture corpora are tested, with full allocation RPC
EXPLAIN ANALYZE comparisons against v3. Forty and 100 logical participants start together
under one origin quota, with five disjoint entries each. Ten simultaneous requests from one
attempt must resolve to one batch. No production credential or human response is used.

Its artifact records p50/p95/p99 including both HTTP calls and connection-pool queueing.
This measures the isolated CI database path. It does not measure Supabase Free CPU contention,
Internet latency, Vercel cold starts or participant browser latency, and is not a two-second
production guarantee. Local PGlite has one serialized connection and does not prove concurrency.
