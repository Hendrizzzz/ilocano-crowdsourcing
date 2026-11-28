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
- **Motion.** One restrained system, see the Motion section below: stillness by default, short, no
  stagger, no bounce, no blur.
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
| 6 | Staggered entrance motion rejected; 100–180ms transitions only | One 320 ms block-level enter and an 800 ms photograph cross-fade; the earlier Ken Burns drift, 1 s staggered rise and pop bounce were removed; all disabled under reduced motion and in the lite tier |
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

## Motion

Stillness by default. Motion only explains a state change, is short, never staggers, never blurs, never
bounces, and never loops except the spinner and the skeleton pulse. The old Ken Burns drift (34 s
infinite), the 1 s staggered rise (0.08 to 0.48 s delays), the 1.2 s brand fade, the icon pop bounce, the
1.1 s progress fill and the translateY button lift were all removed.

| Token | Value | Use |
| --- | --- | --- |
| `--duration-press` | 100 ms | A pressed control (`scale(0.98)`) |
| `--duration-ui` | 180 ms | Selection, toggles, hover, enabled/disabled, scrim fade |
| `--duration-sentence` | 160 ms | A new sentence appears (opacity only) |
| `--duration-enter` | 320 ms | A screen's main block enters (opacity, 8 px rise) |
| `--duration-sheet` | 320 ms | Consent sheet in (24 px slide on phones, `scale(0.98)` fade on desktop) |
| `--duration-photo` | 800 ms | Backdrop cross-fade (`--ease-standard`) |
| `--duration-settle` | 2400 ms | The one-shot photo settle, `scale(1.05)` to `1`, once |
| `--duration-spin` / `--duration-pulse` | 800 ms / 1600 ms | The two permitted loops (pulse is opacity 1 to 0.72) |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Enter and exit |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | State change |

Rules: the welcome, welcome-back, thank-you and status/error screens enter as ONE block (no per-child
delay, static brand) and their photograph settles once; sentence screens have no photograph motion and the
new sentence is replaced at once and only fades in over 160 ms; hover is brightness only; the focus ring
appears without animation; closing the sheet is instant. `prefers-reduced-motion` and the lite tier cut
every animation above (no settle, enter, sentence fade or sheet motion) and keep the non-motion cues
(selected state, progress change). `tests/unit/design-system.test.ts` enforces all of this.

### Selection, reveals, anchoring, progress and the thank-you route

- **A selected rating is unmistakable and not colour-only.** The card gets a tone tint (`--color-tone-*-tint`,
  16% / 14% for the grey one), a 1 px tone border plus a 1 px ring in the same colour
  (`--shadow-sel-*`), a 4 px halo on the icon, a 700 label, and a 20 px check badge that scales and fades
  in over `--duration-ui`. The group gets `has-sel` and every other answer recedes to opacity 0.58.
  `aria-pressed` is unchanged. The badge sits before the label in the DOM.
- **No layout jump.** From the 720 px container up the sentence column is top-anchored
  (`padding-top: clamp(56px, 14vh, 150px)`, `justify-content: flex-start`), so the correction box,
  translation boxes and alerts only extend the page downward. On phones the answers stay bottom-anchored
  in the thumb zone and the free space is consumed smoothly.
- **Reveals.** The correction field, translation boxes, save alert and retry notice open with a height and
  opacity animation (`--duration-reveal`, 300 ms, `--ease-out`; a grid `0fr` to `1fr` track with a clipped,
  padded inner element so focus rings are not cut). This is a mount animation only: closing is instant,
  because the blocks are unmounted. Reduced motion and the lite tier show them instantly.
- **Progress persists.** The segments and count live outside the per-sentence form, so the same elements
  stay mounted and the filling segment transitions (scaleX over `--duration-enter`, `--ease-out`); the
  completed ones stay full. The first sentence starts in its active state with no entrance animation, and
  the accessible name ("Sentence N of 5") updates in place.
- **Thank-you route** (finished screen only). A decorative, `aria-hidden` SVG route (dotted walk, solid
  ride, dotted walk) draws itself and lands on a blue pin, in the language of the Sadino route cards. The
  base style is the FINAL state and the keyframes carry the start, so reduced motion and the lite tier show
  the finished route. Timings: draw 150 ms to 1150 ms (1000 ms `--ease-standard`), pin lands at 1050 ms
  (220 ms), ripple at 1150 ms (900 ms, once), the wordmark's blue dot beats at 1150 ms (400 ms, once), and
  the text block and buttons enter at 750 ms (320 ms). Everything settles by about 1.4 s and the buttons
  never wait for it. Phone: the SVG spans the top 66%; from the 720 px container up it is the right 58%,
  full height.

### The quiet option, unselecting, and effort acknowledgement

- **Cannot confidently evaluate** is a compact centred pill (auto width, 44 px tall, grey border and tint,
  no halo and no full-width bar) with ONE outline: the "?" is a bare 18 px glyph with no ring, circle or
  background. When selected the "?" is hidden and the check badge takes its place on the left (padding 14 px
  left, 20 px right).
- **Tapping the selected rating unselects it**: `aria-pressed` goes off, `has-sel` is removed and Next is
  disabled again. A typed correction draft is kept (hidden) and restored when a correction rating
  (unnatural or incorrect) is chosen again; the must-differ rule still applies to it. An untouched
  prefill is not a draft, so it is simply prefilled again.
- **The effort moment.** When a sentence is completed with extra effort the just-finished progress segment
  sweeps (the 700 ms glint) and swells once (`scaleY` to 2.6 at 40% of 600 ms), and for about 2.2 s the
  a short thanks line fades in just below the progress row, right-aligned (never over the bars; the count stays). Plain sentences get no
  moment. The kind is decided by `effortKind` in `src/lib/validation/effort.ts`:
  - `tr` if either translation box has text (whatever the rating);
  - `fx` if the submitted correction truly differs from the original sentence (trimmed, with the server's
    whitespace normalisation, case significant);
  - `both` if both.
  A correction is acknowledged only when the text really differs, so a no-op edit is never rewarded (the
  form also keeps Next disabled for one).
- **Colours** (neutral to the rating, deliberately none of the four rating colours): a translated segment
  is Sadino blue (`--color-effort`, `#6FA0FF`), also for `both`; a corrected segment is soft lavender
  (`--color-effort-fix`, `#B9A6FF`). The thanks line is `#9DBEFF` (`--color-nudge`), lavender
  `#CDBFFF` for a pure correction. Lines: "Thanks for translating", "Thanks for the correction", "Thanks
  for the extra detail" (both). The line is `aria-hidden` and visual only; the polite live region is
  unchanged. Alternating `thx-a`/`thx-b` classes share identical keyframes so back-to-back moments
  restart. Nothing is shown when stepping back or restoring (there is no Back).
- **Reduced motion and the lite tier** show no glint, swell or thanks animation; the segment colours on
  finished segments stay.
- **Thank-you line** is unchanged: "N sentences rated" plus " · M translated" only when M is above zero
  (M counts translated sentences, `tr` and `both`). No correction counts, no leaderboard, no streaks.
- **Add translation is a toggle.** The link stays visible while the boxes are open (`aria-expanded`, white
  text when open). Pressing it while both boxes are blank closes them and focus stays on the link; if either
  box has text nothing destructive happens (boxes stay open, text kept). Escape inside a blank box closes
  both and returns focus to the link. There is no "Hide translation" button. Closing unmounts the boxes
  (the reveal animation is mount-only); blank boxes are never sent.
