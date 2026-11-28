"use client";

import { getImageProps } from "next/image";
import { useEffect, useState } from "react";
import { preload } from "react-dom";

import type { BackdropScene } from "@/lib/presentation/place-photo";
import { prefersInstantSwap, useTier, type TierDecision } from "@/lib/presentation/tier";

/**
 * The full-bleed photograph behind every public screen.
 *
 * Only the CURRENT scene is mounted (plus the previous one while it fades out), and only the NEXT
 * scene is preloaded, and only after the current one has decoded and the browser is idle. The other
 * photographs are never requested. Scenes that share a file share a layer, so moving between them
 * does not re-fade the same picture.
 *
 * Nothing photographic is in the server HTML: the layers mount after the tier probe, so a person on
 * Data-Saver or a 2g-class connection never downloads one. In the lite tier scenes swap instantly
 * from smaller, lower-quality variants with no preloading; with Data-Saver, 2g or slow-2g there is no
 * photograph at all, only the solid dark surface.
 */

const FILE_FOR_SCENE: Readonly<Record<BackdropScene, string>> = {
  hero: "hero-ridges",
  neutral: "hero-ridges",
  done: "thanks-pines",
  slu: "slu",
  lions: "lions-head",
  sm: "sm-city",
  mines: "mines-view",
  center: "center",
};

/** The hero photograph is composed with its subject right of centre. */
const POSITION_FOR_FILE: Readonly<Record<string, string>> = { "hero-ridges": "60% 50%" };

// Slightly longer than --duration-photo, so a layer is dropped only after its fade has finished.
const FADE_MS = 900;
/** Lite tier: one small width pair and a lower quality. */
// 320 px asks for 1x/2x = 320/640, which Next snaps to its 384 and 640 widths: nothing above 640 px.
const LITE_WIDTH = 320;
const LITE_HEIGHT = 240;
const LITE_QUALITY = 40;
const NORMAL_QUALITY = 75;

export function fileForScene(scene: BackdropScene): string {
  return FILE_FOR_SCENE[scene];
}

function photoProps(file: string, eager: boolean, lite: boolean) {
  const common = {
    src: `/photos/${file}.webp`,
    alt: "",
    loading: eager ? ("eager" as const) : ("lazy" as const),
    fetchPriority: eager ? ("high" as const) : ("auto" as const),
  };
  if (lite) {
    // A fixed small width yields a 1x/2x pair instead of the full width ladder, at lower quality.
    return getImageProps({
      ...common,
      width: LITE_WIDTH,
      height: LITE_HEIGHT,
      quality: LITE_QUALITY,
    }).props;
  }
  return getImageProps({ ...common, fill: true, sizes: "100vw", quality: NORMAL_QUALITY }).props;
}

/** Decodes a photograph off the main thread before it is shown, so a swap never janks. */
function decodePhoto(file: string, lite: boolean): Promise<void> {
  const props = photoProps(file, true, lite);
  const image = new Image();
  image.decoding = "async";
  if (props.sizes) image.sizes = props.sizes;
  if (props.srcSet) image.srcset = props.srcSet;
  image.src = props.src;
  // `decode` is missing in some embedded webviews; the photo then simply decodes on first paint.
  return typeof image.decode === "function"
    ? image.decode().catch(() => undefined)
    : Promise.resolve();
}

/** Runs `work` when the browser is idle, with a timer fallback where there is no idle callback. */
export function whenIdle(work: () => void): () => void {
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  };
  if (typeof win.requestIdleCallback === "function") {
    const handle = win.requestIdleCallback(work, { timeout: 2000 });
    return () => win.cancelIdleCallback?.(handle);
  }
  const timer = setTimeout(work, 300);
  return () => clearTimeout(timer);
}

interface Layer {
  readonly file: string;
  readonly on: boolean;
}

export interface BackdropProps {
  readonly scene: BackdropScene;
  /** The scene expected after this one, preloaded once the current one is decoded and idle. */
  readonly nextScene?: BackdropScene | null;
}

export function Backdrop({ scene, nextScene = null }: BackdropProps) {
  const tier = useTier();
  const file = fileForScene(scene);
  const nextFile = nextScene === null ? null : fileForScene(nextScene);
  const [layers, setLayers] = useState<readonly Layer[]>([]);
  const [fading, setFading] = useState(false);

  const showPhotos = tier !== null && tier.photos;
  const lite = tier?.lite === true;

  // Reveal a scene. Normal tier: decode it, mount it hidden, switch it on after a frame so the
  // opacity transition runs, then drop the layers that have faded out. Lite tier and reduced
  // motion: swap instantly.
  useEffect(() => {
    if (!showPhotos || tier === null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the photographs are removed when the tier says there are none.
      setLayers([]);
      return;
    }
    let cancelled = false;
    let frame = 0;
    let removal: ReturnType<typeof setTimeout> | undefined;
    const instant = prefersInstantSwap(tier as TierDecision, {
      matchMedia: (query) => window.matchMedia(query),
    });

    if (instant) {
      setLayers([{ file, on: true }]);
      return;
    }

    void decodePhoto(file, false).then(() => {
      if (cancelled) return;
      setLayers((prev) =>
        prev.some((layer) => layer.file === file) ? prev : [...prev, { file, on: false }],
      );
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          setFading(true);
          setLayers((prev) => prev.map((layer) => ({ ...layer, on: layer.file === file })));
          removal = setTimeout(() => {
            setLayers((prev) => prev.filter((layer) => layer.file === file));
            setFading(false);
          }, FADE_MS);
        });
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      if (removal !== undefined) clearTimeout(removal);
    };
  }, [file, showPhotos, tier]);

  // Preload the NEXT scene only: normal tier, after the current photograph has decoded, when idle.
  const currentLayerReady = layers.some((layer) => layer.file === file && layer.on);
  useEffect(() => {
    if (!showPhotos || lite || nextFile === null || nextFile === file || !currentLayerReady) return;
    return whenIdle(() => {
      const props = photoProps(nextFile, false, false);
      preload(props.src, {
        as: "image",
        imageSrcSet: props.srcSet,
        imageSizes: "100vw",
        fetchPriority: "low",
      });
    });
  }, [nextFile, file, showPhotos, lite, currentLayerReady]);

  return (
    <div className={fading ? "sd-bgs fading" : "sd-bgs"} aria-hidden="true">
      {layers.map((layer) => {
        const props = photoProps(layer.file, layer.file === file, lite);
        return (
          <div key={layer.file} className={layer.on ? "sd-bgl on" : "sd-bgl"}>
            <div className="sd-pi">
              {/* eslint-disable-next-line @next/next/no-img-element -- props come from getImageProps, so the optimizer URL and srcset are the framework's own; a plain img lets a layer mount and unmount without an Image wrapper. */}
              <img
                {...props}
                alt=""
                decoding="async"
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  ...props.style,
                  objectFit: "cover",
                  objectPosition: POSITION_FOR_FILE[layer.file],
                }}
              />
            </div>
          </div>
        );
      })}
      <div className="sd-scr" />
      <div className="sd-vig" />
      {/* A pre-rendered noise tile, not a filter: cheap on every device, and absent in the lite tier. */}
      {tier !== null && !lite ? <div className="sd-grain" /> : null}
    </div>
  );
}
