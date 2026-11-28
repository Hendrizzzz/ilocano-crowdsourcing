import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScreeningForm } from "@/app/start/screening-form";
import {
  CONSENT_AGREEMENT_LABEL,
  CONSENT_NOTICE,
  CONSENT_NOTICE_VERSION,
} from "@/lib/validators/consent";
import { ILOCANO_PROFICIENCY_CHOICES } from "@/schemas/validator";
import { mount, neverResolves, type Mounted } from "./support/dom-harness";
const h = vi.hoisted(() => ({
  pushes: [] as string[],
  written: [] as string[],
  cleared: 0,
  stored: null as string | null,
  enroll: [] as unknown[],
  resume: [] as unknown[],
  consent: [] as unknown[],
  order: [] as string[],
  holdEnroll: false,
  holdConsent: false,
  resumeResult: { status: "restored" } as unknown,
  consentResult: { status: "accepted" } as unknown,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: (href: string) => {
      h.order.push("navigate");
      h.pushes.push(href);
    },
  }),
}));
vi.mock("@/lib/validators/browser-identity", () => ({
  readStoredValidatorId: () => h.stored,
  writeStoredValidatorId: (id: string) => {
    h.order.push("store");
    h.written.push(id);
  },
  clearStoredValidatorId: () => {
    h.cleared++;
    h.stored = null;
  },
}));
vi.mock("@/lib/validators/actions", () => ({
  enrollValidatorAction: async (raw: unknown) => {
    h.order.push("enroll");
    h.enroll.push(raw);
    if (h.holdEnroll) return neverResolves();
    return { status: "enrolled", validatorId: "v-0123456789abcdef0123456789abcdef" };
  },
  resumeValidatorAction: async (raw: unknown) => {
    h.order.push("resume");
    h.resume.push(raw);
    return h.resumeResult;
  },
  acceptConsentAction: async (raw: unknown) => {
    h.order.push("consent");
    h.consent.push(raw);
    if (h.holdConsent) return neverResolves();
    return h.consentResult;
  },
}));
let view: Mounted;
function form() {
  return view.one<HTMLFormElement>("form");
}
function radios() {
  return view.all(".sd-levels button") as HTMLButtonElement[];
}
function submitButton() {
  return view.one<HTMLButtonElement>('button[type="submit"]');
}
/** "Agree and start" is the agreement itself; there is no separate checkbox to press. */
function agree() {}
function answer(index = 4) {
  view.press(radios()[index]!);
}
const agreement = { consentAccepted: true, consentVersion: CONSENT_NOTICE_VERSION };
beforeEach(() => {
  for (const key of ["pushes", "written", "enroll", "resume", "consent", "order"] as const)
    h[key].length = 0;
  h.cleared = 0;
  h.stored = null;
  h.holdEnroll = false;
  h.holdConsent = false;
  h.resumeResult = { status: "restored" };
  h.consentResult = { status: "accepted" };
  view = mount(<ScreeningForm locale="en" />);
});
afterEach(() => {
  view.unmount();
  vi.clearAllMocks();
});
describe("explicit screening agreement", () => {
  it("starts with nothing chosen and preserves five ordered proficiency labels", () => {
    // WEAKNESS: Markup and state are observed in happy-dom; CSS rendering and real keyboard focus remain outside this synthetic DOM test.
    expect(view.all('input[type="checkbox"]')).toHaveLength(0);
    expect(radios().map((r) => r.textContent)).toEqual(
      ILOCANO_PROFICIENCY_CHOICES.map((c) => c.label),
    );
    expect(radios().every((r) => r.getAttribute("aria-pressed") === "false")).toBe(true);
    expect(new Set(radios().map((r) => r.className)).size).toBe(1);
    expect(view.one("h1").textContent).toBe("Rate 5 Ilocano sentences");
    expect(submitButton().textContent).toBe("Agree and start");
  });
  it("keeps Agree and start disabled until a level is chosen, ranking the bars high to low", () => {
    // WEAKNESS: The disabled flag and bar counts are read from the DOM; real focus order and CSS are outside this synthetic test.
    expect(submitButton().disabled).toBe(true);
    const lit = radios().map((r) => r.querySelectorAll(".sd-lv i.on").length);
    expect(lit).toEqual([5, 4, 3, 2, 1]);
    answer(0);
    expect(submitButton().disabled).toBe(false);
    expect(radios()[0]!.getAttribute("aria-pressed")).toBe("true");
  });
  it("sends no request when submitted without a level", async () => {
    // WEAKNESS: The missing-answer branch is exercised; a proficiency-dependent refusal for a particular valid choice is covered separately.
    h.stored = "v-0123456789abcdef0123456789abcdef";
    await view.submitFormAndSettle(form());
    expect(h.enroll).toEqual([]);
    expect(h.resume).toEqual([]);
    expect(h.consent).toEqual([]);
    expect(h.pushes).toEqual([]);
    expect(view.container.textContent).toMatch(/pick one of the options/);
  });
  it("opens the unchanged notice in a modal sheet, closes on Escape and returns focus", async () => {
    // WEAKNESS: happy-dom does not implement `inert` or a real focus trap, so only the attribute and the focus calls are observed.
    const trigger = view.one<HTMLButtonElement>("button.sd-lnk");
    trigger.focus();
    view.press(trigger);
    await view.settle();
    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(dialog);
    for (const paragraph of CONSENT_NOTICE) expect(dialog.textContent).toContain(paragraph);
    expect(dialog.textContent).toContain(CONSENT_AGREEMENT_LABEL);
    expect(view.container.querySelector(".sd-stage")?.hasAttribute("inert") ?? true).toBe(true);
    await act(async () => {
      document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
  it.each(ILOCANO_PROFICIENCY_CHOICES.map((c, index) => ({ ...c, index })))(
    "enrolls the actual $value answer and displayed consent version",
    async ({ value, index }) => {
      answer(index);
      agree();
      await view.submitFormAndSettle(form());
      expect(h.enroll).toEqual([{ ilocanoProficiency: value, ...agreement }]);
      expect(h.order).toEqual(["enroll", "store", "navigate"]);
      expect(h.pushes).toEqual(["/validate"]);
    },
  );
  it("disables all options and Agree and start during enrollment", async () => {
    // WEAKNESS: A held enrollment promise establishes pending state; a real transport failure during that state is not simulated here.
    answer();
    agree();
    h.holdEnroll = true;
    view.submitForm(form());
    await view.settle();
    expect(radios().every((r) => r.disabled)).toBe(true);
    expect(submitButton().disabled).toBe(true);
    expect(h.pushes).toEqual([]);
  });
  it("does not persist agreement in a new browser storage field", async () => {
    // WEAKNESS: The injected browser identity adapter is observed; another unknown browser storage API remains the whole-source scanner's concern.
    answer();
    agree();
    await view.submitFormAndSettle(form());
    expect(h.written).toEqual(["v-0123456789abcdef0123456789abcdef"]);
  });
});
describe("legacy attempt agreement", () => {
  beforeEach(() => {
    h.stored = "v-0123456789abcdef0123456789abcdef";
  });
  it("records current consent before navigation while preserving the identifier and screening answer", async () => {
    // WEAKNESS: Mocked consent acknowledgement proves ordering only; durable receipt idempotency is independently exercised against PostgreSQL.
    answer(1);
    agree();
    await view.submitFormAndSettle(form());
    expect(h.order).toEqual(["resume", "consent", "navigate"]);
    expect(h.consent).toEqual([{ storedId: h.stored, ...agreement }]);
    expect(h.enroll).toEqual([]);
    expect(h.written).toEqual([]);
    expect(h.cleared).toBe(0);
  });
  it("keeps pending consent inert and does not navigate early", async () => {
    // WEAKNESS: The consent promise stays pending; this does not prove a rejected promise is eventually recoverable.
    answer();
    agree();
    h.holdConsent = true;
    view.submitForm(form());
    await view.settle();
    expect(h.consent).toHaveLength(1);
    expect(h.pushes).toEqual([]);
    expect(submitButton().disabled).toBe(true);
  });
  it.each(["invalid", "persistence", "throttled", "not_configured"])(
    "retains the attempt on a %s consent refusal",
    async (reason) => {
      h.consentResult = { status: "failed", reason };
      answer();
      agree();
      await view.submitFormAndSettle(form());
      expect(h.pushes).toEqual([]);
      expect(h.cleared).toBe(0);
      expect(h.enroll).toEqual([]);
      expect(view.one('[role="alert"]').textContent!.length).toBeGreaterThan(20);
    },
  );
  it.each(["absent", "screening_required"])(
    "restarts only the %s legacy path with the selected proficiency and consent",
    async (reason) => {
      h.consentResult = { status: "failed", reason };
      answer(2);
      agree();
      await view.submitFormAndSettle(form());
      expect(h.cleared).toBe(1);
      expect(h.enroll).toEqual([{ ilocanoProficiency: "conversational", ...agreement }]);
      expect(h.pushes).toEqual(["/validate"]);
    },
  );
  it("uses the current answer if the stored attempt is absent at resume", async () => {
    // WEAKNESS: One stale identifier outcome is exercised; a concurrent database disappearance after successful resume is a separate case.
    h.resumeResult = { status: "absent" };
    answer(3);
    agree();
    await view.submitFormAndSettle(form());
    expect(h.consent).toEqual([]);
    expect(h.cleared).toBe(1);
    expect(h.enroll).toEqual([{ ilocanoProficiency: "basic", ...agreement }]);
  });
});
