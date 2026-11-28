"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { Backdrop } from "@/components/night/backdrop";
import { TierProbe } from "@/components/night/tier-probe";
import {
  defaultSceneFor,
  rootClassFor,
  screenForPath,
  useStage,
} from "@/lib/presentation/stage-store";

export interface NightRootProps {
  readonly skipLabel: string;
  readonly children: ReactNode;
}

/**
 * The public flow's root: the dark substrate, the persistent photograph, the brand mark and the
 * `<main>` landmark. The researcher area and system pages (`plain`) get the substrate and brand
 * but no photograph, and supply their own `<main>`.
 */
export function NightRoot({ skipLabel, children }: NightRootProps) {
  const pathname = usePathname();
  const stage = useStage();
  const screen = stage.screen ?? screenForPath(pathname);
  const scene = stage.scene ?? defaultSceneFor(screen);
  const cinematic = screen !== "plain";

  const brand =
    screen === "validate" || screen === "loading" ? null : (
      <div className={cinematic ? "sd-top" : "sd-top sd-top-static"}>
        <span className="sd-brand">
          Sadino<i>.</i>
        </span>
      </div>
    );

  return (
    <div className={rootClassFor(screen)} data-screen={screen}>
      <TierProbe />
      <a href="#main" className="sd-skip">
        {skipLabel}
      </a>
      {cinematic ? (
        <Backdrop scene={scene} nextScene={scene === "hero" ? "neutral" : null} />
      ) : null}
      {cinematic ? (
        <main id="main" className="sd-stage">
          {brand}
          {children}
        </main>
      ) : (
        <div className="sd-stage">
          {brand}
          {children}
        </div>
      )}
    </div>
  );
}
