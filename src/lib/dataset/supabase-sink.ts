import type { DatasetEntrySink, DatasetEntryWriteOutcome } from "@/lib/dataset/import-dataset";
import type { ImportedDatasetEntry } from "@/lib/dataset/synthetic-source";
import { RepositoryError } from "@/lib/repositories";
import {
  awaitQuery,
  expectNoError,
  type SupabaseRpcClientLike,
} from "@/lib/repositories/supabase/rpc";

export const DATASET_ENTRIES_IMPORT_FUNCTION = "dataset_entries_import_v4";

/**
 * A refusal, reported rather than thrown.
 *
 * The database already refuses a diverging instruction by raising
 * `dataset_entries_instruction_diverged`, and that raise is deliberately visible in the error: an
 * import that continued past a divergence would report "4800 updated" while meaning something else.
 * This sink therefore does NOT catch and convert that refusal into a return value. `design.md` D4
 * requires a re-run that diverges to stop loudly, and the loudest available signal is the database's
 * own named exception reaching the operator's terminal through the command's non-zero exit.
 *
 * So this interface has one method and that method has one failure mode — a thrown `RepositoryError`
 * — and there is no third outcome to represent.
 */
export interface SupabaseDatasetEntrySinkOptions {
  /**
   * `dataset_entries_import_v4` when the caller wants the default. Exposed so a test can prove the
   * default rather than hard-code the string beside its own assertion of the default.
   */
  functionName?: string;
}

/**
 * Writes one parsed entry per call, through the database's own atomic upsert.
 *
 * Depends on `SupabaseRpcClientLike` and NOT on `SupabaseClientLike`, deliberately: the narrower
 * dependency is the one that cannot be used to perform a table write. This sink has no `from`
 * handle, so there is no version of it that could bypass the migration's update list.
 */
export class SupabaseDatasetEntrySink implements DatasetEntrySink {
  private readonly client: SupabaseRpcClientLike;
  private readonly functionName: string;

  constructor(client: SupabaseRpcClientLike, options: SupabaseDatasetEntrySinkOptions = {}) {
    this.client = client;
    this.functionName = options.functionName ?? DATASET_ENTRIES_IMPORT_FUNCTION;
  }

  async upsert(entry: ImportedDatasetEntry): Promise<DatasetEntryWriteOutcome> {
    const context = `Importing dataset entry ${entry.id}`;

    // v4 accepts one canonical array for every category; SQL owns legacy storage compatibility.
    const result = await awaitQuery("dataset_entries.import", context, () =>
      this.client.rpc(this.functionName, {
        p_id: entry.id,
        p_category: entry.category,
        p_source_entry_id: entry.sourceEntryId,
        p_category_name: entry.categoryName,
        p_instruction: entry.instruction,
        p_origin: entry.origin,
        p_destination: entry.destination,
        p_transit_mode: [...entry.transitMode],
        p_source_payload: entry.sourcePayload,
        p_is_active: true,
      }),
    );

    expectNoError(result, "dataset_entries.import", context);

    return readOutcome(result.data, entry.id);
  }
}

/**
 * Maps the function's return value onto the importer's outcome vocabulary.
 *
 * EXHAUSTIVE BY SWITCH, WITH A THROWING DEFAULT
 * --------------------------------------------
 * The function returns exactly the two strings `'inserted'` and `'updated'`, and this is a closed
 * set — a third value means the deployed function is not the one this file was written against. A
 * `?? "updated"` default would turn that mismatch into a confidently wrong report, and a report that
 * is wrong about how many rows were created is worse than a crash: the operator stops looking. So
 * the default THROWS, and it names the value it received and the entry it belonged to.
 *
 * `switch` with no `default` would not do: an unrecognised value would fall through and return
 * `undefined`, and a promise resolving to `undefined` typed as a string union is precisely the kind
 * of error the type system is supposed to prevent. The `default` is what makes the runtime agree
 * with the type.
 */
function readOutcome(value: unknown, entryId: string): DatasetEntryWriteOutcome {
  switch (value) {
    case "inserted":
      return "inserted";
    case "updated":
      return "updated";
    default:
      throw new RepositoryError(
        "dataset_entries.import",
        `${DATASET_ENTRIES_IMPORT_FUNCTION} returned ${JSON.stringify(value)} for entry ` +
          `${entryId}, which is neither "inserted" nor "updated". The deployed function does not ` +
          "match the one this sink was written against; re-apply the migration before re-running " +
          "the import.",
        { detail: `unrecognised return value ${JSON.stringify(value)}` },
      );
  }
}
