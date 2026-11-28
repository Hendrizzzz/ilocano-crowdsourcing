# Performance, resilience and accessibility of advancing

How the Night interface behaves across slow and fast networks, weak and strong devices, and
different accessibility needs. Everything here is presentation: nothing changes what is saved, when
it is saved, or what the server accepts.

## 1. Advancing between sentences

The old fixed 1500 ms skeleton existed so nobody answers a sentence they have not registered. It was
never abuse protection (the server-side pacing buckets are). The purpose is kept by making the change
perceivable instead of making people wait. All numbers live in `src/lib/validation/entry-advance.ts`
and are asserted by tests through the exported constants.

| Constant | Value | Meaning |
| --- | --- | --- |
| `ENTRY_CONFIRM_MS` | 400 ms | A quick rating stays selected this long before it is saved; choosing another card or opening the translation boxes cancels it. Same constant as the old 420 ms auto-advance. |
| `NEXT_ENTRY_GRACE_MS` | 250 ms | If the prefetched next entry is not resolved, nothing changes for this long. |
| `ENTRY_INPUT_GUARD_MS` | 300 ms | Taps and Next presses stamped less than this after a new entry was painted are ignored. |
| `NEXT_ENTRY_FAILURE_MS` | 10 000 ms | A wait this long becomes the failure card with Retry; a failed request never leaves a standing skeleton. |

Flow: valid submit, the response is enqueued at once (unchanged); the prefetched next entry is revealed
immediately with the photograph cross-fade and the progress segment advancing. No skeleton in the normal
case. If the prefetch is not there after 250 ms the layout-matched skeleton shows until it resolves. If
the prefetch failed outright, the existing fallback runs (drain the queue, navigate to position + 1).
The final entry has no transition; the finished screen's checkpoint still gates completion on drain plus
server verification. A parked save failure still blocks advancing, `beforeunload` still warns while saves
are pending, and every wait owns its own timers (a stale timer cannot touch a newer entry; unmount
cancels).

**Input guard rule.** On a newly revealed entry the form records `performance.now()` after a double
`requestAnimationFrame` (the entry is painted), and compares an event's own `timeStamp` with it
(`inputGuardBlocks`). It is not a timer: a slow phone that delivers a tap late is not wrongly blocked, and
a double-tap aimed at the previous sentence cannot answer the new one. It is invisible: no disabled state,
no `aria-disabled`, no visual change. The first entry of a batch has no guard.

**Why a quick rating is saved after its 400 ms and not before.** A stored response is immutable, so the
save has to wait for the moment the participant can still change their mind. Choices that need Next (a
correction, or open translation boxes) save at Next.

## 2. Accessibility of advancing

- Auto-advance happens only for pointer or touch activation. A keyboard or assistive-technology
  activation (`click` with `detail === 0` and no `pointerType`) shows the primary Next button instead
  (WCAG 3.2.2 On Input). Ratings that need a correction are unchanged.
- A polite, visually hidden live region announces "Sentence N of M" after each reveal. Focus is never
  moved. Save failures use the existing `role="alert"`. `aria-pressed` stays on the cards.
- Reduced motion: no cross-fade, no rise, no photograph drift, and the sentence swaps instantly.
  The non-motion cues remain: the progress segment and count change, and the answered card stays
  selected for the confirm delay.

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
`allocate` 60 per attempt and 600 per origin, `session_open` 300 / 1800. A participant at the absolute
floor of this flow (about 700 ms per sentence: 300 ms guard plus 400 ms confirm) makes about 430 sentences
per window. Per batch capability that is 5 submits (limit 120, fine). Per origin it is about 430 submits
and 430 prefetches (limit 1800; a NAT of four people all at the floor would reach 1700). Per attempt it is
about 430 prefetches (limit 300) and about 86 allocations (limit 60). Reading an Ilocano sentence takes
seconds, so an honest participant stays far under every limit; only a sustained sub-second-per-sentence
pace (above about 300 sentences in five minutes) would reach the per-attempt prefetch and allocation
buckets. The old flow's floor was about 2.3 s per sentence (about 130 per window). Limits were not
changed; a throttled prefetch falls back to the drain-and-navigate path and a throttled save retries.

## 6. Manual test matrix

Unit and DOM tests cover the logic; these need a person and a device.

| Scenario                          | What to check                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Throttled "Slow 3G"               | Welcome paints without a photograph request in the HTML; skeleton appears after the grace only; 10 s becomes the failure card with Retry |
| Offline mid-batch                 | Answer, go offline: answers kept, "Could not save." inline with Try again and Back; coming back online and Try again resumes |
| Low-end Android (2 GB / 2 cores)  | Lite tier: no grain or blur, instant swaps, smaller photographs, taps feel immediate                                           |
| iOS Safari                        | Safe areas (notch, home indicator), no focus zoom in text boxes, no pull-to-refresh mid-batch                                  |
| Keyboard only                     | Space/Enter on a card selects it and shows Next; Tab order; consent sheet traps focus and Esc closes                           |
| Screen reader                     | "Sentence N of M" announced after each reveal; alert on save failure; focus never jumps                                        |
| Reduced motion / transparency     | No fade, rise or drift; solid panels; progress still changes                                                                   |
| 200 % text zoom                   | Layout scrolls vertically, nothing clipped sideways                                                                            |
| Landscape phone                   | Content scrolls; footer remains reachable                                                                                      |
