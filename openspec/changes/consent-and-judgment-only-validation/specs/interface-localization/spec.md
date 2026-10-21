## REMOVED Requirements

### Requirement: The interface is available in English and Filipino, with English as the default

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the English-only interface contract below. Remove active localization controls, the Filipino catalog, cookie reads, and switching actions.

### Requirement: An absent, unrecognised, or tampered locale resolves to English

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the English-only interface contract below. Remove active localization controls, the Filipino catalog, cookie reads, and switching actions.

### Requirement: Every localized interface string exists in both languages

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the English-only interface contract below. Remove active localization controls, the Filipino catalog, cookie reads, and switching actions.

### Requirement: Localization covers the interface's own copy and never the research material

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the English-only interface contract below. Remove active localization controls, the Filipino catalog, cookie reads, and switching actions.

### Requirement: Switching the language changes presentation only and never the meaning of an answer

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the English-only interface contract below. Remove active localization controls, the Filipino catalog, cookie reads, and switching actions.

### Requirement: The interface locale is presentation state and is never research data

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the English-only interface contract below. Remove active localization controls, the Filipino catalog, cookie reads, and switching actions.

## ADDED Requirements

### Requirement: The public interface is English-only

The public interface SHALL render English on first paint and after hydration. It SHALL have no ENG/FIL switcher, language-selection control, Filipino interface catalog, locale cookie dependency, or language-switch action. Previously stored locale cookies SHALL have no effect. The document language SHALL be en. Ilocano source sentences and submitted corrections SHALL remain unchanged with appropriate language annotations. Human-written copy and the em-dash constraint remain in force.

#### Scenario: An old Filipino preference has no effect
- **WHEN** a request carries the former Filipino locale cookie
- **THEN** the public interface renders English and offers no language switcher

#### Scenario: Research text stays Ilocano
- **WHEN** an Ilocano entry and correction are rendered
- **THEN** their text is preserved verbatim and never translated by the interface

## REMOVED Requirements

### Requirement: Interface copy reads as written by a person

**Reason**: The owner removed all interface localization.

**Migration**: The English-only presentation contract governs this screen; no Filipino version or locale state remains.

### Requirement: Product copy carries no em dash except the site title

**Reason**: The owner removed all interface localization.

**Migration**: The English-only presentation contract governs this screen; no Filipino version or locale state remains.

### Requirement: Batch-size copy names five entries

**Reason**: The owner removed all interface localization.

**Migration**: The English-only presentation contract governs this screen; no Filipino version or locale state remains.

## ADDED Requirements

### Requirement: English copy preserves clarity and research neutrality

Active public and researcher copy SHALL use plain human English, preserve the meaning of saving and continuation promises, and retain the existing guards against encouragement, coverage claims, and cross-session recognition. No rendered product string SHALL contain U+2014 except the unchanged English meta.siteTitle, “Sadino — validate Ilocano navigation data”. Research sentences and corrections SHALL remain untouched. Active copy that names the batch size SHALL say five or 5; removed numeric progress and routine saving displays SHALL remain absent. No Filipino catalog or meaning-parity requirement remains.

#### Scenario: English copy retains the punctuation guard
- **WHEN** active catalog values and covered interface literals are scanned
- **THEN** only the unchanged English site title contains U+2014

#### Scenario: Batch copy matches the configured size
- **WHEN** active interface copy names the batch size
- **THEN** it names five entries without restoring removed progress readouts

#### Scenario: Copy does not change research material or promises
- **WHEN** interface copy is revised
- **THEN** research text stays verbatim and the saving, anonymity, neutrality, and continuation guarantees remain intact
