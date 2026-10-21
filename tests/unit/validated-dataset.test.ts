import { describe, expect, it } from "vitest";

import {
  buildValidatedDataset,
  flattenValidatedGroups,
  validatedCsvRow,
  validatedIlocanoFor,
  VALIDATED_RECORD_KEYS,
  type ValidatedRecord,
} from "@/lib/export/validated";
import { buildCsv } from "@/lib/export/csv";
import { buildExportRecords } from "@/lib/export/records";
import type { ExportSourceWithQualifying } from "@/lib/export/records";
import type { DatasetEntry } from "@/schemas/dataset";
import { parseTransitModeCsvCell, serializeTransitModeCsvCell } from "@/lib/domain/transit-mode";
import type { ValidationResponse } from "@/schemas/validation";
import type { AnonymousValidatorId } from "@/schemas/validator";

const AT = (day: string, ms = "00:00:00.000Z"): string => `2026-09-${day}T${ms}`;

const entry = (id: string): DatasetEntry => ({
  id,
  category: "origin_destination",
  sourceEntryId: 1,
  categoryName: "Origin + Destination",
  instruction: `instruction for ${id}`,
  origin: `origin of ${id}`,
  destination: `destination of ${id}`,
  transitMode: null,
  createdAt: AT("01"),
  isActive: true,
});

const ENTRIES = ["E1", "E2", "E3", "E4", "E5", "E6"].map(entry);
const BY_ID = new Map(ENTRIES.map((e) => [e.id, e]));

function response(
  id: string,
  validatorId: string,
  entryId: string,
  evaluation: ValidationResponse["evaluation"],
  at: string,
  extra: Partial<ValidationResponse> = {},
): ValidationResponse {
  return {
    id,
    validatorId: validatorId as AnonymousValidatorId,
    datasetEntryId: entryId,
    batchId: "batch_01",
    evaluation,
    createdAt: at,
    updatedAt: at,
    ...extra,
  } as ValidationResponse;
}

const naturalAnswer = {};

const SOURCES: ExportSourceWithQualifying[] = [
  {
    entry: BY_ID.get("E1")!,
    response: response("rv01", "VAL_00000001", "E1", "correct_natural", AT("02"), naturalAnswer),
    proficiency: "fluent",
    qualifies: true,
  },
  {
    entry: BY_ID.get("E1")!,
    response: response("rv02", "VAL_00000002", "E1", "correct_natural", AT("03"), {}),
    proficiency: "native",
    qualifies: true,
  },
  {
    entry: BY_ID.get("E2")!,
    response: response("rv03", "VAL_00000001", "E2", "incorrect", AT("02"), {
      correctedInstruction: "naurnos a balikas",
      ...naturalAnswer,
    }),
    proficiency: "fluent",
    qualifies: true,
  },
  {
    entry: BY_ID.get("E2")!,
    response: response("rv04", "VAL_00000002", "E2", "correct_natural", AT("03"), naturalAnswer),
    proficiency: "native",
    qualifies: true,
  },
  {
    entry: BY_ID.get("E3")!,
    response: response("rv05", "VAL_00000001", "E3", "correct_natural", AT("02"), naturalAnswer),
    proficiency: "fluent",
    qualifies: true,
  },
  {
    entry: BY_ID.get("E3")!,
    response: response("rv06", "VAL_00000002", "E3", "correct_natural", AT("02"), {}),
    proficiency: "native",
    qualifies: true,
  },
  {
    entry: BY_ID.get("E4")!,
    response: response("rv07", "VAL_00000003", "E4", "cannot_evaluate", AT("02")),
    proficiency: null,
    qualifies: false,
  },
  {
    entry: BY_ID.get("E5")!,
    response: response("rv08", "VAL_00000001", "E5", "correct_natural", AT("02"), naturalAnswer),
    proficiency: "fluent",
    qualifies: true,
  },
  {
    entry: BY_ID.get("E6")!,
    response: response("rv09", "VAL_00000004", "E6", "correct_natural", AT("02")),
    proficiency: "conversational",
    qualifies: true,
  },
  {
    entry: BY_ID.get("E6")!,
    response: response("rv10", "VAL_00000005", "E6", "correct_natural", AT("03"), {}),
    proficiency: null,
    qualifies: true,
  },
  {
    entry: BY_ID.get("E6")!,
    response: response("rv11", "VAL_00000006", "E6", "correct_natural", AT("04"), {}),
    proficiency: null,
    qualifies: true,
  },
];

const byId = (records: readonly ValidatedRecord[]): Map<string, ValidatedRecord> =>
  new Map(records.map((record) => [record.id, record]));

describe("buildValidatedDataset", () => {
  it("derives one candidate per complete entry from its earliest valid judgment", () => {
    const records = flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES));

    expect(records.map((record) => record.id)).toEqual(["E1", "E2", "E3", "E5", "E6"]);
    const byEntry = byId(records);
    expect(byEntry.get("E1")?.source_response_id).toBe("rv01");
    expect(byEntry.get("E2")?.source_response_id).toBe("rv03");
    expect(byEntry.get("E5")?.source_response_id).toBe("rv08");
    expect(byEntry.get("E6")?.source_response_id).toBe("rv09");
  });

  it("takes the correction where one was required and the instruction otherwise", () => {
    const byEntry = byId(flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES)));
    expect(byEntry.get("E2")?.validated_ilocano).toBe("naurnos a balikas");
    expect(byEntry.get("E5")?.validated_ilocano).toBe("instruction for E5");
  });

  it("lets a later qualifying response neither displace nor dilute the earliest", () => {
    const byEntry = byId(flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES)));

    expect(byEntry.get("E1")?.source_response_id).toBe("rv01");
    expect(byEntry.get("E1")?.needs_review).toBe(false);
    expect(byEntry.get("E2")?.needs_review).toBe(true);
  });

  it("flags a timestamp tie with nothing else to blame and decides it in the open", () => {
    const byEntry = byId(flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES)));

    expect(byEntry.get("E3")?.needs_review).toBe(true);
    expect(byEntry.get("E3")?.source_response_id).toBe("rv05");
  });

  it("does not flag agreeing judgments merely because several attempts responded", () => {
    const byEntry = byId(flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES)));

    expect(byEntry.get("E6")?.validated_ilocano).toBe("instruction for E6");
    expect(byEntry.get("E6")?.needs_review).toBe(false);
  });

  it("omits incomplete entries and states the omission count", () => {
    const dataset = buildValidatedDataset(ENTRIES, SOURCES);

    expect(byId(flattenValidatedGroups(dataset)).has("E4")).toBe(false);
    expect(dataset.derivation.omitted_incomplete_entries).toBe(1);
    expect(dataset.derivation.status).toBe("mechanical-candidate-pending-adjudication");
    expect(dataset.derivation.rule).toBe("earliest-valid-judgment-by-server-created-at");
    expect(dataset.derivation.tie_break).toBe(
      "smallest-validation-id-arbitrary-carries-no-meaning",
    );
  });

  it("names the judgment supplier and nothing else as the record's provenance", () => {
    const records = flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES));

    for (const record of records) {
      expect(record.source_response_id).toMatch(/^rv\d+$/);
      expect(record.source_attempt_id).toMatch(/^VAL_[0-9a-f]+$/);
    }
    const withoutProvenance = JSON.stringify(
      records.map((record) => {
        const rest: Record<string, unknown> = { ...record };
        delete rest.source_response_id;
        delete rest.source_attempt_id;
        return rest;
      }),
    );
    for (const id of [
      "VAL_00000001",
      "VAL_00000002",
      "VAL_00000003",
      "VAL_00000004",
      "VAL_00000005",
      "VAL_00000006",
    ]) {
      expect(withoutProvenance).not.toContain(id);
    }
    expect(Object.keys(records[0] ?? {}).sort()).toEqual(
      [
        "category",
        "category_name",
        "evaluation",
        "id",
        "adjudication_status",
        "needs_review",
        "output",
        "self_reported_proficiency",
        "source_attempt_id",
        "source_entry_id",
        "source_response_id",
        "validated_ilocano",
      ].sort(),
    );
  });

  it("carries the entry's source provenance on every validated record", () => {
    const byEntry = byId(flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES)));

    for (const [id, record] of byEntry) {
      const entry = ENTRIES.find((candidate) => candidate.id === id);
      expect(record?.source_entry_id).toBe(entry?.sourceEntryId);
      expect(record?.category_name).toBe(entry?.categoryName);
    }
    const records = flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES));
    for (const record of records) {
      const row = validatedCsvRow(record);
      expect(row.source_entry_id).toBe(String(record.source_entry_id));
      expect(row.category_name).toBe(record.category_name);
    }
  });

  it("attributes evaluation and proficiency to the supplying judgment", () => {
    const byEntry = byId(flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES)));

    expect(byEntry.get("E2")).toMatchObject({
      category: "origin_destination",
      evaluation: "incorrect",
      self_reported_proficiency: "fluent",
      source_response_id: "rv03",
      source_attempt_id: "VAL_00000001",
    });
    expect(byEntry.get("E6")).toMatchObject({
      category: "origin_destination",
      evaluation: "correct_natural",
      self_reported_proficiency: "conversational",
      source_response_id: "rv09",
      source_attempt_id: "VAL_00000004",
    });
  });

  it("links every record back to a row of the raw document", () => {
    const records = flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES));
    const rawIds = new Set(buildExportRecords(SOURCES).map((record) => record.response_id));

    expect(records.length).toBeGreaterThan(0);
    for (const record of records) {
      expect(rawIds.has(record.source_response_id)).toBe(true);
    }
  });

  it("flattens to CSV rows with the same leaf values", () => {
    const records = flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES));

    for (const record of records) {
      const row = validatedCsvRow(record);
      expect(Object.keys(row).sort()).toEqual([...VALIDATED_RECORD_KEYS].sort());
      expect(row.id).toBe(record.id);
      expect(row.validated_ilocano).toBe(record.validated_ilocano);
      expect(row.evaluation).toBe(record.evaluation);
      expect(row.self_reported_proficiency).toBe(record.self_reported_proficiency);
      expect(row.source_response_id).toBe(record.source_response_id);
      expect(row.source_attempt_id).toBe(record.source_attempt_id);
      expect(row.origin).toBe(record.output.origin);
      expect(row.destination).toBe(record.output.destination);
      if (Array.isArray(record.output.transit_mode)) {
        expect(row.transit_mode).toBe(serializeTransitModeCsvCell(record.output.transit_mode));
        expect(parseTransitModeCsvCell(row.transit_mode)).toEqual(record.output.transit_mode);
      } else {
        expect(row.transit_mode).toBe(record.output.transit_mode);
      }
      expect(row.needs_review).toBe(record.needs_review ? "true" : "false");
      expect(row.adjudication_status).toBe("pending");
      expect(record.adjudication_status).toBe("pending");
    }
  });

  it("carries the numeric category id on every CSV row", () => {
    const records = flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES));
    for (const record of records) {
      expect(validatedCsvRow(record).category_id).toBe("3");
    }
  });
});

describe("grouped validated document", () => {
  const bilingualComplete = {};

  function completeEntry(
    id: string,
    category: DatasetEntry["category"],
    sourceEntryId: number,
    categoryName: string,
    transitMode: DatasetEntry["transitMode"] = null,
  ): DatasetEntry {
    return {
      id,
      category,
      sourceEntryId,
      categoryName,
      instruction: `instruction for ${id}`,
      origin: `origin of ${id}`,
      destination: `destination of ${id}`,
      transitMode,
      createdAt: AT("01"),
      isActive: true,
    };
  }

  function completeSource(
    entry: DatasetEntry,
    responseId: string,
    validatorId: string,
  ): ExportSourceWithQualifying {
    return {
      entry,
      response: {
        id: responseId,
        validatorId: validatorId as AnonymousValidatorId,
        datasetEntryId: entry.id,
        batchId: "batch_01",
        evaluation: "correct_natural",
        createdAt: AT("02"),
        updatedAt: AT("02"),
        ...bilingualComplete,
      } as ValidationResponse,
      proficiency: "fluent",
      qualifies: true,
    };
  }

  it("groups records by category in category_id order with numeric suffix order", () => {
    const entries = [
      completeEntry("OD_10", "origin_destination", 10, "Origin + Destination"),
      completeEntry("D_2", "destination_only", 2, "Destination Only"),
      completeEntry("D_1", "destination_only", 1, "Destination Only"),
      completeEntry("CPE_3", "complex_preference_expressions", 3, "Complex/Preference Expressions"),
    ];
    const sources = entries.map((entry, index) =>
      completeSource(entry, `rv${index}`, `VAL_0000000${index}`),
    );

    const dataset = buildValidatedDataset(entries, sources);
    expect(dataset.categories.map((group) => group.category_id)).toEqual([1, 2, 3, 4, 5, 6]);
    const nonEmpty = dataset.categories.filter((group) => group.records.length > 0);
    expect(nonEmpty.map((group) => group.category)).toEqual([
      "destination_only",
      "origin_destination",
      "complex_preference_expressions",
    ]);
    const destinationOnly = nonEmpty[0];
    expect(destinationOnly?.records.map((record) => record.id)).toEqual(["D_1", "D_2"]);
    expect(dataset.derivation.omitted_incomplete_entries).toBe(0);
  });

  it("establishes the category triple once per group and strips it from member records", () => {
    const entries = [
      completeEntry("DT_7", "destination_transit_mode", 7, "Destination + Transit Mode"),
    ];
    const sources = [completeSource(entries[0] as DatasetEntry, "rv0", "VAL_00000000")];

    const dataset = buildValidatedDataset(entries, sources);
    const group = dataset.categories.find(
      (candidate) => candidate.category === "destination_transit_mode",
    );

    expect(group?.category_id).toBe(2);
    expect(group?.category).toBe("destination_transit_mode");
    expect(group?.category_name).toBe("Destination + Transit Mode");
    expect(group?.records).toHaveLength(1);
    expect(group?.records[0]).not.toHaveProperty("category");
    expect(group?.records[0]).not.toHaveProperty("category_name");
    expect(group?.records[0]).toMatchObject({ category_id: 2, id: "DT_7", source_entry_id: 7 });
    expect(flattenValidatedGroups(dataset)).toHaveLength(1);
    expect(flattenValidatedGroups(dataset)[0]).toMatchObject({
      id: "DT_7",
      category: "destination_transit_mode",
      category_name: "Destination + Transit Mode",
    });
  });

  it("carries all six groups empty at pristine zero state", () => {
    const dataset = buildValidatedDataset(ENTRIES, []);

    expect(dataset.categories.map((group) => group.category_id)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const group of dataset.categories) expect(group.records).toEqual([]);
    expect(dataset.derivation.omitted_incomplete_entries).toBe(ENTRIES.length);
  });

  it("serializes a private_vehicle record with the exact label in both forms", () => {
    const privateEntry: DatasetEntry = {
      ...completeEntry(
        "ODT_63",
        "origin_destination_transit_mode",
        63,
        "Origin + Destination + Transit Mode",
      ),
      transitMode: "private_vehicle",
    };
    const sources = [completeSource(privateEntry, "rv0", "VAL_00000000")];

    const dataset = buildValidatedDataset([privateEntry], sources);
    const record = flattenValidatedGroups(dataset)[0];

    expect(record?.output.transit_mode).toBe("private_vehicle");
    expect(validatedCsvRow(record as ValidatedRecord).transit_mode).toBe("private_vehicle");
    expect(JSON.stringify(dataset)).toContain('"transit_mode":"private_vehicle"');
  });

  it("preserves a Double Transit Mode pair in both forms without selecting a mode", () => {
    const pairEntry: DatasetEntry = {
      ...completeEntry("DTM_1", "double_transit_mode", 1, "Double Transit Mode"),
      origin: null,
      destination: "Abanao Square",
      transitMode: ["jeepney", "walking"],
    };
    const sources = [completeSource(pairEntry, "rv0", "VAL_00000000")];

    const dataset = buildValidatedDataset([pairEntry], sources);
    const record = flattenValidatedGroups(dataset)[0];
    expect(record?.output.transit_mode).toEqual(["jeepney", "walking"]);
    expect(validatedCsvRow(record as ValidatedRecord).transit_mode).toBe('["jeepney","walking"]');
    expect(JSON.stringify(dataset)).toContain('"transit_mode":["jeepney","walking"]');
    const group = dataset.categories.find(
      (candidate) => candidate.category === "double_transit_mode",
    );
    expect(group?.category_id).toBe(6);
    expect(group?.records).toHaveLength(1);
    expect(group?.records.map((member) => member.id)).toEqual(["DTM_1"]);
  });
});

describe("validated CSV document", () => {
  it("carries the same records under the validated key set", () => {
    const records = flattenValidatedGroups(buildValidatedDataset(ENTRIES, SOURCES));
    const csv = buildCsv(records.map(validatedCsvRow), VALIDATED_RECORD_KEYS);
    const lines = csv.trimEnd().split("\n");

    expect(lines[0]).toBe(VALIDATED_RECORD_KEYS.join(","));
    expect(lines).toHaveLength(records.length + 1);
  });

  it("quotes research text without changing it", () => {
    const nasty: ValidatedRecord = {
      id: "E9",
      source_entry_id: 9,
      category: "origin_destination",
      category_name: "Origin + Destination",
      validated_ilocano: 'Iti, Baguio — " Athletic Bowl',
      evaluation: "correct_natural",
      self_reported_proficiency: "native",
      output: { origin: null, destination: null, transit_mode: null },
      source_response_id: "rv99",
      source_attempt_id: "VAL_00000009",
      needs_review: true,
      adjudication_status: "pending",
    };
    const [, row] = buildCsv([validatedCsvRow(nasty)], VALIDATED_RECORD_KEYS)
      .trimEnd()
      .split("\n");

    expect(row).toContain('"Iti, Baguio — "" Athletic Bowl"');
    expect(row?.endsWith(",rv99,VAL_00000009,true,pending")).toBe(true);
  });
});

describe("validatedIlocanoFor", () => {
  it("refuses a qualifying-shaped response missing its required correction", () => {
    const broken = response("rv99", "VAL_00000001", "E9", "incorrect", AT("02"), naturalAnswer);

    expect(() => validatedIlocanoFor(entry("E9"), broken)).toThrow(/does not carry/);
  });
});
