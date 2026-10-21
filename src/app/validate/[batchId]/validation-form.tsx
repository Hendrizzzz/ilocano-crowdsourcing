"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, controlClasses } from "@/components/ui/field";
import { AnswerGroup } from "@/components/validation/answer-option";
import type { InterfaceLocale } from "@/lib/domain/locale";
import { EVALUATION_LABEL_KEYS, translatorFor } from "@/lib/i18n/copy";
import {
  EMPTY_ENTRY_FORM_INPUT,
  checkEntryForm,
  entryFormFields,
  type EntryFormInput,
} from "@/lib/validation/entry-form-flow";
import {
  EVALUATION_CHOICES,
  evaluationSchema,
  validationResponseInputSchema,
  type ValidationResponseInput,
} from "@/schemas/validation";

export interface ValidationFormProps {
  readonly locale: InterfaceLocale;
  readonly datasetEntryId: string;
  readonly onValidSubmit: (payload: ValidationResponseInput) => void;
}

type TranslationChoice = "english" | "filipino" | "both";
const EMPTY_TRANSLATIONS = { englishTranslation: "", filipinoTranslation: "" };

/** One response is enqueued only after translation is explicitly supplied or skipped. */
export function ValidationForm({ locale, datasetEntryId, onValidSubmit }: ValidationFormProps) {
  const t = translatorFor(locale);
  const [input, setInput] = useState<EntryFormInput>(EMPTY_ENTRY_FORM_INPUT);
  const [stage, setStage] = useState<"judgment" | "translation">("judgment");
  const [choice, setChoice] = useState<TranslationChoice | null>(null);
  const [translations, setTranslations] = useState(EMPTY_TRANSLATIONS);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [isPending, startTransition] = useTransition();
  const submittedEntryId = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [entryId, setEntryId] = useState(datasetEntryId);
  if (entryId !== datasetEntryId) {
    setEntryId(datasetEntryId);
    setInput(EMPTY_ENTRY_FORM_INPUT);
    setStage("judgment");
    setChoice(null);
    setTranslations(EMPTY_TRANSLATIONS);
    setFieldErrors({});
  }
  useEffect(() => {
    if (stage === "translation") heading.current?.focus();
  }, [stage]);

  function edit<K extends keyof EntryFormInput>(key: K, value: EntryFormInput[K]): void {
    setInput((current) => ({ ...current, [key]: value }));
    // A translation of a previous judgment/correction must never follow a changed sentence.
    setChoice(null);
    setTranslations(EMPTY_TRANSLATIONS);
    setFieldErrors({});
  }
  function commit(skip: boolean): void {
    if (submittedEntryId.current === datasetEntryId) return;
    const judgment = checkEntryForm(input);
    if (!judgment.complete) {
      setStage("judgment");
      setFieldErrors(judgment.fieldErrors);
      return;
    }
    const payload: ValidationResponseInput = { ...judgment.payload };
    if (!skip && input.evaluation !== "cannot_evaluate") {
      if (choice === null) {
        setFieldErrors({
          translationChoice: "Choose English, Filipino, or both, or use Skip translation.",
        });
        return;
      }
      if (choice === "english" || choice === "both")
        payload.englishTranslation = translations.englishTranslation;
      if (choice === "filipino" || choice === "both")
        payload.filipinoTranslation = translations.filipinoTranslation;
    }
    const parsed = validationResponseInputSchema.safeParse(payload);
    if (!parsed.success) {
      setFieldErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message]),
        ),
      );
      return;
    }
    submittedEntryId.current = datasetEntryId;
    setFieldErrors({});
    onValidSubmit(parsed.data);
  }
  function submit(): void {
    if (stage === "translation") {
      commit(false);
      return;
    }
    const judgment = checkEntryForm(input);
    if (!judgment.complete) {
      setFieldErrors(judgment.fieldErrors);
      return;
    }
    if (input.evaluation === "cannot_evaluate") {
      commit(true);
      return;
    }
    setFieldErrors({});
    setStage("translation");
  }
  const fields = entryFormFields(input.evaluation);
  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (submittedEntryId.current !== datasetEntryId) startTransition(submit);
      }}
    >
      {stage === "judgment" ? (
        <>
          <AnswerGroup
            legend={t("validation.evaluation.legend")}
            hint={t("validation.evaluation.hint")}
            options={EVALUATION_CHOICES.map((option) => ({
              value: option.value,
              label: t(EVALUATION_LABEL_KEYS[option.value]),
            }))}
            value={input.evaluation}
            onChange={(value) => {
              const result = evaluationSchema.safeParse(value);
              if (result.success) edit("evaluation", result.data);
            }}
            disabled={isPending}
            error={fieldErrors.evaluation}
          />
          {fields.correction ? (
            <Field
              label={t("validation.correction.label")}
              name="correctedInstruction"
              description={t("validation.correction.description")}
              error={fieldErrors.correctedInstruction}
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
          <Button type="submit" size="lg" disabled={isPending} aria-busy={isPending || undefined}>
            {input.evaluation === "cannot_evaluate" ? "Save and continue" : "Continue"}
          </Button>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-3" data-translation-step="true">
            <h2 ref={heading} tabIndex={-1} className="text-heading">
              Would you like to translate this sentence?
            </h2>
            <p className="text-small text-ink-muted">
              You can translate into English, Filipino, or both. Translation is optional.
            </p>
            {fields.correction ? (
              <div className="flex flex-col gap-2">
                <p className="text-small font-semibold">Translate your corrected sentence:</p>
                <p lang="ilo" className="text-body">
                  {input.correctedInstruction}
                </p>
              </div>
            ) : null}
          </div>
          <AnswerGroup
            legend="Choose a language"
            options={[
              { value: "english", label: "English" },
              { value: "filipino", label: "Filipino" },
              { value: "both", label: "Both" },
            ]}
            value={choice}
            onChange={(value) => {
              if (value === "english" || value === "filipino" || value === "both") {
                setChoice(value);
                setFieldErrors({});
              }
            }}
            disabled={isPending}
            error={fieldErrors.translationChoice}
          />
          {(["englishTranslation", "filipinoTranslation"] as const)
            .filter(
              (name) =>
                choice === "both" ||
                (choice === "english" && name === "englishTranslation") ||
                (choice === "filipino" && name === "filipinoTranslation"),
            )
            .map((name) => (
              <Field
                key={name}
                name={name}
                label={
                  name === "englishTranslation" ? "English translation" : "Filipino translation"
                }
                error={fieldErrors[name]}
                required
              >
                {({ id, describedBy, invalid }) => (
                  <textarea
                    id={id}
                    name={name}
                    lang={name === "englishTranslation" ? "en" : "fil"}
                    rows={3}
                    value={translations[name]}
                    disabled={isPending}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      setTranslations((current) => ({
                        ...current,
                        [name]: value,
                      }));
                      setFieldErrors({});
                    }}
                    className={controlClasses({ invalid })}
                  />
                )}
              </Field>
            ))}
          <div className="flex flex-col gap-3">
            {choice !== null ? (
              <Button
                type="submit"
                size="lg"
                disabled={isPending}
                aria-busy={isPending || undefined}
              >
                Save translations and continue
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="lg"
              disabled={isPending}
              onClick={() => startTransition(() => commit(true))}
            >
              Skip translation
            </Button>
            <Button
              type="button"
              variant="quiet"
              disabled={isPending}
              onClick={() => {
                setStage("judgment");
                setFieldErrors({});
              }}
            >
              Back to judgment
            </Button>
          </div>
        </>
      )}
    </form>
  );
}
