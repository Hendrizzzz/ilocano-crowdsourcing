/**
 * Maps a dataset destination to the backdrop photograph shown behind its sentence.
 *
 * PRESENTATION ONLY. The result never reaches storage, allocation, or export, and it is computed
 * on the server so the browser receives one short key rather than a label it could not otherwise
 * see. An unknown or absent destination resolves to the neutral scene, never to a guess: a wrong
 * landmark behind a sentence is worse than a generic one.
 */

export const PLACE_SCENES = ["slu", "lions", "sm", "mines", "center", "neutral"] as const;

export type PlaceScene = (typeof PLACE_SCENES)[number];

/** Every key the backdrop can display: the place scenes plus the two fixed screens. */
export const BACKDROP_SCENES = [...PLACE_SCENES, "hero", "done"] as const;

export type BackdropScene = (typeof BACKDROP_SCENES)[number];

/** Normalised spellings (see `normalizePlaceName`) mapped to their scene. */
const ALIASES: Readonly<Record<string, PlaceScene>> = {
  // The photograph shows the Main Campus, so only Main Campus spellings (and the bare
  // university name) use it. The Bakakeng and Maryheights campuses and the hospital stay neutral.
  "saint louis university": "slu",
  "saint louis university main campus": "slu",
  "slu main campus": "slu",
  slu: "slu",
  "lions head": "lions",
  "lion head": "lions",
  "sm city baguio": "sm",
  "sm baguio": "sm",
  "mines view park": "mines",
  "mines view": "mines",
  "baguio center mall": "center",
  "center mall": "center",
};

/** Lower-cases, folds accents and apostrophes, and collapses punctuation and spacing. */
export function normalizePlaceName(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/['‘’ʼ`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function sceneForDestination(destination: string | null | undefined): PlaceScene {
  if (typeof destination !== "string") return "neutral";
  const key = normalizePlaceName(destination);
  return Object.hasOwn(ALIASES, key) ? ALIASES[key]! : "neutral";
}

export function isPlaceScene(value: unknown): value is PlaceScene {
  return typeof value === "string" && (PLACE_SCENES as readonly string[]).includes(value);
}
