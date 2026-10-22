import { hasRetiredAttemptProof } from "@/lib/security/public-attempt";
import { z } from "zod";
import { anonymousValidatorIdSchema } from "@/schemas/validator";
import { validationBatchIdSchema } from "@/schemas/validation";
import { datasetEntryIdSchema } from "@/schemas/dataset";
import type { BatchesRepository } from "@/lib/repositories";
import type { PublicThrottle } from "@/lib/validators/public-throttle";

const retryContextSchema = z.strictObject({
  activeAttemptId: anonymousValidatorIdSchema,
  batchId: validationBatchIdSchema,
  datasetEntryId: datasetEntryIdSchema,
});

/** A client signal is untrusted, bounded to an owned placement, and deduplicated per placement. */
export async function recordOwnedRetryBeacon(
  raw: unknown,
  deps: {
    batches: Pick<BatchesRepository, "findById">;
    throttle: PublicThrottle;
    origin: string;
    record: (dedupeMaterial: string) => Promise<void>;
  },
): Promise<"recorded" | "invalid" | "refused" | "throttled"> {
  const parsed = retryContextSchema.safeParse(raw);
  if (!parsed.success) return "invalid";
  const context = parsed.data;
  if (hasRetiredAttemptProof(context, "activeAttemptId")) return "refused";
  if (!(await deps.throttle.check("beacon", deps.origin, context.activeAttemptId)))
    return "throttled";
  const batch = await deps.batches.findById(context.batchId);
  if (
    batch === null ||
    batch.validatorId !== context.activeAttemptId ||
    !batch.entries.some((entry) => entry.datasetEntryId === context.datasetEntryId)
  )
    return "refused";
  await deps.record(`${context.batchId}:${context.datasetEntryId}`);
  return "recorded";
}
