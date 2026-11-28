import { afterEach, describe, expect, it, vi } from "vitest";

import { ValidationPageShell } from "@/components/validation/validation-page-shell";
import { StartBatch } from "@/app/validate/start-batch";
import { ValidationSkeleton } from "@/components/validation/validation-skeleton";
import { translatorFor } from "@/lib/i18n/copy";

import { mount, type Mounted } from "./support/dom-harness";

/**
 * The validation skeleton family — driven for real.
 *
 *   K-1  the skeleton carries layout blocks and zero text
 *   K-2  visual blocks are hidden from assistive technology; the container reports busy
 *   K-3  no animation classes exist to violate reduced motion
 *   K-4  no fake research content: no sentence, no place name, no Ilocano-like word
 *   K-5  the session loading boundary renders the skeleton inside the route shell
 *   K-6  the start working phase is the preparing status, not the skeleton
 *   K-7  a failed start replaces any loading presentation with the error state
 *   K-8  the finished card's pending Continue stays an in-button label, not a skeleton
 *
 * WHAT THIS DOES NOT PROVE
 * `happy-dom` performs no navigation, so "Answer another batch → skeleton while
 * pending" is proven as its two observable halves (the card never renders a
 * skeleton itself; the route boundary renders one while the server resolves),
 * not as an observed navigation. No test here opens a real browser.
 */

const t = translatorFor("en");

const h = vi.hoisted(() => ({
  pushes: [] as string[],
  starts: [] as unknown[],
  startResult: null as unknown,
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

vi.mock("@/lib/validation/start-validation-actions", () => ({
  requestStartValidationAction: vi.fn(async (raw: unknown) => {
    h.starts.push(raw);
    return h.startResult as never;
  }),
}));

vi.mock("@/lib/validators/browser-identity", () => ({
  readStoredValidatorId: vi.fn(() => "validator-attempt"),
  writeStoredValidatorId: vi.fn(() => {}),
  clearStoredValidatorId: vi.fn(() => {}),
}));

/**
 * `StartBatch` now renders the session runner in place on the happy path, and
 * the real runner pulls server-action modules (`server-only`) that happy-dom
 * cannot import. This file owns the SKELETON states, not the handoff — so the
 * runner is stubbed to a marker, exactly as `start-batch.test.tsx` does for
 * the handoff it owns.
 */
vi.mock("@/app/validate/[batchId]/validation-session", () => ({
  ValidationSessionRunner: () => <div data-runner="session" />,
}));

let view: Mounted | null = null;

function mountSkeleton(): Mounted {
  const mounted = mount(<ValidationSkeleton />);
  view = mounted;
  return mounted;
}

afterEach(() => {
  view?.unmount();
  view = null;
  vi.clearAllMocks();
});

describe("K-1 — the skeleton carries layout blocks and zero text", () => {
  it("renders block placeholders with no text content at all", () => {
    const skeleton = mountSkeleton();

    // Sentence lines, rating-card blocks and a button block, all neutral shapes.
    expect(skeleton.all('[data-skeleton="validation"]').length).toBe(1);
    expect(skeleton.all("span").length).toBeGreaterThan(5);
    // Zero text: nothing here can be mistaken for a sentence under evaluation.
    expect((skeleton.container.textContent ?? "").trim()).toBe("");
  });
});

describe("K-2 — assistive technology meets meaning, not blocks", () => {
  it("hides the visual pieces and reports the container as busy", () => {
    const skeleton = mountSkeleton();

    const container = skeleton.one('[data-skeleton="validation"]');
    expect(container.getAttribute("aria-busy")).toBe("true");
    expect(container.getAttribute("role")).toBe("status");
    expect(container.getAttribute("aria-label")).toBeTruthy();
    // The purely visual pieces expose nothing to assistive technology: the
    // inner presentation wrapper (not the busy container itself, where the
    // two would contradict) is hidden.
    const visual = container.querySelector("[aria-hidden]");
    expect(visual?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("K-3 — the pulse is plain CSS, switched off under reduced motion", () => {
  it("uses no utility animation classes (the pulse lives in night.css and design-system.test.ts pins its reduced-motion rule)", () => {
    const skeleton = mountSkeleton();

    const animated = skeleton
      .all("[class]")
      .filter((element) => /(^|\s)animate-/.test(element.getAttribute("class") ?? ""));
    expect(animated).toEqual([]);
  });
});

describe("K-4 — no fake research content", () => {
  it("contains no sentence, place name, or Ilocano-like word", () => {
    const skeleton = mountSkeleton();
    const text = skeleton.container.textContent ?? "";

    expect(text).not.toMatch(/Iti\s+\w+/);
    expect(text).not.toMatch(/ayanko|makadanon|napanda|Baguio|Convention/);
    expect(text.trim()).toBe("");
  });
});

describe("K-5 — the session loading boundary is the skeleton in the route shell", () => {
  it("renders the heading once and the skeleton once, with no controls beside it", () => {
    // `loading.tsx` is an async Server Component, which happy-dom cannot mount as a client
    // component, so this renders exactly what it renders: the shared shell with the skeleton in
    // its content slot. The source half (`validation-server-boundary.test.ts`) pins that the
    // boundary imports and renders both.
    const loading = mount(
      <ValidationPageShell title={t("validate.meta.title")}>
        <ValidationSkeleton />
      </ValidationPageShell>,
    );
    view = loading;

    expect(loading.all("h1")).toHaveLength(1);
    expect(loading.one("h1")?.textContent).toBe(t("validate.meta.title"));
    expect(loading.one("[data-skeleton='validation']")).toBeTruthy();
    expect(loading.container.textContent ?? "").not.toContain(t("validate.meta.description"));
    expect(loading.all("button").length).toBe(0);
    expect(loading.all("form").length).toBe(0);
  });

  it("routes every validation page through the one shell, which owns no landmark", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const read = (...parts: string[]) => readFileSync(join(process.cwd(), "src", ...parts), "utf8");
    const page = read("app", "validate", "page.tsx");
    const session = read("app", "validate", "[batchId]", "page.tsx");
    const fallback = read("app", "validate", "[batchId]", "loading.tsx");
    for (const source of [page, session, fallback]) {
      expect(source).toContain("ValidationPageShell");
      // The root layout owns the single `<main>` landmark for the whole public flow.
      expect(source).not.toMatch(/<main[^>]*id="main"/);
    }
    expect(read("components", "validation", "validation-page-shell.tsx")).not.toContain("<main");
  });
});

describe("K-6 — the start working phase is the preparing status, not the skeleton", () => {
  it("shows the status with its spinner and no skeleton", async () => {
    h.startResult = new Promise(() => {});
    const started = mount(<StartBatch locale="en" />);
    view = started;
    await started.settle();

    expect(started.all('[data-skeleton="validation"]')).toHaveLength(0);
    expect(started.one('[role="status"]').textContent).toContain(t("validateStart.working"));
  });
});

describe("K-7 — failure replaces loading with the error state", () => {
  it("renders the retryable error with no skeleton standing", async () => {
    h.startResult = { status: "failed", reason: "persistence" };
    const started = mount(<StartBatch locale="en" />);
    view = started;
    await started.settle();

    expect(started.all('[data-skeleton="validation"]').length).toBe(0);
    expect(started.one('[role="alert"]')).toBeTruthy();
    expect(started.all("button").length).toBe(1);
  });
});

describe("K-8 — the finished card never renders a skeleton of its own", () => {
  it("holds no skeleton markup in any state", async () => {
    // The finished card's Continue is a control that navigates to the next
    // batch address; while the server resolves that address the ROUTE boundary
    // (K-5) is the skeleton, so the card itself must not grow one — otherwise
    // the participant would see two loading layouts for one wait.
    const { FinishedBatch } = await import("@/app/validate/[batchId]/finished-batch");
    const finished = mount(<FinishedBatch locale="en" />);
    view = finished;
    await finished.settle();

    expect(finished.all('[data-skeleton="validation"]').length).toBe(0);
    expect(finished.all("button").length).toBe(2);
  });
});

describe("K-9 — the skeleton shares its structure with the real form, not a redraw", () => {
  it("uses the form's own regions: row, body, option grid, foot", async () => {
    const skeleton = mountSkeleton();
    const { ValidationForm } = await import("@/app/validate/[batchId]/validation-form");
    const real = mount(
      <ValidationForm locale="en" datasetEntryId="D_1" onValidSubmit={() => {}} />,
    );
    try {
      for (const selector of [".sd-main", ".sd-prow", ".sd-body", ".sd-opts", ".sd-foot"]) {
        expect(skeleton.all(selector).length, `skeleton lacks ${selector}`).toBeGreaterThan(0);
      }
      // The real form is the per-sentence part (`.sd-entry`); the container and progress row persist.
      for (const selector of [".sd-entry", ".sd-body", ".sd-opts", ".sd-foot"]) {
        expect(real.all(selector).length, `form lacks ${selector}`).toBeGreaterThan(0);
      }
      expect(skeleton.all('[data-skeleton-line="option"]')).toHaveLength(3);
      expect(skeleton.all('[data-skeleton-line="button"]')).toHaveLength(1);
    } finally {
      real.unmount();
    }
  });

  it("carries no control semantics: no button, form, or focusable content", () => {
    const skeleton = mountSkeleton();
    expect(skeleton.all("button").length).toBe(0);
    expect(skeleton.all("form").length).toBe(0);
    expect(skeleton.all("a").length).toBe(0);
    expect(skeleton.all("input").length).toBe(0);
    expect(skeleton.all("textarea").length).toBe(0);
    expect(skeleton.all("[tabindex]").length).toBe(0);
  });
});

describe("K-10 — the sentence skeleton adapts to the upcoming sentence length", () => {
  it("shows fewer lines for a short sentence and more for a long one, never the text", async () => {
    const { ValidationSkeleton: Skeleton } =
      await import("@/components/validation/validation-skeleton");
    const short = mount(<Skeleton upcomingInstructionLength={21} />);
    const long = mount(<Skeleton upcomingInstructionLength={185} />);
    view = short;
    try {
      const shortLines = short.all('[data-skeleton-line="sentence"]');
      const longLines = long.all('[data-skeleton-line="sentence"]');
      expect(shortLines.length).toBeLessThan(longLines.length);
      expect(shortLines.length).toBe(1);
      expect(longLines.length).toBe(4);
      expect((short.container.textContent ?? "").trim()).toBe("");
      expect((long.container.textContent ?? "").trim()).toBe("");
    } finally {
      short.unmount();
      long.unmount();
      view = null;
    }
  });

  it("uses the stable generic shape when the upcoming sentence is unknown", async () => {
    const { ValidationSkeleton: Skeleton } =
      await import("@/components/validation/validation-skeleton");
    const generic = mount(<Skeleton />);
    const explicit = mount(<Skeleton upcomingInstructionLength={null} />);
    view = generic;
    try {
      expect(generic.all('[data-skeleton-line="sentence"]').length).toBe(2);
      expect(explicit.all('[data-skeleton-line="sentence"]').length).toBe(2);
      expect((generic.container.textContent ?? "").trim()).toBe("");
    } finally {
      generic.unmount();
      explicit.unmount();
      view = null;
    }
  });
});
