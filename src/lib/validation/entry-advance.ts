/**
 * ============================================================================
 * ENTRY-TO-ENTRY TIMING AND INPUT SAFETY (pure, presentation only)
 * ============================================================================
 * Nothing here gates, delays or observes persistence. The save starts at submit and is never held
 * by any of these numbers. They exist for one reason, the one the earlier fixed skeleton served:
 * nobody should answer a sentence they have not registered. That is achieved by making the change
 * perceivable (the answered card stays visible and selected for a moment, the new sentence
 * arrives with a cross-fade) and by ignoring a tap that was physically made before the new
 * sentence was on screen. It is NOT abuse protection; the server-side pacing buckets are.
 */

/**
 * How long an answered quick rating stays on screen, selected, before it is saved and the next
 * entry is revealed. Pressing another card or opening the translation boxes inside this window
 * cancels it, which is why the save waits for it: a stored response is immutable.
 */
export const ENTRY_CONFIRM_MS = 400;

/**
 * How long the runner waits for an unresolved prefetch before it shows the layout-matched
 * skeleton. Inside the grace the answered card simply stays as it is: no loading signal for a
 * wait nobody would notice.
 */
export const NEXT_ENTRY_GRACE_MS = 250;

/**
 * A genuine wait longer than this replaces the standing skeleton with the failure card and a
 * retry. A failed request never leaves a skeleton standing.
 */
export const NEXT_ENTRY_FAILURE_MS = 10_000;

/**
 * Taps and Next presses that were made less than this long after a new entry was painted are
 * ignored, invisibly (no disabled state, no aria change). Measured on the event's own timestamp,
 * never with a timer, so a slow phone that delivers a tap late is not wrongly blocked and a
 * double-tap aimed at the previous sentence cannot answer the new one.
 */
export const ENTRY_INPUT_GUARD_MS = 300;

/**
 * Whether the input guard swallows an event.
 *
 * `eventTimeStamp` is the DOM event's `timeStamp` and `paintedAt` is `performance.now()` taken
 * after the new entry was painted; both are on the same time origin. An entry that has not been
 * painted yet (`null`) swallows everything. An event stamped before the paint time (a tap aimed
 * at the old screen) is swallowed too, because the subtraction is negative.
 */
export function inputGuardBlocks(eventTimeStamp: number, paintedAt: number | null): boolean {
  if (paintedAt === null) return true;
  return eventTimeStamp - paintedAt < ENTRY_INPUT_GUARD_MS;
}

export type NextEntryWaitPhase = "grace" | "skeleton" | "failed";

/** What the runner shows after waiting `elapsedMs` for a next entry that has not resolved. */
export function nextEntryWaitPhase(elapsedMs: number): NextEntryWaitPhase {
  if (elapsedMs >= NEXT_ENTRY_FAILURE_MS) return "failed";
  if (elapsedMs >= NEXT_ENTRY_GRACE_MS) return "skeleton";
  return "grace";
}

/**
 * Whether a firing timer still owns the wait on screen. Every timer is created for one wait id
 * and cleaned up with it; this predicate is the second line, so a stale fire can never change
 * what a newer entry shows.
 */
export function waitTimerIsCurrent(currentWaitId: number | null, timerWaitId: number): boolean {
  return currentWaitId !== null && currentWaitId === timerWaitId;
}

/** The minimal shape of a click this decision reads. */
export interface ActivationEvidence {
  /** `MouseEvent.detail`: 0 for a keyboard or assistive-technology activation. */
  readonly detail: number;
  /** `PointerEvent.pointerType` when the browser provides it ("" for keyboard activation). */
  readonly pointerType?: string;
}

/**
 * Whether a card activation may auto-advance. Only pointer or touch activation does; a keyboard
 * or assistive-technology activation shows a visible Next instead, so the person confirms
 * (WCAG 3.2.2 On Input: no unexpected change of context).
 */
export function activationAutoAdvances(evidence: ActivationEvidence): boolean {
  if (evidence.pointerType !== undefined && evidence.pointerType !== "") return true;
  return evidence.detail > 0;
}
