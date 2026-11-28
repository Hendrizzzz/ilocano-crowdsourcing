import { useSyncExternalStore } from "react";

/**
 * Presentation tier: whether to run the full cinematic treatment or a lighter one.
 *
 * ============================================================================
 * PRIVACY: THESE SIGNALS NEVER LEAVE THIS MODULE
 * ============================================================================
 * Network type, Data-Saver, device memory and core count are fingerprinting-grade. They are read
 * in the browser, used ONLY to toggle presentation (an attribute on <html> and the backdrop's own
 * behaviour), and are never sent, logged, stored or put in any request. The decision returned is
 * two booleans and deliberately carries no reason, so there is nothing identifying to forward by
 * accident. A test pins that no module outside `src/lib/presentation` and the night components
 * reads these browser properties.
 */

export interface TierDecision {
  /** No grain, no blur, no drift, no cross-fade, no preloading, smaller photographs. */
  readonly lite: boolean;
  /** `false` replaces the photographs with the solid dark surface (Data-Saver, 2g, slow-2g). */
  readonly photos: boolean;
}

/** The normal tier: everything on. */
export const NORMAL_TIER: TierDecision = { lite: false, photos: true };

/** What the detection reads. Injectable so it can be tested without a browser. */
export interface TierEnvironment {
  readonly navigator?: {
    readonly connection?: { readonly saveData?: boolean; readonly effectiveType?: string };
    readonly deviceMemory?: number;
    readonly hardwareConcurrency?: number;
  };
  readonly matchMedia?: (query: string) => { readonly matches: boolean };
}

const SLOW_EFFECTIVE_TYPES = ["slow-2g", "2g"];

function matches(env: TierEnvironment, query: string): boolean {
  try {
    return env.matchMedia?.(query).matches === true;
  } catch {
    return false;
  }
}

/**
 * Decides the tier. Any one signal is enough for `lite`; Data-Saver, a 2g-class connection or a
 * `prefers-reduced-data` preference additionally drop the photographs. No signal means normal.
 */
export function detectTier(env: TierEnvironment): TierDecision {
  const nav = env.navigator;
  const connection = nav?.connection;
  const saveData = connection?.saveData === true || matches(env, "(prefers-reduced-data: reduce)");
  const effective = connection?.effectiveType;
  const slowest = effective !== undefined && SLOW_EFFECTIVE_TYPES.includes(effective);
  const slow = slowest || effective === "3g";
  const lowMemory = typeof nav?.deviceMemory === "number" && nav.deviceMemory <= 2;
  const fewCores =
    typeof nav?.hardwareConcurrency === "number" &&
    nav.hardwareConcurrency > 0 &&
    nav.hardwareConcurrency <= 2;

  const photos = !(saveData || slowest);
  const lite = !photos || slow || lowMemory || fewCores;
  return { lite, photos };
}

// ---- a tiny store, so the backdrop can read the decision --------------------------------------

let current: TierDecision | null = null;
const listeners = new Set<() => void>();

export function setTier(next: TierDecision): void {
  if (current !== null && current.lite === next.lite && current.photos === next.photos) return;
  current = next;
  for (const listener of listeners) listener();
}

/** `null` until the browser has been probed, so the server and first client render agree. */
export function useTier(): TierDecision | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => current,
    () => null,
  );
}

/** Mirrors the decision onto <html> for the stylesheet. Local presentation only. */
export function applyTierAttributes(root: HTMLElement, decision: TierDecision): void {
  if (decision.lite) root.setAttribute("data-lite", "");
  else root.removeAttribute("data-lite");
  if (decision.photos) root.removeAttribute("data-nophotos");
  else root.setAttribute("data-nophotos", "");
}

/** Whether to move between scenes instantly: lite tier, or the person asked for less motion. */
export function prefersInstantSwap(decision: TierDecision, env: TierEnvironment): boolean {
  return decision.lite || matches(env, "(prefers-reduced-motion: reduce)");
}
