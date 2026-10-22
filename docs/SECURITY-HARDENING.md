# Public validation security hardening

This change addresses the four application weaknesses identified in the 2026-10-22 review.
It does not change evaluation choices, optional research translations, consent, pooled
completion, the five-entry batch size, or the five export document formats.

## Controls

1. New corrections and research translations are limited to 8,192 characters per field.
   The response endpoint also enforces 128 KiB on actual streamed request bytes, including
   requests with missing or incorrect Content-Length. Invalid input is rejected, never
   truncated. Stored-row readers retain support for older oversized content. The SQL
   constraint is added NOT VALID so migration does not rewrite or remove existing data.
   Authenticated web downloads check a conservative 512 MiB work estimate in PostgreSQL
   before fetching response text or rendering ZIP documents. The existing operator export
   remains available for larger corpora.
2. Response submission, next-entry prefetch and batch checkpoints require the existing
   anonymous attempt identifier and compare it with stored batch ownership. A batch URL
   alone is insufficient. No additional identity, browser storage or participant step is
   introduced. The client captures its attempt once for the lifetime of its save queue.
   Historical eight-hex identifiers appeared in their batch URLs, so they are retired
   as participation credentials. Their records and export identifiers remain intact.
   Resume uses the existing fresh-enrollment path for that format. Current 128-bit
   attempts continue normally; the hosted check found no short attempt with current consent.
3. Production limits use shared PostgreSQL counters and atomic locks, including next-entry
   and checkpoint requests. Cold starts and multiple application instances share one quota.
   Origin and attempt components are domain-separated HMAC-SHA256 digests using the existing
   server secret; raw network addresses and attempt identifiers are not stored in the new
   security tables. Security metadata is excluded from research exports. Forwarded-origin
   limits depend on the hosting proxy replacing untrusted forwarding headers.
4. Retry diagnostics accept only proof of an owned, assigned placement, with a 2 KiB body
   limit and shared quotas. Their server-side deduplication key derives from the placement,
   rather than a caller-minted nonce. A diagnostic remains an untrusted client signal,
   never evidence of a confirmed persistence failure. Diagnostics remain fire-and-forget.

Five-minute quotas (origin / attempt): enroll 120 / none; resume 600 / 120;
allocate 600 / 60; session-open, next-entry and checkpoint 1,800 / 300;
submit 1,800 / 120; diagnostic beacon 120 / 10. Refused quota checks do not
consume either allowance. Expired security counters and operational events older than
30 days are swept at most once per five minutes across instances, instead of deleting
operational rows for each event. No research records are swept.

## Deployment and verification

Apply `supabase/migrations/20261022160000_public_validation_security.sql` and then
`supabase/migrations/20261022161000_retire_weak_attempt_capabilities.sql` then
`supabase/migrations/20261022162000_operational_cleanup_index.sql`, and
`supabase/migrations/20261022163000_research_export_work_budget.sql` before deploying
the matching application. It adds service-role-only functions and RLS-protected security
tables. Historical migrations are unchanged. Submission v4 wraps the existing v3 research
integrity, consent, idempotency and reservation behavior inside the same RPC, adding
ownership and quota checks without another save round trip. Older service-only RPCs remain
for compatibility; only the current application should serve public traffic. Retired
deployments must not remain publicly usable with privileged production credentials.

The existing `20261009120000_operational_monitoring.sql` migration is a prerequisite:
both operational tables must exist before enabling shared limits. The hosted rollout
found that migration missing and applied its original file unchanged. A fresh database
must apply all migration files in filename order.

The ownership protocol requires a fresh page load after deployment. A tab running the old
client does not send ownership proof and cannot safely be accepted by the new endpoint.
Deploy during a quiet collection interval; let participants finish pending answers first.
Never clear an unconfirmed queue as a workaround for an upgrade.

The pre-migration hosted preflight found 4,800 entries and 116 responses. The longest
stored correction was 70 characters; no stored research translations were present.
The conservative web-export work estimate was 47,927,616 bytes, below 536,870,912.
These measurements describe this preflight, not a permanent dataset size guarantee.
After migration, all six research-table checksums matched the preflight and all five
repository-export documents were byte-identical. A negative-path SQL benchmark measured
roughly 1.7 ms for the earlier save function and 5.0 ms for the new checked function;
this measures refusal overhead, not full user-visible save latency or a load test.

Behavioral verification covers streamed byte limits, accepted text preservation, legacy
row reads, ownership refusals, asynchronous throttles, scoped diagnostics, preflight
before export reads, and existing ZIP/operator export equivalence. PostgreSQL integration
tests apply the real migration, test new and legacy text sizes, shared quota boundaries,
expiry and cleanup, owner checks, retries, consent, optional translations, and RPC/RLS
permissions. DOM tests exercise the existing optimistic save and retry experience.

This scope does not include dependency upgrades from the separate advisory review.

A capacity fixture with 4,800 entries and 14,400 ordinary pooled responses fits the export
work guard. This is a capacity test, not a response-count requirement for collection.
