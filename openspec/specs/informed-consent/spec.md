# informed-consent Specification

## Purpose

Makes research data use understandable before participation and records explicit agreement against the anonymous attempt without collecting identifying information.

## Requirements

### Requirement: Research use is explained before agreement

The landing and screening screens SHALL visibly explain that Sadino uses self-reported Ilocano proficiency, judgments, and corrections to validate a synthetic Ilocano navigation dataset for the thesis study. The explanation SHALL describe protected researcher review and research-data exports, voluntary participation, the ability to stop, and that names, emails, student IDs, and phone numbers are not requested. It SHALL NOT promise unapproved retention periods, public access, future commercial uses, or deletion rights the application does not implement.

#### Scenario: Participants can read the intended use
- **WHEN** a visitor reaches screening
- **THEN** the data-use explanation is visible before the agreement and Continue control, without opening a tooltip or modal

### Requirement: Participation requires explicit versioned consent

An unchecked, keyboard-accessible agreement SHALL say “I have read how my data will be used and agree to take part in this study.” Enrollment SHALL require this agreement and one approved proficiency choice. The server SHALL reject absent or false consent and a stale or unrecognized notice version before creating an attempt. Consent SHALL be a participation agreement, not another proficiency answer or quality score.

#### Scenario: No implied agreement
- **WHEN** a visitor selects proficiency but does not agree
- **THEN** no attempt is created and an accessible error identifies the agreement

#### Scenario: Explicit agreement is recorded
- **WHEN** the visitor agrees to the current notice and enrolls successfully
- **THEN** the same attempt write records the notice version and a server-derived acceptance timestamp

#### Scenario: A stale notice is refused
- **WHEN** a submission identifies a notice version different from the one currently required
- **THEN** it creates no attempt and asks the visitor to read and agree to the current notice

### Requirement: Consent receipts belong to attempts and gate further participation

A receipt SHALL consist only of the accepted notice version and a server-derived timestamp on the anonymous attempt. No consent flag SHALL be persisted in browser storage. Existing attempts without a receipt SHALL remain without one until an explicit agreement; a migration SHALL NOT backfill consent. Allocation and response submission, including direct requests for an existing batch, SHALL refuse participation without the current receipt. A recognized attempt with proficiency SHALL be able to record consent without receiving a new identity or changing its screening answer. Recognized attempts without proficiency SHALL follow the existing screened-restart path. Repeated agreement to the same notice SHALL be idempotent. Finish SHALL remain possible without creating a receipt.

#### Scenario: Legacy attempt is not silently consented
- **WHEN** the migration runs over existing profiles
- **THEN** their receipt fields remain null and their stored research responses are not deleted

#### Scenario: A direct response cannot bypass consent
- **WHEN** an attempt without current consent submits against an already allocated batch
- **THEN** no new research response is stored and the participant receives an actionable consent-required outcome

#### Scenario: Legacy attempt consents once
- **WHEN** an existing screened attempt explicitly accepts the notice twice
- **THEN** it keeps its identity, screening answer, and original receipt timestamp for that version
