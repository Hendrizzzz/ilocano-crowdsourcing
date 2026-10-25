"use server";
import { hasRetiredAttemptProof } from "@/lib/security/public-attempt";

import { headers } from "next/headers";

import { resolveOriginKey } from "@/lib/admin/origin";
import { ServerEnvError, getServerEnv } from "@/lib/env/server";
import { createValidationStartRepository } from "@/lib/repositories/supabase";
import { allocationConfigSchema } from "@/schemas/batch";
import { sharedPublicThrottle } from "@/lib/security/public-throttle";

import { defaultBatch } from "@/lib/allocation/allocate-batch";
import type { StartValidationOutcome } from "./start-validation-core";
import { runAtomicStartValidation } from "./atomic-start";

function logForOperator(message: string, error: unknown): void {
  // No error-monitoring dependency exists yet. `ServerEnvError`'s message names a MISSING
  // VARIABLE and no value; a `RepositoryError` message describes an operation, not a
  // credential. See the identical helper in `@/lib/allocation/actions`.
  console.error(`[sadino:start-validation] ${message}`, error);
}

export async function requestStartValidationAction(raw: unknown): Promise<StartValidationOutcome> {
  try {
    // `getServerEnv()` is called EXPLICITLY, before the repositories are constructed, so a
    // missing credential is a named configuration error rather than a client-construction
    // failure — the two are indistinguishable to a caller otherwise, and they have different
    // fixes. The ORDER is asserted in `start-validation-actions-wrapper.test.ts`, not here,
    // because only that file can see it.
    getServerEnv();

    if (hasRetiredAttemptProof(raw, "validatorId"))
      return { status: "failed", reason: "unknown_validator" };
    const jar = await headers();

    return await runAtomicStartValidation(raw, {
      repository: createValidationStartRepository(),
      config: allocationConfigSchema.parse({}),
      newBatch: (validatorId) => defaultBatch(validatorId, new Date()),
      throttle: {
        throttle: sharedPublicThrottle,
        originKey: resolveOriginKey((name) => jar.get(name)),
        log: (line) => console.info(`[sadino:abuse] ${line}`),
      },
    });
  } catch (error) {
    // A configuration failure is thrown while BUILDING dependencies, so it never reaches
    // the core. Translate it here, and log the real cause.
    if (error instanceof ServerEnvError) {
      logForOperator("validation start requested with no database configured", error);
      return { status: "failed", reason: "not_configured" };
    }
    logForOperator("validation start request failed before reaching the service", error);
    return { status: "failed", reason: "persistence" };
  }
}
