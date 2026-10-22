import { anonymousValidatorIdSchema, anonymousValidatorIdMintSchema } from "@/schemas/validator";

/** Historical short IDs were exposed in batch URLs. Keep their research rows, retire their authority. */
export function hasRetiredAttemptProof(
  raw: unknown,
  field: "activeAttemptId" | "storedId" | "validatorId",
): boolean {
  if (typeof raw !== "object" || raw === null || !(field in raw)) return false;
  const value = (raw as Record<string, unknown>)[field];
  return (
    anonymousValidatorIdSchema.safeParse(value).success &&
    !anonymousValidatorIdMintSchema.safeParse(value).success
  );
}
