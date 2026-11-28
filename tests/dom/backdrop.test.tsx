import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Backdrop } from "@/components/night/backdrop";
import { NORMAL_TIER, setTier } from "@/lib/presentation/tier";
import { mount, type Mounted } from "./support/dom-harness";

const h = vi.hoisted(() => ({
  preloads: [] as unknown[],
  idle: [] as Array<() => void>,
  decoded: [] as string[],
}));

vi.mock("react-dom", async (original) => ({
  ...(await original<typeof import("react-dom")>()),
  preload: (...args: unknown[]) => {
    h.preloads.push(args);
  },
}));

let view: Mounted;

class FakeImage {
  decoding = "";
  sizes = "";
  srcset = "";
  src = "";
  decode(): Promise<void> {
    h.decoded.push(this.src);
    return Promise.resolve();
  }
}

beforeEach(() => {
  h.preloads.length = 0;
  h.idle.length = 0;
  h.decoded.length = 0;
  vi.stubGlobal("Image", FakeImage);
  window.requestIdleCallback = ((cb: () => void) => {
    h.idle.push(cb);
    return h.idle.length;
  }) as typeof window.requestIdleCallback;
  window.cancelIdleCallback = (() => {}) as typeof window.cancelIdleCallback;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  view.unmount();
  vi.unstubAllGlobals();
});

async function settleFrames(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 120));
  });
}

describe("the backdrop image policy", () => {
  it("puts no photograph in the first render, whatever the tier will turn out to be", () => {
    // Before the tier probe has run there is nothing to fetch: Data-Saver users never download one.
    view = mount(<Backdrop scene="slu" nextScene="lions" />);
    expect(view.all("img")).toHaveLength(0);
    expect(view.all(".sd-grain")).toHaveLength(0);
  });

  it("normal tier: decodes the current photo, then preloads ONLY the next one, when idle", async () => {
    setTier(NORMAL_TIER);
    view = mount(<Backdrop scene="slu" nextScene="lions" />);
    await settleFrames();

    expect(h.decoded.some((src) => src.includes("slu.webp"))).toBe(true);
    const img = view.one<HTMLImageElement>("img");
    expect(img.getAttribute("decoding")).toBe("async");
    expect(view.one(".sd-bgl").className).toContain("on");
    expect(view.all(".sd-grain")).toHaveLength(1);
    // The current photo is decoded, but the next is not requested until the browser is idle.
    expect(h.preloads).toHaveLength(0);
    expect(h.idle.length).toBeGreaterThan(0);

    await act(async () => {
      for (const work of h.idle) work();
    });
    expect(h.preloads).toHaveLength(1);
    const [href, options] = h.preloads[0] as [string, { as: string; imageSrcSet: string }];
    expect(options.as).toBe("image");
    expect(`${href} ${options.imageSrcSet}`).toContain("lions-head");
    expect(`${href} ${options.imageSrcSet}`).not.toContain("sm-city");
  });

  it("lite tier: smaller lower-quality photo, instant swap, no grain, no preloading", async () => {
    setTier({ lite: true, photos: true });
    view = mount(<Backdrop scene="slu" nextScene="lions" />);
    await settleFrames();

    const img = view.one<HTMLImageElement>("img");
    expect(img.getAttribute("width")).toBe("320");
    // (The quality value is applied by the Next image optimizer, which this harness does not run;
    // the allowed values are pinned in next.config.ts and checked against a real build.)
    const widths = [...(img.getAttribute("srcset") ?? "").matchAll(/[?&]w=(\d+)/g)].map((m) =>
      Number(m[1]),
    );
    expect(widths.length).toBeGreaterThan(0);
    expect(Math.max(...widths)).toBeLessThanOrEqual(640);
    expect(view.one(".sd-bgl").className).toContain("on");
    expect(view.all(".sd-grain")).toHaveLength(0);
    await act(async () => {
      for (const work of h.idle) work();
    });
    expect(h.preloads).toHaveLength(0);
    expect(h.decoded).toHaveLength(0);
  });

  it("Data-Saver / 2g: no photograph at all, only the solid surface", async () => {
    setTier({ lite: true, photos: false });
    view = mount(<Backdrop scene="slu" nextScene="lions" />);
    await settleFrames();
    expect(view.all("img")).toHaveLength(0);
    expect(view.all(".sd-grain")).toHaveLength(0);
    expect(h.preloads).toHaveLength(0);
  });

  it("reduced motion swaps instantly without a decode wait or fade", async () => {
    setTier(NORMAL_TIER);
    window.matchMedia = ((query: string) => ({
      matches: query.includes("reduced-motion"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    view = mount(<Backdrop scene="slu" nextScene={null} />);
    await settleFrames();
    expect(view.one(".sd-bgl").className).toContain("on");
    expect(view.one(".sd-bgs").className).not.toContain("fading");
  });
});
