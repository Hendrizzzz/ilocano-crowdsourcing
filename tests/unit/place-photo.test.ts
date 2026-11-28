import { describe, expect, it } from "vitest";

import {
  isPlaceScene,
  normalizePlaceName,
  PLACE_SCENES,
  sceneForDestination,
} from "@/lib/presentation/place-photo";

describe("sceneForDestination", () => {
  it.each([
    ["Saint Louis University", "slu"],
    ["Saint Louis University Main Campus", "slu"],
    ["SLU Main Campus", "slu"],
    ["slu", "slu"],
    ["Mines View Park", "mines"],
    ["Lion's Head", "lions"],
    ["Lion’s Head", "lions"],
    ["Lions Head", "lions"],
    ["SM City Baguio", "sm"],
    ["SM Baguio", "sm"],
    ["  sm   baguio ", "sm"],
    ["Baguio Center Mall", "center"],
    ["Center Mall", "center"],
  ])("maps %s to %s", (destination, scene) => {
    expect(sceneForDestination(destination)).toBe(scene);
  });

  it.each([
    "Saint Louis University Hospital of the Sacred Heart",
    "SLU Bakakeng Campus",
    "SLU Maryheights Campus",
    "Burnham Park",
    "Abanao Square",
    "",
    "constructor",
    "__proto__",
  ])("falls back to the neutral scene for %j", (destination) => {
    expect(sceneForDestination(destination)).toBe("neutral");
  });

  it("falls back to the neutral scene when there is no destination", () => {
    expect(sceneForDestination(null)).toBe("neutral");
    expect(sceneForDestination(undefined)).toBe("neutral");
  });

  it("always returns a member of the closed scene set", () => {
    for (const name of ["SM Baguio", "Nowhere", "Mines View Park"]) {
      expect(PLACE_SCENES).toContain(sceneForDestination(name));
    }
  });
});

describe("normalizePlaceName", () => {
  it("folds case, accents, apostrophes and punctuation", () => {
    expect(normalizePlaceName("Lion’s  Head!")).toBe("lions head");
    expect(normalizePlaceName("Café-Mines")).toBe("cafe mines");
  });
});

describe("isPlaceScene", () => {
  it("accepts only the closed set", () => {
    expect(isPlaceScene("slu")).toBe(true);
    expect(isPlaceScene("neutral")).toBe(true);
    expect(isPlaceScene("hero")).toBe(false);
    expect(isPlaceScene(7)).toBe(false);
  });
});
