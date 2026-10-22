import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/env/server", () => ({
  getServerEnv: () => ({}),
  ServerEnvError: class extends Error {},
}));
vi.mock("@/lib/repositories/supabase", () => ({
  createSupabaseRepositories: () => ({
    validators: {},
    validations: {},
    batches: {},
    datasetEntries: {},
    entryReservations: {},
  }),
}));
import { resumeValidatorAction, acceptConsentAction } from "@/lib/validators/actions";
import { requestStartValidationAction } from "@/lib/validation/start-validation-actions";
import { requestBatchAction } from "@/lib/allocation/actions";
import { requestInterruptedBatchAction } from "@/lib/validation/recovery-actions";
import { submitValidationAction } from "@/lib/validation/actions";
import { requestNextEntryAction } from "@/lib/validation/next-entry-actions";
import { verifyBatchResponsesAction } from "@/lib/validation/verify-batch-actions";
import { POST } from "@/app/api/validation-responses/route";
import { recordOwnedRetryBeacon } from "@/lib/ops/owned-beacon";
import { hasRetiredAttemptProof } from "@/lib/security/public-attempt";
import { anonymousValidatorIdSchema } from "@/schemas/validator";

const LEGACY = "VAL_deadbeef";
const placement = {
  activeAttemptId: LEGACY,
  batchId: `${LEGACY}-historical-batch`,
  datasetEntryId: "D_1",
};
describe("retired legacy attempt capabilities", () => {
  it("keeps historical research IDs readable while distinguishing current authority", () => {
    expect(anonymousValidatorIdSchema.parse(LEGACY)).toBe(LEGACY);
    expect(hasRetiredAttemptProof(placement, "activeAttemptId")).toBe(true);
    expect(
      hasRetiredAttemptProof({ activeAttemptId: "VAL_" + "a".repeat(32) }, "activeAttemptId"),
    ).toBe(false);
    expect(hasRetiredAttemptProof({}, "activeAttemptId")).toBe(false);
  });
  it("uses the existing fresh-enrollment outcome without looking up legacy profile data", async () => {
    expect(await resumeValidatorAction({ storedId: LEGACY })).toEqual({ status: "absent" });
    expect(
      await acceptConsentAction({
        storedId: LEGACY,
        consentAccepted: true,
        consentVersion: "2026-10-22-v2",
      }),
    ).toEqual({ status: "failed", reason: "absent" });
  });
  it("cannot allocate or recover new work under the exposed identity", async () => {
    expect(await requestStartValidationAction({ validatorId: LEGACY })).toEqual({
      status: "failed",
      reason: "unknown_validator",
    });
    expect(await requestBatchAction({ validatorId: LEGACY })).toEqual({
      status: "failed",
      reason: "unknown_validator",
    });
    expect(await requestInterruptedBatchAction({ validatorId: LEGACY })).toEqual({
      status: "none",
    });
  });
  it("refuses legacy proof on saves, prefetch and checkpoints before repository operations", async () => {
    expect(
      await submitValidationAction({ ...placement, response: { evaluation: "correct_natural" } }),
    ).toEqual({ status: "failed", reason: "unknown_batch" });
    expect(await requestNextEntryAction({ ...placement, position: 1 })).toEqual({
      status: "failed",
      reason: "unknown_batch",
    });
    expect(await verifyBatchResponsesAction(placement)).toEqual({
      status: "failed",
      reason: "unknown_batch",
    });
    const response = await POST(
      new Request("https://example.test/api/validation-responses", {
        method: "POST",
        body: JSON.stringify({ ...placement, response: { evaluation: "correct_natural" } }),
      }),
    );
    expect(response.status).toBe(404);
  });
  it("cannot fabricate retry diagnostics from a legacy URL", async () => {
    const record = vi.fn(async () => {});
    expect(
      await recordOwnedRetryBeacon(placement, {
        batches: {
          findById: async () => {
            throw new Error("must not read");
          },
        },
        throttle: {
          check: () => {
            throw new Error("must not consume");
          },
        },
        origin: "origin",
        record,
      }),
    ).toBe("refused");
    expect(record).not.toHaveBeenCalled();
  });
});
