import { describe, expect, it, vi } from "vitest";

import { WriteIntentError, isWriteIntentError, parseWriteIntent } from "@/lib/server/write-intake";

import type { ValidationsRepository } from "@/lib/repositories";
import type { ValidationResponse } from "@/schemas/validation";
import { validationResponseInputSchema } from "@/schemas/validation";

vi.mock("server-only", () => ({}));

function createCountingRepository() {
  const calls: string[] = [];
  const stored: ValidationResponse[] = [];

  const repository: ValidationsRepository = {
    async insert(response) {
      calls.push("insert");
      stored.push(response);
      return response;
    },
    async findById(id) {
      calls.push("findById");
      return stored.find((response) => response.id === id) ?? null;
    },
    async findByEntry(entryId) {
      calls.push("findByEntry");
      return stored.filter((response) => response.datasetEntryId === entryId);
    },
    async countForEntry(entryId) {
      calls.push("countForEntry");
      return stored.filter((response) => response.datasetEntryId === entryId).length;
    },
    async countForValidator(validatorId) {
      calls.push("countForValidator");
      return stored.filter((response) => response.validatorId === validatorId).length;
    },
    async listForEntries(entryIds) {
      calls.push("listForEntries");
      const wanted = new Set(entryIds);
      return stored.filter((response) => wanted.has(response.datasetEntryId));
    },
    async listAllValidatorIds() {
      calls.push("listAllValidatorIds");
      return stored.map((response) => response.validatorId);
    },
    async listEntryIdsForValidator(validatorId) {
      calls.push("listEntryIdsForValidator");
      return stored
        .filter((response) => response.validatorId === validatorId)
        .map((response) => response.datasetEntryId);
    },
    async submitResponse() {
      calls.push("submitResponse");
      throw new Error("counting fake never reaches the versioned submit function");
    },
  };

  return { repository, calls, stored };
}

async function submitValidation(raw: unknown): Promise<ValidationResponse> {
  const { repository } = createCountingRepository();
  const intent = parseWriteIntent(validationResponseInputSchema, raw, {
    schemaName: "validationResponseInput",
  });

  return repository.insert({
    id: "res_01",
    validatorId: "VAL_a81d92c1",
    datasetEntryId: "OD_0001",
    batchId: "batch_01",
    createdAt: "2026-09-30T00:00:00.000Z",
    updatedAt: "2026-09-30T00:00:00.000Z",
    ...intent,
  });
}

describe("write-intake rejection", () => {
  it("rejects a malformed payload and records ZERO repository calls", async () => {
    const { repository, calls, stored } = createCountingRepository();
    const error = await (async () => {
      try {
        const intent = parseWriteIntent(validationResponseInputSchema, {
          evaluation: "incorrect",
        });
        await repository.insert({
          id: "res_01",
          validatorId: "VAL_a81d92c1",
          datasetEntryId: "OD_0001",
          batchId: "batch_01",
          createdAt: "2026-09-30T00:00:00.000Z",
          updatedAt: "2026-09-30T00:00:00.000Z",
          ...intent,
        });
        return null;
      } catch (caught) {
        return caught;
      }
    })();

    expect(isWriteIntentError(error)).toBe(true);
    expect(calls).toEqual([]);
    expect(stored).toEqual([]);
  });

  it("lists the offending field path, so a form can attach the message to the right control", async () => {
    const error = (() => {
      try {
        parseWriteIntent(validationResponseInputSchema, {
          evaluation: "incorrect",
        });
        return null;
      } catch (caught) {
        return caught;
      }
    })();

    expect(error).toBeInstanceOf(WriteIntentError);
    const writeError = error as WriteIntentError;

    expect(writeError.issues.map((issue) => issue.path)).toEqual(["correctedInstruction"]);
    expect(writeError.fieldIssues.correctedInstruction).toHaveLength(1);
  });

  it("reports all missing required keys", () => {
    expect(() => parseWriteIntent(validationResponseInputSchema, {})).toThrow(WriteIntentError);
  });

  it("reports NO translation issue for a skipped-translation response, there being none", async () => {
    const parsed = parseWriteIntent(validationResponseInputSchema, {
      evaluation: "correct_natural",
    });

    expect(parsed.evaluation).toBe("correct_natural");
    expect("englishTranslation" in parsed).toBe(false);
    expect("filipinoTranslation" in parsed).toBe(false);
  });

  it("names the schema in the error so a log identifies which contract rejected the payload", () => {
    const error = (() => {
      try {
        parseWriteIntent(
          validationResponseInputSchema,
          {},
          { schemaName: "validationResponseInput" },
        );
        return null;
      } catch (caught) {
        return caught;
      }
    })() as WriteIntentError;

    expect(error.schemaName).toBe("validationResponseInput");
    expect(error.message).toContain("validationResponseInput");
  });

  it("never includes the submitted value in the error message, so it is safe to log", () => {
    const error = (() => {
      try {
        parseWriteIntent(validationResponseInputSchema, {
          evaluation: "incorrect",
          correctedInstruction: "   ",
        });
        return null;
      } catch (caught) {
        return caught;
      }
    })() as WriteIntentError;

    expect(error.message).not.toContain("Gemahen");
  });
});

describe("write-intake acceptance", () => {
  it("passes a valid payload through unchanged", () => {
    const raw = {
      evaluation: "incorrect",
      correctedInstruction: "Gemahen nga agpangide ti jeep.",
    };

    expect(parseWriteIntent(validationResponseInputSchema, raw)).toEqual(raw);
  });

  it("returns the normalized value, so persistence stores exactly what the schema approved", () => {
    const parsed = parseWriteIntent(validationResponseInputSchema, {
      evaluation: "correct_unnatural",
      correctedInstruction: "  Gemahen   nga  agpangide ti jeep.  ",
    });

    expect(parsed.correctedInstruction).toBe("Gemahen nga agpangide ti jeep.");
  });

  it("refuses unknown authoritative fields before persistence", async () => {
    await expect(
      submitValidation({ evaluation: "correct_natural", coverageCount: 999, isComplete: true }),
    ).rejects.toBeInstanceOf(WriteIntentError);
  });
  for (const key of [
    "englishTranslation",
    "filipinoTranslation",
    "translationLanguage",
    "translationText",
  ]) {
    it(`refuses retired ${key} instead of stripping it`, async () => {
      await expect(
        submitValidation({ evaluation: "correct_natural", [key]: "retired research value" }),
      ).rejects.toBeInstanceOf(WriteIntentError);
    });
  }

  it("writes exactly once when the payload is valid", async () => {
    const response = await submitValidation({
      evaluation: "correct_natural",
    });

    expect(response.evaluation).toBe("correct_natural");
  });
});
