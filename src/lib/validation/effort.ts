import { normalizeResearchText } from "@/lib/domain/text";
import type { ValidationResponseInput } from "@/schemas/validation";

/**
 * The "effort moment": a restrained acknowledgement when a sentence was completed with extra effort.
 * It is NEUTRAL to the rating: a translation counts whatever the rating was, and a correction counts
 * only when the submitted text truly differs from the original sentence (a no-op edit is not
 * rewarded). Plain sentences get no moment. There are no counts of corrections, no leaderboard.
 *
 *   tr   a translation box has text
 *   fx   the correction text differs from the original (trimmed, server normalisation)
 *   both a translation and a real correction
 */
export type EffortKind = "tr" | "fx" | "both";

export function effortKind(
  payload: Pick<
    ValidationResponseInput,
    "correctedInstruction" | "englishTranslation" | "filipinoTranslation"
  >,
  originalSentence: string,
): EffortKind | null {
  const translated =
    normalizeResearchText(payload.englishTranslation) !== null ||
    normalizeResearchText(payload.filipinoTranslation) !== null;
  const corrected = normalizeResearchText(payload.correctedInstruction);
  const fixed = corrected !== null && corrected !== normalizeResearchText(originalSentence);
  if (translated && fixed) return "both";
  if (translated) return "tr";
  if (fixed) return "fx";
  return null;
}

/** Whether the segment colour is the translation blue (a translation, with or without a fix). */
export function isTranslatedEffort(kind: EffortKind | undefined): boolean {
  return kind === "tr" || kind === "both";
}
