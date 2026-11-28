import { BatchProgress } from "@/components/ui/progress";
import { sentenceSkeletonLineWidths } from "@/lib/validation/sentence-skeleton";

/**
 * ============================================================================
 * THE VALIDATION SKELETON
 * ============================================================================
 * A layout-stable placeholder for the moments a participant genuinely waits (the `/validate`
 * start orchestration, the session route resolution, and the entry-to-entry transition) and for
 * audited loading states with a predictable layout (recovery/resume, next-batch navigation).
 *
 * Shared geometry, not redrawn boxes: the options render the real rating-card classes via
 * `ratingCardClasses`, inside the real `sd-main` / `sd-body` / `sd-foot` structure of the form, so
 * the page does not jump when the form replaces it.
 *
 * What it is NOT:
 *   - Not research content: every block is a neutral geometric shape. No sentence-like text, no
 *     place names, no Ilocano-like words appear here, so nothing rendered can be mistaken for a
 *     sentence under evaluation. The upcoming sentence shapes the blocks (line count and widths
 *     from its length only) and is never rendered early.
 *   - Not a failure state: when the underlying work fails, the caller renders the existing error
 *     presentation INSTEAD of this. A skeleton on screen always means "still loading".
 *   - Not a delay: there is no minimum display time and no fake async work. If the data is
 *     already available the caller renders the real UI instead.
 *   - Not a control: no `button`, no `form`, no focusable content lives here.
 *
 * Accessibility: the visual blocks are `aria-hidden`; the container reports `aria-busy` so
 * assistive technology knows content is arriving. No animation classes exist here, so
 * `prefers-reduced-motion` has nothing to reduce and no shimmer can drift in.
 */

export interface ValidationSkeletonProps {
  /**
   * Length of the upcoming sentence, when the server has already returned it (normally via
   * prefetch). Shapes the sentence lines only; the text itself is never rendered. `null` or
   * omitted renders the stable generic shape at normal dimensions.
   */
  readonly upcomingInstructionLength?: number | null;
  /** 1-based position the real form will show, when known. Drives the segment row only. */
  readonly position?: number;
  readonly total?: number;
  /** Accessible name of the busy region. */
  readonly label?: string;
}

export function ValidationSkeleton({
  upcomingInstructionLength = null,
  position,
  total,
  label = "Loading your sentences",
}: ValidationSkeletonProps) {
  const sentenceWidths = sentenceSkeletonLineWidths(upcomingInstructionLength);
  return (
    <div
      className="sd-main"
      role="status"
      aria-busy="true"
      aria-label={label}
      data-skeleton="validation"
    >
      <div aria-hidden="true" className="sd-prow">
        {position !== undefined && total !== undefined ? (
          <BatchProgress index={position} total={total} label="" count="" />
        ) : (
          <>
            <div className="sd-segs">
              {[0, 1, 2, 3, 4].map((n) => (
                <span key={n} className="sd-seg" />
              ))}
            </div>
            <span className="sd-cnt">&nbsp;</span>
          </>
        )}
      </div>

      <div aria-hidden="true" className="sd-body">
        {/* Sentence block: length-shaped lines, never text. */}
        <div>
          {sentenceWidths.map((width, index) => (
            <span
              key={index}
              data-skeleton-line="sentence"
              className={`sd-sk sd-sk-line ${width}`}
            />
          ))}
        </div>
        {/* Option blocks: neutral shapes, one per rating card the form shows. */}
        <div className="sd-opts">
          {[0, 1, 2].map((option) => (
            <span key={option} data-skeleton-line="option" className="sd-sk sd-sk-card" />
          ))}
        </div>
      </div>

      <div aria-hidden="true" className="sd-foot">
        <span data-skeleton-line="button" className="sd-sk sd-sk-btn" />
      </div>
    </div>
  );
}
