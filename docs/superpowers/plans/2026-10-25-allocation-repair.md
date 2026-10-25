# Allocation Repair Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this approved plan task by task.

**Goal:** Restore allocation, then reduce first-sentence startup work while preserving research integrity.
**Architecture:** First restore the shipped v3 application contract. Then use a versioned atomic
start-or-resume RPC with stored entry projection and durable, exclusive reservations.
**Tech Stack:** Next.js/TypeScript, Supabase/PostgreSQL, pnpm, Vitest, PGlite, disposable PostgreSQL CI service.
**Spec:** `docs/superpowers/specs/2026-10-25-allocation-repair-design.md` (chat-approved design).

## Global Constraints

- No OpenSpec; use `fix/` branches. Preserve committed migration history.
- Five entries, 1,800-second leases, consent `2026-10-22-v2`, pooled three-pillar completion.
- Optional research translations remain; website localization remains removed.
- Browser retains only its session attempt identifier. Service-role credentials stay server-only.
- No fabricated production responses; load fixtures exist only in disposable databases.

## Review Focus

- A deployed function is absent although clean-database CI is green: test the real adapter on v3-only schema.
- A committed allocation loses its HTTP acknowledgment: retry must resume, not create another batch.
- An old batch's expired lease has another holder: never present that holder's pending entry.
- Double Transit Mode and unusual nonblank text: retain ordered pairs and exact JS whitespace semantics.
- A classroom start burst: distinct active batches must be disjoint; contention must not claim study exhaustion.

## Task 1: Restore availability

Files: allocation service, batch repository/interface, entry projection and corresponding unit tests;
new `tests/integration/allocation-v3-compatibility.test.ts`.
Interface: `allocate(AllocateBatchInput): Promise<readonly {entryId:string;position:number}[]>`,
with the existing read-back/projection service restoring the original domain result.

Completed as PR #248; v3-only regression, 2,479 tests, build and CI passed; production deployed.

- [ ] Add a v3-only real SQL fixture and invoke the production repository; observe missing-function failure.
- [ ] Restore the four application files to the pre-247 contract and corresponding regression fixtures.
- [ ] Verify allocation/recovery, all categories, ownership and consent; run static checks, complete suites and build.
- [ ] Independently review, create/attach PR, merge after CI, verify deployed v3 compatibility without research writes.

## Task 2: Correct allocation SQL

Files: new forward migration; allocation repository/interface; integration parity and payload tests.
Interface: `allocate_validation_batch_v6(text,text,integer,integer,timestamptz)` returns stored placements,
scalar transit mode and `entry_transit_modes text[]`. No source payload.

- [ ] Add failing regression cases for whitespace, ordered transit pairs, competing claims and no eligible entries.
- [ ] Implement canonical pooled predicates, deterministic lock acquisition, bounded backfill and skip-locked selection.
- [ ] Keep original batch/response history untouched; prove privileges, reservations and all category projections.
- [ ] Commit corrected SQL and adapter only after RED/GREEN evidence.

## Task 3: One-call start or resume

Files: new forward migration, start repository/service boundary, action wrapper and unit/DOM tests.
Interface: `start_validation_batch_v1` accepts attempt, minted batch identity, configured size/TTL,
timestamp; returns one status object with the existing first-entry presentation.
The existing shared quota RPC commits separately before start so its origin lock does not span allocation.
Normal startup returns `started`/`resumed`, while `busy` and `exhausted` remain distinct.

- [ ] Add failing tests for duplicate starts, lost acknowledgment, expired/reclaimed leases, and absence of follow-up reads.
- [ ] Combine consent/screening/recovery/allocation and presentation in one transaction with per-attempt locking.
- [ ] Reacquire recovery leases atomically; skip recovery work currently held elsewhere; preserve prior records.
- [ ] Replace redundant application queries, preserve UI controls, and handle temporary busy/retry honestly.
- [ ] Run focused and complete verification; commit.

## Task 4: Measured release

Files: region configuration, deployment-readiness script/RPC, real PostgreSQL benchmark and CI workflow, report.
Interface: readiness returns the required contract identifier/permission status without research data;
benchmark produces counts, overlaps, failures, p50/p95/p99 and scope limitations.

- [ ] Test readiness failure and 40/100 concurrent logical requests using multiple real PostgreSQL connections.
- [ ] Configure Seoul functions and production preflight; add only plan-supported indexes based on actual plans.
- [ ] Verify migrations on a scratch database and preserve all five export documents for a fixed corpus.
- [ ] Independently review; apply existing prerequisites unchanged, then forward corrections while v3 still serves traffic.
- [ ] Verify hosted readiness, merge after CI, verify production refusals/read-only checks and record performance limits.
