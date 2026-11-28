# Proposed consent copy (NOT WIRED)

**Not wired. Needs REC/adviser sign-off and a notice version bump.**

This is the consent text that appears in the approved design reference. It is kept here as a
proposal only. The application still shows the repository's own data-use notice
(`CONSENT_NOTICE` in `src/lib/validators/consent.ts`, version `2026-10-22-v2`), restyled in the
design's consent sheet. Using this text instead would require:

1. filling every bracketed placeholder with confirmed facts,
2. research ethics committee / adviser sign-off on the wording,
3. a new notice version constant and the matching database migration, following
   `docs/CONSENT-MIGRATION.md` (legacy attempts must agree again),
4. updating the tests that pin the notice text and version.

Also note: the design line "I am 18 or older and agree to the consent." is shown in the interface,
but **18+ is not recorded server-side**. The server records only the explicit agreement and the
notice version.

## Proposed sheet

**Consent**
Saint Louis University · undergraduate thesis

Tags: Anonymous · Voluntary · Stop anytime · Private

**Who can take part**
You must be 18 or older.

**Purpose**
You rate synthetic Ilocano travel requests for Baguio City. The results test an offline navigation
app in an SLU undergraduate thesis.

**What we collect**
Your Ilocano level, your ratings, corrections, and optional translations. We do not ask for your
name, email, student ID, or phone number. [CONFIRM: no IP address or device ID is stored]

**Where it goes**
Stored in a secured database run by the research team at [STORAGE PROVIDER AND LOCATION]. Only the
research team can see individual answers. Used only for this thesis. Never sold or shared. Results
are reported as totals.

**How long we keep it**
[RETENTION PERIOD], then deleted or kept only as anonymous totals.

**Your choices**
Taking part is voluntary and you can stop at any time by closing the page. Answers you have already
submitted cannot be withdrawn, because they are anonymous.

**Risks**
None expected beyond a few minutes of your time.

**Questions**
[RESEARCHER NAMES] · [CONTACT EMAIL]
Ethics approval no. [REC APPROVAL NO.]
Data privacy contact: [DATA PRIVACY CONTACT]
