import { isCorrectionRequired } from "@/lib/domain/validation-response";
import type { Translate } from "@/lib/i18n/copy";
import {
  validationResponseInputSchema,
  type Evaluation,
  type ValidationResponseInput,
} from "@/schemas/validation";
import type { SubmitValidationFailureReason } from "./validation-actions-core";

export interface EntryFormInput {
  readonly evaluation: Evaluation | null;
  readonly correctedInstruction: string;
}
export const EMPTY_ENTRY_FORM_INPUT: EntryFormInput = {
  evaluation: null,
  correctedInstruction: "",
};
export interface EntryFormFields {
  readonly correction: boolean;
}
export function entryFormFields(evaluation: Evaluation | null): EntryFormFields {
  return { correction: evaluation !== null && isCorrectionRequired(evaluation) };
}
export interface EntryFormText {
  readonly correctedInstruction: string;
}
/** A changed evaluation cannot submit a correction the new choice does not accept. */
export function buildResponsePayload(
  evaluation: Evaluation,
  text: EntryFormText,
): ValidationResponseInput {
  return isCorrectionRequired(evaluation)
    ? { evaluation, correctedInstruction: text.correctedInstruction }
    : { evaluation };
}
export type EntryFormCheck =
  | { readonly complete: true; readonly payload: ValidationResponseInput }
  | { readonly complete: false; readonly fieldErrors: Readonly<Record<string, string>> };
export function checkEntryForm(input: EntryFormInput): EntryFormCheck {
  if (input.evaluation === null)
    return { complete: false, fieldErrors: { evaluation: "Please choose an evaluation." } };
  const parsed = validationResponseInputSchema.safeParse(
    buildResponsePayload(input.evaluation, input),
  );
  if (parsed.success) return { complete: true, payload: parsed.data };
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if (typeof field === "string") fieldErrors[field] ??= issue.message;
  }
  return { complete: false, fieldErrors };
}
export interface SubmitControlState {
  readonly disabled: boolean;
  readonly ariaBusy: true | undefined;
  readonly label: string;
}
export function submitControlState(isPending: boolean, t: Translate): SubmitControlState {
  return {
    disabled: isPending,
    ariaBusy: isPending ? true : undefined,
    label: t(isPending ? "validation.submitting" : "validation.submit"),
  };
}
export function failureMessageFor(reason: SubmitValidationFailureReason, t: Translate): string {
  return t(
    reason === "invalid"
      ? "validation.failure.invalid"
      : reason === "not_configured"
        ? "validation.failure.notConfigured"
        : reason === "consent_required"
          ? "consent.onward"
          : "validation.failure.persistence",
  );
}
