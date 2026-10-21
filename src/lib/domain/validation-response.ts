/** Pure judgment and collection-completion rules shared by all research consumers. */
export type ValidationEvaluation =
  "correct_natural" | "correct_unnatural" | "incorrect" | "cannot_evaluate";
export function isCorrectionRequired(evaluation: ValidationEvaluation): boolean {
  return evaluation === "correct_unnatural" || evaluation === "incorrect";
}
export interface CoverageResponseShape {
  readonly evaluation: ValidationEvaluation;
  readonly correctedInstruction?: string | null;
}
/** Abstentions never judge; evaluable answers must carry any required correction. */
export function isValidJudgment(response: CoverageResponseShape): boolean {
  if (
    !(["correct_natural", "correct_unnatural", "incorrect"] as readonly string[]).includes(
      response.evaluation,
    )
  )
    return false;
  return (
    !isCorrectionRequired(response.evaluation) ||
    (typeof response.correctedInstruction === "string" &&
      response.correctedInstruction.trim().length > 0)
  );
}
export function isQualifyingValidation(response: CoverageResponseShape): boolean {
  return isValidJudgment(response);
}
export interface ValidatorCoverageResponseShape extends CoverageResponseShape {
  readonly validatorId: string;
}
/** Counts contributing attempts for one entry, never people or a completion target. */
export function countQualifyingValidations(
  responses: readonly ValidatorCoverageResponseShape[],
): number {
  return new Set(responses.filter(isValidJudgment).map((response) => response.validatorId)).size;
}
export interface EntryCoverage {
  readonly hasJudgment: boolean;
}
export function entryCoverage(responses: readonly CoverageResponseShape[]): EntryCoverage {
  return { hasJudgment: responses.some(isValidJudgment) };
}
/** Collection completion does not resolve disagreement or adjudicate a final sentence. */
export function isEntryComplete(responses: readonly CoverageResponseShape[]): boolean {
  return responses.some(isValidJudgment);
}
/** Earliest valid judgment's server timestamp, without mutating submission order. */
export function firstCoveredAt(
  responses: readonly (CoverageResponseShape & { readonly createdAt: string })[],
): string | null {
  let first: string | null = null;
  for (const response of responses) {
    if (isValidJudgment(response) && (first === null || response.createdAt < first))
      first = response.createdAt;
  }
  return first;
}
