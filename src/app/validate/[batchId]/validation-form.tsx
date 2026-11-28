"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { BatchProgress } from "@/components/ui/progress";
import type { CardActivation } from "@/components/validation/rating-cards";
import { RatingCards } from "@/components/validation/rating-cards";
import { isCorrectionRequired } from "@/lib/domain/validation-response";
import type { InterfaceLocale } from "@/lib/domain/locale";
import { EVALUATION_LABEL_KEYS, translatorFor } from "@/lib/i18n/copy";
import {
  activationAutoAdvances,
  ENTRY_CONFIRM_MS,
  inputGuardBlocks,
} from "@/lib/validation/entry-advance";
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
  /** Where the participant is in the batch. Presentation only. */
  readonly progress?: { readonly position: number; readonly total: number };
  /** The sentence being judged, rendered at the top of the scrolling body. */
  readonly sentence?: ReactNode;
  /**
   * Ignore taps and Next presses made less than `ENTRY_INPUT_GUARD_MS` after this entry was
   * painted. Set by the session runner for entries it reveals after an advance, so a double-tap
   * aimed at the previous sentence cannot answer this one. Invisible: no disabled state.
   */
  readonly inputGuard?: boolean;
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
 * How long a quick rating waits before it is saved and the next sentence appears (the shared
 * `ENTRY_CONFIRM_MS`). Long enough to see the pressed state and to change one's mind; pressing another card or opening the
 * translation boxes inside this window cancels the save. PRESENTATION ONLY: it never gates
 * persistence.
 */
export const QUICK_RATING_DELAY_MS = ENTRY_CONFIRM_MS;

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
 * A rating that needs nothing more (correct and natural, or cannot evaluate) is saved on its own
 * a moment after it is chosen. "Correct but sounds unnatural" and "Incorrect" require a non-blank
 * Ilocano correction first and are saved with Next. Translations are optional: "Add translation"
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
  progress,
  sentence,
  inputGuard = false,
  originalSentence,
  saveNotice,
}: ValidationFormProps) {
  const t = translatorFor(locale);
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [correction, setCorrection] = useState("");
  const [translationOpen, setTranslationOpen] = useState(false);
  const [english, setEnglish] = useState("");
  const [filipino, setFilipino] = useState("");
  const [keyboardActivated, setKeyboardActivated] = useState(false);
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
    setKeyboardActivated(false);
    setFieldErrors({});
  }

  const needsCorrection = evaluation !== null && isCorrectionRequired(evaluation);
  const canTranslate = evaluation !== "cannot_evaluate";
  const unchanged = originalSentence !== undefined && correction.trim() === originalSentence.trim();
  const nextDisabled = needsCorrection && (correction.trim().length === 0 || unchanged);
  // Keyboard and assistive-technology activation never auto-advances (WCAG 3.2.2): a visible
  // Next confirms instead.
  const showNext =
    needsCorrection || (evaluation !== null && (translationOpen || keyboardActivated));
  const quick = evaluation !== null && !needsCorrection && !translationOpen && !keyboardActivated;

  // When this entry was painted, on the clock event timestamps use. `null` until then.
  const paintedAt = useRef<number | null>(null);
  useEffect(() => {
    paintedAt.current = null;
    if (!inputGuard) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        paintedAt.current = performance.now();
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [datasetEntryId, inputGuard]);

  function guarded(timeStamp: number): boolean {
    return inputGuard && inputGuardBlocks(timeStamp, paintedAt.current);
  }

  // The timer fires `commit` as it is at that moment; it is keyed on what starts or stops it.
  const commitRef = useRef<() => void>(() => {});
  useEffect(() => {
    commitRef.current = commit;
  });

  useEffect(() => {
    if (!quick) return;
    const timer = setTimeout(() => commitRef.current(), QUICK_RATING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [quick, evaluation, datasetEntryId]);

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

  function choose(next: Evaluation, activation: CardActivation): void {
    if (submittedEntryId.current === datasetEntryId) return;
    if (guarded(activation.timeStamp)) return;
    setKeyboardActivated(!activationAutoAdvances(activation));
    setEvaluation(next);
    // A correction belongs to the two ratings that require one; it never follows a changed rating.
    // Moving between those two keeps what was typed; arriving from another rating prefills the
    // original sentence for the person to edit (no focus is moved).
    if (!isCorrectionRequired(next)) setCorrection("");
    else if (!needsCorrection && originalSentence !== undefined) setCorrection(originalSentence);
    setFieldErrors({});
  }

  const correctionError = fieldErrors.correctedInstruction;
  const showHint = nextDisabled || Boolean(correctionError);

  return (
    <form
      className="sd-main"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (nextDisabled || guarded(event.timeStamp)) return;
        commit();
      }}
    >
      {progress ? (
        <div className="sd-prow">
          <BatchProgress
            index={progress.position}
            total={progress.total}
            label={t("validation.progress.label")
              .replace("{position}", String(progress.position))
              .replace("{total}", String(progress.total))}
            count={t("validation.progress.count")
              .replace("{position}", String(progress.position))
              .replace("{total}", String(progress.total))}
          />
        </div>
      ) : null}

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
        ) : null}

        {translationOpen && canTranslate ? (
          <div className="sd-two">
            <textarea
              name="englishTranslation"
              className="sd-ta"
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
              rows={1}
              lang="fil"
              spellCheck={false}
              placeholder={TRANSLATION_TEXT.filipino}
              aria-label={TRANSLATION_TEXT.filipinoAria}
              value={filipino}
              onChange={(event) => setFilipino(event.currentTarget.value)}
            />
          </div>
        ) : null}

        {saveNotice?.kind === "failed" ? (
          <p className="sd-alert" role="alert">
            <b>{t("validation.failure.title")}</b>
            {saveNotice.message}
          </p>
        ) : null}
        {saveNotice?.kind === "retrying" ? (
          <p className="sd-retry" role="status">
            <span className="sd-spin sm" aria-hidden="true" />
            {t("validation.save.retrying")}
          </p>
        ) : null}
      </div>

      <div className="sd-foot">
        {saveNotice?.kind === "failed" ? (
          <button type="button" className="sd-tgl" onClick={saveNotice.onBack}>
            {t("validation.failure.backToEntry")}
          </button>
        ) : !translationOpen && canTranslate ? (
          <button type="button" className="sd-tgl" onClick={() => setTranslationOpen(true)}>
            {TRANSLATION_TEXT.add}
          </button>
        ) : null}
        {saveNotice?.kind === "failed" && saveNotice.onRetry !== null ? (
          <button type="button" className="sd-cta" onClick={saveNotice.onRetry}>
            {t("validation.failure.retry")}
          </button>
        ) : null}
        {showNext && saveNotice?.kind !== "failed" ? (
          <button type="submit" className="sd-cta" disabled={nextDisabled}>
            {t("validation.next")}
          </button>
        ) : null}
      </div>
    </form>
  );
}
