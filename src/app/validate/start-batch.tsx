"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { StageScreen } from "@/components/night/stage-screen";
import { StatusScreen } from "@/components/night/status-screen";
import type { InterfaceLocale } from "@/lib/domain/locale";
import { translatorFor } from "@/lib/i18n/copy";
import { batchRoutePath } from "@/lib/validation/batch-route";
import { requestStartValidationAction } from "@/lib/validation/start-validation-actions";
import { decideStartBatch } from "@/lib/validation/start-batch-flow";
import { clearStoredValidatorId, readStoredValidatorId } from "@/lib/validators/browser-identity";

import {
  ValidationSessionRunner,
  type ValidationSessionInitial,
} from "@/app/validate/[batchId]/validation-session";

/**
 * ============================================================================
 * OBTAINING A BATCH — the auto-orchestration island on `/validate`
 * ============================================================================
 * A batch id does not exist until the server has chosen one, so this route
 * cannot be a static link: there is nothing to link TO. On mount the island
 * runs the single start orchestration once — one client→server round trip that checks
 * for a resumable interrupted batch, allocates a new batch when there is none, and
 * resolves the first entry — using the anonymous identifier the onboarding flow already
 * stored, and renders the first entry in place as soon as the server has answered.
 *
 * There is deliberately no manual start control on the happy path. The
 * participant already asked for sentences by completing screening; asking
 * again answers nothing. What remains manual is the retry: a failed run
 * renders its reason with a control that runs the orchestration again.
 *
 * ============================================================================
 * WHY THE IDENTITY IS READ IN THE EFFECT AND NOT DURING RENDER
 * ============================================================================
 * `readStoredValidatorId()` reads browser storage, which does not exist while
 * the server renders, so calling it in the component body would make the first
 * server-rendered markup disagree with the first client-rendered markup — a
 * hydration mismatch whose visible symptom is the whole card changing on
 * arrival. The effect runs once, after the participant's own browser has taken
 * over. The server re-checks the identifier on every action regardless, so a
 * hand-edited value produces `unknown_validator` rather than a batch attached
 * to nobody: the browser is not trusted here, it is only where the value is
 * kept.
 *
 * ============================================================================
 * WHY THE EFFECT RUNS ONCE EVEN UNDER STRICTMODE
 * ============================================================================
 * React 19 StrictMode mounts, unmounts, and remounts effects in development,
 * and an unguarded effect would issue the allocation request twice — minting
 * two batches and two sets of reservations for one participant. The `started`
 * ref closes that second run synchronously, before the first `await`, the
 * same way the validation form's single-flight latch closes a second submit.
 * The retry control re-runs deliberately and is disabled while running.
 *
 * ============================================================================
 * WHY THE FIRST ENTRY RENDERS HERE INSTEAD OF AFTER A NAVIGATION
 * ============================================================================
 * The orchestration returns the batch id plus the first entry, so navigating to
 * the session route would resolve the same entry a second time behind a second
 * loading boundary — a skeleton with no header while the address changes, then
 * the header back with the question. Instead the island keeps the outcome and
 * renders the session runner directly in the same shell: the skeleton slot is
 * replaced in place by the real first entry. The address bar still becomes the
 * batch address, through a history replacement that triggers no navigation and
 * therefore no second session read. A refresh, pasted link, or direct visit
 * still reconstructs the session server-side through the unchanged route.
 *
 * ============================================================================
 * WHY THERE IS ONE ACTION AND NO SEPARATE RECOVERY LOOKUP
 * ============================================================================
 * The recovery check runs INSIDE the start orchestration rather than as a separate
 * client-issued round trip: an interrupted batch is resumed at its own address with no
 * write of any kind, and a lookup that fails or cannot complete falls through to
 * allocation rather than stranding the participant. The orchestration returns the batch
 * id plus the first entry only — the whole batch entry list never crosses to the client.
 */

export interface StartBatchProps {
  readonly locale: InterfaceLocale;
}

type OrchestrationPhase =
  | { readonly kind: "working" }
  | { readonly kind: "no-identity" }
  | { readonly kind: "consent_required" }
  | { readonly kind: "exhausted" }
  /**
   * The attempt predates required proficiency. Restart replaces retry: the
   * refusal is deterministic, so a control that re-requested could never
   * succeed — the only honest onward action is retiring this attempt and
   * beginning a screened one.
   */
  | { readonly kind: "screening_required" }
  | { readonly kind: "error"; readonly message: string; readonly reason: string | null };

export function StartBatch({ locale }: StartBatchProps) {
  const t = translatorFor(locale);
  const router = useRouter();
  const [phase, setPhase] = useState<OrchestrationPhase>({ kind: "working" });
  const [session, setSession] = useState<ValidationSessionInitial | null>(null);
  const [isPending, startTransition] = useTransition();
  const started = useRef(false);

  async function orchestrate(): Promise<void> {
    const stored = readStoredValidatorId();
    if (stored === null) {
      setPhase({ kind: "no-identity" });
      return;
    }

    // One round trip: recovery check, allocation where needed, and first-entry
    // resolution all run server-side inside the orchestration. A resumed batch
    // reuses the interrupted batch rather than creating one — nothing is
    // created for it — and a failed
    // internal check falls through to allocation rather than stranding the
    // participant. The orchestration's terminal outcomes are mapped onto the
    // existing allocation-shaped decision input so both screens keep one
    // vocabulary for the same research facts.
    const outcome = await requestStartValidationAction({ validatorId: stored });
    if (outcome.status === "started" || outcome.status === "resumed") {
      // The first entry is already resolved: render it in place rather than
      // navigating into a second resolution of the same entry. The history
      // replacement updates the address bar without triggering the session route,
      // so no second session read runs before the first render.
      setSession({
        batchId: outcome.batchId,
        entry: outcome.entry,
        position: outcome.position,
        total: outcome.total,
        completedCount: outcome.completedCount,
      });
      window.history.replaceState(null, "", batchRoutePath(outcome.batchId));
      return;
    }

    const decision = decideStartBatch(
      stored,
      outcome.status === "exhausted"
        ? { status: "exhausted" }
        : { status: "failed", reason: outcome.reason },
      t,
    );
    if (decision.kind === "start") {
      router.push(batchRoutePath(decision.batchId));
      return;
    }

    if (decision.kind === "consent_required") {
      setPhase({ kind: "consent_required" });
      return;
    }

    if (decision.kind === "screening_required") {
      setPhase({ kind: "screening_required" });
      return;
    }

    if (decision.kind === "exhausted") {
      setPhase({ kind: "exhausted" });
      return;
    }

    if (decision.kind === "no-identity") {
      setPhase({ kind: "no-identity" });
      return;
    }

    setPhase({
      kind: "error",
      message: decision.message,
      reason: outcome.status === "failed" ? outcome.reason : null,
    });
  }

  function run(): void {
    startTransition(async () => {
      await orchestrate();
    });
  }

  useEffect(() => {
    // Runs once per mount. See the StrictMode note above: without the guard a
    // development double-mount issues two allocation requests. `orchestrate` is
    // intentionally not a dependency: re-running when the locale changes would
    // allocate a second batch for a participant who only switched languages.
    if (started.current) return;
    started.current = true;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-running would double-allocate; see above.
  }, []);

  // The session is already resolved: the runner opens on the orchestration's
  // first entry in the same shell the skeleton occupied, with no navigation
  // between them. Everything below is the pre-resolution working and terminal
  // states.
  if (session !== null) {
    return <ValidationSessionRunner locale={locale} initial={session} />;
  }

  // The working phase is the "preparing" screen: the participant asked for sentences by completing
  // screening, so this wait is presented as a short status rather than as a separate start page.
  if (phase.kind === "working") {
    return (
      <>
        <StageScreen screen="preparing" scene="hero" />
        <div className="sd-main" role="status">
          <div className="sd-hd">
            <h2 className="st">{t("validateStart.working")}</h2>
          </div>
          <div>
            <span className="sd-spin" aria-hidden="true" />
          </div>
        </div>
      </>
    );
  }

  if (phase.kind === "consent_required") {
    return (
      <StatusScreen
        heading="h2"
        title={t("consent.heading")}
        body={t("consent.onward")}
        action={
          <Link href="/start" className="sd-cta sd-cta-link">
            {t("consent.cta")}
          </Link>
        }
      />
    );
  }

  if (phase.kind === "no-identity") {
    return (
      <StatusScreen
        heading="h2"
        title={t("status.noIdentity.title")}
        body={t("validateStart.noIdentity")}
        action={
          <Link href="/start" className="sd-cta sd-cta-link">
            {t("validateStart.noIdentity.cta")}
          </Link>
        }
      />
    );
  }

  if (phase.kind === "exhausted") {
    return (
      <StatusScreen
        heading="h2"
        title={t("status.exhausted.title")}
        body={t("validateStart.exhausted")}
        scene="done"
      />
    );
  }

  if (phase.kind === "screening_required") {
    return (
      <StatusScreen
        heading="h2"
        title={t("status.screeningRequired.title")}
        body={t("validateStart.screeningRequired")}
        action={
          <button
            type="button"
            className="sd-cta"
            onClick={() => {
              // Retires the pre-correction attempt the way Finish does: the
              // identifier is browser-held, so clearing it ends the attempt
              // with zero server writes, and screening mints the screened one.
              // Synchronous navigation, like a link: no pending state to report.
              clearStoredValidatorId();
              router.push("/start");
            }}
          >
            {t("validateStart.restart")}
          </button>
        }
      />
    );
  }

  // The remaining phase is a failed start. The title names the kind of failure; the body is the
  // catalog's own sentence for it. A closed study offers no retry, because none can succeed.
  const closed = phase.reason === "not_configured";
  return (
    <StatusScreen
      heading="h2"
      alert
      title={
        closed
          ? t("status.closed.title")
          : phase.reason === "throttled"
            ? t("status.throttled.title")
            : phase.reason === "busy"
              ? t("status.busy.title")
              : t("status.persistence.title")
      }
      body={phase.message}
      action={
        closed ? undefined : (
          <button
            type="button"
            className="sd-cta"
            disabled={isPending}
            aria-busy={isPending || undefined}
            onClick={run}
          >
            {isPending ? t("validateStart.working") : t("validateStart.begin")}
          </button>
        )
      }
    />
  );
}
