/** Mechanical candidates pending thesis-approved adjudication. Raw exports retain every response. */

import {
  isCorrectionRequired,
  isEntryComplete,
  isValidJudgment,
  type ValidationEvaluation,
} from "@/lib/domain/validation-response";
import {
  categoryRowForSlug,
  compareCanonicalEntryIds,
  DATASET_CATEGORY_TABLE,
} from "@/lib/domain/categories";
import { serializeTransitModeCsvCell, type TransitModeValue } from "@/lib/domain/transit-mode";
import { requiresResearcherReview } from "@/lib/domain/review-flags";
import type { DatasetEntry } from "@/schemas/dataset";
import type { ValidationResponse } from "@/schemas/validation";
import type { ExportSourceWithQualifying } from "./records";

export const VALIDATED_RECORD_KEYS = [
  "category_id",
  "category",
  "category_name",
  "id",
  "source_entry_id",
  "validated_ilocano",
  "evaluation",
  "self_reported_proficiency",
  "origin",
  "destination",
  "transit_mode",
  "source_response_id",
  "source_attempt_id",
  "needs_review",
  "adjudication_status",
] as const;

export type ValidatedRecordKey = (typeof VALIDATED_RECORD_KEYS)[number];

export interface ValidatedRecord {
  readonly id: string;

  readonly source_entry_id: number;
  readonly category: string;

  readonly category_name: string;
  readonly validated_ilocano: string;

  readonly evaluation: ValidationEvaluation;

  readonly self_reported_proficiency: string | null;
  readonly output: {
    readonly origin: string | null;
    readonly destination: string | null;

    readonly transit_mode: TransitModeValue;
  };

  readonly source_response_id: string;

  readonly source_attempt_id: string;
  readonly needs_review: boolean;
  readonly adjudication_status: "pending";
}

export type ValidatedCsvRow = Readonly<Record<ValidatedRecordKey, string | null>>;

export interface ValidatedCategoryGroup {
  readonly category_id: number | null;
  readonly category: string;
  readonly category_name: string | null;

  readonly records: GroupedValidatedRecord[];
}

export type GroupedValidatedRecord = Omit<ValidatedRecord, "category" | "category_name"> & {
  readonly category_id: number | null;
};

export interface ValidatedDerivation {
  readonly status: "mechanical-candidate-pending-adjudication";
  readonly rule: "earliest-valid-judgment-by-server-created-at";
  readonly tie_break: "smallest-validation-id-arbitrary-carries-no-meaning";

  readonly omitted_incomplete_entries: number;
}

export interface ValidatedDataset {
  readonly derivation: ValidatedDerivation;
  readonly categories: readonly ValidatedCategoryGroup[];
}

export function validatedIlocanoFor(entry: DatasetEntry, response: ValidationResponse): string {
  if (!isCorrectionRequired(response.evaluation)) return entry.instruction;
  const correction = response.correctedInstruction;
  if (typeof correction === "string" && correction.trim().length > 0) return correction;
  throw new Error(`valid judgment ${response.id} requires a correction it does not carry`);
}

function orderedByServerClock(
  rows: readonly ExportSourceWithQualifying[],
): ExportSourceWithQualifying[] {
  return [...rows].sort(
    (left, right) =>
      left.response.createdAt.localeCompare(right.response.createdAt) ||
      (left.response.id < right.response.id ? -1 : left.response.id > right.response.id ? 1 : 0),
  );
}

/** Tied earliest valid judgments need human review; ID order carries no research meaning. */
function hasSupplierTie(rows: readonly ExportSourceWithQualifying[]): boolean {
  const ats = rows
    .filter((row) => isValidJudgment(row.response))
    .map((row) => row.response.createdAt)
    .sort();
  return ats.length > 1 && ats[0] === ats[1];
}

export function buildValidatedDataset(
  entries: readonly DatasetEntry[],
  sources: readonly ExportSourceWithQualifying[],
): ValidatedDataset {
  const groups = new Map<string, ExportSourceWithQualifying[]>();
  for (const entry of entries) groups.set(entry.id, []);
  for (const source of sources) {
    // Same orphan rule as the raw summary: a response whose entry is not in the supplied set has
    // no entry row to derive from, and inventing one would fabricate a dataset entry.
    groups.get(source.entry.id)?.push(source);
  }

  const byCategory = new Map<string, ValidatedRecord[]>();
  for (const entry of entries) {
    const rows = groups.get(entry.id) ?? [];
    if (!isEntryComplete(rows.map((row) => row.response))) continue;
    const supplier = orderedByServerClock(rows).find((row) => isValidJudgment(row.response));
    if (supplier === undefined) throw new Error(`complete entry ${entry.id} has no valid judgment`);
    const judgment = supplier.response;
    const record: ValidatedRecord = {
      id: entry.id,
      source_entry_id: entry.sourceEntryId,
      category: entry.category,
      category_name: entry.categoryName,
      validated_ilocano: validatedIlocanoFor(entry, judgment),
      evaluation: judgment.evaluation,
      self_reported_proficiency: supplier.proficiency,
      output: {
        origin: entry.origin,
        destination: entry.destination,
        transit_mode: entry.transitMode,
      },
      source_response_id: judgment.id,
      source_attempt_id: judgment.validatorId,
      needs_review:
        requiresResearcherReview(rows.map((row) => row.response)) || hasSupplierTie(rows),
      adjudication_status: "pending",
    };
    const list = byCategory.get(entry.category);
    if (list === undefined) byCategory.set(entry.category, [record]);
    else list.push(record);
  }

  const categories: ValidatedCategoryGroup[] = [];
  const seen = new Set<string>();
  for (const row of DATASET_CATEGORY_TABLE) {
    seen.add(row.slug);
    const records = (byCategory.get(row.slug) ?? [])
      .sort((left, right) => compareCanonicalEntryIds(left.id, right.id))
      .map((record) => stripCategoryTriple(row.categoryId, record));
    categories.push({
      category_id: row.categoryId,
      category: row.slug,
      category_name: row.name,
      records,
    });
  }
  // Slugs outside the canonical table keep their own group after the known ones, in
  // first-seen order, so the open-category contract holds here too.
  for (const [slug, records] of byCategory) {
    if (seen.has(slug)) continue;
    categories.push({
      category_id: null,
      category: slug,
      category_name: records[0]?.category_name ?? null,
      records: [...records]
        .sort((left, right) => compareCanonicalEntryIds(left.id, right.id))
        .map((record) => stripCategoryTriple(null, record)),
    });
  }

  const complete = categories.reduce((sum, group) => sum + group.records.length, 0);
  return {
    derivation: {
      status: "mechanical-candidate-pending-adjudication",
      rule: "earliest-valid-judgment-by-server-created-at",
      tie_break: "smallest-validation-id-arbitrary-carries-no-meaning",
      omitted_incomplete_entries: entries.length - complete,
    },
    categories,
  };
}

function stripCategoryTriple(
  category_id: number | null,
  record: ValidatedRecord,
): GroupedValidatedRecord {
  const { category: _droppedCategory, category_name: _droppedName, ...rest } = record;
  void _droppedCategory;
  void _droppedName;
  return { ...rest, category_id };
}

export function flattenValidatedGroups(dataset: ValidatedDataset): ValidatedRecord[] {
  return dataset.categories.flatMap((group) => {
    if (group.records.length === 0) return [];
    // A group with records always carries the entries' own name when built by
    // `buildValidatedDataset`. Throwing rather than inventing one, because a fabricated
    // category name in a flat row would be a research falsehood.
    if (group.category_name === null) {
      throw new Error(`validated group ${group.category} carries records but no category name`);
    }
    const category_name: string = group.category_name;
    return group.records.map((record) => {
      const { category_id: _groupId, ...rest } = record;
      void _groupId;
      return { ...rest, category: group.category, category_name };
    });
  });
}

export function validatedCsvRow(record: ValidatedRecord): ValidatedCsvRow {
  const categoryId = categoryRowForSlug(record.category)?.categoryId;
  return {
    category_id: categoryId === undefined ? null : String(categoryId),
    category: record.category,
    category_name: record.category_name,
    id: record.id,
    source_entry_id: String(record.source_entry_id),
    validated_ilocano: record.validated_ilocano,
    evaluation: record.evaluation,
    self_reported_proficiency: record.self_reported_proficiency,
    origin: record.output.origin,
    destination: record.output.destination,
    // Scalars travel bare; a Double Transit Mode pair travels as compact JSON
    // (`["jeepney","walking"]`), never as an ambiguous joined string.
    transit_mode: serializeTransitModeCsvCell(record.output.transit_mode),
    source_response_id: record.source_response_id,
    source_attempt_id: record.source_attempt_id,
    needs_review: record.needs_review ? "true" : "false",
    adjudication_status: record.adjudication_status,
  };
}
