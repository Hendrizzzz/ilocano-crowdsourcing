# Tasks

## 1. Consent and judgment-only persistence

- [x] 1.1 Add strict agreement/version input, server-timestamped attempt receipts, idempotent legacy agreement, and server participation gates; verify fresh, refused, stale, legacy, and duplicate paths with unit and DOM tests.
- [x] 1.2 Replace response schemas and shared coverage/review rules with judgment-only contracts; verify correction integrity, strict refusal of old translation keys, cannot-evaluate behavior, and earliest completion timestamp.
- [x] 1.3 Add a forward migration for consent receipts, revised privileged allocation/submission, and translation-column retirement; verify migration over seeded translated responses, preserved research rows, SQL/domain parity, receipt gating, and public-role denial in PostgreSQL tests.
- [x] 1.4 Document migration preflight, quiesced rollout, and recovery outside Git in the migration runbook; verify earlier migrations and source dataset are unchanged.

## 2. Interface and research consumers

- [x] 2.1 Add visible research-use disclosure and unchecked consent using existing design tokens; verify agreement errors, keyboard operation, resume handling, and no extra browser persistence in DOM tests.
- [x] 2.2 Compact the landing page so full expectation cards fit at both desktop targets and reflow on mobile; verify desktop/mobile captures and no horizontal overflow.
- [x] 2.3 Remove translation inputs/choices, all option descriptions, validation subtitle and matching skeleton geometry; verify all four neutral choices, correction requirements, fresh per-entry state, and successful save/advance through DOM tests.
- [x] 2.4 Remove ENG/FIL localization controls, Filipino catalog and cookie/action mechanisms while preserving English copy and Ilocano research text; verify initial rendering with an old locale preference and remove superseded localization tests.
- [x] 2.5 Update researcher figures, review reasons, raw/validated exports and summaries for judgment-only data; verify shared-corpus agreement, all category provenance, per-response attribution, CSV/JSON round trips, and absence of translation fields.

## 3. Integration and lifecycle

- [x] 3.1 Run lint, formatting, typecheck, all unit/DOM/integration tests, production build, mechanical design detection, and strict OpenSpec validation; record actual results and resolve every failure.
- [x] 3.2 Complete an independent implementation/spec review, including consent bypass attempts and removed-field search; resolve critical findings and warnings and record the report.
- [x] 3.3 Merge Apply after required CI checks, sync current requirements on a separate reviewed PR, then archive and merge the archive PR with updated roadmap and durable methodology documentation — done: Apply merged as PR #237 (`a07cf51`), Sync merged as PR #238 (`e14aa3b`), archive in flight on this branch with the ledger at 56 archived changes, specs 29/29, and the durable methodology note in `AGENTS.md`
