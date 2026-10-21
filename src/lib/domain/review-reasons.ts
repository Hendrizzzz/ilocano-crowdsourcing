import { isValidJudgment, type CoverageResponseShape } from "./validation-response";
export type DisqualifyReason = "unevaluable" | "missing-correction";
/** Explains why a response supplies no valid judgment. */
export function nonQualifyingReason(response: CoverageResponseShape): DisqualifyReason | null {
  if (response.evaluation === "cannot_evaluate") return "unevaluable";
  return isValidJudgment(response) ? null : "missing-correction";
}
