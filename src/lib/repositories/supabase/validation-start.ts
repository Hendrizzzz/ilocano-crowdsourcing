import "server-only";
import { z } from "zod";
import { sceneForDestination } from "@/lib/presentation/place-photo";
import { allocatedEntrySchema, batchIdSchema } from "@/schemas/batch";
import type { ValidationStartRepository } from "../validation-start-repository";
import type { AllocateBatchInput } from "../batches-repository";
import type { SupabaseClientLike } from "./client";
import { awaitQuery, persistenceFailure, parseDomainValue } from "./rows";

const presentation = {
  batchId: batchIdSchema,
  // The database function returns the six renderable fields; the backdrop key is derived here.
  entry: allocatedEntrySchema.transform((entry) => ({
    ...entry,
    scene: sceneForDestination(entry.destination),
  })),
  position: z.number().int().min(1),
  total: z.number().int().min(1).max(50),
  completedCount: z.number().int().min(0),
};
const response = z
  .union([
    z.strictObject({ status: z.literal("started"), ...presentation }),
    z.strictObject({ status: z.literal("resumed"), ...presentation }),
    z.strictObject({ status: z.literal("exhausted") }),
    z.strictObject({ status: z.literal("busy") }),
    z.strictObject({
      status: z.literal("failed"),
      reason: z.enum(["invalid", "unknown_validator", "screening_required", "consent_required"]),
    }),
  ])
  .refine(
    (x) =>
      !(x.status === "started" || x.status === "resumed") ||
      (x.position <= x.total && x.completedCount < x.total),
  );

export class SupabaseValidationStartRepository implements ValidationStartRepository {
  constructor(private readonly client: SupabaseClientLike) {}
  async renew(validatorId: string, batchId: string, ttlSeconds: number) {
    const operation = "validation_batches.start";
    const result = await awaitQuery(operation, operation, () =>
      this.client.rpc("renew_validation_batch_v1", {
        p_validator_id: validatorId,
        p_batch_id: batchId,
        p_ttl_seconds: ttlSeconds,
      }),
    );
    if (result.error !== null) throw persistenceFailure(operation, operation, result.error);
    return parseDomainValue(z.boolean(), result.data, operation, operation);
  }
  async start(input: AllocateBatchInput) {
    const operation = "validation_batches.start";
    const result = await awaitQuery(operation, operation, () =>
      this.client.rpc("start_validation_batch_v2", {
        p_validator_id: input.validatorId,
        p_batch_id: input.batchId,
        p_batch_size: input.size,
        p_ttl_seconds: input.ttlSeconds,
        p_created_at: input.createdAt,
      }),
    );
    if (result.error !== null) throw persistenceFailure(operation, operation, result.error);
    const parsed = parseDomainValue(response, result.data, operation, operation);
    return parsed.status === "busy"
      ? { status: "failed" as const, reason: "busy" as const }
      : parsed;
  }
}
