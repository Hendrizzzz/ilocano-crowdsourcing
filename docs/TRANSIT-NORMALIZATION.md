# Transit arrays and validation reset

The 2026-10-26 source revision changes only `output.transit_mode` in all 4,800 records:
absence becomes `[]`, a single mode becomes e.g. `["walk"]`, and multiple modes become
e.g. `["walk", "jeepney"]`. `walking` is renamed to `walk`; duplicate values are removed
after that rename, preserving the first occurrence and transit order. The other labels are
`jeepney`, `taxi`, and `private_vehicle`. IDs, category blocks, instructions, origin,
destination and record order are unchanged. The source hash guard now pins this revision;
a second digest proves all non-transit source fields match the previous revision.

The shared schema accepts historical null/scalar values and the `walking` alias, but emits
arrays consistently. JSON exports contain arrays. CSV transit cells contain compact JSON
for every cardinality: `[]`, `["walk"]`, or `["walk","jeepney"]`; standard CSV quoting
escapes the quotes. Existing category rules still apply: zero, one, or two modes as appropriate.

## Database rollout

Apply `supabase/migrations/20261026100000_normalized_transit_arrays.sql` before deploying
the matching application. It adds a private, service-role-only normalized view and versioned
`dataset_entries_import_v4`, `start_validation_batch_v2`, and `allocation_readiness_v2`
functions. Existing rows, research responses, consent and reservations are not rewritten.
The application reads `dataset_entries_normalized.transit_mode` as `text[]`.

Legacy `dataset_entries.transit_mode`/`transit_modes` storage and RPCs remain compatible with
the prior build. The normalized importer maps arrays into that storage; it still refuses
instruction divergence and preserves the original stored source payload. A normalized source
file does not authorize overwriting historical source payloads or human responses.
Production builds check the new readiness contract through PostgREST before publication.
Rolling back the application does not require reversing the additive migration.

## Reset validation progress manually

The reset script **deletes research responses and anonymous participation history**. It is a
separate operator action, never part of migration, import, build, CI against production or deploy.
Back up/export the research data and pause collection first so students do not lose in-flight
answers. Verify the intended database/project before running it.

1. Connect as the database owner in Supabase SQL Editor or through `psql`.
2. Execute this opt-in and the entire contents of
   `supabase/scripts/reset-validation-progress.sql` together in the **same connection**:

   ```sql
   SET sadino.reset_validation_progress = 'CONFIRM_RESET_VALIDATION_PROGRESS';
   -- Paste the complete reset-validation-progress.sql file immediately below this line.
   ```

   If `psql` is available, in PowerShell use a saved connection string without putting a password into shell history:

   ```text
   psql "$env:DATABASE_URL" -v ON_ERROR_STOP=1 -c "SET sadino.reset_validation_progress = 'CONFIRM_RESET_VALIDATION_PROGRESS'" -f supabase/scripts/reset-validation-progress.sql
   ```

3. Confirm the result: `responses`, `batches`, `attempts`, and `reservations` are zero, while
   `dataset_entries_preserved` retains its original count (4,800 for the study dataset).
4. Reload the researcher dashboard/export. Completion and response counts are derived from
   the cleared rows and therefore restart at zero. There is no separate persisted completion
   status or external watcher service; reservations are the allocation locks.
5. Validators must return to `/start`, screen and explicitly consent again. Previously open
   attempts/batch links are retired; the existing stale-attempt handling offers a fresh start.
   Resume collection only after a fresh five-entry batch can be allocated and saved.

The transaction clears validations, batches, placements, participation sessions, anonymous
attempts and their cached counters, reservations, public pacing buckets and validation-related
operational events/alerts. It preserves every dataset row byte-for-byte, schema, imports,
researcher sign-in protection, sign-in security events/alerts and maintenance configuration.
No consent is fabricated. The script takes bounded table locks, refuses unexpected foreign-key
dependencies instead of using `CASCADE`, compares the complete dataset before/after, and rolls
back on errors. If a client leaves an error transaction open, issue `ROLLBACK` before retrying.
The confirmation setting is cleared on success; repeating the reset requires opting in again.
