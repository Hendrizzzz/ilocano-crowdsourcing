import {
  countQualifyingValidations,
  isEntryComplete,
  isQualifyingValidation,
  isValidJudgment,
} from "@/lib/domain/validation-response";
import {
  categoryRowForSlug,
  compareCanonicalEntryIds,
  DATASET_CATEGORY_TABLE,
} from "@/lib/domain/categories";
import { requiresResearcherReview } from "@/lib/domain/review-flags";
import type { DatasetEntry } from "@/schemas/dataset";
import type { ValidationResponse } from "@/schemas/validation";
import type { IlocanoProficiency } from "@/schemas/validator";

export interface ExportSource {
  readonly entry: DatasetEntry;
  readonly response: ValidationResponse;

  readonly proficiency: IlocanoProficiency | null;
}

export const EXPORT_RECORD_KEYS = [
  "category_id",
  "category",
  "category_name",
  "dataset_entry_id",
  "source_entry_id",
  "response_id",
  "attempt_id",
  "self_reported_proficiency",
  "evaluation",
  "corrected_instruction",
  "qualifies_toward_completion",
  "contributes_judgment",
  "submitted_at",
] as const;

export type ExportRecordKey = (typeof EXPORT_RECORD_KEYS)[number];

export type ExportRecord = Readonly<Record<ExportRecordKey, string | null>>;

export interface ExportSourceWithQualifying extends ExportSource {
  readonly qualifies: boolean;
}

function nullableText(value: string | null | undefined): string | null {
  return value ?? null;
}

export function buildExportRecords(sources: readonly ExportSourceWithQualifying[]): ExportRecord[] {
  return sources.map(({ entry, response, proficiency, qualifies }) => {
    const categoryId = categoryRowForSlug(entry.category)?.categoryId;
    return {
      // Numeric category id as text, like every other cell: the CSV has no typed columns.
      // `null` for a slug outside the canonical table, so an unseen category stays
      // representable (open-category contract) instead of breaking the export.
      category_id: categoryId === undefined ? null : String(categoryId),
      category: entry.category,
      category_name: entry.categoryName,
      dataset_entry_id: entry.id,
      // Stored as text, like every other cell: the CSV has no typed columns, and a consumer
      // comparing JSON against CSV compares strings. The value is the source-local id 1..800,
      // recoverable here without parsing the canonical id.
      source_entry_id: String(entry.sourceEntryId),
      response_id: response.id,
      attempt_id: response.validatorId,
      self_reported_proficiency: proficiency,
      evaluation: response.evaluation,
      corrected_instruction: nullableText(response.correctedInstruction),
      qualifies_toward_completion: qualifies ? "true" : "false",
      contributes_judgment: isValidJudgment(response) ? "true" : "false",
      submitted_at: response.createdAt,
    };
  });
}

export function sortExportRecords(records: readonly ExportRecord[]): ExportRecord[] {
  return [...records].sort((left, right) =>
    compareCanonicalEntryIds(left.dataset_entry_id ?? "", right.dataset_entry_id ?? ""),
  );
}

export interface ExportCategoryGroup {
  readonly category_id: number | null;
  readonly category: string;
  readonly category_name: string | null;

  readonly responses: ExportRecord[];
}

export type GroupedExportResponse = Omit<
  ExportRecord,
  "category_id" | "category" | "category_name"
>;

export interface ExportCategoryJsonGroup {
  readonly category_id: number | null;
  readonly category: string;
  readonly category_name: string | null;
  readonly responses: GroupedExportResponse[];
}

export function groupExportRecordsByCategory(
  records: readonly ExportRecord[],
): ExportCategoryGroup[] {
  const order = new Map<string, number>(
    DATASET_CATEGORY_TABLE.map((row) => [row.slug, row.categoryId] as const),
  );
  const groups = new Map<string, ExportRecord[]>();
  for (const record of sortExportRecords(records)) {
    const list = groups.get(record.category ?? "");
    if (list === undefined) groups.set(record.category ?? "", [record]);
    else list.push(record);
  }
  return [...groups.entries()]
    .map(([slug, responses]) => {
      const first = responses[0];
      return {
        category_id:
          first?.category_id === null || first?.category_id === undefined
            ? (order.get(slug) ?? null)
            : Number(first.category_id),
        category: slug,
        category_name: first?.category_name ?? null,
        responses,
      };
    })
    .sort((left, right) => {
      if (left.category_id === null && right.category_id === null) {
        return left.category < right.category ? -1 : left.category > right.category ? 1 : 0;
      }
      if (left.category_id === null) return 1;
      if (right.category_id === null) return -1;
      return left.category_id - right.category_id;
    });
}

export function withEmptyCategoryGroups(
  groups: readonly ExportCategoryGroup[],
): ExportCategoryGroup[] {
  const present = new Set(groups.map((group) => group.category));
  const full: ExportCategoryGroup[] = [...groups];
  for (const row of DATASET_CATEGORY_TABLE) {
    if (!present.has(row.slug)) {
      full.push({
        category_id: row.categoryId,
        category: row.slug,
        category_name: row.name,
        responses: [],
      });
    }
  }
  const order = new Map<string, number>(
    DATASET_CATEGORY_TABLE.map((row) => [row.slug, row.categoryId] as const),
  );
  return full.sort(
    (left, right) => (order.get(left.category) ?? 999) - (order.get(right.category) ?? 999),
  );
}

export function toJsonGroup(group: ExportCategoryGroup): ExportCategoryJsonGroup {
  return {
    category_id: group.category_id,
    category: group.category,
    category_name: group.category_name,
    responses: group.responses.map((record) => {
      const {
        category_id: _droppedId,
        category: _droppedCategory,
        category_name: _droppedName,
        ...rest
      } = record;
      void _droppedId;
      void _droppedCategory;
      void _droppedName;
      return rest;
    }),
  };
}

export interface EntrySummary {
  readonly dataset_entry_id: string;
  readonly category: string;

  readonly qualifying_validations: number;
  readonly non_qualifying_validations: number;

  readonly judgment_contributions: number;
  readonly stored_responses: number;
  readonly distinct_attempts: number;
  readonly coverage_complete: boolean;
  readonly requires_researcher_review: boolean;
}

export interface CategorySummary {
  readonly category: string;
  readonly entries: number;
  readonly qualifying_validations: number;
  readonly non_qualifying_validations: number;
  readonly judgment_contributions: number;
  readonly stored_responses: number;
}

export interface ExportSummary {
  readonly generated_from: {
    readonly entries: number;
    readonly stored_responses: number;
    readonly distinct_attempts: number;
  };

  readonly totals: {
    readonly qualifying_validations: number;
    readonly non_qualifying_validations: number;
    readonly judgment_contributions: number;
    readonly stored_responses: number;
    readonly entries_with_coverage_complete: number;
    readonly entries_requiring_review: number;

    readonly omitted_from_validated: number;
  };
  readonly by_category: readonly CategorySummary[];
  readonly by_entry: readonly EntrySummary[];
}

function groupByEntry(
  entries: readonly DatasetEntry[],
  sources: readonly ExportSourceWithQualifying[],
): Map<string, ExportSourceWithQualifying[]> {
  const groups = new Map<string, ExportSourceWithQualifying[]>();
  for (const entry of entries) groups.set(entry.id, []);
  for (const source of sources) {
    // A response for an entry outside the supplied set has no entry row to describe, and inventing
    // one would fabricate a dataset entry the corpus does not contain. It is skipped, and the count
    // that would have included it is therefore reported from the rows actually summarised.
    groups.get(source.entry.id)?.push(source);
  }
  return groups;
}

export function buildExportSummary(
  entries: readonly DatasetEntry[],
  sources: readonly ExportSourceWithQualifying[],
): ExportSummary {
  const groups = groupByEntry(entries, sources);

  const byEntry: EntrySummary[] = entries.map((entry) => {
    const rows = groups.get(entry.id) ?? [];
    // A duplicate validator on one entry is impossible under the schema's unique constraint; the
    // Set is here so the figure is right by construction rather than by assumption, and so a
    // fixture that violates the constraint does not silently inflate coverage.
    const distinctValidators = new Set(rows.map((row) => row.response.validatorId)).size;
    // `ValidationResponse` is structurally a `CoverageResponseShape` — same evaluation, same
    // optional correction — so no cast is needed or wanted here. An earlier draft
    // cast each row, which would have silenced a future divergence between the stored type and the
    // shape the coverage rule actually consumes, which is precisely the drift this module must not
    // permit.
    const qualifying = countQualifyingValidations(rows.map((row) => row.response));
    const responses = rows.map((row) => row.response);
    const judgments = responses.filter(isValidJudgment).length;

    return {
      dataset_entry_id: entry.id,
      category: entry.category,
      qualifying_validations: qualifying,
      non_qualifying_validations: rows.length - qualifying,
      judgment_contributions: judgments,
      stored_responses: rows.length,
      distinct_attempts: distinctValidators,
      coverage_complete: isEntryComplete(rows.map((row) => row.response)),
      requires_researcher_review: requiresResearcherReview(rows.map((row) => row.response)),
    };
  });

  // Accumulated with an explicit mutable copy rather than by mutating a `readonly` value in place:
  // the type says these fields are read-only, and the compiler was right to object. A spread creates
  // the mutable working value while the exported type stays immutable, so a consumer cannot edit a
  // summary it was handed.
  const byCategoryMap = new Map<string, CategorySummary>();
  for (const entry of byEntry) {
    const current = byCategoryMap.get(entry.category) ?? {
      category: entry.category,
      entries: 0,
      qualifying_validations: 0,
      non_qualifying_validations: 0,
      judgment_contributions: 0,
      stored_responses: 0,
    };
    byCategoryMap.set(entry.category, {
      category: current.category,
      entries: current.entries + 1,
      qualifying_validations: current.qualifying_validations + entry.qualifying_validations,
      non_qualifying_validations:
        current.non_qualifying_validations + entry.non_qualifying_validations,
      judgment_contributions: current.judgment_contributions + entry.judgment_contributions,
      stored_responses: current.stored_responses + entry.stored_responses,
    });
  }

  const totals = byEntry.reduce(
    (accumulated, entry) => ({
      qualifying_validations: accumulated.qualifying_validations + entry.qualifying_validations,
      non_qualifying_validations:
        accumulated.non_qualifying_validations + entry.non_qualifying_validations,
      judgment_contributions: accumulated.judgment_contributions + entry.judgment_contributions,
      stored_responses: accumulated.stored_responses + entry.stored_responses,
      entries_with_coverage_complete:
        accumulated.entries_with_coverage_complete + (entry.coverage_complete ? 1 : 0),
      entries_requiring_review:
        accumulated.entries_requiring_review + (entry.requires_researcher_review ? 1 : 0),
      omitted_from_validated:
        accumulated.omitted_from_validated + (entry.coverage_complete ? 0 : 1),
    }),
    {
      qualifying_validations: 0,
      non_qualifying_validations: 0,
      judgment_contributions: 0,
      stored_responses: 0,
      entries_with_coverage_complete: 0,
      entries_requiring_review: 0,
      omitted_from_validated: 0,
    },
  );

  return {
    generated_from: {
      entries: entries.length,
      stored_responses: totals.stored_responses,
      distinct_attempts: new Set(sources.map((source) => source.response.validatorId)).size,
    },
    totals,
    by_category: [...byCategoryMap.values()],
    by_entry: byEntry,
  };
}

export { isQualifyingValidation };
