import { describe, expect, it } from "vitest";
import {
  countQualifyingValidations,
  firstCoveredAt,
  isCorrectionRequired,
  isEntryComplete,
  isQualifyingValidation,
  isValidJudgment,
  entryCoverage,
  type CoverageResponseShape,
} from "@/lib/domain/validation-response";
import {
  EVALUATION_CHOICES,
  validationResponseInputSchema,
  validationResponseSchema,
  type EvaluationVocabularyIsInSync,
  type QualifyingShapeIsInSync,
} from "@/schemas/validation";
const vocabulary: EvaluationVocabularyIsInSync = true;
const shape: QualifyingShapeIsInSync = true;
const at = "2026-10-21T00:00:00.000Z";
const stored = {
  id: "response",
  validatorId: "VAL_1234abcd",
  datasetEntryId: "D_1",
  batchId: "batch",
  createdAt: at,
  updatedAt: at,
};

describe("stored response identifiers", () => {
  it.each([{ datasetEntryId: "not-a-source-id" }, { validatorId: "named-person" }])(
    "rejects malformed attribution %j",
    (overrides) => {
      expect(
        validationResponseSchema.safeParse({
          ...stored,
          evaluation: "correct_natural",
          ...overrides,
        }).success,
      ).toBe(false);
    },
  );
});
const states = [undefined, null, "", "  \t\n", "  Nalinteg a balikas.  "] as const;
describe("judgment-only response contracts", () => {
  it("pins vocabulary and shape at compile time", () => {
    expect(vocabulary && shape).toBe(true);
  });
  for (const choice of EVALUATION_CHOICES)
    for (const correctedInstruction of states) {
      const required = choice.value === "incorrect" || choice.value === "correct_unnatural";
      const present =
        typeof correctedInstruction === "string" && correctedInstruction.trim().length > 0;
      const accepted = required ? present : correctedInstruction == null;
      it(`${choice.value} correction ${JSON.stringify(correctedInstruction)}: ${accepted}`, () => {
        const input = {
          evaluation: choice.value,
          ...(correctedInstruction === undefined ? {} : { correctedInstruction }),
        };
        expect(validationResponseInputSchema.safeParse(input).success).toBe(accepted);
        expect(validationResponseSchema.safeParse({ ...stored, ...input }).success).toBe(accepted);
        expect(isCorrectionRequired(choice.value)).toBe(required);
        expect(isValidJudgment(input)).toBe(
          choice.value !== "cannot_evaluate" && (!required || present),
        );
      });
    }
  for (const key of [
    "englishTranslation",
    "filipinoTranslation",
    "translationLanguage",
    "translationChoice",
    "english_translation",
    "filipino_translation",
  ]) {
    for (const value of [undefined, null, "", "retired value"])
      it(`rejects former ${key} even ${String(value)}`, () => {
        expect(
          validationResponseInputSchema.safeParse({ evaluation: "correct_natural", [key]: value })
            .success,
        ).toBe(false);
        expect(
          validationResponseSchema.safeParse({
            ...stored,
            evaluation: "correct_natural",
            [key]: value,
          }).success,
        ).toBe(false);
      });
  }
  it("normalizes only correction whitespace", () => {
    expect(
      validationResponseInputSchema.parse({
        evaluation: "incorrect",
        correctedInstruction: "  Awan   ti, balikas!  ",
      }).correctedInstruction,
    ).toBe("Awan ti, balikas!");
  });
  it("refuses unknown evaluations and authoritative fields in an answer", () => {
    for (const payload of [
      { evaluation: "Correct and natural" },
      { evaluation: "correct_natural", validatorId: "VAL_1234abcd" },
      { evaluation: "correct_natural", id: "response" },
    ])
      expect(validationResponseInputSchema.safeParse(payload).success).toBe(false);
  });
});
describe("judgment-only completion", () => {
  const abstain: CoverageResponseShape = { evaluation: "cannot_evaluate" };
  const malformed: CoverageResponseShape = { evaluation: "incorrect", correctedInstruction: " " };
  const judgment: CoverageResponseShape = {
    evaluation: "correct_unnatural",
    correctedInstruction: "Nalinteg.",
  };
  it("never substitutes raw response count for a judgment", () => {
    for (const rows of [
      [],
      [abstain],
      Array.from({ length: 100 }, () => abstain),
      [abstain, malformed],
    ])
      expect(isEntryComplete(rows)).toBe(false);
    expect(isEntryComplete([abstain, judgment])).toBe(true);
    expect(entryCoverage([judgment])).toEqual({ hasJudgment: true });
    expect(isQualifyingValidation(judgment)).toBe(true);
  });
  it("does not complete on an impossible unknown evaluation at runtime", () => {
    const unknown = { evaluation: "unknown" } as unknown as CoverageResponseShape;
    expect(isValidJudgment(unknown)).toBe(false);
    expect(isEntryComplete([unknown])).toBe(false);
  });
  it("counts contributing attempts once per entry", () => {
    expect(
      countQualifyingValidations([
        { ...judgment, validatorId: "a" },
        { ...judgment, validatorId: "a" },
        { ...abstain, validatorId: "b" },
        { evaluation: "correct_natural", validatorId: "c" },
      ]),
    ).toBe(2);
  });
  it("uses the earliest valid judgment timestamp and does not mutate rows", () => {
    const rows = [
      { ...judgment, createdAt: "2026-10-21T03:00:00Z" },
      { ...abstain, createdAt: "2026-10-21T00:00:00Z" },
      { evaluation: "correct_natural" as const, createdAt: "2026-10-21T01:00:00Z" },
    ];
    const before = structuredClone(rows);
    expect(firstCoveredAt(rows)).toBe("2026-10-21T01:00:00Z");
    expect(rows).toEqual(before);
    expect(firstCoveredAt([{ ...abstain, createdAt: at }])).toBeNull();
    expect(firstCoveredAt([])).toBeNull();
  });
});
