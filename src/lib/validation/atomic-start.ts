import "server-only";
import { isRepositoryError } from "@/lib/repositories";
import type { ValidationStartRepository } from "@/lib/repositories/validation-start-repository";
import { resolveBatchSize, type AllocationConfig } from "@/schemas/batch";
import type { MintedBatchIdentity } from "@/lib/allocation/allocate-batch";
import {
  startValidationIntentSchema,
  type StartThrottleContext,
  type StartValidationOutcome,
} from "./start-validation-core";
import {
  digestPublicSecurityComponent,
  formatPublicSecurityDiagnostic,
} from "@/lib/abuse/public-security-diagnostic";

export async function runAtomicStartValidation(
  raw: unknown,
  deps: {
    repository: Pick<ValidationStartRepository, "start">;
    config: AllocationConfig;
    newBatch: (validatorId: string) => MintedBatchIdentity;
    throttle: StartThrottleContext;
  },
): Promise<StartValidationOutcome> {
  const parsed = startValidationIntentSchema.safeParse(raw);
  if (!parsed.success) return { status: "failed", reason: "invalid" };
  const intent = parsed.data;
  try {
    if (
      !(await deps.throttle.throttle.check("allocate", deps.throttle.originKey, intent.validatorId))
    ) {
      deps.throttle.log?.(
        formatPublicSecurityDiagnostic({
          action: "allocate",
          reason: "throttled",
          originDigest: digestPublicSecurityComponent(deps.throttle.originKey),
          actorDigest: digestPublicSecurityComponent(intent.validatorId),
        }),
      );
      return { status: "failed", reason: "throttled" };
    }
    const identity = deps.newBatch(intent.validatorId);
    return await deps.repository.start({
      validatorId: intent.validatorId,
      batchId: identity.id,
      createdAt: identity.createdAt,
      size: resolveBatchSize(intent.requestedSize, deps.config),
      ttlSeconds: deps.config.reservationTtlSeconds,
    });
  } catch (error) {
    if (isRepositoryError(error)) return { status: "failed", reason: "persistence" };
    throw error;
  }
}
