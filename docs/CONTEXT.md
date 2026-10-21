> Current update (2026-10-22): `consent-and-judgment-only-validation` retires research
> translations and ENG/FIL localization, adds explicit versioned attempt consent, and
> changes collection completion to one valid judgment with any required correction.
> Earlier bilingual descriptions and measurements below are historical context.
> See `docs/CONSENT-MIGRATION.md` and the current OpenSpec change/specs.

# Repository Context Map

A map of this repository: what lives where, how the pieces connect, and where to look for the
thing you want to change.

**This is an orientation document, not a specification.** The behavioral source of truth is
`openspec/specs/`. The progress ledger is `docs/ROADMAP.md`. The durable engineering rules are
`AGENTS.md`. This file answers only "where is it?".

Read this once end to end, then use the routing tables at the top of each section as an index.

---

## 1. How to use this map

| You want to… | Go to |
| --- | --- |
| Change what the app does | §5 Capabilities → the owning capability's `spec.md` → then `openspec/changes/` |
| Add or change a screen | §4 Application tree, then the `src/app` route table in §4.1 |
| Change the database | §7 Database map |
| Change the dataset import | §7, `20261003120000` and `20261005120000` and `20261007120000`; then `src/lib/dataset/` |
| Change the interface wording | `src/lib/i18n/copy.ts` (the whole EN + FIL catalog lives in one file) |
| Change the visual design | `docs/DESIGN-SYSTEM.md`, then `src/styles/globals.css` and `src/components/ui/` |
| Understand what the project has already decided | `docs/ROADMAP.md` (including the 55-row archived-change table) |
| Understand a rule you must not break | `AGENTS.md`, then the capability spec that owns it |
| Know what the tests actually prove | §8 Test map |
| Deploy | `docs/PRODUCTION-DEPLOYMENT-CHECKLIST.md` |
| Know what is still missing | §11 Known gaps and open work |

---

## 2. Top-level tree

| Path | What it is | Owner |
| --- | --- | --- |
| `README.md` | Orientation: what the project is, how to run it, what is not done | This repo |
| `AGENTS.md` | Durable engineering rules: boundaries, privacy invariants, testing discipline, measurement conventions | This repo |
| `docs/` | The four long-form documents: roadmap ledger, design system, deployment checklist, and this map | This repo |
| `data/` | The immutable synthetic dataset. One file. Content-hash protected | Research artifact — **never edited** |
| `src/` | The application. Next.js App Router, `app` / `components` / `lib` / `schemas` / `styles` | Product code |
| `tests/` | Three Vitest projects: `unit`, `dom`, `integration`, plus `fixtures/` and `tools/` | Product code |
| `supabase/migrations/` | 16 plain-PostgreSQL migration files, applied in filename order | Database |
| `scripts/` | `import-dataset.ts`, `export-research.ts` — the two operator entry points | Operator tooling |
| `openspec/` | `specs/` (in force), `changes/` (an active change, if any, plus `archive/`), `config.yaml` | Specification workflow |
| `.agents/skills/` | OpenSpec-generated skills. **Generated — never hand-edited** | OpenSpec CLI |
| `.github/workflows/verify.yml` | CI: lint, format, typecheck, unit, integration, build, plus the dataset guard job | CI |
| `research-backup-2026*`, `research-export-2026*` | Dated research backups and one clean export, kept in-tree as evidence | Research artifact — **never edited** |
| `openspec/changes/archive/` | 55 completed changes, each with its proposal, design, tasks, and deltas | History |

### 2.1 What is deliberately not here

- **No ORM.** Supabase client libraries plus explicit repository modules. Do not add one.
- **No test framework beyond Vitest.** Three projects, split by what the test needs to touch.
- **No tracking, analytics, or error-monitoring vendor.** Not justified by the research design.
- **No middleware.** The researcher authorization decision lives in a layout on the server, and
  one place is better than two.
- **No local Supabase runtime.** The integration suite boots a PGlite/WASM PostgreSQL instead.

---

## 3. The system in one picture

```
data/merged-ilocano-synthetic-data.json        (immutable, SHA-256 protected)
        │
        │  scripts/import-dataset.ts → src/lib/dataset/{synthetic-source,import-dataset,supabase-sink}.ts
        ▼
   dataset_entries  ──────────────────────────────────────────┐
                                                            │
   validators (anonymous attempt)  ──────────────────────┐  │
        │  src/lib/validators/                        │  │  │
        │  src/lib/domain/anonymous-validator-id.ts   │  │  │
        ▼                                             │  │  │
   screening gate  src/lib/validators/{enrollment,public-throttle}.ts
        │                                             │  │  │
        │  allocation  src/lib/allocation/            │  │  │
        │  + RPC allocate_validation_batch_v1         │  │  │
        ▼                                             │  │  │
   validation_batches + batch_entries  ──────────────┘  │  │
        │                                             │  │  │
        │  src/lib/validation/{session-service,session,...}         │  │
        ▼                                             │  │  │
   validations  (judgment + optional correction + optional translations)
        │                                             │  │  │
        │  export  scripts/export-research.ts         │  │  │
        │  src/lib/export/{records,validated,csv,documents,web-download}.ts
        ▼                                             ▼  ▼  ▼
   validations.json/.csv, summary.json,        researcher dashboard
   validated-dataset.json/.csv                 src/app/researcher/(protected)/
```

Two side channels that never touch research data:

- `src/lib/ops/` — operational monitoring. Durable aggregate counters, five-minute windows,
  truncated-digest dedupe, and an aggregate-only webhook. Records no correction, no translation,
  no sentence text, no raw identifier, no IP.
- `src/lib/abuse/` — refusal diagnostics for the public surface. One server log line per refusal,
  digest-only, with the participant-facing response byte-identical to the pre-existing refusal.

---

## 4. Application tree

```
src/
├── app/                  routes. The whole surface area.
├── components/
│   ├── i18n/             locale switcher
│   ├── onboarding/       resume-validator
│   ├── ui/               badge, button, card, field, progress — the design-system primitives
│   └── validation/       answer-option, answer-option-styles, entry-card,
│                         validation-page-shell, validation-skeleton
├── lib/
│   ├── abuse/            public refusal diagnostics
│   ├── admin/            researcher area: auth, session, guard, dashboard, refusal
│   ├── allocation/       coverage-aware batch allocation
│   ├── dataset/          synthetic source parsing, import, Supabase sink
│   ├── domain/           pure domain logic — no I/O, no framework
│   ├── env/              client and server environment validation
│   ├── export/           research export: raw records, validated set, CSV, ZIP
│   ├── i18n/             the EN + FIL copy catalog and the locale cookie
│   ├── ops/              operational monitoring: taxonomy, recorder, dispatch, beacon
│   ├── repositories/     repository interfaces + Supabase implementations
│   ├── server/           write-intake boundary (re-parse every write payload)
│   ├── styles/           class-name helper
│   ├── supabase/         browser / server / admin client construction
│   ├── validation/       the validation experience: session, save queue, flows, actions
│   └── validators/       anonymous identity, enrollment, onboarding, throttling
├── schemas/              Zod schemas: batch, dataset, researcher, validation, validator
└── styles/globals.css    Tailwind v4 theme and the global surface
```

### 4.1 Route table

| Route | File | Role |
| --- | --- | --- |
| `/` | `app/page.tsx` | Landing. No identifier, no counters, no research content |
| `/start` | `app/start/page.tsx`, `app/start/screening-form.tsx` | Ilocano proficiency screening |
| `/ready` | `app/ready/page.tsx` | Enrollment confirmation. Echoes nothing about the profile |
| `/validate` | `app/validate/page.tsx`, `app/validate/start-batch.tsx` | Batch orchestration, then the first entry rendered in place |
| `/validate/[batchId]` | `app/validate/[batchId]/` | The validation screen, the owned-session gate, the finished-batch screen, the loading skeleton |
| `/researcher/sign-in` | `app/researcher/sign-in/` | Researcher sign-in |
| `/researcher` | `app/researcher/(protected)/` | Protected dashboard, overview, operational panel |
| `/researcher/entries/[id]` | `app/researcher/(protected)/entries/[id]/` | Protected per-entry review |
| `/researcher/export` | `app/researcher/(protected)/export/route.ts` | Protected ZIP download |
| `POST /api/validation-responses` | `app/api/validation-responses/route.ts` | Response persistence |
| `POST /api/ops-beacon` | `app/api/ops-beacon/route.ts` | Retry-exhaustion beacon, digest only |

### 4.2 The three layer rule

```
route / component  →  lib/* service  →  lib/repositories  →  Supabase
   (presentation)      (domain)           (persistence)
```

A client component never imports `server-only`, `@supabase/supabase-js`, or the service-role
environment module. `sadino/no-privileged-imports` in `eslint.config.mjs` fails the build on a
violation, and the rule is separator-normalized so it fires on Windows paths too.

Pure domain logic lives in `src/lib/domain/` and in the `*-core.ts` files under
`src/lib/<area>/`: no I/O, no framework, no database. Those are the units the `unit` project tests
directly, and the reason the suite is fast.

---

## 5. Capabilities

28 capabilities are in force in `openspec/specs/`. Each is a directory with a `spec.md` holding
requirements (`### Requirement:`) and scenarios (`#### Scenario:`).

### 5.1 Foundations and boundaries

| Capability | Req | Scen | Owns |
| --- | --- | --- | --- |
| `application-foundation` | 5 | 12 | Project shape, tooling, configuration |
| `design-system` | 6 | 20 | Tokens, answer-option neutrality, accessibility contract |
| `domain-contracts` | 8 | 35 | The evaluation, correction, and translation rules |
| `data-access-boundary` | 5 | 15 | Server-authoritative writes, untrusted-input rejection, repository seam |
| `consistency-guards` | 3 | 12 | Cross-consumer agreement, ledger consistency |
| `research-schema` | 16 | 64 | The six research tables, constraints, RLS posture |

### 5.2 Data and dataset

| Capability | Req | Scen | Owns |
| --- | --- | --- | --- |
| `dataset-import` | 5 | 23 | Parsing the synthetic source, idempotent import, immutability |
| `entry-completion` | 3 | 12 | Pooled per-entry completion |

### 5.3 The participant experience

| Capability | Req | Scen | Owns |
| --- | --- | --- | --- |
| `validator-onboarding` | 12 | 41 | Screening, enrollment, the anonymous attempt |
| `participation-attempt` | 5 | 18 | The attempt as the unit of participation, session-scoped storage |
| `batch-allocation` | 8 | 40 | Coverage-aware, randomized, server-authoritative allocation |
| `batch-routing` | 5 | 16 | Batch URL serialization and parsing |
| `validation-start` | 6 | 22 | The single-round-trip start orchestration |
| `validation-experience` | 9 | 49 | The validation screen, correction, translation choice, saving |
| `validation-transition` | 5 | 30 | Pacing, skeletons, loading transitions |
| `response-persistence` | 10 | 25 | The single-round-trip response write and its retry semantics |
| `batch-completion` | 6 | 20 | The finished batch and the continue/finish decision |
| `batch-recovery` | 7 | 22 | Resuming an interrupted batch |
| `interface-localization` | 9 | 29 | The ENG/FIL interface switcher — presentation only |

### 5.4 The researcher area

| Capability | Req | Scen | Owns |
| --- | --- | --- | --- |
| `researcher-admin-access` | 11 | 38 | Authentication, session, authorization, refusal |
| `researcher-dashboard` | 10 | 33 | Coverage, diagnostics, attempt figures |
| `research-export` | 11 | 39 | The validated dataset derivation and its two figures |
| `researcher-export-download` | 4 | 9 | The ZIP download and its per-request session check |
| `signin-refusal-diagnostics` | 1 | 3 | One server log line per sign-in outcome |

### 5.5 Operations and security

| Capability | Req | Scen | Owns |
| --- | --- | --- | --- |
| `browser-security-headers` | 1 | 2 | The five global hardening headers |
| `content-security-policy` | 1 | 3 | The enforced CSP |
| `privacy-safe-security-observability` | 2 | 5 | Refusal diagnostics with digest-only identifiers |
| `operational-monitoring` | 3 | 4 | Durable counters, windows, thresholds, aggregate-only alerts |

**Totals: 28 capabilities, 177 requirements, 641 scenarios.** Re-derive with:

```bash
openspec validate --specs --strict    # expects "Totals: 28 passed, 0 failed (28 items)"
```

### 5.6 The change lifecycle

```
openspec/
├── specs/<capability>/spec.md        in force. The behavioral source of truth
└── changes/
    ├── <active-change>/               proposal.md, design.md, tasks.md, specs/**/spec.md
    └── archive/YYYY-MM-DD-<change>/   55 completed changes
```

Lifecycle, one stage per pull request, merge commits only:

| Stage | Branch | Produces |
| --- | --- | --- |
| Propose | `docs/<scope>-proposal` | `proposal.md`, `design.md`, `tasks.md`, deltas |
| Apply | `feat/<scope>` | The implementation, plus a verification pass |
| Sync | `docs/<scope>-spec-sync` | Deltas copied into `openspec/specs/` |
| Archive | `chore/archive-<scope>` | The change moved to `archive/`, the ledger updated |

A change may set `skip_specs: true` in its `.openspec.yaml` when it is documentation-only. The
archived `roadmap-readiness-reconciliation` change is an example.

---

## 6. Repository rules worth knowing before you touch anything

These are enforced somewhere. The enforcement is named so you can find it.

| Rule | Enforced by |
| --- | --- |
| The synthetic dataset never changes | `tests/integration/immutable-dataset.test.ts` (own CI job) and the content hash |
| A client component never imports privileged server code | `sadino/no-privileged-imports` lint rule |
| Every write payload is re-parsed before persistence | `src/lib/server/write-intake.ts` |
| The interface copy catalog holds every rendered string | `src/lib/i18n/copy.ts`, with a key-set parity test |
| The answer options are styled neutrally | `docs/DESIGN-SYSTEM.md` §3, asserted in rendered markup |
| The ledger's counts match the archive directory | `tests/unit/ledger-integrity.test.ts` |
| No attempt identifier is a person count | `participation-attempt` capability, `AGENTS.md` |
| No research value is mutated by localization | `interface-localization` capability |

---

## 7. Database map

`supabase/migrations/` holds 16 plain-PostgreSQL files applied in filename order, one transaction
per file. Three rules are load-bearing and are written down in `supabase/migrations/README.md`:
plain PostgreSQL only, `auth.uid()` only inside an RLS policy, and no transaction control. Read
that file for the rules, not for the inventory — its "Current contents" table lists 4 of the 16
files. The table below is the full list.

| File | Creates or changes |
| --- | --- |
| `20260930120000_research_schema.sql` | The six research tables, their constraints and indexes, and deny-all RLS on all six |
| `20260930160000_required_bilingual_translations.sql` | Replaces the optional translation pair with two required ones. **Refuses rather than repairs** if an evaluable row already exists |
| `20260930190000_allocation_batch_positions.sql` | `batch_entries.position` and its constraints. Refuses rather than renumbering pre-existing rows |
| `20261001120000_validation_batches_created_at.sql` | `validation_batches.created_at`, its backfill, and the access path recovery reads order by |
| `20261002120000_researcher_signin_attempts.sql` | `researcher_signin_attempts` and its record/clear functions |
| `20261003120000_dataset_entries_import.sql` | `dataset_entries_import` — one atomic, instruction-preserving upsert |
| `20261004120000_dataset_entries_import_guard.sql` | Import guard |
| `20261004130000_entry_reservations.sql` | `entry_reservations` plus the `claim_entry_reservations` / `release_entry_reservation` lease functions |
| `20261004140000_rpc_execute_hardening.sql` | Explicit `EXECUTE` revokes on the privileged RPCs |
| `20261004150000_translation_choice_allowance.sql` | Per-response translation choice: each translation independently absent-or-non-blank |
| `20261005120000_merged_dataset_provenance.sql` | `dataset_entries_import_v2` — source-local ids, category names, versioned import |
| `20261006120000_source_entry_id_range_800.sql` | `source_entry_id` range 1..800 for the revised corpus |
| `20261007120000_double_transit_mode.sql` | `dataset_entries_import_v3` — Double Transit Mode pair storage |
| `20261007130000_allocate_validation_batch.sql` | `allocate_validation_batch_v1` — select, claim, persist in one call |
| `20261008120000_submit_validation_response.sql` | `submit_validation_response_v1` — resolve, verify, insert, release |
| `20261009120000_operational_monitoring.sql` | `operational_events` and `operational_alerts`, deny-all RLS |

**Not yet applied to the hosted project:** `20261009120000_operational_monitoring.sql`. See §11.

### 7.1 The research tables

| Table | Holds |
| --- | --- |
| `dataset_entries` | The canonical imported entries, with `source_payload` provenance |
| `validators` | Anonymous attempts. No account, no email, no fingerprint |
| `validation_sessions` | Per-attempt session state |
| `validation_batches` | A batch, its attempt, and its creation instant |
| `batch_entries` | The ordered membership of a batch |
| `validations` | The research response: judgment, optional correction, optional translations |

Two side tables outside the research set: `entry_reservations` (ephemeral assignment leases) and
`researcher_signin_attempts` (a durable sign-in counter), plus the two operational-monitoring
tables.

---

## 8. Test map

Three Vitest projects, split by what the test needs to touch. The split is in
`vitest.config.ts` and the reasoning is in the comment at the top of that file.

| Project | Environment | Files | Tests | What it proves | What it does not prove |
| --- | --- | --- | --- | --- | --- |
| `unit` | `node` | 112 | 2105 | Domain contracts, the integrity rules, the repository seam, rendered-markup accessibility, catalog key-set parity, the ledger guard | Anything needing a database, a network, or a browser |
| `dom` | `happy-dom` | 12 | 137 | That a click reaches a handler, that pending state is observable, that the save queue retries and flushes | Layout, contrast, focus order, a real viewport. It is a synthetic DOM |
| `integration` | `node` + PGlite | 18 | 305 | That a real PostgreSQL engine accepts the production migrations, enforces the constraints, applies the RLS posture, and round-trips the dataset import | Supabase Auth, Storage, Realtime, and PostgREST behaviour |

`tests/integration/immutable-dataset.test.ts` is the dataset guard and runs in its own CI job
(1 file, 7 tests). It is also inside the integration project, so it is counted in the 18 / 305
above.

`tests/fixtures/` holds shared fixtures and helpers (`alias-resolver.mjs`, `register-alias.mjs`,
`write-capable-sample.ts`); `tests/tools/` holds one test-side tool
(`rederive-shell-worklist.mjs`). The validation-session component itself is a route component at
`src/app/validate/[batchId]/validation-session.tsx`, not a library module.

### 8.1 The local-versus-CI caveat

The integration project currently exits **1** on a Windows development machine while every file
and every test passes. The cause is one systematic unhandled error,
`[vitest-worker]: Timeout calling "onTaskUpdate"`, reproduced across four consecutive local runs
including a solo run, and absent on CI Linux. It is a worker-RPC artifact of the heavy PGlite
import tests, not a test failure, and it changes no figure. `AGENTS.md` records it in full.

---

## 9. Where the evidence lives

| You want to know… | Read |
| --- | --- |
| What stage the project is at | `docs/ROADMAP.md` → `## Project Status` |
| What every archived change did | `docs/ROADMAP.md` → `### Archived Changes` table |
| What is blocked and why | `docs/ROADMAP.md` → `### Active Blockers` |
| The readiness verdict and its evidence | `docs/ROADMAP.md` → `Next eligible objective` row |
| How a figure was measured | `AGENTS.md` → the `Verified project tools` tables |
| Why a design decision was made | The change's `design.md` under `openspec/changes/archive/` |
| What a requirement says precisely | `openspec/specs/<capability>/spec.md` |

### 9.1 How to re-derive a figure rather than inherit it

This repository's standing rule: **an enumeration is a claim to be re-derived, not a fact to be
inherited.** The ledger's counts are re-derived from their instruments, and the ledger-integrity
test exists to catch a stale one:

```bash
openspec validate --specs --strict                        # 28 capabilities
pnpm exec vitest run --project unit tests/unit/ledger-integrity.test.ts
(Get-ChildItem openspec/changes/archive/ -Directory).Count  # 55 archived changes
```

---

## 10. Vocabulary

| Term | Meaning |
| --- | --- |
| **Attempt** | One anonymous server-minted identity, created at screening, held in session-scoped browser storage, retired by the Finish control. The unit of participation. **Not a person.** |
| **Entry** | One dataset instruction in `dataset_entries` |
| **Batch** | A server-selected, coverage-aware, randomized set of entries, up to 10 |
| **Judgment** | The validator's evaluation of an entry: correct and natural, correct but unnatural, incorrect, or cannot confidently evaluate |
| **Correction** | The validator's replacement Ilocano sentence, required when the judgment calls for it |
| **Research translation** | Validator-authored English and/or Filipino translation of the validated sentence. Optional, per response |
| **Interface localization** | The ENG/FIL switcher for the public site. Presentation state only; never touches a stored research value |
| **Completion** | Pooled per entry: a valid judgment plus a covering English translation plus a covering Filipino translation, possibly from three different responses |
| **Category** | One of the six dataset blocks of 800 entries |
| **Phase 11** | Production crowdsourcing, per the roadmap's phase model |

---

## 11. Known gaps and open work

The recorded verdict is **NOT READY FOR PHASE 11 DISTRIBUTION**. Two operator-side gaps, both
described in `docs/ROADMAP.md` with their evidence:

1. `supabase/migrations/20261009120000_operational_monitoring.sql` is merged but not applied to
   the hosted project. A read-only service-role `GET` returns 404 for `operational_events` and
   `operational_alerts` while `dataset_entries` returns 200. Until it is applied, no production
   counter can fire.
2. `OPS_ALERT_WEBHOOK_URL` is unset. The researcher dashboard's operational panel is the only
   alert surface until it is configured.

Open work beyond those:

- **No human has visually reviewed a screen.** Every browser-level check in this repository is
  automated. A person opening the app is still an outstanding step.
- **The pilot has not run.** Phase 10 and Phase 11 have not begun.
- **Adjudication is not built.** The dashboard reports disagreement; the method for resolving it is
  a thesis decision, and nothing in the code silently majority-votes.

---

## 12. Related documents

| Document | Read it for |
| --- | --- |
| `README.md` | Orientation and quick start |
| `AGENTS.md` | The rules. Boundaries, privacy invariants, testing discipline, measurement conventions |
| `docs/ROADMAP.md` | The progress ledger and the archived-change history |
| `docs/DESIGN-SYSTEM.md` | Tokens, answer-option neutrality, the accessibility contract |
| `docs/PRODUCTION-DEPLOYMENT-CHECKLIST.md` | Owner-run deployment and Phase 11 operations |
| `supabase/migrations/README.md` | Migration rules, and why one migration refuses instead of repairing |
