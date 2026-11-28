"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { Reveal } from "@/components/ui/reveal";
import { RatingCards } from "@/components/validation/rating-cards";
import { normalizeResearchText } from "@/lib/domain/text";
import { isCorrectionRequired } from "@/lib/domain/validation-response";
import type { InterfaceLocale } from "@/lib/domain/locale";
import { EVALUATION_LABEL_KEYS, translatorFor } from "@/lib/i18n/copy";
import { checkEntryForm } from "@/lib/validation/entry-form-flow";
import {
  EVALUATION_CHOICES,
  validationResponseInputSchema,
  type Evaluation,
  type ValidationResponseInput,
} from "@/schemas/validation";

export interface ValidationFormProps {
  readonly locale: InterfaceLocale;
  readonly datasetEntryId: string;
  readonly onValidSubmit: (payload: ValidationResponseInput) => void;
  /** The sentence being judged, rendered at the top of the scrolling body. */
  readonly sentence?: ReactNode;
  /** The last sentence of the batch: the primary button says Finish instead of Next. */
  readonly isLast?: boolean;
  /**
   * The entry's original Ilocano sentence. A rating that needs a correction prefills the box with
   * it, and Next stays disabled until the trimmed text is non-empty and differs from it (exact,
   * case-sensitive). A correction identical to the original is not a correction. UI rule only: the
   * server and domain validation are unchanged.
   */
  readonly originalSentence?: string;
  /**
   * A save that did not go through. `retrying` is a quiet notice (answering is never blocked);
   * `failed` shows the alert with "Try again" and a way back to the unsaved sentence. The
   * participant's answers are kept either way: the save queue holds the payloads.
   */
  readonly saveNotice?:
    | { readonly kind: "retrying" }
    | {
        readonly kind: "failed";
        readonly message: string;
        readonly onRetry: (() => void) | null;
        readonly onBack: () => void;
      };
}

/**
 * Interface text for the optional research-translation boxes. Kept beside the form, as it was
 * before the redesign, and deliberately not in the catalog: the catalog guard
 * (`locale-copy.test.ts`) keeps research-translation fields out of it so the interface language
 * and the research translations can never be confused for one another.
 */
const TRANSLATION_TEXT = {
  add: "Add translation",
  english: "English translation (optional)",
  englishAria: "English translation, optional",
  filipino: "Filipino translation (optional)",
  filipinoAria: "Filipino translation, optional",
} as const;

/**
 * One sentence's judgment.
 *
 * Advancing is two explicit steps: choose a rating (which only selects it), then press Next (or
 * Finish on the last sentence). Next is always shown and really disabled until a rating is chosen
 * and, for "Correct but sounds unnatural" and "Incorrect", the prefilled correction has been
 * edited to differ from the original. The response is handed up at the moment Next is pressed;
 * no timer holds it. Translations are optional: "Add translation"
 * reveals an English and a Filipino box, and whichever are filled in are saved with the judgment
 * (English, Filipino, or both); a box left blank is simply not saved, and a response with neither
 * is the existing "skip translation" outcome. "Cannot confidently evaluate" never carries a
 * translation. One response is handed up per entry; a second trigger for the same entry is
 * ignored.
 */
export function ValidationForm({
  locale,
  datasetEntryId,
  onValidSubmit,
  sentence,
  isLast = false,
  originalSentence,
  saveNotice,
}: ValidationFormProps) {
  const t = translatorFor(locale);
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [correction, setCorrection] = useState("");
  const [translationOpen, setTranslationOpen] = useState(false);
  const [english, setEnglish] = useState("");
  const [filipino, setFilipino] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const submittedEntryId = useRef<string | null>(null);
  const [entryId, setEntryId] = useState(datasetEntryId);
  if (entryId !== datasetEntryId) {
    setEntryId(datasetEntryId);
    setEvaluation(null);
    setCorrection("");
    setTranslationOpen(false);
    setEnglish("");
    setFilipino("");
    setFieldErrors({});
  }

  const needsCorrection = evaluation !== null && isCorrectionRequired(evaluation);
  const canTranslate = evaluation !== "cannot_evaluate";
  // The SAME normalisation the server applies before storing (trim and collapse every run of
  // whitespace, case kept), so an edit the server would flatten back to the original does not count.
  const unchanged =
    originalSentence !== undefined &&
    normalizeResearchText(correction) === normalizeResearchText(originalSentence);
  // Next is always there and is really disabled until the answer is valid: a rating is chosen
  // and, where a correction is required, it has been edited to differ from the original.
  const nextDisabled =
    evaluation === null || (needsCorrection && (correction.trim().length === 0 || unchanged));

  // Opening the translation boxes is the person's own action, so focus follows it into the
  // English box (and keeps it visible above the phone keyboard). No other focus is ever moved.
  const toggle = useRef<HTMLButtonElement>(null);
  const translationBlank = english.trim() === "" && filipino.trim() === "";
  /** Escape inside a blank translation box closes both and returns focus to the link. */
  function closeOnEscape(event: React.KeyboardEvent): void {
    if (event.key === "Escape" && translationBlank) {
      event.preventDefault();
      setTranslationOpen(false);
      toggle.current?.focus();
    }
  }
  const englishBox = useRef<HTMLTextAreaElement>(null);
  const focusEnglishNext = useRef(false);
  useEffect(() => {
    if (translationOpen && focusEnglishNext.current) {
      focusEnglishNext.current = false;
      englishBox.current?.focus();
      englishBox.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [translationOpen]);

  function commit(): void {
    if (submittedEntryId.current === datasetEntryId) return;
    const judgment = checkEntryForm({ evaluation, correctedInstruction: correction });
    if (!judgment.complete) {
      setFieldErrors(judgment.fieldErrors);
      return;
    }
    const payload: ValidationResponseInput = { ...judgment.payload };
    if (translationOpen && canTranslate) {
      if (english.trim().length > 0) payload.englishTranslation = english;
      if (filipino.trim().length > 0) payload.filipinoTranslation = filipino;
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

  function choose(next: Evaluation): void {
    if (submittedEntryId.current === datasetEntryId) return;
    // Tapping the selected rating again unselects it. Any typed correction draft is kept (hidden)
    // and comes back when a correction rating is chosen again; the must-differ rule still applies.
    if (next === evaluation) {
      setEvaluation(null);
      setFieldErrors({});
      return;
    }
    setEvaluation(next);
    // A correction belongs to the two ratings that require one; it never follows a changed rating.
    // Moving between those two keeps what was typed; arriving from another rating (or from nothing)
    // prefills the original sentence only when there is no draft to restore (no focus is moved).
    if (!isCorrectionRequired(next)) setCorrection("");
    else if (!needsCorrection && correction.trim() === "" && originalSentence !== undefined) {
      setCorrection(originalSentence);
    }
    setFieldErrors({});
  }

  const correctionError = fieldErrors.correctedInstruction;
  const showHint = (needsCorrection && nextDisabled) || Boolean(correctionError);

  return (
    <form
      className="sd-entry"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (nextDisabled) return;
        commit();
      }}
    >
      <div className="sd-body">
        {sentence}
        <RatingCards
          legend={t("validation.evaluation.legend")}
          options={EVALUATION_CHOICES.map((option) => ({
            value: option.value,
            label: t(EVALUATION_LABEL_KEYS[option.value]),
          }))}
          value={evaluation}
          onChange={choose}
          error={fieldErrors.evaluation}
        />

        {needsCorrection ? (
          <Reveal>
            <div className="sd-fld">
              <label className="sd-fl" htmlFor="correctedInstruction">
                {t("validation.correction.label")}
              </label>
              <textarea
                id="correctedInstruction"
                name="correctedInstruction"
                className="sd-ta"
                rows={1}
                lang="ilo"
                spellCheck={false}
                value={correction}
                aria-invalid={correctionError ? true : undefined}
                aria-describedby={showHint ? "correction-hint" : undefined}
                onChange={(event) => {
                  setCorrection(event.currentTarget.value);
                  setFieldErrors({});
                }}
              />
              {showHint ? (
                <p id="correction-hint" className="sd-hint" role="status">
                  {t("validation.correction.hint")}
                </p>
              ) : null}
            </div>
          </Reveal>
        ) : null}

        {translationOpen && canTranslate ? (
          <Reveal>
            <div className="sd-two">
              <textarea
                ref={englishBox}
                name="englishTranslation"
                className="sd-ta"
                enterKeyHint="next"
                onKeyDown={closeOnEscape}
                autoCapitalize="sentences"
                rows={1}
                lang="en"
                placeholder={TRANSLATION_TEXT.english}
                aria-label={TRANSLATION_TEXT.englishAria}
                value={english}
                onChange={(event) => setEnglish(event.currentTarget.value)}
              />
              <textarea
                name="filipinoTranslation"
                className="sd-ta"
                enterKeyHint="done"
                onKeyDown={closeOnEscape}
                rows={1}
                lang="fil"
                spellCheck={false}
                placeholder={TRANSLATION_TEXT.filipino}
                aria-label={TRANSLATION_TEXT.filipinoAria}
                value={filipino}
                onChange={(event) => setFilipino(event.currentTarget.value)}
              />
            </div>
          </Reveal>
        ) : null}

        {saveNotice?.kind === "failed" ? (
          <Reveal>
            <p className="sd-alert" role="alert">
              <b>{t("validation.failure.title")}</b>
              {saveNotice.message}
            </p>
          </Reveal>
        ) : null}
        {saveNotice?.kind === "retrying" ? (
          <Reveal>
            <p className="sd-retry" role="status">
              <span className="sd-spin sm" aria-hidden="true" />
              {t("validation.save.retrying")}
            </p>
          </Reveal>
        ) : null}
      </div>

      <div className="sd-foot">
        {saveNotice?.kind === "failed" ? (
          <button type="button" className="sd-tgl" onClick={saveNotice.onBack}>
            {t("validation.failure.backToEntry")}
          </button>
        ) : canTranslate ? (
          <button
            ref={toggle}
            type="button"
            className="sd-tgl"
            aria-expanded={translationOpen}
            onClick={() => {
              if (!translationOpen) {
                focusEnglishNext.current = true;
                setTranslationOpen(true);
              } else if (translationBlank) {
                // A toggle: with both boxes blank the same link closes them. Focus stays on the link.
                setTranslationOpen(false);
              }
              // With text in either box nothing destructive happens: they stay open, text kept.
            }}
          >
            {TRANSLATION_TEXT.add}
          </button>
        ) : null}
        {saveNotice?.kind === "failed" && saveNotice.onRetry !== null ? (
          <button type="button" className="sd-cta" onClick={saveNotice.onRetry}>
            {t("validation.failure.retry")}
          </button>
        ) : null}
        {saveNotice?.kind !== "failed" ? (
          <button type="submit" className="sd-cta" disabled={nextDisabled}>
            {isLast ? t("validation.finish") : t("validation.next")}
          </button>
        ) : null}
      </div>
    </form>
  );
}
