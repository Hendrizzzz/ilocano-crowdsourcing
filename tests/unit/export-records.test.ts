import { describe, expect, it } from "vitest";

import { countQualifyingValidations } from "@/lib/domain/validation-response";

import type { DatasetEntry } from "@/schemas/dataset";
import type { ValidationResponse } from "@/schemas/validation";
import type { AnonymousValidatorId, ValidatorProfile } from "@/schemas/validator";

import {
  EXPORT_RECORD_KEYS,
  buildExportRecords,
  buildExportSummary,
  groupExportRecordsByCategory,
  isQualifyingValidation,
  sortExportRecords,
  toJsonGroup,
  withEmptyCategoryGroups,
  type ExportSourceWithQualifying,
} from "@/lib/export/records";
import { buildCsv } from "@/lib/export/csv";

const AT = (day: string): string => `2026-09-${day}T12:00:00.000Z`;

const entry = (id: string, category = "origin_destination"): DatasetEntry => ({
  id,
  category,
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

const naturalAnswer = {};

const entries = [
  entry("E1"),
  entry("E2"),
  entry("E3"),
  entry("E4"),
  entry("short_greeting"),
  entry("X1", "landmark_guidance"),
];

const sources: ExportSourceWithQualifying[] = [
  source(
    response("r01", "VAL_00000001", "E1", "correct_natural", naturalAnswer),
    "fluent",
    entries[0]!,
  ),
  source(
    response("r02", "VAL_00000002", "E1", "correct_natural", naturalAnswer),
    "native",
    entries[0]!,
  ),
  source(
    response("r03", "VAL_00000001", "E2", "incorrect", {
      correctedInstruction: "balikas a",
      ...naturalAnswer,
    }),
    "fluent",
    entries[1]!,
  ),
  source(
    response("r04", "VAL_00000002", "E2", "incorrect", {
      correctedInstruction: "balikas a",
      ...naturalAnswer,
    }),
    "native",
    entries[1]!,
  ),
  source(
    response("r05", "VAL_00000003", "E2", "correct_natural", naturalAnswer),
    "conversational",
    entries[1]!,
  ),
  source(response("r06", "VAL_00000004", "E3", "cannot_evaluate"), null, entries[2]!),
  source(response("r07", "VAL_00000005", "E3", "correct_natural", {}), null, entries[2]!),
  source(
    response("r08", "VAL_00000006", "E3", "correct_unnatural", {
      correctedInstruction: "balikas c",
    }),
    null,
    entries[2]!,
  ),
  source(
    response("r09", "VAL_00000007", "X1", "correct_natural", naturalAnswer),
    "native",
    entries[5]!,
  ),
];

function source(
  stored: ValidationResponse,
  proficiency: ValidatorProfile["ilocanoProficiency"],
  forEntry: DatasetEntry,
): ExportSourceWithQualifying {
  return {
    entry: forEntry,
    response: stored,
    proficiency,
    qualifies: isQualifyingValidation(stored),
  };
}

describe("buildExportRecords", () => {
  const records = buildExportRecords(sources);

  it("emits one record per stored response, in order, and drops none", () => {
    expect(records).toHaveLength(9);
    expect(records.map((record) => record.response_id)).toEqual([
      "r01",
      "r02",
      "r03",
      "r04",
      "r05",
      "r06",
      "r07",
      "r08",
      "r09",
    ]);
  });

  it("uses exactly the declared key set — no extra key, none missing", () => {
    for (const record of records) {
      expect(Object.keys(record).sort()).toEqual([...EXPORT_RECORD_KEYS].sort());
    }
  });

  it("keeps each response attributed to its original attempt", () => {
    const [first, second] = records;
    expect(first?.attempt_id).toBe("VAL_00000001");
    expect(second?.attempt_id).toBe("VAL_00000002");
  });

  it("names one response per record and the attempt that submitted it", () => {
    for (const record of records) {
      expect(record.response_id).toMatch(/^r\d+$/);
      expect(record.attempt_id).toMatch(/^VAL_[0-9a-f]+$/);
    }
    expect(records[0]?.response_id).toBe("r01");
    expect(records[0]?.attempt_id).toBe("VAL_00000001");
  });

  it("carries the entry's source provenance on every raw record", () => {
    const recordByResponse = new Map(records.map((record) => [record.response_id, record]));
    for (const item of sources) {
      const record = recordByResponse.get(item.response.id);
      if (record === undefined) throw new Error(`no record for response ${item.response.id}`);
      expect(record.source_entry_id).toBe(String(item.entry.sourceEntryId));
      expect(record.category).toBe(item.entry.category);
      expect(record.category_name).toBe(item.entry.categoryName);
    }
    const csv = buildCsv(records, EXPORT_RECORD_KEYS);
    const header = (csv.split("\n")[0] ?? "").split(",");
    for (const key of ["source_entry_id", "category_name", "category_id"] as const) {
      expect(header).toContain(key);
    }
  });

  it("carries the numeric category id, null for a slug outside the table", () => {
    const byResponse = new Map(records.map((record) => [record.response_id, record]));
    expect(byResponse.get("r01")?.category_id).toBe("3");
    expect(byResponse.get("r09")?.category_id).toBeNull();
    expect(byResponse.get("r09")?.category).toBe("landmark_guidance");
  });
});

describe("grouped raw document", () => {
  it("sorts records numerically, never lexically", () => {
    const unsorted = buildExportRecords([
      {
        entry: { ...entries[0], id: "OD_10", sourceEntryId: 10 },
        response: { ...sources[0].response, id: "r10", datasetEntryId: "OD_10" },
        proficiency: "fluent",
        qualifies: true,
      },
      {
        entry: { ...entries[0], id: "OD_2", sourceEntryId: 2 },
        response: { ...sources[0].response, id: "r02b", datasetEntryId: "OD_2" },
        proficiency: "fluent",
        qualifies: true,
      },
    ] as ExportSourceWithQualifying[]);

    expect(sortExportRecords(unsorted).map((record) => record.dataset_entry_id)).toEqual([
      "OD_2",
      "OD_10",
    ]);
  });

  it("groups by category with the triple once per group and all six groups present", () => {
    const records = sortExportRecords(buildExportRecords(sources));
    const groups = withEmptyCategoryGroups(groupExportRecordsByCategory(records)).map(toJsonGroup);
    expect(groups.map((group) => group.category)).toEqual([
      "destination_only",
      "destination_transit_mode",
      "origin_destination",
      "origin_destination_transit_mode",
      "complex_preference_expressions",
      "double_transit_mode",
      "landmark_guidance",
    ]);
    expect(groups[2]?.category_id).toBe(3);
    expect(groups[6]?.category_id).toBeNull();
    expect(groups[2]?.responses).toHaveLength(8);
    expect(groups[6]?.responses).toHaveLength(1);
    for (const response of groups[2]?.responses ?? []) {
      expect(response).not.toHaveProperty("category");
      expect(response).not.toHaveProperty("category_name");
      expect(response).not.toHaveProperty("category_id");
    }
    const csv = buildCsv(records, EXPORT_RECORD_KEYS);
    const header = (csv.split("\n")[0] ?? "").split(",");
    expect(header[0]).toBe("category_id");
    expect(csv.trimEnd().split("\n")).toHaveLength(records.length + 1);
  });
});

describe("buildExportRecords continued", () => {
  const records = buildExportRecords(sources);

  it("carries the judgment contribution so totals are recomputable", () => {
    const byValidation = new Map(records.map((record) => [record.response_id, record]));

    expect(byValidation.get("r07")).toMatchObject({
      qualifies_toward_completion: "true",
      contributes_judgment: "true",
    });
    expect(byValidation.get("r08")).toMatchObject({
      qualifies_toward_completion: "true",
      contributes_judgment: "true",
    });
  });

  it("records an absent correction as null on an abstention", () => {
    const abstention = records[5];
    expect(abstention?.corrected_instruction).toBeNull();
    expect(abstention?.qualifies_toward_completion).toBe("false");
    expect(abstention?.contributes_judgment).toBe("false");
  });

  it("carries the self-reported proficiency as stored, including an unrecorded one", () => {
    expect(records.map((record) => record.self_reported_proficiency)).toEqual([
      "fluent",
      "native",
      "fluent",
      "native",
      "conversational",
      null,
      null,
      null,
      "native",
    ]);
  });

  it("carries the entry's category on every record, including a second category", () => {
    const byCategory = new Map(records.map((record) => [record.dataset_entry_id, record.category]));

    expect(byCategory.get("E1")).toBe("origin_destination");
    expect(byCategory.get("E3")).toBe("origin_destination");
    expect(byCategory.get("X1")).toBe("landmark_guidance");
    expect(new Set(records.map((record) => record.category)).size).toBe(2);
  });
});

describe("buildExportSummary", () => {
  const summary = buildExportSummary(entries, sources);

  it("reports each entry's counts from the stored rows", () => {
    const byId = new Map(summary.by_entry.map((row) => [row.dataset_entry_id, row]));

    expect(byId.get("E1")).toEqual({
      dataset_entry_id: "E1",
      category: "origin_destination",
      qualifying_validations: 2,
      non_qualifying_validations: 0,
      judgment_contributions: 2,
      stored_responses: 2,
      distinct_attempts: 2,
      coverage_complete: true,
      requires_researcher_review: false,
    });
    expect(byId.get("E3")).toMatchObject({
      qualifying_validations: 2,
      non_qualifying_validations: 1,
      judgment_contributions: 2,
      stored_responses: 3,
      distinct_attempts: 3,
      coverage_complete: true,
      requires_researcher_review: true,
    });
    expect(byId.get("E4")).toMatchObject({
      qualifying_validations: 0,
      judgment_contributions: 0,
      stored_responses: 0,
      distinct_attempts: 0,
      coverage_complete: false,
    });
  });

  it("flags an entry whose qualifying evaluations disagree, and leaves an agreeing one alone", () => {
    const byId = new Map(summary.by_entry.map((row) => [row.dataset_entry_id, row]));
    expect(byId.get("E2")?.requires_researcher_review).toBe(true);
    expect(byId.get("E2")?.qualifying_validations).toBe(3);
    expect(byId.get("E2")?.judgment_contributions).toBe(3);
    expect(byId.get("E2")?.coverage_complete).toBe(true);
    expect(byId.get("E1")?.requires_researcher_review).toBe(false);
  });

  it("does not flag agreeing judgment responses", () => {
    const varied = sources.map((item) =>
      item.response.id === "r02"
        ? {
            ...item,
            response: {
              ...item.response,
            },
          }
        : item,
    );

    const byId = new Map(
      buildExportSummary(entries, varied).by_entry.map((row) => [row.dataset_entry_id, row]),
    );
    expect(byId.get("E1")?.requires_researcher_review).toBe(false);
  });

  it("sums the qualifying total PER ENTRY rather than counting globally", () => {
    const globalCount = countQualifyingForTest(sources.map((item) => item.response));
    expect(globalCount).toBe(6);

    expect(summary.totals.qualifying_validations).toBe(8);
    expect(summary.generated_from.distinct_attempts).toBe(7);
  });

  it("sums valid judgments per entry and reproduces them from raw records", () => {
    const records = buildExportRecords(sources);
    const flagged = (key: "contributes_judgment"): number =>
      records.filter((record) => record[key] === "true").length;

    expect(summary.totals.judgment_contributions).toBe(8);
    expect(summary.totals.judgment_contributions).toBe(flagged("contributes_judgment"));
  });

  it("reports totals that the exported records reproduce", () => {
    const records = buildExportRecords(sources);
    const qualifyingInRecords = records.filter(
      (record) => record.qualifies_toward_completion === "true",
    ).length;

    expect(summary.totals.qualifying_validations).toBe(qualifyingInRecords);
    expect(summary.totals.stored_responses).toBe(records.length);
    expect(summary.totals.non_qualifying_validations).toBe(records.length - qualifyingInRecords);
    expect(summary.totals.stored_responses).toBe(
      summary.totals.qualifying_validations + summary.totals.non_qualifying_validations,
    );
  });

  it("groups by category, so a consumer can select one without inferring it", () => {
    expect(summary.by_category).toEqual([
      {
        category: "origin_destination",
        entries: 5,
        qualifying_validations: 7,
        non_qualifying_validations: 1,
        judgment_contributions: 7,
        stored_responses: 8,
      },
      {
        category: "landmark_guidance",
        entries: 1,
        qualifying_validations: 1,
        non_qualifying_validations: 0,
        judgment_contributions: 1,
        stored_responses: 1,
      },
    ]);
    for (const field of [
      "qualifying_validations",
      "non_qualifying_validations",
      "judgment_contributions",
      "stored_responses",
      "entries",
    ] as const) {
      expect(summary.by_category.reduce((sum, row) => sum + row[field], 0)).toBe(
        field === "entries" ? summary.by_entry.length : summary.totals[field],
      );
    }
  });

  it("reports an entry with no responses without inventing one", () => {
    const rows = summary.by_entry;
    expect(rows).toHaveLength(entries.length);
    expect(rows).toHaveLength(6);
    expect(rows.find((row) => row.dataset_entry_id === "E4")).toMatchObject({
      stored_responses: 0,
    });
  });

  it("marks completion from the shared predicate, and carries no target", () => {
    const byId = new Map(summary.by_entry.map((row) => [row.dataset_entry_id, row]));

    expect(byId.get("E1")?.coverage_complete).toBe(true);
    expect(byId.get("E2")?.coverage_complete).toBe(true);
    expect(byId.get("E3")?.coverage_complete).toBe(true);
    expect(byId.get("E4")?.coverage_complete).toBe(false);
    expect(byId.get("X1")?.coverage_complete).toBe(true);
    expect(JSON.stringify(summary)).not.toContain("coverage_target");
    expect("coverage_target" in (summary.generated_from as object)).toBe(false);
  });

  it("states how many entries the validated dataset omits, by count not by presence", () => {
    expect(summary.totals.omitted_from_validated).toBe(2);
    expect(summary.totals.omitted_from_validated).toBe(
      summary.by_entry.filter((row) => !row.coverage_complete).length,
    );
  });
});

describe("the two artifacts describe the same records", () => {
  it("produces one CSV row per JSON record", () => {
    const records = buildExportRecords(sources);
    const csv = buildCsv(records, EXPORT_RECORD_KEYS);

    expect(csv.trimEnd().split("\n")).toHaveLength(records.length + 1);
    expect(csv.trimEnd().split("\n")).toHaveLength(10);
    expect(csv.split("\n")[0]).toBe(EXPORT_RECORD_KEYS.join(","));
  });
});

function countQualifyingForTest(rows: readonly ValidationResponse[]): number {
  return countQualifyingValidations(rows);
}
