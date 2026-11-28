"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { StageScreen } from "@/components/night/stage-screen";
import { EntryCard } from "@/components/validation/entry-card";
import { ValidationSkeleton } from "@/components/validation/validation-skeleton";
import { ConsentRequired } from "@/components/onboarding/consent-required";

import type { InterfaceLocale } from "@/lib/domain/locale";
import { translatorFor } from "@/lib/i18n/copy";
import { requestNextEntryAction } from "@/lib/validation/next-entry-actions";
import { batchRouteHref } from "@/lib/validation/batch-route";
import { failureMessageFor } from "@/lib/validation/entry-form-flow";
import type { SubmitValidationResult } from "@/lib/validation/validation-actions-core";
import { verifyBatchResponsesAction } from "@/lib/validation/verify-batch-actions";
import {
  createSaveQueue,
  type QueuedSave,
  type SaveQueue,
  type SaveQueueSnapshot,
} from "@/lib/validation/save-queue";
import {
  NEXT_ENTRY_FAILURE_MS,
  NEXT_ENTRY_GRACE_MS,
  waitTimerIsCurrent,
  type NextEntryWaitPhase,
} from "@/lib/validation/entry-advance";
import { postOpsBeacon } from "@/lib/validation/ops-beacon-client";
import { readStoredValidatorId } from "@/lib/validators/browser-identity";
import type { ValidationResponseInput } from "@/schemas/validation";
import type { AllocatedEntry } from "@/schemas/batch";

import { FinishedBatch } from "./finished-batch";
import { EntryForm } from "@/components/validation/entry-form";
import type { ValidationFormProps } from "./validation-form";

/**
 * ============================================================================
 * THE OPTIMISTIC VALIDATION SESSION RUNNER
 * ============================================================================
 * Owns what the route used to own per navigation: which entry is on screen, the
 * figures around it, and — new — one prefetched future entry plus the
 * background save queue. The Server Component renders once with the opening
 * entry; every later transition happens here, in place, without a navigation.
 *
 * ============================================================================
 * WHAT ADVANCING IS, PRECISELY
 * ============================================================================
 * The form validates locally and hands a payload up. The runner enqueues it —
 * the queue starts a same-origin POST immediately, up to `MAX_ACTIVE_SAVES` in
 * flight with the rest waiting FIFO — and then reveals the next entry at once
 * when it was prefetched, with the design's cross-fade and rise. There is no
 * standing skeleton in that normal case: the change is made perceivable instead
 * (a quick rating stays selected for `ENTRY_CONFIRM_MS` before it is saved, the
 * photograph cross-fades, the progress segment advances) and a tap aimed at the
 * previous sentence is ignored for `ENTRY_INPUT_GUARD_MS` after the new one is
 * painted, measured on the event's own timestamp. Advancement never waits on
 * worker occupancy: a slow or retrying save continues its own lifecycle while
 * the session moves on. The response is marked saved only when the server
 * confirms it; until then the complete payload sits in the queue, retried with
 * bounded backoff, never reported as saved, never dropped.
 *
 * If the prefetch has not resolved after `NEXT_ENTRY_GRACE_MS` the layout-matched
 * skeleton shows until it does; a genuine wait longer than `NEXT_ENTRY_FAILURE_MS`
 * becomes the failure card with Retry (a failed request never leaves a standing
 * skeleton). All of these numbers are presentation only: none of them gates,
 * delays or observes persistence, each wait owns its own timers (a stale timer
 * cannot affect a newer entry; unmount cancels), and the timings live in
 * `@/lib/validation/entry-advance`.
 *
 * The runner never decides WHAT comes next. The prefetch response names the
 * entry, the position, and the figures; this component renders exactly those.
 * At most one future entry is ever held: a prefetch fires per presented entry,
 * keyed to the position it follows, and a stale resolution — one that arrives
 * after the runner has moved on — is discarded rather than rendered.
 *
 * ============================================================================
 * WHERE A FULL NAVIGATION STILL HAPPENS, AND WHY IT IS THE FALLBACK
 * ============================================================================
 *   - No usable prefetch (failed, or not yet resolved): enqueue, wait for the
 *     drain, then navigate to position + 1. The route resolves from its own
 *     record exactly as it does today — the old path, kept as the fallback
 *     rather than reimplemented. The drain first is what makes the navigation
 *     safe: arrival elsewhere proves nothing is pending.
 *   - Permanently refused save: the runner shows the refusal with a retry
 *     control (transient exhaustion) or a way back to the entry, which
 *     navigates so the route presents the still-unanswered entry again.
 *
 * The final entry does NOT navigate: the runner transitions in place to the
 * finished card with the queue intact — the same mount, the same queue — and
 * the hard checkpoint (queue drained AND fresh server verification of every
 * placement) gates both completion controls. No routine checkpoint message is
 * shown; failures surface as actionable errors.
 *
 * Progress is presented as the design's five segments and an "n of N" count (position and total are
 * the server's figures, passed through unchanged). No saved count, percentage or rate is shown.
 * Back is not offered: a submitted response is stored immutably, so restoring a previous answer for
 * editing would silently do nothing.
 */

export interface ValidationSessionInitial {
  readonly batchId: string;
  readonly entry: AllocatedEntry;
  readonly position: number;
  readonly total: number;
  readonly completedCount: number;
}

export interface ValidationSessionRunnerProps {
  readonly locale: InterfaceLocale;
  readonly initial: ValidationSessionInitial;
}

interface PresentedEntry {
  readonly entry: AllocatedEntry;
  readonly position: number;
  readonly total: number;
  readonly completedCount: number;
}

interface PrefetchedEntry extends PresentedEntry {
  /** The position it was prefetched after. A resolution for any other position is stale. */
  readonly forPosition: number;
}

type RunnerPhase = "answering" | "finishing";

export {
  ENTRY_CONFIRM_MS,
  ENTRY_INPUT_GUARD_MS,
  NEXT_ENTRY_FAILURE_MS,
  NEXT_ENTRY_GRACE_MS,
} from "@/lib/validation/entry-advance";

/**
 * A wait for a next entry that was not resolved when the answer was submitted. `grace` shows
 * nothing new, `skeleton` shows the layout-matched skeleton, `failed` shows the failure card.
 */
interface NextEntryWait {
  readonly id: number;
  readonly phase: NextEntryWaitPhase;
}

type CheckpointState =
  | { readonly kind: "checking" }
  | { readonly kind: "complete" }
  | { readonly kind: "blocked"; readonly message: string };

/**
 * One checkpoint pass: drain, verify, reconcile missing placements that are still
 * retained in the queue, then verify once more. The finishing effect and the Retry
 * control share this single rule so the two cannot drift: a placement missing on the
 * server but parked locally is retried from its retained payload, and anything still
 * missing afterwards is an actionable block, never an enabled control.
 */
async function runCheckpointPass(
  queue: SaveQueue,
  batchId: string,
  activeAttemptId: string | null,
): Promise<CheckpointState> {
  await queue.drain();
  const first = await verifyBatchResponsesAction({ batchId, activeAttemptId });
  if (first.status === "failed") {
    return { kind: "blocked", message: first.reason };
  }
  if (first.complete) {
    return { kind: "complete" };
  }
  const retainedKeys = new Set(queue.snapshot().unsaved.map((entry) => entry.datasetEntryId));
  const retried = first.missing.filter((placement) => retainedKeys.has(placement.datasetEntryId));
  if (retried.length === 0) {
    return { kind: "blocked", message: "unconfirmed" };
  }
  for (const placement of retried) {
    queue.retry(placement.datasetEntryId);
  }
  await queue.drain();
  const second = await verifyBatchResponsesAction({ batchId, activeAttemptId });
  if (second.status === "failed") {
    return { kind: "blocked", message: second.reason };
  }
  return second.complete ? { kind: "complete" } : { kind: "blocked", message: "unconfirmed" };
}

function emptySnapshot(): SaveQueueSnapshot {
  return { pending: [], unsaved: [], states: {}, activeSaves: 0, queuedSaves: 0, queueWaitMs: {} };
}

/**
 * Sends one queued payload to the same-origin POST. Never throws: transport faults
 * arrive as `persistence` results, so the queue's contract ("submit must not throw")
 * holds even when the network does not.
 */
async function postQueuedSave(
  item: QueuedSave,
  activeAttemptId: string | null,
): Promise<SubmitValidationResult> {
  let response: Response;
  try {
    response = await fetch("/api/validation-responses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        batchId: item.batchId,
        activeAttemptId,
        datasetEntryId: item.datasetEntryId,
        response: item.payload,
      }),
    });
  } catch {
    return { status: "failed", reason: "persistence" };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { status: "failed", reason: "persistence" };
  }
  if (typeof body !== "object" || body === null) {
    return { status: "failed", reason: "persistence" };
  }
  const status = (body as { status?: unknown }).status;
  if (status === "recorded") {
    const responseId = (body as { responseId?: unknown }).responseId;
    // A recorded verdict without a stored response id is malformed, not confirmed:
    // the repository layer refuses the same shape, so the transport reports it as a
    // persistence failure (retryable, parked when permanent) rather than fabricating
    // an identifier the database never issued.
    if (typeof responseId !== "string") {
      return { status: "failed", reason: "persistence" };
    }
    return {
      status: "recorded",
      responseId,
      datasetEntryId: item.datasetEntryId,
    };
  }
  if (status === "already_recorded") {
    return { status: "already_recorded", datasetEntryId: item.datasetEntryId };
  }
  const reason = (body as { reason?: unknown }).reason;
  if (
    reason === "invalid" ||
    reason === "unknown_batch" ||
    reason === "not_in_batch" ||
    reason === "consent_required" ||
    reason === "not_configured" ||
    reason === "persistence"
  ) {
    return { status: "failed", reason };
  }
  return { status: "failed", reason: "persistence" };
}

export function ValidationSessionRunner({ locale, initial }: ValidationSessionRunnerProps) {
  const [activeAttemptId] = useState(readStoredValidatorId);
  const t = translatorFor(locale);
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [view, setView] = useState<PresentedEntry>({
    entry: initial.entry,
    position: initial.position,
    total: initial.total,
    completedCount: initial.completedCount,
  });
  const [prefetched, setPrefetched] = useState<PrefetchedEntry | null>(null);
  const [prefetchAtEnd, setPrefetchAtEnd] = useState(false);
  const [phase, setPhase] = useState<RunnerPhase>("answering");
  const [snapshot, setSnapshot] = useState<SaveQueueSnapshot>(emptySnapshot);
  const [checkpoint, setCheckpoint] = useState<CheckpointState>({ kind: "checking" });
  const [announcement, setAnnouncement] = useState("");
  const positionAnnouncement = t("validation.progress.label")
    .replace("{position}", String(view.position))
    .replace("{total}", String(view.total));
  useEffect(() => {
    // Announce the position once the new entry is on screen. Presentation of text only.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- an announcement is a live-region side effect of the entry changing; it has no other source.
    setAnnouncement(positionAnnouncement);
  }, [positionAnnouncement]);

  /**
   * The wait for a next entry that was not prefetched when the answer was submitted. Null in the
   * normal case. Each wait has its own id and its own timers.
   */
  const [wait, setWait] = useState<NextEntryWait | null>(null);
  const waitIdRef = useRef(0);
  const waitId = wait === null ? null : wait.id;

  /** True once a prefetch for the entry on screen failed outright, so the fallback may run. */
  const [prefetchFailed, setPrefetchFailed] = useState(false);

  /** True once an entry has been revealed by an advance: those entries get the input guard. */
  const [advanced, setAdvanced] = useState(false);

  /**
   * Grace and failure timers for one wait. Keyed on the wait id and cleaned up with it, so an
   * older wait's timer can never move a newer one (the predicate is the second line), and an
   * unmount leaves nothing behind. They read no persistence state, by construction.
   */
  useEffect(() => {
    if (waitId === null) return;
    const toPhase = (phase: NextEntryWaitPhase) => () => {
      setWait((current) =>
        current !== null && waitTimerIsCurrent(current.id, waitId)
          ? { ...current, phase }
          : current,
      );
    };
    const grace = setTimeout(toPhase("skeleton"), NEXT_ENTRY_GRACE_MS);
    const failure = setTimeout(toPhase("failed"), NEXT_ENTRY_FAILURE_MS);
    return () => {
      clearTimeout(grace);
      clearTimeout(failure);
    };
  }, [waitId]);

  /**
   * Every submit this mount has enqueued, including ones that did not advance yet. When a
   * submitted entry's save confirms while the view is still on it — the unsaved-block path —
   * the resume effect below completes the held advance. Without this record the session would
   * sit on an answered, latched entry with no control that advances: the latch never releases
   * for the same entry, and the queue's idempotency would no-op a resubmit.
   */
  const submittedRef = useRef<ReadonlySet<string>>(new Set());

  /**
   * The queue outlives every render AND the transition to the finished card: payloads must
   * survive the transition they were enqueued for, including the final one. Created once per
   * mount — a batch is one mount — so a re-render never strands a save, and the finished
   * card is rendered by this same component rather than by a navigation that would unmount it.
   */
  const queueRef = useRef<SaveQueue | null>(null);
  if (queueRef.current === null) {
    queueRef.current = createSaveQueue({
      submit: (item: QueuedSave) => postQueuedSave(item, activeAttemptId),
      notify: (next: SaveQueueSnapshot) => {
        setSnapshot(next);
      },
      // Retry-exhaustion beacon: when a transient failure outlasts the bounded attempts,
      // the parked entry stays resumable AND one owned-placement POST leaves for the operational
      // counter. Floated on purpose (`void`): the beacon never throws and answers nothing
      // the session renders, so awaiting it would hold the park path for no reason.
      onExhausted: (item) => {
        void postOpsBeacon({
          activeAttemptId,
          batchId: item.batchId,
          datasetEntryId: item.datasetEntryId,
        });
      },
    });
  }

  /**
   * Prefetch the entry after the one on screen.
   *
   * Keyed to the position it follows: the resolver closes over the position requested, and a
   * response for any other position is discarded. That is what makes a slow prefetch harmless —
   * it can never paint entry N+1 over entry N+2.
   */
  useEffect(() => {
    if (phase !== "answering") return;
    const requestedPosition = view.position;
    let discarded = false;
    // A rejection here is a transport failure, not a result: the prefetch is simply unavailable
    // and the submit path falls back to confirm-then-navigate. Swallowed deliberately — there is
    // no entry to attribute it to and nothing to render from it.
    void requestNextEntryAction({
      batchId: initial.batchId,
      position: requestedPosition,
      activeAttemptId,
    })
      .then((result) => {
        if (discarded) return;
        if (result.status === "failed") {
          setPrefetchFailed(true);
          return;
        }
        if (result.status === "finished" || result.position <= requestedPosition) {
          setPrefetchAtEnd(true);
          return;
        }
        setPrefetched({
          entry: result.entry,
          position: result.position,
          total: result.total,
          completedCount: result.completedCount,
          forPosition: requestedPosition,
        });
      })
      .catch(() => {
        if (!discarded) setPrefetchFailed(true);
      });
    return () => {
      discarded = true;
    };
    // `locale` is deliberately not a dependency: an unrelated render must not prefetch another
    // entry. (No disable directive: the effect body references no locale value, so there is
    // nothing for exhaustive-deps to ask for.)
  }, [initial.batchId, view.position, phase, activeAttemptId]);

  /**
   * While anything is unconfirmed, leaving loses work. The warning is removed the moment the
   * queue drains — a participant with nothing pending is never nagged.
   *
   * This also covers the parent update: it navigates away through a form POST, which fires
   * `beforeunload` like any other navigation, so a pending save is never silently discarded
   * by a language change.
   */
  const anythingUnconfirmed = snapshot.pending.length + snapshot.unsaved.length > 0;
  useEffect(() => {
    if (!anythingUnconfirmed) return;
    const warn = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
    };
  }, [anythingUnconfirmed]);

  /**
   * The hard checkpoint: queue drained AND fresh server verification of every placement.
   * Runs once the finished card is shown, with the queue intact in this same mount.
   *
   * Missing placements whose payloads are still retained are retried from those payloads and
   * re-verified once; anything still missing afterwards is an actionable error, never a
   * silent loss and never an enabled Finish. Finish therefore cannot retire the attempt
   * before the checkpoint passes, because its control stays unavailable until it does.
   */
  useEffect(() => {
    if (phase !== "finishing") return;
    let cancelled = false;

    async function pass(): Promise<void> {
      const queue = queueRef.current;
      if (queue === null) return;
      const verdict = await runCheckpointPass(queue, initial.batchId, activeAttemptId);
      if (cancelled) return;
      setCheckpoint(verdict);
    }

    void pass();
    return () => {
      cancelled = true;
    };
  }, [phase, initial.batchId, activeAttemptId]);

  /**
   * Complete a held advance: the view is still on an entry it already submitted, and that
   * entry's save has since confirmed. Normal submits advance synchronously, so by the time a
   * save confirms the view is elsewhere and this does nothing; it fires only for the held
   * unsaved-block path whose advance was deferred. Finishing phases are excluded —
   * they own their own transition — and so is anything but a confirmed save of THIS entry.
   */
  useEffect(() => {
    if (phase !== "answering") return;
    if (wait !== null) return;
    if (!submittedRef.current.has(view.entry.id)) return;
    if (snapshot.states[view.entry.id]?.kind !== "saved") return;
    advanceOrFlush();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see the prefetch effect above: advanceOrFlush reads the prefetch and view as they are at the moment the save confirms; subscribing to them would re-fire the held advance on every unrelated prefetch resolution. `wait` is read only as a guard (an advance already in flight needs no second), and its timers own their own lifecycle above.
  }, [phase, snapshot, view.entry.id, wait]);

  /** Swap the presented entry in place and record where the address bar says we are. */
  function advanceTo(next: PresentedEntry): void {
    setWait(null);
    setView(next);
    setPrefetched(null);
    setPrefetchAtEnd(false);
    setPrefetchFailed(false);
    setAdvanced(true);
    window.history.replaceState(null, "", batchRouteHref(initial.batchId, next.position));
  }

  /**
   * Wait for every confirmation, then hand the route the decision for a MID-BATCH fallback:
   * the first remaining entry. When a save parked as unsaved along the way, there is no
   * navigation: the batch is not reported complete and the inline failure notice is where
   * the response is resolved instead. The final entry never takes this path — it
   * transitions in place to the finished card, so the queue is never unmounted with work
   * still in it.
   */
  async function flushThenNavigate(): Promise<void> {
    const entryId = view.entry.id;
    const position = view.position;
    await queueRef.current?.drain();
    const after = queueRef.current?.snapshot() ?? emptySnapshot();
    if (after.unsaved.length > 0) {
      // Staying on the entry with the failure notice: any wait clears so the participant sees
      // the entry the notice refers to.
      setWait(null);
      return;
    }
    // Consume the held advance so the resume effect does not re-fire it: the view never
    // changed (fallback navigates rather than swapping in place), so without this the
    // confirmation that just drained the queue would advance a second time.
    const remaining = new Set(submittedRef.current);
    remaining.delete(entryId);
    submittedRef.current = remaining;
    router.push(batchRouteHref(initial.batchId, position + 1));
  }

  /**
   * The one branch every advance takes. The end of the batch finishes in place with no
   * sixth-entry transition; a prefetched next entry is revealed at once; a prefetch that failed
   * takes the flushed-navigation fallback; and a prefetch that is merely not here yet starts a
   * wait whose grace, skeleton and failure phases the timers above own. Never invents an entry,
   * never skips the drain on the fallback path.
   */
  function advanceOrFlush(): void {
    if (prefetchAtEnd) {
      startTransition(() => {
        setCheckpoint({ kind: "checking" });
        setPhase("finishing");
      });
      return;
    }
    if (prefetched !== null && prefetched.forPosition === view.position) {
      advanceTo(prefetched);
      return;
    }
    if (prefetchFailed) {
      void flushThenNavigate();
      return;
    }
    waitIdRef.current += 1;
    const id = waitIdRef.current;
    startTransition(() => {
      setWait({ id, phase: "grace" });
    });
  }

  /**
   * While a wait stands, whatever the prefetch does next decides it: a resolved entry is
   * revealed, the end of the batch finishes, and an outright failure takes the fallback once.
   */
  const fallbackStartedFor = useRef<number | null>(null);
  useEffect(() => {
    if (phase !== "answering" || wait === null) return;
    if (prefetchAtEnd) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the prefetch resolving is the external event this effect subscribes to; the guard above makes it fire once per wait.
      setWait(null);
      startTransition(() => {
        setCheckpoint({ kind: "checking" });
        setPhase("finishing");
      });
      return;
    }
    if (prefetched !== null && prefetched.forPosition === view.position) {
      advanceTo(prefetched);
      return;
    }
    if (prefetchFailed && fallbackStartedFor.current !== wait.id) {
      fallbackStartedFor.current = wait.id;
      void flushThenNavigate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- advanceTo and flushThenNavigate read the prefetch and view as they are at that moment; subscribing to them would re-fire the reveal on every unrelated render.
  }, [phase, wait, prefetchAtEnd, prefetched, prefetchFailed, view.position]);

  /** Retry after the failure card: run the fallback (drain, then navigate) under a fresh wait. */
  function retryWait(): void {
    waitIdRef.current += 1;
    const id = waitIdRef.current;
    setWait({ id, phase: "grace" });
    void flushThenNavigate();
  }

  function handleValidSubmit(payload: ValidationResponseInput): void {
    const queue = queueRef.current;
    if (queue === null || phase !== "answering") return;
    queue.enqueue({
      key: view.entry.id,
      batchId: initial.batchId,
      datasetEntryId: view.entry.id,
      position: view.position,
      payload,
    });
    // Recorded even when the advance below is held: the resume effect completes it once the
    // save confirms, which is what keeps a submit-while-parked from wedging the session.
    submittedRef.current = new Set(submittedRef.current).add(view.entry.id);

    // A parked failure blocks advancement until it is retried: moving on would strand a
    // response the participant believes is queued, and the unsaved panel below is where it is
    // resolved instead. Worker occupancy never blocks: all 5 responses are independently
    // queueable and a slow save continues its own lifecycle while the session moves on.
    if (queue.snapshot().unsaved.length > 0) return;

    advanceOrFlush();
  }

  const unsavedItem = snapshot.unsaved[0] ?? null;
  const unsavedReason =
    unsavedItem === null
      ? null
      : (() => {
          const state = snapshot.states[unsavedItem.key];
          return state !== undefined && state.kind === "unsaved" ? state.reason : null;
        })();
  const checkpointBlocked = phase === "finishing" && checkpoint.kind === "blocked";
  const failed = unsavedItem !== null || checkpointBlocked;
  const sceneKey = view.entry.scene ?? "neutral";

  // Polite, visually hidden: announces the new position after each reveal. Focus is never moved.
  // Save failures are announced by their own `role="alert"`.
  const liveRegion = (
    <p className="sd-sr" aria-live="polite" aria-atomic="true">
      {announcement}
    </p>
  );

  if (phase === "finishing") {
    const gateComplete = checkpoint.kind === "complete";
    return (
      <>
        {liveRegion}
        <StageScreen screen={failed ? "error" : "done"} scene={failed ? sceneKey : "done"} />
        {failed ? (
          <SaveError
            locale={locale}
            item={unsavedItem}
            reason={unsavedReason}
            queue={queueRef.current}
            batchId={initial.batchId}
            onRetryCheckpoint={() => {
              setCheckpoint({ kind: "checking" });
              // Re-run the same checkpoint pass the effect uses: retained payloads retry from
              // the shared rule, then a single fresh verification decides.
              void (async () => {
                const queue = queueRef.current;
                if (queue === null) return;
                setCheckpoint(await runCheckpointPass(queue, initial.batchId, activeAttemptId));
              })();
            }}
          />
        ) : (
          <div className="sd-main">
            <div className="sd-hd">
              <h2>{t("validate.finished.label")}</h2>
              <p className="sd-sub">
                {t("validate.finished.body").replace("{total}", String(view.total))}
              </p>
            </div>
            {/*
              The queue-owning component stays mounted through this screen: submissions made on
              the final entries are still draining while these controls wait. Both stay
              unavailable — disabled with aria-busy semantics, and no routine saving message —
              until the checkpoint proves every placement stored.
            */}
            <FinishedBatch locale={locale} gate={{ complete: gateComplete }} />
          </div>
        )}
      </>
    );
  }

  // A genuine wait for the next entry: the layout-matched skeleton (only after the grace), and
  // after `NEXT_ENTRY_FAILURE_MS` the failure card with Retry. A standing skeleton never outlives
  // a failed request. While a save failure notice is up it takes precedence (below).
  if (wait !== null && wait.phase !== "grace" && unsavedItem === null) {
    return (
      <>
        {liveRegion}
        <StageScreen screen={wait.phase === "failed" ? "error" : "validate"} scene={sceneKey} />
        {wait.phase === "failed" ? (
          <SaveError
            locale={locale}
            item={null}
            reason={null}
            queue={queueRef.current}
            batchId={initial.batchId}
            onRetryCheckpoint={retryWait}
          />
        ) : (
          <ValidationSkeleton position={view.position + 1} total={view.total} />
        )}
      </>
    );
  }

  // A failed save in the answering phase is shown inline in the form (the participant stays on
  // the sentence they are answering); only a refusal that needs the consent notice takes over.
  const takeover = failed && unsavedReason === "consent_required";
  const retryable =
    unsavedReason === null ||
    unsavedReason === "persistence" ||
    unsavedReason === "not_configured" ||
    unsavedReason === "throttled";
  const retrying =
    unsavedItem === null &&
    snapshot.pending.length > 0 &&
    Object.values(snapshot.states).some((state) => state.kind === "retrying");
  const saveNotice: ValidationFormProps["saveNotice"] =
    unsavedItem !== null && !takeover
      ? {
          kind: "failed",
          message:
            unsavedReason === null
              ? t("validation.failure.persistence")
              : failureMessageFor(unsavedReason as Parameters<typeof failureMessageFor>[0], t),
          onRetry: retryable ? () => queueRef.current?.retry(unsavedItem.key) : null,
          onBack: () => router.push(batchRouteHref(initial.batchId, unsavedItem.position)),
        }
      : retrying
        ? { kind: "retrying" }
        : undefined;

  return (
    <>
      {liveRegion}
      <StageScreen screen={takeover ? "error" : "validate"} scene={sceneKey} />
      {takeover ? (
        <SaveError
          locale={locale}
          item={unsavedItem}
          reason={unsavedReason}
          queue={queueRef.current}
          batchId={initial.batchId}
        />
      ) : null}
      {/* Kept mounted while a takeover screen shows, so a half-typed correction survives. */}
      <div className={takeover ? "hidden" : "contents"}>
        <EntryForm
          key={view.entry.id}
          locale={locale}
          entry={view.entry}
          onValidSubmit={handleValidSubmit}
          progress={{ position: view.position, total: view.total }}
          sentence={<EntryCard entry={view.entry} label={t("validate.entry.label")} />}
          inputGuard={advanced}
          saveNotice={saveNotice}
        />
      </div>
    </>
  );
}

/**
 * The "Could not save." screen. The participant's answers are kept: a payload the server has not
 * confirmed stays in the save queue, and the retry control runs the same retry the queue always
 * had. A refusal that retrying cannot fix offers a way back to the sentence instead.
 */
export function SaveError({
  locale,
  item,
  reason,
  queue,
  batchId,
  onRetryCheckpoint,
}: {
  locale: InterfaceLocale;
  item: SaveQueueSnapshot["unsaved"][number] | null;
  reason: string | null;
  queue: SaveQueue | null;
  batchId: string;
  onRetryCheckpoint?: () => void;
}) {
  const t = translatorFor(locale);
  const router = useRouter();

  if (reason === "consent_required") {
    return (
      <div className="sd-main">
        <ConsentRequired />
      </div>
    );
  }

  const retryable =
    item === null ||
    reason === null ||
    reason === "persistence" ||
    reason === "not_configured" ||
    reason === "throttled";
  const message =
    item === null || reason === null
      ? t("validation.failure.persistence")
      : failureMessageFor(reason as Parameters<typeof failureMessageFor>[0], t);

  return (
    <div className="sd-main" role="alert">
      <div className="sd-hd">
        <h2 className="st">{t("validation.failure.title")}</h2>
        <p className="sd-sub st">{message}</p>
      </div>
      <div className="sd-acts">
        {retryable ? (
          <button
            type="button"
            className="sd-cta"
            onClick={() => {
              if (item !== null) queue?.retry(item.key);
              else onRetryCheckpoint?.();
            }}
          >
            {t("validation.failure.retry")}
          </button>
        ) : (
          <button
            type="button"
            className="sd-ghost"
            onClick={() => {
              if (item !== null) router.push(batchRouteHref(batchId, item.position));
            }}
          >
            {t("validation.failure.backToEntry")}
          </button>
        )}
      </div>
    </div>
  );
}
