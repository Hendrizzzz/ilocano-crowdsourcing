import { describe, expect, it } from "vitest";

import {
  activationAutoAdvances,
  ENTRY_CONFIRM_MS,
  ENTRY_INPUT_GUARD_MS,
  inputGuardBlocks,
  NEXT_ENTRY_FAILURE_MS,
  NEXT_ENTRY_GRACE_MS,
  nextEntryWaitPhase,
  waitTimerIsCurrent,
} from "@/lib/validation/entry-advance";

describe("the timing constants", () => {
  it("keep the documented values and their ordering", () => {
    expect(ENTRY_CONFIRM_MS).toBe(400);
    expect(NEXT_ENTRY_GRACE_MS).toBe(250);
    expect(ENTRY_INPUT_GUARD_MS).toBe(300);
    expect(NEXT_ENTRY_FAILURE_MS).toBe(10_000);
    expect(NEXT_ENTRY_GRACE_MS).toBeLessThan(NEXT_ENTRY_FAILURE_MS);
  });
});

describe("inputGuardBlocks", () => {
  it("blocks everything until the entry has been painted", () => {
    expect(inputGuardBlocks(5000, null)).toBe(true);
  });

  it("blocks a tap stamped inside the guard window and passes one at the boundary", () => {
    expect(inputGuardBlocks(1000 + ENTRY_INPUT_GUARD_MS - 1, 1000)).toBe(true);
    expect(inputGuardBlocks(1000 + ENTRY_INPUT_GUARD_MS, 1000)).toBe(false);
    expect(inputGuardBlocks(1000 + ENTRY_INPUT_GUARD_MS + 500, 1000)).toBe(false);
  });

  it("blocks a double-tap aimed at the previous sentence: stamped before the paint", () => {
    expect(inputGuardBlocks(900, 1000)).toBe(true);
    expect(inputGuardBlocks(1000, 1000)).toBe(true);
  });

  it("does not block a slow phone: a tap made long ago but delivered late keeps its own stamp", () => {
    // The tap happened 600 ms after the paint; the slow device delivers it 2 s later. Because the
    // decision reads the event's own timestamp and not the delivery time, it passes.
    const paintedAt = 10_000;
    const tapStamp = paintedAt + 600;
    expect(inputGuardBlocks(tapStamp, paintedAt)).toBe(false);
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

describe("activationAutoAdvances", () => {
  it("advances for a mouse or touch click", () => {
    expect(activationAutoAdvances({ detail: 1 })).toBe(true);
    expect(activationAutoAdvances({ detail: 1, pointerType: "touch" })).toBe(true);
    expect(activationAutoAdvances({ detail: 0, pointerType: "mouse" })).toBe(true);
  });

  it("does not advance for a keyboard or assistive-technology click", () => {
    expect(activationAutoAdvances({ detail: 0 })).toBe(false);
    expect(activationAutoAdvances({ detail: 0, pointerType: "" })).toBe(false);
  });
});
