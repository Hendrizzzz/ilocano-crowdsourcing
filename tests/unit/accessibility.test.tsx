import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { RatingCards } from "@/components/validation/rating-cards";

/**
 * Accessibility contracts, asserted against real rendered markup.
 *
 * `react-dom/server` is used deliberately: these assertions only need the produced HTML, not a
 * live DOM, so the unit project stays free of a browser-like runtime while still proving that
 * roles, labels, and `aria-*` wiring are actually emitted.
 */

describe("Button", () => {
  it("defaults to type=button so it cannot submit an enclosing form by accident", () => {
    const html = renderToStaticMarkup(<Button>Save</Button>);
    expect(html).toContain('type="button"');
  });

  it("exposes a disabled button as disabled to assistive technology", () => {
    const html = renderToStaticMarkup(<Button disabled>Not yet open</Button>);
    expect(html).toContain("disabled");
    expect(html).toContain('aria-disabled="true"');
  });

  it("gets the global focus-visible ring, so the focus state is not colour-only", () => {
    // The ring is one rule in the base layer, not a per-component utility, so every control gets it.
    const css = readFileSync(join(process.cwd(), "src/styles/globals.css"), "utf8");
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-focus\)/);
    expect(renderToStaticMarkup(<Button>Save</Button>)).toContain("<button");
  });
});

describe("Field", () => {
  function renderField(props: { description?: string; error?: string; id?: string }): string {
    return renderToStaticMarkup(
      <Field label="Corrected Ilocano" id="corrected" {...props}>
        {({ id, describedBy, invalid }) => (
          <textarea id={id} aria-describedby={describedBy} aria-invalid={invalid || undefined} />
        )}
      </Field>,
    );
  }

  it("associates the label with the control so the control has an accessible name", () => {
    const html = renderField({});
    expect(html).toContain('for="corrected"');
    expect(html).toContain('id="corrected"');
  });

  it("points aria-describedby at the description when one is present", () => {
    const html = renderField({ description: "Write it the way you would say it." });
    expect(html).toContain('id="corrected-description"');
    expect(html).toContain('aria-describedby="corrected-description"');
  });

  it("points aria-describedby at both the description and the error when both exist", () => {
    const html = renderField({ description: "Your version.", error: "This one is required." });
    expect(html).toContain('aria-describedby="corrected-description corrected-error"');
  });

  it("marks the control invalid and announces the message as an alert", () => {
    const html = renderField({ error: "This one is required." });
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("This one is required.");
  });

  it("leaves the control valid when there is no error", () => {
    const html = renderField({});
    expect(html).not.toContain('aria-invalid="true"');
  });
});

describe("RatingCards", () => {
  const options = [
    { value: "correct_natural", label: "Correct and natural" },
    { value: "correct_unnatural", label: "Correct but sounds unnatural" },
    { value: "incorrect", label: "Incorrect" },
    { value: "cannot_evaluate", label: "Cannot confidently evaluate" },
  ] as const;

  function renderGroup(value: (typeof options)[number]["value"] | null): string {
    return renderToStaticMarkup(
      <RatingCards
        legend="Rate this sentence"
        options={options}
        value={value}
        onChange={() => {}}
      />,
    );
  }

  it("exposes a labelled fieldset containing four real buttons", () => {
    const html = renderGroup(null);
    expect(html).toContain("<fieldset");
    expect(html).toContain("<legend");
    expect((html.match(/<button/g) ?? []).length).toBe(4);
    expect((html.match(/type="button"/g) ?? []).length).toBe(4);
  });

  it("marks exactly the selected card pressed", () => {
    const html = renderGroup("incorrect");
    expect((html.match(/aria-pressed="true"/g) ?? []).length).toBe(1);
    expect((html.match(/aria-pressed="false"/g) ?? []).length).toBe(3);
  });

  it("marks nothing pressed before a selection is made", () => {
    expect(renderGroup(null)).not.toContain('aria-pressed="true"');
  });

  it("keeps every card in the tab order, because they are plain buttons", () => {
    expect(renderGroup(null)).not.toContain("tabindex");
  });

  it("announces the question as the group's accessible name", () => {
    expect(renderGroup(null)).toContain("Rate this sentence");
  });
});
