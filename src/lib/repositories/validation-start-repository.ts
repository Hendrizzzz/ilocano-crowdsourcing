import type { AllocateBatchInput } from "./batches-repository";
import type { StartValidationOutcome } from "@/lib/validation/start-validation-core";

export interface ValidationStartRepository {
  start(input: AllocateBatchInput): Promise<StartValidationOutcome>;
  renew(validatorId: string, batchId: string, ttlSeconds: number): Promise<boolean>;
}
