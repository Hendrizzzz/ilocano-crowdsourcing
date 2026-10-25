# Transit normalization implementation plan

> Execute inline with the test-driven-development and executing-plans skills.

**Goal:** Implement the owner's three requested changes: array-only transit values, compatible
application/database logic, and a guarded validation-progress reset preserving dataset rows.
**Spec:** Owner request in chat, 2026-10-26. `walking` becomes `walk`; other labels and original
transit order remain. Only transit metadata in the source file changes. No production reset.
**Architecture:** Normalize at shared domain boundaries and use a service-only normalized SQL view
over existing storage. Version the array import/start/readiness contracts so old deployments keep
working during rollout. Reset is a separate transaction script, never a migration.
**Stack:** Existing TypeScript/Zod, PostgreSQL, Vitest/PGlite; no new production dependency.

- [ ] Domain and source: observe failing array/alias/deduplication tests; implement one normalizer,
  update source values, and verify all 4,800 IDs/instructions/locations/categories are unchanged.
- [ ] Boundaries: import, repository, presentation and JSON/CSV exports use canonical arrays;
  keep deliberate legacy input compatibility and update affected fixtures and assertions.
- [ ] Database: add normalization, private view and versioned import/start/readiness functions;
  test old RPC compatibility, idempotent import, privileges and zero response mutation.
- [ ] Reset: require explicit operator confirmation, atomically clear participation/progress,
  reservations and related transient state, and assert unchanged dataset and sign-in security state.
  Test refusal, idempotency, zero dashboard/export progress and fresh five-entry allocation/save.
- [ ] Run full checks, a separate final code review, fix findings with regression tests, and release
  the non-destructive migration with its matching build. Document manual reset instructions.

Review focus: zero/single/pair arrays; alias-induced duplicates; transit ordering; legacy data
and deployments; no changed instructions or research responses; reset concurrent writers and
stale browser attempts; no accidental cascade into dataset rows; readiness blocks missing schema.
