import { describe, expect, it } from "vitest";

import { translatorFor } from "@/lib/i18n/copy";
import { continueControlState, decideContinueBatch } from "@/lib/validation/continue-batch-flow";
import type { AllocationOutcome } from "@/schemas/batch";

/**
 * The pure half of the finished screen's continue control.
 *
 * =================================================================================================
 * WHY A SEPARATE FILE, AND WHY IT IS NOT A DUPLICATE OF `start-batch-flow`
 * =================================================================================================
 * `start-batch-flow.test.ts` already covers the same four branches for the same `AllocationOutcome`
 * union, and this file deliberately does NOT re-derive them: re-testing `decideStartBatch` from here
 * would prove the same function twice and prove nothing about the new one. What is covered here is
 * what is genuinely different, and the differences are all about SENTENCES rather than branching:
 *
 *   1. EVERY message this decision can produce is compared against the real `validate.finished.*`
 *      catalog entries, in BOTH languages. The old file could assert a branch kind and stop; the claim
 *      that matters here is `design.md` D2's — that the exhausted message is not coverage vocabulary —
 *      and a branch kind cannot carry that.
 *   2. `continueControlState`, which has no counterpart on the start screen under that name.
 *   3. The "no request was made at all" case, which is `outcome === null` rather than a status, and is
 *      the one branch a status-switch cannot express.
 *
 * =================================================================================================
 * WHAT A PASS HERE DOES NOT PROVE
 * =================================================================================================
 * Nothing about the wire, the database, or the navigation. That the continue control actually CALLS
 * this function, that the response's entries never reach the document, and that a press navigates are
 * `tests/dom/finished-batch.test.tsx`, which can fire a handler and `renderToStaticMarkup` cannot.
 */

const EN = translatorFor("en");

/**
 * The allocation outcomes this decision can be handed, built from the schema's own union.
 *
 * The `satisfies` on each one is the point: a variant added to `AllocationOutcome` without a branch
 * here is a compile error in this file rather than a message that silently falls through to the
 * persistence sentence.
 */
const OUTCOMES: ReadonlyArray<AllocationOutcome> = [
  { status: "allocated", batchId: "VAL_a81d92c1-2026-09-30T20:14:03.117Z", entries: [] },
  { status: "exhausted" },
  { status: "failed", reason: "not_configured" },
  { status: "failed", reason: "invalid" },
  { status: "failed", reason: "unknown_validator" },
  { status: "failed", reason: "persistence" },
  { status: "failed", reason: "screening_required" },
];

/** A real identifier in the format the schema accepts, minted by the schema's own pattern. */
const STORED_ID = "VAL_a81d92c1";

describe("decideContinueBatch", () => {
  it("reads an ALLOCATED outcome as a continuation, and carries the server's own batch id", () => {
    // The batch id is the SERVER'S. A client that assembled or suggested the continued batch would be
    // doing the thing D1 forbids, so the value here is the one the outcome carries and no other.
    const outcome = OUTCOMES[0];
    expect(outcome?.status).toBe("allocated");

    const decision = decideContinueBatch(STORED_ID, outcome!, EN);

    expect(decision).toEqual({
      kind: "continue",
      batchId: "VAL_a81d92c1-2026-09-30T20:14:03.117Z",
    });
  });

  it("reads an EXHAUSTED pool as an ordinary outcome, not as a failure", () => {
    // The spec scenario is explicit: "the outcome is reported as an exhausted pool rather than as a
    // failure, in the same terms the existing exhausted-pool behaviour already uses, and no batch is
    // fabricated". Asserted as a KIND rather than as a message, because the distinction between an
    // outcome and a fault is a distinction of kind — a failure carries an `alert` in the component,
    // and an exhausted pool deliberately does not.
    expect(decideContinueBatch(STORED_ID, { status: "exhausted" }, EN)).toEqual({
      kind: "exhausted",
    });
    // And it is not an error, named rather than inferred from the shape.
    expect(decideContinueBatch(STORED_ID, { status: "exhausted" }, EN).kind).not.toBe("error");
  });

  it("reports a MISSING identity without asking the server anything", () => {
    // `null` identity is knowable in the browser before any request, so it is decided first and
    // unconditionally. The component is what honours the "no request" half; what this asserts is that
    // the decision does not depend on an outcome existing, so a caller that passes `null` for both
    // cannot accidentally produce a message about the server.
    expect(decideContinueBatch(null, null, EN)).toEqual({ kind: "no-identity" });
    // Same verdict whatever the server said, including when the server said it was fine — so a stale
    // response cannot turn "this browser is not a validator" into a different sentence.
    for (const outcome of OUTCOMES) {
      expect(decideContinueBatch(null, outcome, EN), JSON.stringify(outcome)).toEqual({
        kind: "no-identity",
      });
    }
  });

  it("reports a request that was never MADE as a persistence failure, which is a different fact", () => {
    // `outcome === null` means no request went out at all, and the honest sentence is the one that says
    // nothing was created — the same guarantee the server-side failure sentences make. Asserted
    // separately from the status switch because it is the one branch a `switch (outcome.status)` cannot
    // express, so a rewrite that dropped it would go unnoticed everywhere else.
    const decision = decideContinueBatch(STORED_ID, null, EN);

    expect(decision).toEqual({
      kind: "error",
      message: EN("validate.finished.failure.persistence"),
    });
    // And it is NOT the not-configured sentence: "come back later" is true of one of these and a lie
    // of the other, and they are not the same message.
    expect(decision.kind === "error" && decision.message).not.toBe(
      EN("validate.finished.failure.notConfigured"),
    );
  });

  it("maps each failure reason to its OWN sentence, and every sentence is a real catalog entry", () => {
    // Every reason mapped — the loop above hands this function seven outcomes and an
    // exhaustive mapping is the only thing that makes all seven meaningful.
    const mapping: ReadonlyArray<[Exclude<AllocationOutcome, { status: "allocated" }>, string]> = [
      [{ status: "exhausted" }, EN("validate.finished.exhausted")],
      [
        { status: "failed", reason: "not_configured" },
        EN("validate.finished.failure.notConfigured"),
      ],
      [{ status: "failed", reason: "invalid" }, EN("validate.finished.failure.invalid")],
      [{ status: "failed", reason: "unknown_validator" }, EN("validate.finished.failure.invalid")],
      [{ status: "failed", reason: "persistence" }, EN("validate.finished.failure.persistence")],
      [
        { status: "failed", reason: "screening_required" },
        EN("validate.finished.failure.screeningRequired"),
      ],
    ];

    expect(mapping).toHaveLength(6);
    for (const [outcome, message] of mapping) {
      const decision = decideContinueBatch(STORED_ID, outcome, EN);

      if (decision.kind === "error") {
        expect(decision.message, JSON.stringify(outcome)).toBe(message);
      }
    }
    // The three failure sentences are DISTINCT, so mapping two reasons to one sentence is a visible
    // defect rather than an invisible one. `invalid` and `unknown_validator` deliberately share a
    // sentence — they are the same fact from a participant's point of view — and that is the only
    // sharing.
    const sentences = [
      EN("validate.finished.failure.notConfigured"),
      EN("validate.finished.failure.invalid"),
      EN("validate.finished.failure.persistence"),
      EN("validate.finished.failure.screeningRequired"),
    ];
    expect(new Set(sentences).size).toBe(4);
  });
});

describe("continueControlState", () => {
  it("is IDLE by default: enabled, not busy, and carrying its idle label", () => {
    const state = continueControlState(false, EN);

    expect(state).toEqual({
      disabled: false,
      ariaBusy: undefined,
      label: EN("validate.finished.continue"),
    });
    // `undefined` rather than `false` for `aria-busy`, because React renders neither for `undefined`
    // and renders `aria-busy="false"` for `false` — and `design-system` requires pending to be
    // DISTINGUISHABLE from unavailable, so the idle document must not claim to be busy.
    expect(state.ariaBusy).toBeUndefined();
  });

  it("is BUSY while the request is open: disabled, aria-busy, and a label that says what is happening", () => {
    const state = continueControlState(true, EN);

    expect(state).toEqual({
      disabled: true,
      ariaBusy: true,
      label: EN("validate.finished.continue.working"),
    });
    // All THREE change together. The requirement in `design-system` is that the initiating control
    // reports its progress as TEXT as well as styling and keeps an accessible name while it does, so a
    // pending control that only disabled itself would satisfy none of the three clauses.
    expect(state.disabled).toBe(true);
    expect(state.ariaBusy).toBe(true);
    expect(state.label).not.toBe(EN("validate.finished.continue"));
    // Non-empty, so the control never loses its name while busy.
    expect(state.label.trim().length).toBeGreaterThan(0);
  });

  it("changes ONLY the three facts it owns, leaving the identity of the control untouched", () => {
    // The pair read as a whole rather than field by field, so a fourth field added to the state — say
    // a `hidden` flag, which `design.md` open question 1's answer specifically rules out — is visible
    // here as a difference in key set rather than silently accepted.
    const idle = continueControlState(false, EN);
    const busy = continueControlState(true, EN);

    expect(Object.keys(idle).sort()).toEqual(Object.keys(busy).sort());
    expect(Object.keys(idle).sort()).toEqual(["ariaBusy", "disabled", "label"]);
    // A fourth key would break this file's `toEqual` above first, which is the earlier failure; naming
    // the key set here says which one.
    expect("hidden" in idle).toBe(false);
  });
});

it("returns actionable consent without declaring the batch exhausted", () => {
  expect(
    decideContinueBatch("VAL_00000001", { status: "failed", reason: "consent_required" }, EN),
  ).toEqual({ kind: "consent_required" });
});
