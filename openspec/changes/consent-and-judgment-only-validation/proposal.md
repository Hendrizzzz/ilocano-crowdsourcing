# Proposal

## Why

Participants need an explicit agreement to research data use and a readable explanation of that use before participating. The owner has also withdrawn both research translations and interface localization, and requested a more compact landing page and validation form within the existing soft neo-brutalist design system.

## What Changes

- Add a visible research data-use section and an unchecked informed-consent control before enrollment. Record the accepted notice version and server timestamp on the anonymous attempt; gate participation for existing attempts without consent.
- Bring the entire “What to expect” section and its three cards into the initial desktop viewport at the defined acceptance sizes; keep mobile cards fully readable through ordinary vertical scrolling.
- **BREAKING:** Remove research translation inputs, choices, payload fields, database columns, researcher displays, export fields, and translation-derived coverage metrics.
- **BREAKING:** Replace bilingual pooled completion with at least one valid judgment, including its required correction. A cannot-evaluate response never completes an entry. Collection completion still does not perform research adjudication.
- **BREAKING:** Remove the ENG/FIL switcher and Filipino interface, including locale persistence and switching actions. Serve the existing English copy.
- Remove all four evaluation-option descriptions and the paragraph below “Validating,” including their loading placeholders.
- The owner's clarification to remove all translations supersedes the requested skip button and revised translation prompt: neither remains in the resulting flow.

## Capabilities

### New Capabilities

- `informed-consent`: Versioned research-use notice, explicit agreement, server-owned receipt, legacy-attempt handling, and participation gates.

### Modified Capabilities

- `validator-onboarding`: Consent before enrollment, research-use disclosure, fully visible expectation cards, and English-only resume copy.
- `domain-contracts`: Judgment/correction-only response contract and coverage rule.
- `entry-completion`: Completion from a valid stored judgment without translations.
- `batch-completion`: Remove the retired bilingual finished-card contract while preserving checkpoint behavior.
- `batch-recovery`: Remove the retired bilingual recovery-offer contract.
- `batch-allocation`: Database eligibility uses judgment-only completeness.
- `research-schema`: Forward migration for consent metadata, translation-column removal, and revised privileged RPCs and constraints.
- `validation-experience`: Label-only evaluation choices, no translation step, and no validation-heading paragraph.
- `interface-localization`: Retire multilingual presentation, switcher, cookie, and locale mutation.
- `researcher-dashboard`: Judgment-only completion and diagnostics, with no translation display or language coverage.
- `research-export`: Raw and validated documents without translation fields or coverage metadata.

## Impact

Touches onboarding, application shell, validation form/skeleton/session, schemas, shared completion/review functions, Supabase repositories and RPCs, researcher views, exports, and their unit/DOM/PostgreSQL tests. No new production dependency, dataset modification, batch-size change, identity collection, majority-vote adjudication, or design-system replacement is proposed. Existing migrations and archived specifications remain unchanged. Dropping populated translation columns is irreversible; the implementation must provide a preflight and recovery procedure before a hosted migration is performed. This proposal does not execute a hosted write.
