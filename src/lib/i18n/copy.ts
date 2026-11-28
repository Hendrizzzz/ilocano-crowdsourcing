import {
  ILOCANO_PROFICIENCY_CHOICES,
  ILOCANO_PROFICIENCY_QUESTION,
  ILOCANO_PROFICIENCY_SUPPORTING_COPY,
  type IlocanoProficiency,
} from "@/schemas/validator";
import { EVALUATION_CHOICES, type Evaluation } from "@/schemas/validation";
import type { InterfaceLocale } from "@/lib/domain/locale";

/** English interface copy. Dataset instructions and corrections never pass through this catalog. */
export const ENGLISH_COPY = {
  "meta.siteTitle": "Sadino — validate Ilocano navigation data",
  "meta.siteDescription":
    "Help check Ilocano navigation instructions for the Sadino research project. Five short " +
    "sentences at a time. No name, no email, no account.",

  "common.beforeYouStart": "Before you start",
  skipToContent: "Skip to content",
  "welcome.title": "Rate 5 Ilocano sentences",
  "welcome.levelLegend": "Your Ilocano level",
  "welcome.agree": "Agree and start",
  "welcome.agree.before": "I am 18 or older and agree to the ",
  "welcome.agree.link": "consent",
  "welcome.agree.after": ".",
  "landing.cta.start": "Start validation",
  "landing.cta.continue": "Continue validation",
  "welcome.back.title": "Welcome back.",
  "welcome.back.body": "Pick up where you left off.",
  "status.closed.title": "The study is closed.",
  "status.throttled.title": "Too many tries.",
  "status.busy.title": "Still assigning your sentences.",
  "status.persistence.title": "That did not come through.",
  "status.exhausted.title": "Thank you.",
  "status.noIdentity.title": "Answer the Ilocano question first.",
  "status.screeningRequired.title": "Start a new attempt.",
  "status.notFound.kicker": "Error 404",
  "consent.sheet.title": "How your data will be used",
  "consent.sheet.close": "Close",

  "resume.checking": "Checking…",
  "resume.unknown":
    "We no longer recognise that saved identity, so we cleared it. Start validation to begin " +
    "again as a new anonymous validator.",

  "start.lead":
    "Read how your responses will be used, answer the Ilocano question, and choose whether to take part.",
  "start.meta.title": "Screening",
  "start.meta.description": "Read the research data-use notice and agree before participating.",
  /** The approved screening question; read by assistive technology beside the visible legend. */
  "screening.question": ILOCANO_PROFICIENCY_QUESTION,
  "screening.supporting": ILOCANO_PROFICIENCY_SUPPORTING_COPY,
  "screening.proficiency.native": ILOCANO_PROFICIENCY_CHOICES[0].label,
  "screening.proficiency.fluent": ILOCANO_PROFICIENCY_CHOICES[1].label,
  "screening.proficiency.conversational": ILOCANO_PROFICIENCY_CHOICES[2].label,
  "screening.proficiency.basic": ILOCANO_PROFICIENCY_CHOICES[3].label,
  "screening.proficiency.not_confident": ILOCANO_PROFICIENCY_CHOICES[4].label,
  "screening.submit": "Continue",
  "screening.submitting": "Saving…",
  "screening.resumed": "Continuing this browser session.",

  "screening.failure.notConfigured.enroll":
    "The study is closed at the moment. Nothing was saved, and you were not signed up.",
  "screening.failure.notConfigured.resume":
    "The study is closed at the moment, so the saved identity could not be checked. Nothing " +
    "changed.",
  "screening.failure.invalid.enroll":
    "That answer did not go through, and nothing was saved. Please pick one of the options.",
  "screening.failure.invalid.resume":
    "We could not check the saved identity, and nothing changed. Try again in a moment.",
  "screening.failure.persistence.enroll":
    "Signing you up did not finish. Nothing was saved. Try again in a moment.",
  "screening.failure.persistence.resume":
    "The saved identity did not check out just now, and nothing changed. Try again in a moment.",
  "screening.failure.throttled.enroll":
    "Too many sign-up tries just now. Nothing was saved. Wait a moment, then try again.",
  "screening.failure.throttled.resume":
    "Too many tries just now, and nothing changed. Wait a moment, then try again.",

  "ready.title": "Before you begin",
  "ready.lead":
    "We collected nothing identifying, and there is no account to manage. Here is what happens " +
    "when you start.",
  "ready.starting.label": "What happens when you start",
  "ready.starting.item1":
    "You get a random code, saved to the database. It is not derived from anything about you.",
  "ready.starting.item2":
    "Only this browser keeps a copy of that code, so it still recognises you when you come " +
    "back.",
  "ready.starting.item3":
    "Your Ilocano answer stays with your validator identity as background information. If this " +
    "browser already held an identity, the answer stored with it is the one that stands.",
  "ready.notStarted.label": "If you have not started yet",
  "ready.notStarted.body":
    "Landing here does not mean you answered the Ilocano question. Only that question creates " +
    "your validator identity, and there is no way to make one from this page.",
  "ready.notStarted.cta": "Go to the Ilocano question",
  "ready.next.label": "What happens next",
  "ready.next.body1":
    "You get Ilocano navigation sentences one at a time, in the order the study chose, and each " +
    "one is judged on its own. Coming back to this browser will not replace your screening " +
    "answer.",
  "ready.next.body2":
    "Each finished sentence is saved straight away, so you can stop at any point without losing " +
    "what you have done, and come back later from this same browser.",
  "ready.begin.label": "Start now",
  "ready.begin.body": "Ask for your sentences. The study chooses which ones you get, and how many.",
  "ready.begin.cta": "Start validating",
  "ready.stop.label": "If you want to stop",
  "ready.stop.body":
    "Clearing this browser's site data removes the code that links you to your validator " +
    "identity. Because the code is the only link, that is permanent: you would begin again as a " +
    "new anonymous validator, and your earlier answers would remain in the research record under " +
    "the old identity.",
  "ready.meta.description":
    "What happens when you start validating, and what gets kept. Your sentences come next.",

  "notFound.title": "This page isn’t here.",
  "notFound.body":
    "The address may have changed, or the link may be incomplete. Nothing you submitted is " +
    "affected.",
  "notFound.cta": "Go back to the start",
  "notFound.meta.title": "Page not found",

  "validateStart.begin": "Give me my sentences",
  "validateStart.working": "Preparing your sentences…",
  "validateStart.working.ariaLabel": "Preparing your sentences",
  "validateStart.noIdentity":
    "This browser holds no saved validator identity, so there is nothing to attach a batch to. " +
    "Answer the Ilocano question first.",
  "validateStart.noIdentity.cta": "Go to the Ilocano question",
  "validateStart.exhausted":
    "There are no more sentences available for this attempt right now. Thank you.",
  "validateStart.failure.notConfigured":
    "The study is closed at the moment, and no batch was created.",
  "validateStart.failure.invalid":
    "We could not recognise this browser as a validator, and no batch was created. Answer the " +
    "Ilocano question first.",
  "validateStart.failure.busy":
    "These sentences are being assigned right now. Try again in a moment.",
  "validateStart.failure.persistence":
    "Your sentences did not come through just now. Try again to recover your batch.",
  "validateStart.failure.throttled":
    "Too many tries just now, and no batch was created. Wait a moment, then try again.",
  "validateStart.screeningRequired":
    "This attempt was created before the Ilocano question became required, so it cannot receive " +
    "sentences. Start a new attempt to answer it. Nothing you have already submitted is affected.",
  "validateStart.restart": "Start a new attempt",

  "validate.meta.title": "Validating",
  "validate.meta.description":
    "Evaluate Ilocano navigation sentences and correct them when needed.",
  "validate.entry.label": "The sentence",

  "validation.evaluation.legend": "Rate this sentence",
  "validation.evaluation.correct_natural": EVALUATION_CHOICES[0].label,
  "validation.evaluation.correct_unnatural": EVALUATION_CHOICES[1].label,
  "validation.evaluation.incorrect": EVALUATION_CHOICES[2].label,
  "validation.evaluation.cannot_evaluate": EVALUATION_CHOICES[3].label,
  "validation.evaluation.required": "Please choose an evaluation.",
  "validation.correction.label": "Correct sentence",
  "validation.correction.hint": "Edit the sentence to continue.",
  "validation.next": "Next",
  "validation.finish": "Finish",
  "validation.progress.label": "Sentence {position} of {total}",
  "validation.progress.count": "{position} of {total}",
  "validation.submit": "Save and continue",
  "validation.submitting": "Saving…",
  "validation.save.retrying": "Could not save yet. Retrying…",
  "validation.failure.invalid":
    "That answer did not go through, and nothing was saved. Check the highlighted inputs.",
  "validation.failure.notConfigured": "The study is closed at the moment, and nothing was saved.",
  "validation.failure.persistence": "Your answers are kept. Check your connection and try again.",
  "validation.failure.title": "Could not save.",
  "validation.failure.retry": "Try again",
  "validation.failure.backToEntry": "Back to that sentence",

  "validate.finished.label": "Thank you.",
  "validate.finished.body": "{total} sentences rated.",

  "validation.thanks.tr": "Thanks for translating",
  "validation.thanks.fix": "Thanks for the correction",
  "validation.thanks.both": "Thanks for the extra detail",
  "validate.finished.translated": " · {translated} translated",
  "validate.finished.continue": "Answer another batch",
  "validate.finished.continue.working": "Preparing your sentences…",
  "validate.finished.finish": "Finish",
  "validate.finished.exhausted":
    "There is nothing left for you to answer right now. Everything you already submitted is " +
    "unchanged. Thank you.",
  "validate.finished.failure.notConfigured":
    "The study is not open right now, and no new batch was created.",
  "validate.finished.failure.invalid":
    "We could not recognise this browser as a validator, so no new batch was created. Answer " +
    "the Ilocano question first.",
  "validate.finished.failure.persistence":
    "Your next batch did not come through just now. Try again to recover it. Everything you " +
    "already submitted is unchanged.",
  "validate.finished.failure.throttled":
    "Too many tries just now, and no new batch was created. Everything you already submitted " +
    "is unchanged. Wait a moment, then try again.",
  "validate.finished.failure.screeningRequired":
    "This attempt was created before the Ilocano question became required, so it cannot take " +
    "another batch. Finish here, then start a new one. Nothing you already submitted is " +
    "affected.",
  "validate.absent.label": "We could not find that batch",
  "validate.absent.body":
    "The address may be incomplete, or the batch may belong to a different browser. Nothing " +
    "you submitted is affected.",
  "validate.absent.cta": "Start a new batch",
  "validate.failed.label": "We could not read your batch",
  "validate.failed.body": "Nothing changed and nothing was lost. Try again in a moment.",
  "validate.failed.invalid": "That link did not name a sentence position, so nothing was read.",
  "validate.failed.persistence": "Your sentences did not come through just now.",
  "consent.required": "Please read how your data will be used and agree before continuing.",
  "consent.failure": "Your agreement could not be saved. Nothing changed. Try again in a moment.",
  "consent.stale": "Please read the current data-use notice and agree again before continuing.",
  "consent.notConfigured": "The study is closed at the moment. Your agreement was not saved.",
  "consent.throttled": "Too many tries just now. Wait a moment, then try again.",
  "consent.heading": "Before you continue",
  "consent.onward":
    "Read the data-use notice and agree before continuing. Your current attempt and earlier responses remain unchanged.",
  "consent.cta": "Review and agree",
} as const;
export type CopyKey = keyof typeof ENGLISH_COPY;
export type Copy = Record<CopyKey, string>;
export type Translate = (key: CopyKey) => string;
const CATALOGS: Readonly<Record<InterfaceLocale, Copy>> = { en: ENGLISH_COPY };
export function translatorFor(locale: InterfaceLocale = "en"): Translate {
  return (key) => CATALOGS[locale][key];
}
export type ProficiencyLabelKey =
  | "screening.proficiency.native"
  | "screening.proficiency.fluent"
  | "screening.proficiency.conversational"
  | "screening.proficiency.basic"
  | "screening.proficiency.not_confident";
export const PROFICIENCY_LABEL_KEYS: Record<IlocanoProficiency, ProficiencyLabelKey> = {
  native: "screening.proficiency.native",
  fluent: "screening.proficiency.fluent",
  conversational: "screening.proficiency.conversational",
  basic: "screening.proficiency.basic",
  not_confident: "screening.proficiency.not_confident",
};
export type EvaluationLabelKey =
  | "validation.evaluation.correct_natural"
  | "validation.evaluation.correct_unnatural"
  | "validation.evaluation.incorrect"
  | "validation.evaluation.cannot_evaluate";
export const EVALUATION_LABEL_KEYS: Record<Evaluation, EvaluationLabelKey> = {
  correct_natural: "validation.evaluation.correct_natural",
  correct_unnatural: "validation.evaluation.correct_unnatural",
  incorrect: "validation.evaluation.incorrect",
  cannot_evaluate: "validation.evaluation.cannot_evaluate",
};
