"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";

import { CONSENT_AGREEMENT_LABEL, CONSENT_NOTICE_VERSION } from "@/lib/validators/consent";

import { Button } from "@/components/ui/button";
import { AnswerGroup } from "@/components/validation/answer-option";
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
  submitControlState,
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
  const consentId = useId();
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const [selection, setSelection] = useState<IlocanoProficiency | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const submitState = submitControlState(isPending, t);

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
      setConsentAccepted(false);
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
      if (consent.reason === "invalid") setConsentAccepted(false);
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

  function run(): void {
    if (inFlight.current) return;
    setError(selection === null ? t("screening.failure.invalid.enroll") : null);
    setConsentError(consentAccepted ? null : t("consent.required"));
    if (selection === null || !consentAccepted) return;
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

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        run();
      }}
      className="flex flex-col gap-8"
      noValidate
    >
      <AnswerGroup
        legend={t("screening.question")}
        hint={t("screening.supporting")}
        options={ILOCANO_PROFICIENCY_CHOICES.map((choice) => ({
          value: choice.value,
          label: t(PROFICIENCY_LABEL_KEYS[choice.value]),
        }))}
        value={selection}
        onChange={(value) => {
          setSelection(toIlocanoProficiency(value));
          setError(null);
        }}
        disabled={isPending}
        error={error ?? undefined}
      />

      <div className="flex flex-col gap-3">
        <label
          htmlFor={consentId}
          className="border-ink rounded-control bg-paper-sunken flex cursor-pointer items-start gap-3 border-2 p-4"
        >
          <input
            id={consentId}
            type="checkbox"
            name="consentAccepted"
            checked={consentAccepted}
            disabled={isPending}
            required
            aria-invalid={consentError ? true : undefined}
            aria-describedby={consentError ? `${consentId}-error` : undefined}
            onChange={(event) => {
              setConsentAccepted(event.currentTarget.checked);
              setConsentError(null);
            }}
            className="accent-accent mt-1 size-5 shrink-0"
          />
          <span className="text-body">{CONSENT_AGREEMENT_LABEL}</span>
        </label>
        {consentError ? (
          <p
            id={`${consentId}-error`}
            role="alert"
            className="text-small text-status-alert font-semibold"
          >
            {consentError}
          </p>
        ) : null}
      </div>
      {notice ? (
        <p className="text-small text-ink-muted" role="status">
          {notice}
        </p>
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <Button
          type="submit"
          size="lg"
          disabled={submitState.disabled}
          aria-busy={submitState.ariaBusy}
        >
          {submitState.label}
        </Button>
      </div>
    </form>
  );
}
