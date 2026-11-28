import { useSyncExternalStore } from "react";

import type { BackdropScene } from "./place-photo";

/**
 * The public flow's stage: which screen layout is showing and which photograph sits behind it.
 *
 * The backdrop lives in the root layout so it persists across navigations and can cross-fade
 * between scenes. Pages and the session runner therefore tell it what to show through this tiny
 * store instead of through props. Presentation only: nothing here is persisted or sent anywhere.
 */

export type StageScreen =
  "welcome" | "validate" | "loading" | "preparing" | "status" | "back" | "done" | "error" | "plain";

/** The root class list for a screen: status-like screens share the glass-card layout of `done`. */
export function rootClassFor(screen: StageScreen): string {
  if (screen === "loading") return "sd s-validate s-loading";
  if (screen === "status" || screen === "preparing" || screen === "back") {
    return `sd s-${screen} s-done`;
  }
  if (screen === "done") return "sd s-done s-thanks";
  return `sd s-${screen}`;
}

export interface StageState {
  /** `null` means "derive it from the route". */
  readonly screen: StageScreen | null;
  /** `null` means "use the default scene for the screen". */
  readonly scene: BackdropScene | null;
}

const EMPTY: StageState = { screen: null, scene: null };

let current: StageState = EMPTY;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function setStage(next: StageState): void {
  if (next.screen === current.screen && next.scene === current.scene) return;
  current = next;
  emit();
}

export function clearStage(): void {
  setStage(EMPTY);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useStage(): StageState {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => EMPTY,
  );
}

/** The screen layout a route has before any component overrides it. */
export function screenForPath(pathname: string | null): StageScreen {
  if (pathname === "/" || pathname === "/start") return "welcome";
  if (pathname !== null && (pathname === "/validate" || pathname.startsWith("/validate/"))) {
    return "validate";
  }
  return "plain";
}

/** The scene a screen shows when nothing more specific has been chosen. */
export function defaultSceneFor(screen: StageScreen): BackdropScene {
  if (screen === "done") return "done";
  if (screen === "validate" || screen === "error" || screen === "loading") return "neutral";
  return "hero";
}
