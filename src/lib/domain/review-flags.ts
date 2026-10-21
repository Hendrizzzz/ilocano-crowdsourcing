import {
  isValidJudgment,
  type CoverageResponseShape,
  type ValidationEvaluation,
} from "./validation-response";

function isPresent(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function canonicalCorrection(value: string): string {
  return value.trim();
}

export function evaluationsDisagree(responses: readonly CoverageResponseShape[]): boolean {
  const evaluations = new Set<ValidationEvaluation>();

  for (const response of responses) {
    if (isValidJudgment(response)) evaluations.add(response.evaluation);
  }

  return evaluations.size > 1;
}

export function correctionsDiverge(responses: readonly CoverageResponseShape[]): boolean {
  const corrections = new Set<string>();

  for (const response of responses) {
    if (isPresent(response.correctedInstruction)) {
      // `isPresent` just proved this is a non-blank string; the assertion below is the type
      // checker catching up, not a runtime decision.
      corrections.add(canonicalCorrection(response.correctedInstruction as string));
    }
  }

  return corrections.size > 1;
}

export function requiresResearcherReview(responses: readonly CoverageResponseShape[]): boolean {
  return evaluationsDisagree(responses) || correctionsDiverge(responses);
}
