import { describe, expect, it } from "vitest";

import { loadDashboardOverview } from "@/lib/admin/dashboard";
import { buildExportSummary, isQualifyingValidation } from "@/lib/export/records";
import type { ExportSourceWithQualifying } from "@/lib/export/records";
import { buildValidatedDataset, flattenValidatedGroups } from "@/lib/export/validated";
import type { DatasetEntry } from "@/schemas/dataset";
import type { ValidationResponse } from "@/schemas/validation";
import type { AnonymousValidatorId, ValidatorProfile } from "@/schemas/validator";

const AT = (day: string): string => `2026-09-${day}T12:00:00.000Z`;

const entry = (id: string, category = "origin_destination"): DatasetEntry => ({
  id,
  category,
  sourceEntryId: 1,
  categoryName: "Origin + Destination",
  instruction: `instruction for ${id}`,
  origin: null,
  destination: null,
  transitMode: null,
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

const naturalAnswer = {};

const ENTRIES = [
  entry("C1"),
  entry("C2"),
  entry("C3"),
  entry("C4"),
  entry("C5"),
  entry("C6"),
  entry("C7"),
  entry("X1", "landmark_guidance"),
  entry("E9"),
  entry("E10"),
  entry("E11"),
];

const RESPONSES: ValidationResponse[] = [
  response("r01", "VAL_00000001", "C1", "correct_natural", naturalAnswer),
  response("r02", "VAL_00000002", "C1", "correct_natural", naturalAnswer),
  response("r03", "VAL_00000001", "C2", "incorrect", {
    correctedInstruction: "balikas a",
    ...naturalAnswer,
  }),
  response("r04", "VAL_00000002", "C2", "incorrect", {
    correctedInstruction: "balikas a",
    ...naturalAnswer,
  }),
  response("r05", "VAL_00000003", "C2", "incorrect", {
    correctedInstruction: "balikas b",
    ...naturalAnswer,
  }),
  response("r06", "VAL_00000004", "C3", "correct_natural", naturalAnswer),
  response("r07", "VAL_00000005", "C3", "cannot_evaluate"),
  response("r08", "VAL_00000006", "C4", "correct_natural", {}),
  response("r09", "VAL_00000007", "C5", "correct_unnatural", {
    correctedInstruction: "balikas c",
  }),
  response("r10", "VAL_00000008", "X1", "correct_natural", naturalAnswer),
];

const PROFICIENCIES = new Map<string, ValidatorProfile["ilocanoProficiency"]>([
  ["VAL_00000001", "fluent"],
  ["VAL_00000002", "native"],
  ["VAL_00000003", "conversational"],
  ["VAL_00000004", "basic"],
  ["VAL_00000005", null],
  ["VAL_00000006", "fluent"],
  ["VAL_00000007", "not_confident"],
  ["VAL_00000008", "native"],
]);

function dashboardRepositories() {
  return {
    entries: {
      listAllActive: async () => ENTRIES,
      findById: async (id: string) => ENTRIES.find((e) => e.id === id) ?? null,
    },
    validations: {
      listForEntries: async (ids: readonly string[]) =>
        RESPONSES.filter((r) => ids.includes(r.datasetEntryId)),
      listAllValidatorIds: async () => RESPONSES.map((r) => r.validatorId),
    },
    validators: {
      listByIds: async (ids: readonly string[]) =>
        ids.flatMap((id) => {
          const proficiency = PROFICIENCIES.get(id);
          if (proficiency === undefined) return [];
          return [
            {
              id: id as AnonymousValidatorId,
              ilocanoProficiency: proficiency,
              createdAt: AT("01"),
              lastActiveAt: AT("02"),
              totalValidations: 1,
            },
          ];
        }),
      listAllIds: async () => [...PROFICIENCIES.keys()] as AnonymousValidatorId[],
    },
  };
}

function exportSources(): ExportSourceWithQualifying[] {
  const byId = new Map(ENTRIES.map((e) => [e.id, e]));
  return RESPONSES.flatMap((stored) => {
    const forEntry = byId.get(stored.datasetEntryId);
    if (forEntry === undefined) return [];
    return [
      {
        entry: forEntry,
        response: stored,
        proficiency: PROFICIENCIES.get(stored.validatorId) ?? null,
        qualifies: isQualifyingValidation(stored),
      },
    ];
  });
}

async function bothConsumers() {
  const sources = exportSources();
  const overview = await loadDashboardOverview(dashboardRepositories());
  const summary = buildExportSummary(ENTRIES, sources);
  const validated = buildValidatedDataset(ENTRIES, sources);
  return { overview, summary, validated };
}

function exportBuckets(summary: ReturnType<typeof buildExportSummary>) {
  const buckets = { incomplete: 0, complete: 0 };
  for (const row of summary.by_entry) {
    if (row.coverage_complete) buckets.complete += 1;
    else buckets.incomplete += 1;
  }
  return buckets;
}

describe("the dashboard and the export agree on one corpus", () => {
  it("compares THREE consumers over a corpus it actually examined", async () => {
    expect(RESPONSES.length, "the corpus must hold stored responses").toBeGreaterThan(5);
    expect(ENTRIES.length, "the corpus must hold entries").toBeGreaterThan(5);
    expect(
      new Set(RESPONSES.map((r) => r.datasetEntryId)).size,
      "more than one entry is answered",
    ).toBeGreaterThan(1);
    expect(
      ENTRIES.some((e) => RESPONSES.every((r) => r.datasetEntryId !== e.id)),
      "some entries are unanswered",
    ).toBe(true);
    const { overview, summary, validated } = await bothConsumers();
    expect(overview.totalQualifyingValidations).toBeGreaterThan(0);
    expect(summary.by_entry.length).toBe(ENTRIES.length);
    expect(flattenValidatedGroups(validated).length).toBeGreaterThan(0);
  });

  it("agrees on the total qualifying validations", async () => {
    const { overview, summary } = await bothConsumers();

    expect(overview.totalQualifyingValidations).toBe(9);
    expect(overview.totalQualifyingValidations).toBe(summary.totals.qualifying_validations);
  });

  it("agrees on valid judgment contribution counts", async () => {
    const { summary } = await bothConsumers();

    expect(summary.totals.judgment_contributions).toBe(9);
    const { isValidJudgment } = await import("@/lib/domain/validation-response");
    expect(summary.totals.judgment_contributions).toBe(RESPONSES.filter(isValidJudgment).length);
  });

  it("agrees on the complete/incomplete partition", async () => {
    const { overview, summary } = await bothConsumers();

    expect(overview.buckets).toEqual({ incomplete: 5, complete: 6 });
    expect(overview.buckets).toEqual(exportBuckets(summary));
  });

  it("agrees on how many entries have coverage complete", async () => {
    const { overview, summary } = await bothConsumers();

    expect(overview.buckets.complete).toBe(summary.totals.entries_with_coverage_complete);
  });

  it("covers exactly the complete entries in the validated dataset, no more and no fewer", async () => {
    const { overview, summary, validated } = await bothConsumers();

    const completeBySummary = new Set(
      summary.by_entry.filter((row) => row.coverage_complete).map((row) => row.dataset_entry_id),
    );
    const validatedIds = new Set(flattenValidatedGroups(validated).map((record) => record.id));

    expect(validatedIds).toEqual(completeBySummary);
    expect(validatedIds).toEqual(new Set(["C1", "C2", "C3", "C4", "C5", "X1"]));
    expect(flattenValidatedGroups(validated)).toHaveLength(overview.buckets.complete);
    expect(validated.derivation.omitted_incomplete_entries).toBe(overview.buckets.incomplete);
    expect(summary.totals.omitted_from_validated).toBe(
      validated.derivation.omitted_incomplete_entries,
    );
  });

  it("flags every review entry in the validated records, plus timestamp ties", async () => {
    const { overview, validated } = await bothConsumers();

    const flaggedValidated = flattenValidatedGroups(validated)
      .filter((record) => record.needs_review)
      .map((record) => record.id)
      .sort();

    for (const id of overview.reviewEntryIds) {
      expect(flaggedValidated).toContain(id);
    }
    expect(flaggedValidated).toEqual(["C1", "C2"]);
  });

  it("agrees on WHICH entries need review, as a set", async () => {
    const { overview, summary } = await bothConsumers();

    const flaggedByExport = summary.by_entry
      .filter((row) => row.requires_researcher_review)
      .map((row) => row.dataset_entry_id)
      .sort();
    expect(overview.reviewEntryIds).toEqual(["C2"]);
    expect(flaggedByExport).toEqual(["C2"]);
  });

  it("agrees on the corpus totals both derive", async () => {
    const { overview, summary } = await bothConsumers();
    expect(summary.totals.stored_responses).toBe(RESPONSES.length);
    expect(summary.totals.non_qualifying_validations).toBe(
      RESPONSES.length - overview.totalQualifyingValidations,
    );
  });

  it("agrees when the corpus holds NO responses at all", async () => {
    const overview = await loadDashboardOverview({
      entries: { listAllActive: async () => [], findById: async () => null },
      validations: { listForEntries: async () => [], listAllValidatorIds: async () => [] },
      validators: { listByIds: async () => [], listAllIds: async () => [] },
    });
    const summary = buildExportSummary([], []);
    const validated = buildValidatedDataset([], []);

    expect(overview.totalQualifyingValidations).toBe(summary.totals.qualifying_validations);
    expect(overview.totalQualifyingValidations).toBe(0);
    expect(overview.buckets).toEqual(exportBuckets(summary));
    expect(overview.reviewEntryIds).toEqual([]);
    expect(summary.by_entry).toEqual([]);
    expect(validated.categories.map((group) => group.records)).toEqual([[], [], [], [], [], []]);
    expect(validated.derivation.omitted_incomplete_entries).toBe(0);
  });

  it("still agrees across BOTH categories", async () => {
    const { overview, summary } = await bothConsumers();

    expect(summary.by_category.map((row) => row.category).sort()).toEqual([
      "landmark_guidance",
      "origin_destination",
    ]);
    expect(summary.by_category.reduce((sum, row) => sum + row.qualifying_validations, 0)).toBe(
      overview.totalQualifyingValidations,
    );
  });
});
