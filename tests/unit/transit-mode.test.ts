import { describe, expect, it } from "vitest";
import {
  formatTransitModeValue,
  isTransitMode,
  isTransitModePair,
  isTransitModeValue,
  parseTransitModeCsvCell,
  serializeTransitModeCsvCell,
  TRANSIT_MODES,
  transitModePairSchema,
  transitModeValueSchema,
} from "@/lib/domain/transit-mode";

describe("canonical transit arrays", () => {
  it("uses walk and retains the other mode labels", () => {
    expect([...TRANSIT_MODES]).toEqual(["walk", "jeepney", "taxi", "private_vehicle"]);
    for (const mode of TRANSIT_MODES) expect(isTransitMode(mode)).toBe(true);
    for (const bad of ["walking", "bus", "", 42, null]) expect(isTransitMode(bad)).toBe(false);
  });
  it.each([
    [null, []],
    [undefined, []],
    [[], []],
    ["walking", ["walk"]],
    ["walk", ["walk"]],
    ["taxi", ["taxi"]],
    [["walk"], ["walk"]],
    [
      ["walking", "jeepney"],
      ["walk", "jeepney"],
    ],
    [
      ["walking", "walk", "jeepney", "jeepney"],
      ["walk", "jeepney"],
    ],
    [
      ["jeepney", "walk", "taxi"],
      ["jeepney", "walk", "taxi"],
    ],
  ])("normalizes %j to %j", (raw, expected) => {
    expect(transitModeValueSchema.parse(raw)).toEqual(expected);
  });
  it("rejects unknown labels and malformed values rather than dropping them", () => {
    for (const bad of [42, {}, [null], "bus", ["walk", "bus"], [" walk "]])
      expect(transitModeValueSchema.safeParse(bad).success).toBe(false);
  });
  it("recognizes only normalized arrays as canonical values", () => {
    for (const good of [[], ["walk"], ["jeepney", "walk"]])
      expect(isTransitModeValue(good)).toBe(true);
    for (const bad of [null, "walk", ["walking"], ["walk", "walk"], ["bus"]])
      expect(isTransitModeValue(bad)).toBe(false);
  });
  it("keeps the category-specific distinct-pair check", () => {
    expect(isTransitModePair(["jeepney", "walk"])).toBe(true);
    for (const bad of [[], ["walk"], ["walk", "walk"], ["walk", "jeepney", "taxi"]])
      expect(isTransitModePair(bad)).toBe(false);
    expect(transitModePairSchema.safeParse(["walk", "walk"]).success).toBe(false);
  });
  it("renders empty, single and multiple arrays without changing presentation", () => {
    expect(formatTransitModeValue([])).toBe(null);
    expect(formatTransitModeValue(["taxi"])).toBe("taxi");
    expect(formatTransitModeValue(["jeepney", "walk"])).toBe("jeepney + walk");
  });
  it.each([[], ["walk"], ["jeepney", "walk"]] as const)(
    "round-trips every array cardinality through a JSON CSV cell",
    (...modes) => {
      const value = [...modes];
      const cell = serializeTransitModeCsvCell(value);
      expect(cell).toBe(JSON.stringify(value));
      expect(parseTransitModeCsvCell(cell)).toEqual(value);
    },
  );
  it("can still read legacy CSV null and scalar cells", () => {
    expect(parseTransitModeCsvCell(null)).toEqual([]);
    expect(parseTransitModeCsvCell("")).toEqual([]);
    expect(parseTransitModeCsvCell("walking")).toEqual(["walk"]);
    expect(parseTransitModeCsvCell('["walking","jeepney","walking"]')).toEqual(["walk", "jeepney"]);
  });
});
