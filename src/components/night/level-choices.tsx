"use client";

export interface LevelOption {
  readonly value: string;
  readonly label: string;
}

export interface LevelChoicesProps {
  /** The visible legend. */
  readonly legend: string;
  /** The approved screening question, kept for assistive technology beside the visible legend. */
  readonly approvedQuestion: string;
  /** Ordered from the highest proficiency to the lowest. */
  readonly options: readonly LevelOption[];
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
  readonly describedBy?: string;
}

const BARS = 5;

/** How many of the five bars a level lights: the first option lights all of them. */
export function litBars(index: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(1, Math.round(((total - index) / total) * BARS));
}

const CHECK_PATH = "M5 12.5l4.5 4.5L19 7.5";

/**
 * The proficiency scale: one pressable chip per level, each with a five-bar strength mark.
 *
 * Every chip is built identically; only the pressed state differs, and it is carried by
 * `aria-pressed` and a check mark as well as by colour. The bars rank the levels visually from
 * highest to lowest proficiency, which is the order the options are already stored and shown in.
 */
export function LevelChoices({
  legend,
  approvedQuestion,
  options,
  value,
  onChange,
  disabled = false,
  describedBy,
}: LevelChoicesProps) {
  return (
    <fieldset aria-describedby={describedBy}>
      <legend className="sd-lg">
        {legend}
        <span className="sd-sr">. {approvedQuestion}</span>
      </legend>
      <div className="sd-levels">
        {options.map((option, index) => {
          const pressed = option.value === value;
          const lit = litBars(index, options.length);
          return (
            <button
              key={option.value}
              type="button"
              className={pressed ? "sd-chip on" : "sd-chip"}
              aria-pressed={pressed}
              disabled={disabled}
              onClick={() => onChange(option.value)}
            >
              <span className="sd-ctxt">
                <span className="sd-lv" aria-hidden="true">
                  {Array.from({ length: BARS }, (_, bar) => (
                    <i key={bar} className={bar < lit ? "on" : undefined} />
                  ))}
                </span>
                <span>{option.label}</span>
              </span>
              <span className="sd-cmark">
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d={CHECK_PATH} />
                </svg>
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
