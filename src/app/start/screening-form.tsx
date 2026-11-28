"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";

import { CONSENT_NOTICE_VERSION } from "@/lib/validators/consent";

import { ConsentSheet } from "@/components/night/consent-sheet";
import { LevelChoices } from "@/components/night/level-choices";
import type { InterfaceLocale } from "@/lib/domain/locale";
import { PROFICIENCY_LABEL_KEYS, translatorFor } from "@/lib/i18n/copy";
import {
  clearStoredValidatorId,
  readStoredValidatorId,
  writeStoredValidatorId,
} from "@/lib/validators/browser-identity";
import {
  acceptConsentAction,
  enrollValidatorAction,
  resumeValidatorAction,
} from "@/lib/validators/actions";
import {
  decideEnrollment,
  decideResume,
  firstActionFor,
  type TerminalDecision,
} from "@/lib/validators/onboarding-flow";
import {
  ILOCANO_PROFICIENCY_CHOICES,
  toIlocanoProficiency,
  type IlocanoProficiency,
} from "@/schemas/validator";

export interface ScreeningFormProps {
  readonly locale: InterfaceLocale;
}

export function ScreeningForm({ locale }: ScreeningFormProps) {
  const t = translatorFor(locale);
  const router = useRouter();
  const consentErrorId = useId();
  const consentTrigger = useRef<HTMLButtonElement>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const [selection, setSelection] = useState<IlocanoProficiency | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function apply(decision: TerminalDecision): void {
    if (decision.kind === "ready") {
      if (decision.validatorId === null) {
        setNotice(t("screening.resumed"));
      } else {
        writeStoredValidatorId(decision.validatorId);
      }
      router.push("/validate");
      return;
    }

    if (decision.kind === "error") {
      setError(decision.message);
      return;
    }

    setNotice(decision.message);
  }

  async function enroll(answer: IlocanoProficiency): Promise<void> {
    const result = await enrollValidatorAction({
      ilocanoProficiency: answer,
      consentAccepted: true,
      consentVersion: CONSENT_NOTICE_VERSION,
    });
    if (result.status === "failed" && result.reason === "invalid") {
      setConsentError(t("consent.stale"));
    }
    apply(decideEnrollment(result, t));
  }

  async function submit(answer: IlocanoProficiency): Promise<void> {
    setError(null);
    setNotice(null);

    const stored = readStoredValidatorId();
    if (firstActionFor(stored) === "enroll" || stored === null) {
      await enroll(answer);
      return;
    }

    const decision = decideResume(await resumeValidatorAction({ storedId: stored }), answer, t);

    if (decision.kind === "ready") {
      const consent = await acceptConsentAction({
        storedId: stored,
        consentAccepted: true,
        consentVersion: CONSENT_NOTICE_VERSION,
      });
      if (consent.status === "accepted") {
        apply(decision);
        return;
      }
      if (consent.reason === "absent" || consent.reason === "screening_required") {
        clearStoredValidatorId();
        await enroll(answer);
        return;
      }
      setConsentError(
        t(
          consent.reason === "invalid"
            ? "consent.stale"
            : consent.reason === "not_configured"
              ? "consent.notConfigured"
              : consent.reason === "throttled"
                ? "consent.throttled"
                : "consent.failure",
        ),
      );
      return;
    }
    if (decision.kind !== "enroll-fresh") {
      apply(decision);
      return;
    }
    clearStoredValidatorId();
    await enroll(answer);
  }

  /**
   * "Agree and start" IS the explicit agreement: the button is the act that used to be a checkbox,
   * and it sends the identical `consentAccepted: true` + notice version payload. It is disabled
   * until a level is chosen, so a missing level never reaches the server.
   */
  function run(): void {
    if (inFlight.current) return;
    setError(selection === null ? t("screening.failure.invalid.enroll") : null);
    setConsentError(null);
    if (selection === null) return;
    const answer = selection;
    inFlight.current = true;
    startTransition(async () => {
      try {
        await submit(answer);
      } finally {
        inFlight.current = false;
      }
    });
  }

  const alertText = consentError ?? error;

  return (
    <>
      <form
        className="sd-main"
        onSubmit={(event) => {
          event.preventDefault();
          run();
        }}
        noValidate
      >
        <div className="sd-hd">
          <h1>{t("welcome.title")}</h1>
        </div>

        <LevelChoices
          legend={t("welcome.levelLegend")}
          approvedQuestion={t("screening.question")}
          options={ILOCANO_PROFICIENCY_CHOICES.map((choice) => ({
            value: choice.value,
            label: t(PROFICIENCY_LABEL_KEYS[choice.value]),
          }))}
          value={selection}
          disabled={isPending}
          describedBy={alertText ? consentErrorId : undefined}
          onChange={(value) => {
            setSelection(toIlocanoProficiency(value));
            setError(null);
            setConsentError(null);
          }}
        />

        <div className="sd-go">
          <button
            type="submit"
            className="sd-cta"
            disabled={selection === null || isPending}
            aria-busy={isPending ? true : undefined}
          >
            {isPending ? t("screening.submitting") : t("welcome.agree")}
          </button>
          <p className="sd-fine">
            {t("welcome.agree.before")}
            <button
              ref={consentTrigger}
              type="button"
              className="sd-lnk"
              aria-haspopup="dialog"
              onClick={() => setConsentOpen(true)}
            >
              {t("welcome.agree.link")}
            </button>
            {t("welcome.agree.after")}
          </p>
        </div>

        {alertText ? (
          <p id={consentErrorId} role="alert" className="sd-alert">
            {alertText}
          </p>
        ) : null}
        {notice ? (
          <p className="sd-hint" role="status">
            {notice}
          </p>
        ) : null}
      </form>

      <ConsentSheet
        open={consentOpen}
        onClose={() => setConsentOpen(false)}
        returnFocusTo={consentTrigger}
        heading={t("consent.sheet.title")}
        closeLabel={t("consent.sheet.close")}
      />
    </>
  );
}
