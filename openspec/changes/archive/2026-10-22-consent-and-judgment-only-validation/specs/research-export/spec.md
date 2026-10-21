## REMOVED Requirements

### Requirement: Each validator's research text is exported separately and unmerged

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the complete judgment-only export contract below; existing produced artifacts remain historical documents and are not rewritten.

### Requirement: Coverage contributions are reported distinctly per response

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the complete judgment-only export contract below; existing produced artifacts remain historical documents and are not rewritten.

### Requirement: Pooled completion and review status are exported per entry

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the complete judgment-only export contract below; existing produced artifacts remain historical documents and are not rewritten.

### Requirement: Dataset categories are preserved

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the complete judgment-only export contract below; existing produced artifacts remain historical documents and are not rewritten.

### Requirement: JSON and CSV forms are both produced and both round-trip

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the complete judgment-only export contract below; existing produced artifacts remain historical documents and are not rewritten.

### Requirement: The export runs as an operator command and as one authenticated download, and performs no research-data write

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the complete judgment-only export contract below; existing produced artifacts remain historical documents and are not rewritten.

### Requirement: The export run produces the raw and validated documents

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the complete judgment-only export contract below; existing produced artifacts remain historical documents and are not rewritten.

### Requirement: A validated record carries its judgment metadata under response/attempt terminology

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the complete judgment-only export contract below; existing produced artifacts remain historical documents and are not rewritten.

### Requirement: Raw export identifiers use response/attempt terminology

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the complete judgment-only export contract below; existing produced artifacts remain historical documents and are not rewritten.

### Requirement: Raw records carry category and source provenance under response/attempt terms

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the complete judgment-only export contract below; existing produced artifacts remain historical documents and are not rewritten.

### Requirement: Validated records carry judgment metadata and source provenance

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the complete judgment-only export contract below; existing produced artifacts remain historical documents and are not rewritten.

## ADDED Requirements

### Requirement: Research exports preserve each judgment without translation fields

The existing operator command and authenticated download SHALL produce raw and validated JSON and CSV documents with matching record keys and round-trippable escaping. Every stored response SHALL appear separately in the raw output, with response_id, attempt_id, self-reported proficiency, evaluation, correction, submission timestamp, judgment contribution, and its original category and source provenance. Translation text, language coverage flags and counts, translation choices, and missing-language reasons SHALL be absent everywhere, including document summaries and validated records. Entry summaries SHALL report raw responses, valid judgments, Boolean completion under entry-completion, and researcher review status. Overall totals SHALL be recomputable from the exported responses. The validated document SHALL retain one mechanical candidate per complete entry, derived from the earliest valid judgment by server timestamp with the existing arbitrary response-ID tie-break and explicit review marking for disagreement or ties. All active categories, canonical unpadded identifiers, source-local numeric IDs, category names, and the existing source/output fields exposed by each document SHALL remain lossless. The validated output SHALL retain its endpoints, scalar modes, and ordered Double Transit Mode pairs. The raw export SHALL retain its existing nontranslation field set without adding unrelated columns. Each validated JSON and CSV record SHALL carry adjudication_status=pending so a standalone CSV never presents the mechanical candidate as adjudicated research truth. Attempts SHALL never be labeled as distinct humans. Exports SHALL remain protected and read-only.

#### Scenario: Raw and validated documents contain no translation fields
- **WHEN** the command or authenticated download generates its documents
- **THEN** no record, summary, or CSV header contains translation text or language coverage fields

#### Scenario: Corrections are never merged
- **WHEN** two responses offer different corrections
- **THEN** both raw records remain distinct; the validated document keeps the existing one-candidate-per-entry shape, uses the earliest valid judgment by server timestamp with smallest response ID as an arbitrary tie-break, preserves that response's attribution, and marks disagreement or ties for review

#### Scenario: JSON and CSV agree
- **WHEN** corrections contain commas, quotes, line breaks, or Ilocano characters
- **THEN** CSV parsing and JSON parsing reproduce the same values and record counts

#### Scenario: Completion is consistent
- **WHEN** exported completion is compared with allocation and dashboard over the same corpus
- **THEN** their complete-entry sets agree and cannot-evaluate-only entries remain incomplete

#### Scenario: Export does not adjudicate or write
- **WHEN** either export entry point runs
- **THEN** it performs no research-data write, performs no adjudication, and labels the validated document as a deterministic mechanical candidate pending thesis-approved adjudication rather than final research truth
