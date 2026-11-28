import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

import HomePage from "@/app/page";
import ReadyPage, { generateMetadata as readyGenerateMetadata } from "@/app/ready/page";
import StartPage, { generateMetadata as startGenerateMetadata } from "@/app/start/page";
import { LevelChoices } from "@/components/night/level-choices";
import { translatorFor } from "@/lib/i18n/copy";
import { submitControlState } from "@/lib/validators/onboarding-flow";
import {
  ILOCANO_PROFICIENCY_CHOICES,
  ILOCANO_PROFICIENCY_QUESTION,
  toIlocanoProficiency,
} from "@/schemas/validator";

/**
 * The three public onboarding routes, asserted against real rendered markup.
 *
 * `react-dom/server` is used for the same reason `accessibility.test.tsx` uses it: these
 * assertions need the produced HTML, not a live DOM, so the unit project stays free of a
 * browser-like runtime while still proving what a participant would actually see.
 *
 * `next/navigation` is stubbed because the client islands call `useRouter`. The stub
 * records the destination rather than navigating.
 *
 * ============================================================================
 * A NOTE ON WHAT THESE TESTS CANNOT SEE, because the previous version of this file
 * over-claimed on exactly this point
 * ============================================================================
 * `renderToStaticMarkup` never runs an effect, never fires a click handler, and never
 * starts a transition. It can therefore only ever render `isPending === false` and
 * `error === null`. Anything about the PENDING or ERROR states of the screening form
 * had to be tested somewhere else, and "assert the initial markup" is not somewhere
 * else - a form that never disabled its controls and never rendered an error passed
 * every markup test in the earlier revision of this file.
 *
 * So the three concerns are separated deliberately:
 *   - what the INITIAL screen looks like      -> here, by rendered markup
 *   - what the controls do while a write runs -> `submitControlState`, a pure function
 *   - what the control renders in those states -> `AnswerGroup`, rendered with the
 *     props passed in, which is the real component doing the real rendering
 *
 * ============================================================================
 * WHY THESE PAGES ARE RENDERED THROUGH `renderRoute`, AND WHAT THE STUB PROVES
 * ============================================================================
 * The page components are `async`: each one awaits `getInterfaceLocale()`, because `cookies()` is
 * asynchronous. `renderToStaticMarkup` cannot await a component, so `renderRoute` awaits the
 * component and renders the element it resolves to. That is a mechanical adapter, and it is the
 * honest way to keep these assertions about real markup.
 *
 * The `next/headers` stub holds NO locale, which is exactly the state a first-time participant is
 * in, so the copy these tests assert is the English that `resolveInterfaceLocale` falls back to -
 * not a value the test chose. That is the point: the fallback path is the one a participant with no
 * cookie is served, and it is the one a stubbed cookie could easily have faked. The Filipino
 * renderings are asserted in `locale-routes.test.tsx` against a stub that DOES hold `"fil"`, so
 * neither file can be right by accident.
 *
 * `generateMetadata` is `async` for the same reason, so the metadata assertions await it.
 */

/** The English translator, for the pure-function assertions in this file. */
const EN = translatorFor("en");

/**
 * `server-only` throws when a client component's import graph reaches it. The screening
 * form imports the Server Action module, whose import chain legitimately reaches
 * server-only modules — that is the boundary working, not a violation. The stub lets the
 * markup render; the boundary itself is asserted by `tests/unit/supabase-clients.test.ts`,
 * which deliberately does not stub it.
 */
vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: () => {},
    replace: () => {},
    refresh: () => {},
    back: () => {},
  }),
}));

/**
 * `next/headers` is mocked because both routes now resolve their document title from the locale
 * cookie, and `cookies()` throws outside a request scope.
 *
 * The stub holds NO locale, which is exactly the state a first-time participant is in, so the
 * metadata these tests assert is the English default produced by `resolveInterfaceLocale` rather
 * than a value the test chose. That is the point: the fallback path is the one that matters when a
 * participant has no cookie, and it is the one a stubbed cookie could easily have faked.
 */
vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve(new Map()),
}));

/**
 * Renders a route page component, which is `async` because it reads the locale cookie.
 *
 * `renderToStaticMarkup` takes an element and cannot await a component, so the await happens here.
 * Doing it in one place rather than at each call site means the four render sites below cannot drift
 * into handling a Promise differently from one another.
 */
async function renderRoute(Page: () => Promise<React.ReactElement>): Promise<string> {
  return renderToStaticMarkup(await Page());
}

/** Pulls the `class` attribute off every level chip in rendered markup. */
function chipClasses(html: string): string[] {
  return [...html.matchAll(/<button[^>]*class="(sd-chip[^"]*)"/g)].map((match) => match[1] ?? "");
}

const KNOWN_ROUTES = readdirSync(join(process.cwd(), "src", "app"), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .map((entry) => `/${entry.name}`);

describe("the internal route inventory this suite relies on", () => {
  it("found the routes it expects, so a wrong directory fails loudly instead of vacuously", () => {
    // Without this, a `readdirSync` pointed at the wrong path yields an empty array, and
    // every `expect(hrefs.every(...))` over it passes. An empty inventory is exactly the
    // condition this file's route tests exist to detect, so it must never pass silently.
    // `/validate` is named explicitly as well as being picked up by the directory scan, because it is
    // the orchestration entry screening hands every participant to. The scan would catch a missing
    // directory through the href loop; naming it here fails at the INVENTORY, naming the route that
    // went missing, which is the more useful failure when three routes change at once.
    expect(KNOWN_ROUTES).toEqual(expect.arrayContaining(["/start", "/ready", "/validate"]));
  });
});

describe("the screening answer cannot be fabricated at the answer control", () => {
  // Round six's W1, the most severe finding of six rounds, and the reason this is a
  // *function* with tests rather than another source-text assertion.
  //
  // The call site was `onChange={(value) => setSelection(value as IlocanoProficiency)}`.
  // Because `AnswerGroup.onChange` is `(value: string) => void`, that cast was unchecked, and
  //
  //     onChange={() => setSelection(ILOCANO_PROFICIENCY_CHOICES[1].value)}
  //
  // enrolled every participant as "Fluent" regardless of what they chose. Verified to pass
  // lint, format, typecheck, all 510 unit tests, and the production build.
  //
  // The literal-level guards from rounds three and four cannot see it: "fluent" never appears
  // in the file. That is round four's C1c shape arriving through a different door, and it is
  // why this is fixed by removing the cast rather than by a seventh regex.
  it("accepts each of the five approved proficiencies", () => {
    for (const choice of ILOCANO_PROFICIENCY_CHOICES) {
      expect(toIlocanoProficiency(choice.value), choice.value).toBe(choice.value);
    }
  });

  it("rejects anything that is not one of them, rather than narrowing it", () => {
    // The load-bearing case. A function that returned its input unchanged, or cast it, would
    // pass every other test in this file while re-opening the hole.
    for (const fabricated of [
      "Fluent", // wrong case - the stored values are lowercase
      " native", // untrimmed
      "native ", // untrimmed
      "spanish",
      "",
      "undefined",
      "null",
      "constructor",
      "__proto__",
      "toString",
    ]) {
      expect(toIlocanoProficiency(fabricated), JSON.stringify(fabricated)).toBeNull();
    }
  });

  it("is what the screening form actually calls, so the cast is gone from the file", () => {
    // One behavioural seam and one textual one. The textual half exists only to prove the
    // old call site is not still sitting there alongside the new one - a guard that a
    // reviewer can probe, and that fails loudly if someone reintroduces the cast.
    const source = readFileSync(
      join(process.cwd(), "src", "app", "start", "screening-form.tsx"),
      "utf8",
    );
    expect(source).toContain("toIlocanoProficiency(value)");
    expect(
      source,
      "an unchecked cast at the answer control reopens the fabrication route",
    ).not.toMatch(/setSelection\(value\s+as\s+IlocanoProficiency\)/);
  });
});

describe("landing route", () => {
  let html = "";
  beforeAll(async () => {
    html = await renderRoute(HomePage);
  });

  it("is the welcome screen: one h1, the level scale and one agreement control", () => {
    // WEAKNESS: renderToStaticMarkup never runs an effect, so a client-side swap to another screen after hydration (for example a stored attempt replacing the form) is invisible here, and the heading count could be right while the live page differs.
    expect((html.match(/<h1/g) ?? []).length).toBe(1);
    expect(html).toContain("Rate 5 Ilocano sentences");
    expect(html).toContain("Agree and start");
    expect((html.match(/type="submit"/g) ?? []).length).toBe(1);
  });

  it("no longer says the study is not open", () => {
    expect(html).not.toMatch(/not open yet/i);
    expect(html).not.toMatch(/Opens once screening ships/i);
  });

  it("offers no second resume card; a returning visitor gets the welcome-back screen instead", () => {
    // WEAKNESS: the absence checks are literal phrases, so a resume control reintroduced under new wording (a differently named continue card) would pass, because the guard only knows the two retired strings.
    // The server markup cannot know what the browser holds, so it renders the form; the island
    // swaps to "Welcome back" after hydration where an attempt exists.
    expect(html).not.toMatch(/Already started\?/);
    expect(html).not.toMatch(/Continue as that validator/);
  });
});

describe("screening route", () => {
  let html = "";
  beforeAll(async () => {
    html = await renderRoute(StartPage);
  });

  it("renders the same welcome screen as the landing route", async () => {
    // WEAKNESS: equality of the two static renders cannot see a difference that only appears after hydration, such as a route-specific effect or a stage override, so the two routes could still diverge in the browser.
    expect((html.match(/<h1/g) ?? []).length).toBe(1);
    expect(html).toBe(await renderRoute(HomePage));
  });

  it("declares real route metadata rather than a placeholder", async () => {
    // `renderToStaticMarkup` does not emit the metadata object at all, so it is asserted against
    // the imported function, which also proves it does not throw when no cookie is present.
    const startMetadata = await startGenerateMetadata();

    expect(startMetadata.title).toBe("Screening");
    expect(startMetadata.title).not.toMatch(/todo|placeholder|nowhere|untitled/i);
    expect(startMetadata.description).toBeTypeOf("string");
    expect((startMetadata.description ?? "").trim().length).toBeGreaterThan(30);
    expect(startMetadata.description).not.toMatch(/todo|placeholder|nowhere|lorem/i);
  });

  it("does not promise sentences that /ready says are not switched on yet", async () => {
    // A cross-route invariant: the pair of routes must agree, not each be individually odd.
    const ready = await renderRoute(ReadyPage);
    const startMetadata = await startGenerateMetadata();

    expect(ready).toMatch(/href="\/validate"/);
    expect(
      startMetadata.description,
      "/start metadata promises sentences that /ready says are not switched on",
    ).not.toMatch(/start checking sentences|check sentences|start validating/i);
    expect(startMetadata.description).toMatch(/data-use notice and agree/i);
  });

  it("keeps the approved question for assistive technology beside the visible legend", () => {
    // WEAKNESS: the text is searched for anywhere in the markup, so it could be moved outside the fieldset legend (losing its accessible-name role) and this assertion would still pass.
    expect(html).toContain("Your Ilocano level");
    expect(html).toContain(ILOCANO_PROFICIENCY_QUESTION);
  });

  it("keeps the agreement statement and the notice link next to the single submit control", () => {
    // WEAKNESS: the 400 character window and the dialog attribute pattern are positional proxies; a statement rendered visually far from the button by CSS, or a link that no longer opens the sheet, would still satisfy them.
    const statementAt = html.indexOf("I am 18 or older and agree to the ");
    const submitAt = html.indexOf('type="submit"');
    expect(submitAt).toBeGreaterThan(-1);
    // The statement and its link sit directly after the control the participant presses.
    expect(statementAt).toBeGreaterThan(submitAt);
    expect(statementAt - submitAt).toBeLessThan(400);
    expect(html).toMatch(/aria-haspopup="dialog"[^>]*>consent</);
  });

  it("does not display the notice inline; the sheet holds it (see consent-sheet)", () => {
    // WEAKNESS: only two literal strings are checked for absence; a differently worded copy of the notice rendered inline, or the sheet opened by default through an effect, would not be noticed in static markup.
    expect(html).not.toMatch(/Taking part is voluntary/);
    expect(html).not.toContain('role="dialog"');
  });
});

describe("level scale neutrality", () => {
  const OPTIONS = ILOCANO_PROFICIENCY_CHOICES.map((choice) => ({
    value: choice.value,
    label: choice.label,
  }));
  function render(props: { value: string | null; disabled?: boolean }) {
    return renderToStaticMarkup(
      <LevelChoices
        legend="Your Ilocano level"
        approvedQuestion={ILOCANO_PROFICIENCY_QUESTION}
        options={OPTIONS}
        value={props.value}
        onChange={() => {}}
        disabled={props.disabled}
      />,
    );
  }

  it("renders every unselected chip with the identical class and nothing pressed", () => {
    // WEAKNESS: the class strings are compared as text, so a per-chip inline style or a data attribute that changed one chip's appearance without touching its class would leave every chip class identical and pass.
    const html = render({ value: null });
    const classes = chipClasses(html);
    expect(classes).toHaveLength(ILOCANO_PROFICIENCY_CHOICES.length);
    expect(new Set(classes).size).toBe(1);
    expect(html).not.toContain('aria-pressed="true"');
  });

  it("renders exactly the five approved choices, in the approved order, with no hints", () => {
    // WEAKNESS: the regular expression reads labels from one markup shape, so a sixth chip with a different structure, or a reordering that keeps this shape, depends entirely on the pattern matching the changed markup.
    const html = render({ value: null });
    const labels = [...html.matchAll(/<span>([^<]+)<\/span><\/span><span class="sd-cmark"/g)].map(
      (m) => m[1],
    );
    expect(labels).toEqual(ILOCANO_PROFICIENCY_CHOICES.map((choice) => choice.label));
  });

  it("lights five bars for the highest level down to one for the lowest", () => {
    // WEAKNESS: the bars are counted from markup classes only; a stylesheet change that hid or recoloured a lit bar would leave the counts correct while the participant saw a different scale.
    const html = render({ value: null });
    const lit = [...html.matchAll(/<span class="sd-lv"[^>]*>(.*?)<\/span>/g)].map(
      (m) => (m[1]!.match(/class="on"/g) ?? []).length,
    );
    expect(lit).toEqual([5, 4, 3, 2, 1]);
  });

  it("marks exactly the selected chip pressed", () => {
    // WEAKNESS: the selected value is supplied by the test, so a form that passed a different value to the chips than the participant chose is outside what this rendering of the component can show.
    const html = render({ value: "basic" });
    expect((html.match(/aria-pressed="true"/g) ?? []).length).toBe(1);
    expect(chipClasses(html).filter((c) => c.includes(" on"))).toHaveLength(1);
  });

  it("disables every chip while pending, so the answer cannot change mid-write", () => {
    // WEAKNESS: the pending state is passed in as a prop here, so a form that forgot to pass `disabled` while a write runs is not caught; only the dom screening test observes the real pending state.
    const html = render({ value: null, disabled: true });
    const buttons = [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0]);
    expect(buttons).toHaveLength(ILOCANO_PROFICIENCY_CHOICES.length);
    for (const button of buttons) expect(button).toContain("disabled");
  });
});

describe("the submit control while a Server Action is in flight", () => {
  it("disables and marks the control busy while pending", () => {
    // `renderToStaticMarkup` can only ever see the idle state, so the pending
    // behaviour is asserted where it is actually decided.
    expect(submitControlState(true, EN)).toEqual({
      disabled: true,
      ariaBusy: true,
      label: "Saving…",
    });
  });

  it("leaves the control enabled and ready when idle", () => {
    expect(submitControlState(false, EN)).toEqual({
      disabled: false,
      ariaBusy: undefined,
      label: "Continue",
    });
  });

  it("never reports the control as idle while a write is in flight", () => {
    // The property, stated directly: a control that is clickable mid-write is how one
    // participant ends up with two identities.
    expect(submitControlState(true, EN).disabled).toBe(true);
  });

  it("omits aria-busy entirely when idle, rather than setting it false", () => {
    const html = renderToStaticMarkup(<div aria-busy={submitControlState(false, EN).ariaBusy} />);
    expect(html).not.toMatch(/aria-busy/);
  });
});

describe("confirmation route", () => {
  let html = "";
  beforeAll(async () => {
    html = await renderRoute(ReadyPage);
  });

  it("has exactly one h1", () => {
    expect((html.match(/<h1/g) ?? []).length).toBe(1);
  });

  it("declares real route metadata rather than a placeholder", async () => {
    // Untested until third-round review: replacing this title with a placeholder passed
    // every behavioural assertion here, because `renderToStaticMarkup` never emits the
    // metadata object. Asserted against the import, which is the only place it exists.
    //
    // The title doubles as the `h1`, so it is one catalog key rather than two that could drift -
    // which is why this assertion and the `h1` assertion above are asserting the same approved
    // string from two directions.
    const readyMetadata = await readyGenerateMetadata();

    expect(readyMetadata.title).toBe("Before you begin");
    expect(readyMetadata.title).not.toMatch(/todo|placeholder|nowhere|untitled/i);
    expect(readyMetadata.description).toBeTypeOf("string");
    expect((readyMetadata.description ?? "").trim().length).toBeGreaterThan(30);
    expect(readyMetadata.description).not.toMatch(/todo|placeholder|nowhere|lorem/i);
  });

  it("attests to nothing that has not happened", () => {
    // THE DEFECT THIS EXISTS TO CATCH. Round five reached this route with a clean
    // session - no cookies, no storage, no enrollment - by typing the URL, and the page
    // told them "A random code was generated for you and saved to the database" and "A
    // copy of that code was kept in this browser only". Nothing had been generated and
    // nothing had been saved. They left believing they were enrolled; their screening
    // answer had never been collected.
    //
    // There is no `middleware.ts` in this project and this route has no session
    // dependency, so every one of those visitors is reachable. The fix was to make every
    // sentence on the page true unconditionally rather than to gate the route; this
    // assertion is what keeps it that way, because the failure mode is a page that is
    // *slightly* too confident and reads perfectly well.
    //
    // Past tense is the tell. Each of these was on the page and is now absent.
    expect(html).not.toMatch(/was generated for you/i);
    expect(html).not.toMatch(/was kept in this browser/i);
    expect(html).not.toMatch(/identity is saved/i);
    expect(html).not.toMatch(/Your answer to the Ilocano question is kept/i);
    expect(html).not.toMatch(/Validator ready/);
    expect(html).not.toMatch(/What just happened/);
    expect(html).not.toMatch(/You are set/);
    expect(html).not.toMatch(/Before you begin<\/h1>\s*<p[^>]*>[^<]*identity is saved/i);

    // ROUND SIX W6. The one sentence round five missed, on the same page, in the same
    // section. "When it is, this browser will be recognised as the same validator" is not true
    // for the visitor the new card directly below addresses: someone who has not started has
    // no validator to be recognised AS. A weaker defect than the ones round five found - a
    // forward promise rather than an attestation of a past event - but the page's own header
    // promises that every sentence below it is true whether or not an enrollment happened, and
    // this one broke that promise. Asserted as an absence, because the failure mode is a
    // sentence that reads perfectly well.
    expect(html).not.toMatch(/this browser will be recognised as the same validator/);
    // ROUND SEVEN. The sentence this asserted the presence of was removed with the rest of the
    // "not switched on yet" paragraph, because it explained a capability that did not exist. What
    // replaced it keeps the W6 PROPERTY — nothing on this page promises anything about an
    // enrollment that may not have happened — and states it in a form that is true for both
    // visitors: a browser returning here will not have its screening answer replaced. For someone
    // who never answered, there is nothing to replace, so the sentence is vacuously true rather
    // than falsely reassuring.
    //
    // Asserted as a presence, not merely as the absence above. An absence-only replacement would let
    // this page say nothing at all and pass, which is the shape this suite has twice had to undo.
    expect(html).toMatch(/will not replace your screening answer/i);

    // ...and the unconditionally-true forms are present instead.
    expect(html).toMatch(/You get a random code, saved to the database/i);
    expect(html).toMatch(/Only this browser keeps a copy of that code/i);

    // The ethics-relevant content survived the rewording. These are the parts of this
    // page that actually matter to a participant deciding whether to take part, and
    // softening the copy must not cost any of them.
    expect(html).toMatch(/not derived from anything about you/i);
    expect(html).toMatch(/We collected nothing identifying/);
  });

  it("states that nothing identifying was collected", () => {
    expect(html).toMatch(/We collected nothing identifying/);
  });

  it("no longer says the next part of the study is switched off, because it is not", () => {
    // ============================================================================
    // THIS ASSERTION WAS INVERTED BY `validation-experience`, AND THE INVERSION IS THE POINT
    // ============================================================================
    // It used to read:
    //
    //   it("says plainly that receiving sentences is not switched on yet", () => {
    //     expect(html).toMatch(/not switched on yet/i);
    //     expect(html).toMatch(/next part of the study/i);
    //   });
    //
    // which was a good test of a true statement. `/ready` told a participant that receiving
    // sentences was "not switched on yet" because at that moment it was, and telling someone the
    // truth about a capability that does not exist is better than letting them conclude the platform
    // is broken.
    //
    // The capability now exists. `/ready` links to `/validate`, which requests a batch. So the
    // statement became FALSE, and a test enforcing a participant-facing falsehood is worse than no
    // test: it makes the falsehood load-bearing, so removing it breaks the build and keeping it
    // ships a lie.
    //
    // The replacement is the SAME property with the direction reversed: the page must not tell a
    // participant that the next part of the study is unavailable, and it must not tell them that
    // closing the tab is a complete way to finish — that second claim was equally true once and
    // equally untrue now, and it is asserted separately below.
    expect(html).not.toMatch(/not switched on yet/i);
    expect(html).not.toMatch(/next part of the study/i);

    // And the affirmative half, so the test is not merely an absence that a blank page would also
    // satisfy: the onward path is offered, and it names the thing that can now actually be done.
    expect(html).toMatch(/href="\/validate"/);
    expect(html).toMatch(/Start validating/);
  });

  it("does not promise the screening question will not be asked again, because it can be", () => {
    // This assertion used to require the opposite, and that was wrong. The D2 amendment
    // removed "the screening question SHALL NOT be asked again" from the spec because a
    // participant who navigates straight to /start DOES see it again - but the copy kept
    // making the promise, and this test kept defending it. A test that enforces a
    // participant-facing falsehood is worse than no test, because it makes the falsehood
    // hard to remove: the next reader sees a passing guard and assumes the claim is load
    // bearing. So the guard now runs the other way.
    expect(html).not.toMatch(/not be asked to screen again/i);
    expect(html).not.toMatch(/will not screen you again/i);
  });

  it("promises the one thing that is actually guaranteed about a return visit", () => {
    // The real invariant, and it is genuinely true on every path to this page: the stored
    // screening answer survives, whether it was given now or during the original enrollment.
    expect(html).toMatch(/will not replace your screening answer/i);
  });

  it("describes the screening answer in a way that is true on every path here", () => {
    // This route is a static Server Component: it cannot know whether the participant just
    // enrolled, resumed, or had a stale identifier cleared. An earlier version made that
    // unstated and was wrong twice over:
    //
    //   - "was stored as background information, as you gave it" is FALSE on the decline
    //     path, where nothing was stored at all;
    //   - "if you continued from a browser that already held an identity, the answer you
    //     had given earlier was kept instead" has its antecedent true on the
    //     stale-identifier path while its consequent is false, because a stale identifier
    //     produces a BRAND NEW validator, and the answer just given is the one stored.
    //
    // So the copy now states the invariant rather than the outcome, and each clause is
    // separately asserted because each was separately wrong. There is no decline
    // path anymore, so the skip clause is gone with it — and its absence is
    // asserted here rather than merely not mentioned.
    // (Wording refreshed by the copy rewrite; the invariant clauses are unchanged in meaning.)
    expect(html).toMatch(/stays with your validator identity/i);
    expect(html).not.toMatch(/if you chose to skip it/i);
    expect(html).toMatch(/the answer stored with it is the one that stands/i);

    expect(html).not.toMatch(/was stored as background information/i);
    expect(html).not.toMatch(/exactly as you gave it/i);
  });

  it("links only to routes that exist, and offers a way in for someone who has not started", () => {
    // This test used to assert `expect(hrefs).toEqual([])` - "no internal href whatsoever,
    // so it cannot link to a route that does not exist". It served its stated purpose, but
    // only as a side effect of having no links at all, and that guarantee produced a dead
    // end: a participant who reached `/ready` without answering the screening question was
    // told they could close the tab and finish, and was never told they had not started.
    // Nothing a page does not link to can be a defect of that page, so the assertion could
    // not have caught this.
    //
    // It is now asserted against the set of routes that actually exist, which is what the
    // original comment claimed to be testing. `KNOWN_ROUTES` is the authority: a route is
    // either listed here or it does not exist, so this fails on a dangling link rather than
    // on any link.
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);

    for (const href of hrefs) {
      expect(
        KNOWN_ROUTES,
        `"/ready" links to "${href}", which is not a route in this app`,
      ).toContain(href);
    }

    // The specific route, asserted separately. The screen it belongs to is the Ilocano
    // question, and that question is what creates an identity - so a visitor who has not
    // started has exactly one correct destination, and this is it.
    expect(hrefs).toContain("/start");

    // ...and the page says so in words, because a link labelled with jargon is not a way
    // in for a participant. This also guards the reason the link exists: a bare link to
    // /start would be reachable but unexplained.
    expect(html).toMatch(/Landing here does not mean you answered the Ilocano question/);
    expect(html).toMatch(/Go to the Ilocano question/);

    // The "you can finish" line must not be unconditional. It presupposes a start, and
    // this route cannot know whether one happened - which is the whole reason the copy was
    // softened rather than this route gated.
    //
    // ROUND SEVEN. The sentence that carried this qualification — "If you have already answered the
    // Ilocano question in this browser, closing this tab is a complete and legitimate way to finish" —
    // is gone, because it is now FALSE for a participant who has answered: they are not finished,
    // there are sentences waiting, and the page links to them two sections below.
    //
    // So the absence assertion below is retained and STRENGTHENED, and the presence assertion is
    // replaced by the claim that is true for both visitors. Nothing on this page may still tell
    // anyone they can stop here.
    expect(html).not.toMatch(/If you have already answered the Ilocano\s+question in this browser/);
    expect(html).not.toMatch(/Closing this tab is a complete and legitimate way to finish\./);
    expect(html).not.toMatch(/complete and legitimate way to finish/i);
    // The true replacement: work done is banked, and there is more to do.
    expect(html).toMatch(/saved straight away/i);
  });

  it("does not display a validator identifier or a proficiency value", () => {
    expect(html).not.toMatch(/VAL_[0-9a-f]{8}/);
    expect(html).not.toMatch(/not_confident|conversational/i);
  });
});
