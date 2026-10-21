## REMOVED Requirements

### Requirement: Evaluation, correction, and translation-choice integrity rules

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the judgment-only response and coverage contracts below; translation fields are removed, not silently ignored.

### Requirement: Pooled entry coverage is defined once and used everywhere

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the judgment-only response and coverage contracts below; translation fields are removed, not silently ignored.

## ADDED Requirements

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
