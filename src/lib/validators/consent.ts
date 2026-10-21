/** Exact notice version sent with an explicit agreement. No browser persistence. */
export const CONSENT_NOTICE_VERSION = "2026-10-22-v2" as const;

export const CONSENT_NOTICE = [
  "Sadino uses your self-reported Ilocano proficiency, sentence judgments, Ilocano corrections, and any optional English or Filipino translations to validate a synthetic Ilocano navigation dataset for the thesis study.",
  "The research team will review your responses and include them in research-data exports used for the thesis. Your corrections and translations are stored separately from the original synthetic sentences.",
  "Taking part is voluntary. You can skip translation and stop at any time. We do not ask for your name, email address, student ID, or phone number. Your responses belong to an anonymous study attempt, which does not identify a distinct person.",
] as const;

export const CONSENT_AGREEMENT_LABEL =
  "I have read how my data will be used and agree to take part in this study.";

export function hasCurrentConsent(profile: {
  readonly consentVersion?: string | null;
  readonly consentAcceptedAt?: string | null;
}): boolean {
  return (
    profile.consentVersion === CONSENT_NOTICE_VERSION &&
    typeof profile.consentAcceptedAt === "string" &&
    Number.isFinite(Date.parse(profile.consentAcceptedAt))
  );
}
