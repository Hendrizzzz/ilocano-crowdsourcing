import { createValidationResponseId } from "@/lib/domain/validation-response-id";
import {
  isRepositoryError,
  type SubmitResponseInput,
  type ValidationsRepository,
} from "@/lib/repositories";
import { isWriteIntentError, parseWriteIntent } from "@/lib/server/write-intake";
import {
  digestPublicSecurityComponent,
  formatPublicSecurityDiagnostic,
} from "@/lib/abuse/public-security-diagnostic";
import type { PublicThrottle } from "@/lib/validators/public-throttle";
import { datasetEntryIdSchema } from "@/schemas/dataset";
import { validationBatchIdSchema, validationResponseInputSchema } from "@/schemas/validation";
import { z } from "zod";
import { anonymousValidatorIdSchema } from "@/schemas/validator";

import type {
  SubmitValidationFailureReason,
  SubmitValidationResult,
} from "./validation-actions-core";

/**
 * The single-RPC submit core — the testable half of the background write path.
 *
 * No `import "server-only"` in THIS file, for the same reason
 * `validation-actions-core.ts` carries none: the decisions here — is this payload
 * acceptable, what does the function's answer mean — are pure reasoning over an injected
 * repository, so a unit test reaches every branch with no credential and no network.
 * The Route Handler owns the privileged client and the environment check, and does
 * nothing else.
 *
 * The intent schema is the SAME three keys the Server Action accepts (`batchId`,
 * `datasetEntryId`, `response`), under `strictObject`, so an attempt to smuggle a
 * validator id, a response id, timestamps, or a position is REFUSED with nothing
 * written. The validator is derived from the stored batch inside the function; the
 * response id and timestamps are minted here, from a CSPRNG and an injected clock.
 */
const submitResponseIntentSchema = z.strictObject({
  activeAttemptId: anonymousValidatorIdSchema,
  batchId: validationBatchIdSchema,
  datasetEntryId: datasetEntryIdSchema,
  response: validationResponseInputSchema,
});

export type SubmitResponseIntent = z.output<typeof submitResponseIntentSchema>;

export interface SubmitResponseDependencies {
  readonly validations: Pick<ValidationsRepository, "submitResponse">;
  /** Injected rather than read from `Date.now()` inside, so timestamps are testable. */
  readonly now: () => Date;
}

export type { SubmitValidationFailureReason, SubmitValidationResult };

/** Builds the RPC input: the participant's answer plus the server's own minted facts. */
function buildRpcInput(
  intent: SubmitResponseIntent,
  responseId: string,
  timestamp: string,
): SubmitResponseInput {
  return {
    responseId,
    batchId: intent.batchId,
    activeAttemptId: intent.activeAttemptId,
    datasetEntryId: intent.datasetEntryId,
    evaluation: intent.response.evaluation,
    correctedInstruction: intent.response.correctedInstruction ?? null,
    englishTranslation: intent.response.englishTranslation ?? null,
    filipinoTranslation: intent.response.filipinoTranslation ?? null,
    createdAt: timestamp,
  };
}

/** Request-scoped pacing dependencies. Production supplies HMAC keys for the atomic save RPC;
 * isolated core tests can inject a predicate instead. Stored batch ownership remains authoritative.
 */
export interface SubmitThrottleContext {
  readonly throttle: PublicThrottle;
  /**
   * The request-origin signal, hashed inside the throttle. The raw header
   * value never reaches storage, a research table, or an export.
   */
  readonly originKey: string;
  /**
   * Where one privacy-safe line goes on a pacing refusal or a failed
   * batch-capability check. Optional so suites that never thought about
   * abuse keep working; production always supplies it.
   */
  readonly log?: (line: string) => void;
  /** Production bundles the durable check with the insert RPC to avoid another round trip. */
  readonly persistenceRateKeys?: { readonly origin: string; readonly actor: string };
}

/**
 * Persists one completed response through exactly one versioned function call.
 *
 * "Immediately" is not a comment: this is called once per finished entry, so a validator
 * who closes the tab after the third of five has still banked three responses. There is no
 * batch-end flush anywhere in this module, and nothing here knows how many entries the
 * batch holds.
 */
export async function runSubmitResponse(
  raw: unknown,
  deps: SubmitResponseDependencies,
  throttleContext?: SubmitThrottleContext,
): Promise<SubmitValidationResult> {
  let intent: SubmitResponseIntent;
  try {
    intent = parseWriteIntent(submitResponseIntentSchema, raw, {
      schemaName: "submitResponseIntent",
    });
  } catch (error) {
    if (isWriteIntentError(error)) {
      return { status: "failed", reason: "invalid", issues: error.issues };
    }
    throw error;
  }

  // Parse before pacing. Production checks the shared quota inside the save RPC;
  // the injected predicate keeps isolated core tests independent of persistence.
  if (throttleContext !== undefined && throttleContext.persistenceRateKeys === undefined) {
    const allowed = await throttleContext.throttle.check(
      "submit",
      throttleContext.originKey,
      intent.batchId,
    );
    if (!allowed) {
      const log = throttleContext.log ?? ((): void => {});
      log(
        formatPublicSecurityDiagnostic({
          action: "submit",
          reason: "throttled",
          originDigest: digestPublicSecurityComponent(throttleContext.originKey),
          actorDigest: digestPublicSecurityComponent(intent.batchId),
        }),
      );
      return { status: "failed", reason: "throttled" };
    }
  }

  const timestamp = deps.now().toISOString();
  const input = {
    ...buildRpcInput(intent, createValidationResponseId(), timestamp),
    originDigest: throttleContext?.persistenceRateKeys?.origin,
    actorDigest: throttleContext?.persistenceRateKeys?.actor,
  };

  try {
    const outcome = await deps.validations.submitResponse(input);
    // `refused` is checked FIRST, deliberately: it is the only variant whose `status`
    // is a single literal, so it narrows cleanly. Checking `recorded` first does not —
    // that variant shares one object shape across two literals — and the fallthrough
    // then cannot name `reason`.
    if (outcome.status === "refused") {
      // A batch capability naming no batch is a probing signal, so it gets
      // the same one-line treatment as a pacing refusal — digests only,
      // outward 404 unchanged. `not_in_batch` is routine state (a wrong
      // entry for a real batch) and stays silent.
      if (
        (outcome.reason === "unknown_batch" || outcome.reason === "throttled") &&
        throttleContext !== undefined
      ) {
        const log = throttleContext.log ?? ((): void => {});
        log(
          formatPublicSecurityDiagnostic({
            action: "submit",
            reason: outcome.reason,
            originDigest: digestPublicSecurityComponent(throttleContext.originKey),
            actorDigest: digestPublicSecurityComponent(intent.batchId),
          }),
        );
      }
      return { status: "failed", reason: outcome.reason };
    }
    if (outcome.status === "already_recorded") {
      return { status: "already_recorded", datasetEntryId: intent.datasetEntryId };
    }
    return {
      status: "recorded",
      responseId: outcome.responseId,
      datasetEntryId: intent.datasetEntryId,
    };
  } catch (error) {
    if (isRepositoryError(error)) return { status: "failed", reason: "persistence" };
    throw error;
  }
}
