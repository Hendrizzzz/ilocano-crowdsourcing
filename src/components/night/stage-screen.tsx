"use client";

import { useEffect } from "react";

import type { BackdropScene } from "@/lib/presentation/place-photo";
import { clearStage, setStage, type StageScreen as Screen } from "@/lib/presentation/stage-store";

export interface StageScreenProps {
  readonly screen?: Screen;
  readonly scene?: BackdropScene;
}

/**
 * Tells the persistent backdrop which layout and photograph this screen wants, for as long as it
 * is mounted. Renders nothing.
 */
export function StageScreen({ screen, scene }: StageScreenProps) {
  useEffect(() => {
    setStage({ screen: screen ?? null, scene: scene ?? null });
    return clearStage;
  }, [screen, scene]);
  return null;
}
