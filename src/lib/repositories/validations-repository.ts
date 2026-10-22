import type { DatasetEntryId } from "@/schemas/dataset";
import type { AnonymousValidatorId } from "@/schemas/validator";
import type { ValidationResponse } from "@/schemas/validation";

/**
 * The single-call persistence outcome for one background response write.
 *
 * `recorded` and `already_recorded` both mean the entry is complete on the server;
 * `refused` means nothing was written and names why. This is the RPC's own vocabulary,
 * translated to domain naming — the repository does not invent or collapse cases.
 */
export type SubmitResponseOutcome =
  | {
      readonly status: "recorded" | "already_recorded";
      readonly responseId: string;
      readonly reservationReleased: boolean;
    }
  | {
      readonly status: "refused";
      readonly reason: "unknown_batch" | "not_in_batch" | "consent_required" | "throttled";
    };

/**
 * The server-minted facts plus the participant's answer for one response write.
 *
 * The validator id is deliberately ABSENT: it is derived from the stored batch inside the
 * function, so there is no second claim to reconcile. Timestamps and the response id are
 * minted by the server before the call; the browser never supplies them.
 */
export interface SubmitResponseInput {
  readonly activeAttemptId: string;
  readonly originDigest?: string;
  readonly actorDigest?: string;
  readonly responseId: string;
  readonly batchId: string;
  readonly datasetEntryId: DatasetEntryId;
  readonly evaluation: string;
  readonly correctedInstruction: string | null;
  readonly englishTranslation?: string | null;
  readonly filipinoTranslation?: string | null;
  readonly createdAt: string;
}

/**
 * Access to persisted validation responses.
 *
 * ValidationResponse carries the correction as fields on the *response*,
 * never as a mutation of the dataset entry — that separation is the immutability guarantee for
 * `data/merged-ilocano-synthetic-data.json` and it is visible in this signature.
 *
 * The uniqueness of `(validatorId, datasetEntryId)` is a data-layer constraint, not something this
 * interface enforces. A second insert for the same pair is expected to raise `RepositoryError`
 * naming `validations.insert`; an implementation must not swallow it as a no-op, because "already
 * validated" is a meaningful outcome the service must be able to report.
 *
 * Raises `RepositoryError` on failure — see `@/lib/repositories/errors`.
 */
export interface ValidationsRepository {
  /**
   * Persists one completed entry's response.
   *
   * Note the shape: this is called once per completed entry, not once per batch, because the
   * approved saving strategy persists each entry as it is finished rather than at batch end.
   */
  insert(response: ValidationResponse): Promise<ValidationResponse>;

  /**
   * Persists one response through the versioned submit function: one call resolves the
   * batch-owned validator, checks membership, inserts idempotently, and releases the
   * reservation best-effort. The single background-write path; insert remains for
   * one-shot/operator flows.
   *
   * Raises RepositoryError naming validations.submitResponse on failure.
   */
  submitResponse(input: SubmitResponseInput): Promise<SubmitResponseOutcome>;

  /** The stored response with this ID, or `null` when absent. `null` means absent, not failed. */
  findById(id: string): Promise<ValidationResponse | null>;

  /** Every response for one entry, across all validators. Powers entry review and disagreement inspection. */
  findByEntry(entryId: DatasetEntryId): Promise<ValidationResponse[]>;

  /**
   * Every stored response for a set of entries, across all validators, UNFILTERED.
   *
   * ==========================================================================================
   * WHY THIS DOES NOT FILTER, and why that is the most important thing about the method
   * ==========================================================================================
   * It would be easy — and wrong — for this method to return only the responses that count toward
   * coverage, by applying the qualifying rule as a `where` clause or a row filter. That would make
   * the repository a SECOND implementation of the rule defined in
   * `@/lib/domain/validation-response`, in a second language, with nothing keeping the two in
   * agreement. The rule is a research question and it has exactly one owner; a repository that
   * pre-filtered would be that rule expressed somewhere nobody reviews it, and a drifted copy
   * fails by producing a plausible wrong coverage number rather than an error.
   *
   * So this returns what is STORED and the domain predicate decides what counts. The cost is
   * honest and named in `design.md` D1: response rows travel to the server to be counted there.
   * At the current scale (4,800 entries × 3 validators, and fewer in practice because only
   * under-covered entries are queried) that is small. The revisit, if a future dataset reaches six
   * figures, is a projection of only the columns the predicate reads — not a second copy of the
   * predicate.
   *
   * An empty `entryIds` list returns `[]` without a query, because `.in("dataset_entry_id", [])` is
   * a malformed filter rather than an empty one.
   */
  listForEntries(entryIds: readonly DatasetEntryId[]): Promise<ValidationResponse[]>;

  /**
   * The entry ids ONE validator has already answered, so allocation can exclude them.
   *
   * Ids only, and that is the whole design: the exclusion rule reads nothing else about the
   * response, and returning full responses would invite a caller to start reading something —
   * coverage or an evaluation — that this method exists to keep out of allocation's
   * way.
   */
  listEntryIdsForValidator(validatorId: AnonymousValidatorId): Promise<DatasetEntryId[]>;

  /**
   * How many independent validators have responded for an entry. This is a count of DISTINCT
   * validators, not of rows: the coverage rule is defined in terms of independent validators, so
   * counting rows would let a duplicate submission inflate coverage.
   *
   * DIAGNOSTIC ONLY, AND NOT THE COVERAGE NUMBER. This counts validators who responded at all,
   * which includes validators whose response was `cannot_evaluate` and therefore contributes
   * nothing to qualifying coverage. It is the honest answer to "how many people have looked at
   * this", which is what a reviewer inspecting disagreement needs, and it is NOT the number that
   * retires an entry from the allocation pool.
   *
   * It is left in place, and deliberately not removed, because the admin dashboard needs it. The
   * risk is a future author reaching for the convenient method — it is one call and it returns a
   * number, whereas the qualifying path is a read plus a reduce. The mitigation is naming, this
   * comment, and the spec scenario ("an entry whose responses are all non-qualifying stays in the
   * pool") that fails loudly against a raw count. Removing a method the admin needs to make the
   * convenient method slightly less convenient would trade a documented risk for an undocumented
   * gap.
   */
  countForEntry(entryId: DatasetEntryId): Promise<number>;

  /**
   * Every stored response's author ID, across the whole table, UNFILTERED.
   *
   * The dashboard's "attempts with responses" means ANY legitimately stored response — not
   * merely responses attached to entries that happen to be active today. Deriving the set from
   * the active-pool `listForEntries` read would be equivalent while no entry is retired and
   * would silently reclassify attempts the day one is, so this read exists to preserve the
   * definition by construction. Duplicates are kept (one row can share an author with another);
   * the service deduplicates with a `Set`, which is exact over complete pages. Paged past the
   * response cap like every other unbounded read here.
   */
  listAllValidatorIds(): Promise<AnonymousValidatorId[]>;

  /** How many entries a validator has completed. Used for the profile's total and for progress. */
  countForValidator(validatorId: AnonymousValidatorId): Promise<number>;
}
