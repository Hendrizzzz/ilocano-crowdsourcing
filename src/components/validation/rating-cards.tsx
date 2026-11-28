"use client";

import type { ActivationEvidence } from "@/lib/validation/entry-advance";
import type { Evaluation } from "@/schemas/validation";

import { RATING_VISUALS, ratingCardClasses } from "./rating-card-styles";

/** How a card was activated: enough to tell touch/pointer from keyboard, plus the event time. */
export interface CardActivation extends ActivationEvidence {
  readonly timeStamp: number;
}

export interface RatingOption {
  readonly value: Evaluation;
  readonly label: string;
}

export interface RatingCardsProps {
  /** The group's accessible name, visually hidden. */
  readonly legend: string;
  readonly options: readonly RatingOption[];
  readonly value: Evaluation | null;
  readonly onChange: (value: Evaluation, evidence: CardActivation) => void;
  readonly disabled?: boolean;
  readonly error?: string;
}

/**
 * The four rating cards. Real buttons with `aria-pressed`; nothing is preselected, and pressing
 * a card selects it (and, for a quick rating, the form advances shortly after).
 */
export function RatingCards({
  legend,
  options,
  value,
  onChange,
  disabled = false,
  error,
}: RatingCardsProps) {
  return (
    <fieldset aria-describedby={error ? "rating-error" : undefined}>
      <legend className="sd-lg sd-sr">{legend}</legend>
      <div className="sd-opts">
        {options.map((option) => {
          const visual = RATING_VISUALS[option.value];
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              className={ratingCardClasses(visual.tone, selected)}
              aria-pressed={selected}
              disabled={disabled}
              onClick={(event) =>
                onChange(option.value, {
                  detail: event.detail,
                  pointerType: (event.nativeEvent as { pointerType?: string }).pointerType,
                  timeStamp: event.timeStamp,
                })
              }
            >
              <span className="sd-ic">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d={visual.icon} />
                </svg>
              </span>
              <span>{option.label}</span>
            </button>
          );
        })}
      </div>
      {error ? (
        <p id="rating-error" role="alert" className="sd-hint">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
