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
    // The root layout owns the single main landmark for every public page.
    expect(html).not.toContain("<main");
    expect(html).not.toContain("Interface language");
    expect(html).not.toContain('lang="fil"');
  });
  it("shows the welcome screen on landing and screening, with the notice behind the consent link", async () => {
    for (const Page of [HomePage, StartPage]) {
      const html = renderToStaticMarkup(await Page());
      expect(html).toContain("Rate 5 Ilocano sentences");
      expect(html).toContain("Agree and start");
      expect(html).toContain("I am 18 or older and agree to the ");
      expect(html).not.toContain('type="checkbox"');
      expect(html).not.toContain('aria-pressed="true"');
    }
  });
  it("renders the unchanged versioned notice only inside the consent sheet", () => {
    const root = process.cwd();
    const sheet = readFileSync(join(root, "src/components/night/consent-sheet.tsx"), "utf8");
    expect(sheet).toContain("CONSENT_NOTICE");
    expect(sheet).toContain("CONSENT_AGREEMENT_LABEL");
    const form = readFileSync(join(root, "src/app/start/screening-form.tsx"), "utf8");
    expect(form).toContain("<ConsentSheet");
    expect(form).toContain("CONSENT_NOTICE_VERSION");
    expect(CONSENT_NOTICE).toHaveLength(3);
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
