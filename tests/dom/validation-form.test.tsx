import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ValidationForm } from "@/app/validate/[batchId]/validation-form";
import { EVALUATION_CHOICES, type ValidationResponseInput } from "@/schemas/validation";
import { mount, type Mounted } from "./support/dom-harness";
let view: Mounted;
let payloads: ValidationResponseInput[];
function render(id = "D_1") {
  return (
    <ValidationForm
      locale="en"
      datasetEntryId={id}
      onValidSubmit={(payload) => payloads.push(payload)}
    />
  );
}
function radios() {
  return view.all('button[role="radio"]') as HTMLButtonElement[];
}
function form() {
  return view.one<HTMLFormElement>("form");
}
async function submitResponse() {
  await view.submitFormAndSettle(form());
  if (view.all("[data-translation-step]").length)
    await view.pressAndSettle(
      view.all("button").find((button) => button.textContent === "Skip translation")!,
    );
}
async function choose(index: number) {
  await view.pressAndSettle(radios()[index]!);
}
async function typeCorrection(value: string) {
  await typeText("correctedInstruction", value);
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
beforeEach(() => {
  payloads = [];
  view = mount(render());
});
afterEach(() => view.unmount());
describe("label-only judgment form", () => {
  it("renders four equally styled labels with no descriptions or preselection", () => {
    expect(radios().map((r) => r.textContent)).toEqual(EVALUATION_CHOICES.map((c) => c.label));
    expect(new Set(radios().map((r) => r.className)).size).toBe(1);
    expect(radios().every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
    expect(view.all("textarea,input")).toHaveLength(0);
  });
  it("preserves arrow/Home/End navigation without selecting an answer", () => {
    const first = radios()[0]!;
    first.focus();
    view.dispatch(first, new window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(document.activeElement).toBe(radios()[1]);
    view.dispatch(radios()[1]!, new window.KeyboardEvent("keydown", { key: "End", bubbles: true }));
    expect(document.activeElement).toBe(radios()[3]);
    view.dispatch(
      radios()[3]!,
      new window.KeyboardEvent("keydown", { key: "Home", bubbles: true }),
    );
    expect(document.activeElement).toBe(radios()[0]);
    expect(radios().every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
  });
  it.each(EVALUATION_CHOICES.map((choice, index) => ({ ...choice, index })))(
    "submits only judgment and any required correction for $value",
    async ({ value, index }) => {
      await choose(index);
      const correction = value === "incorrect" || value === "correct_unnatural";
      if (correction) await typeCorrection("Mapan idiay parke.");
      expect(view.all('[role="radiogroup"]')).toHaveLength(1);
      expect(view.all("textarea")).toHaveLength(correction ? 1 : 0);
      await submitResponse();
      expect(payloads).toEqual([
        correction
          ? { evaluation: value, correctedInstruction: "Mapan idiay parke." }
          : { evaluation: value },
      ]);
    },
  );
  it("refuses missing evaluation or correction and attaches visible errors", async () => {
    await submitResponse();
    expect(payloads).toEqual([]);
    expect(view.one('[role="alert"]').textContent).toContain("choose an evaluation");
    await choose(2);
    await submitResponse();
    expect(payloads).toEqual([]);
    expect(view.one("textarea").getAttribute("aria-invalid")).toBe("true");
    await typeCorrection("Mapan idiay parke.");
    expect(view.one("textarea").getAttribute("aria-invalid")).not.toBe("true");
  });
  it("drops stale correction when the participant changes their judgment", async () => {
    await choose(2);
    await typeCorrection("Mapan idiay parke.");
    await choose(0);
    expect(view.all("textarea")).toHaveLength(0);
    await submitResponse();
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });
  it("hands up one payload for two same-task skips", async () => {
    await choose(0);
    await view.submitFormAndSettle(form());
    const skip = view.all("button").find((button) => button.textContent === "Skip translation")!;
    await act(async () => {
      skip.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
      skip.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(payloads).toHaveLength(1);
  });
  it("resets evaluation, correction, errors and submittable payload for a new entry", async () => {
    await choose(2);
    await typeCorrection("Mapan idiay parke.");
    view.rerender(render("D_2"));
    expect(radios().every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
    expect(view.all("textarea,[role='alert']")).toHaveLength(0);
    await submitResponse();
    expect(payloads).toEqual([]);
  });
  it("releases the single-flight latch for the next entry after a submitted entry", async () => {
    await choose(0);
    await submitResponse();
    expect(payloads).toHaveLength(1);
    view.rerender(render("D_2"));
    await choose(3);
    await submitResponse();
    expect(payloads).toEqual([
      { evaluation: "correct_natural" },
      { evaluation: "cannot_evaluate" },
    ]);
  });
  it("keeps typed work on a same-entry parent update", async () => {
    await choose(2);
    await typeCorrection("Mapan idiay parke.");
    view.rerender(render());
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe("Mapan idiay parke.");
    expect(view.one("textarea").getAttribute("lang")).toBe("ilo");
    await submitResponse();
    expect(payloads).toHaveLength(1);
  });
  it.each([
    { index: 0, fields: { englishTranslation: "Go to the park." } },
    { index: 1, fields: { filipinoTranslation: "Pumunta sa parke." } },
    {
      index: 2,
      fields: { englishTranslation: "Go to the park.", filipinoTranslation: "Pumunta sa parke." },
    },
  ])("saves exactly the chosen translation fields ($index)", async ({ index, fields }) => {
    await choose(0);
    await view.submitFormAndSettle(form());
    expect(payloads).toEqual([]);
    expect(radios().map((r) => r.textContent)).toEqual(["English", "Filipino", "Both"]);
    expect(radios().every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
    expect(document.activeElement?.textContent).toBe("Would you like to translate this sentence?");
    await choose(index);
    for (const [name, value] of Object.entries(fields)) await typeText(name, value);
    await view.submitFormAndSettle(form());
    expect(payloads).toEqual([{ evaluation: "correct_natural", ...fields }]);
  });
  it("refuses an empty chosen translation, then skips in one click without saving a draft", async () => {
    await choose(0);
    await view.submitFormAndSettle(form());
    await choose(2);
    await typeText("englishTranslation", "Draft English");
    await view.submitFormAndSettle(form());
    expect(payloads).toEqual([]);
    expect(view.one('textarea[name="filipinoTranslation"]').getAttribute("aria-invalid")).toBe(
      "true",
    );
    await view.pressAndSettle(
      view.all("button").find((b) => b.textContent === "Skip translation")!,
    );
    expect(payloads).toEqual([{ evaluation: "correct_natural" }]);
  });
  it("uses the correction as the translation basis and clears drafts after changing it", async () => {
    await choose(2);
    await typeCorrection("Mapan idiay parke.");
    await view.submitFormAndSettle(form());
    expect(view.one('[lang="ilo"]').textContent).toBe("Mapan idiay parke.");
    await choose(0);
    await typeText("englishTranslation", "Old correction translation");
    await view.pressAndSettle(
      view.all("button").find((b) => b.textContent === "Back to judgment")!,
    );
    await typeCorrection("Mapan idiay merkado.");
    await view.submitFormAndSettle(form());
    expect(view.one('[lang="ilo"]').textContent).toBe("Mapan idiay merkado.");
    expect(view.all("textarea")).toHaveLength(0);
    await choose(0);
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe("");
  });
  it("discards translation drafts when progressing to a different entry", async () => {
    await choose(0);
    await view.submitFormAndSettle(form());
    await choose(0);
    await typeText("englishTranslation", "Old entry translation");
    view.rerender(render("D_2"));
    expect(view.all("[data-translation-step]")).toHaveLength(0);
    await choose(0);
    await view.submitFormAndSettle(form());
    expect(view.all("textarea")).toHaveLength(0);
    await choose(0);
    expect(view.one<HTMLTextAreaElement>("textarea").value).toBe("");
  });
});
