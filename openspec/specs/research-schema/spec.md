# research-schema Specification

## Purpose
Defines the persistent shape of the research data: the tables that hold dataset entries,
anonymous validators, and their validation responses; the constraints that make research-integrity
guarantees hold independently of application code; the indexes the coverage-aware allocation and
review paths depend on; and the Row Level Security posture that keeps research data unreadable
with a public key.

This capability is category-agnostic. Nothing in it specializes on a particular dataset category
or on the `OD_*` identifier convention, so a later category is a data import rather than a schema
change.

## Requirements

### Requirement: Research data is stored in a versioned migration set

The research schema SHALL be defined by plain PostgreSQL migration files under
`supabase/migrations/`, applied in lexical filename order, one transaction per file. A migration
SHALL NOT depend on a Supabase-managed extension, and SHALL NOT contain its own transaction
control statements.

#### Scenario: Migrations apply in a deterministic order

- **WHEN** the migration files in `supabase/migrations/` are read
- **THEN** they are ordered lexically by filename, and the ordering is stable across runs

#### Scenario: A migration is applied atomically

- **WHEN** applying a migration file fails partway through
- **THEN** that file's changes are rolled back in full and no half-applied state is left behind

#### Scenario: A migration runs inside a real PostgreSQL engine in CI

- **WHEN** the migration set is applied by the integration test harness
- **THEN** it is applied without modification, and the harness asserts the exact list of filenames
  that were applied rather than only a count

#### Scenario: A migration does not depend on an unavailable Supabase feature

- **WHEN** a migration references the `auth` schema
- **THEN** it references only `auth.uid()` and `auth.role()` inside Row Level Security policies,
  because the test harness provides no other Supabase-managed object

### Requirement: Six research tables exist with the documented shape

The platform SHALL provide `dataset_entries`, `validators`, `validation_sessions`,
`validation_batches`, `batch_entries`, and `validations`. Primary keys SHALL be the domain
identifiers defined by the domain contracts — the source dataset entry id, the anonymous validator
id, and opaque non-empty text elsewhere — and SHALL NOT be surrogate `uuid` values, because no
validator in this platform is a Supabase authenticated user and nothing in the domain joins on an
authentication subject.

#### Scenario: A dataset entry is keyed by its source identifier

- **WHEN** a dataset entry is stored
- **THEN** its primary key is the source dataset entry id, so the externally meaningful
  identifier is preserved rather than replaced by an internal one

#### Scenario: A validator is keyed by its anonymous identifier

- **WHEN** an anonymous validator profile is stored
- **THEN** its primary key is the anonymous validator id and no column exists for a name, email
  address, student id, phone number, or address

#### Scenario: The schema does not couple identity to an authentication subject

- **WHEN** the schema is inspected
- **THEN** no primary key, foreign key, index, or default value references `auth.users` or
  `auth.uid()`, because an anonymous validator has no authentication subject

#### Scenario: Structural tables carry no invented behavior

- **WHEN** `validation_sessions`, `validation_batches`, and `batch_entries` are created
- **THEN** they exist so that foreign keys from `validations` are real, and `batch_entries` carries
  a `position` recording the server-selected order of its batch, while batch status, completion
  timestamps, and assignment timestamps remain undefined until the changes that own them add them

### Requirement: The coverage and review queries the platform depends on are indexed

The schema SHALL provide the indexes that coverage-aware allocation and research review require:
per-entry and per-validator validation lookups, per-batch and per-entry assignment lookups, and
active entries by category. Indexes SHALL be created as part of a migration rather than
concurrently, because migrations run inside a transaction.

#### Scenario: Coverage counting for an entry is index-supported

- **WHEN** the qualifying responses for a dataset entry are read
- **THEN** the query is supported by an index on the entry reference, because the per-entry
  aggregate is recomputed for every candidate on every allocation request

#### Scenario: Entries eligible for allocation are index-supported

- **WHEN** the pool of active entries in a category is selected
- **THEN** the query is supported by a partial index restricted to active entries, so retired
  entries do not enlarge the pool

### Requirement: Research data is not readable with a public key

Row Level Security SHALL be enabled on every research table. No policy SHALL grant `anon` or
`authenticated` access to any research table, so a public or anon credential is refused by
default. Application access SHALL be server-side through the privileged path.

This is a backstop against a future mistake, not the primary authorization control: with no
validator session and no client-side persistence access, the server boundary is what authorizes
requests, and the database refuses everything else.

A refusal is not uniform across statement kinds, and the difference matters. Measured against a
real PostgreSQL engine, not assumed:

| Statement | Result as `anon` / `authenticated` |
| --- | --- |
| `select` | zero rows, **no error** |
| `update` | zero rows affected, **no error** |
| `delete` | zero rows affected, **no error** |
| `insert` | **rejected with** `new row violates row-level security policy` |

Only `insert` is loud. A denied `update` or `delete` is filtered by Row Level Security exactly as a
denied `select` is: the row is simply not visible to the statement, so the statement succeeds
against zero rows. Nothing was modified — the data is safe — but at the call site a successful
`update` that changed nothing is indistinguishable from one that changed something. That silent
half is why the repository contract forbids treating an empty result or an unremarkable write as
proof that a query did what it was asked to do, and why the server boundary, not this schema, is
what actually authorizes a request.

#### Scenario: A public credential sees no research data

- **WHEN** a `select` is attempted on any research table as `anon` or `authenticated`
- **THEN** it returns zero rows, because no policy grants those roles access

#### Scenario: A public credential cannot modify research data

- **WHEN** an `insert` is attempted on any research table as `anon` or `authenticated`
- **THEN** the database raises a Row Level Security error naming the table, so the attempt fails
  loudly rather than appearing to succeed

#### Scenario: A denied update or delete fails silently, and the schema does not pretend otherwise

- **WHEN** an `update` or `delete` is attempted on any research table as `anon` or `authenticated`
- **THEN** it completes without an error and affects zero rows, because Row Level Security filters
  the rows the statement may see rather than refusing the statement, and the specification does not
  claim a loudness this posture does not provide

#### Scenario: Privileged server access still works

- **WHEN** the same `select` is attempted as the privileged role
- **THEN** it succeeds, so the deny-by-default posture does not block the platform's own
  server-side access

#### Scenario: The refusal is proven, not assumed

- **WHEN** the Row Level Security posture is verified
- **THEN** the check runs against a real PostgreSQL engine with the roles actually impersonated,
  and never uses the privileged role to demonstrate a refusal, because that role bypasses Row
  Level Security entirely

### Requirement: No source field is lost when an entry is imported

Each `dataset_entries` row SHALL retain the original source record verbatim in a JSON column, and
the importer SHALL preserve unrecognized source fields in that record rather than rejecting or
discarding them. The import SHALL report which fields were present in the source but are not
modelled by the current domain type.

#### Scenario: An unmodelled field survives the import

- **WHEN** a source record contains a field the current domain type does not model
- **THEN** the value is retained in the stored source record and named in the import report,
  rather than discarded

#### Scenario: The stored record is not silently normalized

- **WHEN** an entry is imported
- **THEN** every key, string, number, and null of the source record is stored with the value it
  has in the source, so capitalization, punctuation, and whitespace in Ilocano text are preserved
  exactly as authored, and the stored record is compared to the source as a value rather than as
  bytes, because `jsonb` does not preserve key order or insignificant whitespace and a byte
  comparison would assert a property the column type does not have

#### Scenario: Typed columns and the source record agree

- **WHEN** the import is verified
- **THEN** each typed column is compared against the corresponding field of the stored source
  record, so a divergence between the projection and the archival copy is detected rather than
  assumed away

### Requirement: The batch-entry order is recorded by a forward migration that refuses rather than invents it

The `batch_entries.position` column SHALL be added by a **forward** migration.
No existing migration file SHALL be modified, and no archived specification SHALL be rewritten as
though the structural tables had never lacked a position.

A row's position within its batch is recorded nowhere before this column exists, and every way of
producing one fabricates research data. The migration SHALL therefore first verify that no
pre-existing `batch_entries` row exists, and SHALL refuse to apply with a raised exception naming
the conflict if one does. It SHALL NOT delete or quarantine those rows, SHALL NOT renumber them
from a row identifier, a dataset entry id, or their insertion order, and SHALL NOT weaken the new
constraints to accommodate them.

The same principle governs the statement order. The migration SHALL first assert that
`batch_entries.position` is still absent, and SHALL raise by name, stating the required order, when
it is not. That ordering SHALL be enforced by the migration's own statements rather than by
transaction rollback, because a file applied by a runner that does not use a transaction would
otherwise lose the columns before the refusal was raised.

#### Scenario: The position migration refuses over pre-existing batch entries

- **WHEN** the forward migration is applied to a database that already holds a `batch_entries` row
- **THEN** the migration fails with a raised exception that names the conflict and states that the
  order will not be invented, because a row's position within its batch is recorded nowhere and
  every way of producing one fabricates research data

#### Scenario: A refused position migration leaves no trace

- **WHEN** the position migration is refused
- **THEN** the `position` column does not exist and every pre-existing `batch_entries` row is
  unchanged, so the conflict can be resolved in the data and the migration reapplied

#### Scenario: The position migration refuses when the column already exists

- **WHEN** the position migration is applied to a database where `batch_entries.position` already
  exists
- **THEN** the migration fails with a raised exception naming this migration and stating that the
  precondition must run before the column is added, so a reapplied file cannot half-run and then
  fail on a duplicate-column error that says nothing about whether the data is intact

### Requirement: Entry reservations are stored in an operational table, never in the dataset

The schema SHALL provide an `entry_reservations` table holding one row per reserved entry:
`entry_id` (primary key, referencing the dataset entry), `validator_id` (the holding attempt),
`reserved_at`, and `expires_at`. The table SHALL carry no synthetic-dataset content and SHALL
add no column to any dataset table: reservation is operational state about the allocation pool,
and the imported source stays immutable.

Rows SHALL be removed when their entry is answered (release on submit), when they expire
(lazily, inside the claim transaction — never by a watcher), and opportunistically whenever a
claim touches them. No process SHALL be required to run continuously for expiry to take effect.

#### Scenario: A reservation names its holder and its deadline

- **WHEN** an entry is reserved for an attempt
- **THEN** exactly one row exists for that entry, naming the holding attempt and an expiry
  instant derived from the configured TTL

#### Scenario: Expiry needs no watcher

- **WHEN** a reservation's expiry instant passes with no process running
- **THEN** the entry is eligible again: the next claim reclaims it by time comparison alone

#### Scenario: The dataset carries no reservation state

- **WHEN** the dataset tables are inspected
- **THEN** no reservation column, flag, or timestamp exists on any of them

### Requirement: Reservation claims arbitrate atomically at the database layer

The schema SHALL provide a `claim_entry_reservations` function that, in ONE transaction, deletes
expired claims over the supplied candidate ids and inserts the caller's claims with
`ON CONFLICT (entry_id) DO NOTHING`, returning the granted subset. Simultaneous claims for one
entry SHALL be decided by the primary key itself: exactly one claimant is granted, the others
skip the row. No application read-then-write SHALL decide a claim; the application supplies
candidates and records grants.

#### Scenario: Simultaneous claims grant exactly one holder

- **WHEN** two claim calls name the same entry with no unexpired reservation behind it
- **THEN** exactly one call is granted that entry, whether the calls overlap in time or follow
  one another

#### Scenario: An expired claim is reclaimed by time comparison

- **WHEN** a claim call names an entry whose reservation expired
- **THEN** the expired row is removed and the new claim is granted, with no sweeper involved

#### Scenario: An unexpired claim blocks everyone else

- **WHEN** a claim call names an entry another attempt holds under an unexpired reservation
- **THEN** the call is not granted that entry, and the existing row is unchanged

### Requirement: Reservations share the deny-all research posture

Row Level Security SHALL be enabled on `entry_reservations` with no policy granting `anon` or
`authenticated` access, like every research table. Application access SHALL be server-side
through the privileged path. Constraint violations — including the duplicate-entry refusal —
SHALL surface as typed errors naming the failed operation, never as silent no-ops.

#### Scenario: A public credential cannot read or write reservations

- **WHEN** reservations are requested with a public or anon credential
- **THEN** the request is refused by default, like every other research table

### Requirement: Release on submit keeps the table to live claims

After every successfully stored validation response, the service SHALL delete the submitting
attempt's reservation row for that entry — best-effort: a release failure is logged and SHALL
NOT fail the submit. A qualifying submit needs no row afterwards (the entry is complete and
allocation ignores it); a `cannot_evaluate` submit releases its row so the entry becomes
allocatable again. Abandonment without submit relies on TTL expiry, so retiring an attempt
SHALL still write nothing to the server.

#### Scenario: A stored response releases its entry

- **WHEN** a validator's response for an entry is stored
- **THEN** no reservation row for that validator and entry remains afterwards

#### Scenario: A failed release does not fail the submit

- **WHEN** the reservation delete fails after a successful validation insert
- **THEN** the submit still reports recorded, the failure is logged for the operator, and the
  row decays by expiry

### Requirement: Privileged RPC functions are executable by service_role only

Every function the application calls through the privileged path SHALL be executable by
`service_role` and by no other role: `anon` and `authenticated` SHALL be refused by privilege
(`permission denied for function`), not merely by row policy. Revoking from `PUBLIC` alone is
insufficient, because default privileges grant EXECUTE to `anon`/`authenticated` explicitly —
measured on the live project, where all five privileged functions carried both grants despite
their migrations' revokes.

The covered set is closed and exact: `claim_entry_reservations`,
`release_entry_reservation`, `researcher_signin_attempts_record`,
`researcher_signin_attempts_clear`, and `dataset_entries_import`. A sixth privileged function
SHALL receive the same revoke or the set assertion fails.

#### Scenario: Anonymous execution is refused by privilege

- **WHEN** `claim_entry_reservations` is invoked as `anon`
- **THEN** the call is refused with insufficient-privilege before any row policy is evaluated,
  and no row is read, written, or returned

#### Scenario: Authenticated execution is refused the same way

- **WHEN** any covered function is invoked as `authenticated`
- **THEN** it is refused with insufficient-privilege, because there is no
  researcher-authenticated role in this design

#### Scenario: The privileged path is unaffected

- **WHEN** any covered function is invoked as `service_role`
- **THEN** it executes normally, because the revoke names only `anon` and `authenticated`

#### Scenario: The covered set cannot silently shrink

- **WHEN** the migration and the test each name the covered functions
- **THEN** both name the same five, so a function added to one and missing from the other
  fails rather than drifting

### Requirement: Dataset entries carry source-local and category-name provenance

Each `dataset_entries` row SHALL carry `source_entry_id` (the source-local id, 1..600 within its
category) and `category_name` (the human-readable source category name) alongside the canonical
id, slug, instruction, origin, destination, transit mode, source payload, and activity flags.
`source_entry_id` values outside 1..600 SHALL be rejected by the database; a blank
`category_name` SHALL be rejected by the database. The original `source_payload` SHALL preserve
the source record unchanged.

#### Scenario: Provenance columns reject out-of-range values

- **WHEN** a row is written with a `source_entry_id` outside 1..600 or a blank `category_name`
- **THEN** the database rejects the write

#### Scenario: Source payload stays verbatim

- **WHEN** an entry is stored
- **THEN** its `source_payload` equals the original source record, unchanged by the import

### Requirement: The source_entry_id range admits 1..800

A forward migration SHALL widen the `source_entry_id` range CHECK from 1..600
to 1..800, preserving nullable semantics: a value, when present, SHALL lie in
1..800, and a blank `category_name` SHALL still be rejected. No applied
migration SHALL be modified. No transit-mode CHECK or enum SHALL be invented:
no persistent transit-mode constraint exists, and the mode vocabulary is
enforced at parse time. `dataset_entries_import_v2` SHALL NOT be replaced,
because its integer provenance argument already supports the new values.

#### Scenario: A suffix of 800 is accepted

- **WHEN** a row is written with `source_entry_id` 800
- **THEN** the database accepts the write

#### Scenario: Suffixes outside 1..800 are refused by name

- **WHEN** a row is written with `source_entry_id` 0 or 801
- **THEN** the database rejects the write naming the range constraint

### Requirement: Double Transit Mode pair is stored losslessly beside the scalar column

`dataset_entries` SHALL carry the Double Transit Mode pair in a new nullable `transit_modes text[]` column with CHECKs: scalar categories SHALL keep `transit_modes IS NULL`; Double Transit Mode rows SHALL keep scalar `transit_mode IS NULL` with `transit_modes` holding exactly two ordered elements, both in (`walking`, `jeepney`, `taxi`, `private_vehicle`) and distinct, and present (never null for that category). `source_payload` SHALL stay the untouched source record. The `source_entry_id` 1..800 range CHECK SHALL NOT be re-migrated. The pair SHALL be written only through the versioned function `dataset_entries_import_v3` (invoker security, empty search path, instruction/payload/`created_at` immutable, named divergence refusal, `service_role` grant with anon/authenticated revoke); v1 and v2 SHALL stay deployed unchanged. No applied migration SHALL be edited.

#### Scenario: A DTM pair round-trips ordered

- **WHEN** `DTM_1` with `["jeepney", "walking"]` is imported through v3 and read back
- **THEN** scalar `transit_mode` is null, `transit_modes` is exactly `["jeepney", "walking"]` in order, and the domain value is the same ordered pair

#### Scenario: A malformed pair is refused by the database

- **WHEN** a row carries one, three, duplicated, or out-of-vocabulary modes, or a scalar category carries a non-null pair column
- **THEN** the write is refused by the named CHECK rather than stored lossily

#### Scenario: Scalar categories are unchanged

- **WHEN** categories 1-5 are imported through v3
- **THEN** their scalar `transit_mode` values and nulls are stored exactly as before with `transit_modes` null

### Requirement: The schema enforces judgment-only integrity and stores consent receipts

The validations table SHALL have no research translation or translation-language columns. It SHALL retain the existing evaluation vocabulary, conditional correction constraints, response identity and attribution, foreign keys, and uniqueness per attempt and entry. The validators table SHALL add a nullable acceptance timestamp and notice-version pair, both absent for legacy attempts or both valid when present. New participation SHALL require current consent. The database submission and allocation boundaries SHALL independently enforce the consent gate. Research tables and privileged functions SHALL retain deny-public access and service-role-only execution.

The database SHALL enforce that every stored proficiency is one of the five approved
values or absent. On `batch_entries`, a position SHALL be present and greater than
zero, and no two entries of one batch SHALL share a position. A position MAY be
reused across different batches because ordering is scoped to each batch.

A constraint violation SHALL reach the caller as a typed error naming the failed
operation, and SHALL NOT be swallowed as a successful no-op. These existing
nontranslation guarantees remain in force after translation retirement.

#### Scenario: Database refuses an incomplete correction
- **WHEN** a stored incorrect response omits its correction
- **THEN** PostgreSQL rejects it independently of client validation

#### Scenario: Receipt is never fabricated for historical attempts
- **WHEN** the migration is applied over existing attempts
- **THEN** each pre-existing receipt remains absent and the identifying-data column set remains empty

#### Scenario: Public callers cannot use the new functions
- **WHEN** anon or authenticated roles call the revised privileged functions
- **THEN** execution is refused

#### Scenario: A second validation for the same pair is rejected by the database

- **WHEN** a second validation is inserted for the same validator and the same dataset entry
- **THEN** the database rejects the insert on the uniqueness constraint, independently of any
  application check, and the caller receives a typed error rather than a success

#### Scenario: Different validators may validate the same entry

- **WHEN** two different anonymous validators each insert a validation for the same dataset entry
- **THEN** both inserts succeed, because each attempt is independent and the platform preserves
  overlapping research responses for review

#### Scenario: The uniqueness constraint is asserted against a real database engine

- **WHEN** the migration set is applied and the constraint is exercised
- **THEN** a duplicate insert is rejected and a different validator's insert is accepted, proven
  by the PostgreSQL integration harness rather than only by an application test

#### Scenario: Only approved vocabulary is stored

- **WHEN** a validation or validator row is written with a value outside the approved vocabulary
- **THEN** the database rejects it, so an unapproved evaluation or proficiency label cannot enter
  the research record even if application validation is bypassed

#### Scenario: A correction is never written onto the dataset entry

- **WHEN** a validation carrying a corrected Ilocano version is stored
- **THEN** the corrected text is stored on the validation record, and the dataset entry's
  instruction is unchanged, because the imported synthetic instruction is immutable research
  material

#### Scenario: A correction where none is allowed is rejected

- **WHEN** a response with evaluation `correct_natural` is stored with a corrected sentence
- **THEN** the database rejects it, because the original instruction is the validated sentence for
  that response and a correction would contradict the stored evaluation

#### Scenario: A response that no column constraint can catch is still rejected

- **WHEN** a response supplies a correction where the evaluation does not take one, or omits the
  correction where the evaluation requires one
- **THEN** the database rejects it, because each of those combinations satisfies every per-column
  check and is still a record the domain schema refuses

#### Scenario: The consistency constraints do not refuse a legitimate response

- **WHEN** a response supplies a non-blank correction for an evaluation that requires one,
  or supplies no correction for `correct_natural` or `cannot_evaluate`
- **THEN** the database accepts the internally consistent judgment, because a constraint
  stricter than the domain rules would refuse legitimate research responses

#### Scenario: A batch entry with no position is rejected

- **WHEN** a `batch_entries` row is written with no position
- **THEN** the database rejects it, because an entry with no recorded position has no place in
  the order the server selected and the batch could not be replayed as the validator worked
  through it

#### Scenario: A position that is not positive is rejected

- **WHEN** a `batch_entries` row is written with position `0` or with a negative position
- **THEN** the database rejects it on `batch_entries_position_positive`, because positions are
  1-based and a zero or negative position cannot denote a place in a batch

#### Scenario: Position 1 is accepted, so the position constraint is not vacuous

- **WHEN** a `batch_entries` row is written with position `1`
- **THEN** the database accepts it, because a constraint that refused the first position would
  refuse every position and would look like a guarantee while enforcing nothing

#### Scenario: Two entries of one batch cannot share a position

- **WHEN** two `batch_entries` rows of the same batch are written carrying the same position
- **THEN** the database rejects the second on `batch_entries_batch_position_unique`, because a
  batch order that is not total is not an order

#### Scenario: One position may be reused across two different batches

- **WHEN** two `batch_entries` rows in two different batches are written carrying the same
  position
- **THEN** the database accepts both, because the constraint that protects one batch's order
  must not refuse two unrelated batches that happen to use the same number

#### Scenario: The position constraints are asserted against a real database engine

- **WHEN** the migration set is applied and each position constraint is exercised by name
- **THEN** a missing, zero, negative, or duplicated-within-a-batch position is rejected on the
  constraint that owns it, and position `1` and a position reused across two batches are
  accepted, proven by the PostgreSQL integration harness rather than only by an application
  test

### Requirement: Translation retirement uses an explicit forward migration

A new forward migration SHALL remove translation-dependent functions and checks before removing the translation columns, and SHALL replace allocation and response submission with functions implementing current contracts. It SHALL preserve all validation rows, corrections, dataset entries, identifiers, and attempt history. Existing migration files SHALL remain byte-identical. Deployment SHALL include a preflight reporting populated translation counts without printing their text and an operator recovery procedure for the removed values. No wildcard cascade SHALL silently remove unrelated objects.

#### Scenario: Existing responses survive retirement
- **WHEN** the migration runs over evaluable responses with populated translation columns
- **THEN** those rows and their judgments and corrections remain intact while the translation columns no longer exist

#### Scenario: Allocation works after columns disappear
- **WHEN** allocation and submission are exercised after the forward migration
- **THEN** neither references a removed column and both use the judgment-only rule
