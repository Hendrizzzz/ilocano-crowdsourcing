import type { ReactNode } from "react";

/**
 * A conditional block that opens with a height and opacity animation (mount animation only:
 * closing is instant, because the block is simply unmounted). The inner element carries the
 * padding and negative margin that keep focus rings from being clipped. Reduced motion and the lite
 * tier switch the animation off in CSS.
 */
export function Reveal({ children }: { readonly children: ReactNode }) {
  return (
    <div className="sd-rv">
      <div className="sd-rvi">{children}</div>
    </div>
  );
}
