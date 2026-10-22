import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { access, factory, overview } = vi.hoisted(() => ({
  access: vi.fn(),
  factory: vi.fn(),
  overview: vi.fn(),
}));
vi.mock("@/lib/admin/require-access", () => ({ requireResearcherAccess: access }));
vi.mock("@/lib/repositories/supabase", () => ({ createSupabaseRepositories: factory }));
vi.mock("@/lib/admin/dashboard", () => ({ loadDashboardOverview: overview }));
vi.mock("@/app/researcher/sign-out-button", () => ({
  SignOutButton: () => <button>Sign out</button>,
}));
vi.mock("@/app/researcher/(protected)/overview", () => ({
  OverviewView: () => <p>Loaded research figures</p>,
}));

import DashboardPage from "@/app/researcher/(protected)/page";
import EntryReviewPage from "@/app/researcher/(protected)/entries/[id]/page";
import { DashboardSkeleton } from "@/app/researcher/(protected)/dashboard-skeleton";

beforeEach(() => {
  vi.clearAllMocks();
  access.mockResolvedValue(undefined);
  factory.mockReturnValue({
    datasetEntries: {},
    validations: {},
    validators: {},
    operationalEvents: {},
  });
});

describe("dashboard streaming", () => {
  it("does not construct repositories when authorization is refused", async () => {
    access.mockRejectedValue(new Error("403"));
    await expect(DashboardPage()).rejects.toThrow("403");
    expect(factory).not.toHaveBeenCalled();
    expect(overview).not.toHaveBeenCalled();
  });

  it("also refuses entry inspection before constructing any data repository", async () => {
    access.mockRejectedValue(new Error("403"));
    await expect(EntryReviewPage({ params: Promise.resolve({ id: "OD_1" }) })).rejects.toThrow(
      "403",
    );
    expect(factory).not.toHaveBeenCalled();
  });

  it("streams the dashboard shell before data resolves, then sends the real content", async () => {
    let release!: () => void;
    overview.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({});
        }),
    );
    const stream = await renderToReadableStream(await DashboardPage());
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let html = "";
    try {
      while (!html.includes('data-skeleton="dashboard"')) {
        const chunk = await reader.read();
        if (chunk.done) throw new Error("stream ended before the loading state");
        html += decoder.decode(chunk.value);
      }
      expect(html).toContain("Researcher dashboard");
      expect(html).toContain("Sign out");
      expect(html).toContain("Loading dashboard data");
      expect(html).not.toContain("Loaded research figures");
    } finally {
      release();
    }
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      html += decoder.decode(chunk.value);
    }
    expect(html).toContain("Loaded research figures");
  });

  it("announces loading once and hides neutral placeholders from assistive technology", () => {
    const html = renderToStaticMarkup(<DashboardSkeleton />);
    expect(html).toContain('aria-busy="true"');
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("motion-safe:animate-pulse");
    expect(html).not.toMatch(/<button|<input|<a\s/);
  });
});
