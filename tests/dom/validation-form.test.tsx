import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ValidationForm } from "@/app/validate/[batchId]/validation-form";
import { EVALUATION_CHOICES, type ValidationResponseInput } from "@/schemas/validation";
import { mount, type Mounted } from "./support/dom-harness";

let view: Mounted;
let payloads: ValidationResponseInput[];

const ORIGINAL = "Original Ilocano sentence.";

function render(id = "D_1", extra: { isLast?: boolean } = {}) {
  return (
    <ValidationForm
      locale="en"
      datasetEntryId={id}
      onValidSubmit={(payload) => payloads.push(payload)}
      originalSentence={ORIGINAL}
      {...extra}
    />
  );
}
function cards() {
  return view.all(".sd-opts button") as HTMLButtonElement[];
}
function form() {
  return view.one<HTMLFormElement>("form");
}
function next() {
  return view.one<HTMLButtonElement>('button[type="submit"]');
}
function button(label: string) {
  return view.all("button").find((b) => b.textContent === label) as HTMLButtonElement | undefined;
}
async function choose(index: number) {
  await view.pressAndSettle(cards()[index]!);
}
async function pressNext() {
  await view.submitFormAndSettle(form());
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
/** Lets far more time pass than any timer in the form could need. */
async function longWait() {
  await act(async () => {
    vi.advanceTimersByTime(60_000);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  payloads = [];
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  view = mount(render());
});
afterEach(() => {
  view.unmount();
  vi.useRealTimers();
});

describe("two-step judgment form: choose, then an explicit Next", () => {
  it("renders four cards in the approved order, none selected, and a disabled Next", () => {
    expect(cards().map((c) => c.textContent)).toEqual(EVALUATION_CHOICES.map((c) => c.label));
    expect(cards().every((c) => c.getAttribute("aria-pressed") === "false")).toBe(true);
    expect(view.all("textarea")).toHaveLength(0);
    expect(next().textContent).toBe("Next");
    expect(next().disabled).toBe(true);
  });

  it("builds every card from the same structure, differing only in its tone", () => {
    const structural = cards().map((c) =>
      c.className.replace(/\b(ok|warn|bad|skip)\b/, "TONE").trim(),
    );
    expect(new Set(structural).size).toBe(1);
    expect(cards().every((c) => !/accent/.test(c.className))).toBe(true);
  });

  it.each([0, 3])(
    "selecting card %i only selects: nothing is saved however long it waits",
    async (index) => {
      await choose(index);
      await longWait();
      expect(payloads).toEqual([]);
      expect(cards()[index]!.getAttribute("aria-pressed")).toBe("true");
      expect(next().disabled).toBe(false);
    },
  );

  it("Enter or Space on a card (a click with no pointer) only selects too", async () => {
    view.pressKeyboard(cards()[0]!);
    await view.settle();
    await longWait();
    expect(payloads).toEqual([]);
    expect(cards()[0]!.getAttribute("aria-pressed")).toBe("true");
  });

  it("saves exactly the judgment when Next is pressed (can fire: nothing saved before)", async () => {
    await choose(0);
    expect(payloads).toEqual([]);
    await pressNext();
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });

  it("cannot_evaluate saves with no translation, and its boxes are hidden", async () => {
    await view.pressAndSettle(button("Add translation")!);
    await typeText("englishTranslation", "Go to the park.");
    await choose(3);
    expect(view.all('textarea[name="englishTranslation"]')).toHaveLength(0);
    await pressNext();
    expect(payloads).toEqual([{ evaluation: "cannot_evaluate" }]);
  });

  it("keeps Next disabled with no rating, and a direct submit saves nothing", async () => {
    expect(next().disabled).toBe(true);
    await pressNext();
    expect(payloads).toEqual([]);
  });

  it("saves once even if Next is pressed twice in the same task", async () => {
    await choose(0);
    await act(async () => {
      form().dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
      form().dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(payloads).toHaveLength(1);
  });

  it("says Finish on the last sentence and Next otherwise", () => {
    expect(next().textContent).toBe("Next");
    view.rerender(render("D_5", { isLast: true }));
    expect(next().textContent).toBe("Finish");
  });

  it("can be completed from the keyboard alone: select, then Next", async () => {
    view.pressKeyboard(cards()[0]!);
    await view.settle();
    expect(payloads).toEqual([]);
    await pressNext();
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });
});

describe("the selected rating is unmistakable", () => {
  it("sets aria-pressed, the check badge and has-sel on the group together", async () => {
    expect(view.one(".sd-opts").className).not.toContain("has-sel");
    expect(cards().every((c) => c.querySelector(".sd-chk") !== null)).toBe(true);
    await choose(2);
    expect(view.one(".sd-opts").className).toContain("has-sel");
    expect(cards()[2]!.getAttribute("aria-pressed")).toBe("true");
    expect(cards()[2]!.className).toMatch(/\bon\b/);
    expect(cards().filter((c) => /\bon\b/.test(c.className))).toHaveLength(1);
    // The badge is decorative and sits before the label.
    const badge = cards()[2]!.querySelector(".sd-chk")!;
    expect(badge.getAttribute("aria-hidden")).toBe("true");
    expect(badge.nextElementSibling?.textContent).toBe("Incorrect");
  });

  it("gives the quiet cannot-evaluate option the same treatment", async () => {
    await choose(3);
    expect(cards()[3]!.getAttribute("aria-pressed")).toBe("true");
    expect(cards()[3]!.className).toMatch(/skip on/);
    expect(view.one(".sd-opts").className).toContain("has-sel");
  });

  it("opens the correction field inside a reveal wrapper", async () => {
    await choose(2);
    const field = view.one(".sd-fld");
    expect(field.closest(".sd-rv .sd-rvi")).not.toBeNull();
  });
});

describe("tapping the selected rating unselects it", () => {
  it("toggles aria-pressed, has-sel and Next, and tapping again selects", async () => {
    await choose(0);
    expect(next().disabled).toBe(false);
    await choose(0);
    expect(cards()[0]!.getAttribute("aria-pressed")).toBe("false");
    expect(view.one(".sd-opts").className).not.toContain("has-sel");
    expect(next().disabled).toBe(true);
    await pressNext();
    expect(payloads).toEqual([]);
    await choose(0);
    expect(cards()[0]!.getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps a typed correction draft hidden and restores it, still bound by the must-differ rule", async () => {
    await choose(2);
    await typeText("correctedInstruction", "Mapan idiay parke.");
    await choose(2); // unselect
    expect(view.all("textarea")).toHaveLength(0);
    expect(next().disabled).toBe(true);
    await choose(1); // a correction rating again
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe("Mapan idiay parke.");
    expect(next().disabled).toBe(false);
  });

  it("restores an unedited draft as still disabled (it equals the original)", async () => {
    await choose(2);
    await choose(2);
    await choose(2);
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe(ORIGINAL);
    expect(next().disabled).toBe(true);
  });

  it("can unselect cannot-evaluate too", async () => {
    await choose(3);
    await choose(3);
    expect(cards()[3]!.getAttribute("aria-pressed")).toBe("false");
    expect(next().disabled).toBe(true);
  });
});

describe("the correction rule", () => {
  it.each([1, 2])(
    "prefills the original and keeps Next disabled until edited (card %i)",
    async (index) => {
      await choose(index);
      expect(payloads).toEqual([]);
      expect(view.one<HTMLTextAreaElement>("textarea").value).toBe(ORIGINAL);
      expect(next().disabled).toBe(true);
      expect(view.one('[role="status"]').textContent).toBe("Edit the sentence to continue.");
      // Whitespace around the original is not an edit; neither is an empty box.
      await typeText("correctedInstruction", `  ${ORIGINAL}  `);
      expect(next().disabled).toBe(true);
      await typeText("correctedInstruction", "   ");
      expect(next().disabled).toBe(true);
      expect(view.one('[role="status"]').textContent).toBe("Edit the sentence to continue.");
      await typeText("correctedInstruction", "Mapan idiay parke.");
      expect(next().disabled).toBe(false);
      await pressNext();
      expect(payloads).toEqual([
        {
          evaluation: EVALUATION_CHOICES[index]!.value,
          correctedInstruction: "Mapan idiay parke.",
        },
      ]);
    },
  );

  it.each([
    ["a doubled internal space", "Original  Ilocano sentence."],
    ["a tab", "Original\tIlocano sentence."],
    ["a newline", "Original\nIlocano sentence."],
    ["leading and trailing whitespace", "\n  Original Ilocano sentence.\t "],
  ])("does not count %s as an edit, because the server flattens it back", async (_label, value) => {
    await choose(2);
    await typeText("correctedInstruction", value);
    expect(next().disabled).toBe(true);
    await pressNext();
    expect(payloads).toEqual([]);
  });

  it("still counts a real word change that also has odd spacing", async () => {
    await choose(2);
    await typeText("correctedInstruction", "Original  Ilocano   phrase.");
    expect(next().disabled).toBe(false);
  });

  it("compares exactly: a case change counts as an edit", async () => {
    await choose(2);
    await typeText("correctedInstruction", ORIGINAL.toUpperCase());
    expect(next().disabled).toBe(false);
  });

  it("refuses to submit the unedited original even when the form is submitted directly", async () => {
    await choose(2);
    await pressNext();
    expect(payloads).toEqual([]);
  });

  it("respects the rule on the keyboard path too", async () => {
    view.pressKeyboard(cards()[1]!);
    await view.settle();
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe(ORIGINAL);
    expect(next().disabled).toBe(true);
    await typeText("correctedInstruction", "Mapan idiay parke.");
    expect(next().disabled).toBe(false);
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
    await pressNext();
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });

  it("keeps the correction when switching between the two ratings that need one", async () => {
    await choose(1);
    await typeText("correctedInstruction", "Mapan idiay parke.");
    await choose(2);
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe("Mapan idiay parke.");
    await choose(0);
    await choose(2);
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe(ORIGINAL);
  });
});

describe("optional translations", () => {
  it("opens both boxes and moves focus into the English box, keeping it in view", async () => {
    await view.pressAndSettle(button("Add translation")!);
    const english = view.one<HTMLTextAreaElement>('textarea[name="englishTranslation"]');
    expect(document.activeElement).toBe(english);
    expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    expect(english.getAttribute("enterkeyhint")).toBe("next");
    expect(english.getAttribute("autocapitalize")).toBe("sentences");
    const filipino = view.one<HTMLTextAreaElement>('textarea[name="filipinoTranslation"]');
    expect(filipino.getAttribute("enterkeyhint")).toBe("done");
    expect(filipino.getAttribute("spellcheck")).toBe("false");
  });

  it("moves focus nowhere else: choosing a rating leaves focus alone", async () => {
    const before = document.activeElement;
    await choose(0);
    expect(document.activeElement).toBe(before);
  });

  it.each([
    { fields: { englishTranslation: "Go to the park." } },
    { fields: { filipinoTranslation: "Pumunta sa parke." } },
    {
      fields: { englishTranslation: "Go to the park.", filipinoTranslation: "Pumunta sa parke." },
    },
  ])("saves exactly the filled boxes ($fields)", async ({ fields }) => {
    await view.pressAndSettle(button("Add translation")!);
    await choose(0);
    for (const [name, value] of Object.entries(fields)) await typeText(name, value);
    await pressNext();
    expect(payloads).toEqual([{ evaluation: "correct_natural", ...fields }]);
  });

  it("saves the judgment alone when both boxes are blank (the skip outcome)", async () => {
    await view.pressAndSettle(button("Add translation")!);
    await choose(0);
    await pressNext();
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });

  it("treats a whitespace-only box as not chosen", async () => {
    await view.pressAndSettle(button("Add translation")!);
    await choose(0);
    await typeText("englishTranslation", "   ");
    await typeText("filipinoTranslation", "Pumunta sa parke.");
    await pressNext();
    expect(payloads).toEqual([
      { evaluation: "correct_natural", filipinoTranslation: "Pumunta sa parke." },
    ]);
  });

  it("carries a correction and a translation together", async () => {
    await choose(2);
    await typeText("correctedInstruction", "Mapan idiay parke.");
    await view.pressAndSettle(button("Add translation")!);
    await typeText("englishTranslation", "Go to the park.");
    await pressNext();
    expect(payloads).toEqual([
      {
        evaluation: "incorrect",
        correctedInstruction: "Mapan idiay parke.",
        englishTranslation: "Go to the park.",
      },
    ]);
  });
});

describe("Add translation is a toggle", () => {
  function toggle() {
    return button("Add translation")!;
  }
  async function escape(target: Element) {
    view.dispatch(target, new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await view.settle();
  }

  it("stays visible while the boxes are open, with aria-expanded following it", async () => {
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    await view.pressAndSettle(toggle());
    expect(view.all("textarea")).toHaveLength(2);
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
  });

  it("closes the boxes when pressed again while both are blank, focus staying on the link", async () => {
    await view.pressAndSettle(toggle());
    toggle().focus();
    await view.pressAndSettle(toggle());
    expect(view.all("textarea")).toHaveLength(0);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle());
    await choose(0);
    await pressNext();
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });

  it("does nothing destructive when either box has text", async () => {
    await view.pressAndSettle(toggle());
    await typeText("filipinoTranslation", "Pumunta sa parke.");
    await view.pressAndSettle(toggle());
    expect(view.all("textarea")).toHaveLength(2);
    expect(view.one<HTMLTextAreaElement>('textarea[name="filipinoTranslation"]').value).toBe(
      "Pumunta sa parke.",
    );
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
  });

  it("closes on Escape inside a blank box and returns focus to the link", async () => {
    await view.pressAndSettle(toggle());
    await escape(view.one('textarea[name="englishTranslation"]'));
    expect(view.all("textarea")).toHaveLength(0);
    expect(document.activeElement).toBe(toggle());
  });

  it("keeps the boxes on Escape when one has text, and never sends a blank box", async () => {
    await view.pressAndSettle(toggle());
    await typeText("englishTranslation", "Go to the park.");
    await escape(view.one('textarea[name="englishTranslation"]'));
    expect(view.all("textarea")).toHaveLength(2);
    await choose(0);
    await pressNext();
    expect(payloads).toEqual([
      { evaluation: "correct_natural", englishTranslation: "Go to the park." },
    ]);
  });
});

describe("a new entry starts empty", () => {
  it("resets rating, correction and boxes, and releases the single-flight latch", async () => {
    await choose(2);
    await typeText("correctedInstruction", "Mapan idiay parke.");
    view.rerender(render("D_2"));
    expect(cards().every((c) => c.getAttribute("aria-pressed") === "false")).toBe(true);
    expect(view.all("textarea")).toHaveLength(0);
    expect(next().disabled).toBe(true);
    await choose(0);
    await pressNext();
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });

  it("keeps typed work on a same-entry parent update", async () => {
    await choose(2);
    await typeText("correctedInstruction", "Mapan idiay parke.");
    view.rerender(render());
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe("Mapan idiay parke.");
    expect(view.one("textarea").getAttribute("lang")).toBe("ilo");
  });
});

describe("failed and retrying saves", () => {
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
    await pressNext();
    expect(payloads).toHaveLength(1);
  });
});
