import { expect, it } from "vitest";
import { DEFAULT_INTERFACE_LOCALE } from "@/lib/domain/locale";
it("has one English interface", () => {
  expect(DEFAULT_INTERFACE_LOCALE).toBe("en");
});
