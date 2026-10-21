import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";
import StartPage from "@/app/start/page";
import ReadyPage from "@/app/ready/page";
import NotFound from "@/app/not-found";
import { CONSENT_NOTICE } from "@/lib/validators/consent";
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("next/headers", () => ({
  cookies: () => {
    throw new Error("English pages must not read the former fil locale cookie");
  },
}));
describe("English public routes ignore former preferences", () => {
  it.each([
    ["landing", HomePage],
    ["screening", StartPage],
    ["ready", ReadyPage],
    ["not-found", NotFound],
  ] as const)("renders %s without reading a cookie", async (_name, Page) => {
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain('id="main"');
    expect(html).not.toContain("Interface language");
    expect(html).not.toContain('lang="fil"');
  });
  it("renders the same exact research notice on landing and before screening agreement", async () => {
    for (const Page of [HomePage, StartPage]) {
      const html = renderToStaticMarkup(await Page());
      for (const paragraph of CONSENT_NOTICE) expect(html).toContain(paragraph);
    }
    const html = renderToStaticMarkup(await StartPage());
    expect(html.indexOf(CONSENT_NOTICE[0])).toBeLessThan(html.indexOf('name="consentAccepted"'));
    expect(html).toContain('type="checkbox"');
    expect(html).not.toContain('checked=""');
  });
  it("sets document English and removes active locale persistence and switching modules", () => {
    const root = process.cwd();
    const layout = readFileSync(join(root, "src/app/layout.tsx"), "utf8");
    expect(layout).toMatch(/const locale = "en"/);
    expect(layout).toContain("lang={locale}");
    expect(layout).not.toMatch(/getInterfaceLocale|LocaleSwitcher|changeInterfaceLocale/);
    for (const path of [
      "src/lib/i18n/interface-locale-cookie.ts",
      "src/lib/i18n/actions.ts",
      "src/lib/i18n/locale-actions-core.ts",
      "src/components/i18n/locale-switcher.tsx",
    ])
      expect(existsSync(join(root, path)), path).toBe(false);
  });
});
