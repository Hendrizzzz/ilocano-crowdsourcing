# Design System — Night

This document records the resolved visual system, **including the directives of the previous
"Soft Neo-Brutalism" system that were deliberately reversed**. It exists so later changes build on a
decided system, and so a reviewer can see every place the project chose a design direction over a
documented earlier rule.

The tokens live in `src/styles/globals.css` inside a Tailwind v4 `@theme` block. That block **is**
the system: component code and `src/styles/night.css` contain no raw colour, radius, shadow,
gradient, filter, font name or easing. `tests/unit/design-system.test.ts` enforces that
mechanically, and enforces the type floors, the motion rules, the focus ring and the
viewport rules below.

The design reference is the approved Night component (full-bleed photograph, glass panels, IBM Plex
Sans, one blue). `night.css` copies its values exactly; the layout classes are prefixed `sd-` and are
scoped to the public-flow root (`.sd`), so they cannot leak into the researcher area.

---

## 1. What the system is

- **Substrate.** One dark substrate, `--color-night` (`#07090d`), behind a full-bleed Baguio
  photograph. The photograph is graded warm and desaturated (`--filter-photo`), darker again on the
  sentence screens (`--filter-photo-validate`), and scrimmed (`--gradient-scrim*`) so type is
  legible over any scene.
- **Glass.** Panels and cards are translucent (`--color-glass`, `--color-glass-panel`) with
  `backdrop-filter` blur. The one exception is the consent sheet, a light surface (`--color-sheet*`).
- **One accent.** `--color-accent` (`#0a5cff`) carries the primary action only.
- **Type.** IBM Plex Sans 400/500/600/700 through `next/font` (`--font-sans`). Large, tight-tracked
  display type on the public screens; a moderate scale in the researcher area.
- **Shape.** 18px controls, 16px fields, 20px list cards, 30px panels and sheet, pill chips.
- **Motion.** One easing (`--ease-soft`). A 1.4s photograph cross-fade between scenes, a 1s entrance
  rise, a slow drift on the welcome photograph, a pop on the selected level check. All are switched
  off under `prefers-reduced-motion`. There is no drift on the sentence screens.
- **Screens.** Welcome (level scale + "Agree and start" + consent link), the sentence screen
  (progress segments, sentence, three rating cards and a quiet "cannot confidently evaluate", an
  auto-growing correction box, optional translation boxes, a pinned footer), thank-you, and one
  glass status card for every other outcome (preparing, welcome back, closed, too many tries, busy,
  nothing left, 404, and so on).

The pages and their layouts:

| Route / state | Component |
| --- | --- |
| `/`, `/start` | `ScreeningForm` (welcome); "Welcome back" when a stored attempt exists (`LandingAction`) |
| Consent sheet | `ConsentSheet`, opened from the "consent" link; shows the unchanged versioned notice |
| `/validate`, `/validate/[batchId]` | `StartBatch`, `OwnedSessionGate`, `ValidationSessionRunner` |
| Sentence | `ValidationForm`, `RatingCards`, `EntryCard`, `BatchProgress` |
| Loading / transition | `ValidationSkeleton` |
| Status screens | `StatusScreen`; inline failures use the `sd-alert` pattern |
| Backdrop | `Backdrop` (root layout), driven by `stage-store.ts` |

The researcher area is **not** redesigned. It uses the same tokens through the existing utilities
(`bg-paper-raised`, `text-ink-muted`, `Card`, `Button`…), so it renders as flat dark panels. The
tokens named `paper*` keep their names for that reason and now hold dark values.

---

## 2. Directives reversed from Soft Neo-Brutalism

| # | Previous directive | Now |
| --- | --- | --- |
| 1 | Single **light** warm substrate; no dark substrate token | **Dark substrate** (`--color-night`) behind a photograph |
| 2 | Hard zero-blur offset shadows, 2px ink borders everywhere | One-pixel `--color-line` borders; soft glow shadows only on the primary button and panels (`--shadow-*`) |
| 3 | No gradients | **Gradients are allowed as scrims and vignette** over the photograph (`--gradient-*`), nowhere else |
| 4 | No translucency / `backdrop-blur` on content | **Translucent glass panels with backdrop blur**, on the large panels and the consent scrim only; cards, chips and fields use solid semi-opaque surfaces |
| 5 | Paper-grain overlay at 0.035 | A film-grain layer on the photograph: a pre-rendered 128 px noise tile (`public/grain.png`) at 0.14 opacity, no blend mode, absent in the lite tier |
| 6 | Staggered entrance motion rejected; 100–180ms transitions only | A 1s staggered entrance rise and a 1.4s photograph cross-fade, all disabled under reduced motion |
| 7 | Pill buttons rejected; 10px radius | Pill **chips**; 18px buttons; 30px panels |
| 8 | Display type capped at 5rem, uppercase tracking labels, monospace metadata | Larger display type (up to 92px on the welcome headline); IBM Plex Sans only; no monospace role |
| 9 | Archivo / Public Sans / JetBrains Mono | IBM Plex Sans only (the other families are removed) |
| 10 | 1rem floor on **all** reading copy | 1rem floor on the prose roles; the design's 13–15px captions, labels and fine print are allowed down to **13px**; form text stays at 16px or larger |
| 11 | **Answer neutrality: no colour on answer options** | See section 3 |
| 12 | Progress is not presented (owner decision) | The design shows five progress segments and an "n of 5" count (see the hand-back notes) |

Still in force from the earlier system: no timers, streaks, points, rates or confetti; touch targets
of at least 44px; no colour-only state; visible focus on everything; pinch-zoom never disabled; no
horizontal scrolling at 320px.

---

## 3. Research integrity: rating cards

A validator's answer is research data, so the cards are built by **one** function,
`ratingCardClasses(tone, selected)`, from one structure: the same surface, border, type and
selected treatment for all four. The only per-answer difference is the tone of the icon disc
(green, amber, red) and the quiet outline treatment of "cannot confidently evaluate", and both are
fixed per value. Selection is a neutral light highlight built from the ink ladder; the accent blue is
not reachable from a card. There is no per-card `className` parameter.

This **reverses the earlier rule that answers carry no colour**, at the design owner's direction.
Colour on a rating can still nudge a rater (green reads as "right"), and that is an open research
question for the thesis adviser, not a styling one. The test suite pins the structural guarantees
(identical structure, fixed order, no accent, tone confined to the icon disc), not that the colours
are free of effect.

Also unchanged: never sort the options so the agreeable one is first, and never give one option an
animation the others do not have.

---

## 4. Token groups

`--color-night`; the ink ladder `--color-ink` and `--color-ink-a10…a90`, with the roles
`--color-ink-muted`, `--color-line`, `--color-ring`, `--color-field`, `--color-focus`;
glass (`--color-glass*`, `--color-scrim`, `--color-foot`); accent (`--color-accent*`,
`--color-on-accent`); rating tones (`--color-tone-*`); the consent sheet (`--color-sheet*`);
status (`--color-status-*`); researcher surfaces (`--color-paper*`); type (`--font-sans`,
`--text-*`); radii (`--radius-*`); shadows (`--shadow-*`); photograph treatment
(`--filter-photo*`, `--gradient-*`); motion (`--ease-soft`, `--duration-*`).

Adding a token: put it in the `@theme` block with a comment saying what it is for, add a row to
section 2 if it contradicts the earlier system, and run `pnpm run verify`.

---

## 5. Accessibility contract

- Real `<button>`s with `aria-pressed` for levels and ratings; a real `<fieldset>`/`<legend>` for
  each group; the approved screening question stays available to assistive technology beside the
  visible legend.
- Hints use `role="status"`; failures use `role="alert"`; the skeleton is `role="status"` with
  `aria-busy`.
- The consent sheet is a modal dialog (`aria-modal`, labelled by its title): focus moves into it,
  Escape closes it, Tab stays inside it, the stage behind it is `inert`, and focus returns to the
  link that opened it.
- One global `:focus-visible` ring (2px, offset 3px, light) on every focusable element.
- Page scrollbars are hidden; 6px styled scrollbars (no arrow buttons) exist only inside text boxes
  and the consent sheet. `scrollbar-width` is used only in an `@supports not selector(::-webkit-scrollbar)`
  fallback, because it switches the webkit styling off and Windows Chromium then draws arrows.
- Thumb zone: on the sentence screen spare height opens between the sentence and the rating cards
  (`margin-top: auto` on the group), so answers sit low; the loading skeleton does the same.
- System messages (status, preparing, "Could not save.") use a 30px heading and 16px body on phone,
  44px and 20px from the 720px container width; Welcome, Welcome back and Thank you stay large.
- `100dvh` fallbacks beside every `100vh`, and the `max-height: 560px` short-screen rules.
- `prefers-reduced-motion` switches off every animation and shortens every transition.
- Advancing is two explicit steps: choosing a rating only selects it, and a primary Next button
  (Finish on the last sentence) is always shown in the pinned footer, really `disabled` until the
  answer is valid. Nothing ever auto-advances, and the save starts when Next is pressed.
- "Add translation" is the one place focus moves on its own: it moves into the English box
  (a user-initiated action) and scrolls it into view above the phone keyboard.

See `docs/PERFORMANCE-AND-RESILIENCE.md` for the two-step flow, the next-entry wait timings, the lite tier
(and why its signals never leave the browser), safe areas and the manual test matrix.

Correction rule (UI only): choosing "Correct but sounds unnatural" or "Incorrect" prefills the
correction box with the original sentence; Next is disabled until the trimmed text is non-empty and
differs from the trimmed original (exact, case-sensitive), with the hint "Edit the sentence to
continue." Server and domain validation are unchanged.
