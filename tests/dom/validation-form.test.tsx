import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUICK_RATING_DELAY_MS, ValidationForm } from "@/app/validate/[batchId]/validation-form";
import { ENTRY_INPUT_GUARD_MS } from "@/lib/validation/entry-advance";
import { EVALUATION_CHOICES, type ValidationResponseInput } from "@/schemas/validation";
import { mount, type Mounted } from "./support/dom-harness";

let view: Mounted;
let payloads: ValidationResponseInput[];

const ORIGINAL = "Original Ilocano sentence.";

function render(id = "D_1") {
  return (
    <ValidationForm
      locale="en"
      datasetEntryId={id}
      onValidSubmit={(payload) => payloads.push(payload)}
      originalSentence={ORIGINAL}
    />
  );
}
function cards() {
  return view.all(".sd-opts button") as HTMLButtonElement[];
}
function form() {
  return view.one<HTMLFormElement>("form");
}
function button(label: string) {
  return view.all("button").find((b) => b.textContent === label) as HTMLButtonElement | undefined;
}
async function choose(index: number) {
  await view.pressAndSettle(cards()[index]!);
}
async function typeText(name: string, value: string) {
  const field = view.one<HTMLTextAreaElement>(`textarea[name="${name}"]`);
  Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!.call(
    field,
    value,
  );
  view.dispatch(field, new window.Event("input", { bubbles: true }));
  await view.settle();
}
/** Lets a quick rating's short delay elapse. */
async function waitQuick() {
  await act(async () => {
    vi.advanceTimersByTime(QUICK_RATING_DELAY_MS + 10);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  payloads = [];
  view = mount(render());
});
afterEach(() => {
  view.unmount();
  vi.useRealTimers();
});

describe("night judgment form", () => {
  it("renders four cards in the approved order with no preselection", () => {
    expect(cards().map((c) => c.textContent)).toEqual(EVALUATION_CHOICES.map((c) => c.label));
    expect(cards().every((c) => c.getAttribute("aria-pressed") === "false")).toBe(true);
    expect(view.all("textarea")).toHaveLength(0);
  });

  it("builds every card from the same structure, differing only in its tone", () => {
    const structural = cards().map((c) =>
      c.className.replace(/\b(ok|warn|bad|skip)\b/, "TONE").trim(),
    );
    expect(new Set(structural).size).toBe(1);
    // The accent is not reachable from a rating card.
    expect(cards().every((c) => !/accent/.test(c.className))).toBe(true);
  });

  it("saves a quick rating by itself after its delay, with no translation", async () => {
    await choose(0);
    expect(payloads).toEqual([]);
    expect(cards()[0]!.getAttribute("aria-pressed")).toBe("true");
    await waitQuick();
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });

  it("saves cannot_evaluate the same way, never carrying a translation", async () => {
    await choose(3);
    await waitQuick();
    expect(payloads).toEqual([{ evaluation: "cannot_evaluate" }]);
  });

  it("lets a participant change their mind inside the delay", async () => {
    await choose(0);
    await choose(3);
    await waitQuick();
    expect(payloads).toEqual([{ evaluation: "cannot_evaluate" }]);
  });

  it.each([1, 2])(
    "prefills the original and keeps Next disabled until edited (card %i)",
    async (index) => {
      await choose(index);
      await waitQuick();
      expect(payloads).toEqual([]);
      expect(view.one<HTMLTextAreaElement>("textarea").value).toBe(ORIGINAL);
      const next = button("Next")!;
      expect(next.disabled).toBe(true);
      expect(view.one('[role="status"]').textContent).toBe("Edit the sentence to continue.");
      // Whitespace around the original is not an edit; neither is an empty box.
      await typeText("correctedInstruction", `  ${ORIGINAL}  `);
      expect(button("Next")!.disabled).toBe(true);
      await typeText("correctedInstruction", "   ");
      expect(button("Next")!.disabled).toBe(true);
      expect(view.one('[role="status"]').textContent).toBe("Edit the sentence to continue.");
      await typeText("correctedInstruction", "Mapan idiay parke.");
      expect(button("Next")!.disabled).toBe(false);
      await view.submitFormAndSettle(form());
      expect(payloads).toEqual([
        {
          evaluation: EVALUATION_CHOICES[index]!.value,
          correctedInstruction: "Mapan idiay parke.",
        },
      ]);
    },
  );

  it("compares exactly: a case change counts as an edit", async () => {
    await choose(2);
    await typeText("correctedInstruction", ORIGINAL.toUpperCase());
    expect(button("Next")!.disabled).toBe(false);
  });

  it("refuses to submit the unedited original even when the form is submitted directly", async () => {
    await choose(2);
    await view.submitFormAndSettle(form());
    expect(payloads).toEqual([]);
  });

  it("respects the rule on the keyboard path too", async () => {
    view.pressKeyboard(cards()[1]!);
    await view.settle();
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe(ORIGINAL);
    expect(button("Next")!.disabled).toBe(true);
    await typeText("correctedInstruction", "Mapan idiay parke.");
    expect(button("Next")!.disabled).toBe(false);
  });

  it("does not move focus into the prefilled box", async () => {
    await choose(2);
    expect(document.activeElement).not.toBe(view.one("textarea"));
  });

  it("drops a stale correction when the participant changes their rating", async () => {
    await choose(2);
    await typeText("correctedInstruction", "Mapan idiay parke.");
    await choose(0);
    expect(view.all("textarea")).toHaveLength(0);
    await waitQuick();
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });

  it("keeps the correction when switching between the two ratings that need one", async () => {
    await choose(1);
    await typeText("correctedInstruction", "Mapan idiay parke.");
    await choose(2);
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe("Mapan idiay parke.");
    // Leaving for a rating with no correction and coming back prefills the original again.
    await choose(0);
    await choose(2);
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe(ORIGINAL);
  });

  it("opens translation boxes and holds the quick save until Next", async () => {
    await view.pressAndSettle(button("Add translation")!);
    expect(view.all("textarea")).toHaveLength(2);
    await choose(0);
    await waitQuick();
    expect(payloads).toEqual([]);
    await view.submitFormAndSettle(form());
    // Neither box filled: the existing "skip translation" outcome, judgment only.
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });

  it.each([
    { fields: { englishTranslation: "Go to the park." } },
    { fields: { filipinoTranslation: "Pumunta sa parke." } },
    {
      fields: { englishTranslation: "Go to the park.", filipinoTranslation: "Pumunta sa parke." },
    },
  ])("saves exactly the filled translation boxes ($fields)", async ({ fields }) => {
    await view.pressAndSettle(button("Add translation")!);
    await choose(0);
    for (const [name, value] of Object.entries(fields)) await typeText(name, value);
    await view.submitFormAndSettle(form());
    expect(payloads).toEqual([{ evaluation: "correct_natural", ...fields }]);
  });

  it("treats a whitespace-only translation box as not chosen", async () => {
    await view.pressAndSettle(button("Add translation")!);
    await choose(0);
    await typeText("englishTranslation", "   ");
    await typeText("filipinoTranslation", "Pumunta sa parke.");
    await view.submitFormAndSettle(form());
    expect(payloads).toEqual([
      { evaluation: "correct_natural", filipinoTranslation: "Pumunta sa parke." },
    ]);
  });

  it("carries a correction and a translation together", async () => {
    await choose(2);
    await typeText("correctedInstruction", "Mapan idiay parke.");
    await view.pressAndSettle(button("Add translation")!);
    await typeText("englishTranslation", "Go to the park.");
    await view.submitFormAndSettle(form());
    expect(payloads).toEqual([
      {
        evaluation: "incorrect",
        correctedInstruction: "Mapan idiay parke.",
        englishTranslation: "Go to the park.",
      },
    ]);
  });

  it("never sends a translation for cannot_evaluate, even if boxes were filled", async () => {
    await view.pressAndSettle(button("Add translation")!);
    await typeText("englishTranslation", "Go to the park.");
    await choose(3);
    expect(view.all('textarea[name="englishTranslation"]')).toHaveLength(0);
    await view.submitFormAndSettle(form());
    expect(payloads).toEqual([{ evaluation: "cannot_evaluate" }]);
  });

  it("refuses a submit with no rating and shows an alert", async () => {
    await view.submitFormAndSettle(form());
    expect(payloads).toEqual([]);
    expect(view.one('[role="alert"]').textContent).toContain("choose an evaluation");
  });

  it("hands up one payload however many times the same entry is triggered", async () => {
    await view.pressAndSettle(button("Add translation")!);
    await choose(0);
    await act(async () => {
      form().dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
      form().dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(payloads).toHaveLength(1);
  });

  it("resets rating, correction and boxes for a new entry, and releases the latch", async () => {
    await choose(2);
    await typeText("correctedInstruction", "Mapan idiay parke.");
    view.rerender(render("D_2"));
    expect(cards().every((c) => c.getAttribute("aria-pressed") === "false")).toBe(true);
    expect(view.all("textarea")).toHaveLength(0);
    await choose(0);
    await waitQuick();
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });

  it("keeps typed work on a same-entry parent update", async () => {
    await choose(2);
    await typeText("correctedInstruction", "Mapan idiay parke.");
    view.rerender(render());
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe("Mapan idiay parke.");
    expect(view.one("textarea").getAttribute("lang")).toBe("ilo");
  });

  it("does not save a pending quick rating after the entry changes", async () => {
    await choose(0);
    view.rerender(render("D_2"));
    await waitQuick();
    expect(payloads).toEqual([]);
  });

  it("shows a failed save inline with a retry and a way back, answers kept", async () => {
    const onRetry = vi.fn();
    const onBack = vi.fn();
    view.rerender(
      <ValidationForm
        locale="en"
        datasetEntryId="D_1"
        onValidSubmit={() => {}}
        saveNotice={{ kind: "failed", message: "Kept.", onRetry, onBack }}
      />,
    );
    expect(view.one('[role="alert"]').textContent).toContain("Could not save.");
    await view.pressAndSettle(button("Try again")!);
    await view.pressAndSettle(button("Back to that sentence")!);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("announces a retrying save without blocking the form", async () => {
    view.rerender(
      <ValidationForm
        locale="en"
        datasetEntryId="D_1"
        onValidSubmit={(p) => payloads.push(p)}
        saveNotice={{ kind: "retrying" }}
      />,
    );
    expect(view.one('[role="status"]').textContent).toContain("Retrying");
    await choose(0);
    await waitQuick();
    expect(payloads).toHaveLength(1);
  });
});

/** A mouse click carrying an explicit event timestamp, like a tap the browser stamped itself. */
function clickAt(target: Element, timeStamp: number) {
  const event = new window.MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
  Object.defineProperty(event, "timeStamp", { value: timeStamp });
  view.dispatch(target, event);
}

describe("the invisible input guard", () => {
  function guarded() {
    view.rerender(
      <ValidationForm
        locale="en"
        datasetEntryId="D_1"
        onValidSubmit={(payload) => payloads.push(payload)}
        inputGuard
      />,
    );
  }

  it("ignores everything before the entry has been painted", async () => {
    guarded();
    // No animation frame has run yet, so nothing is painted: even a late stamp is swallowed.
    clickAt(cards()[0]!, performance.now() + 10_000);
    await view.settle();
    expect(cards().every((c) => c.getAttribute("aria-pressed") === "false")).toBe(true);
  });

  it("swallows a tap stamped inside the window, accepts one after it, and shows no cue", async () => {
    guarded();
    await act(async () => {
      vi.advanceTimersByTime(50); // two frames
    });
    const painted = performance.now();
    clickAt(cards()[0]!, painted - 5); // aimed at the previous screen
    clickAt(cards()[0]!, painted + 100);
    await view.settle();
    expect(cards()[0]!.getAttribute("aria-pressed")).toBe("false");
    // Invisible: no disabled state and no aria-disabled on any card.
    for (const card of cards()) {
      expect(card.disabled).toBe(false);
      expect(card.hasAttribute("aria-disabled")).toBe(false);
    }
    // (The exact boundary is pinned in entry-advance.test.ts; the frame clock here is coarse.)
    clickAt(cards()[0]!, painted + ENTRY_INPUT_GUARD_MS + 100);
    await view.settle();
    expect(cards()[0]!.getAttribute("aria-pressed")).toBe("true");
  });

  it("measures the event's own stamp, so a late-delivered genuine tap still counts", async () => {
    guarded();
    await act(async () => {
      vi.advanceTimersByTime(50);
    });
    const painted = performance.now();
    // The phone was busy for two seconds before delivering a tap that happened at +600 ms.
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    clickAt(cards()[1]!, painted + 600);
    await view.settle();
    expect(cards()[1]!.getAttribute("aria-pressed")).toBe("true");
  });

  it("applies no guard at all when the runner did not ask for one", async () => {
    await choose(0);
    expect(cards()[0]!.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("keyboard and assistive-technology activation (WCAG 3.2.2)", () => {
  it("selects without saving and shows a visible Next, which saves", async () => {
    view.pressKeyboard(cards()[0]!);
    await view.settle();
    await waitQuick();
    await waitQuick();
    expect(payloads).toEqual([]);
    expect(cards()[0]!.getAttribute("aria-pressed")).toBe("true");
    expect(button("Next")).toBeTruthy();
    await view.submitFormAndSettle(form());
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });

  it("returns to auto-advance when the same entry is then chosen with a pointer", async () => {
    view.pressKeyboard(cards()[0]!);
    await choose(3);
    await waitQuick();
    expect(payloads).toEqual([{ evaluation: "cannot_evaluate" }]);
  });
});
