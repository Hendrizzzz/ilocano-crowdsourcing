## REMOVED Requirements

### Requirement: Coverage figures are computed from pooled coverage

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the judgment-only researcher figures and review contract below.

### Requirement: Entries are flagged for researcher review by disagreement among valid judgments

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the judgment-only researcher figures and review contract below.

### Requirement: Each entry can be inspected in full

**Reason**: The owner withdrew bilingual collection and interface translation.

**Migration**: Use the judgment-only researcher figures and review contract below.

## MODIFIED Requirements

### Requirement: Protected overview shows the approved figures

The protected researcher area SHALL show an overview with exactly the figures the thesis team
approved: total dataset entries, entries complete, entries incomplete, overall completion percentage,
total qualifying validations, total stored responses, cannot-evaluate responses, enrolled attempts,
attempts with responses, zero-response attempts, evaluation distribution, proficiency breakdown,
entries requiring researcher review, entries holding more than one valid judgment, and
late-arrival responses. The overview SHALL NOT
show placeholder figures: a number on the dashboard is a measurement over stored research data.

The interim list this requirement previously specified — totals, the partition, the percentage, and
the retained breakdowns without first-class abstention, raw, overlap, or lateness figures — is
replaced by the list above. An entry with one qualifying validation and an entry with forty are
still both complete and the platform still ranks neither; the new figures count responses and
judgments, never levels of completeness for one entry.

`attempts with responses` is the renamed `totalValidators`: distinct attempt identifiers holding
at least one stored response, identical value, clearer name. `enrolled attempts` counts every
stored attempt profile whether or not it ever responded. `zero-response attempts` counts enrolled
attempts with no stored response. The three satisfy `enrolled === withResponses + zeroResponse`,
derived from the stored row sets rather than from a counter.

#### Scenario: Overview shows every approved figure

- **WHEN** a researcher with a verified session opens the researcher area
- **THEN** the overview shows all fifteen approved figures, each computed from stored data

#### Scenario: No placeholders

- **WHEN** the underlying data for a figure is absent (for example zero validators so far)
- **THEN** the dashboard shows a real zero or an explicit empty state, never a sample value

#### Scenario: Overview is unreachable without a session

- **WHEN** the overview is requested without a verified session
- **THEN** the existing access-boundary refusal answers, and no figure is served

#### Scenario: No figure reports a level of completeness for one entry

- **WHEN** the overview reports an entry's standing
- **THEN** it reports that entry as complete or incomplete, and reports no fraction, percentage, or
  ladder position for it

#### Scenario: Abstention and raw volume are first-class figures

- **WHEN** the overview is shown over a corpus holding cannot-evaluate responses among other rows
- **THEN** the cannot-evaluate figure equals the stored rows with that evaluation, and the raw
  figure equals all stored rows, and neither is derived from the other

#### Scenario: Enrollment without a response is visible as a zero-response attempt

- **WHEN** one attempt profile exists and it has no validation response
- **THEN** enrolled attempts is 1, attempts with responses is 0, and zero-response attempts is 1

#### Scenario: Responding attempt leaves zero-response bucket

- **WHEN** two enrolled attempts exist and one of them has stored responses
- **THEN** enrolled attempts is 2, attempts with responses is 1, and zero-response attempts is 1

#### Scenario: Multiple responses count one attempt once

- **WHEN** one attempt owns five stored responses
- **THEN** attempts with responses is 1

#### Scenario: Partition invariant

- **WHEN** the three attempt figures are read together
- **THEN** enrolled attempts equals attempts with responses plus zero-response attempts

### Requirement: Overlap and late arrivals are reported as diagnostics, not errors

The overview SHALL report the number of entries holding more than one valid judgment, and the
number of responses recorded after their entry's first valid judgment, each with the entry
identifiers behind it. An extra judgment is overlap from distinct attempts — the uniqueness
constraint makes same-attempt duplication impossible, so every extra judgment is a different
attempt's work. A late arrival is a response whose server-minted `createdAt` is after its entry's
first valid judgment — evidence of concurrent validation races, not of a fault.

Neither figure SHALL be presented as an error, a violation, or a quality score. Both SHALL be
computed by pure functions over stored rows, and both SHALL be zero — not absent — over a corpus
with no overlap or no late arrivals.

#### Scenario: Overlap names the entries holding extra packages

- **WHEN** an entry holds two valid judgments from two attempts and the overview is shown
- **THEN** the overlap figure counts that entry once, and the entry is identified, and the entry
  is still reported complete rather than demoted

#### Scenario: Late arrivals are ordered by the server clock, not the client

- **WHEN** a response is stored after its entry already held a valid judgment
- **THEN** it counts as late exactly when its server-minted `createdAt` is after the entry's
  first valid judgment, regardless of when any client claims to have acted

#### Scenario: No overlap means zero, not an empty state that hides the figure

- **WHEN** no entry holds more than one valid judgment
- **THEN** the overlap figure reads zero and still names no entry, rather than the figure being
  withheld

## ADDED Requirements

### Requirement: Dashboard coverage and inspection use judgments only

Complete and incomplete entry figures and the overall percentage SHALL use the shared judgment-only completion rule. No language coverage metric, missing-language reason, translation display, or bilingual package label SHALL remain. Raw responses, valid judgments, cannot-evaluate responses, attempt figures, distributions, overlap, and late arrivals SHALL remain measured over stored data. A valid-judgment overlap means more than one valid judgment for an entry; late arrival means after the earliest valid judgment. Entry inspection SHALL retain the full source data, including both Double Transit Mode modes, and show each response's evaluation, correction, self-reported proficiency, and judgment contribution separately. Disagreeing evaluations or distinct corrections SHALL flag review. No majority vote or automatic adjudication SHALL choose an answer.

#### Scenario: Judgment-only response completes the dashboard entry
- **WHEN** an entry has one valid judgment
- **THEN** the overview counts it complete and inspection shows no missing-translation warning

#### Scenario: Disagreement remains visible
- **WHEN** valid judgments disagree on evaluation or correction
- **THEN** each remains separately inspectable and the entry is flagged for review

#### Scenario: Abstentions remain incomplete
- **WHEN** an entry has only cannot-evaluate responses
- **THEN** its raw response count increases but completion does not
