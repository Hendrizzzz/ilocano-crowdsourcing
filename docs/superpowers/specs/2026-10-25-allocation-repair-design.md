# Allocation repair and startup performance

Approved in chat on 2026-10-25: restore the complete working v3 application contract first,
then deliver a corrected optimized startup path. Production currently exposes only v3;
the application expects v5 and receives PGRST202. Do not apply the faulty v5 blindly.

Preserve five entries, pooled judgment/English/Filipino completion, conditional corrections,
optional translations, consent v2, anonymous session attempts, immutable source data,
research exports and reservation ownership. Retain the existing 1,800-second lease; no
new continuous heartbeat or methodology change is approved.

Stage one restores only the application allocation adapter/service and matching tests.
Historical SQL stays in Git. A production-like v3-only database must serve allocations.

Stage two introduces corrected forward SQL: allocation v6 returns stored entry data,
including ordered transit-mode pairs, and a start-or-resume RPC combines screening,
consent, recovery, allocation and first-entry presentation. Repeated starts for one attempt
serialize and recover its existing work; independent attempts do not share a global lock.
Candidates locked by other allocation transactions can be skipped, while reservation
primary-key arbitration remains authoritative. Expired recovery work must reacquire its
pending leases before being presented; work held by another attempt is not shown.

The application performs two database RPCs for a normal start: the shared quota check commits
before the atomic start, so its network-origin lock cannot serialize classroom allocations. It must distinguish
temporary reservation contention from actual exhaustion. A lost acknowledgment must not
produce a second unfinished batch on retry. The result exposes only the existing first-entry
presentation fields, never source payloads or privileged credentials.

Place functions near the Seoul database, verify deployed RPC readiness before production
builds, and compare query plans rather than assume hash ordering removes sorting. Existing
compiled functions remain available during the compatibility rollout.

Verify functional contracts with unit/DOM/PGlite tests, and use a disposable real PostgreSQL
service for 40/100 concurrent logical starts over multiple connections. Report queue-inclusive
database latency and its limits; that benchmark is not a promise about Supabase Free or a
measurement of production browser latency. No fabricated production research responses.

Alternative considered: a single corrected release. The approved staged repair restores
availability sooner and keeps performance changes independently reviewable.
