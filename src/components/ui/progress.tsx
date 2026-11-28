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
  options: { readonly translated?: boolean; readonly glint?: boolean } = {},
): string {
  const extra =
    state === "complete"
      ? `${options.translated ? " tr" : ""}${options.glint ? " glint" : ""}`
      : "";
  return SEGMENT_CLASS[state] + extra;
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
  /** 1-based positions whose sentence was also translated: their segment is Sadino blue. */
  readonly translated?: ReadonlySet<number>;
}

export function BatchProgress({ index, total, label, count, translated }: BatchProgressProps) {
  const safeTotal = Math.max(1, total);
  const safeIndex = Math.min(Math.max(index, 1), safeTotal);
  return (
    <>
      <div className="sd-segs" role="img" aria-label={label}>
        {Array.from({ length: safeTotal }, (_, offset) => (
          <span
            key={offset}
            className={segmentClasses(segmentState(offset + 1, safeIndex), {
              translated: translated?.has(offset + 1) ?? false,
              // One soft glint on the sentence just completed (the one before the current).
              glint: offset + 1 === safeIndex - 1,
            })}
          />
        ))}
      </div>
      <span className="sd-cnt">{count}</span>
    </>
  );
}
