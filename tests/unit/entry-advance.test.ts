import { describe, expect, it } from "vitest";

import * as advance from "@/lib/validation/entry-advance";
import {
  NEXT_ENTRY_FAILURE_MS,
  NEXT_ENTRY_GRACE_MS,
  nextEntryWaitPhase,
  waitTimerIsCurrent,
} from "@/lib/validation/entry-advance";

describe("the wait timing constants", () => {
  it("keep the documented values and their ordering", () => {
    expect(NEXT_ENTRY_GRACE_MS).toBe(250);
    expect(NEXT_ENTRY_FAILURE_MS).toBe(10_000);
    expect(NEXT_ENTRY_GRACE_MS).toBeLessThan(NEXT_ENTRY_FAILURE_MS);
  });

  it("export nothing for the retired auto-advance, confirm delay or input guard", () => {
    // Advancing is two explicit steps now; these mechanisms must not quietly come back.
    expect(Object.keys(advance).sort()).toEqual([
      "NEXT_ENTRY_FAILURE_MS",
      "NEXT_ENTRY_GRACE_MS",
      "nextEntryWaitPhase",
      "waitTimerIsCurrent",
    ]);
  });
});

describe("nextEntryWaitPhase", () => {
  it("walks grace, skeleton, failed at exactly the exported bounds", () => {
    expect(nextEntryWaitPhase(0)).toBe("grace");
    expect(nextEntryWaitPhase(NEXT_ENTRY_GRACE_MS - 1)).toBe("grace");
    expect(nextEntryWaitPhase(NEXT_ENTRY_GRACE_MS)).toBe("skeleton");
    expect(nextEntryWaitPhase(NEXT_ENTRY_FAILURE_MS - 1)).toBe("skeleton");
    expect(nextEntryWaitPhase(NEXT_ENTRY_FAILURE_MS)).toBe("failed");
  });
});

describe("waitTimerIsCurrent", () => {
  it("accepts only the timer of the live wait", () => {
    expect(waitTimerIsCurrent(3, 3)).toBe(true);
  });

  it("refuses a stale timer: older id against a newer wait, and the mirror", () => {
    expect(waitTimerIsCurrent(4, 3)).toBe(false);
    expect(waitTimerIsCurrent(3, 4)).toBe(false);
  });

  it("does nothing without a live wait", () => {
    expect(waitTimerIsCurrent(null, 1)).toBe(false);
  });
});
