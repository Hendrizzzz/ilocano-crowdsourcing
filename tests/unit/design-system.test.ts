import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { badgeClasses } from "@/components/ui/badge";
import { buttonClasses, linkButtonClasses } from "@/components/ui/button";
import { cardClasses } from "@/components/ui/card";
import { controlClasses } from "@/components/ui/field";
import { BatchProgress, segmentClasses, segmentState } from "@/components/ui/progress";
import { ratingCardClasses, RATING_VISUALS } from "@/components/validation/rating-card-styles";

/**
 * Token-contract tests for the Night design system.
 *
 * They assert the property the `design-system` spec cares about: every visual value resolves to a
 * token (colour, radius, shadow, gradient, filter, font, easing), the type scale keeps its
 * floors, rating cards cannot express a preference between answers, and the motion, focus and
 * viewport rules the design relies on are present. They are text-level assertions over the class
 * builders and the two stylesheets, because "these tokens, no literals" is checkable without a
 * browser. They replaced the Soft Neo-Brutalism assertions; `docs/DESIGN-SYSTEM.md` lists what
 * was deliberately reversed.
 */

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

const GLOBALS_CSS = read("src/styles/globals.css");
const NIGHT_CSS = read("src/styles/night.css").replace(/\/\*[\s\S]*?\*\//g, "");
const LAYOUT_TSX = read("src/app/layout.tsx");

/** A raw colour literal, or an arbitrary-value bracket that would smuggle a shadow or radius. */
const RAW_LITERAL = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\b(?:shadow|rounded)-\[/i;

/** The part of a stylesheet that is not the `@theme` block, where literals are not allowed. */
function outsideTheme(css: string): string {
  return css.replace(/@theme[^{]*\{[\s\S]*?\n\}\n/, "");
}

describe("token discipline in class builders", () => {
  const builders: Array<[string, () => string]> = [
    ["button primary", () => buttonClasses({ variant: "primary" })],
    ["button secondary", () => buttonClasses({ variant: "secondary" })],
    ["button quiet", () => buttonClasses({ variant: "quiet" })],
    ["button danger", () => buttonClasses({ variant: "danger" })],
    ["link button", () => linkButtonClasses()],
    ["card raised", () => cardClasses()],
    ["card inset", () => cardClasses({ tone: "inset" })],
    ["card accent", () => cardClasses({ tone: "accent" })],
    ["badge neutral", () => badgeClasses()],
    ["badge alert", () => badgeClasses({ tone: "alert" })],
    ["control", () => controlClasses()],
    ["control invalid", () => controlClasses({ invalid: true })],
    ["rating card selected", () => ratingCardClasses("ok", true)],
    ["rating card unselected", () => ratingCardClasses("ok", false)],
    ["segment complete", () => segmentClasses("complete")],
  ];

  it.each(builders)("%s uses tokens and no raw literals", (_label, build) => {
    const classes = build();
    expect(classes.length).toBeGreaterThan(0);
    expect(classes, `raw literal in: ${classes}`).not.toMatch(RAW_LITERAL);
  });

  it("resolves every control radius to a radius token, never a square or a raw value", () => {
    expect(buttonClasses()).toContain("rounded-control");
    expect(cardClasses()).toContain("rounded-card");
    expect(controlClasses()).toContain("rounded-field");
    for (const classes of [buttonClasses(), cardClasses(), controlClasses()]) {
      expect(classes).not.toContain("rounded-none");
    }
  });

  it("keeps a 44px minimum touch target on every button size", () => {
    expect(buttonClasses({ size: "md" })).toContain("min-h-11");
    expect(buttonClasses({ size: "lg" })).toContain("min-h-14");
  });
});

describe("the stylesheets hold no raw colour, radius or shadow outside the token block", () => {
  it("night.css contains no colour literal at all", () => {
    expect(NIGHT_CSS).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i);
  });

  it("globals.css contains no colour literal outside @theme", () => {
    expect(outsideTheme(GLOBALS_CSS)).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i);
  });

  it("night.css radii are tokens, zero, or inherited", () => {
    const radii = [...NIGHT_CSS.matchAll(/border-radius:\s*([^;}]+)[;}]/g)].map((m) =>
      m[1]!.trim(),
    );
    expect(radii.length).toBeGreaterThan(10);
    for (const value of radii) {
      expect(value, `raw radius: ${value}`).toMatch(
        /^(0|inherit|(var\(--radius-[a-z]+\)\s*)+(0\s*)*)$/,
      );
    }
  });

  it("night.css shadows, gradients, filters and fonts come from tokens", () => {
    for (const match of NIGHT_CSS.matchAll(/box-shadow:\s*([^;}]+)[;}]/g)) {
      expect(match[1]!.trim(), "raw box-shadow").toMatch(/^(none|var\(--shadow-[a-z-]+\))$/);
    }
    for (const match of NIGHT_CSS.matchAll(/text-shadow:\s*([^;}]+)[;}]/g)) {
      expect(match[1]!.trim(), "raw text-shadow").toMatch(/^var\(--shadow-text-[a-z]+\)$/);
    }
    expect(NIGHT_CSS).not.toMatch(/(?:linear|radial)-gradient\(/);
    expect(NIGHT_CSS).not.toMatch(/[^-]filter:(?!\s*(?:none|brightness|var\())/);
    expect(NIGHT_CSS).not.toMatch(/font-family:(?!\s*(?:inherit|var\())/);
  });

  it("every var() the night stylesheet reads is declared in the @theme block", () => {
    const declared = new Set([...GLOBALS_CSS.matchAll(/^\s*(--[a-z0-9-]+):/gm)].map((m) => m[1]));
    const used = new Set([...NIGHT_CSS.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]!));
    const local = new Set(["--sd-tone", "--sa-t", "--sa-r", "--sa-b", "--sa-l"]);
    const missing = [...used].filter((name) => !declared.has(name) && !local.has(name));
    expect(missing).toEqual([]);
  });
});

describe("rating cards cannot express a preference between answers", () => {
  const values = Object.keys(RATING_VISUALS) as Array<keyof typeof RATING_VISUALS>;

  it("builds every card from one structure, differing only by tone and selection", () => {
    const structures = values.map((value) =>
      ratingCardClasses(RATING_VISUALS[value].tone, false).replace(RATING_VISUALS[value].tone, "T"),
    );
    expect(new Set(structures).size).toBe(1);
    const selected = values.map((value) =>
      ratingCardClasses(RATING_VISUALS[value].tone, true).replace(RATING_VISUALS[value].tone, "T"),
    );
    expect(new Set(selected).size).toBe(1);
    expect(selected[0]).not.toBe(structures[0]);
  });

  it("offers four tones in a fixed order, and no accent class", () => {
    expect(values.map((value) => RATING_VISUALS[value].tone)).toEqual([
      "ok",
      "warn",
      "bad",
      "skip",
    ]);
    for (const value of values) {
      expect(ratingCardClasses(RATING_VISUALS[value].tone, true)).not.toMatch(/accent/);
    }
  });

  it("makes the selected rating unmistakable with its own tone, never the accent", () => {
    for (const tone of ["ok", "warn", "bad", "skip"]) {
      const rule =
        new RegExp(`\\.sd-opt\\.on\\.${tone}\\s*\\{([^}]*)\\}`).exec(NIGHT_CSS)?.[1] ?? "";
      expect(rule, `no selected rule for ${tone}`).toContain(`--color-tone-${tone}-tint`);
      expect(rule).toContain(`border-color: var(--color-tone-${tone})`);
      // The quiet pill (skip) has a border and tint but no ring; the three cards add a ring too.
      if (tone !== "skip") expect(rule).toContain(`--shadow-sel-${tone}`);
      expect(rule).not.toContain("accent");
      expect(tokenValue(`color-tone-${tone}-tint`)).toMatch(/^rgba\(/);
      expect(tokenValue(`shadow-sel-${tone}`)).toBe(`0 0 0 1px var(--color-tone-${tone})`);
    }
    expect(NIGHT_CSS).toMatch(/\.sd-opt\.on\s*\{[^}]*font-weight:\s*700/);
    expect(NIGHT_CSS).toMatch(/\.sd-opt\.on \.sd-ic\s*\{[^}]*--shadow-icon-sel/);
  });

  it("carries the selection by more than colour: a check badge, and the other answers recede", () => {
    expect(NIGHT_CSS).toMatch(/\.sd-opts\.has-sel \.sd-opt:not\(\.on\)\s*\{[^}]*opacity:\s*0\.58/);
    expect(NIGHT_CSS).toMatch(/\.sd-opt\.on \.sd-chk\s*\{[^}]*opacity:\s*1[^}]*scale\(1\)/);
    expect(NIGHT_CSS).toMatch(/\.sd-opt \.sd-chk\s*\{[^}]*width:\s*20px[^}]*height:\s*20px/);
    // The badge sits before the label so the desktop `> span:last-child` rule still styles the label.
    expect(read("src/components/validation/rating-cards.tsx").indexOf("sd-chk")).toBeLessThan(
      read("src/components/validation/rating-cards.tsx").indexOf("{option.label}"),
    );
  });

  it("confines the tone colours to the icon disc and the quiet outline", () => {
    const toneUses = [
      ...NIGHT_CSS.matchAll(/([^{}]+)\{[^}]*--color-tone-(?:ok|warn|bad)[^}]*\}/g),
    ].map((m) => m[1]!.trim());
    // Only the custom-property assignments on the card variants and the hint colour may name them.
    for (const selector of toneUses) {
      expect(selector, `unexpected tone use: ${selector}`).toMatch(
        /^(\.sd-opt\.(on\.)?(ok|warn|bad)|\.sd-hint|\.sd-retry|\.sd-alert)/,
      );
    }
  });
});

describe("progress is not communicated by colour alone", () => {
  it("distinguishes segment states by fill and class, not only by colour", () => {
    const complete = segmentClasses("complete");
    const current = segmentClasses("current");
    const pending = segmentClasses("pending");
    expect(complete).toContain("done");
    expect(current).toContain("now");
    expect(new Set([complete, current, pending]).size).toBe(3);
  });

  it("classifies each segment position around the current item", () => {
    expect(segmentState(1, 3)).toBe("complete");
    expect(segmentState(2, 3)).toBe("complete");
    expect(segmentState(3, 3)).toBe("current");
    expect(segmentState(4, 3)).toBe("pending");
  });

  it("renders without crashing and clamps out-of-range positions", () => {
    const props = { label: "Sentence 3 of 10", count: "3 of 10" };
    expect(BatchProgress({ index: 3, total: 10, ...props })).toBeTruthy();
    expect(BatchProgress({ index: 99, total: 10, ...props })).toBeTruthy();
    expect(BatchProgress({ index: 0, total: 0, ...props })).toBeTruthy();
  });
});

/** Resolves a token to its declared value, or `undefined` when the token is absent. */
function tokenValue(name: string): string | undefined {
  return new RegExp(`^\\s*--${name}:\\s*(.+?);\\s*$`, "m").exec(GLOBALS_CSS)?.[1]?.trim();
}

function fixedRemValue(value: string | undefined): number | null {
  if (value === undefined || value.startsWith("clamp(")) return null;
  const match = /^([\d.]+)rem$/.exec(value);
  return match ? Number(match[1]) : null;
}

function smallestRenderedRem(value: string | undefined): number | null {
  const fixed = fixedRemValue(value);
  if (fixed !== null) return fixed;
  const lower = /clamp\(\s*([\d.]+)rem/.exec(value ?? "")?.[1];
  return lower === undefined ? null : Number(lower);
}

describe("type scale floors", () => {
  const PROSE_ROLES = ["display", "title", "heading", "lead", "body", "small"] as const;

  it("declares the 1rem floor on the body role", () => {
    expect(fixedRemValue(tokenValue("text-body"))).toBe(1);
  });

  it.each(PROSE_ROLES)("keeps the %s prose role at or above 1rem", (role) => {
    const declared = tokenValue(`text-${role}`);
    expect(declared, `--text-${role} is not declared`).toBeDefined();
    expect(smallestRenderedRem(declared), `--text-${role} is ${declared}`).toBeGreaterThanOrEqual(
      1,
    );
  });

  it("allows exactly one sub-floor role, the metadata label, and never below 13px", () => {
    const label = smallestRenderedRem(tokenValue("text-label"));
    expect(label).toBeLessThan(1);
    expect(label).toBeGreaterThanOrEqual(0.8125);
  });

  it("keeps every font-size in night.css at 13px or larger, and form controls at 16px or larger", () => {
    const sizes = [...NIGHT_CSS.matchAll(/([^{}]+)\{[^}]*?font-size:\s*([\d.]+)px/g)];
    expect(sizes.length).toBeGreaterThan(20);
    for (const [, selector, px] of sizes) {
      expect(Number(px), `${selector!.trim()} is ${px}px`).toBeGreaterThanOrEqual(13);
    }
    for (const control of [".sd-in", ".sd-ta"]) {
      const rule = new RegExp(
        `${control.replace(".", "\\.")}\\s*\\{[^}]*font-size:\\s*([\\d.]+)px`,
      ).exec(NIGHT_CSS);
      expect(Number(rule?.[1]), `${control} font-size`).toBeGreaterThanOrEqual(16);
    }
  });

  it("uses IBM Plex Sans only, through the font token", () => {
    expect(tokenValue("font-sans")).toContain("IBM Plex Sans");
    expect(LAYOUT_TSX).toContain("IBM_Plex_Sans");
    expect(LAYOUT_TSX).not.toMatch(/Archivo|Public_Sans|JetBrains_Mono/);
    expect(GLOBALS_CSS).not.toMatch(/Archivo|Public Sans|JetBrains/);
  });
});

describe("the substrate token has no second copy", () => {
  it("keeps the viewport themeColor equal to the night token", () => {
    // Next.js requires `viewport.themeColor` to be a literal string, so it cannot be a token
    // reference. That makes it a silent duplicate of `--color-night`: changing the token would
    // leave browser chrome on the old colour and nothing would report the drift.
    const night = tokenValue("color-night");
    expect(night, "--color-night is not declared in the @theme block").toBeDefined();
    const themeColor = /themeColor:\s*"([^"]+)"/.exec(LAYOUT_TSX)?.[1];
    expect(themeColor, "layout.tsx does not declare a literal themeColor").toBeDefined();
    expect(themeColor, "viewport themeColor has drifted from --color-night").toBe(night);
  });
});

describe("motion, focus and viewport rules", () => {
  it("honours prefers-reduced-motion for every animation the screens use", () => {
    const animated = [...NIGHT_CSS.matchAll(/animation:\s*([\w-]+)/g)].map((m) => m[1]!);
    expect(animated.length).toBeGreaterThan(5);
    expect(NIGHT_CSS).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    const reduced = [
      ...NIGHT_CSS.matchAll(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/g),
    ]
      .map((m) => m[1])
      .join("\n");
    for (const selector of [".sd-pi", ".sd-main", ".sd-sk", ".sd-spin", ".sd-scrim", ".sd-sheet"]) {
      expect(reduced, `${selector} animation is not switched off`).toContain(selector);
    }
    expect(reduced).toMatch(/\.sd-bgl,[\s\S]*transition:\s*none/);
    expect(GLOBALS_CSS).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });

  it("has no photograph drift: no Ken Burns, no pop, no stagger, no delay", () => {
    expect(NIGHT_CSS).not.toMatch(/@keyframes (kb|pop|rise|fadein|fillseg)\b/);
    expect(NIGHT_CSS).not.toMatch(/animation:\s*(kb|pop|rise|fadein|fillseg)\b/);
    expect(NIGHT_CSS).not.toMatch(/animation-delay/);
    expect(NIGHT_CSS).not.toMatch(/nth-child[^{]*\{[^}]*animation/);
    expect(NIGHT_CSS).not.toMatch(/\.sd-main\s*>\s*\*/);
  });

  it("loops only the spinner and the skeleton pulse", () => {
    const infinite = [
      ...NIGHT_CSS.matchAll(/([^{}]+)\{[^{}]*animation:[^;{}]*infinite[^;{}]*;/g),
    ].map((m) => m[1]!.trim());
    expect(infinite.sort()).toEqual([".sd-sk", ".sd-spin"]);
  });

  it("takes every duration and curve from the motion tokens", () => {
    const declarations = [...NIGHT_CSS.matchAll(/\b(?:animation|transition)\s*:([^;]+);/g)].map(
      (m) => m[1]!,
    );
    expect(declarations.length).toBeGreaterThan(10);
    for (const value of declarations) {
      const withoutTokens = value.replace(/var\([^)]*\)/g, "");
      expect(withoutTokens, `raw duration in: ${value}`).not.toMatch(/\d+(\.\d+)?m?s\b/);
      expect(withoutTokens, `raw curve in: ${value}`).not.toMatch(/cubic-bezier/);
    }
    for (const name of [
      "duration-press",
      "duration-ui",
      "duration-sentence",
      "duration-enter",
      "duration-sheet",
      "duration-photo",
      "duration-settle",
      "ease-out",
      "ease-standard",
    ]) {
      expect(tokenValue(name), `--${name} is not declared`).toBeDefined();
    }
    expect(tokenValue("duration-press")).toBe("100ms");
    expect(tokenValue("duration-ui")).toBe("180ms");
    expect(tokenValue("duration-enter")).toBe("320ms");
    expect(tokenValue("duration-photo")).toBe("800ms");
    expect(tokenValue("duration-sheet")).toBe("320ms");
    expect(tokenValue("ease-out")).toBe("cubic-bezier(0.22, 1, 0.36, 1)");
    expect(tokenValue("ease-standard")).toBe("cubic-bezier(0.2, 0, 0, 1)");
  });

  it("enters a screen as one block: opacity and an 8px rise, no blur, no per-child delay", () => {
    expect(NIGHT_CSS).toMatch(
      /@keyframes enter\s*\{[^}]*opacity:\s*0[^}]*translate3d\(0,\s*8px,\s*0\)/,
    );
    expect(NIGHT_CSS).toMatch(
      /\.sd-main\s*\{[^}]*animation:\s*enter var\(--duration-enter\) var\(--ease-out\)/,
    );
    expect(NIGHT_CSS).not.toMatch(/@keyframes enter[^@]*blur/);
  });

  it("fades a new sentence in with opacity only", () => {
    expect(NIGHT_CSS).toMatch(
      /\.s-validate \.sd-main\s*\{[^}]*animation:\s*fade var\(--duration-sentence\)/,
    );
    expect(NIGHT_CSS).toMatch(
      /@keyframes fade\s*\{\s*from\s*\{\s*opacity:\s*0;\s*\}\s*to\s*\{\s*opacity:\s*1;\s*\}\s*\}/,
    );
  });

  it("settles the photograph once, only on the screens that hold still, never on sentences", () => {
    expect(NIGHT_CSS).toMatch(/@keyframes settle\s*\{[^}]*scale\(1\.05\)[^}]*\}[^}]*scale\(1\)/);
    const rule =
      /((?:\.s-[a-z]+ \.sd-bgl\.on \.sd-pi,?\s*)+)\{[^}]*animation:\s*settle var\(--duration-settle\) var\(--ease-out\) both/.exec(
        NIGHT_CSS,
      );
    expect(rule, "settle rule not found").not.toBeNull();
    expect(rule![1]).not.toContain(".s-validate");
    expect(rule![1]).toContain(".s-welcome");
    expect(rule![1]).toContain(".s-done");
    expect(NIGHT_CSS).not.toMatch(/settle[^;]*infinite/);
  });

  it("presses with scale(0.98), hovers with brightness only, never lifts", () => {
    expect(NIGHT_CSS).not.toMatch(/translateY\(-/);
    for (const control of [".sd-cta", ".sd-chip", ".sd-opt"]) {
      expect(NIGHT_CSS).toMatch(
        new RegExp(`${control.replace(".", "\\.")}:active\\s*\\{[^}]*scale\\(0\\.98\\)`),
      );
    }
    expect(NIGHT_CSS).toMatch(/\.sd-cta:hover\s*\{[^}]*brightness\(1\.1\)/);
  });

  it("slides the consent sheet up from 24px on phones and scales it on desktop", () => {
    expect(NIGHT_CSS).toMatch(/@keyframes sheet-up\s*\{[^}]*translate3d\(0,\s*24px,\s*0\)/);
    expect(NIGHT_CSS).toMatch(
      /\.sd-sheet\s*\{[^}]*animation:\s*sheet-up var\(--duration-sheet\) var\(--ease-out\)/,
    );
  });

  it("pulses the skeleton gently", () => {
    expect(NIGHT_CSS).toMatch(/@keyframes pulse\s*\{[\s\S]*?opacity:\s*0\.72/);
    expect(NIGHT_CSS).toMatch(
      /\.sd-sk\s*\{[^}]*animation:\s*pulse var\(--duration-pulse\) ease-in-out infinite/,
    );
  });

  it("cuts every enter, sentence, sheet and settle animation in the lite tier", () => {
    expect(NIGHT_CSS).toMatch(
      /html\[data-lite\] \.sd \.sd-pi,[\s\S]*?html\[data-lite\] \.sd \.sd-main,[\s\S]*?html\[data-lite\] \.sd \.sd-sheet,[\s\S]*?html\[data-lite\] \.sd \.sd-scrim\s*\{[^}]*animation:\s*none/,
    );
  });

  it("never runs a drift on the sentence screens", () => {
    expect(NIGHT_CSS).not.toMatch(/\.s-validate[^{]*\.sd-pi\s*\{[^}]*animation:(?!\s*none)/);
  });

  it("keeps 100dvh fallbacks beside every 100vh and the short-screen rule", () => {
    expect(NIGHT_CSS).toMatch(/min-height:\s*100vh;\s*min-height:\s*100dvh/);
    expect(NIGHT_CSS).toMatch(/height:\s*100vh;\s*height:\s*100dvh/);
    expect(NIGHT_CSS).toMatch(/@media \(max-height:\s*560px\)/);
  });

  it("gives every focusable element one light ring, and never removes it on controls", () => {
    expect(GLOBALS_CSS).toMatch(
      /:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--color-focus\)/,
    );
    expect(NIGHT_CSS).toMatch(
      /\.sd-cta:focus-visible[^{]*\{[^}]*outline:\s*2px solid var\(--color-ink-a90\)/,
    );
  });

  it("hides the page scrollbar and thins it only inside text boxes and the consent sheet", () => {
    expect(NIGHT_CSS).toMatch(/html,\s*body,\s*\.sd,\s*\.sd-body\s*\{[^}]*scrollbar-width:\s*none/);
    // `scrollbar-width` disables the webkit styling (and Windows Chromium then draws arrow
    // buttons), so it may appear only inside the fallback @supports block.
    const fallback =
      /@supports not selector\(::-webkit-scrollbar\)\s*\{([\s\S]*?)\n\}/.exec(NIGHT_CSS)?.[1] ?? "";
    expect(fallback).toMatch(/\.sd-ta[\s\S]*scrollbar-width:\s*thin/);
    expect(fallback).toMatch(/\.sd-sbody[\s\S]*scrollbar-width:\s*thin/);
    const outside = NIGHT_CSS.replace(fallback, "");
    expect(outside.match(/scrollbar-width:\s*thin/g) ?? []).toHaveLength(0);
    for (const target of [String.raw`\.sd-ta`, String.raw`\.sd-sbody`]) {
      expect(NIGHT_CSS).toMatch(
        new RegExp(target + String.raw`::-webkit-scrollbar-button\s*\{[^}]*display:\s*none`),
      );
      expect(NIGHT_CSS).toMatch(
        new RegExp(target + String.raw`::-webkit-scrollbar\s*\{[^}]*width:\s*6px`),
      );
    }
  });

  it("puts spare height above the answers and keeps system headings smaller than the hero", () => {
    expect(NIGHT_CSS).toMatch(
      /\.sd-body > fieldset,\s*\.sd-body > \.sd-opts\s*\{[^}]*margin-top:\s*auto/,
    );
    expect(NIGHT_CSS).toMatch(
      /\.sd-hd h1\.st,\s*\.sd-hd h2\.st\s*\{[^}]*font-size:\s*30px[^}]*line-height:\s*1\.15/,
    );
    expect(NIGHT_CSS).toMatch(/\.sd-hd \.sd-sub\.st\s*\{[^}]*font-size:\s*16px/);
    expect(NIGHT_CSS).toMatch(
      /min-width:\s*720px\)\s*\{\s*\.sd-hd h1\.st,\s*\.sd-hd h2\.st\s*\{[^}]*font-size:\s*44px/,
    );
  });
});

describe("the old system is gone", () => {
  it("has no brutalist tokens, grain overlay or monospace role left", () => {
    expect(GLOBALS_CSS).not.toMatch(/shadow-brutal|--font-mono|paper-grain|--color-answer-/);
    expect(NIGHT_CSS).not.toMatch(/shadow-brutal|paper-grain/);
  });
});

describe("touch, viewport and platform details", () => {
  it("removes the tap delay and tap flash on every interactive control", () => {
    expect(NIGHT_CSS).toMatch(
      /\.sd button,[\s\S]*?\.sd textarea[\s\S]*?\{[^}]*touch-action:\s*manipulation/,
    );
    expect(NIGHT_CSS).toMatch(/-webkit-tap-highlight-color:\s*transparent/);
  });

  it("pads the brand row, panels, pinned footer area and sheet with the safe-area insets", () => {
    for (const side of ["t", "r", "b", "l"]) {
      expect(NIGHT_CSS).toContain(`--sa-${side}: env(safe-area-inset-`);
    }
    expect(NIGHT_CSS).toMatch(/\.sd-top\s*\{[^}]*var\(--sa-t\)/);
    expect(NIGHT_CSS).toMatch(/\.sd-main\s*\{[^}]*var\(--sa-b\)/);
    expect(NIGHT_CSS).toMatch(/\.sd-sheetfoot\s*\{[^}]*var\(--sa-b\)/);
    expect(LAYOUT_TSX).toMatch(/viewportFit:\s*"cover"/);
  });

  it("contains overscroll on the validation screens so a pull cannot reload mid-batch", () => {
    expect(NIGHT_CSS).toMatch(/\.s-validate,[\s\S]*?overscroll-behavior-y:\s*contain/);
    expect(NIGHT_CSS).toMatch(/html:has\(\.s-validate\)\s*\{[^}]*overscroll-behavior-y:\s*contain/);
  });

  it("keeps pinch-zoom enabled", () => {
    expect(LAYOUT_TSX).toMatch(/maximumScale:\s*5/);
    expect(LAYOUT_TSX).not.toMatch(/userScalable:\s*false/);
  });
});

describe("lite tier and reduced transparency", () => {
  it("keeps backdrop-filter to the large panels and the consent scrim only", () => {
    const blurs = [...NIGHT_CSS.matchAll(/([^{}]+)\{[^}]*backdrop-filter:\s*blur/g)].map((m) =>
      m[1]!.trim(),
    );
    expect(blurs).toHaveLength(2);
    expect(blurs.join(" ")).toMatch(/\.sd-main/);
    expect(blurs.join(" ")).toMatch(/\.sd-scrim/);
  });

  it("replaces the SVG grain filter with a pre-rendered tile of under 20 KB", () => {
    expect(NIGHT_CSS).toMatch(/\.sd-grain\s*\{[^}]*background-image:\s*url\("\/grain\.png"\)/);
    expect(NIGHT_CSS).not.toMatch(/mix-blend-mode/);
    expect(statSync(resolve(ROOT, "public/grain.png")).size).toBeLessThan(20 * 1024);
    expect(read("src/components/night/backdrop.tsx")).not.toMatch(/feTurbulence/);
  });

  it("switches off grain, blur, drift and cross-fade in the lite tier and for reduced transparency", () => {
    for (const rule of [
      /html\[data-lite\] \.sd-grain\s*\{[^}]*display:\s*none/,
      /html\[data-lite\] \.sd\.sd \.sd-main,\s*html\[data-lite\] \.sd\.sd \.sd-scrim\s*\{[^}]*backdrop-filter:\s*none/,
      /html\[data-lite\] \.sd \.sd-bgl\.on \.sd-pi,[\s\S]*?\{[^}]*animation:\s*none/,
      /html\[data-lite\] \.sd-bgl,[\s\S]*?\{[^}]*transition:\s*none/,
      /@media \(prefers-reduced-transparency: reduce\)/,
    ]) {
      expect(NIGHT_CSS).toMatch(rule);
    }
  });

  it("uses will-change only while the cross-fade runs", () => {
    expect(NIGHT_CSS.match(/will-change/g) ?? []).toHaveLength(1);
    expect(NIGHT_CSS).toMatch(/\.sd-bgs\.fading \.sd-bgl\s*\{[^}]*will-change:\s*opacity/);
  });

  it("allows the two image qualities the backdrop requests, and no inline script is needed", () => {
    expect(read("next.config.ts")).toMatch(/qualities:\s*\[40,\s*75\]/);
    expect(read("next.config.ts")).toMatch(/script-src 'self' 'unsafe-inline'/);
  });
});

describe("no glass surface keeps its blur under lite or reduced transparency", () => {
  /** CSS specificity as [ids, classes/attributes/pseudo-classes, elements] packed into a number. */
  function specificity(selector: string): number {
    const text = selector.replace(/::?[a-z-]+\([^)]*\)/g, "").trim();
    const ids = (text.match(/#[\w-]+/g) ?? []).length;
    const classes = (text.match(/\.[\w-]+|\[[^\]]*\]|:[a-z-]+/g) ?? []).length;
    const elements = (text.replace(/\[[^\]]*\]/g, "").match(/(^|[\s>+~])[a-z][\w-]*/g) ?? [])
      .length;
    return ids * 10_000 + classes * 100 + elements;
  }

  const rules = [...NIGHT_CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1]!.split(",").map((x) => x.trim()),
    body: m[2]!,
  }));
  const blurSelectors = rules
    .filter((r) => /backdrop-filter:\s*blur/.test(r.body))
    .flatMap((r) => r.selectors);
  const noneRules = rules.filter((r) => /backdrop-filter:\s*none/.test(r.body));
  const lastCompound = (selector: string) => selector.split(/\s+/).pop()!;

  it("finds the glass surfaces: welcome, done, status (done), error and the consent scrim", () => {
    expect(new Set(blurSelectors)).toEqual(
      new Set([
        ".s-welcome .sd-main",
        ".s-done .sd-main",
        ".s-end .sd-main",
        ".s-error .sd-main",
        ".sd-scrim",
      ]),
    );
  });

  it.each([
    ["the lite tier", (selector: string) => selector.startsWith("html[data-lite]")],
    [
      "prefers-reduced-transparency",
      (selector: string) =>
        !selector.startsWith("html[data-lite]") && selector.startsWith(".sd.sd"),
    ],
  ])("%s out-specifies every blurred surface with a backdrop-filter: none rule", (_name, pick) => {
    const overriding = noneRules.flatMap((r) => r.selectors).filter(pick);
    expect(overriding.length).toBeGreaterThan(0);
    for (const blurred of blurSelectors) {
      const beaten = overriding.some(
        (none) =>
          lastCompound(none) === lastCompound(blurred) && specificity(none) > specificity(blurred),
      );
      expect(beaten, `${blurred} keeps its blur`).toBe(true);
    }
  });

  it("only draws a solid panel behind the narrow-layout glass, not the desktop title card", () => {
    expect(NIGHT_CSS).toMatch(
      /@container \(max-width: 719px\)\s*\{[\s\S]*?\.s-welcome \.sd-main[\s\S]*?--color-panel-solid/,
    );
  });
});

describe("layout stability, reveals and the thank-you route", () => {
  it("top-anchors the sentence column from the 720px container up, so nothing above moves", () => {
    const block =
      [...NIGHT_CSS.matchAll(/@container \(min-width:\s*720px\)\s*\{([\s\S]*?)\n\}\n/g)]
        .map((m) => m[1]!)
        .find((text) => text.includes(".s-validate .sd-main")) ?? "";
    expect(block).toMatch(
      /\.s-validate \.sd-main\s*\{[^}]*margin:\s*0 auto[^}]*padding:\s*clamp\(56px,\s*14vh,\s*150px\) 48px 18px[^}]*justify-content:\s*flex-start/,
    );
    expect(block).not.toMatch(/\.s-validate \.sd-main\s*\{[^}]*margin:\s*auto;/);
  });

  it("reveals conditional blocks with height and opacity, clipping inside a padded inner element", () => {
    expect(NIGHT_CSS).toMatch(
      /@keyframes reveal\s*\{[\s\S]*?grid-template-rows:\s*0fr[\s\S]*?grid-template-rows:\s*1fr/,
    );
    expect(NIGHT_CSS).toMatch(
      /\.sd-rv\s*\{[^}]*display:\s*grid[^}]*animation:\s*reveal var\(--duration-reveal\) var\(--ease-out\)/,
    );
    expect(NIGHT_CSS).toMatch(
      /\.sd-rvi\s*\{[^}]*overflow:\s*hidden[^}]*min-height:\s*0[^}]*padding:\s*6px[^}]*margin:\s*-6px/,
    );
    expect(tokenValue("duration-reveal")).toBe("300ms");
    expect(NIGHT_CSS).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.sd-rv/);
    expect(NIGHT_CSS).toMatch(/html\[data-lite\] \.sd \.sd-rv/);
  });

  it("keeps the progress segments transitioning on a fill element, never entering", () => {
    expect(NIGHT_CSS).toMatch(
      /\.sd-seg::after\s*\{[^}]*scaleX\(0\)[^}]*transition:\s*transform var\(--duration-enter\) var\(--ease-out\)/,
    );
    expect(NIGHT_CSS).toMatch(/\.sd-seg\.done::after\s*\{[^}]*scaleX\(1\)/);
    expect(NIGHT_CSS).not.toMatch(/animation:\s*fillseg/);
  });

  it("draws the thank-you route from a FINAL base state, with the start state in the keyframes", () => {
    const base = (selector: string) =>
      new RegExp(`${selector.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`).exec(NIGHT_CSS)?.[1] ?? "";
    expect(base(".sd-route .rmask")).toContain("stroke-dashoffset: 0");
    expect(base(".sd-route .ripple")).toContain("opacity: 0");
    expect(base(".sd-route .dot")).not.toMatch(/opacity|scale\(0\)/);
    expect(NIGHT_CSS).toMatch(/@keyframes draw\s*\{\s*from\s*\{\s*stroke-dashoffset:\s*1/);
    expect(NIGHT_CSS).toMatch(/@keyframes land\s*\{\s*from\s*\{[^}]*scale\(0\)/);
    expect(NIGHT_CSS).toMatch(/@keyframes dotbeat/);
    expect(tokenValue("duration-route")).toBe("1000ms");
    expect(tokenValue("delay-route")).toBe("150ms");
    expect(tokenValue("delay-pin")).toBe("1050ms");
    expect(tokenValue("duration-pin")).toBe("220ms");
    expect(tokenValue("delay-ripple")).toBe("1150ms");
    expect(tokenValue("duration-ripple")).toBe("900ms");
    expect(tokenValue("delay-beat")).toBe("1150ms");
    expect(tokenValue("duration-beat")).toBe("400ms");
    expect(tokenValue("delay-thanks")).toBe("750ms");
    expect(NIGHT_CSS).toMatch(
      /\.s-thanks \.sd-main\s*\{[^}]*animation:\s*enter var\(--duration-enter\) var\(--ease-out\) var\(--delay-thanks\)/,
    );
    expect(NIGHT_CSS).toMatch(
      /@container \(min-width: 720px\)\s*\{\s*\.sd-route\s*\{[^}]*right:\s*0[^}]*width:\s*58%[^}]*height:\s*100%/,
    );
  });

  it("kills the route and the wordmark beat under reduced motion and in the lite tier", () => {
    expect(NIGHT_CSS).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.sd-route \*[^}]*\.sd-brand i[^}]*animation:\s*none/,
    );
    expect(NIGHT_CSS).toMatch(/html\[data-lite\] \.sd \.sd-route \*[^}]*animation:\s*none/);
  });

  it("takes the route colours from tokens", () => {
    for (const name of ["color-route-walk", "color-route-ride", "color-ripple", "filter-route"]) {
      expect(tokenValue(name), `--${name}`).toBeDefined();
    }
    expect(tokenValue("color-ripple")).toBe("#7fa9ff");
  });
});

describe("the quiet option and the effort acknowledgement", () => {
  it("makes cannot-evaluate a compact centred pill with an inline badge shown only when selected", () => {
    expect(NIGHT_CSS).toMatch(
      /\.sd-opt\.skip\s*\{[^}]*justify-self:\s*center[^}]*width:\s*auto[^}]*padding:\s*0 20px 0 14px/,
    );
    expect(NIGHT_CSS).toMatch(/\.sd-opt\.skip\s*\{[^}]*min-height:\s*44px/);
    expect(NIGHT_CSS).toMatch(
      /\.sd-opt\.skip \.sd-chk\s*\{[^}]*position:\s*static[^}]*display:\s*none/,
    );
    expect(NIGHT_CSS).toMatch(/\.sd-opt\.skip\.on \.sd-chk\s*\{[^}]*display:\s*flex/);
    expect(NIGHT_CSS).toMatch(
      /\.sd-opt\.on\.skip\s*\{[^}]*--color-tone-skip-tint[^}]*box-shadow:\s*none/,
    );
  });

  it("has ONE outline: the question mark is a bare glyph, and the badge replaces it when selected", () => {
    const tail = NIGHT_CSS.slice(NIGHT_CSS.lastIndexOf(".sd-tgl[aria-expanded"));
    expect(tail).toMatch(
      /\.sd-opt\.skip \.sd-ic,\s*\.sd-opt\.skip\.on \.sd-ic\s*\{[^}]*width:\s*20px[^}]*background:\s*none[^}]*box-shadow:\s*none/,
    );
    expect(tail).toMatch(/\.sd-opt\.skip \.sd-ic svg\s*\{[^}]*width:\s*18px/);
    expect(tail).toMatch(/\.sd-opt\.skip\.on \.sd-ic\s*\{[^}]*display:\s*none/);
    expect(tail).toMatch(/\.sd-opt\.skip \.sd-chk\s*\{[^}]*order:\s*-1[^}]*margin:\s*0/);
    expect(NIGHT_CSS).toMatch(/\.sd-opt\.skip\s*\{[^}]*padding:\s*0 20px 0 14px/);
  });

  it("shows the open translation toggle in white", () => {
    expect(NIGHT_CSS).toMatch(
      /\.sd-tgl\[aria-expanded="true"\]\s*\{[^}]*color:\s*var\(--color-on-accent\)/,
    );
  });

  it("glints the just-completed segment once, and colours a translated one with the effort token", () => {
    expect(NIGHT_CSS).toMatch(
      /\.sd-seg\.glint::before\s*\{[^}]*animation:\s*glint var\(--duration-glint\) var\(--ease-out\) var\(--delay-glint\) both/,
    );
    expect(NIGHT_CSS).not.toMatch(/glint[^;]*infinite/);
    expect(NIGHT_CSS).toMatch(/@keyframes glint\s*\{\s*to\s*\{\s*transform:\s*translateX\(100%\)/);
    expect(tokenValue("duration-glint")).toBe("700ms");
    expect(tokenValue("color-effort")).toBe("var(--color-brand-dot)");
    expect(tokenValue("color-brand-dot")).toBe("#6fa0ff");
    expect(NIGHT_CSS).toMatch(/\.sd-seg\.done\.tr::after\s*\{[^}]*--color-effort/);
  });

  it("never colours the effort by the rating: no rating appears in the progress or the effort kind", () => {
    const progress =
      read("src/components/validation/progress-row.tsx") + read("src/components/ui/progress.tsx");
    expect(progress).not.toMatch(/evaluation|correct_natural|correct_unnatural|incorrect/i);
    expect(read("src/lib/validation/effort.ts")).not.toMatch(/evaluation/);
    // The lavender is deliberately none of the four rating colours.
    const lavender = tokenValue("color-effort-fix");
    expect(lavender).toBe("#b9a6ff");
    for (const rating of ["tone-ok", "tone-warn", "tone-bad", "tone-skip"]) {
      expect(tokenValue(`color-${rating}`)).not.toBe(lavender);
    }
    expect(NIGHT_CSS).toMatch(/\.sd-seg\.done\.fx::after\s*\{[^}]*--color-effort-fix/);
  });

  it("swells the finished segment once and shows the thanks line for 2.2 s, alternating A/B", () => {
    expect(NIGHT_CSS).toMatch(
      /\.sd-seg\.swell\s*\{[^}]*animation:\s*swell var\(--duration-swell\)/,
    );
    expect(NIGHT_CSS).toMatch(/@keyframes swell\s*\{\s*40%\s*\{\s*transform:\s*scaleY\(2\.6\)/);
    expect(tokenValue("duration-swell")).toBe("600ms");
    expect(tokenValue("duration-thanks")).toBe("2200ms");
    expect(tokenValue("color-nudge")).toBe("#9dbeff");
    expect(tokenValue("color-nudge-fix")).toBe("#cdbfff");
    // the thanks line sits BELOW the progress row; it must never overlay the bars
    expect(NIGHT_CSS).toMatch(/\.sd-cnt \.t\s*\{[^}]*top:\s*calc\(100% \+ 10px\)/);
    for (const side of ["a", "b"]) {
      expect(NIGHT_CSS).toMatch(
        new RegExp(`\\.sd-cnt\\.thx-${side} \\.t\\s*\\{[^}]*thx${side.toUpperCase()}`),
      );
    }
    expect(NIGHT_CSS).toMatch(/\.sd-cnt\.fx \.t\s*\{[^}]*--color-nudge-fix/);
    expect(NIGHT_CSS).not.toMatch(/thx[AB][^;]*infinite/);
  });

  it("cuts the swell and the thanks line under reduced motion and in the lite tier", () => {
    expect(NIGHT_CSS).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.sd-seg\.swell,\s*\.sd-cnt \.n,\s*\.sd-cnt \.t\s*\{[^}]*animation:\s*none/,
    );
    expect(NIGHT_CSS).toMatch(
      /html\[data-lite\] \.sd \.sd-seg\.swell,\s*html\[data-lite\] \.sd \.sd-cnt \.n,\s*html\[data-lite\] \.sd \.sd-cnt \.t\s*\{[^}]*animation:\s*none/,
    );
  });

  it("cuts the glint under reduced motion and in the lite tier", () => {
    expect(NIGHT_CSS).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.sd-seg\.glint::before[^}]*animation:\s*none/,
    );
    expect(NIGHT_CSS).toMatch(
      /html\[data-lite\] \.sd \.sd-seg\.glint::before[^}]*animation:\s*none/,
    );
  });
});
