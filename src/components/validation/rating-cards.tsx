"use client";

import type { Evaluation } from "@/schemas/validation";

import { RATING_VISUALS, ratingCardClasses } from "./rating-card-styles";

export interface RatingOption {
  readonly value: Evaluation;
  readonly label: string;
}

export interface RatingCardsProps {
  /** The group's accessible name, visually hidden. */
  readonly legend: string;
  readonly options: readonly RatingOption[];
  readonly value: Evaluation | null;
  readonly onChange: (value: Evaluation) => void;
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
      <div className={value === null ? "sd-opts" : "sd-opts has-sel"}>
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
              onClick={() => onChange(option.value)}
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
              {/* Before the label, so the label stays the last child the desktop layout styles. */}
              <span className="sd-chk" aria-hidden="true">
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M6.5 12.6l3.6 3.6L17.6 8.4" />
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
