import { describe, expect, it } from "vitest";
import {
  correctionsDiverge,
  evaluationsDisagree,
  requiresResearcherReview,
} from "@/lib/domain/review-flags";
import { nonQualifyingReason } from "@/lib/domain/review-reasons";
import {
  isQualifyingValidation,
  type CoverageResponseShape,
} from "@/lib/domain/validation-response";
const natural: CoverageResponseShape = { evaluation: "correct_natural" };
const correction = (text: string): CoverageResponseShape => ({
  evaluation: "incorrect",
  correctedInstruction: text,
});
describe("judgment review remains separate from collection completion", () => {
  it("flags differing judgments while ignoring abstentions and malformed judgments", () => {
    expect(evaluationsDisagree([natural, correction("A")])).toBe(true);
    expect(
      evaluationsDisagree([
        natural,
        { evaluation: "cannot_evaluate" },
        { evaluation: "incorrect" },
      ]),
    ).toBe(false);
    expect(requiresResearcherReview([natural, natural])).toBe(false);
    expect(requiresResearcherReview([])).toBe(false);
  });
  it("compares corrections after outer trimming with exact spelling and punctuation", () => {
    expect(correctionsDiverge([correction("A"), correction(" A ")])).toBe(false);
    for (const text of ["a", "A.", "A B"])
      expect(correctionsDiverge([correction("A"), correction(text)])).toBe(true);
    expect(correctionsDiverge([natural, correction(" ")])).toBe(false);
  });
  it("reasons agree with the shared contribution verdict", () => {
    const cases: [CoverageResponseShape, "unevaluable" | "missing-correction" | null][] = [
      [natural, null],
      [correction("A"), null],
      [{ evaluation: "correct_unnatural", correctedInstruction: "A" }, null],
      [{ evaluation: "cannot_evaluate" }, "unevaluable"],
      [{ evaluation: "incorrect" }, "missing-correction"],
      [correction(" "), "missing-correction"],
    ];
    for (const [row, reason] of cases) {
      expect(nonQualifyingReason(row)).toBe(reason);
      expect(isQualifyingValidation(row)).toBe(reason === null);
    }
  });
});
