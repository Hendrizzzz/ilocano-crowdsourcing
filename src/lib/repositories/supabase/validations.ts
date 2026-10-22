import "server-only";

import {
  RepositoryError,
  type RepositoryOperation,
  type SubmitResponseInput,
  type SubmitResponseOutcome,
  type ValidationsRepository,
} from "@/lib/repositories";
import { datasetEntryIdSchema, type DatasetEntryId } from "@/schemas/dataset";
import { anonymousValidatorIdSchema, type AnonymousValidatorId } from "@/schemas/validator";
import { validationResponseSchema, type ValidationResponse } from "@/schemas/validation";

import type { SupabaseClientLike } from "./client";
import {
  assertPageIsComplete,
  awaitQuery,
  parseDomainValue,
  persistenceFailure,
  POSTGREST_UNIQUE_VIOLATION_CODE,
  readExactCount,
  readRows,
  readSingleRow,
  toIsoDateTime,
} from "./rows";
import { VALIDATIONS_OPERATIONS as OPS } from "./operations";

interface ValidationRow {
  id: unknown;
  validator_id: unknown;
  dataset_entry_id: unknown;
  batch_id: unknown;
  evaluation: unknown;
  corrected_instruction: unknown;
  english_translation: unknown;
  filipino_translation: unknown;
  created_at: unknown;
  updated_at: unknown;
}

const VALIDATION_COLUMNS = [
  "id",
  "validator_id",
  "dataset_entry_id",
  "batch_id",
  "evaluation",
  "corrected_instruction",
  "english_translation",
  "filipino_translation",
  "created_at",
  "updated_at",
] as const satisfies readonly (keyof ValidationRow)[];

const COUNT_COLUMN = "validator_id";

const ENTRY_ID_COLUMN = "dataset_entry_id";

const RESPONSE_PAGE_SIZE = 1000;

const FILTER_VALUE_CHUNK_SIZE = 200;
const RESPONSE_CHUNK_CONCURRENCY = 4;

function toDomain(
  row: Record<string, unknown>,
  context: string,
  operation: RepositoryOperation,
): ValidationResponse {
  const candidate: Record<string, unknown> = {
    id: row.id,
    validatorId: row.validator_id,
    datasetEntryId: row.dataset_entry_id,
    batchId: row.batch_id,
    evaluation: row.evaluation,
    createdAt: toIsoDateTime(row.created_at, "created_at", operation),
    updatedAt: toIsoDateTime(row.updated_at, "updated_at", operation),
  };
  if (row.corrected_instruction !== null && row.corrected_instruction !== undefined) {
    candidate.correctedInstruction = row.corrected_instruction;
  }
  if (row.english_translation != null) candidate.englishTranslation = row.english_translation;
  if (row.filipino_translation != null) candidate.filipinoTranslation = row.filipino_translation;
  return parseDomainValue(validationResponseSchema, candidate, operation, context);
}

function toRow(response: ValidationResponse): Record<string, unknown> {
  return {
    id: response.id,
    validator_id: response.validatorId,
    dataset_entry_id: response.datasetEntryId,
    batch_id: response.batchId,
    evaluation: response.evaluation,
    corrected_instruction: response.correctedInstruction ?? null,
    english_translation: response.englishTranslation ?? null,
    filipino_translation: response.filipinoTranslation ?? null,
    created_at: response.createdAt,
    updated_at: response.updatedAt,
  };
}

export class SupabaseValidationsRepository implements ValidationsRepository {
  private readonly client: SupabaseClientLike;

  constructor(client: SupabaseClientLike) {
    this.client = client;
  }

  async insert(response: ValidationResponse): Promise<ValidationResponse> {
    const result = await awaitQuery(OPS.insert, "validations.insert", () =>
      this.client
        .from("validations")
        .insert(toRow(response))
        .select(VALIDATION_COLUMNS.join(","))
        .single(),
    );

    if (result.error !== null) {
      if (result.error.code === POSTGREST_UNIQUE_VIOLATION_CODE) {
        throw persistenceFailure(
          OPS.insert,
          "validations.insert",
          result.error,
          `This validator already has a validation for dataset entry ${response.datasetEntryId}, ` +
            "or the response id is already in use. A `23505` on this table is one of those two, " +
            "and this mapping does not claim to know which. The uniqueness constraint on " +
            "(validator_id, dataset_entry_id) was not swallowed either way.",
        );
      }
      throw persistenceFailure(OPS.insert, "validations.insert", result.error);
    }

    const row = readSingleRow(result, OPS.insert, "validations.insert");
    if (row === null) {
      throw new RepositoryError(
        OPS.insert,
        "The insert reported success but returned no stored row, so the write is unconfirmed. " +
          "Echoing the argument back would report a research response as persisted that was " +
          "never read.",
        { detail: "insert returned no row" },
      );
    }
    return toDomain(row, "validations.insert", OPS.insert);
  }

  private static readonly SUBMIT_FUNCTION = "submit_validation_response_v4";

  async submitResponse(input: SubmitResponseInput): Promise<SubmitResponseOutcome> {
    const context = "validations.submitResponse";
    const result = await awaitQuery(OPS.submitResponse, context, () =>
      this.client.rpc(SupabaseValidationsRepository.SUBMIT_FUNCTION, {
        p_response_id: input.responseId,
        p_batch_id: input.batchId,
        p_dataset_entry_id: input.datasetEntryId,
        p_evaluation: input.evaluation,
        p_corrected_instruction: input.correctedInstruction,
        p_english_translation: input.englishTranslation ?? null,
        p_filipino_translation: input.filipinoTranslation ?? null,
        p_created_at: input.createdAt,
        p_active_attempt_id: input.activeAttemptId,
        p_origin_key: input.originDigest ?? null,
        p_actor_key: input.actorDigest ?? null,
      }),
    );
    if (result.error !== null) {
      throw persistenceFailure(OPS.submitResponse, context, result.error);
    }
    if (!Array.isArray(result.data) || result.data.length !== 1) {
      throw new RepositoryError(
        OPS.submitResponse,
        `${context} did not return exactly one row. Treating that as a confirmation would ` +
          "report a research response as persisted that was never read.",
        { detail: "unexpected rpc return shape" },
      );
    }
    const row = result.data[0] as {
      status?: unknown;
      response_id?: unknown;
      reservation_released?: unknown;
      refusal_reason?: unknown;
    };
    if (row.status === "recorded" || row.status === "already_recorded") {
      if (typeof row.response_id !== "string" || row.response_id.length === 0) {
        throw new RepositoryError(
          OPS.submitResponse,
          `${context} confirmed without a stored response id.`,
          { detail: "confirmation without response id" },
        );
      }
      return {
        status: row.status,
        responseId: row.response_id,
        reservationReleased: row.reservation_released === true,
      };
    }
    if (row.status === "refused") {
      if (
        row.refusal_reason === "unknown_batch" ||
        row.refusal_reason === "not_in_batch" ||
        row.refusal_reason === "consent_required" ||
        row.refusal_reason === "throttled"
      ) {
        return { status: "refused", reason: row.refusal_reason };
      }
      throw new RepositoryError(
        OPS.submitResponse,
        `${context} refused with an unrecognised reason.`,
        { detail: "unrecognised refusal reason" },
      );
    }
    throw new RepositoryError(OPS.submitResponse, `${context} returned an unrecognised status.`, {
      detail: "unrecognised rpc status",
    });
  }

  async findById(id: string): Promise<ValidationResponse | null> {
    const result = await awaitQuery(OPS.findById, "validations.findById", () =>
      this.client
        .from("validations")
        .select(VALIDATION_COLUMNS.join(","))
        .eq("id", id)
        .maybeSingle(),
    );
    const row = readSingleRow(result, OPS.findById, "validations.findById");
    return row === null ? null : toDomain(row, "validations.findById", OPS.findById);
  }

  async findByEntry(entryId: DatasetEntryId): Promise<ValidationResponse[]> {
    const result = await awaitQuery(OPS.findByEntry, "validations.findByEntry", () =>
      this.client
        .from("validations")
        .select(VALIDATION_COLUMNS.join(","), { count: "exact" })
        .eq("dataset_entry_id", entryId)
        .order("created_at", { ascending: true }),
    );
    const rows = readRows(result, OPS.findByEntry, "validations.findByEntry");
    assertPageIsComplete(result, rows, undefined, OPS.findByEntry, "validations.findByEntry");
    return rows.map((row, index) =>
      toDomain(row, `validations.findByEntry row ${index}`, OPS.findByEntry),
    );
  }

  async listForEntries(entryIds: readonly DatasetEntryId[]): Promise<ValidationResponse[]> {
    if (entryIds.length === 0) return [];

    // Chunked by FILTER VALUES as well as by rows. The range paging below handles many matching
    // rows, but `.in("dataset_entry_id", ids)` with 3,000 ids builds a URL PostgREST refuses
    // (measured: 400 Bad Request on the hosted project against the merged corpus), so the id
    // list itself is bounded per request. 200 ids keep the URL to a few kilobytes; the per-chunk
    // count below is independent per chunk, so chunking changes no semantics.
    const collected: Record<string, unknown>[] = [];
    const windowSize = FILTER_VALUE_CHUNK_SIZE * RESPONSE_CHUNK_CONCURRENCY;
    for (let start = 0; start < entryIds.length; start += windowSize) {
      const window = entryIds.slice(start, start + windowSize);
      const chunks = [];
      for (let offset = 0; offset < window.length; offset += FILTER_VALUE_CHUNK_SIZE) {
        chunks.push(window.slice(offset, offset + FILTER_VALUE_CHUNK_SIZE));
      }
      // Independent ID filters can load together. Bound database pressure and preserve input
      // chunk order via Promise.all; each chunk still pages sequentially in its unique order.
      const responses = await Promise.all(chunks.map((chunk) => this.listForEntriesChunk(chunk)));
      for (const chunkRows of responses) collected.push(...chunkRows);
    }

    return collected.map((row, index) =>
      toDomain(row, `validations.listForEntries row ${index}`, OPS.listForEntries),
    );
  }

  private async listForEntriesChunk(
    entryIds: readonly DatasetEntryId[],
  ): Promise<Record<string, unknown>[]> {
    const collected: Record<string, unknown>[] = [];

    for (let from = 0; ; from += RESPONSE_PAGE_SIZE) {
      const result = await awaitQuery(OPS.listForEntries, "validations.listForEntries", () =>
        this.client
          .from("validations")
          .select(VALIDATION_COLUMNS.join(","), { count: "exact" })
          .in("dataset_entry_id", entryIds)
          // Preserve submission order, including a unique tie-breaker for equal timestamps.
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, from + RESPONSE_PAGE_SIZE - 1),
      );

      const rows = readRows(result, OPS.listForEntries, "validations.listForEntries");
      const pageTotal = readExactCount(result, OPS.listForEntries, "validations.listForEntries");
      collected.push(...rows);

      if (collected.length >= pageTotal) break;
      // A short page that has not reached the exact count means the server stopped returning rows
      // without saying why. Looping again would reissue the identical request forever, so this is
      // stated rather than waited out.
      if (rows.length === 0) {
        throw new RepositoryError(
          OPS.listForEntries,
          `validations.listForEntries received an empty page at offset ${from} with ` +
            `${collected.length} of ${pageTotal} rows read. The server is truncating without ` +
            "reporting a count, so the remaining responses cannot be read, and a coverage number " +
            "computed from a partial pool would be silently wrong.",
          { detail: `empty page at offset ${from} of ${pageTotal} rows` },
        );
      }
    }

    return collected;
  }

  async listEntryIdsForValidator(validatorId: AnonymousValidatorId): Promise<DatasetEntryId[]> {
    const result = await awaitQuery(
      OPS.listEntryIdsForValidator,
      "validations.listEntryIdsForValidator",
      () => this.client.from("validations").select(ENTRY_ID_COLUMN).eq("validator_id", validatorId),
    );
    const rows = readRows(
      result,
      OPS.listEntryIdsForValidator,
      "validations.listEntryIdsForValidator",
    );

    return rows.map((row, index) =>
      parseDomainValue(
        datasetEntryIdSchema,
        row.dataset_entry_id,
        OPS.listEntryIdsForValidator,
        `validations.listEntryIdsForValidator row ${index}`,
      ),
    );
  }

  async listAllValidatorIds(): Promise<AnonymousValidatorId[]> {
    const collected: AnonymousValidatorId[] = [];
    let expectedTotal: number | null = null;

    for (let from = 0; ; from += RESPONSE_PAGE_SIZE) {
      const result = await awaitQuery(
        OPS.listAllValidatorIds,
        "validations.listAllValidatorIds",
        () =>
          this.client
            .from("validations")
            .select(COUNT_COLUMN, { count: "exact" })
            .order("id", { ascending: true })
            .range(from, from + RESPONSE_PAGE_SIZE - 1),
      );

      const rows = readRows(result, OPS.listAllValidatorIds, "validations.listAllValidatorIds");
      const pageTotal = readExactCount(
        result,
        OPS.listAllValidatorIds,
        "validations.listAllValidatorIds",
      );
      if (expectedTotal === null) {
        expectedTotal = pageTotal;
      } else if (pageTotal !== expectedTotal) {
        throw new RepositoryError(
          OPS.listAllValidatorIds,
          `validations.listAllValidatorIds saw ${pageTotal} matching rows after seeing ` +
            `${expectedTotal}: the table changed mid-read, so stitched pages would duplicate one ` +
            "author and drop another. Re-run the read rather than trusting a shifted result.",
          { detail: `count moved from ${expectedTotal} to ${pageTotal}` },
        );
      }
      for (const [index, row] of rows.entries()) {
        collected.push(
          parseDomainValue(
            anonymousValidatorIdSchema,
            row.validator_id,
            OPS.listAllValidatorIds,
            `validations.listAllValidatorIds row ${from + index}`,
          ),
        );
      }

      if (collected.length >= pageTotal) break;
      if (rows.length === 0) {
        throw new RepositoryError(
          OPS.listAllValidatorIds,
          `validations.listAllValidatorIds received an empty page at offset ${from} with ` +
            `${collected.length} of ${pageTotal} rows read. The server is truncating without ` +
            "reporting a count, so the remaining authors cannot be read, and an attempt figure " +
            "computed from a partial set would be silently wrong.",
          { detail: `empty page at offset ${from} of ${pageTotal} rows` },
        );
      }
    }

    return collected;
  }

  async countForEntry(entryId: DatasetEntryId): Promise<number> {
    const result = await awaitQuery(OPS.countForEntry, "validations.countForEntry", () =>
      this.client
        .from("validations")
        .select(COUNT_COLUMN, { count: "exact", head: true })
        .eq("dataset_entry_id", entryId),
    );
    return readExactCount(result, OPS.countForEntry, "validations.countForEntry");
  }

  async countForValidator(validatorId: AnonymousValidatorId): Promise<number> {
    const result = await awaitQuery(OPS.countForValidator, "validations.countForValidator", () =>
      this.client
        .from("validations")
        .select(COUNT_COLUMN, { count: "exact", head: true })
        .eq("validator_id", validatorId),
    );
    return readExactCount(result, OPS.countForValidator, "validations.countForValidator");
  }
}
