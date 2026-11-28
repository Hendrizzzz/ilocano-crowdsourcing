import { describe, expect, it } from "vitest";
import {
  EMPTY_ENTRY_FORM_INPUT,
  buildResponsePayload,
  checkEntryForm,
  entryFormFields,
  failureMessageFor,
  submitControlState,
} from "@/lib/validation/entry-form-flow";
import { EVALUATION_CHOICES } from "@/schemas/validation";
import { translatorFor } from "@/lib/i18n/copy";
const t = translatorFor("en");
describe("judgment-only entry form", () => {
  it("starts empty with only evaluation and correction state", () => {
    expect(EMPTY_ENTRY_FORM_INPUT).toEqual({ evaluation: null, correctedInstruction: "" });
    expect(checkEntryForm(EMPTY_ENTRY_FORM_INPUT)).toEqual({
      complete: false,
      fieldErrors: { evaluation: "Please choose an evaluation." },
    });
  });
  it.each(EVALUATION_CHOICES)("requires the approved correction for $value", ({ value }) => {
    const correction = value === "incorrect" || value === "correct_unnatural";
    expect(entryFormFields(value)).toEqual({ correction });
    expect(checkEntryForm({ evaluation: value, correctedInstruction: "" }).complete).toBe(
      !correction,
    );
    expect(checkEntryForm({ evaluation: value, correctedInstruction: "   " }).complete).toBe(
      !correction,
    );
    const input = { evaluation: value, correctedInstruction: "Mapan idiay parke." };
    const check = checkEntryForm(input);
    expect(check.complete).toBe(true);
    if (check.complete) expect(check.payload).toEqual(correction ? input : { evaluation: value });
  });
  it("omits a stale correction after changing evaluation", () => {
    expect(buildResponsePayload("cannot_evaluate", { correctedInstruction: "old" })).toEqual({
      evaluation: "cannot_evaluate",
    });
    expect(buildResponsePayload("correct_natural", { correctedInstruction: "old" })).toEqual({
      evaluation: "correct_natural",
    });
    expect(entryFormFields(null)).toEqual({ correction: false });
  });
  it("names a missing correction on the field", () => {
    const result = checkEntryForm({ evaluation: "incorrect", correctedInstruction: "" });
    expect(result.complete).toBe(false);
    if (!result.complete) expect(Object.keys(result.fieldErrors)).toContain("correctedInstruction");
  });
  it("reports pending state only on the save control", () => {
    expect(submitControlState(false, t)).toEqual({
      disabled: false,
      ariaBusy: undefined,
      label: "Save and continue",
    });
    expect(submitControlState(true, t)).toEqual({
      disabled: true,
      ariaBusy: true,
      label: "Saving…",
    });
  });
  it("gives consent refusal an actionable explanation", () => {
    expect(failureMessageFor("consent_required", t)).toBe(t("consent.onward"));
  });
  it.each([
    "invalid",
    "not_configured",
    "persistence",
    "throttled",
    "unknown_batch",
    "not_in_batch",
  ] as const)("explains %s without exposing server details", (reason) => {
    const message = failureMessageFor(reason, t);
    expect(message.length).toBeGreaterThan(20);
    expect(message).not.toMatch(
      /supabase|postgrest|validations|batch_entries|23505|constraint|SQLSTATE|undefined|\[object/i,
    );
  });
  it("states what happened to a failed answer", () => {
    for (const reason of ["invalid", "not_configured"] as const) {
      expect(failureMessageFor(reason, t)).toMatch(/nothing was saved/i);
    }
    // A transport failure keeps the payload in the save queue, and the screen says so.
    expect(failureMessageFor("persistence", t)).toMatch(/answers are kept/i);
  });
  it("does not promise retry can reopen an unconfigured study", () => {
    expect(failureMessageFor("not_configured", t)).not.toMatch(/try again/i);
    expect(failureMessageFor("not_configured", t)).toMatch(/closed at the moment/i);
  });
  it("uses one outward fault message for missing batch or membership", () => {
    expect(failureMessageFor("unknown_batch", t)).toBe(failureMessageFor("persistence", t));
    expect(failureMessageFor("not_in_batch", t)).toBe(failureMessageFor("persistence", t));
    expect(failureMessageFor("invalid", t)).not.toBe(failureMessageFor("persistence", t));
    expect(failureMessageFor("not_configured", t)).not.toBe(failureMessageFor("persistence", t));
  });
});
