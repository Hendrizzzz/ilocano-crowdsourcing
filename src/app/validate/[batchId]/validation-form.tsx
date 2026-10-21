"use client";

import { useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Field, controlClasses } from "@/components/ui/field";
import { AnswerGroup } from "@/components/validation/answer-option";
import type { InterfaceLocale } from "@/lib/domain/locale";
import { EVALUATION_LABEL_KEYS, translatorFor } from "@/lib/i18n/copy";
import {
  EMPTY_ENTRY_FORM_INPUT,
  checkEntryForm,
  entryFormFields,
  submitControlState,
  type EntryFormInput,
} from "@/lib/validation/entry-form-flow";
import type { ValidationResponseInput } from "@/schemas/validation";
import { EVALUATION_CHOICES, evaluationSchema } from "@/schemas/validation";

export interface ValidationFormProps {
  readonly locale: InterfaceLocale;
  readonly datasetEntryId: string;
  readonly onValidSubmit: (payload: ValidationResponseInput) => void;
}

export function ValidationForm({ locale, datasetEntryId, onValidSubmit }: ValidationFormProps) {
  const t = translatorFor(locale);
  const [input, setInput] = useState<EntryFormInput>(EMPTY_ENTRY_FORM_INPUT);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [isPending, startTransition] = useTransition();
  const submittedEntryId = useRef<string | null>(null);

  const [entryId, setEntryId] = useState(datasetEntryId);

  if (entryId !== datasetEntryId) {
    setEntryId(datasetEntryId);
    setInput(EMPTY_ENTRY_FORM_INPUT);
    setFieldErrors({});
    // The latch needs no reset here: the runner remounts this form per entry, so a new entry
    // is a new latch. (Writing a ref during render is forbidden, and the remount makes it
    // unnecessary.)
  }

  const fields = entryFormFields(input.evaluation);

  function edit<K extends keyof EntryFormInput>(key: K, value: EntryFormInput[K]): void {
    setInput((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function submit(): void {
    const check = checkEntryForm(input);
    if (!check.complete) {
      setFieldErrors(check.fieldErrors);
      return;
    }

    setFieldErrors({});
    submittedEntryId.current = datasetEntryId;

    // Enqueue and advance synchronously: the runner persists in the background and shows the
    // next entry immediately. Nothing is awaited here, so nothing here can report the response
    // as saved — the queue's confirmation is the only thing that does, through the runner's
    // save status. The latch releases when the entry changes (above) or, if the runner holds
    // this entry for a backlog drain, on the next submit attempt path below.
    //
    // The runner remounts this form per entry (`key={entry.id}`), which is the primary reset;
    // the render-time reset above covers the prop-change path. Either way a second click for
    // the same entry finds the latch closed, and the queue's per-key idempotency holds even
    // if the latch is ever bypassed.
    onValidSubmit(check.payload);
  }

  // The transition covers the synchronous advance the submit triggers. There is no awaited
  // write anymore, so `isPending` is brief by construction rather than by network — the
  // control still reports its own in-progress state per `design-system`, and the latch above
  // is still what makes the single-flight guarantee.
  //
  // Entry transitions never disable this form: while the skeleton shows, this
  // component is not rendered at all, and a revealed entry arrives immediately
  // interactive. Only `isPending` governs availability here — the submit LABEL
  // stays "Save and continue" rather than borrowing the "Saving…" text, because
  // reporting a presentational pause as a server write would be exactly the routine saving
  // commentary the study removed, and `aria-busy` stays reserved for a genuine pending write.
  const submitState = submitControlState(isPending, t);

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (submittedEntryId.current === datasetEntryId) return;
        startTransition(() => {
          submit();
        });
      }}
    >
      <AnswerGroup
        legend={t("validation.evaluation.legend")}
        hint={t("validation.evaluation.hint")}
        options={EVALUATION_CHOICES.map((choice) => ({
          value: choice.value,
          label: t(EVALUATION_LABEL_KEYS[choice.value]),
        }))}
        value={input.evaluation}
        onChange={(value) => {
          // The radiogroup reports a `string`; the enum decides what may be recorded. Re-parsing
          // rather than casting means a future fifth option that reached this component without
          // being in `EVALUATION_CHOICES` would be ignored rather than stored.
          const parsed = evaluationSchema.safeParse(value);
          if (parsed.success) edit("evaluation", parsed.data);
        }}
        disabled={isPending}
        error={fieldErrors["evaluation"]}
      />

      {fields.correction ? (
        <Field
          label={t("validation.correction.label")}
          name="correctedInstruction"
          description={t("validation.correction.description")}
          error={fieldErrors["correctedInstruction"]}
          required
        >
          {({ id, describedBy, invalid }) => (
            <textarea
              id={id}
              name="correctedInstruction"
              lang="ilo"
              rows={3}
              value={input.correctedInstruction}
              disabled={isPending}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              onChange={(event) => edit("correctedInstruction", event.currentTarget.value)}
              className={controlClasses({ invalid })}
            />
          )}
        </Field>
      ) : null}
      <div className="flex flex-col gap-3">
        <Button
          type="submit"
          size="lg"
          disabled={submitState.disabled}
          aria-busy={submitState.ariaBusy}
        >
          {submitState.label}
        </Button>
      </div>
    </form>
  );
}
