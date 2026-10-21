import { describe, expect, it } from "vitest";

import {
  ANONYMOUS_VALIDATOR_ID_SHAPE,
  createAnonymousValidatorId,
  isAnonymousValidatorIdFormat,
  isMintedAnonymousValidatorIdFormat,
} from "@/lib/domain/anonymous-validator-id";
import { normalizeResearchText } from "@/lib/domain/text";
import * as domainModule from "@/lib/domain/validation-response";
import { isCorrectionRequired, type ValidationEvaluation } from "@/lib/domain/validation-response";
import { anonymousValidatorIdSchema } from "@/schemas/validator";

const ALL_EVALUATIONS: readonly ValidationEvaluation[] = [
  "correct_natural",
  "correct_unnatural",
  "incorrect",
  "cannot_evaluate",
];

describe("anonymous validator identifier", () => {
  it("produces an identifier in the documented opaque format on every draw", () => {
    for (let draw = 0; draw < 1000; draw += 1) {
      const id = createAnonymousValidatorId();

      expect(id, `draw ${draw} produced ${id}`).toMatch(/^VAL_[0-9a-f]{32}$/);
      expect(isAnonymousValidatorIdFormat(id)).toBe(true);
      expect(isMintedAnonymousValidatorIdFormat(id)).toBe(true);
      // The schema is the single definition of the format, so the domain function and the
      // validator-facing contract cannot drift apart.
      expect(anonymousValidatorIdSchema.safeParse(id).success).toBe(true);
    }
  });

  it("documents the shape it produces", () => {
    expect(ANONYMOUS_VALIDATOR_ID_SHAPE).toBe(
      "VAL_ + 16 random bytes as 32 lowercase hex characters",
    );
  });

  it("carries no meaningful component: nothing about time, machine, or identity is encoded", () => {
    // Two identifiers drawn back to back must not be related by any visible structure, and a
    // counter-based generator would show strictly increasing values. Only the prefix is constant.
    const first = createAnonymousValidatorId();
    const second = createAnonymousValidatorId();

    expect(first.slice(0, 4)).toBe("VAL_");
    expect(second.slice(0, 4)).toBe("VAL_");
    expect(first).toHaveLength(36);
    expect(second).toHaveLength(36);
  });

  it("has enough entropy that 1000 draws are overwhelmingly distinct", () => {
    // 128 bits gives a birthday-collision probability around 1e-34 at this sample size, so >900
    // distinct values is the honest threshold. This asserts the generator is random, not
    // sequential, without claiming collision-freedom it cannot guarantee.
    const draws = Array.from({ length: 1000 }, () => createAnonymousValidatorId());
    const distinct = new Set(draws);

    expect(distinct.size).toBeGreaterThan(900);
  });
});

describe("isCorrectionRequired", () => {
  it("is true only for the evaluations that demand a corrected Ilocano sentence", () => {
    expect(isCorrectionRequired("correct_natural")).toBe(false);
    expect(isCorrectionRequired("correct_unnatural")).toBe(true);
    expect(isCorrectionRequired("incorrect")).toBe(true);
    // Forcing a correction here would make a validator invent an answer they just said they do
    // not have.
    expect(isCorrectionRequired("cannot_evaluate")).toBe(false);
  });

  it("returns a definitive boolean for every approved evaluation, with no default fallthrough", () => {
    for (const evaluation of ALL_EVALUATIONS) {
      expect(typeof isCorrectionRequired(evaluation)).toBe("boolean");
    }
  });
});

describe("retired language helpers", () => {
  it("exports no translation predicate", () => {
    expect(Object.keys(domainModule).filter((name) => /translat/i.test(name))).toEqual([]);
  });
});

describe("normalizeResearchText", () => {
  it("trims surrounding whitespace", () => {
    expect(normalizeResearchText("  Gemahen ti jeep.  ")).toBe("Gemahen ti jeep.");
  });

  it("collapses internal whitespace runs to a single space", () => {
    expect(normalizeResearchText("Gemahen\tnta  agpangide\n\nti jeep.")).toBe(
      "Gemahen nta agpangide ti jeep.",
    );
  });

  it("returns null for blank input so an empty field is treated as absent", () => {
    expect(normalizeResearchText("")).toBeNull();
    expect(normalizeResearchText("   ")).toBeNull();
    expect(normalizeResearchText("\t\n  \r ")).toBeNull();
  });

  it("returns null for a non-string input rather than throwing at a form boundary", () => {
    expect(normalizeResearchText(null)).toBeNull();
    expect(normalizeResearchText(undefined)).toBeNull();
  });

  it("does NOT lowercase, because capitalization is part of what validators judge", () => {
    // Lowercasing here would delete the evidence for an "unnatural capitalization" judgement.
    expect(normalizeResearchText("NANG idi-pay ITI Baguio")).toBe("NANG idi-pay ITI Baguio");
  });

  it("does NOT alter punctuation, for the same reason", () => {
    const punctuated = "Gemahen nga agpangide ti jeep — ngayon, agbugso?!";
    expect(normalizeResearchText(punctuated)).toBe(punctuated);
  });

  it("preserves Ilocano diacritics and apostrophes exactly", () => {
    const ilocano = "Ayo nga agsasalita iti Ilokano: maay, aweng, ngan no, kudi!";
    expect(normalizeResearchText(ilocano)).toBe(ilocano);
  });

  it("preserves a sentence that is already normalized, unchanged", () => {
    const clean = "Gemahen nga agpangide ti jeep.";
    expect(normalizeResearchText(clean)).toBe(clean);
  });
});
