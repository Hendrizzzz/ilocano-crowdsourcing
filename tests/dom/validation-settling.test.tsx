import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  NEXT_ENTRY_FAILURE_MS,
  NEXT_ENTRY_GRACE_MS,
  ValidationSessionRunner,
} from "@/app/validate/[batchId]/validation-session";
import type { RequestNextEntryResult } from "@/lib/validation/next-entry-actions-core";
import type { SubmitValidationResult } from "@/lib/validation/validation-actions-core";
import type { AllocatedEntry } from "@/schemas/batch";

import { mount, type Mounted } from "./support/dom-harness";

/**
 * The entry-to-entry flow — driven for real under fake timers.
 *
 * Pressing Next (after choosing) enqueues the save at once; selecting a card never does. When the next entry was prefetched it is revealed
 * immediately (no skeleton); when it was not, nothing changes for `NEXT_ENTRY_GRACE_MS`, then the
 * layout-matched skeleton shows until it resolves, and a wait longer than `NEXT_ENTRY_FAILURE_MS`
 * becomes the failure card with Retry. Every duration is asserted against the exported constant,
 * never a retyped number.
 *
 *   T-1   a prefetched next entry is revealed at once, with the save still open, no skeleton
 *   T-2   an unresolved prefetch: nothing for the grace, then the skeleton, then the entry
 *   T-3   a wait past the failure bound replaces the skeleton with the failure card and Retry
 *   T-4   a stale wait timer cannot change a newer entry; unmounting cancels every timer
 *   T-5   keyboard activation never auto-advances; a visible Next confirms
 *   T-6   the position is announced politely after each reveal
 *   T-7   same-entry re-renders restart nothing and save nothing
 *   T-8   the single-flight latch still holds (double submit enqueues once)
 *   T-9   the final entry finishes in place with no timer pending
 */

const BATCH_ID = "VAL_0a1b2c3d-:2026-09-30T12:00:00.000Z";

function entry(id: string, position: number): AllocatedEntry {
  return {
    id,
    category: "origin_destination",
    instruction: `Instruction sentence for ${id}.`,
    origin: null,
    destination: `Destination ${position}`,
    transitMode: [],
  };
}

const E1 = entry("OD_0001", 1);
const E2 = entry("OD_0002", 2);

function readyFor(position: number, next: AllocatedEntry): RequestNextEntryResult {
  return {
    status: "ready",
    entry: next,
    position: position + 1,
    total: 3,
    completedCount: position,
  };
}

const FINISHED: RequestNextEntryResult = { status: "finished" };

function recordedFor(id: string): SubmitValidationResult {
  return { status: "recorded", responseId: `rsp_${id}`, datasetEntryId: id };
}

const h = vi.hoisted(() => ({
  pushes: [] as string[],
  saveScript: [] as Array<() => Promise<SubmitValidationResult>>,
  saves: [] as unknown[],
  prefetchScript: new Map<number, Array<() => Promise<RequestNextEntryResult>>>(),
  prefetchCalls: [] as unknown[],
  /** Behave like a real Server Action: the call runs inside an async React transition. */
  actionAsTransition: false,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: (destination: string) => {
      h.pushes.push(destination);
    },
    replace: () => {},
    refresh: () => {},
    back: () => {},
  }),
}));

vi.mock("@/lib/validation/next-entry-actions", () => ({
  requestNextEntryAction: vi.fn(async (raw: unknown) => {
    h.prefetchCalls.push(raw);
    const position = (raw as { position: number }).position;
    const script = h.prefetchScript.get(position);
    const next = script?.shift();
    if (next === undefined) throw new Error(`prefetch for position ${position} with no answer`);
    const pending = next();
    if (h.actionAsTransition) {
      // A Next Server Action dispatches through an async transition that stays open until the
      // response arrives, and later transitions entangle with it. Reproduce that.
      const { startTransition } = await import("react");
      startTransition(async () => {
        await pending.catch(() => {});
      });
    }
    return pending;
  }),
}));

vi.mock("@/lib/validation/verify-batch-actions", () => ({
  verifyBatchResponsesAction: vi.fn(async () => {
    return { status: "verified", complete: true, missing: [], total: 0 };
  }),
}));

vi.mock("@/lib/validation/start-validation-actions", () => ({
  requestStartValidationAction: vi.fn(async () => ({ status: "failed", reason: "persistence" })),
}));

vi.mock("@/lib/validators/browser-identity", () => ({
  readStoredValidatorId: vi.fn(() => null),
  writeStoredValidatorId: vi.fn(() => {}),
  clearStoredValidatorId: vi.fn(() => {}),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

let view: Mounted;

function mountRunner(locale: "en" = "en"): void {
  view = mount(
    <ValidationSessionRunner
      locale={locale}
      initial={{
        batchId: BATCH_ID,
        entry: E1,
        position: 1,
        total: 3,
        completedCount: 0,
      }}
    />,
  );
}

/** Move the clock inside `act` so React commits the timers' effects. */
async function advanceTransition(ms: number): Promise<void> {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

async function answerFully(): Promise<void> {
  const buttons = view.all(".sd-opts button");
  await view.pressAndSettle(buttons[0]!);
}

/** The second step: press Next. */
async function submitCurrent(): Promise<void> {
  await view.submitFormAndSettle(view.one("form"));
}

/** Let the input guard on a freshly revealed entry lapse before the next tap. */
async function lapseGuard(): Promise<void> {
  await view.settle();
}

function instructionVisible(id: string): boolean {
  return (view.container.textContent ?? "").includes(`Instruction sentence for ${id}.`);
}

function skeletonVisible(): boolean {
  return view.all('[data-skeleton="validation"]').length === 1;
}

beforeEach(() => {
  vi.useFakeTimers();
  h.pushes.length = 0;
  h.saves.length = 0;
  h.saveScript.length = 0;
  h.prefetchCalls.length = 0;
  h.actionAsTransition = false;
  h.prefetchScript.clear();
  // URL-routed on purpose: the retry-exhaustion beacon POSTs to `/api/ops-beacon`, and a
  // stub that consumed a scripted save answer for EVERY fetch would let the diagnostic
  // beacon steal the next save's answer. Only validation-responses touches the script;
  // anything else is acknowledged without recording.
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
      const url = typeof _url === "string" ? _url : String(_url ?? "");
      if (!url.includes("/api/validation-responses")) {
        return { json: async () => ({ status: "recorded" }) };
      }
      h.saves.push(typeof init?.body === "string" ? JSON.parse(init.body) : null);
      const next = h.saveScript.shift();
      if (next === undefined) throw new Error("save with no scripted answer");
      const outcome = await next();
      if (outcome.status === "recorded") {
        return { json: async () => ({ status: "recorded", responseId: outcome.responseId }) };
      }
      if (outcome.status === "already_recorded") {
        return { json: async () => ({ status: "already_recorded" }) };
      }
      return { json: async () => ({ status: "failed", reason: outcome.reason }) };
    }),
  );
});

afterEach(() => {
  view.unmount();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("T-1 — a prefetched next entry is revealed at once", () => {
  it("saves at submit and shows the next sentence immediately, with the save still unresolved and no skeleton", async () => {
    const saveGate = deferred<SubmitValidationResult>();
    h.prefetchScript.set(1, [async () => readyFor(1, E2)]);
    h.saveScript.push(() => saveGate.promise);
    mountRunner();
    await view.settle();

    await answerFully();
    expect(h.saves).toHaveLength(0);
    // Selecting only selects: nothing is saved until Next, because a stored response is immutable.
    expect(view.all('.sd-opts button[aria-pressed="true"]')).toHaveLength(1);
    await submitCurrent();

    expect(h.saves).toHaveLength(1);
    expect(skeletonVisible()).toBe(false);
    expect(instructionVisible("OD_0001")).toBe(false);
    expect(instructionVisible("OD_0002")).toBe(true);
  });

  it("never gates the save on any timer: the reveal does not wait for the save to settle", async () => {
    const saveGate = deferred<SubmitValidationResult>();
    h.prefetchScript.set(1, [async () => readyFor(1, E2)]);
    h.saveScript.push(() => saveGate.promise);
    mountRunner();
    await view.settle();

    await answerFully();
    await submitCurrent();
    expect(instructionVisible("OD_0002")).toBe(true);
    await view.settle(() => saveGate.resolve(recordedFor("OD_0001")));
    expect(instructionVisible("OD_0002")).toBe(true);
  });
});

describe("T-1b — the progress row persists across sentences", () => {
  it("keeps the same segment nodes, advances the classes, and updates the accessible name", async () => {
    h.prefetchScript.set(1, [async () => readyFor(1, E2)]);
    h.saveScript.push(async () => recordedFor("OD_0001"));
    mountRunner();
    await view.settle();
    const segs = view.all(".sd-seg");
    expect(segs).toHaveLength(3);
    const group = view.one(".sd-segs");
    expect(group.getAttribute("aria-label")).toBe("Sentence 1 of 3");
    expect(segs[0]!.className).toContain("now");

    await answerFully();
    await submitCurrent();
    expect(instructionVisible("OD_0002")).toBe(true);

    // The very same elements, so the fill can transition instead of being replaced.
    const after = view.all(".sd-seg");
    after.forEach((node, index) => expect(node).toBe(segs[index]));
    expect(view.one(".sd-segs")).toBe(group);
    expect(group.getAttribute("aria-label")).toBe("Sentence 2 of 3");
    expect(segs[0]!.className).toContain("done");
    expect(segs[1]!.className).toContain("now");
    expect(view.one(".sd-cnt").textContent).toBe("2 of 3");
  });
});

describe("T-1c — effort acknowledgement", () => {
  it("glints the just-completed segment and marks a translated one, neutral to the rating", async () => {
    h.prefetchScript.set(1, [async () => readyFor(1, E2)]);
    h.prefetchScript.set(2, [async () => FINISHED]);
    h.saveScript.push(
      async () => recordedFor("OD_0001"),
      async () => recordedFor("OD_0002"),
    );
    mountRunner();
    await view.settle();
    expect(view.all(".sd-seg.glint")).toHaveLength(0);

    // Sentence 1: Incorrect (a correction) with NO translation: the segment is not blue.
    await view.pressAndSettle(view.all(".sd-opts button")[2]!);
    const field = view.one<HTMLTextAreaElement>('textarea[name="correctedInstruction"]');
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!.call(
      field,
      "Edited sentence.",
    );
    view.dispatch(field, new window.Event("input", { bubbles: true }));
    await view.settle();
    await submitCurrent();
    expect(view.all(".sd-seg")[0]!.className).toContain("glint");
    expect(view.all(".sd-seg")[0]!.className).not.toMatch(/tr/);

    // Sentence 2: a plain rating WITH a translation: blue.
    await view.pressAndSettle(view.one(".sd-tgl"));
    const en = view.one<HTMLTextAreaElement>('textarea[name="englishTranslation"]');
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!.call(
      en,
      "Go to the park.",
    );
    view.dispatch(en, new window.Event("input", { bubbles: true }));
    await view.pressAndSettle(view.all(".sd-opts button")[0]!);
    await submitCurrent();
    await view.settle();
    expect(view.container.textContent).toContain("Thank you.");
    expect(view.one(".sd-sub").textContent).toBe("3 sentences rated · 1 translated");
  });

  it("says how many were translated only when some were", async () => {
    h.prefetchScript.set(1, [async () => ({ status: "finished" }) as RequestNextEntryResult]);
    h.saveScript.push(async () => recordedFor("OD_0001"));
    view = mount(
      <ValidationSessionRunner
        locale="en"
        initial={{ batchId: BATCH_ID, entry: E1, position: 1, total: 1, completedCount: 0 }}
      />,
    );
    await view.settle();
    await answerFully();
    await submitCurrent();
    await view.settle();
    expect(view.one(".sd-sub").textContent).toBe("1 sentences rated.");
    expect(view.one(".sd-sub").textContent).not.toContain("translated");
  });
});

describe("T-1d — the effort moment", () => {
  function typeInto(selector: string, value: string) {
    const field = view.one<HTMLTextAreaElement>(selector);
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!.call(
      field,
      value,
    );
    view.dispatch(field, new window.Event("input", { bubbles: true }));
  }
  const choose = (index: number) => view.pressAndSettle(view.all(".sd-opts button")[index]!);

  async function threeSentences() {
    h.prefetchScript.set(1, [async () => readyFor(1, E2)]);
    h.prefetchScript.set(2, [async () => readyFor(2, entry("OD_0003", 3))]);
    h.saveScript.push(
      async () => recordedFor("OD_0001"),
      async () => recordedFor("OD_0002"),
    );
    mountRunner();
    await view.settle();
  }

  it("gives a plain sentence no moment at all", async () => {
    await threeSentences();
    await choose(0);
    await submitCurrent();
    expect(view.all(".sd-seg.glint")).toHaveLength(0);
    expect(view.all(".sd-seg.swell")).toHaveLength(0);
    expect(view.all(".sd-cnt.thx-a, .sd-cnt.thx-b")).toHaveLength(0);
    expect(view.one(".sd-cnt .t").textContent).toBe("");
  });

  it("a real correction: lavender segment, swell and glint, and the correction thanks line", async () => {
    await threeSentences();
    await choose(2);
    typeInto("textarea[name=correctedInstruction]", "Edited sentence.");
    await view.settle();
    await submitCurrent();
    const seg = view.all(".sd-seg")[0]!;
    expect(seg.className).toMatch(/\bfx\b/);
    expect(seg.className).not.toMatch(/\btr\b/);
    expect(seg.className).toContain("glint");
    expect(seg.className).toContain("swell");
    const count = view.one(".sd-cnt");
    expect(count.className).toContain("thx-b");
    expect(count.className).toContain("fx");
    expect(count.querySelector(".t")!.textContent).toBe("Thanks for the correction");
    expect(count.querySelector(".t")!.getAttribute("aria-hidden")).toBe("true");
    expect(count.querySelector(".n")!.textContent).toBe("2 of 3");
  });

  it("a no-op correction is not rewarded: Next stays disabled, nothing is acknowledged", async () => {
    await threeSentences();
    await choose(2);
    typeInto("textarea[name=correctedInstruction]", "Instruction sentence for OD_0001.  ");
    await view.settle();
    expect(view.one<HTMLButtonElement>('button[type="submit"]').disabled).toBe(true);
    expect(view.all(".sd-seg.swell")).toHaveLength(0);
  });

  it("a translation, whatever the rating: blue segment, translation thanks, alternating class", async () => {
    await threeSentences();
    await choose(2);
    typeInto("textarea[name=correctedInstruction]", "Edited sentence.");
    await view.settle();
    await submitCurrent();
    const fxCount = view.one(".sd-cnt");
    expect(fxCount.classList.contains("thx-b")).toBe(true);
    expect(fxCount.classList.contains("fx")).toBe(true);

    await view.pressAndSettle(view.one(".sd-tgl"));
    typeInto("textarea[name=englishTranslation]", "Go to the park.");
    await choose(0);
    await submitCurrent();
    const count = view.one(".sd-cnt");
    expect(count.className).toContain("thx-a");
    expect(count.className).not.toContain("fx");
    expect(count.querySelector(".t")!.textContent).toBe("Thanks for translating");
    expect(view.all(".sd-seg")[1]!.className).toMatch(/\btr\b/);
  });

  it("a correction plus a translation reads the extra-detail line and is blue", async () => {
    await threeSentences();
    await view.pressAndSettle(view.one(".sd-tgl"));
    typeInto("textarea[name=englishTranslation]", "Go to the park.");
    await choose(1);
    typeInto("textarea[name=correctedInstruction]", "Edited sentence.");
    await view.settle();
    await submitCurrent();
    expect(view.one(".sd-cnt .t").textContent).toBe("Thanks for the extra detail");
    expect(view.all(".sd-seg")[0]!.className).toMatch(/\btr\b/);
    expect(view.all(".sd-seg")[0]!.className).not.toMatch(/\bfx\b/);
  });
});

describe("T-2 — an unresolved prefetch waits for the grace, then shows the skeleton", () => {
  it("shows nothing new for the grace, then the skeleton, then reveals the moment it resolves", async () => {
    const prefetch = deferred<RequestNextEntryResult>();
    h.prefetchScript.set(1, [() => prefetch.promise]);
    h.saveScript.push(async () => recordedFor("OD_0001"));
    mountRunner();
    await view.settle();

    await answerFully();
    await submitCurrent();
    expect(h.saves).toHaveLength(1);

    // Inside the grace the answered card simply stays: no loading signal for a wait nobody sees.
    await advanceTransition(NEXT_ENTRY_GRACE_MS - 1);
    expect(skeletonVisible()).toBe(false);
    expect(instructionVisible("OD_0001")).toBe(true);

    await advanceTransition(1);
    expect(skeletonVisible()).toBe(true);
    expect(instructionVisible("OD_0001")).toBe(false);
    expect(instructionVisible("OD_0002")).toBe(false);
    // No routine wait copy: the skeleton carries no text at all.
    expect((view.one('[data-skeleton="validation"]').textContent ?? "").trim()).toBe("");

    await view.settle(() => prefetch.resolve(readyFor(1, E2)));
    expect(skeletonVisible()).toBe(false);
    expect(instructionVisible("OD_0002")).toBe(true);
  });

  it("falls back to confirm-then-navigate when the prefetch failed outright", async () => {
    h.prefetchScript.set(1, [async () => ({ status: "failed", reason: "persistence" })]);
    h.saveScript.push(async () => recordedFor("OD_0001"));
    mountRunner();
    await view.settle();

    await answerFully();
    await submitCurrent();
    await view.settle();
    expect(h.pushes.length).toBe(1);
    expect(h.pushes[0]).toContain("position=2");
  });
});

describe("T-3 — a genuine wait never leaves a standing skeleton", () => {
  it("replaces the skeleton with the failure card and Retry after the failure bound", async () => {
    const prefetch = deferred<RequestNextEntryResult>();
    // The first request never answers; the one Retry sends is answered.
    h.prefetchScript.set(1, [() => prefetch.promise, async () => readyFor(1, E2)]);
    h.saveScript.push(async () => recordedFor("OD_0001"));
    mountRunner();
    await view.settle();

    await answerFully();
    await submitCurrent();
    await advanceTransition(NEXT_ENTRY_GRACE_MS);
    expect(skeletonVisible()).toBe(true);

    await advanceTransition(NEXT_ENTRY_FAILURE_MS - NEXT_ENTRY_GRACE_MS - 1);
    expect(skeletonVisible()).toBe(true);
    await advanceTransition(1);

    expect(skeletonVisible()).toBe(false);
    expect(view.one('[role="alert"]').textContent).toContain("Could not save.");
    const retry = view.all("button").find((b) => b.textContent === "Try again")!;
    expect(retry).toBeTruthy();
    await view.pressAndSettle(retry);
    // Retry really asks again, and the entry that then arrives is revealed: no standing card.
    expect(
      h.prefetchCalls.filter((call) => (call as { position: number }).position === 1),
    ).toHaveLength(2);
    expect(view.all('[role="alert"]')).toHaveLength(0);
    expect(skeletonVisible()).toBe(false);
    expect(instructionVisible("OD_0002")).toBe(true);
  });

  it("goes round again when the retried request also never answers", async () => {
    h.prefetchScript.set(1, [() => new Promise(() => {}), () => new Promise(() => {})]);
    h.saveScript.push(async () => recordedFor("OD_0001"));
    mountRunner();
    await view.settle();
    await answerFully();
    await submitCurrent();
    await advanceTransition(NEXT_ENTRY_FAILURE_MS);
    await view.pressAndSettle(view.all("button").find((b) => b.textContent === "Try again")!);
    expect(view.all('[role="alert"]')).toHaveLength(0);
    await advanceTransition(NEXT_ENTRY_GRACE_MS);
    expect(skeletonVisible()).toBe(true);
    await advanceTransition(NEXT_ENTRY_FAILURE_MS);
    expect(view.one('[role="alert"]').textContent).toContain("Could not save.");
  });
});

describe("T-3b — a prefetch still pending since mount (async action transition open)", () => {
  it("still shows the skeleton at the grace, the failure card at the bound, and Retry recovers", async () => {
    h.actionAsTransition = true;
    // The first prefetch is withheld; it is released at the end so the open transition cannot
    // leak into other tests.
    const withheld = deferred<RequestNextEntryResult>();
    h.prefetchScript.set(1, [() => withheld.promise, async () => readyFor(1, E2)]);
    h.saveScript.push(async () => recordedFor("OD_0001"));
    mountRunner();
    await view.settle(); // the prefetch was issued at mount and is still pending

    await answerFully();
    await submitCurrent();
    expect(h.saves).toHaveLength(1); // the save starts at Next regardless

    await advanceTransition(NEXT_ENTRY_GRACE_MS);
    expect(skeletonVisible()).toBe(true);

    await advanceTransition(NEXT_ENTRY_FAILURE_MS - NEXT_ENTRY_GRACE_MS);
    expect(skeletonVisible()).toBe(false);
    expect(view.one('[role="alert"]').textContent).toContain("Could not save.");

    await view.pressAndSettle(view.all("button").find((b) => b.textContent === "Try again")!);
    expect(instructionVisible("OD_0002")).toBe(true);
    await view.settle(() => withheld.resolve({ status: "finished" }));
  });
});

describe("T-4 — each wait owns its timers", () => {
  it("lets a stale wait's timer fire into a newer entry without effect", async () => {
    const first = deferred<RequestNextEntryResult>();
    const second = deferred<RequestNextEntryResult>();
    h.prefetchScript.set(1, [() => first.promise]);
    h.prefetchScript.set(2, [() => second.promise]);
    h.saveScript.push(
      async () => recordedFor("OD_0001"),
      async () => recordedFor("OD_0002"),
    );
    mountRunner();
    await view.settle();

    await answerFully();
    await submitCurrent(); // wait 1 starts
    await advanceTransition(100);
    await view.settle(() => first.resolve(readyFor(1, E2))); // reveals entry 2 before its grace
    expect(instructionVisible("OD_0002")).toBe(true);

    await lapseGuard();
    await answerFully();
    await submitCurrent(); // wait 2 starts now
    // Wait 1's grace deadline has long passed; it must not have put wait 2 into the skeleton.
    expect(skeletonVisible()).toBe(false);
    await advanceTransition(NEXT_ENTRY_GRACE_MS);
    expect(skeletonVisible()).toBe(true);
  });

  it("cancels every timer on unmount", async () => {
    h.prefetchScript.set(1, [() => new Promise<RequestNextEntryResult>(() => {})]);
    h.saveScript.push(async () => recordedFor("OD_0001"));
    mountRunner();
    await view.settle();
    await answerFully();
    await submitCurrent();
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    await advanceTransition(NEXT_ENTRY_FAILURE_MS * 2);
    mountRunner(); // keep afterEach's unmount valid
  });
});

describe("T-5 — choosing never advances; only an explicit Next does", () => {
  it.each(["pointer", "keyboard"] as const)(
    "selects only (%s), saves nothing, and advances on Next",
    async (kind) => {
      h.prefetchScript.set(1, [async () => readyFor(1, E2)]);
      h.saveScript.push(async () => recordedFor("OD_0001"));
      mountRunner();
      await view.settle();

      const card = view.all(".sd-opts button")[0]!;
      if (kind === "keyboard") view.pressKeyboard(card);
      else await view.pressAndSettle(card);
      await view.settle();
      await advanceTransition(60_000);
      expect(h.saves).toHaveLength(0);
      expect(instructionVisible("OD_0001")).toBe(true);
      expect(view.one<HTMLButtonElement>('button[type="submit"]').disabled).toBe(false);

      await view.submitFormAndSettle(view.one("form"));
      expect(h.saves).toHaveLength(1);
      expect(instructionVisible("OD_0002")).toBe(true);
    },
  );

  it("says Finish on the last sentence", async () => {
    h.prefetchScript.set(1, [async () => ({ status: "finished" }) as RequestNextEntryResult]);
    view = mount(
      <ValidationSessionRunner
        locale="en"
        initial={{ batchId: BATCH_ID, entry: E1, position: 3, total: 3, completedCount: 2 }}
      />,
    );
    await view.settle();
    expect(view.one('button[type="submit"]').textContent).toBe("Finish");
  });
});

describe("T-6 — the position is announced after each reveal", () => {
  it("keeps one polite live region and updates it without moving focus", async () => {
    h.prefetchScript.set(1, [async () => readyFor(1, E2)]);
    h.saveScript.push(async () => recordedFor("OD_0001"));
    mountRunner();
    await view.settle();
    const region = view.one('[aria-live="polite"]');
    expect(region.getAttribute("aria-atomic")).toBe("true");
    expect(region.textContent).toBe("Sentence 1 of 3");

    const focusBefore = document.activeElement;
    await answerFully();
    await submitCurrent();
    expect(view.one('[aria-live="polite"]')).toBe(region);
    expect(region.textContent).toBe("Sentence 2 of 3");
    expect(document.activeElement).toBe(focusBefore);
  });
});

describe("T-7 — same-entry renders and parent updates change nothing", () => {
  it("neither restarts a timer, saves, prefetches, nor advances", async () => {
    h.prefetchScript.set(1, [async () => readyFor(1, E2)]);
    mountRunner();
    await view.settle();
    const prefetches = h.prefetchCalls.length;
    view.rerender(
      <ValidationSessionRunner
        locale="en"
        initial={{ batchId: BATCH_ID, entry: E1, position: 1, total: 3, completedCount: 0 }}
      />,
    );
    await advanceTransition(NEXT_ENTRY_FAILURE_MS);
    expect(h.prefetchCalls.length).toBe(prefetches);
    expect(h.saves).toHaveLength(0);
    expect(instructionVisible("OD_0001")).toBe(true);
  });
});

describe("T-8 — protection survives the reveal", () => {
  it("a double submit still enqueues exactly one response", async () => {
    h.prefetchScript.set(1, [async () => readyFor(1, E2)]);
    h.saveScript.push(async () => recordedFor("OD_0001"));
    mountRunner();
    await view.settle();

    await answerFully();
    await view.pressAndSettle(view.one(".sd-tgl"));
    const form = view.one("form");
    await act(async () => {
      form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
      form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(h.saves).toHaveLength(1);
  });
});

describe("T-9 — the final entry finishes in place", () => {
  it("transitions to the finished screen with no wait timer pending", async () => {
    h.prefetchScript.set(1, [async () => readyFor(1, E2)]);
    h.prefetchScript.set(2, [async () => FINISHED]);
    h.saveScript.push(
      async () => recordedFor("OD_0001"),
      async () => recordedFor("OD_0002"),
    );
    mountRunner();
    await view.settle();
    await answerFully();
    await submitCurrent();
    await lapseGuard();
    expect(view.all("svg.sd-route")).toHaveLength(0);
    await answerFully();
    await submitCurrent();
    await view.settle();
    expect(view.container.textContent).toContain("Thank you.");
    expect(skeletonVisible()).toBe(false);
    // The decorative route appears on the finished screen only, hidden from assistive technology.
    const route = view.one("svg.sd-route");
    expect(route.getAttribute("aria-hidden")).toBe("true");
    expect(route.getAttribute("focusable")).toBe("false");
    expect(route.querySelectorAll("a,button,[tabindex]")).toHaveLength(0);
  });
});
