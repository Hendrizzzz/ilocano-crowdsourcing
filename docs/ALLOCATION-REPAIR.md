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
   `20261025110000_allocation_readiness.sql`, then
   `20261025130000_inline_allocation_text_predicate.sql`, each in its own transaction.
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

## Recorded measurements

[CI run 40202867171](https://github.com/edisonmalasan/ilocano-crowdsourcing/actions/runs/40202867171),
application commit `ec87384`, disposable PostgreSQL/PostgREST with pool size 20 and one
additional listener connection. Times below include both startup HTTP calls and queueing.

| Stored fixture responses | Simultaneous starts | p50 | p95 | p99 | Failures / overlaps |
| --- | --- | --- | --- | --- | --- |
| 0 | 40 | 612 ms | 696 ms | 697 ms | 0 / 0 |
| 0 | 100 | 705 ms | 1,333 ms | 1,340 ms | 0 / 0 |
| 4,800 | 40 | 690 ms | 875 ms | 876 ms | 0 / 0 |
| 4,800 | 100 | 1,282 ms | 2,106 ms | 2,116 ms | 0 / 0 |

Ten concurrent retries of one attempt produced one batch. Across all four distinct-attempt
bursts, assignments were disjoint. Fixture responses exist only in that disposable service.

Interleaved full-allocation `EXPLAIN ANALYZE` samples on that same runner measured SQL median
18.638 ms for v3 and 19.395 ms for v6 with 4,800 responses. Thus v6 is not claimed to have faster
SQL than v3: its benefits are safe concurrent selection, stored entry projection, and removing
application round trips. The earlier v6 text helper prevented SQL inlining and incurred substantial
per-response call overhead; the forward fix qualifies `pg_catalog.btrim` and allows inlining,
while retaining the exact whitespace set and service-only permission. An optimizer regression
checks the actual plan as well as functional whitespace parity.

Hosted verification applied the two original prerequisite files and three forward repairs.
Digests of all six research tables were unchanged across migration and rollback-only positive
allocation/resume checks. No test response was inserted. The fixed corpus of 4,800 entries and
124 existing responses produced byte-identical versions of all five export documents; a signed
live dashboard ZIP matched the repository export. This is preservation evidence, not a claim
that 124 attempts identify 124 people.

Execution decisions: reuse the established checkout on `fix/` branches; execute the approved
plan inline without OpenSpec; keep the quota transaction separate to avoid a shared-origin
allocation lock; use ephemeral PostgreSQL CI because the local Docker daemon is unavailable;
repair both start and direct-URL recovery; treat populated-corpus measurement as a release
requirement. Remaining limits are the existing 30-minute lease and unmeasured production
Free-tier/browser latency, including cold starts and shared CPU contention.
