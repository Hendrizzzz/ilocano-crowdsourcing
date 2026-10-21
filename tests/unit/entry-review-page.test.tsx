import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound() was called");
  },
  forbidden: () => {
    throw new Error("forbidden() was called");
  },
  redirect: () => {
    throw new Error("redirect() was called");
  },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
}));

const KNOWN_ID = "OD_0001";

const askedFor: string[] = [];

vi.mock("@/lib/repositories/supabase", () => ({
  createSupabaseRepositories: () => ({
    datasetEntries: {
      listActive: async () => [],
      listAllActive: async () => [],
      findById: async (id: string) => {
        askedFor.push(id);
        if (id !== KNOWN_ID) return null;
        return {
          id,
          category: "origin_destination",
          sourceEntryId: 1,
          categoryName: "Origin + Destination",
          instruction: "Iti Baguio Athletic Bowl ti ayanko.",
          origin: "Baguio Athletic Bowl",
          destination: "Baguio Convention Center",
          transitMode: "jeepney",
          createdAt: "2026-09-01T12:00:00.000Z",
          isActive: true,
        };
      },
    },
    validations: {
      listForEntries: async () => [
        {
          id: "r01",
          validatorId: "VAL_00000001",
          datasetEntryId: KNOWN_ID,
          batchId: "batch_01",
          evaluation: "correct_natural",
          createdAt: "2026-09-02T12:00:00.000Z",
          updatedAt: "2026-09-02T12:00:00.000Z",
        },
      ],
    },
    validators: {
      listByIds: async (ids: readonly string[]) =>
        ids.map((id) => ({
          id,
          ilocanoProficiency: "fluent" as const,
          createdAt: "2026-09-01T12:00:00.000Z",
          lastActiveAt: "2026-09-02T12:00:00.000Z",
          totalValidations: 1,
        })),
    },
  }),
}));

import EntryReviewPage from "@/app/researcher/(protected)/entries/[id]/page";

const renderRoute = async (id: string): Promise<string> =>
  renderToStaticMarkup(await EntryReviewPage({ params: Promise.resolve({ id }) }));

describe("the per-entry review route", () => {
  it("passes the route's id to the data source and renders the review", async () => {
    const html = await renderRoute(KNOWN_ID);
    expect(askedFor).toContain(KNOWN_ID);
    expect(html).toContain("Entry review");
    expect(html).toContain("Original Ilocano instruction");
    expect(html).toContain("Iti Baguio Athletic Bowl ti ayanko.");
    expect(html).toContain("Baguio Convention Center");
    expect(html).toContain('<main id="main"');
  });

  it("calls notFound() for an authorized request naming an absent entry", async () => {
    askedFor.length = 0;

    await expect(renderRoute("OD_9999")).rejects.toThrow(/notFound\(\) was called/);
    expect(askedFor).toEqual(["OD_9999"]);
  });

  it("renders no research content when the entry is absent", async () => {
    let rendered = false;
    try {
      await renderRoute("OD_9999");
      rendered = true;
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
    }

    expect(rendered).toBe(false);
  });
});
