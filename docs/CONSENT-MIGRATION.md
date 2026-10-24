# Consent and research-translation rollouts

## Current restoration (owner clarification, 2026-10-22)

The owner clarified that only WEBSITE localization should be removed. Optional
RESEARCH translations and pooled completion are restored with the forward migration
`supabase/migrations/20261022110000_restore_optional_research_translations.sql`.
The judgment-only rollout recorded below is historical and is superseded.

The reference for restoration is the last working research-translation implementation
at `78a77ac`. Restore response fields, normalized blank refusal, cannot-evaluate
exclusion, pooled judgment/English/Filipino coverage, researcher review, raw exports,
and mechanical per-field candidate selection. Keep later safeguards: strict intake,
anonymous-attempt terminology, explicit consent, and pending-adjudication markers.
Website locale controls, locale persistence, and Filipino interface copy stay retired.

The migration adds nullable `english_translation` and `filipino_translation` with
blank and cannot-evaluate checks; installs `allocate_validation_batch_v4`,
`submit_validation_response_v3`, and `record_attempt_consent_v2`; and retires their
judgment-only predecessors. New notice `2026-10-22-v2` explicitly discloses optional
translations. Existing receipts remain unchanged until renewed explicit agreement;
translations start null. No source instruction, research response, or consent is
invented, deleted, or backfilled.

Before applying, save private research and function snapshots outside Git, record
existing write grants, then briefly quiesce writes under table locks. Apply the exact
forward file in one transaction and reload PostgREST's schema. Compare every prior
research value and receipt, check the restored nullable columns and privileged RPCs,
and verify stale-consent refusal. Merge/deploy the matching green application build,
confirm the current notice on production, then restore the recorded write grants.
Do not resume the old judgment-only build against the restored RPC signatures.

Local verification includes preservation against the actual pre-restoration schema,
Unicode whitespace refusal, consent renewal/idempotency, service/public role checks,
per-language submit round trips, exhaustive pooled allocation parity, translation
form choices and direct skip, and the StrictMode batch-loading regression.
These local PostgreSQL/DOM checks do not by themselves prove the hosted rollout.

## Historical judgment-only rollout

Change: `consent-and-judgment-only-validation`. Forward migration:
`supabase/migrations/20261021120000_consent_and_judgment_only.sql`.

## What changes

New attempts must explicitly accept notice `2026-10-21-v1` alongside screening.
The server records `consent_version` and `consent_accepted_at`. Historical attempts
remain unconsented until they explicitly agree; no receipt is backfilled.
Allocation and response submission refuse missing or stale consent.

Research translations and the ENG/FIL interface are retired. A valid judgment,
including its required correction, now completes collection for an entry.
Cannot-evaluate responses do not complete entries. Disagreements still require
researcher review; the validated export remains a mechanical candidate pending
thesis adjudication.

## Preflight and backup

Use the configured Supabase Management API project, deriving its reference from
`SUPABASE_URL`. Read credentials from environment files; never print them or include
them in a URL, screenshot, log, or repository artifact. A successful API request is
required; a local SQL test does not prove access to the hosted project.

Before a hosted write, record only counts of attempts, responses, and populated
translation columns, plus the existing RPC names. Save research-row and schema
recovery snapshots outside this repository and public artifacts. Store no backup
under `data/`, `public/`, or Git. Do not mark an existing row as consented.

Preflight measured on 2026-10-22: 38 attempts, 100 responses, zero populated English
translations, zero populated Filipino translations. Both v1 allocation and
submission functions exist. These are observations at that instant, not a guarantee
that later requests cannot change the counts. Repeat the check after pausing writes.

## Coordinated application

1. Complete static, unit, DOM, PostgreSQL, build, and independent review checks.
2. Stop new enrollment and response/allocation writes for the brief schema/build
   transition. Allow in-flight work to settle; recheck counts and save the final
   recovery snapshot. Explicitly record the pause mechanism and its restoration.
3. Apply the new migration as one transaction, using the exact checked-in file.
   Earlier migrations are never edited or reapplied blindly. It adds the receipt
   pair, installs the receipt function, retires v1 allocation/submission, removes
   the dependent translation checks and columns, and installs judgment-only v2
   functions. It uses no `CASCADE` and deletes no response rows.
4. Deploy the matching application revision and restore public collection.
   Do not point the old application at the retired schema as a supported state.
5. Verify the receipt pair, absence of translation columns, v2 function signatures,
   anonymous-role denial, legacy consent refusal, and equality of every backed-up
   nontranslation research value. Report the hosted result separately from Git
   merge and CI results.

## Hosted execution record (2026-10-22)

The exact forward migration committed through the configured project's Management
API after Apply CI run `39636210738` passed. Collection was quiesced by taking table
locks and revoking `INSERT`, `UPDATE`, and `DELETE` from `service_role` on validators,
validations, validation_batches, and batch_entries. The original twelve write
grants were recorded privately before the pause and restored exactly after the
matching Apply merge `a07cf51` deployed successfully to production.

The paused snapshot still held 38 attempts and 100 responses, with zero populated
translation values. Every nontranslation research value and row count compared
equal after migration. All historical consent receipts were null. Both v1 RPCs
were retired; the new receipt, allocation, and submission functions deny public
roles. Live PostgREST checks refused a legacy batch submission with
`consent_required` and denied anonymous consent recording. A service-role probe
exercised a fresh receipt, allocation, judgment submission, and idempotent retry
inside one rolled-back transaction, leaving no probe participation data.

Production `/start` returned HTTP 200 with the current consent agreement before
collection writes were restored. Recovery snapshots remain outside Git under the
operator's private Codex backup directory. No credential or research-row content
is included in this record.

## Recovery procedure

If migration application fails, roll back its transaction before restoring the
previous collection permissions. Confirm the old functions and columns still exist.

After successful column removal, a code rollback alone is insufficient. Pause
collection, restore the removed columns/checks and prior RPC definitions from the
unchanged predecessor migrations and private schema snapshot, and restore any
removed translation values from the private backup before running the older build.
Preserve all new judgments and consent receipts when planning recovery; never replace
the live database wholesale with an older snapshot. The operator must reconcile
rows created after the snapshot rather than discard research work.
