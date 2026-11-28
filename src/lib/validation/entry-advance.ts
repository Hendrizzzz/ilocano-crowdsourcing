/**
 * ============================================================================
 * NEXT-ENTRY WAIT TIMING (pure, presentation only)
 * ============================================================================
 * Nothing here gates, delays or observes persistence. A response is saved at the moment Next is
 * pressed; no timer holds it. Advancing is two explicit steps (choose, then Next), so no timing
 * trick is needed to stop an unregistered answer: Next on a new sentence is disabled until a
 * rating is chosen, so a double-tap on Next cannot skip a sentence, and a stray tap on a card
 * only selects it. What remains here is only how the screen behaves while the NEXT sentence has
 * not arrived yet.
 */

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
