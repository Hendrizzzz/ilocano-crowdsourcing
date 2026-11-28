import { describe, expect, it } from "vitest";

import { effortKind, isTranslatedEffort } from "@/lib/validation/effort";

const ORIGINAL = "Kayatko nga agjeep agingga idiay Lion's Head.";

describe("effortKind", () => {
  it("gives a plain sentence no moment", () => {
    expect(effortKind({}, ORIGINAL)).toBeNull();
  });

  it.each([
    [{ englishTranslation: "Go." }, "tr"],
    [{ filipinoTranslation: "Pumunta." }, "tr"],
    [{ englishTranslation: "Go.", filipinoTranslation: "Pumunta." }, "tr"],
  ] as const)("a translation counts, whatever the rating (%j)", (payload, kind) => {
    expect(effortKind(payload, ORIGINAL)).toBe(kind);
  });

  it("a correction that truly differs counts", () => {
    expect(
      effortKind({ correctedInstruction: "Kayatko nga agjeep idiay Lion's Head." }, ORIGINAL),
    ).toBe("fx");
  });

  it("a no-op correction is not rewarded: identical, or only whitespace changed", () => {
    expect(effortKind({ correctedInstruction: ORIGINAL }, ORIGINAL)).toBeNull();
    expect(
      effortKind({ correctedInstruction: `  ${ORIGINAL.replace(" ", "   ")}\n` }, ORIGINAL),
    ).toBeNull();
  });

  it("a case change is a real correction", () => {
    expect(effortKind({ correctedInstruction: ORIGINAL.toUpperCase() }, ORIGINAL)).toBe("fx");
  });

  it("a translation plus a real correction is both; a translation plus a no-op is just tr", () => {
    expect(
      effortKind(
        { correctedInstruction: "Another sentence.", englishTranslation: "Go." },
        ORIGINAL,
      ),
    ).toBe("both");
    expect(
      effortKind({ correctedInstruction: ORIGINAL, englishTranslation: "Go." }, ORIGINAL),
    ).toBe("tr");
  });

  it("a blank translation box is not a translation", () => {
    expect(effortKind({ englishTranslation: "   " }, ORIGINAL)).toBeNull();
  });

  it("colours a segment blue for a translation (with or without a fix), not for a pure fix", () => {
    expect(isTranslatedEffort("tr")).toBe(true);
    expect(isTranslatedEffort("both")).toBe(true);
    expect(isTranslatedEffort("fx")).toBe(false);
    expect(isTranslatedEffort(undefined)).toBe(false);
  });
});
