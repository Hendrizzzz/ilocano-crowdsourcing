import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { SupabaseValidationsRepository } from "@/lib/repositories/supabase/validations";
import type { SupabaseClientLike } from "@/lib/repositories/supabase/client";
import type { SupabaseRpcResultLike } from "@/lib/repositories/supabase/rpc";
import type { SubmitResponseInput } from "@/lib/repositories";
const INPUT: SubmitResponseInput = {
  responseId: "R_1",
  activeAttemptId: "VAL_a",
  originDigest: "a".repeat(64),
  actorDigest: "b".repeat(64),
  batchId: "B_1",
  datasetEntryId: "D_1",
  evaluation: "incorrect",
  correctedInstruction: "Nalinteg.",
  createdAt: "2026-10-21T00:00:00Z",
};
function harness(result: SupabaseRpcResultLike) {
  const rpc = vi.fn(async () => result);
  const client: SupabaseClientLike = {
    rpc,
    from() {
      throw new Error("no direct table calls permitted");
    },
  };
  return { rpc, repository: new SupabaseValidationsRepository(client) };
}
describe("optional research translation submit repository", () => {
  it("sends eleven named arguments to v4 and returns stored attribution", async () => {
    const { rpc, repository } = harness({
      data: [{ status: "recorded", response_id: "stored", reservation_released: true }],
      error: null,
    });
    expect(await repository.submitResponse(INPUT)).toEqual({
      status: "recorded",
      responseId: "stored",
      reservationReleased: true,
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("submit_validation_response_v4", {
      p_response_id: "R_1",
      p_active_attempt_id: "VAL_a",
      p_origin_key: "a".repeat(64),
      p_actor_key: "b".repeat(64),
      p_batch_id: "B_1",
      p_dataset_entry_id: "D_1",
      p_evaluation: "incorrect",
      p_corrected_instruction: "Nalinteg.",
      p_english_translation: null,
      p_filipino_translation: null,
      p_created_at: "2026-10-21T00:00:00Z",
    });
  });
  for (const reason of ["consent_required", "unknown_batch", "not_in_batch"] as const)
    it(`preserves typed ${reason} refusal`, async () => {
      const { repository } = harness({
        data: [{ status: "refused", refusal_reason: reason }],
        error: null,
      });
      expect(await repository.submitResponse(INPUT)).toEqual({ status: "refused", reason });
    });
  it("keeps duplicate acknowledgment idempotent", async () => {
    const { repository } = harness({
      data: [{ status: "already_recorded", response_id: "first", reservation_released: false }],
      error: null,
    });
    expect(await repository.submitResponse(INPUT)).toEqual({
      status: "already_recorded",
      responseId: "first",
      reservationReleased: false,
    });
  });
  for (const data of [
    null,
    [],
    [{}, {}],
    [{ status: "recorded" }],
    [{ status: "refused", refusal_reason: "invented" }],
    [{ status: "invented" }],
  ])
    it(`refuses malformed acknowledgment ${JSON.stringify(data)}`, async () => {
      const { repository } = harness({ data, error: null });
      await expect(repository.submitResponse(INPUT)).rejects.toMatchObject({
        operation: "validations.submitResponse",
      });
    });
});
