"use client";

import { getImageProps } from "next/image";
import { useEffect, useState } from "react";
import { preload } from "react-dom";

import type { BackdropScene } from "@/lib/presentation/place-photo";

/**
 * The full-bleed photograph behind every public screen.
 *
 * Only the CURRENT scene is mounted (plus the previous one while it fades out), and only the NEXT
 * scene is preloaded; the other photographs are never requested. Scenes that share a file share a
 * layer, so moving between them does not re-fade the same picture.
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

const FADE_MS = 1500;

export function fileForScene(scene: BackdropScene): string {
  return FILE_FOR_SCENE[scene];
}

function photoProps(file: string, eager: boolean) {
  return getImageProps({
    src: `/photos/${file}.webp`,
    alt: "",
    fill: true,
    sizes: "100vw",
    quality: 75,
    loading: eager ? "eager" : "lazy",
    fetchPriority: eager ? "high" : "auto",
  }).props;
}

interface Layer {
  readonly file: string;
  readonly on: boolean;
}

export interface BackdropProps {
  readonly scene: BackdropScene;
  /** The scene expected after this one, preloaded so the cross-fade never waits on the network. */
  readonly nextScene?: BackdropScene | null;
}

export function Backdrop({ scene, nextScene = null }: BackdropProps) {
  const file = fileForScene(scene);
  const [layers, setLayers] = useState<readonly Layer[]>([{ file, on: true }]);

  // Reveal a new scene: mount it hidden, switch it on after a frame so the opacity transition
  // runs, then drop the layers that have faded out.
  useEffect(() => {
    let frame = 0;
    let removal: ReturnType<typeof setTimeout> | undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronizing the layer stack with the scene prop is the purpose of this effect; the guard keeps it from cascading.
    setLayers((prev) =>
      prev.some((layer) => layer.file === file) ? prev : [...prev, { file, on: false }],
    );
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        setLayers((prev) => prev.map((layer) => ({ ...layer, on: layer.file === file })));
        removal = setTimeout(() => {
          setLayers((prev) => prev.filter((layer) => layer.file === file));
        }, FADE_MS);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      if (removal !== undefined) clearTimeout(removal);
    };
  }, [file]);

  const nextFile = nextScene === null ? null : fileForScene(nextScene);
  useEffect(() => {
    if (nextFile === null || nextFile === file) return;
    const props = photoProps(nextFile, false);
    preload(props.src, {
      as: "image",
      imageSrcSet: props.srcSet,
      imageSizes: "100vw",
      fetchPriority: "low",
    });
  }, [nextFile, file]);

  return (
    <div className="sd-bgs" aria-hidden="true">
      {layers.map((layer) => {
        const props = photoProps(layer.file, layer.file === file);
        return (
          <div key={layer.file} className={layer.on ? "sd-bgl on" : "sd-bgl"}>
            <div className="sd-pi">
              {/* eslint-disable-next-line @next/next/no-img-element -- props come from getImageProps, so the optimizer URL and srcset are the framework's own; a plain img lets a layer mount and unmount without an Image wrapper. */}
              <img
                {...props}
                alt=""
                style={{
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
      <svg className="sd-grain" width="100%" height="100%" aria-hidden="true">
        <filter id="sd-grain-filter">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".85"
            numOctaves="2"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#sd-grain-filter)" />
      </svg>
    </div>
  );
}
