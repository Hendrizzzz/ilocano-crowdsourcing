/**
 * Batch progress: a row of segments and a "n of N" count.
 *
 * Three independent ways of communicating one fact, so the state survives greyscale and a screen
 * reader: the visible count, a fill difference between completed and pending segments, and an
 * accessible name on the segment group that reads the position in words.
 *
 * There is no timer, no streak and no rate indicator: the study must not pressure anyone toward
 * speed over careful validation.
 */

import { isTranslatedEffort, type EffortKind } from "@/lib/validation/effort";

export type SegmentState = "complete" | "current" | "pending";

export function segmentState(index: number, current: number): SegmentState {
  if (index < current) return "complete";
  if (index === current) return "current";
  return "pending";
}

const SEGMENT_CLASS: Record<SegmentState, string> = {
  complete: "sd-seg done",
  current: "sd-seg now",
  pending: "sd-seg",
};

export function segmentClasses(
  state: SegmentState,
  options: { readonly effort?: EffortKind; readonly moment?: boolean } = {},
): string {
  if (state !== "complete") return SEGMENT_CLASS[state];
  // Translated (or both) is Sadino blue, a pure correction is lavender; neither is a rating colour.
  const colour = isTranslatedEffort(options.effort) ? " tr" : options.effort === "fx" ? " fx" : "";
  // The glint and the swell are only for a sentence completed with extra effort.
  return SEGMENT_CLASS[state] + colour + (options.moment ? " glint swell" : "");
}

export interface BatchProgressProps {
  /** 1-based position of the entry currently being judged. */
  readonly index: number;
  /** Entries in the batch. */
  readonly total: number;
  /** Accessible name of the segment group, composed by the caller, e.g. "Sentence 2 of 5". */
  readonly label: string;
  /** Visible count, composed by the caller, e.g. "2 of 5". */
  readonly count: string;
  /** The effort kind of each completed sentence, by 1-based position. */
  readonly effort?: ReadonlyMap<number, EffortKind>;
  /** The thanks line shown for about 2.2 s in place of the count after an effort moment. */
  readonly thanks?: {
    readonly text: string;
    readonly kind: EffortKind;
    readonly parity: "a" | "b";
  };
}

export function BatchProgress({ index, total, label, count, effort, thanks }: BatchProgressProps) {
  const safeTotal = Math.max(1, total);
  const safeIndex = Math.min(Math.max(index, 1), safeTotal);
  // Separate class tokens (`thx-a fx`), never one fused string: the CSS matches `.thx-a` and `.fx`.
  const countClasses = ["sd-cnt"];
  if (thanks) {
    countClasses.push(`thx-${thanks.parity}`);
    if (thanks.kind === "fx") countClasses.push("fx");
  }
  return (
    <>
      <div className="sd-segs" role="img" aria-label={label}>
        {Array.from({ length: safeTotal }, (_, offset) => (
          <span
            key={offset}
            className={segmentClasses(segmentState(offset + 1, safeIndex), {
              effort: effort?.get(offset + 1),
              // The moment is only for the sentence just completed, and only if it had extra effort.
              moment: offset + 1 === safeIndex - 1 && effort?.has(offset + 1) === true,
            })}
          />
        ))}
      </div>
      <span className={countClasses.join(" ")}>
        <span className="n">{count}</span>
        {/* Visual only: the polite live region already announces the position. */}
        <span className="t" aria-hidden="true">
          {thanks?.text ?? ""}
        </span>
      </span>
    </>
  );
}
