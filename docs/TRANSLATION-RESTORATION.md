# Research translation restoration (2026-10-22)

The owner's clarification removes website localization only. Research translations
remain optional response data. The active branch is `fix/restore-validation-translations`;
OpenSpec is opt-in and is not used for this correction.

## Restoration reference and retained safeguards

The last working research implementation is commit `78a77ac`. The restored shared
coverage and review-flag modules match that implementation exactly. Raw exports
match its research fields and pooled metrics while retaining the later
`distinct_attempts` naming. Mechanical candidate exports restore earliest suppliers
per field and flag multiple suppliers or ties for review; they retain the later
`pending` adjudication status in both JSON and CSV. Dashboard coverage and lateness
again use the same pooled predicate. No majority vote or adjudication is added.

| Concern | Restored behavior | Safeguards retained |
| --- | --- | --- |
| Intake and storage | Optional `englishTranslation` / `filipinoTranslation`, persisted as `english_translation` / `filipino_translation` | Strict unknown-key refusal, normalized research text, blank checks, conditional correction integrity |
| Cannot evaluate | No translations and no coverage contribution | A response may still be recorded; it never completes an entry |
| Translation basis | Corrected sentence when a correction is required; source sentence otherwise | Source dataset stays immutable; changing the judgment or correction clears stale drafts |
| Skip | Direct button saves the judgment and advances once | Draft translations are excluded from the skipped payload; duplicate clicks enqueue once |
| Completion | Valid judgment, English, and Filipino covered collectively by stored responses | Same-attempt exclusions, reservation arbitration, five-entry configured batches |
| Consent | Revised notice explicitly discloses optional translations | Existing receipts stay unchanged until explicit acceptance; timestamps come from the server |
| Website language | English only | No ENG/FIL switcher, Filipino interface catalog, or locale persistence restored |

## Verification

Executed locally on 2026-10-22: `pnpm run lint`, `pnpm run format:check`,
`pnpm run typecheck`, `pnpm run test:unit` (113 files / 1,940 tests),
`pnpm exec vitest run --project dom` (12 files / 165 tests),
`pnpm exec vitest run --project integration --maxWorkers=1 --minWorkers=1`
(20 files / 321 tests), and `pnpm run build`, all passing.

The PostgreSQL suite exercises real migration files in PGlite, including preservation
of every old nontranslation response value, identities, and receipts; null restored
translations; current-notice renewal; Unicode blank refusal; role restrictions;
submit round trips; and pooled allocation parity. It does not prove the Supabase
gateway or hosted deployment. Those are checked separately in the rollout record.

DOM tests drive English-only, Filipino-only, both, blank refusal, direct skip,
correction-based translation, stale-draft reset, and duplicate submission. The
batch-opening regression covers React StrictMode replay, changed routes, late
results from a previous batch, and rejected ownership requests. These checks
prove client behavior in happy-dom, not browser geometry.

Browser inspection used 1920×1080, 1440×900, 390×844, and 320×568. All three
expectation cards ended at approximately y=779 on both desktop sizes; the data-use
panel began at approximately y=1160 and y=980 respectively, below each first
viewport. The shared three-part panel remained readable on the screening page,
the consent checkbox began unchecked, and the narrow pages had no horizontal
overflow. No real participation or consent was submitted during browser checks.
The layout detector reported no deterministic findings; this supplements the
visual inspection and is not a substitute for it.

Hosted backup, application, and recovery procedures are in
`docs/CONSENT-MIGRATION.md`. Recovery data remains outside Git.

## Night redesign: how the choice is presented (2026-11)

The visual redesign changed the interface, not the data rules above. The separate "choose English,
Filipino or both" step is gone: "Add translation" reveals an English box and a Filipino box, and
whichever are filled in are saved with the judgment (English, Filipino or both). A box left blank is
not saved, so a blank translation can no longer be "chosen"; a response with neither filled in is the
existing skip outcome (judgment saved, advance). "Cannot confidently evaluate" never carries a
translation: its boxes are hidden and any typed text is not sent. A quick rating with the boxes closed
saves without a translation after a short delay.
