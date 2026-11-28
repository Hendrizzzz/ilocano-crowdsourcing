/**
 * Shared rating-card geometry.
 *
 * Server-safe by construction: no `"use client"` directive and no client-only imports, so both
 * the interactive `RatingCards` (a Client Component) and the server-rendered
 * `ValidationSkeleton` compute identical card classes from this one module.
 *
 * ============================ RESEARCH INTEGRITY ============================
 * A validator's answer is research data. Every card is built by the SAME function from the same
 * structure: one surface, one border, one type style, one selected treatment. The only thing
 * that differs between the four is the tone of the icon disc (green, amber, red) and the quiet
 * outline treatment of the "cannot confidently evaluate" option, and both are fixed per value, not
 * per call. The accent blue is not reachable from a card, and selection is a neutral light
 * highlight, never a colour that favours one answer. There is deliberately no per-card
 * `className` parameter: that would turn this from a structural guarantee into a convention.
 *
 * This reverses the earlier "no colour on answers" rule on purpose, at the design owner's
 * direction; see `docs/DESIGN-SYSTEM.md` section 3 for the reasoning and the open research
 * question it raises.
 * =============================================================================
 */

import type { Evaluation } from "@/schemas/validation";

export type RatingTone = "ok" | "warn" | "bad" | "skip";

export interface RatingVisual {
  readonly tone: RatingTone;
  /** SVG path for the icon, drawn on a 24-unit grid. */
  readonly icon: string;
}

export const RATING_VISUALS: Readonly<Record<Evaluation, RatingVisual>> = {
  correct_natural: { tone: "ok", icon: "M6.5 12.6l3.6 3.6L17.6 8.4" },
  correct_unnatural: { tone: "warn", icon: "M12 7.2v6M12 16.8h.01" },
  incorrect: { tone: "bad", icon: "M8 8l8 8M16 8l-8 8" },
  cannot_evaluate: {
    tone: "skip",
    icon: "M9.7 9.7a2.4 2.4 0 1 1 3.5 2.1c-.7.4-1.2.9-1.2 1.7M12 16.9h.01",
  },
};

/** The structural class list. Identical for every card; only the tone modifier differs. */
export function ratingCardClasses(tone: RatingTone, selected: boolean): string {
  return selected ? `sd-opt ${tone} on` : `sd-opt ${tone}`;
}
