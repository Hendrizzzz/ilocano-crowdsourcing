/**
 * The thank-you route: a decorative navigation route that draws itself (dotted walk, solid ride,
 * dotted walk) and lands on a blue destination pin, in the visual language of the Sadino route
 * cards. Purely decorative: hidden from assistive technology, never focusable, no pointer events.
 * It plays once per mount (CSS animations do not restart on re-render). Timings and the final-state
 * base styles live in `night.css`.
 */
export function ThankYouRoute() {
  return (
    <svg
      className="sd-route"
      viewBox="0 0 390 560"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <mask id="sd-route-mask" maskUnits="userSpaceOnUse" x="-30" y="0" width="450" height="560">
          <path
            className="rmask"
            pathLength="1"
            d="M-10 480 C40 480 80 455 120 440 C200 420 290 430 290 360 S190 300 200 250 S300 230 296 190 C294 168 300 150 306 132"
          />
        </mask>
      </defs>
      <g mask="url(#sd-route-mask)">
        <path className="walk" d="M-10 480 C40 480 80 455 120 440" />
        <path
          className="ride"
          d="M120 440 C200 420 290 430 290 360 S190 300 200 250 S300 230 296 190"
        />
        <path className="walk" d="M296 190 C294 168 300 150 306 132" />
      </g>
      <g transform="translate(306 132)">
        <circle className="ripple" r="7" />
        <circle className="dot" r="7" />
      </g>
    </svg>
  );
}
