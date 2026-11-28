# Performance, resilience and accessibility of advancing

How the Night interface behaves across slow and fast networks, weak and strong devices, and
different accessibility needs. Everything here is presentation: nothing changes what is saved, when
it is saved, or what the server accepts.

## 1. Advancing between sentences: two explicit steps

Answers are stored immutably and there is no Back, so a mis-tap on a one-tap rating would be
permanent. Advancing is therefore two steps: **choose** a rating (which only selects it, for every
kind of activation: mouse, touch, keyboard, assistive technology), then press **Next** (**Finish** on
the fifth sentence). Next is always visible in the pinned footer and carries the real `disabled`
attribute until the answer is valid: a rating is chosen and, for "Correct but sounds unnatural" and
"Incorrect", the prefilled correction has been edited to differ from the original (exact, trimmed,
case-sensitive). Because Next on a new sentence is disabled until a rating is chosen, a double-tap on
Next cannot skip a sentence, and a stray tap on a card only selects it. This replaced the earlier
auto-advance, its 400 ms confirm delay, and the 300 ms input guard, none of which are needed now.

The response is saved at the moment Next is pressed. No timer holds it (the owner invariant "the save
starts at submit time and is never held by a timer" holds). Then the prefetched next entry is revealed
at once with the photograph cross-fade (instant under reduced motion) and the progress segment
advances. The only timing left is what the screen does while the NEXT sentence has not arrived. It
lives in `src/lib/validation/entry-advance.ts` and is asserted through the exported constants.

| Constant | Value | Meaning |
| --- | --- | --- |
| `NEXT_ENTRY_GRACE_MS` | 250 ms | If the prefetched next entry is not resolved, nothing changes for this long. |
| `NEXT_ENTRY_FAILURE_MS` | 10 000 ms | A wait this long becomes the failure card with Retry; a failed request never leaves a standing skeleton. |

If the prefetch is not there after 250 ms the layout-matched skeleton shows until it resolves. If the
prefetch failed outright, the existing fallback runs (drain the queue, navigate to position + 1). The
final entry has no transition; the finished screen's checkpoint still gates completion on drain plus
server verification. A parked save failure still blocks advancing, `beforeunload` still warns while saves
are pending, and every wait owns its own timers (a stale timer cannot touch a newer entry; unmount
cancels).

## 2. Accessibility of advancing

- Nothing auto-advances, so there is no WCAG 3.2.2 (On Input) change of context to manage, and the
  keyboard path is the same as the pointer path: select, then Next.
- A polite, visually hidden live region announces "Sentence N of M" after each reveal. Save failures
  use the existing `role="alert"`. `aria-pressed` stays on the cards.
- Focus moves only when the person asks: "Add translation" moves focus into the English box (and scrolls
  it into view with `block: "nearest"`). English has `enterkeyhint="next"` and sentence capitalisation;
  Filipino has `enterkeyhint="done"` and spellcheck stays off. No other focus is moved.
- The viewport declares `interactive-widget=resizes-content` so the pinned footer sits above the
  on-screen keyboard on Chrome for Android. iOS Safari handles the keyboard differently and must be
  checked on a real device.
- Reduced motion: no cross-fade, no rise, no photograph drift, and the sentence swaps instantly. The
  progress segment and count still change.

## 3. Presentation tiers

|                   | Normal                                                                    | Lite                                           | Data-Saver / 2g / slow-2g    |
| ----------------- | ------------------------------------------------------------------------- | ---------------------------------------------- | ---------------------------- |
| Photographs       | Yes, cross-fade, decoded before swap                                      | Yes, 640 px 1x/2x at quality 40, instant swap  | None; solid dark surface     |
| Preloading        | Next scene only, after the current one has decoded and the browser is idle | None                                           | None                         |
| Grain             | 128 px noise tile (11 KB PNG) at 0.14 opacity, no blend mode              | None                                           | None                         |
| `backdrop-filter` | Large panels (welcome / thank-you / status) and the consent scrim only    | None (solid panels)                            | None                         |
| Photograph drift  | Welcome, thank-you and status only                                        | None                                           | None                         |
| `will-change`     | Only while a cross-fade runs                                              | Never                                          | Never                        |

Lite is chosen when any of these is true: `navigator.connection.saveData`, `effectiveType` in
`slow-2g`/`2g`/`3g`, `deviceMemory <= 2`, `hardwareConcurrency <= 2`, or `prefers-reduced-data`. Data-Saver,
`slow-2g`, `2g` and `prefers-reduced-data` also drop the photographs. `prefers-reduced-transparency`
removes blur through CSS alone, and `prefers-reduced-motion` stops motion through CSS and an instant swap.
No signal means the normal tier.

Detection (`src/lib/presentation/tier.ts`, `TierProbe`) runs in an effect and sets `data-lite` and
`data-nophotos` on `<html>`; it needs no inline script, so the CSP is unchanged. The backdrop mounts no
photograph in the server HTML, so a Data-Saver user never requests one.

**Fingerprinting note.** Network type, Data-Saver, device memory and core count are fingerprinting-grade.
They are read in the browser and used only to toggle presentation. They are never sent, logged, stored
or put in any request, and the decision carries no reason, only two booleans. A test pins that only the
presentation module and its probe read those properties and that neither contains a network or storage
call. There is deliberately no `?lite=1` override in production code; the tier is unit-tested through an
injectable environment.

## 4. Touch and platform details

`touch-action: manipulation` and a transparent tap highlight on controls; text boxes at 16 px or more
(no iOS focus zoom); `viewport-fit=cover` with `env(safe-area-inset-*)` padding on the brand row, panels
and consent sheet; `overscroll-behavior-y: contain` on the validation screens so a pull cannot reload
mid-batch; pinch-zoom stays enabled.

## 5. Server pacing check

The shared limits live in `consume_public_rate_limit_v1` (fixed 5-minute buckets): `submit` 120 per batch
capability and 1800 per origin, `next_entry` 300 per attempt and 1800 per origin, `checkpoint` 300 / 1800,
`allocate` 60 per attempt and 600 per origin, `session_open` 300 / 1800. A participant needs at least a rating tap and a Next press per sentence, so a very fast honest pace is
about 1.5 s per sentence, roughly 200 sentences per window. Per batch capability that is 5 submits (limit
120, fine). Per origin it is about 200 submits and 200 prefetches (limit 1800). Per attempt it is about 200
prefetches (limit 300) and about 40 allocations (limit 60), so every limit holds with margin, and reading
an Ilocano sentence takes seconds anyway. Only a sustained pace under about 1 s per sentence would reach
the per-attempt prefetch and allocation buckets. buckets. The old flow's floor was about 2.3 s per sentence (about 130 per window). Limits were not
changed; a throttled prefetch falls back to the drain-and-navigate path and a throttled save retries.

## 6. Manual test matrix

Unit and DOM tests cover the logic; these need a person and a device.

| Scenario                          | What to check                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Throttled "Slow 3G"               | Welcome paints without a photograph request in the HTML; skeleton appears after the grace only; 10 s becomes the failure card with Retry |
| Offline mid-batch                 | Answer, go offline: answers kept, "Could not save." inline with Try again and Back; coming back online and Try again resumes |
| Low-end Android (2 GB / 2 cores)  | Lite tier: no grain or blur, instant swaps, smaller photographs                                           |
| iOS Safari                        | Safe areas (notch, home indicator), no focus zoom in text boxes, no pull-to-refresh mid-batch                                  |
| Keyboard only                     | Space/Enter on a card only selects it; Tab to Next and press it; consent sheet traps focus and Esc closes                           |
| Screen reader                     | "Sentence N of M" announced after each reveal; alert on save failure; focus never jumps                                        |
| Reduced motion / transparency     | No fade, rise or drift; solid panels; progress still changes                                                                   |
| 200 % text zoom                   | Layout scrolls vertically, nothing clipped sideways                                                                            |
| Landscape phone                   | Content scrolls; footer remains reachable                                                                                      |
