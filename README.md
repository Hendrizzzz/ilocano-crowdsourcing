# Sadino Crowdsourcing Validation Platform

A research web application for crowdsourced validation of a synthetic Ilocano local-navigation
dataset.

Anonymous validators explicitly agree to research data use, screen themselves for Ilocano proficiency,
receive a coverage-aware batch of dataset entries, judge each entry, and supply a correction when
the judgment calls for one. They can then translate into English, Filipino, both, or skip.
A protected researcher area reports coverage, inspects
disagreements, and exports the research data. Nothing in the public flow identifies a participant.

| Field              | Value                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------- |
| Repository         | https://github.com/edisonmalasan/ilocano-crowdsourcing                                                   |
| Deployment         | https://sadino-web.vercel.app (Vercel)                                                                   |
| Stack              | Next.js 16.3.6 (App Router), React 19.2.8, TypeScript 5.9.3, Tailwind CSS v4, Zod 4, Supabase PostgreSQL |
| Toolchain          | Node.js `>=24 <27`, pnpm `12.6.0`                                                                        |
| Roadmap phase      | Phases 1-7 closed and archived; Phase 8's first slice (research export) complete; Phase 9 underway       |
| Specs in force     | 29 capabilities, 156 requirements, 535 scenarios (`openspec/specs/`)                                     |
| Test suite         | 113 unit files (1940 tests), 12 DOM files (165 tests), 20 integration files (321 tests)                  |
| Research readiness | **NOT READY for Phase 11 distribution** — two operator-side gaps, see [Known gaps](#known-gaps)          |

The consent/schema deployment procedure is [docs/CONSENT-MIGRATION.md](docs/CONSENT-MIGRATION.md).
The precise restoration reference and verification evidence are in
[docs/TRANSLATION-RESTORATION.md](docs/TRANSLATION-RESTORATION.md).

The authoritative progress ledger is `docs/ROADMAP.md`. This file is orientation; that file is the
record.

---

## Quick start

Requires Node.js `>=24 <27` and pnpm `12.6.0`. `package.json` pins both (`engines.node` and
`packageManager`). Do not mix package managers.

```bash
pnpm install --frozen-lockfile
cp .env.example .env.local   # then fill in the values
pnpm run dev
```

`pnpm run dev` starts the Next.js development server; open the URL it prints.

### Environment variables

`.env.example` is authoritative and explains every variable inline. Five are required for the
application to run:

| Variable                        | Scope          | Required | Purpose                                                          |
| ------------------------------- | -------------- | -------- | ---------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | browser bundle | yes      | Supabase project URL                                             |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser bundle | yes      | Publishable anon key                                             |
| `SUPABASE_URL`                  | server only    | yes      | Same project URL, server read                                    |
| `SUPABASE_ANON_KEY`             | server only    | yes      | Same publishable anon key, server read                           |
| `SUPABASE_SERVICE_ROLE_KEY`     | server only    | yes      | Bypasses Row Level Security. Never in a `NEXT_PUBLIC_*` variable |

Three are optional. The two researcher variables are deliberately outside the required set: the
public routes never read them, and requiring them would take the public site down in any
environment that has not configured a researcher credential.

| Variable                 | Scope       | Required | Purpose                                                                                                                                                            |
| ------------------------ | ----------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ADMIN_OPERATOR_SECRETS` | server only | no       | Comma-separated researcher credentials, one per person. Empty means the researcher area refuses every request                                                      |
| `ADMIN_SESSION_SECRET`   | server only | no       | Session-signing key. Must differ from every operator credential                                                                                                    |
| `OPS_ALERT_WEBHOOK_URL`  | server only | no       | HTTPS endpoint that breached operational rules POST their aggregate payload to. Unset means the researcher dashboard's operational panel is the only alert surface |

The browser-facing and server-facing Supabase pairs are deliberately separate names, not an
alias: a `NEXT_PUBLIC_*` value is inlined into the client bundle at build time, and the service-role
key must never be in that bundle. A client-environment validator exists that refuses a
service-role-shaped value in any `NEXT_PUBLIC_*` variable, but its only caller is the browser
Supabase client, which nothing in the running application imports — so that check is **not**
exercised at boot. Mixed-up credentials are caught by the server-side environment validator, which
is the one that actually runs.

## Commands

| Command                             | What it does                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `pnpm run dev`                      | Development server                                                                                            |
| `pnpm run build`                    | Production build                                                                                              |
| `pnpm run start`                    | Serve the production build                                                                                    |
| `pnpm run lint`                     | ESLint, including the `sadino/no-privileged-imports` client/server boundary rule                              |
| `pnpm run format:check`             | Prettier check over formatter-owned files                                                                     |
| `pnpm run typecheck`                | `tsc --noEmit`                                                                                                |
| `pnpm run test:unit`                | Domain, schema, repository, and rendered-markup tests (Node environment)                                      |
| `pnpm run test:dom`                 | Client-component tests driven with `createRoot` + React `act` in `happy-dom`                                  |
| `pnpm run test:integration`         | Real PostgreSQL (PGlite/WASM) tests that apply the production migrations                                      |
| `pnpm run test`                     | All three projects                                                                                            |
| `pnpm run verify`                   | lint, format, typecheck, then the full test suite                                                             |
| `pnpm run import:dataset`           | Import the synthetic dataset into the hosted project                                                          |
| `pnpm run export:research -- <dir>` | Write the five-file research export to the directory you name. The operator convention is a dated destination |

## The participant flow

The public sequence is fixed and is specified in `openspec/specs/`:

```
landing  →  screening and explicit consent  →  anonymous validator setup
          →  batch of entries
          →  per-entry judgment  →  correction (when required)
          →  batch completion  →  continue, or finish the attempt
```

| Route                            | Role                                                                                                            |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `/`                              | Landing page. No identifier, no counters, no research content                                                   |
| `/start`                         | Ilocano proficiency screening and explicit research-use consent                                                 |
| `/ready`                         | Enrollment confirmation. Renders no identifier, no proficiency, no timestamps                                   |
| `/validate`                      | Batch orchestration: resumes an interrupted batch or allocates a new one, then renders the first entry in place |
| `/validate/[batchId]`            | The validation screen: one sentence, one judgment, conditional correction                                       |
| `/researcher/sign-in`            | Researcher sign-in                                                                                              |
| `/researcher`                    | Protected dashboard: coverage, diagnostics, operational panel                                                   |
| `/researcher/entries/[id]`       | Protected per-entry review                                                                                      |
| `/researcher/export`             | Protected ZIP download of the research export                                                                   |
| `POST /api/validation-responses` | Validation response persistence                                                                                 |
| `POST /api/ops-beacon`           | Retry-exhaustion beacon (records a digest, never the raw identifier)                                            |

### The rules that are enforced in code

These behaviors are backed by tests. The current owner clarification in `AGENTS.md`
supersedes contradictory historical OpenSpec documents.

- **The synthetic dataset is immutable.** Validators judge it; nothing ever writes back onto a
  dataset entry. Corrections are response data.
- **`Cannot confidently evaluate` never completes an entry.** It requires no correction.
- **Collection completion is pooled.** Stored responses collectively provide a valid judgment
  with any required non-blank correction, an English translation, and a Filipino translation.
  These may come from different responses. Disagreements still require researcher review.
- **Research translations are optional per response.** Choose English, Filipino, or both, or
  use Skip translation to save the judgment and advance. Chosen blank translations are refused.
  Cannot-evaluate responses carry neither language. Translations refer to the corrected sentence
  when a correction is required; they never modify the synthetic source.
- **An attempt is the unit of participation, not a person.** The attempt identifier is minted
  server-side, held in session-scoped browser storage, and is never presented, counted, or exported
  as evidence of a distinct human being.
- **No identifying information is collected.** No name, email, student ID, phone number, or
  address. No fingerprinting, no trackers, no person counts.
- **Consent is explicit and attempt-scoped.** The server records the notice version and acceptance
  timestamp. Old attempts are never silently consented. The interface is English-only, independently
  of the optional research translation fields.
- **The researcher area is server-authoritative.** Authorization is enforced in a layout on the
  server; refusals are real 403 responses, not rendered pages.

## The dataset

`data/merged-ilocano-synthetic-data.json` is the reference research artifact: 4,800 Ilocano
navigation instructions in six category blocks of 800 entries each (Destination Only, Destination +
Transit Mode, Origin + Destination, Origin + Destination + Transit Mode, Complex/Preference
Expressions, Double Transit Mode).

It is protected by content hash, not by convention. The expected SHA-256
(`57fbe5ae686523ad8529a98147c7b027a9d2b16e0f669e70f3783bd27e59649b`) is asserted by
`tests/integration/immutable-dataset.test.ts`, which runs in its own CI job, and the file is
excluded from the formatter because a reformat must never change it.

## Architecture at a glance

```
immutable synthetic dataset
      → dataset import (canonical dataset entries)
      → informed consent, anonymous screening and attempt setup
      → coverage-aware batch allocation (server-authoritative)
      → per-entry validation, conditional correction
      → persisted responses
      → researcher review and adjudication
      → validated dataset export
```

Boundaries that are enforced rather than documented:

- Client components depend on a server/domain service boundary, never on the service-role client,
  raw SQL, or persistence internals. The `sadino/no-privileged-imports` lint rule fails
  `pnpm run lint` on a violation from any host.
- Transport, domain logic, persistence, and presentation are separate layers.
- The browser never talks to Supabase directly. Writes go through Next.js server actions and route
  handlers, which are the authoritative boundary.

The production response carries a closed-by-default `Content-Security-Policy` (no `unsafe-eval`, no
wildcards, no external origins) plus `X-Content-Type-Options`, `X-Frame-Options`,
`Referrer-Policy`, `Strict-Transport-Security`, and `Permissions-Policy`. The researcher area
additionally gets `X-Robots-Tag: noindex, nofollow` and a `Cache-Control` that forbids shared
caching — in practice `no-cache, must-revalidate`, because Next.js replaces the declared
`private, no-store` on a dynamic response. The effective value is what matters: nothing in the
researcher area is marked publicly cacheable, and every reuse re-runs the guard rather than
replaying a stored decision.

## Documentation

| Document                                                                             | What it is for                                                                                                                |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| [`docs/CONTEXT.md`](docs/CONTEXT.md)                                                 | **Start here.** A map of the repository: what lives where, and where to look for the thing you want to change                 |
| [`docs/ROADMAP.md`](docs/ROADMAP.md)                                                 | The progress ledger: project status, archived-change table, blockers, and the readiness verdict with the evidence behind it   |
| [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md)                                     | The Night design system: tokens, the list of reversed neo-brutalist directives, rating-card structure, accessibility contract |
| [`docs/PRODUCTION-DEPLOYMENT-CHECKLIST.md`](docs/PRODUCTION-DEPLOYMENT-CHECKLIST.md) | The owner-run deployment and Phase 11 operations checklist                                                                    |
| [`AGENTS.md`](AGENTS.md)                                                             | Durable engineering rules for humans and agents working in this repository                                                    |
| [`openspec/specs/`](openspec/specs)                                                  | The behavioral source of truth: 29 capabilities of requirements and scenarios                                                 |
| [`openspec/changes/`](openspec/changes)                                              | Change artifacts. `archive/` holds the 55 completed changes                                                                   |
| [`supabase/migrations/README.md`](supabase/migrations/README.md)                     | Migration rules, and why one migration refuses rather than repairs                                                            |
| [`data/`](data)                                                                      | The immutable synthetic dataset                                                                                               |

## How changes are made

OpenSpec is optional and used **only when the owner explicitly requests it for the
current task**. Ordinary work proceeds directly through implementation, tests, review,
and documentation. Do not automatically invoke OpenSpec skills or commands, create
proposals, synchronize specifications, or archive changes. Earlier use does not opt
later tasks in. The historical lifecycle, when explicitly requested, is:

```
Propose  →  Apply  →  Sync  →  Archive
```

- **Propose** writes `proposal.md`, `design.md`, `tasks.md` (and deltas under `specs/`), and
  validates strictly.
- **Apply** implements only the approved tasks, with an independent verification pass before
  merge. No CRITICAL finding may be open.
- **Sync** copies approved deltas into `openspec/specs/`, raising the in-force capability count by
  exactly one per new capability.
- **Archive** moves the change directory under `openspec/changes/archive/`, updates the ledger
  count and table, and extends the ledger-integrity word list.

Branch names describe the technical work: `docs/<scope>-proposal`, `feat/<scope>`,
`fix/<scope>`, `docs/<scope>-spec-sync`, `chore/archive-<scope>`. Work never happens on `main`.

The rules an agent must follow — boundaries, privacy invariants, testing discipline, and the
repository's own measurement conventions — live in [`AGENTS.md`](AGENTS.md).

## Known gaps

The readiness verdict recorded in `docs/ROADMAP.md` is **NOT READY FOR PHASE 11 DISTRIBUTION**. Two
gaps remain, and both are operator deployment steps rather than code defects. Both were
re-derived by a read-only check on 2026-10-22:

1. **The operational-monitoring migration is merged but not applied to the hosted project.** A
   read-only service-role `GET` returns 404 for `operational_events` and `operational_alerts` while
   `dataset_entries` returns 200, so no production counter can fire. The fix is to apply
   `supabase/migrations/20261009120000_operational_monitoring.sql` to the hosted project.
2. **`OPS_ALERT_WEBHOOK_URL` is unset.** It is absent from `.env.local` and declared-but-empty
   (commented out) in `.env.example`, so even applied counters could not deliver an alert. Until
   it is set, the researcher dashboard's operational panel is the alert surface.

Historical rollout evidence: the informed-consent,
judgment-only methodology was applied on the hosted project. A read-only re-read on 2026-10-22
found 19 relation paths, the consent receipt columns on `validators`, `validations` carrying 8
columns and no translation columns, 38 attempts and 100 responses preserved, and the v1
allocation and submission functions retired in favour of the v2 pair. The procedure is
[`docs/CONSENT-MIGRATION.md`](docs/CONSENT-MIGRATION.md). The subsequent owner clarification
restores optional research translations and pooled completion while retaining the English-only
website and explicit consent; that document records the coordinated restoration rollout.

Two limits worth stating plainly:

- The browser coverage in this repository is automated. The DOM suite drives a synthetic DOM
  (`happy-dom`), which proves a click reaches a handler and that pending state is observable — it
  proves nothing about layout, contrast, or focus order. The CSP change additionally drove
  headless Chrome over four routes and recorded zero violations. **No human has visually reviewed
  a screen in this project.**
- PGlite is PostgreSQL compiled to WebAssembly. It proves SQL, constraints, and RLS as the
  database engine evaluates them. It is not a substitute for verifying against a real Supabase
  project, and the integration suite says so in its own row of the ledger.

## License

No license file is present in this repository. The synthetic dataset is research material for the
Sadino thesis and is protected as an immutable source artifact; the code is not published under
any stated license yet.
