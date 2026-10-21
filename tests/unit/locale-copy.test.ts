import { describe, expect, it } from "vitest";
import * as copy from "@/lib/i18n/copy";
import { EVALUATION_CHOICES } from "@/schemas/validation";
import { ILOCANO_PROFICIENCY_CHOICES } from "@/schemas/validator";
describe("the single English copy catalog", () => {
  it("contains nonempty strings and no switcher or research translation fields", () => {
    expect(Object.keys(copy.ENGLISH_COPY).length).toBeGreaterThan(50);
    for (const [key, value] of Object.entries(copy.ENGLISH_COPY)) {
      expect(value.trim(), key).not.toBe("");
      expect(key).not.toMatch(/switcher|translation|evaluation\..*\.description/);
    }
    expect(Object.keys(copy)).not.toContain("FILIPINO_COPY");
  });
  it("preserves approved ordered screening and evaluation labels", () => {
    const t = copy.translatorFor("en");
    for (const choice of ILOCANO_PROFICIENCY_CHOICES)
      expect(t(copy.PROFICIENCY_LABEL_KEYS[choice.value])).toBe(choice.label);
    for (const choice of EVALUATION_CHOICES)
      expect(t(copy.EVALUATION_LABEL_KEYS[choice.value])).toBe(choice.label);
  });
});
