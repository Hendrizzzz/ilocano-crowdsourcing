import type { SubmitValidationResult } from "@/lib/validation/validation-actions-core";
import type { QueuedSave } from "@/lib/validation/save-queue";

/**
 * How long one save POST may wait for an answer before the client aborts it. A request that never
 * answers would otherwise hold a queue worker forever with nothing on screen. The abort is a
 * retryable transient failure: the queue's existing bounded backoff retries it, and when that is
 * exhausted the entry is parked and the failure card with Retry appears. The server is unchanged:
 * the save is idempotent per entry, so a retry of an aborted request that did reach the server
 * resolves as already recorded.
 */
export const SAVE_REQUEST_TIMEOUT_MS = 20_000;

/**
 * Sends one queued payload to the same-origin POST. Never throws: transport faults
 * arrive as `persistence` results, so the queue's contract ("submit must not throw")
 * holds even when the network does not.
 */
export async function postQueuedSave(
  item: QueuedSave,
  activeAttemptId: string | null,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = SAVE_REQUEST_TIMEOUT_MS,
): Promise<SubmitValidationResult> {
  let response: Response;
  let body: unknown;
  // Each call owns its own controller and timer, so one save's abort can never touch another.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    response = await fetchImpl("/api/validation-responses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        batchId: item.batchId,
        activeAttemptId,
        datasetEntryId: item.datasetEntryId,
        response: item.payload,
      }),
      signal: controller.signal,
    });
    body = await response.json();
  } catch {
    // A transport fault, a hung request that the timeout aborted, or an unreadable body: all are
    // the same retryable transient failure to the queue.
    return { status: "failed", reason: "persistence" };
  } finally {
    clearTimeout(timer);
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
