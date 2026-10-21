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
