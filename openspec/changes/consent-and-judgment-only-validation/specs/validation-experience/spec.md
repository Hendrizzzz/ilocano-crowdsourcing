## REMOVED Requirements

### Requirement: Each evaluable response offers a translation language choice

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Remove the entire translation step, including skip controls, inputs, choices, and prompts.

## MODIFIED Requirements

### Requirement: The four evaluation choices are offered neutrally

For the presented entry the session SHALL offer **all four** approved evaluation choices — *correct and
natural*, *correct but sounds unnatural*, *incorrect*, and *cannot confidently evaluate* — through the
same visually neutral control, and SHALL NOT favour any one of them through wording, order, position,
emphasis, or default selection.

All four choices SHALL show their labels only, with no explanatory subtext beneath them.

No choice SHALL be pre-selected, and the set SHALL NOT be presented with one option visually promoted as
the expected or recommended answer.

> **This is the first point at which the already-specified visual neutrality of answer controls reaches
> a screen where an answer is actually chosen.** `design-system` specifies that answer controls are
> neutral; this requirement states that the control carrying a validator's evaluation is one of them, so
> a research-integrity property that currently has no participant-facing consequence acquires one.

#### Scenario: All four evaluation choices are offered for the presented entry

- **WHEN** a validator evaluates a presented entry
- **THEN** all four approved evaluation choices are offered

#### Scenario: No evaluation choice is pre-selected

- **WHEN** the evaluation choices are presented for an entry
- **THEN** no choice is pre-selected and no choice is presented as the expected answer

#### Scenario: The choice set is not ordered to favour an answer

- **WHEN** the evaluation choices are presented
- **THEN** no choice is given wording, order, position, or emphasis that favours it over another

### Requirement: An invalid response is prevented before a request is made

The session SHALL prevent a response from being sent while it is invalid — missing an evaluation,
or missing a required correction — and SHALL state which
input is required.

This prevention SHALL NOT be treated as the enforcement of the rule. The server SHALL remain
authoritative, and a response that is invalid SHALL be refused on the server regardless of what the
client allowed, because the in-force database constraints reject a malformed response independently of
the application.

#### Scenario: An incomplete response is not sent

- **WHEN** a validator attempts to complete a response with a required input missing
- **THEN** no request is made and the missing input is identified

#### Scenario: Prevention does not replace server enforcement

- **WHEN** a response that is invalid reaches the server
- **THEN** the server refuses it, independently of any client-side prevention

### Requirement: Each presented entry begins with a fresh validation form

When the session presents a dataset entry for validation, its form SHALL hold no state from any previously answered entry: no evaluation selected, no correction text, no field errors, and no pending submission. Advancing after a successful submit, arriving at an entry by position, or returning to an unanswered entry SHALL all present the same empty form. The reset SHALL clear the submitted payload as well as the visible inputs — hiding stale values while keeping them submittable is not a reset.

The participant's attempt/session identity and internal batch accounting SHALL NOT be cleared by the reset; only per-entry form state is entry-scoped. (Visible progress was removed by this change, so there is no progress display for the reset to preserve; the internal completed count is unchanged.)

#### Scenario: Submitting entry 1 leaves entry 2 empty

- **WHEN** a validator fills entry 1 completely, submits it successfully, and entry 2 renders
- **THEN** no evaluation is selected, every text input is empty, no error is shown, and submitting immediately is refused as an incomplete response rather than sending entry 1's answer again

#### Scenario: Errors do not survive an advance

- **WHEN** a validator triggers a field error on entry 1 and then reaches entry 2
- **THEN** entry 2 shows no error from entry 1

#### Scenario: Identity and progress survive the reset

- **WHEN** the form resets for a new entry
- **THEN** the attempt identifier, the batch, and the completed count are unchanged, and only entry-scoped state is cleared

## ADDED Requirements

### Requirement: The validating heading has no supporting paragraph

The validating page, start shell, loading skeleton, and active session SHALL omit the paragraph “One Ilocano navigation sentence at a time. Your judgment, any correction, and your translations are saved as you go.” There SHALL be no replacement subtitle or reserved blank subtitle space. Form guidance required for correcting an answer and actionable persistence errors SHALL remain available.

#### Scenario: The real and loading shells agree
- **WHEN** the validation shell is loading or presenting an entry
- **THEN** the Validating heading is shown without the removed paragraph or a paragraph-shaped placeholder
