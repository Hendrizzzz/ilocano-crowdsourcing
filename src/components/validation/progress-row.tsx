import { BatchProgress } from "@/components/ui/progress";
import type { InterfaceLocale } from "@/lib/domain/locale";
import { translatorFor } from "@/lib/i18n/copy";

export interface ProgressRowProps {
  readonly locale: InterfaceLocale;
  readonly position: number;
  readonly total: number;
  readonly translated?: ReadonlySet<number>;
}

/**
 * The progress segments and "n of N" count, kept OUTSIDE the per-entry form so the segment
 * elements stay mounted across sentences: when the position advances the filling segment animates
 * (a transform transition) instead of being replaced. The accessible name updates in place.
 */
export function ProgressRow({ locale, position, total, translated }: ProgressRowProps) {
  const t = translatorFor(locale);
  const fill = (template: string) =>
    template.replace("{position}", String(position)).replace("{total}", String(total));
  return (
    <div className="sd-prow">
      <BatchProgress
        index={position}
        total={total}
        label={fill(t("validation.progress.label"))}
        count={fill(t("validation.progress.count"))}
        translated={translated}
      />
    </div>
  );
}
