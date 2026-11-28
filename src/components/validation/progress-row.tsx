import { BatchProgress } from "@/components/ui/progress";
import type { InterfaceLocale } from "@/lib/domain/locale";
import { translatorFor } from "@/lib/i18n/copy";
import type { EffortKind } from "@/lib/validation/effort";

export interface ProgressRowProps {
  readonly locale: InterfaceLocale;
  readonly position: number;
  readonly total: number;
  readonly effort?: ReadonlyMap<number, EffortKind>;
}

/**
 * The progress segments and "n of N" count, kept OUTSIDE the per-entry form so the segment
 * elements stay mounted across sentences: when the position advances the filling segment animates
 * (a transform transition) instead of being replaced. The accessible name updates in place.
 */
export function ProgressRow({ locale, position, total, effort }: ProgressRowProps) {
  const t = translatorFor(locale);
  const fill = (template: string) =>
    template.replace("{position}", String(position)).replace("{total}", String(total));
  // The nudge replaces the count for a moment after a sentence completed with extra effort.
  const previous = effort?.get(position - 1);
  const thanks =
    previous === undefined
      ? undefined
      : {
          kind: previous,
          // Alternating classes with identical keyframes, so back-to-back moments restart.
          parity: position % 2 === 1 ? ("a" as const) : ("b" as const),
          text: t(
            previous === "both"
              ? "validation.thanks.both"
              : previous === "fx"
                ? "validation.thanks.fix"
                : "validation.thanks.tr",
          ),
        };
  return (
    <div className="sd-prow">
      <BatchProgress
        index={position}
        total={total}
        label={fill(t("validation.progress.label"))}
        count={fill(t("validation.progress.count"))}
        effort={effort}
        thanks={thanks}
      />
    </div>
  );
}
