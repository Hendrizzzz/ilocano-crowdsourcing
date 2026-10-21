## REMOVED Requirements

### Requirement: The database independently enforces research-integrity rules with per-language translation allowance

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Apply a forward migration to the current schema; keep all earlier migration files unchanged and use the judgment-only constraints below.

### Requirement: The bilingual representation replaces the single optional translation

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Apply a forward migration to the current schema; keep all earlier migration files unchanged and use the judgment-only constraints below.

## ADDED Requirements

### Requirement: The schema enforces judgment-only integrity and stores consent receipts

The validations table SHALL have no research translation or translation-language columns. It SHALL retain the existing evaluation vocabulary, conditional correction constraints, response identity and attribution, foreign keys, and uniqueness per attempt and entry. The validators table SHALL add a nullable acceptance timestamp and notice-version pair, both absent for legacy attempts or both valid when present. New participation SHALL require current consent. The database submission and allocation boundaries SHALL independently enforce the consent gate. Research tables and privileged functions SHALL retain deny-public access and service-role-only execution.

#### Scenario: Database refuses an incomplete correction
- **WHEN** a stored incorrect response omits its correction
- **THEN** PostgreSQL rejects it independently of client validation

#### Scenario: Receipt is never fabricated for historical attempts
- **WHEN** the migration is applied over existing attempts
- **THEN** each pre-existing receipt remains absent and the identifying-data column set remains empty

#### Scenario: Public callers cannot use the new functions
- **WHEN** anon or authenticated roles call the revised privileged functions
- **THEN** execution is refused

### Requirement: Translation retirement uses an explicit forward migration

A new forward migration SHALL remove translation-dependent functions and checks before removing the translation columns, and SHALL replace allocation and response submission with functions implementing current contracts. It SHALL preserve all validation rows, corrections, dataset entries, identifiers, and attempt history. Existing migration files SHALL remain byte-identical. Deployment SHALL include a preflight reporting populated translation counts without printing their text and an operator recovery procedure for the removed values. No wildcard cascade SHALL silently remove unrelated objects.

#### Scenario: Existing responses survive retirement
- **WHEN** the migration runs over evaluable responses with populated translation columns
- **THEN** those rows and their judgments and corrections remain intact while the translation columns no longer exist

#### Scenario: Allocation works after columns disappear
- **WHEN** allocation and submission are exercised after the forward migration
- **THEN** neither references a removed column and both use the judgment-only rule
