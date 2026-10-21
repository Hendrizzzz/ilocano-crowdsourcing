# domain-contracts Specification

## Purpose

Defines the shared, category-agnostic vocabulary for dataset entries, anonymous attempts, Ilocano proficiency, judgments, conditional corrections, and batch requests, with integrity rules used by presentation, server services, and research consumers.

## Requirements

### Requirement: Category-agnostic dataset entry contract

A dataset entry SHALL be identified by a stable, externally meaningful canonical
source ID, a category, the synthetic instruction, and the intended information
for that category. The canonical ID SHALL have the strict form
`{prefix}_{suffix}` where the prefix is one of `D`, `DT`, `OD`, `ODT`, `CPE`, `DTM`
and the suffix is an integer 1..800 with no zero-padding and no global
renumbering: `D_1`, `DT_800`, `OD_124`, `ODT_63`, `CPE_700`, `DTM_1` are valid, while
`DO_0001`, `D_0001`, `D_0`, `D_801`, `DT_900`, `ODT_9999`, `XYZ_12`, `DTM_0`,
`DTM_801`, `DTM_0001`, and `CPE_-1` are not. Parsing and validation SHALL share one canonical-ID helper
rather than scattering the rule across regexes, and research-facing order SHALL
be numeric by category then suffix rather than lexical. The contract SHALL
support categories beyond these six without requiring a schema or code change,
and the source synthetic instruction SHALL be immutable.

Transit mode SHALL be a shared explicit domain: `null`, one of `walking`, `jeepney`, `taxi`, `private_vehicle`, or an ordered pair of two distinct values from that vocabulary (Double Transit Mode only). A one-element array, a three-element array, a duplicated pair, or a value outside the vocabulary SHALL be rejected. The pair's order SHALL preserve source order and SHALL NOT be interpreted as preference unless the instruction states one.

#### Scenario: Origin + Destination entry is accepted

- **WHEN** a record with ID `OD_124`, category `origin_destination`, an instruction, an origin,
  and a destination is validated
- **THEN** validation succeeds and yields a dataset entry preserving the exact source ID

#### Scenario: A zero-padded legacy id is rejected

- **WHEN** a record carries ID `OD_0001` or `D_0001`
- **THEN** validation fails, because canonical ids are never zero-padded and the previous
  revision's minted form is not a valid identity in this one

#### Scenario: An out-of-range suffix is rejected

- **WHEN** a record carries ID `D_0`, `D_801`, or `DT_900`
- **THEN** validation fails and identifies the id as invalid

#### Scenario: An unknown prefix is rejected

- **WHEN** a record carries ID `XYZ_12`
- **THEN** validation fails rather than inventing a category for it

#### Scenario: A Double Transit Mode pair is accepted and a malformed pair is rejected

- **WHEN** a record carries ID `DTM_1` with category `double_transit_mode` and transit mode `["jeepney", "walking"]`
- **THEN** validation succeeds with the ordered pair preserved; a one-element, three-element, duplicated, or out-of-vocabulary value fails

#### Scenario: Numeric ordering beats lexical ordering

- **WHEN** canonical ids are ordered for research-facing output
- **THEN** `D_2` precedes `D_10` and `DTM_2` precedes `DTM_10`, because the suffix compares numerically rather than
  lexically

#### Scenario: Instruction is required and non-empty

- **WHEN** a record is supplied with an empty or whitespace-only instruction
- **THEN** validation fails and identifies `instruction` as invalid

#### Scenario: Category is required

- **WHEN** a record is supplied without a category
- **THEN** validation fails and identifies `category` as required

#### Scenario: Unknown category is still representable

- **WHEN** a record is supplied with a category identifier that the platform has not seen
  before
- **THEN** validation succeeds, so importing a new category does not require a code change

#### Scenario: Optional fields accept an explicit null

- **WHEN** a record is supplied with an absent or `null` transit mode
- **THEN** validation succeeds and the entry represents "no transit mode" rather than
  rejecting the record

### Requirement: Source dataset is not mutated by validation

Submitting a correction SHALL NOT alter the imported synthetic instruction. A correction is
stored as separate response data attributed to a specific validator and entry.

#### Scenario: Correction is stored separately

- **WHEN** a validator submits a corrected Ilocano sentence for an entry
- **THEN** the dataset entry's instruction is unchanged and the correction is recorded as
  response data associated with that validator and entry

### Requirement: Ilocano proficiency screening contract

The platform SHALL offer exactly the approved screening question, "How comfortable are you
with Ilocano?", with the supporting copy "This helps us understand the background of our
validators.", and exactly these five choices: `Native / first-language speaker`, `Fluent`,
`Conversational`, `Basic`, and `Not confident`.

Proficiency SHALL be stored as self-reported research metadata. The platform SHALL NOT derive a
quality score, weight, or eligibility decision from proficiency, and SHALL NOT expose a
proficiency-derived score anywhere in the public experience.

#### Scenario: All five choices are valid

- **WHEN** each of the five screening choices is submitted
- **THEN** each is accepted as a valid proficiency value and maps to a stable machine-readable
  identifier

#### Scenario: Only approved choices are accepted

- **WHEN** a proficiency value outside the five approved choices is submitted
- **THEN** validation fails

#### Scenario: No derived score is produced

- **WHEN** a validator profile is produced from a screening answer
- **THEN** the profile contains no numeric score, rank, weight, or eligibility flag derived
  from proficiency

### Requirement: Validator must not validate the same entry twice

The platform SHALL treat "one anonymous validator holds at most one validation for a given dataset
entry" as a repository-level contract: a second insert for the same pair SHALL be surfaced as a
typed error naming the failed operation, and SHALL NOT be silently swallowed as a no-op, because
"already validated" is a meaningful outcome the service must be able to report to the validator.

The data-layer guarantee for this rule is a uniqueness constraint over the pair of validator and
dataset entry, enforced by the database independently of application code. That constraint exists:
`validations` carries a named uniqueness constraint over `(validator_id, dataset_entry_id)`, and
the constraint is exercised against a real PostgreSQL engine so a duplicate is rejected by the
database and not merely by an application check. The repository seam described above is what the
constraint sits behind, and a repository implementation surfaces a violation as a typed error
rather than absorbing it.

#### Scenario: A duplicate insert is surfaced as a named error, not a silent success

- **WHEN** a second validation is submitted for the same validator and the same dataset entry
- **THEN** the repository raises a typed error naming the insert operation, and the caller can
  distinguish that outcome from a transport failure and from a successful first insert

#### Scenario: Different validators may validate the same entry

- **WHEN** two different anonymous validators each submit a validation for the same dataset
  entry
- **THEN** neither insert is rejected as a duplicate of the other

#### Scenario: The at-most-once rule is not left to application code alone

- **WHEN** the uniqueness constraint over `(validator_id, dataset_entry_id)` is exercised against
  the database
- **THEN** a duplicate insert is rejected by the constraint itself, so the rule still holds if
  application code is bypassed, and the rejection is asserted in the PostgreSQL integration
  harness rather than only in an application test

### Requirement: Batch request contract

A batch request SHALL identify the anonymous validator and request up to the configured batch
size of entries. The batch size SHALL be configurable and SHALL default to 10.

#### Scenario: Default batch size

- **WHEN** no batch size is configured
- **THEN** the effective batch size is 10

#### Scenario: Requested size is capped at the configured maximum

- **WHEN** a batch request asks for more entries than the configured maximum
- **THEN** the effective batch size is reduced to the configured maximum rather than accepted

#### Scenario: Non-positive or over-maximum configuration is rejected

- **WHEN** the configured batch size is zero, negative, or exceeds the hard upper bound
- **THEN** configuration validation fails and names the setting as invalid

### Requirement: Anonymous validator identity carries no personal data

An anonymous validator identifier SHALL be a non-identifying opaque token. The validator
profile contract SHALL NOT provide a field for full name, email address, student ID, phone
number, address, or social-media account.

#### Scenario: Profile has no identifying field

- **WHEN** the anonymous validator profile is inspected
- **THEN** it exposes an identifier, the self-reported proficiency, and activity timestamps,
  and exposes no personally identifying field

#### Scenario: Identifier format is opaque

- **WHEN** an anonymous validator identifier is generated
- **THEN** it is an opaque token derived from cryptographic randomness and contains no
  personally meaningful component

### Requirement: Responses contain judgments and conditional Ilocano corrections only

The accepted response SHALL contain one of the existing four evaluation values. Correct-but-unnatural and incorrect SHALL require a non-blank Ilocano correction; correct-and-natural and cannot-evaluate SHALL reject corrections. Research translation fields or language-choice fields SHALL be rejected as unknown input. A response SHALL retain its attribution, server timestamps, and identity guarantees. Corrections SHALL never mutate the dataset entry.

#### Scenario: A valid judgment needs no translation
- **WHEN** an evaluable response contains its required correction if any
- **THEN** it passes the response contract without any language choice or translation

#### Scenario: Translation keys are refused
- **WHEN** a submitted response contains either former research translation key
- **THEN** strict input parsing refuses it before persistence

### Requirement: Judgment coverage is defined once and used everywhere

A response SHALL contribute toward collection completion exactly when it contains an evaluable evaluation and any required non-blank correction. Cannot-evaluate SHALL contribute nothing. Pure shared domain predicates SHALL determine contribution and entry completion; allocation, dashboard, review reasons, and exports SHALL agree for the same stored corpus. SQL allocation SHALL be verified against the domain rule.

#### Scenario: A missing correction contributes nothing
- **WHEN** a response has an incorrect evaluation but no non-blank correction
- **THEN** it contributes no valid judgment

#### Scenario: All consumers agree
- **WHEN** the same corpus is classified by allocation, dashboard, and export
- **THEN** their complete-entry sets agree without substituting raw response counts
