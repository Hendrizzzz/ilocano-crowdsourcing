# Implementation verification

Independent source/spec review: PASS at `4990e64`, by a separate read-only verifier.
The reviewer found no remaining implementation/spec gap in the bounded recheck.
The review did not execute tests or claim hosted verification.

Repairs before acceptance: restored meaningful failure-message and malformed stored-ID
checks; labelled mechanical export records `adjudication_status: pending`; moved the
historical blank-correction guard before every schema mutation; preserved
`consent_required` through the browser transport and returned HTTP 403 instead of a
retryable failure. Tests exercise the consent link without retiring the attempt.

Local checks on 2026-10-22: lint, formatting, and typecheck passed. Unit suite:
113 files / 1814 tests passed, with the final HTTP refusal table also rerun (10 tests).
DOM suite: 12 files / 155 tests passed. The full PostgreSQL suite initially exposed
one outdated missing-relation expectation after moving the guard; the assertion now
names `public.validations`, the first required relation. Its final run and CI/build
results are recorded below when complete.

Browser inspection used the running application. At both 1920×1080 and 1440×900,
the hero description/button appear below the title and all three cards end at
y=753.11 (including ample space for the offset shadow). At 390×844 and 320×568,
the cards stack and the document has no horizontal overflow. The 320px screening
screen also has no horizontal overflow and its consent checkbox starts unchecked.
Captures are saved outside Git in the task visualization folder. No research
response or consent was submitted during browser verification.

The final mechanical design scan of `src/app/page.tsx` returned no deterministic
issues. This is a bounded detector result, not a substitute for the browser check.
Strict OpenSpec validation passed. Earlier migration files and source research
data are unchanged.

Hosted preflight succeeded with the refreshed token: 38 attempts, 100 responses,
zero populated translation fields. Private research/schema snapshots and rollout
tooling are outside Git. Application of the forward migration and production
verification are recorded in `docs/CONSENT-MIGRATION.md` after execution.

Final local PostgreSQL run: 19 files / 313 tests passed. Production build completed
with all 12 pages generated. The final CI run and hosted rollout are separate
external checks and will be recorded with their actual outcomes.

Apply CI run `39636210738` passed with the same 113/1814 unit, 12/155 DOM,
19/313 PostgreSQL counts and production compilation. Apply PR #237 merged as
`a07cf51`; hosted migration, preservation comparison, live privilege/refusal
checks, production deployment and exact permission restoration passed. See the
runbook execution record. A rollback-only hosted probe also verified successful
receipt, allocation, persistence and idempotent retry.

Sync review found obsolete bilingual copy obligations outside the original
retirement blocks. The interface, finished-card and recovery-offer deltas now
explicitly retire them while keeping English copy guards, neutral controls,
checkpoint behavior and the configured five-entry batch. Four obsolete Purpose
paragraphs were reconciled directly with the approved methodology. Historical
supersession notes and archived files remain unchanged.
