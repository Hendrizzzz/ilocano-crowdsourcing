/**
 * The dashboard service over fakes, with a hand-counted dataset.
 *
 * Every figure below is derived by hand from the fixture and asserted exactly — not because the
 * arithmetic is hard, but because a dashboard test that asserts "a number came back" proves the
 * service runs, while one that asserts THE number proves it counts. The fixture is built to put
 * one entry in each bucket, one disagreement, one correction divergence, one abstention, one
 * unrecorded proficiency, and one empty entry, so every clause of the approved rule has a row
 * that exercises it and no clause shares a row with another.
 *
 * Fixture map (qualifying counts in brackets; complete/incomplete beside it; timestamps
 * after the id where they differ from the AT("02") default):
 *
 *   E1 [3]  three `correct_natural`, agree — complete, no flag, overlap, no late arrival
 *   E2 [2]  two qualifying, second at AT("03") — complete, no flag, overlap, one late arrival
 *   E3 [1]  one qualifying plus one `cannot_evaluate` — complete, no flag, no overlap
 *   E4 [0]  no responses — incomplete
 *   E5 [3]  evaluations disagree, third at AT("04") — complete AND flagged, overlap, one late
 *   E6 [3]  two distinct corrections, third at AT("05") — complete AND flagged, overlap, one late
 *
 * Five of six entries hold a validating package, so the partition is five complete and one
 * incomplete. Overlap entries are E1, E2, E5, E6; late arrivals are r05, r10, r13 — one per
 * overlapped entry except E1, whose three packages share one instant. Validators V1..V5 carry
 * fluent / native / conversational / null / basic; V5's null is the unrecorded bucket. Thirteen
 * stored responses, twelve qualifying, one abstention, five responding validators.
 */
import { describe, expect, it, vi } from "vitest";

import type { DatasetEntry } from "@/schemas/dataset";
import type { ValidationResponse } from "@/schemas/validation";
import type { AnonymousValidatorId, ValidatorProfile } from "@/schemas/validator";

import {
  loadDashboardOverview,
  loadEntryReview,
  type DashboardRepositories,
} from "@/lib/admin/dashboard";

const AT = (day: string): string => `2026-09-${day}T12:00:00.000Z`;

const entry = (id: string): DatasetEntry => ({
  id,
  category: "origin_destination",
  sourceEntryId: 1,
  categoryName: "Origin + Destination",
  instruction: `instruction for ${id}`,
  origin: `origin of ${id}`,
  destination: `destination of ${id}`,
  transitMode: "walking",
  createdAt: AT("01"),
  isActive: true,
});

const response = (
  id: string,
  validatorId: string,
  entryId: string,
  evaluation: ValidationResponse["evaluation"],
  extra: Partial<ValidationResponse> = {},
): ValidationResponse => ({
  id,
  validatorId: validatorId as AnonymousValidatorId,
  datasetEntryId: entryId,
  batchId: "batch_01",
  evaluation,
  createdAt: AT("02"),
  updatedAt: AT("02"),
  ...extra,
});

const bilingual = {
  englishTranslation: "Go north past the market.",
  filipinoTranslation: "Dumiretso ka sa hilaga lagpas ng palengke.",
};

const ENTRIES = ["E1", "E2", "E3", "E4", "E5", "E6"].map(entry);

const RESPONSES: ValidationResponse[] = [
  response("r01", "VAL_00000001", "E1", "correct_natural", bilingual),
  response("r02", "VAL_00000002", "E1", "correct_natural", bilingual),
  response("r03", "VAL_00000003", "E1", "correct_natural", bilingual),
  response("r04", "VAL_00000001", "E2", "correct_natural", bilingual),
  response("r05", "VAL_00000002", "E2", "correct_natural", {
    ...bilingual,
    createdAt: AT("03"),
    updatedAt: AT("03"),
  }),
  response("r06", "VAL_00000001", "E3", "correct_natural", bilingual),
  response("r07", "VAL_00000004", "E3", "cannot_evaluate"),
  response("r08", "VAL_00000001", "E5", "correct_natural", bilingual),
  response("r09", "VAL_00000002", "E5", "correct_natural", bilingual),
  response("r10", "VAL_00000003", "E5", "incorrect", {
    correctedInstruction: "naurnos a balikas",
    ...bilingual,
    createdAt: AT("04"),
    updatedAt: AT("04"),
  }),
  response("r11", "VAL_00000001", "E6", "incorrect", {
    correctedInstruction: "balikas a",
    ...bilingual,
  }),
  response("r12", "VAL_00000002", "E6", "incorrect", {
    correctedInstruction: "balikas b",
    ...bilingual,
  }),
  response("r13", "VAL_00000005", "E6", "incorrect", {
    correctedInstruction: "balikas a",
    ...bilingual,
    createdAt: AT("05"),
    updatedAt: AT("05"),
  }),
];

const PROFILES = new Map<string, ValidatorProfile>([
  ["VAL_00000001", profile("VAL_00000001", "fluent")],
  ["VAL_00000002", profile("VAL_00000002", "native")],
  ["VAL_00000003", profile("VAL_00000003", "conversational")],
  ["VAL_00000004", profile("VAL_00000004", null)],
  ["VAL_00000005", profile("VAL_00000005", "basic")],
]);

function profile(
  id: string,
  proficiency: ValidatorProfile["ilocanoProficiency"],
): ValidatorProfile {
  return {
    id: id as AnonymousValidatorId,
    ilocanoProficiency: proficiency,
    createdAt: AT("01"),
    lastActiveAt: AT("02"),
    totalValidations: 1,
  };
}

function repositories(): DashboardRepositories {
  return {
    entries: {
      listAllActive: async () => ENTRIES,
      findById: async (id) => ENTRIES.find((entry) => entry.id === id) ?? null,
    },
    validations: {
      listForEntries: async (ids) => RESPONSES.filter((r) => ids.includes(r.datasetEntryId)),
      listAllValidatorIds: async () => RESPONSES.map((r) => r.validatorId),
    },
    validators: {
      listByIds: async (ids) =>
        ids.flatMap((id) => {
          const found = PROFILES.get(id);
          return found ? [found] : [];
        }),
      listAllIds: async () => [...PROFILES.keys()] as AnonymousValidatorId[],
    },
  };
}

describe("loadDashboardOverview", () => {
  it("starts independent attempt reads while the active dataset is still loading", async () => {
    const repos = repositories();
    let releaseEntries!: (entries: DatasetEntry[]) => void;
    repos.entries.listAllActive = () =>
      new Promise((resolve) => {
        releaseEntries = resolve;
      });
    const authors = vi.spyOn(repos.validations, "listAllValidatorIds");
    const enrolled = vi.spyOn(repos.validators, "listAllIds");
    const overview = loadDashboardOverview(repos);

    expect(authors).toHaveBeenCalledOnce();
    expect(enrolled).toHaveBeenCalledOnce();
    releaseEntries(ENTRIES);
    expect((await overview).totalResponses).toBe(RESPONSES.length);
  });

  it("computes every approved figure from the fixture's hand-counted values", async () => {
    const overview = await loadDashboardOverview(repositories());

    expect(overview.totalEntries).toBe(6);
    expect(overview.totalQualifyingValidations).toBe(12);
    expect(overview.attemptsWithResponses).toBe(5);
    expect(overview.enrolledAttempts).toBe(5);
    expect(overview.zeroResponseAttempts).toBe(0);
    expect(overview.totalResponses).toBe(13);
    expect(overview.cannotEvaluateCount).toBe(1);
    expect(overview.buckets).toEqual({ incomplete: 1, complete: 5 });
    expect(overview.coveragePercentage).toBe(83.3);
    expect(overview.reviewEntryIds).toEqual(["E5", "E6"]);
  });

  it("counts entries from every category, never one category's slice", async () => {
    // The merged corpus holds six categories; a total derived from a single-category read
    // would report 800 of 4,800. Two entries sharing a source-local id under different
    // categories are two entries here, and review links key on canonical ids that cannot
    // collide across them.
    const mixed: DashboardRepositories = {
      entries: {
        listAllActive: async () => [
          {
            id: "OD_42",
            category: "origin_destination",
            sourceEntryId: 42,
            categoryName: "Origin + Destination",
            instruction: "instruction for OD_42",
            origin: "origin of OD_42",
            destination: "destination of OD_42",
            transitMode: null,
            createdAt: AT("01"),
            isActive: true,
          },
          {
            id: "ODT_42",
            category: "origin_destination_transit_mode",
            sourceEntryId: 42,
            categoryName: "Origin + Destination + Transit Mode",
            instruction: "instruction for ODT_42",
            origin: "origin of ODT_42",
            destination: "destination of ODT_42",
            transitMode: "jeepney",
            createdAt: AT("01"),
            isActive: true,
          },
        ],
        findById: async () => null,
      },
      validations: { listForEntries: async () => [], listAllValidatorIds: async () => [] },
      validators: { listByIds: async () => [], listAllIds: async () => [] },
    };

    const overview = await loadDashboardOverview(mixed);

    expect(overview.totalEntries).toBe(2);
    expect(overview.totalResponses).toBe(0);
    expect(overview.buckets).toEqual({ incomplete: 2, complete: 0 });
    expect(overview.coveragePercentage).toBe(0);
  });

  it("reports overlap and late arrivals as diagnostics, never as demotions", async () => {
    // Four entries hold extra packages and three hold late arrivals, yet all five complete
    // entries stay complete: overlap is a collection diagnostic, and the partition does not
    // move because of it. E1 overlaps with no late arrival (one shared instant); E3 neither
    // overlaps nor arrives late (one package, one abstention at the same instant).
    const overview = await loadDashboardOverview(repositories());

    expect(overview.overlappingJudgmentEntries).toEqual(["E1", "E2", "E5", "E6"]);
    expect(overview.lateArrivalCount).toBe(3);
    expect(overview.lateArrivalEntryIds).toEqual(["E2", "E5", "E6"]);
    expect(overview.buckets).toEqual({ incomplete: 1, complete: 5 });
  });

  it("distributes evaluations over responses and proficiencies over validators", async () => {
    const overview = await loadDashboardOverview(repositories());

    // Eight correct_natural, four incorrect, one cannot_evaluate: thirteen stored rows.
    expect(overview.evaluationDistribution).toEqual({
      correct_natural: 8,
      correct_unnatural: 0,
      incorrect: 4,
      cannot_evaluate: 1,
    });
    // One validator per proficiency, V4 unrecorded: five responding validators.
    expect(overview.proficiencyBreakdown).toEqual({
      native: 1,
      fluent: 1,
      conversational: 1,
      basic: 1,
      not_confident: 0,
      unrecorded: 1,
    });
  });

  it("reports 0% — not NaN — over an empty dataset", async () => {
    const empty: DashboardRepositories = {
      entries: { listAllActive: async () => [], findById: async () => null },
      validations: { listForEntries: async () => [], listAllValidatorIds: async () => [] },
      validators: { listByIds: async () => [], listAllIds: async () => [] },
    };

    const overview = await loadDashboardOverview(empty);

    expect(overview.totalEntries).toBe(0);
    expect(overview.coveragePercentage).toBe(0);
    expect(Number.isNaN(overview.coveragePercentage)).toBe(false);
    expect(overview.reviewEntryIds).toEqual([]);
    expect(overview.totalResponses).toBe(0);
    expect(overview.cannotEvaluateCount).toBe(0);
    expect(overview.overlappingJudgmentEntries).toEqual([]);
    expect(overview.lateArrivalCount).toBe(0);
    expect(overview.lateArrivalEntryIds).toEqual([]);
    expect(overview.enrolledAttempts).toBe(0);
    expect(overview.attemptsWithResponses).toBe(0);
    expect(overview.zeroResponseAttempts).toBe(0);
  });
});

describe("attempt participation", () => {
  /**
   * Self-contained attempt corpora: enrolled profiles plus stored responses, with no entries
   * needed beyond one placeholder — participation figures never read the entry set.
   */
  function attemptRepositories(profiles: ValidatorProfile[], responses: ValidationResponse[]) {
    const byId = new Map(profiles.map((p) => [p.id, p]));
    return {
      entries: {
        listAllActive: async () => [entry("E1")],
        findById: async (id: string) => (id === "E1" ? entry("E1") : null),
      },
      validations: {
        listForEntries: async (ids: readonly string[]) =>
          responses.filter((r) => ids.includes(r.datasetEntryId)),
        listAllValidatorIds: async () => responses.map((r) => r.validatorId),
      },
      validators: {
        listByIds: async (ids: readonly AnonymousValidatorId[]) =>
          ids.flatMap((id) => {
            const found = byId.get(id);
            return found ? [found] : [];
          }),
        listAllIds: async () => profiles.map((p) => p.id),
      },
    } satisfies DashboardRepositories;
  }

  const silent = (id: string): ValidatorProfile => profile(id, "fluent");

  it("reports 0/0/0 over no enrolled attempts", async () => {
    const overview = await loadDashboardOverview(attemptRepositories([], []));

    expect(overview.enrolledAttempts).toBe(0);
    expect(overview.attemptsWithResponses).toBe(0);
    expect(overview.zeroResponseAttempts).toBe(0);
  });

  it("reports 1/0/1 for one enrolled attempt with no responses", async () => {
    const overview = await loadDashboardOverview(attemptRepositories([silent("VAL_00000001")], []));

    expect(overview.enrolledAttempts).toBe(1);
    expect(overview.attemptsWithResponses).toBe(0);
    expect(overview.zeroResponseAttempts).toBe(1);
  });

  it("reports 1/1/0 for one enrolled attempt with one response", async () => {
    const overview = await loadDashboardOverview(
      attemptRepositories(
        [silent("VAL_00000001")],
        [response("r01", "VAL_00000001", "E1", "correct_natural", bilingual)],
      ),
    );

    expect(overview.enrolledAttempts).toBe(1);
    expect(overview.attemptsWithResponses).toBe(1);
    expect(overview.zeroResponseAttempts).toBe(0);
  });

  it("counts one attempt once however many responses it owns", async () => {
    const mine = [1, 2, 3, 4, 5].map((n) =>
      response(`r0${n}`, "VAL_00000001", "E1", "correct_natural", bilingual),
    );
    const overview = await loadDashboardOverview(
      attemptRepositories([silent("VAL_00000001")], mine),
    );

    expect(overview.enrolledAttempts).toBe(1);
    expect(overview.attemptsWithResponses).toBe(1);
    expect(overview.zeroResponseAttempts).toBe(0);
    // And the raw volume still counts rows, not attempts.
    expect(overview.totalResponses).toBe(5);
  });

  it("reports 3/2/1 when three enroll and two respond", async () => {
    const overview = await loadDashboardOverview(
      attemptRepositories(
        [silent("VAL_00000001"), silent("VAL_00000002"), silent("VAL_00000003")],
        [
          response("r01", "VAL_00000001", "E1", "correct_natural", bilingual),
          response("r02", "VAL_00000002", "E1", "correct_natural", bilingual),
        ],
      ),
    );

    expect(overview.enrolledAttempts).toBe(3);
    expect(overview.attemptsWithResponses).toBe(2);
    expect(overview.zeroResponseAttempts).toBe(1);
  });

  it("always satisfies enrolled === withResponses + zeroResponse", async () => {
    // The partition is by set difference, so the identity holds whatever the corpus looks like —
    // including an abstention-only attempt, which responds without judging.
    const overview = await loadDashboardOverview(
      attemptRepositories(
        [silent("VAL_00000001"), silent("VAL_00000002"), silent("VAL_00000003")],
        [
          response("r01", "VAL_00000001", "E1", "cannot_evaluate"),
          response("r02", "VAL_00000002", "E1", "correct_natural", bilingual),
        ],
      ),
    );

    expect(overview.enrolledAttempts).toBe(
      overview.attemptsWithResponses + overview.zeroResponseAttempts,
    );
    expect(overview.attemptsWithResponses).toBe(2);
    expect(overview.zeroResponseAttempts).toBe(1);
  });

  it("counts an orphan response author as responding and logs the inconsistency", async () => {
    // A response whose profile cannot be read is a database inconsistency, not a third bucket.
    // The stored response stays counted; the inconsistency is logged, never rendered.
    const warnings: unknown[][] = [];
    const spy = vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
      warnings.push(args);
    });
    try {
      const overview = await loadDashboardOverview(
        attemptRepositories(
          [silent("VAL_00000001")],
          [
            response("r01", "VAL_00000001", "E1", "correct_natural", bilingual),
            response("r02", "VAL_00000009", "E1", "correct_natural", bilingual),
          ],
        ),
      );

      expect(overview.enrolledAttempts).toBe(1);
      expect(overview.attemptsWithResponses).toBe(2);
      expect(overview.zeroResponseAttempts).toBe(0);
      expect(warnings.length).toBe(1);
      expect(String(warnings[0]?.[0])).toContain("no validator profile");
      // Count only, never identifiers: a regression logging the orphan ID must fail here.
      expect(String(warnings[0]?.[0])).not.toContain("VAL_00000009");
    } finally {
      spy.mockRestore();
    }
  });

  it("leaves proficiency and completion figures untouched by silent attempts", async () => {
    const overview = await loadDashboardOverview(
      attemptRepositories(
        [profile("VAL_00000001", "fluent"), profile("VAL_00000009", "native")],
        [response("r01", "VAL_00000001", "E1", "correct_natural", bilingual)],
      ),
    );

    // The silent attempt's proficiency never enters the breakdown: it answers nothing.
    expect(overview.proficiencyBreakdown).toMatchObject({ fluent: 1, native: 0 });
    expect(overview.enrolledAttempts).toBe(2);
    expect(overview.zeroResponseAttempts).toBe(1);
  });
});

describe("loadEntryReview", () => {
  it("returns null for an unknown entry, which the page renders as not-found", async () => {
    expect(await loadEntryReview(repositories(), "E_missing")).toBeNull();
  });

  it("reports an entry complete on one qualifying response among non-qualifying ones", async () => {
    // E3 holds one qualifying response and one `cannot_evaluate`. One validating package is the
    // whole of completion, so the entry is complete — the abstention neither delays nor reduces
    // that, however many of them there are.
    const review = await loadEntryReview(repositories(), "E3");

    expect(review?.entry.id).toBe("E3");
    expect(review?.qualifyingCount).toBe(1);
    expect(review?.isComplete).toBe(true);
    expect(review?.needsReview).toBe(false);
  });

  it("returns the entry with every response annotated", async () => {
    const review = await loadEntryReview(repositories(), "E3");

    expect(review?.entry.id).toBe("E3");
    expect(review?.qualifyingCount).toBe(1);
    expect(review?.needsReview).toBe(false);
    expect(review?.responses.map((r) => r.response.id)).toEqual(["r06", "r07"]);

    const [good, abstention] = review?.responses ?? [];
    expect(good?.proficiency).toBe("fluent");
    expect(good?.qualifies).toBe(true);
    expect(good?.disqualifyReason).toBeNull();
    expect(abstention?.qualifies).toBe(false);
    expect(abstention?.disqualifyReason).toBe("unevaluable");
  });

  it("flags a disagreeing entry and orders responses oldest-first", async () => {
    const review = await loadEntryReview(repositories(), "E5");

    expect(review?.needsReview).toBe(true);
    expect(review?.isComplete).toBe(true);
    expect(review?.qualifyingCount).toBe(3);
    const createdAts = (review?.responses ?? []).map((r) => r.response.createdAt);
    expect([...createdAts].sort()).toEqual(createdAts);
  });
});
