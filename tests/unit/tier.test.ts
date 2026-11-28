import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  applyTierAttributes,
  detectTier,
  NORMAL_TIER,
  prefersInstantSwap,
  type TierEnvironment,
} from "@/lib/presentation/tier";

const none = (): { matches: boolean } => ({ matches: false });

describe("detectTier", () => {
  it("is the normal tier when there is no signal at all", () => {
    expect(detectTier({})).toEqual(NORMAL_TIER);
    expect(detectTier({ navigator: {}, matchMedia: none })).toEqual(NORMAL_TIER);
  });

  it("is normal for a capable device on a fast connection", () => {
    const env: TierEnvironment = {
      navigator: {
        connection: { saveData: false, effectiveType: "4g" },
        deviceMemory: 8,
        hardwareConcurrency: 8,
      },
      matchMedia: none,
    };
    expect(detectTier(env)).toEqual({ lite: false, photos: true });
  });

  it("drops the photographs and goes lite for Data-Saver", () => {
    expect(detectTier({ navigator: { connection: { saveData: true } } })).toEqual({
      lite: true,
      photos: false,
    });
  });

  it.each(["slow-2g", "2g"])("drops the photographs and goes lite for %s", (effectiveType) => {
    expect(detectTier({ navigator: { connection: { effectiveType } } })).toEqual({
      lite: true,
      photos: false,
    });
  });

  it("goes lite but keeps (smaller) photographs for 3g", () => {
    expect(detectTier({ navigator: { connection: { effectiveType: "3g" } } })).toEqual({
      lite: true,
      photos: true,
    });
  });

  it.each([1, 2])("goes lite for deviceMemory %s", (deviceMemory) => {
    expect(detectTier({ navigator: { deviceMemory } })).toEqual({ lite: true, photos: true });
  });

  it("does not go lite for deviceMemory 4", () => {
    expect(detectTier({ navigator: { deviceMemory: 4 } })).toEqual(NORMAL_TIER);
  });

  it.each([1, 2])("goes lite for %s hardware threads", (hardwareConcurrency) => {
    expect(detectTier({ navigator: { hardwareConcurrency } })).toEqual({
      lite: true,
      photos: true,
    });
  });

  it("ignores an implausible zero thread count and a 4-thread device", () => {
    expect(detectTier({ navigator: { hardwareConcurrency: 0 } })).toEqual(NORMAL_TIER);
    expect(detectTier({ navigator: { hardwareConcurrency: 4 } })).toEqual(NORMAL_TIER);
  });

  it("treats prefers-reduced-data as Data-Saver", () => {
    const matchMedia = (query: string) => ({ matches: query.includes("reduced-data") });
    expect(detectTier({ matchMedia })).toEqual({ lite: true, photos: false });
  });

  it("survives a matchMedia that throws", () => {
    expect(
      detectTier({
        matchMedia: () => {
          throw new Error("unsupported");
        },
      }),
    ).toEqual(NORMAL_TIER);
  });

  it("returns only two booleans, so nothing identifying can be forwarded", () => {
    expect(Object.keys(detectTier({ navigator: { deviceMemory: 1 } })).sort()).toEqual([
      "lite",
      "photos",
    ]);
  });
});

describe("prefersInstantSwap", () => {
  it("is instant in the lite tier and for reduced motion, animated otherwise", () => {
    expect(prefersInstantSwap({ lite: true, photos: true }, { matchMedia: none })).toBe(true);
    expect(
      prefersInstantSwap(NORMAL_TIER, {
        matchMedia: (q) => ({ matches: q.includes("reduced-motion") }),
      }),
    ).toBe(true);
    expect(prefersInstantSwap(NORMAL_TIER, { matchMedia: none })).toBe(false);
  });
});

describe("applyTierAttributes", () => {
  it("sets and clears the attributes the stylesheet reads", () => {
    const attrs = new Set<string>();
    const root = {
      setAttribute: (name: string) => void attrs.add(name),
      removeAttribute: (name: string) => void attrs.delete(name),
      hasAttribute: (name: string) => attrs.has(name),
    } as unknown as HTMLElement;
    applyTierAttributes(root, { lite: true, photos: false });
    expect(root.hasAttribute("data-lite")).toBe(true);
    expect(root.hasAttribute("data-nophotos")).toBe(true);
    applyTierAttributes(root, NORMAL_TIER);
    expect(root.hasAttribute("data-lite")).toBe(false);
    expect(root.hasAttribute("data-nophotos")).toBe(false);
  });
});

describe("the tier signals stay in the browser", () => {
  function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : [path];
    });
  }

  it("reads the fingerprinting-grade properties only in the presentation module and its probe", () => {
    const src = join(process.cwd(), "src");
    const allowed = ["lib/presentation/tier.ts", "components/night/tier-probe.tsx"];
    const offenders = walk(src)
      .filter((file) => /\.(ts|tsx)$/.test(file))
      .filter((file) => !allowed.some((ok) => file.replaceAll("\\", "/").endsWith(ok)))
      .filter((file) =>
        /deviceMemory|hardwareConcurrency|effectiveType|saveData|navigator\.connection/.test(
          readFileSync(file, "utf8"),
        ),
      );
    expect(offenders).toEqual([]);
  });

  it("never puts them in a request body, header or log", () => {
    const tier = readFileSync(join(process.cwd(), "src/lib/presentation/tier.ts"), "utf8");
    const probe = readFileSync(join(process.cwd(), "src/components/night/tier-probe.tsx"), "utf8");
    for (const source of [tier, probe]) {
      expect(source).not.toMatch(
        /fetch\(|sendBeacon|XMLHttpRequest|console\.|localStorage|sessionStorage|document\.cookie/,
      );
    }
  });
});
