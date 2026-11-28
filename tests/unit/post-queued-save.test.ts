import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSaveQueue, type QueuedSave } from "@/lib/validation/save-queue";
import { postQueuedSave, SAVE_REQUEST_TIMEOUT_MS } from "@/lib/validation/post-queued-save";

const ITEM: QueuedSave = {
  key: "OD_1",
  batchId: "batch-1",
  datasetEntryId: "OD_1",
  position: 1,
  payload: { evaluation: "correct_natural" },
};
const ITEM_B: QueuedSave = { ...ITEM, key: "OD_2", datasetEntryId: "OD_2", position: 2 };

type Reply = "hang" | { status: string; responseId?: string };

/** A fetch whose scripted replies are consumed in order; "hang" never answers until aborted. */
function scriptedFetch(replies: Reply[]) {
  const calls: Array<{ signal: AbortSignal }> = [];
  const impl = vi.fn(async (_url: unknown, init?: { signal?: AbortSignal }) => {
    const signal = init!.signal!;
    calls.push({ signal });
    const reply = replies.shift();
    if (reply === "hang" || reply === undefined) {
      return new Promise<Response>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    }
    return { json: async () => reply } as unknown as Response;
  });
  return { impl: impl as unknown as typeof fetch, calls };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the save POST timeout", () => {
  it("documents a 20 second bound", () => {
    expect(SAVE_REQUEST_TIMEOUT_MS).toBe(20_000);
  });

  it("aborts a request that never answers at exactly the timeout, as a retryable failure", async () => {
    const { impl, calls } = scriptedFetch(["hang"]);
    const result = postQueuedSave(ITEM, "VAL_x", impl);
    await vi.advanceTimersByTimeAsync(SAVE_REQUEST_TIMEOUT_MS - 1);
    expect(calls[0]!.signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls[0]!.signal.aborted).toBe(true);
    await expect(result).resolves.toEqual({ status: "failed", reason: "persistence" });
  });

  it("a finished save clears its timer, so a stale abort cannot touch a later save", async () => {
    const first = scriptedFetch([{ status: "recorded", responseId: "r1" }]);
    await postQueuedSave(ITEM, "VAL_x", first.impl);
    expect(vi.getTimerCount()).toBe(0);

    const second = scriptedFetch(["hang"]);
    const pending = postQueuedSave(ITEM_B, "VAL_x", second.impl);
    // Well past the first save's would-be deadline, but short of the second save's own.
    await vi.advanceTimersByTimeAsync(SAVE_REQUEST_TIMEOUT_MS - 5000);
    expect(first.calls[0]!.signal.aborted).toBe(false);
    expect(second.calls[0]!.signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(second.calls[0]!.signal.aborted).toBe(true);
    await pending;
  });

  it("does not abort a slow request that answers in time", async () => {
    const { impl, calls } = scriptedFetch([{ status: "recorded", responseId: "r1" }]);
    const result = await postQueuedSave(ITEM, "VAL_x", impl);
    expect(result).toEqual({ status: "recorded", responseId: "r1", datasetEntryId: "OD_1" });
    expect(calls[0]!.signal.aborted).toBe(false);
  });
});

describe("a hung save through the real queue", () => {
  function queueWith(replies: Reply[]) {
    const { impl, calls } = scriptedFetch(replies);
    const queue = createSaveQueue({
      submit: (item) => postQueuedSave(item, "VAL_x", impl),
      notify: () => {},
    });
    return { queue, calls };
  }

  it("retries after the abort and saves when the next attempt answers", async () => {
    const { queue, calls } = queueWith(["hang", { status: "recorded", responseId: "r1" }]);
    queue.enqueue(ITEM);
    await vi.advanceTimersByTimeAsync(SAVE_REQUEST_TIMEOUT_MS);
    expect(calls[0]!.signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(2);
    expect(queue.snapshot().states[ITEM.key]?.kind).toBe("saved");
  });

  it("parks the entry after bounded retries of hung requests, and Retry then recovers", async () => {
    const replies: Reply[] = ["hang", "hang", "hang"];
    const { queue, calls } = queueWith(replies);
    queue.enqueue(ITEM);
    await vi.advanceTimersByTimeAsync(3 * SAVE_REQUEST_TIMEOUT_MS + 10_000);
    expect(calls).toHaveLength(3);
    expect(queue.snapshot().states[ITEM.key]?.kind).toBe("unsaved");
    expect(queue.snapshot().unsaved).toHaveLength(1);

    // The Retry control calls queue.retry(key); this time the request is answered.
    replies.push({ status: "recorded", responseId: "r2" });
    queue.retry(ITEM.key);
    await vi.advanceTimersByTimeAsync(10);
    expect(calls).toHaveLength(4);
    expect(queue.snapshot().states[ITEM.key]?.kind).toBe("saved");
  });
});
