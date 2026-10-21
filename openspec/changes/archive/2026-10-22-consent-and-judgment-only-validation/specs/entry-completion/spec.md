## REMOVED Requirements

### Requirement: An entry is complete when its stored responses collectively cover the package

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use judgment-only collection completion below. Bilingual pooled coverage is superseded.

### Requirement: A cannot-evaluate response contributes nothing toward coverage

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use judgment-only collection completion below. Bilingual pooled coverage is superseded.

### Requirement: Completion is derived from the shared pooled rule and never from a raw count

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use judgment-only collection completion below. Bilingual pooled coverage is superseded.

## ADDED Requirements

### Requirement: One valid stored judgment completes collection for an entry

A dataset entry SHALL be collection-complete when at least one stored response supplies a valid judgment under domain-contracts. It SHALL remain incomplete with no responses, only cannot-evaluate responses, or only malformed judgments missing required corrections. Translation presence and counts of responses or attempts SHALL not decide completion. Completion SHALL remain Boolean, with no validator target or completion level. The first completion instant SHALL be the earliest valid judgment's server timestamp. Collection completion SHALL not adjudicate disagreement or select a final research sentence.

#### Scenario: A judgment completes collection
- **WHEN** an entry holds one correct-and-natural response
- **THEN** it is complete without any translation

#### Scenario: A corrected judgment completes collection
- **WHEN** an entry holds an incorrect response with its required non-blank correction
- **THEN** it is complete

#### Scenario: Abstentions never complete collection
- **WHEN** every stored response is cannot-evaluate
- **THEN** the entry remains incomplete regardless of response count

#### Scenario: Review remains separate
- **WHEN** two valid judgments disagree
- **THEN** the entry is collection-complete and flagged for researcher review without a preferred answer being inferred
