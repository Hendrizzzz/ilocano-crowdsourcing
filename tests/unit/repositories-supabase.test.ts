import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import type { DatasetEntry, DatasetEntryId } from "@/schemas/dataset";
import type { ValidatorProfile } from "@/schemas/validator";
import type { ValidationResponse } from "@/schemas/validation";

import { RepositoryError, isRepositoryError, type RepositoryOperation } from "@/lib/repositories";
import type {
  FilterHandleLike,
  PostgrestErrorLike,
  PostgrestResultLike,
  SelectOptionsLike,
  SupabaseClientLike,
  TableHandleLike,
} from "@/lib/repositories/supabase/client";
import { SupabaseBatchesRepository } from "@/lib/repositories/supabase/batches";
import { SupabaseDatasetEntriesRepository } from "@/lib/repositories/supabase/dataset-entries";
import {
  BATCHES_OPERATIONS,
  DATASET_ENTRIES_OPERATIONS,
  ENTRY_RESERVATIONS_OPERATIONS,
  VALIDATIONS_OPERATIONS,
  VALIDATORS_OPERATIONS,
} from "@/lib/repositories/supabase/operations";
import { SupabaseValidationsRepository } from "@/lib/repositories/supabase/validations";
import { SupabaseValidatorsRepository } from "@/lib/repositories/supabase/validators";
vi.mock("server-only", () => ({}));

type ScriptedOutcome =
  | PostgrestResultLike
  | { throws: unknown }
  | ((call: RecordedCall) => PostgrestResultLike | Promise<PostgrestResultLike>);

interface RecordedFilter {
  kind: "eq" | "in" | "order" | "limit" | "range";
  column?: string;
  value?: unknown;
  from?: number;
  to?: number;
  ascending?: boolean;
}

interface RecordedCall {
  table: string;
  method: "select" | "insert" | "update";
  columns?: string;
  options?: SelectOptionsLike;

  write?: Record<string, unknown> | readonly Record<string, unknown>[];
  filters: RecordedFilter[];
  terminal: "await" | "single" | "maybeSingle" | null;
}

function isSingleRowWrite(
  write: NonNullable<RecordedCall["write"]>,
): write is Record<string, unknown> {
  return !Array.isArray(write);
}

function writtenRow(call: RecordedCall): Record<string, unknown> {
  const write = call.write;
  if (write === undefined || !isSingleRowWrite(write)) {
    throw new Error(`${call.table}.${call.method} did not write a single row`);
  }
  return write;
}

function writtenRows(call: RecordedCall): readonly Record<string, unknown>[] {
  const write = call.write;
  if (write === undefined || isSingleRowWrite(write)) {
    throw new Error(`${call.table}.${call.method} did not write multiple rows`);
  }
  return write;
}

function createFakeClient() {
  const calls: RecordedCall[] = [];
  const queued: ScriptedOutcome[] = [];

  const finish = (call: RecordedCall): Promise<PostgrestResultLike> => {
    calls.push(call);
    const next = queued.shift();
    if (next === undefined) {
      return Promise.reject(
        new Error(
          `fake client received an unscripted call: ${call.table}.${call.method}` +
            `${call.terminal === null ? "" : ` (${call.terminal})`}`,
        ),
      );
    }
    if (typeof next === "function") return Promise.resolve(next(call));
    if ("throws" in next) return Promise.reject(next.throws);
    return Promise.resolve(next);
  };

  const createFilterHandle = (call: RecordedCall): FilterHandleLike => {
    const handle: FilterHandleLike = {
      select(columns, options) {
        call.columns = columns;
        call.options = options;
        return handle;
      },
      eq(column, value) {
        call.filters.push({ kind: "eq", column, value });
        return handle;
      },
      in(column, value) {
        call.filters.push({ kind: "in", column, value });
        return handle;
      },
      order(column, options) {
        call.filters.push({ kind: "order", column, ascending: options?.ascending });
        return handle;
      },
      limit(count) {
        call.filters.push({ kind: "limit", value: count });
        return handle;
      },
      range(from, to) {
        call.filters.push({ kind: "range", from, to });
        return handle;
      },
      single() {
        call.terminal = "single";
        return finish(call);
      },
      maybeSingle() {
        call.terminal = "maybeSingle";
        return finish(call);
      },
      then(onfulfilled, onrejected) {
        call.terminal = "await";
        return finish(call).then(onfulfilled, onrejected);
      },
    };
    return handle;
  };

  const from = (table: string): TableHandleLike => ({
    select(columns, options) {
      return createFilterHandle({
        table,
        method: "select",
        columns,
        options,
        filters: [],
        terminal: null,
      });
    },
    insert(values) {
      const call: RecordedCall = {
        table,
        method: "insert",
        write: values,
        filters: [],
        terminal: null,
      };
      return createFilterHandle(call);
    },
    update(values) {
      const call: RecordedCall = {
        table,
        method: "update",
        write: values,
        filters: [],
        terminal: null,
      };
      return createFilterHandle(call);
    },
  });

  const client: SupabaseClientLike = {
    from,
    rpc() {
      throw new Error(
        "This fake does not script `rpc`. Use the function-shaped fake in " +
          "tests/unit/repositories-sign-in-attempts.test.ts, which asserts what the sign-in " +
          "attempt repository sends and how it reads the answer.",
      );
    },
  };

  return {
    client,
    calls,

    enqueue(...outcomes: ScriptedOutcome[]): void {
      queued.push(...outcomes);
    },
    lastCall(): RecordedCall {
      const call = calls.at(-1);
      if (call === undefined) throw new Error("no call was recorded");
      return call;
    },
  };
}

const postgrestError = (code: string, message: string): PostgrestErrorLike => ({ code, message });

const rows = (data: unknown[], count: number | null = null): PostgrestResultLike => ({
  data,
  error: null,
  count,
});

// Model a legal backend that returns a different physical order for each page.
// Only the requested ORDER BY keys constrain that order; timestamps may tie.
function changingPhysicalOrder(source: readonly Record<string, unknown>[]) {
  let request = 0;
  return (call: RecordedCall): PostgrestResultLike => {
    const physical = request++ % 2 === 0 ? [...source] : [...source].reverse();
    const ordering = call.filters.filter((filter) => filter.kind === "order");
    physical.sort((left, right) => {
      for (const key of ordering) {
        const a = String(left[key.column!]);
        const b = String(right[key.column!]);
        if (a !== b) return (a < b ? -1 : 1) * (key.ascending === false ? -1 : 1);
      }
      return 0;
    });
    const range = call.filters.find((filter) => filter.kind === "range");
    if (range?.from === undefined || range.to === undefined) throw new Error("missing range");
    return rows(physical.slice(range.from, range.to + 1), source.length);
  };
}

const countOnly = (count: number | null): PostgrestResultLike => ({
  data: null,
  error: null,
  count,
});

const failure = (code: string, message: string): PostgrestResultLike => ({
  data: null,
  error: postgrestError(code, message),
  count: null,
});

const TIMESTAMPTZ = "2026-09-30T08:00:00+08:00";
const ISO_UTC = "2026-09-30T00:00:00.000Z";

const SOURCE_PAYLOAD = {
  id: "OD_1",
  instruction: "Gemahen nga agpangide ti jeep.",
  output: { origin: "Baguio", destination: "Bangco Sentral", transit_mode: null },
  annotator_note: "checked against the field notebook",
};

const ENTRY_ROW = {
  id: "OD_1",
  category: "origin_destination",
  source_entry_id: 1,
  category_name: "Origin + Destination",
  instruction: "Gemahen nga agpangide ti jeep.",
  origin: "Baguio",
  destination: "Bangco Sentral",
  transit_mode: null,
  source_payload: SOURCE_PAYLOAD,
  is_active: true,
  created_at: TIMESTAMPTZ,
};

const ENTRY: DatasetEntry = {
  id: "OD_1",
  category: "origin_destination",
  sourceEntryId: 1,
  categoryName: "Origin + Destination",
  instruction: "Gemahen nga agpangide ti jeep.",
  origin: "Baguio",
  destination: "Bangco Sentral",
  transitMode: null,
  createdAt: ISO_UTC,
  isActive: true,
};

const VALIDATOR_ROW = {
  id: "VAL_a81d92c1",
  ilocano_proficiency: "fluent",
  created_at: TIMESTAMPTZ,
  last_active_at: TIMESTAMPTZ,
  total_validations: 3,
};

const PROFILE: ValidatorProfile = {
  id: "VAL_a81d92c1",
  ilocanoProficiency: "fluent",
  createdAt: ISO_UTC,
  lastActiveAt: ISO_UTC,
  totalValidations: 3,
};

const VALIDATION_ROW = {
  id: "res_01",
  validator_id: "VAL_a81d92c1",
  dataset_entry_id: "OD_1",
  batch_id: "batch_01",
  evaluation: "correct_natural",
  corrected_instruction: null,
  english_translation: null,
  filipino_translation: null,
  created_at: TIMESTAMPTZ,
  updated_at: TIMESTAMPTZ,
};

const CANNOT_EVALUATE_ROW = {
  ...VALIDATION_ROW,
  id: "res_02",
  evaluation: "cannot_evaluate",
};

const RESPONSE: ValidationResponse = {
  id: "res_01",
  validatorId: "VAL_a81d92c1",
  datasetEntryId: "OD_1",
  batchId: "batch_01",
  evaluation: "correct_natural",
  createdAt: ISO_UTC,
  updatedAt: ISO_UTC,
};
const CANNOT_EVALUATE_RESPONSE: ValidationResponse = {
  id: "res_02",
  validatorId: "VAL_a81d92c1",
  datasetEntryId: "OD_1",
  batchId: "batch_01",
  evaluation: "cannot_evaluate",
  createdAt: ISO_UTC,
  updatedAt: ISO_UTC,
};

const catchError = async (work: Promise<unknown>): Promise<unknown> =>
  work.then(
    () => null,
    (caught: unknown) => caught,
  );

const VALIDATION_COLUMN_SET = [
  "batch_id",
  "corrected_instruction",
  "created_at",
  "dataset_entry_id",
  "english_translation",
  "evaluation",
  "filipino_translation",
  "id",
  "updated_at",
  "validator_id",
];

function responseRows(start: number, count: number): Record<string, unknown>[] {
  return Array.from({ length: count }, (_, offset) => ({
    ...VALIDATION_ROW,
    id: `res_${start + offset}`,
  }));
}

const BATCH_ROW = {
  id: "batch_01",
  validator_id: "VAL_a81d92c1",
  created_at: "2026-10-01T09:15:00+08:00",
};

const BATCH_ROW_CREATED_AT = "2026-10-01T01:15:00.000Z";

const BATCH_ENTRY_ROWS_SHUFFLED = [
  { batch_id: "batch_01", dataset_entry_id: "OD_3", position: 3 },
  { batch_id: "batch_01", dataset_entry_id: "OD_1", position: 1 },
  { batch_id: "batch_01", dataset_entry_id: "OD_2", position: 2 },
];

const BATCH_RECORD = {
  id: "batch_01",
  validatorId: "VAL_a81d92c1",
  entries: [
    { datasetEntryId: "OD_1", position: 1 },
    { datasetEntryId: "OD_2", position: 2 },
    { datasetEntryId: "OD_3", position: 3 },
  ],
};

const BATCH_CREATED_AT = "2026-10-01T09:15:00.000Z";

describe("SupabaseDatasetEntriesRepository", () => {
  it("translates a row to a domain entry, in camelCase, with no persistence field left in it", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([ENTRY_ROW]));

    const [entry] = await new SupabaseDatasetEntriesRepository(fake.client).listActive();

    expect(entry).toEqual(ENTRY);
    expect(Object.keys(entry ?? {}).sort()).toEqual([
      "category",
      "categoryName",
      "createdAt",
      "destination",
      "id",
      "instruction",
      "isActive",
      "origin",
      "sourceEntryId",
      "transitMode",
    ]);
  });

  it("converts a timestamptz with an offset into the canonical UTC ISO 8601 string", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: ENTRY_ROW, error: null, count: null });

    const entry = await new SupabaseDatasetEntriesRepository(fake.client).findById("OD_1");

    expect(entry?.createdAt).toBe(ISO_UTC);
    expect(entry?.createdAt).not.toBe(TIMESTAMPTZ);
  });

  it("maps a Double Transit Mode pair row to the ordered pair domain value", async () => {
    const fake = createFakeClient();
    fake.enqueue({
      data: {
        ...ENTRY_ROW,
        id: "DTM_1",
        category: "double_transit_mode",
        category_name: "Double Transit Mode",
        origin: null,
        destination: "Abanao Square",
        transit_mode: null,
        transit_modes: ["jeepney", "walking"],
      },
      error: null,
      count: null,
    });

    const entry = await new SupabaseDatasetEntriesRepository(fake.client).findById("DTM_1");

    expect(entry?.transitMode).toEqual(["jeepney", "walking"]);
  });

  it("fetches the pair column, because a select without it would drop every DTM pair", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([ENTRY_ROW], 1));
    await new SupabaseDatasetEntriesRepository(fake.client).listActive();

    const call = fake.lastCall();
    expect(call.method).toBe("select");
    expect((call.columns ?? "").split(",")).toContain("transit_modes");
  });

  it("reads only active entries, of a category when one is given, and asks for an exact count", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([ENTRY_ROW], 1));

    await new SupabaseDatasetEntriesRepository(fake.client).listActive({
      category: "origin_destination",
    });

    const call = fake.lastCall();
    expect(call.table).toBe("dataset_entries");
    expect(call.filters).toEqual([
      { kind: "eq", column: "is_active", value: true },
      { kind: "eq", column: "category", value: "origin_destination" },
    ]);
    expect(call.options).toEqual({ count: "exact" });
  });

  it("translates a page into a single range bound, never a limit and a range together", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([ENTRY_ROW], 600));

    await new SupabaseDatasetEntriesRepository(fake.client).listActive({ limit: 10, offset: 20 });

    expect(fake.lastCall().filters).toEqual([
      { kind: "eq", column: "is_active", value: true },
      { kind: "range", from: 20, to: 29 },
    ]);
  });

  it("uses a bare limit when there is no offset to page from", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([ENTRY_ROW], 600));

    await new SupabaseDatasetEntriesRepository(fake.client).listActive({ limit: 10 });

    expect(fake.lastCall().filters).toEqual([
      { kind: "eq", column: "is_active", value: true },
      { kind: "limit", value: 10 },
    ]);
  });

  it("refuses an offset with no limit, because the end of the range would have to be guessed", async () => {
    const fake = createFakeClient();

    await expect(
      new SupabaseDatasetEntriesRepository(fake.client).listActive({ offset: 20 }),
    ).rejects.toMatchObject({ name: "RepositoryError", operation: "dataset_entries.list" });
    expect(fake.calls).toHaveLength(0);
  });

  it("raises rather than returning a page the server silently truncated", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([ENTRY_ROW], 1000));

    const error = await catchError(new SupabaseDatasetEntriesRepository(fake.client).listActive());

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("dataset_entries.list");
    expect((error as RepositoryError).detail).toContain("truncated read");
  });

  it("does not treat a deliberately capped page as truncation", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([ENTRY_ROW], 600));

    const entries = await new SupabaseDatasetEntriesRepository(fake.client).listActive({
      limit: 1,
    });

    expect(entries).toHaveLength(1);
  });

  it("uses maybeSingle for a single read, so an absent entry is null rather than PGRST116", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: null, error: null, count: null });

    const found = await new SupabaseDatasetEntriesRepository(fake.client).findById("OD_799");

    expect(found).toBeNull();
    expect(fake.lastCall().terminal).toBe("maybeSingle");
    expect(fake.lastCall().filters).toEqual([{ kind: "eq", column: "id", value: "OD_799" }]);
  });

  it("returns listByIds in the order the caller asked for, omitting the ids that do not exist", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([{ ...ENTRY_ROW, id: "OD_3" }, ENTRY_ROW]));

    const entries = await new SupabaseDatasetEntriesRepository(fake.client).listByIds([
      "OD_1",
      "OD_799",
      "OD_3",
    ]);

    expect(entries.map((entry) => entry.id)).toEqual(["OD_1", "OD_3"]);
    expect(fake.lastCall().filters).toEqual([
      { kind: "in", column: "id", value: ["OD_1", "OD_799", "OD_3"] },
    ]);
  });

  it("issues no query for an empty id list, because `.in([])` is malformed rather than empty", async () => {
    const fake = createFakeClient();

    const entries = await new SupabaseDatasetEntriesRepository(fake.client).listByIds([]);

    expect(entries).toEqual([]);
    expect(fake.calls).toHaveLength(0);
  });
});

describe("the archival copy, and unmodelled fields", () => {
  it("keeps the archival copy out of the domain entry, and surfaces nothing through a read", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([ENTRY_ROW], 1));

    const [entry] = await new SupabaseDatasetEntriesRepository(fake.client).listActive();

    expect(entry).toEqual(ENTRY);
    expect(Object.keys(entry ?? {})).not.toContain("sourcePayload");
    expect(fake.lastCall().columns?.split(",")).toContain("source_payload");
  });

  it("carries the provenance columns from the row onto the domain entry", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([ENTRY_ROW], 1));

    const [entry] = await new SupabaseDatasetEntriesRepository(fake.client).listActive();

    expect(entry?.sourceEntryId).toBe(1);
    expect(entry?.categoryName).toBe("Origin + Destination");
    expect(fake.lastCall().columns?.split(",")).toEqual(
      expect.arrayContaining(["source_entry_id", "category_name"]),
    );
  });

  it("refuses a legacy row with no provenance rather than inventing it", async () => {
    const { source_entry_id: _dropped, category_name: _name, ...legacy } = ENTRY_ROW;
    expect(_dropped).toBe(1);
    expect(_name).toBe("Origin + Destination");
    const fake = createFakeClient();
    fake.enqueue(rows([legacy], 1));

    await expect(new SupabaseDatasetEntriesRepository(fake.client).listActive()).rejects.toThrow();
  });

  it("never leaks an unmodelled column into the domain entry itself", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([{ ...ENTRY_ROW, added_by_a_later_migration: "kept" }]));

    const [entry] = await new SupabaseDatasetEntriesRepository(fake.client).listActive();

    expect(entry).toEqual(ENTRY);
    expect(Object.keys(entry ?? {})).not.toContain("added_by_a_later_migration");
  });
});

describe("SupabaseDatasetEntriesRepository.listAllActive", () => {
  const PREFIXES = ["D", "DT", "OD", "ODT", "CPE"] as const;
  const canonicalId = (index: number): string =>
    `${PREFIXES[Math.floor(index / 800) % PREFIXES.length]}_${(index % 800) + 1}`;
  const page = (from: number, to: number, total: number) =>
    rows(
      Array.from({ length: to - from + 1 }, (_, offset) => {
        const index = from + offset;
        return {
          ...ENTRY_ROW,
          id: canonicalId(index),
          source_entry_id: (index % 800) + 1,
        };
      }),
      total,
    );

  it("reads each entry once when physical row order changes between pages", async () => {
    const source = Array.from({ length: 2500 }, (_, index) => ({
      ...ENTRY_ROW,
      id: canonicalId(index),
      source_entry_id: (index % 800) + 1,
    }));
    const backend = changingPhysicalOrder(source);
    const fake = createFakeClient();
    fake.enqueue(backend, backend, backend);

    const entries = await new SupabaseDatasetEntriesRepository(fake.client).listAllActive();

    expect(entries.map((entry) => entry.id)).toEqual(source.map((entry) => entry.id).sort());
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(source.length);
  });

  it("stitches pages into one pool and asks for the exact count on every page", async () => {
    const fake = createFakeClient();
    fake.enqueue(page(0, 999, 2500), page(1000, 1999, 2500), page(2000, 2499, 2500));

    const entries = await new SupabaseDatasetEntriesRepository(fake.client).listAllActive();

    expect(entries).toHaveLength(2500);
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(2500);
    expect(fake.calls).toHaveLength(3);
    expect(fake.calls.map((call) => call.filters)).toEqual([
      [
        { kind: "eq", column: "is_active", value: true },
        { kind: "order", column: "id", ascending: true },
        { kind: "range", from: 0, to: 999 },
      ],
      [
        { kind: "eq", column: "is_active", value: true },
        { kind: "order", column: "id", ascending: true },
        { kind: "range", from: 1000, to: 1999 },
      ],
      [
        { kind: "eq", column: "is_active", value: true },
        { kind: "order", column: "id", ascending: true },
        { kind: "range", from: 2000, to: 2999 },
      ],
    ]);
    for (const call of fake.calls) {
      expect(call.options).toEqual({ count: "exact" });
    }
  });

  it("stops after one page when the pool fits", async () => {
    const fake = createFakeClient();
    fake.enqueue(page(0, 599, 600));

    const entries = await new SupabaseDatasetEntriesRepository(fake.client).listAllActive();

    expect(entries).toHaveLength(600);
    expect(fake.calls).toHaveLength(1);
  });

  it("refuses when the count moves between pages rather than stitching a shifted pool", async () => {
    const fake = createFakeClient();
    fake.enqueue(page(0, 999, 2500), page(1000, 1999, 2501));

    await expect(new SupabaseDatasetEntriesRepository(fake.client).listAllActive()).rejects.toThrow(
      /changed mid-read/,
    );
  });

  it("refuses an empty page that makes no progress rather than looping forever", async () => {
    const fake = createFakeClient();
    fake.enqueue(page(0, 999, 2500), rows([], 2500));

    await expect(new SupabaseDatasetEntriesRepository(fake.client).listAllActive()).rejects.toThrow(
      /no progress/,
    );
  });

  it("narrows by category when one is given", async () => {
    const fake = createFakeClient();
    fake.enqueue(page(0, 599, 600));

    await new SupabaseDatasetEntriesRepository(fake.client).listAllActive({
      category: "origin_destination",
    });

    expect(fake.lastCall().filters).toContainEqual({
      kind: "eq",
      column: "category",
      value: "origin_destination",
    });
  });
});

describe("SupabaseValidatorsRepository", () => {
  it("writes the profile in snake_case and returns the stored row, not the argument", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: { ...VALIDATOR_ROW, total_validations: 4 }, error: null, count: null });

    const created = await new SupabaseValidatorsRepository(fake.client).create({
      ...PROFILE,
      totalValidations: 4,
    });

    expect(fake.lastCall().method).toBe("insert");
    expect(writtenRow(fake.lastCall())).toEqual({
      id: "VAL_a81d92c1",
      consent_version: null,
      consent_accepted_at: null,
      ilocano_proficiency: "fluent",
      created_at: ISO_UTC,
      last_active_at: ISO_UTC,
      total_validations: 4,
    });
    expect(created).toEqual({
      ...PROFILE,
      totalValidations: 4,
      consentVersion: null,
      consentAcceptedAt: null,
    });
    expect(created.totalValidations).toBe(4);
  });

  it("never upserts: a duplicate id is an error, and the operation name is validators.insert", async () => {
    const fake = createFakeClient();
    fake.enqueue(
      failure("23505", 'duplicate key value violates unique constraint "validators_pkey"'),
    );

    const error = await catchError(new SupabaseValidatorsRepository(fake.client).create(PROFILE));

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("validators.insert");
    expect((error as RepositoryError).message).toContain("does not upsert");
    expect(fake.lastCall().method).toBe("insert");
  });

  it("rejects a stored proficiency outside the five approved values, naming the operation", async () => {
    const fake = createFakeClient();
    fake.enqueue({
      data: { ...VALIDATOR_ROW, ilocano_proficiency: "expert" },
      error: null,
      count: null,
    });

    const error = await catchError(
      new SupabaseValidatorsRepository(fake.client).findById("VAL_a81d92c1"),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("validators.findById");
    expect((error as RepositoryError).detail).toContain("ilocanoProficiency");
  });

  it("accepts a null proficiency, which is a validator created before screening", async () => {
    const fake = createFakeClient();
    fake.enqueue({
      data: { ...VALIDATOR_ROW, ilocano_proficiency: null },
      error: null,
      count: null,
    });

    const found = await new SupabaseValidatorsRepository(fake.client).findById("VAL_a81d92c1");

    expect(found?.ilocanoProficiency).toBeNull();
  });

  it("updates last_active_at at the caller's timestamp, without reading the row back", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: null, error: null, count: null });

    await new SupabaseValidatorsRepository(fake.client).touchLastActive(
      "VAL_a81d92c1",
      "2026-10-01T00:00:00.000Z",
    );

    const call = fake.lastCall();
    expect(call.method).toBe("update");
    expect(call.write).toEqual({ last_active_at: "2026-10-01T00:00:00.000Z" });
    expect(call.filters).toEqual([{ kind: "eq", column: "id", value: "VAL_a81d92c1" }]);
    expect(call.columns).toBeUndefined();
  });

  it("raises rather than reporting success when a write returns no row", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: null, error: null, count: null });

    await expect(
      new SupabaseValidatorsRepository(fake.client).create(PROFILE),
    ).rejects.toMatchObject({ name: "RepositoryError", operation: "validators.insert" });
  });

  it("returns listByIds in the order the caller asked for, omitting the ids that do not exist", async () => {
    const fake = createFakeClient();
    fake.enqueue(
      rows([
        { ...VALIDATOR_ROW, id: "VAL_00000002", ilocano_proficiency: "native" },
        VALIDATOR_ROW,
      ]),
    );

    const profiles = await new SupabaseValidatorsRepository(fake.client).listByIds([
      "VAL_a81d92c1",
      "VAL_missing",
      "VAL_00000002",
    ]);

    expect(profiles.map((profile) => profile.id)).toEqual(["VAL_a81d92c1", "VAL_00000002"]);
    expect(profiles[1]).toMatchObject({ ilocanoProficiency: "native" });
    expect(fake.lastCall().filters).toEqual([
      { kind: "in", column: "id", value: ["VAL_a81d92c1", "VAL_missing", "VAL_00000002"] },
    ]);
  });

  it("issues no query for an empty id list, because `.in([])` is malformed rather than empty", async () => {
    const fake = createFakeClient();

    const profiles = await new SupabaseValidatorsRepository(fake.client).listByIds([]);

    expect(profiles).toEqual([]);
    expect(fake.calls).toHaveLength(0);
  });

  it("chunks the id filter past 200 values and keeps caller order across chunks", async () => {
    const ids = Array.from({ length: 250 }, (_, index) => `VAL_${String(index).padStart(8, "0")}`);
    const fake = createFakeClient();
    fake.enqueue(rows(ids.slice(0, 200).map((id) => ({ ...VALIDATOR_ROW, id }))));
    fake.enqueue(rows(ids.slice(200).map((id) => ({ ...VALIDATOR_ROW, id }))));

    const profiles = await new SupabaseValidatorsRepository(fake.client).listByIds(ids);

    expect(fake.calls).toHaveLength(2);
    for (const call of fake.calls) {
      const filter = call.filters.find((entry) => entry.kind === "in");
      expect((filter as { value: unknown[] }).value.length).toBeLessThanOrEqual(200);
    }
    expect(profiles.map((profile) => profile.id)).toEqual(ids);
  });
});

describe("SupabaseValidatorsRepository.listAllIds", () => {
  const idAt = (index: number): string => `VAL_${index.toString(16).padStart(8, "0")}`;
  const page = (from: number, to: number, total: number) =>
    rows(
      Array.from({ length: to - from + 1 }, (_, offset) => ({ id: idAt(from + offset) })),
      total,
    );

  it("stitches pages in id order and asks for the exact count on every page", async () => {
    const fake = createFakeClient();
    fake.enqueue(page(0, 999, 2500), page(1000, 1999, 2500), page(2000, 2499, 2500));

    const ids = await new SupabaseValidatorsRepository(fake.client).listAllIds();

    expect(ids).toHaveLength(2500);
    expect(new Set(ids).size).toBe(2500);
    expect(ids).toEqual(ids.slice().sort());
    expect(fake.calls).toHaveLength(3);
    expect(fake.calls.map((call) => call.filters)).toEqual([
      [
        { kind: "order", column: "id", ascending: true },
        { kind: "range", from: 0, to: 999 },
      ],
      [
        { kind: "order", column: "id", ascending: true },
        { kind: "range", from: 1000, to: 1999 },
      ],
      [
        { kind: "order", column: "id", ascending: true },
        { kind: "range", from: 2000, to: 2999 },
      ],
    ]);
    for (const call of fake.calls) {
      expect(call.options).toEqual({ count: "exact" });
    }
  });

  it("returns an empty list for an empty table, which is a legitimate zero", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([], 0));

    expect(await new SupabaseValidatorsRepository(fake.client).listAllIds()).toEqual([]);
    expect(fake.calls).toHaveLength(1);
  });

  it("refuses when the count moves between pages rather than stitching a shifted table", async () => {
    const fake = createFakeClient();
    fake.enqueue(page(0, 999, 2500), page(1000, 1999, 2501));

    await expect(new SupabaseValidatorsRepository(fake.client).listAllIds()).rejects.toThrow(
      /changed mid-read/,
    );
  });

  it("refuses an empty page that makes no progress rather than looping forever", async () => {
    const fake = createFakeClient();
    fake.enqueue(page(0, 999, 2500), rows([], 2500));

    await expect(new SupabaseValidatorsRepository(fake.client).listAllIds()).rejects.toThrow(
      /no progress/,
    );
  });

  it("raises on a stored value that is not an anonymous identifier rather than counting it", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([{ id: "not-an-attempt" }], 1));

    await expect(new SupabaseValidatorsRepository(fake.client).listAllIds()).rejects.toThrow();
  });

  it("fails loudly rather than returning zero rows when the query itself fails", async () => {
    const fake = createFakeClient();
    fake.enqueue({
      data: null,
      error: { code: "PGRST999", message: "the server did not answer" },
      count: null,
    });

    await expect(new SupabaseValidatorsRepository(fake.client).listAllIds()).rejects.toMatchObject({
      name: "RepositoryError",
      operation: "validators.listAllIds",
    });
  });
});

describe("SupabaseValidationsRepository", () => {
  it("writes a response in snake_case, turning absent optionals into SQL NULL", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: CANNOT_EVALUATE_ROW, error: null, count: null });

    await new SupabaseValidationsRepository(fake.client).insert(CANNOT_EVALUATE_RESPONSE);
    expect(fake.lastCall().write).toEqual({
      id: "res_02",
      validator_id: "VAL_a81d92c1",
      dataset_entry_id: "OD_1",
      batch_id: "batch_01",
      evaluation: "cannot_evaluate",
      corrected_instruction: null,
      english_translation: null,
      filipino_translation: null,
      created_at: ISO_UTC,
      updated_at: ISO_UTC,
    });
    expect(Object.keys(fake.lastCall().write ?? {})).not.toContain("translation_language");
    expect(Object.keys(fake.lastCall().write ?? {})).not.toContain("translation_text");
  });

  it("writes a correction as response data without updating the entry", async () => {
    const fake = createFakeClient();
    fake.enqueue({
      data: {
        ...VALIDATION_ROW,
        evaluation: "correct_unnatural",
        corrected_instruction: "Gemahen ti jeep.",
      },
      error: null,
      count: null,
    });

    const stored = await new SupabaseValidationsRepository(fake.client).insert({
      ...RESPONSE,
      evaluation: "correct_unnatural",
      correctedInstruction: "Gemahen ti jeep.",
    });

    expect(fake.lastCall().table).toBe("validations");
    expect(writtenRow(fake.lastCall()).corrected_instruction).toBe("Gemahen ti jeep.");
    expect(stored.correctedInstruction).toBe("Gemahen ti jeep.");
    expect(fake.calls.every((call) => call.table === "validations")).toBe(true);
  });

  it("maps a uniqueness violation on (validator_id, dataset_entry_id) to validations.insert", async () => {
    const fake = createFakeClient();
    fake.enqueue(
      failure(
        "23505",
        'duplicate key value violates unique constraint "validations_validator_entry_unique"',
      ),
    );

    const error = await catchError(
      new SupabaseValidationsRepository(fake.client).insert({ ...RESPONSE, id: "res_02" }),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("validations.insert");
    expect((error as RepositoryError).detail).toContain("23505");
    expect((error as { cause?: unknown }).cause).toMatchObject({ code: "23505" });
  });

  it("reads a response back with its correction restored", async () => {
    const fake = createFakeClient();
    fake.enqueue({
      data: {
        ...VALIDATION_ROW,
        evaluation: "incorrect",
        corrected_instruction: "Gemahen ti jeep.",
      },
      error: null,
      count: null,
    });

    const found = await new SupabaseValidationsRepository(fake.client).findById("res_01");

    expect(found).toEqual({
      ...RESPONSE,
      evaluation: "incorrect",
      correctedInstruction: "Gemahen ti jeep.",
    });
  });

  it("selects exactly the ten research response columns", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: VALIDATION_ROW, error: null, count: null });

    await new SupabaseValidationsRepository(fake.client).findById("res_01");

    expect(fake.lastCall().columns?.split(",").sort()).toEqual([
      "batch_id",
      "corrected_instruction",
      "created_at",
      "dataset_entry_id",
      "english_translation",
      "evaluation",
      "filipino_translation",
      "id",
      "updated_at",
      "validator_id",
    ]);
  });

  it("maps an absent correction to an absent domain key on an abstention", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([CANNOT_EVALUATE_ROW], 1));

    const [found] = await new SupabaseValidationsRepository(fake.client).findByEntry("OD_1");

    expect(found).toEqual(CANNOT_EVALUATE_RESPONSE);
    const keys = Object.keys(found ?? {});
    expect(keys).not.toContain("correctedInstruction");
    expect(keys).not.toContain("englishTranslation");
    expect(keys).not.toContain("filipinoTranslation");
    expect("englishTranslation" in (found ?? {})).toBe(false);
    expect("filipinoTranslation" in (found ?? {})).toBe(false);
  });

  it("orders an entry's responses by creation time and asks for an exact count", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([VALIDATION_ROW], 1));

    await new SupabaseValidationsRepository(fake.client).findByEntry("OD_1");

    const call = fake.lastCall();
    expect(call.filters).toEqual([
      { kind: "eq", column: "dataset_entry_id", value: "OD_1" },
      { kind: "order", column: "created_at", ascending: true },
    ]);
    expect(call.options).toEqual({ count: "exact" });
  });

  it("raises rather than showing a truncated response list as consensus", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([VALIDATION_ROW], 1000));

    await expect(
      new SupabaseValidationsRepository(fake.client).findByEntry("OD_1"),
    ).rejects.toMatchObject({ name: "RepositoryError", operation: "validations.findByEntry" });
  });
});

describe("the coverage read a pool is measured with", () => {
  it("loads independent filters concurrently with a bounded number of requests and stable results", async () => {
    const ids = Array.from({ length: 1000 }, (_, index) =>
      index < 800 ? `OD_${index + 1}` : `D_${index - 799}`,
    );
    const fake = createFakeClient();
    const release: (() => void)[] = [];
    let active = 0;
    let peak = 0;
    const backend = (call: RecordedCall) => {
      active += 1;
      peak = Math.max(peak, active);
      const filter = call.filters.find((filter) => filter.kind === "in");
      const id = (filter?.value as string[])[0];
      return new Promise<PostgrestResultLike>((resolve) => {
        release.push(() => {
          active -= 1;
          resolve(rows([{ ...VALIDATION_ROW, id: `res_${id}`, dataset_entry_id: id }], 1));
        });
      });
    };
    fake.enqueue(backend, backend, backend, backend, backend);
    const pending = new SupabaseValidationsRepository(fake.client).listForEntries(ids);
    await vi.waitFor(() => expect(fake.calls).toHaveLength(4));
    // Complete the first window out of order; concatenation must still follow input filters.
    for (const resolve of release.splice(0).reverse()) resolve();
    await vi.waitFor(() => expect(fake.calls).toHaveLength(5));
    release.splice(0).forEach((resolve) => resolve());
    const found = await pending;

    expect(peak).toBe(4);
    expect(found.map((response) => response.datasetEntryId)).toEqual([
      ids[0],
      ids[200],
      ids[400],
      ids[600],
      ids[800],
    ]);
  });

  it("reads each response once, in submission order with an id tie-breaker", async () => {
    const source = Array.from({ length: 2500 }, (_, index) => ({
      ...VALIDATION_ROW,
      id: `res_${String(index).padStart(4, "0")}`,
      // Reverse the time groups relative to ids; ties span page boundaries.
      created_at: index < 1250 ? "2026-10-02T00:00:00.000Z" : ISO_UTC,
    }));
    const backend = changingPhysicalOrder(source);
    const fake = createFakeClient();
    fake.enqueue(backend, backend, backend);

    const found = await new SupabaseValidationsRepository(fake.client).listForEntries(["OD_1"]);
    const expectedIds = [...source.slice(1250), ...source.slice(0, 1250)].map((row) => row.id);

    expect(found.map((response) => response.id)).toEqual(expectedIds);
    expect(new Set(found.map((response) => response.id)).size).toBe(source.length);
    for (const [index, call] of fake.calls.entries()) {
      expect(call.filters).toEqual([
        { kind: "in", column: "dataset_entry_id", value: ["OD_1"] },
        { kind: "order", column: "created_at", ascending: true },
        { kind: "order", column: "id", ascending: true },
        { kind: "range", from: index * 1000, to: index * 1000 + 999 },
      ]);
    }
  });

  it("filters on the entry ids with `in`, and asks for the exact total", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([VALIDATION_ROW], 1));

    await new SupabaseValidationsRepository(fake.client).listForEntries(["OD_1", "OD_2"]);

    const call = fake.lastCall();
    expect(call.table).toBe("validations");
    expect(call.filters).toEqual([
      { kind: "in", column: "dataset_entry_id", value: ["OD_1", "OD_2"] },
      { kind: "order", column: "created_at", ascending: true },
      { kind: "order", column: "id", ascending: true },
      { kind: "range", from: 0, to: 999 },
    ]);
    expect(call.options).toEqual({ count: "exact" });
  });

  it("issues no query for an empty pool, because `.in([])` is malformed rather than empty", async () => {
    const fake = createFakeClient();

    const found = await new SupabaseValidationsRepository(fake.client).listForEntries([]);

    expect(found).toEqual([]);
    expect(fake.calls).toHaveLength(0);
  });

  it("chunks the id filter past 200 values, because a 4800-id URL is refused", async () => {
    const ids = Array.from({ length: 250 }, (_, index) => `OD_${index + 1}`);
    const fake = createFakeClient();
    fake.enqueue(rows([{ ...VALIDATION_ROW, dataset_entry_id: ids[0] }], 1));
    fake.enqueue(rows([{ ...VALIDATION_ROW, dataset_entry_id: ids[200] }], 1));

    const found = await new SupabaseValidationsRepository(fake.client).listForEntries(ids);

    expect(fake.calls).toHaveLength(2);
    for (const call of fake.calls) {
      const filter = call.filters.find((entry) => entry.kind === "in");
      expect(filter).toBeDefined();
      expect((filter as { value: unknown[] }).value.length).toBeLessThanOrEqual(200);
      expect(call.options).toEqual({ count: "exact" });
    }
    expect(found.map((response) => response.datasetEntryId)).toEqual([ids[0], ids[200]]);
  });

  it("returns EVERY stored response, including the ones that do not count toward coverage", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([VALIDATION_ROW, CANNOT_EVALUATE_ROW], 2));

    const found = await new SupabaseValidationsRepository(fake.client).listForEntries(["OD_1"]);

    expect(found.map((response) => response.evaluation).sort()).toEqual([
      "cannot_evaluate",
      "correct_natural",
    ]);
    const unevaluable = found.find((response) => response.evaluation === "cannot_evaluate");
    expect(unevaluable).toEqual(CANNOT_EVALUATE_RESPONSE);
    expect("englishTranslation" in (unevaluable ?? {})).toBe(false);
    expect("filipinoTranslation" in (unevaluable ?? {})).toBe(false);
  });

  it("pages on the exact count instead of raising on a truncated pool", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows(responseRows(0, 1000), 1500));
    fake.enqueue(rows(responseRows(1000, 500), 1500));

    const found = await new SupabaseValidationsRepository(fake.client).listForEntries(["OD_1"]);

    expect(found).toHaveLength(1500);
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[0]?.filters).toContainEqual({ kind: "range", from: 0, to: 999 });
    expect(fake.calls[1]?.filters).toContainEqual({ kind: "range", from: 1000, to: 1999 });
    expect(new Set(found.map((response) => response.id)).size).toBe(1500);
  });

  it("stops paging as soon as the rows read reach the exact count", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([VALIDATION_ROW], 1));

    const found = await new SupabaseValidationsRepository(fake.client).listForEntries(["OD_1"]);

    expect(found).toHaveLength(1);
    expect(fake.calls).toHaveLength(1);
  });

  it("raises rather than looping forever on an empty page below the exact count", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows(responseRows(0, 1000), 1500));
    fake.enqueue(rows([], 1500));

    const error = await catchError(
      new SupabaseValidationsRepository(fake.client).listForEntries(["OD_1"]),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("validations.listForEntries");
    expect((error as RepositoryError).detail).toContain("offset 1000");
    expect(fake.calls).toHaveLength(2);
  });

  it("raises rather than treating a missing count as zero rows", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([VALIDATION_ROW], null));

    await expect(
      new SupabaseValidationsRepository(fake.client).listForEntries(["OD_1"]),
    ).rejects.toMatchObject({ name: "RepositoryError", operation: "validations.listForEntries" });
  });

  it("selects the complete ten-column research response projection", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([VALIDATION_ROW], 1));

    await new SupabaseValidationsRepository(fake.client).listForEntries(["OD_1"]);

    expect(fake.lastCall().columns?.split(",").sort()).toEqual(VALIDATION_COLUMN_SET);
  });
});

describe("SupabaseValidationsRepository.listAllValidatorIds", () => {
  const authorPage = (ids: readonly string[], total: number) =>
    rows(
      ids.map((validator_id) => ({ validator_id })),
      total,
    );

  it("stitches pages of author ids and asks for the exact count on every page", async () => {
    const first = Array.from({ length: 1000 }, () => "VAL_00000001");
    const second = Array.from({ length: 500 }, () => "VAL_00000002");
    const fake = createFakeClient();
    fake.enqueue(authorPage(first, 1500), authorPage(second, 1500));

    const ids = await new SupabaseValidationsRepository(fake.client).listAllValidatorIds();

    expect(ids).toHaveLength(1500);
    expect(new Set(ids)).toEqual(new Set(["VAL_00000001", "VAL_00000002"]));
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[0]?.filters).toContainEqual({ kind: "range", from: 0, to: 999 });
    expect(fake.calls[1]?.filters).toContainEqual({ kind: "range", from: 1000, to: 1999 });
    for (const call of fake.calls) {
      expect(call.options).toEqual({ count: "exact" });
    }
  });

  it("selects exactly one column, because the result IS one column", async () => {
    const fake = createFakeClient();
    fake.enqueue(authorPage(["VAL_00000001"], 1));

    await new SupabaseValidationsRepository(fake.client).listAllValidatorIds();

    expect(fake.lastCall().columns).toBe("validator_id");
  });

  it("returns an empty list for a table with no responses, which is a legitimate zero", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([], 0));

    expect(await new SupabaseValidationsRepository(fake.client).listAllValidatorIds()).toEqual([]);
    expect(fake.calls).toHaveLength(1);
  });

  it("refuses when the count moves between pages rather than stitching a shifted table", async () => {
    const fake = createFakeClient();
    fake.enqueue(
      authorPage(
        Array.from({ length: 1000 }, () => "VAL_00000001"),
        1500,
      ),
      authorPage(
        Array.from({ length: 500 }, () => "VAL_00000002"),
        1501,
      ),
    );

    await expect(
      new SupabaseValidationsRepository(fake.client).listAllValidatorIds(),
    ).rejects.toThrow(/changed mid-read/);
  });

  it("raises rather than looping forever on an empty page below the exact count", async () => {
    const fake = createFakeClient();
    fake.enqueue(
      authorPage(
        Array.from({ length: 1000 }, () => "VAL_00000001"),
        1500,
      ),
      rows([], 1500),
    );

    const error = await catchError(
      new SupabaseValidationsRepository(fake.client).listAllValidatorIds(),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("validations.listAllValidatorIds");
    expect((error as RepositoryError).detail).toContain("offset 1000");
    expect(fake.calls).toHaveLength(2);
  });

  it("raises on a stored value that is not an anonymous identifier rather than counting it", async () => {
    const fake = createFakeClient();
    fake.enqueue(authorPage(["not-an-attempt"], 1));

    await expect(
      new SupabaseValidationsRepository(fake.client).listAllValidatorIds(),
    ).rejects.toThrow();
  });

  it("fails loudly rather than returning zero authors when the query itself fails", async () => {
    const fake = createFakeClient();
    fake.enqueue({
      data: null,
      error: { code: "PGRST999", message: "the server did not answer" },
      count: null,
    });

    await expect(
      new SupabaseValidationsRepository(fake.client).listAllValidatorIds(),
    ).rejects.toMatchObject({
      name: "RepositoryError",
      operation: "validations.listAllValidatorIds",
    });
  });
});

describe("the exclusion read", () => {
  it("selects exactly one column and filters on the validator", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([{ dataset_entry_id: "OD_1" }, { dataset_entry_id: "OD_2" }]));

    const ids = await new SupabaseValidationsRepository(fake.client).listEntryIdsForValidator(
      "VAL_a81d92c1",
    );

    expect(ids).toEqual(["OD_1", "OD_2"]);
    const call = fake.lastCall();
    expect(call.columns).toBe("dataset_entry_id");
    expect(call.filters).toEqual([{ kind: "eq", column: "validator_id", value: "VAL_a81d92c1" }]);
    expect(call.options).toBeUndefined();
    expect(call.filters.some((filter) => filter.kind === "range")).toBe(false);
  });

  it("returns an empty list for a validator who has answered nothing", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([]));

    const ids = await new SupabaseValidationsRepository(fake.client).listEntryIdsForValidator(
      "VAL_a81d92c1",
    );

    expect(ids).toEqual([]);
  });

  it("raises rather than excluding nothing when the read fails", async () => {
    const fake = createFakeClient();
    fake.enqueue(failure("42501", "permission denied for table validations"));

    const error = await catchError(
      new SupabaseValidationsRepository(fake.client).listEntryIdsForValidator("VAL_a81d92c1"),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("validations.listEntryIdsForValidator");
  });

  it("rejects a stored entry id that is not a dataset entry id", async () => {
    const fake = createFakeClient();
    fake.enqueue(rows([{ dataset_entry_id: "not-an-entry-id" }]));

    const error = await catchError(
      new SupabaseValidationsRepository(fake.client).listEntryIdsForValidator("VAL_a81d92c1"),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("validations.listEntryIdsForValidator");
  });
});

describe("SupabaseBatchesRepository", () => {
  const scriptCreate = (fake: ReturnType<typeof createFakeClient>): void => {
    fake.enqueue({ data: BATCH_ROW, error: null, count: null });
    fake.enqueue({ data: BATCH_ENTRY_ROWS_SHUFFLED, error: null, count: null });
    fake.enqueue({ data: BATCH_ROW, error: null, count: null });
    fake.enqueue({ data: BATCH_ENTRY_ROWS_SHUFFLED, error: null, count: null });
  };

  it("writes the batch row and all its entries in ONE request, not one per entry", async () => {
    const fake = createFakeClient();
    scriptCreate(fake);

    await new SupabaseBatchesRepository(fake.client).create(BATCH_RECORD, BATCH_CREATED_AT);

    const writes = fake.calls.filter((call) => call.method === "insert");
    expect(writes.map((call) => call.table)).toEqual(["validation_batches", "batch_entries"]);
    expect(writtenRows(fake.calls[1]!)).toEqual([
      { batch_id: "batch_01", dataset_entry_id: "OD_1", position: 1 },
      { batch_id: "batch_01", dataset_entry_id: "OD_2", position: 2 },
      { batch_id: "batch_01", dataset_entry_id: "OD_3", position: 3 },
    ]);
  });

  it("writes created_at explicitly, so a database default could not quietly supply it", async () => {
    const fake = createFakeClient();
    scriptCreate(fake);

    await new SupabaseBatchesRepository(fake.client).create(BATCH_RECORD, BATCH_CREATED_AT);

    const batchInsert = fake.calls.find(
      (call) => call.method === "insert" && call.table === "validation_batches",
    );
    expect(Object.keys(writtenRow(batchInsert!)).sort()).toEqual([
      "created_at",
      "id",
      "validator_id",
    ]);
    expect(writtenRow(batchInsert!).created_at).toBe(BATCH_CREATED_AT);
  });

  it("returns the READ-BACK sorted by position, not the argument and not the wire's order", async () => {
    const fake = createFakeClient();
    scriptCreate(fake);

    const stored = await new SupabaseBatchesRepository(fake.client).create(
      BATCH_RECORD,
      BATCH_CREATED_AT,
    );

    expect(stored).toEqual(BATCH_RECORD);
    expect(stored.entries.map((entry) => entry.datasetEntryId)).toEqual(["OD_1", "OD_2", "OD_3"]);
    expect(fake.calls[2]?.table).toBe("validation_batches");
    expect(fake.calls[3]?.filters).toContainEqual({
      kind: "order",
      column: "position",
      ascending: true,
    });
  });

  it("reports the stored order, so a validator is shown the batch that was persisted", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: BATCH_ROW, error: null, count: null });
    fake.enqueue({ data: BATCH_ENTRY_ROWS_SHUFFLED, error: null, count: null });

    const found = await new SupabaseBatchesRepository(fake.client).findById("batch_01");

    expect(found).toEqual(BATCH_RECORD);
    expect(fake.calls[1]?.filters).toEqual([
      { kind: "eq", column: "batch_id", value: "batch_01" },
      { kind: "order", column: "position", ascending: true },
    ]);
  });

  it("returns null for an absent batch, and does not read its entries at all", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: null, error: null, count: null });

    const found = await new SupabaseBatchesRepository(fake.client).findById("batch_9999");

    expect(found).toBeNull();
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]?.terminal).toBe("maybeSingle");
  });

  it("raises on a batch that exists with no entries, rather than reporting an empty allocation", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: BATCH_ROW, error: null, count: null });
    fake.enqueue({ data: [], error: null, count: null });

    const error = await catchError(new SupabaseBatchesRepository(fake.client).findById("batch_01"));

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("validation_batches.findById");
  });

  it("raises when the entry insert reports success but stored a different number of rows", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: BATCH_ROW, error: null, count: null });
    fake.enqueue({ data: [BATCH_ENTRY_ROWS_SHUFFLED[0]!], error: null, count: null });

    const error = await catchError(
      new SupabaseBatchesRepository(fake.client).create(BATCH_RECORD, BATCH_CREATED_AT),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).detail).toContain("stored 1 of 3 entries");
    expect(fake.calls).toHaveLength(2);
  });

  it("reports a failed entry insert as a partial write, and names the constraint that likely fired", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: BATCH_ROW, error: null, count: null });
    fake.enqueue(
      failure(
        "23505",
        'duplicate key value violates unique constraint "batch_entries_batch_position_unique"',
      ),
    );

    const error = await catchError(
      new SupabaseBatchesRepository(fake.client).create(BATCH_RECORD, BATCH_CREATED_AT),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("validation_batches.insert");
    expect((error as RepositoryError).message).toContain("partial write");
    expect((error as RepositoryError).message).toContain("carries no entries");
  });

  it("raises rather than reporting a batch as persisted when the batch row read back empty", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: null, error: null, count: null });

    const error = await catchError(
      new SupabaseBatchesRepository(fake.client).create(BATCH_RECORD, BATCH_CREATED_AT),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).detail).toBe("validation_batches insert returned no row");
    expect(fake.calls).toHaveLength(1);
  });

  it("raises rather than reporting success when the batch it just wrote reads back absent", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: BATCH_ROW, error: null, count: null });
    fake.enqueue({ data: BATCH_ENTRY_ROWS_SHUFFLED, error: null, count: null });
    fake.enqueue({ data: null, error: null, count: null });

    const error = await catchError(
      new SupabaseBatchesRepository(fake.client).create(BATCH_RECORD, BATCH_CREATED_AT),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).detail).toContain("absent immediately after insert");
  });

  it("maps a duplicate batch id to validation_batches.insert rather than silently upserting", async () => {
    const fake = createFakeClient();
    fake.enqueue(
      failure("23505", 'duplicate key value violates unique constraint "validation_batches_pkey"'),
    );

    const error = await catchError(
      new SupabaseBatchesRepository(fake.client).create(BATCH_RECORD, BATCH_CREATED_AT),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("validation_batches.insert");
    expect((error as RepositoryError).detail).toContain("23505");
  });

  it("never asks for `*`, on either of the two tables a batch spans", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: BATCH_ROW, error: null, count: null });
    fake.enqueue({ data: BATCH_ENTRY_ROWS_SHUFFLED, error: null, count: null });

    await new SupabaseBatchesRepository(fake.client).findById("batch_01");

    for (const call of fake.calls) {
      expect(typeof call.columns).toBe("string");
      expect(call.columns).not.toBe("*");
    }
    expect(fake.calls[0]?.columns).toBe("id,validator_id,created_at");
    expect(fake.calls[1]?.columns).toBe("batch_id,dataset_entry_id,position");
  });

  it("writes no timestamp beyond the one the table now has, and no lifecycle column", async () => {
    const fake = createFakeClient();
    scriptCreate(fake);

    await new SupabaseBatchesRepository(fake.client).create(BATCH_RECORD, BATCH_CREATED_AT);
    expect(Object.keys(writtenRow(fake.calls[0]!)).sort()).toEqual([
      "created_at",
      "id",
      "validator_id",
    ]);
    expect(Object.keys(writtenRows(fake.calls[1]!)[0]!)).not.toContain("assigned_at");
    expect(fake.calls[0]?.columns).not.toContain("assigned_at");
    for (const forbidden of [
      "assigned_at",
      "completed_at",
      "status",
      "abandoned_at",
      "resumed_at",
    ]) {
      expect(writtenRow(fake.calls[0]!)).not.toHaveProperty(forbidden);
      expect(fake.calls[0]?.columns).not.toContain(forbidden);
    }
  });
});

describe("SupabaseBatchesRepository.listForRecovery", () => {
  const RECOVERY_ROWS = [
    {
      id: "batch_02",
      validator_id: "VAL_a81d92c1",
      created_at: "2026-10-02T10:00:00+08:00",
    },
    {
      id: "batch_01",
      validator_id: "VAL_a81d92c1",
      created_at: "2026-10-01T09:15:00+08:00",
    },
  ];

  it("asks for this validator's batches, newest first, on BOTH keys in order", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: RECOVERY_ROWS, error: null, count: null });
    fake.enqueue({
      data: [
        { batch_id: "batch_02", dataset_entry_id: "OD_3" },
        { batch_id: "batch_01", dataset_entry_id: "OD_1" },
        { batch_id: "batch_01", dataset_entry_id: "OD_2" },
      ],
      error: null,
      count: null,
    });

    await new SupabaseBatchesRepository(fake.client).listForRecovery("VAL_a81d92c1");

    const read = fake.calls[0]!;
    expect(read.table).toBe("validation_batches");
    expect(read.columns).toBe("id,validator_id,created_at");
    expect(read.filters).toEqual([
      { kind: "eq", column: "validator_id", value: "VAL_a81d92c1" },
      { kind: "order", column: "created_at", ascending: false },
      { kind: "order", column: "id", ascending: false },
    ]);
  });

  it("reads the entries of exactly those batches, without asking for the stored order", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: RECOVERY_ROWS, error: null, count: null });
    fake.enqueue({
      data: [
        { batch_id: "batch_02", dataset_entry_id: "OD_3" },
        { batch_id: "batch_01", dataset_entry_id: "OD_1" },
        { batch_id: "batch_01", dataset_entry_id: "OD_2" },
      ],
      error: null,
      count: null,
    });

    await new SupabaseBatchesRepository(fake.client).listForRecovery("VAL_a81d92c1");

    const entries = fake.calls[1]!;
    expect(entries.table).toBe("batch_entries");
    expect(entries.columns).toBe("batch_id,dataset_entry_id");
    expect(entries.filters).toEqual([
      { kind: "in", column: "batch_id", value: ["batch_02", "batch_01"] },
    ]);
  });

  it("normalises the instant, so the domain holds one representation whatever the server's offset", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: [BATCH_ROW], error: null, count: null });
    fake.enqueue({
      data: [{ batch_id: "batch_01", dataset_entry_id: "OD_1" }],
      error: null,
      count: null,
    });

    const [batch] = await new SupabaseBatchesRepository(fake.client).listForRecovery(
      "VAL_a81d92c1",
    );
    expect(batch?.createdAt).toBe(BATCH_ROW_CREATED_AT);
  });

  it("returns an entry-less batch with an empty list, rather than raising as findById does", async () => {
    const fake = createFakeClient();
    fake.enqueue({
      data: [
        { id: "batch_01", validator_id: "VAL_a81d92c1", created_at: "2026-10-01T09:15:00+08:00" },
      ],
      error: null,
      count: null,
    });
    fake.enqueue({ data: [], error: null, count: null });

    const batches = await new SupabaseBatchesRepository(fake.client).listForRecovery(
      "VAL_a81d92c1",
    );

    expect(batches).toHaveLength(1);
    expect(batches[0]?.entryIds).toEqual([]);
    expect(batches[0]?.id).toBe("batch_01");
  });

  it("groups entries onto the right batch, without reordering them", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: RECOVERY_ROWS, error: null, count: null });
    fake.enqueue({
      data: [
        { batch_id: "batch_01", dataset_entry_id: "OD_2" },
        { batch_id: "batch_02", dataset_entry_id: "OD_3" },
        { batch_id: "batch_01", dataset_entry_id: "OD_1" },
      ],
      error: null,
      count: null,
    });

    const batches = await new SupabaseBatchesRepository(fake.client).listForRecovery(
      "VAL_a81d92c1",
    );
    expect(batches.map((batch) => batch.entryIds)).toEqual([["OD_3"], ["OD_2", "OD_1"]]);
    expect(batches.map((batch) => batch.id)).toEqual(["batch_02", "batch_01"]);
  });

  it("reads nothing about entries when the validator has no batches", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: [], error: null, count: null });

    const batches = await new SupabaseBatchesRepository(fake.client).listForRecovery(
      "VAL_a81d92c1",
    );
    expect(batches).toEqual([]);
    expect(fake.calls).toHaveLength(1);
  });

  it("names the recovery operation when either read fails", async () => {
    const batchReadFails = createFakeClient();
    batchReadFails.enqueue({ data: null, error: { message: "boom", code: "XX000" }, count: null });
    await expect(
      new SupabaseBatchesRepository(batchReadFails.client).listForRecovery("VAL_a81d92c1"),
    ).rejects.toMatchObject({ operation: "validation_batches.listForRecovery" });

    const entryReadFails = createFakeClient();
    entryReadFails.enqueue({ data: RECOVERY_ROWS, error: null, count: null });
    entryReadFails.enqueue({
      data: null,
      error: { message: "boom", code: "XX000" },
      count: null,
    });
    await expect(
      new SupabaseBatchesRepository(entryReadFails.client).listForRecovery("VAL_a81d92c1"),
    ).rejects.toMatchObject({ operation: "validation_batches.listForRecovery" });
  });

  it("refuses an unreadable creation instant rather than handing the rule a broken string", async () => {
    const fake = createFakeClient();
    fake.enqueue({
      data: [{ id: "batch_01", validator_id: "VAL_a81d92c1", created_at: "not-a-timestamp" }],
      error: null,
      count: null,
    });
    fake.enqueue({ data: [], error: null, count: null });

    await expect(
      new SupabaseBatchesRepository(fake.client).listForRecovery("VAL_a81d92c1"),
    ).rejects.toMatchObject({ operation: "validation_batches.listForRecovery" });
  });
});

describe("coverage counting", () => {
  it("asks the database for an exact count of validator_id, with no row body", async () => {
    const fake = createFakeClient();
    fake.enqueue(countOnly(3));

    const count = await new SupabaseValidationsRepository(fake.client).countForEntry("OD_1");

    expect(count).toBe(3);
    const call = fake.lastCall();
    expect(call.columns).toBe("validator_id");
    expect(call.options).toEqual({ count: "exact", head: true });
    expect(call.filters).toEqual([{ kind: "eq", column: "dataset_entry_id", value: "OD_1" }]);
  });

  it("counts a validator's own completions the same way", async () => {
    const fake = createFakeClient();
    fake.enqueue(countOnly(7));

    const count = await new SupabaseValidationsRepository(fake.client).countForValidator(
      "VAL_a81d92c1",
    );

    expect(count).toBe(7);
    expect(fake.lastCall().filters).toEqual([
      { kind: "eq", column: "validator_id", value: "VAL_a81d92c1" },
    ]);
  });

  it("raises rather than reporting 0 when the server sends no count", async () => {
    const fake = createFakeClient();
    fake.enqueue(countOnly(null));

    await expect(
      new SupabaseValidationsRepository(fake.client).countForEntry("OD_1"),
    ).rejects.toMatchObject({ name: "RepositoryError", operation: "validations.countForEntry" });
  });

  it("refuses a second validation from the same validator for the same entry", async () => {
    const fake = createFakeClient();
    fake.enqueue(
      failure(
        "23505",
        'duplicate key value violates unique constraint "validations_validator_entry_unique"',
      ),
    );

    const error = await catchError(
      new SupabaseValidationsRepository(fake.client).insert({ ...RESPONSE, id: "res_02" }),
    );

    expect((error as RepositoryError).operation).toBe("validations.insert");
  });
});

describe("failures never become an empty result", () => {
  it("maps a PostgREST error envelope to a RepositoryError naming the operation", async () => {
    const fake = createFakeClient();
    fake.enqueue(failure("42501", "permission denied for table dataset_entries"));

    const error = await catchError(new SupabaseDatasetEntriesRepository(fake.client).listActive());

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("dataset_entries.list");
    expect((error as RepositoryError).detail).toBe(
      "PostgREST 42501: permission denied for table dataset_entries",
    );
  });

  it("maps a rejected transport call to a RepositoryError that keeps the original cause", async () => {
    const fake = createFakeClient();
    const cause = new Error("socket hang up");
    fake.enqueue({ throws: cause });

    const error = await catchError(
      new SupabaseValidatorsRepository(fake.client).findById("VAL_a81d92c1"),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("validators.findById");
    expect((error as { cause?: unknown }).cause).toBe(cause);
  });

  it("treats a null row array as a failure rather than as zero rows", async () => {
    const fake = createFakeClient();
    fake.enqueue({ data: null, error: null, count: null });

    const error = await catchError(new SupabaseDatasetEntriesRepository(fake.client).listActive());

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).operation).toBe("dataset_entries.list");
  });

  it("names the operation a coverage count failed under, so the caller knows which query it was", async () => {
    const fake = createFakeClient();
    fake.enqueue({ throws: new Error("ETIMEDOUT") });

    await expect(
      new SupabaseValidationsRepository(fake.client).countForEntry("OD_1"),
    ).rejects.toMatchObject({ operation: "validations.countForEntry" });
  });

  it("reports an update failure rather than a silently recorded activity timestamp", async () => {
    const fake = createFakeClient();
    fake.enqueue(failure("23505", "no such row"));

    await expect(
      new SupabaseValidatorsRepository(fake.client).touchLastActive("VAL_a81d92c1", ISO_UTC),
    ).rejects.toMatchObject({ operation: "validators.touchLastActive" });
  });
});

describe("the query shape these implementations depend on", () => {
  it("never asks for `*` or for an implicit column list", async () => {
    const fake = createFakeClient();
    const repository = new SupabaseDatasetEntriesRepository(fake.client);

    fake.enqueue(rows([ENTRY_ROW], 1));
    await repository.listActive();
    fake.enqueue({ data: ENTRY_ROW, error: null, count: null });
    await repository.findById("OD_1");
    fake.enqueue(rows([ENTRY_ROW], 1));
    await repository.listByIds(["OD_1"]);

    expect(fake.calls.length).toBeGreaterThan(0);
    for (const call of fake.calls) {
      if (call.method !== "select") continue;
      expect(typeof call.columns).toBe("string");
      expect(call.columns).not.toBe("*");
      expect((call.columns ?? "").split(",")).toContain("source_payload");
    }
  });

  it("rejects a stored timestamp it cannot read, rather than passing a broken string through", async () => {
    const fake = createFakeClient();
    fake.enqueue({
      data: { ...ENTRY_ROW, created_at: "not a timestamp" },
      error: null,
      count: null,
    });

    const error = await catchError(
      new SupabaseDatasetEntriesRepository(fake.client).findById("OD_1"),
    );

    expect(isRepositoryError(error)).toBe(true);
    expect((error as RepositoryError).detail).toContain("created_at");
  });
});

describe("the operation name each method reports", () => {
  const maps = {
    datasetEntries: DATASET_ENTRIES_OPERATIONS,
    validators: VALIDATORS_OPERATIONS,
    validations: VALIDATIONS_OPERATIONS,
    batches: BATCHES_OPERATIONS,
    entryReservations: ENTRY_RESERVATIONS_OPERATIONS,
  };

  it("pins every place the union and the method name disagree", () => {
    expect(maps.validators.create).toBe("validators.insert");
    expect(maps.datasetEntries.listActive).toBe("dataset_entries.list");
    expect(maps.batches.create).toBe("validation_batches.insert");
    expect(maps.batches.findById).toBe("validation_batches.findById");
    expect(maps.entryReservations.claimReservations).toBe("entry_reservations.claim");
    expect(maps.entryReservations.releaseReservation).toBe("entry_reservations.release");
  });

  it("gives every method of one interface its own operation name", () => {
    for (const [name, map] of Object.entries(maps)) {
      const values = Object.values(map);
      expect(new Set(values).size, `${name} reuses an operation name`).toBe(values.length);
    }
  });

  it("uses only names from the RepositoryOperation union", () => {
    const declared: RepositoryOperation[] = [
      "dataset_entries.list",
      "dataset_entries.listAll",
      "dataset_entries.findById",
      "dataset_entries.listByIds",
      "validators.insert",
      "validators.findById",
      "validators.listByIds",
      "validators.listAllIds",
      "validators.touchLastActive",
      "validators.acceptConsent",
      "validations.insert",
      "validations.submitResponse",
      "validations.findById",
      "validations.findByEntry",
      "validations.listForEntries",
      "validations.listAllValidatorIds",
      "validations.listEntryIdsForValidator",
      "validations.countForEntry",
      "validations.countForValidator",
      "validation_batches.insert",
      "validation_batches.findById",
      "validation_batches.listForRecovery",
      "validation_batches.allocate",
      "entry_reservations.claim",
      "entry_reservations.release",
    ];
    const used = Object.values(maps).flatMap((map) => Object.values(map));

    expect(used.every((name) => declared.includes(name))).toBe(true);
    expect([...used].sort()).toEqual([...declared].sort());
  });
});

describe("the privileged boundary of this directory", () => {
  const directory = fileURLToPath(new URL("../../src/lib/repositories/supabase/", import.meta.url));

  const WITHOUT_SERVER_ONLY = ["rpc.ts"];

  const filesInDirectory = () => readdirSync(directory).filter((name) => name.endsWith(".ts"));

  it('declares `import "server-only"` as the very first import of every module EXCEPT a named one', () => {
    const files = filesInDirectory();

    expect(files.length).toBeGreaterThan(0);
    for (const file of files.filter((name) => !WITHOUT_SERVER_ONLY.includes(name))) {
      const source = readFileSync(`${directory}${file}`, "utf8");
      const firstImport = /^\s*import\s+["'][^"']+["'];?/m.exec(source)?.[0];
      expect(firstImport, `${file} must import "server-only" first`).toBe('import "server-only";');
    }
  });

  it("exempts only files that genuinely LACK the marker, so the list cannot rot into a permission", () => {
    for (const file of WITHOUT_SERVER_ONLY) {
      const source = readFileSync(`${directory}${file}`, "utf8");
      expect(source, `${file} is exempted but does import "server-only"`).not.toContain(
        'from "server-only"',
      );
      expect(source, `${file} is exempted but does declare the marker`).not.toMatch(
        /^\s*import\s+["']server-only["'];?/m,
      );
      expect(filesInDirectory(), `${file} is exempted but does not exist`).toContain(file);
    }
  });

  it("names every marker-less module in the directory, so a NEW one fails instead of passing quietly", () => {
    const unmarked = filesInDirectory().filter((file) => {
      const source = readFileSync(`${directory}${file}`, "utf8");
      return !/^\s*import\s+["']server-only["'];?/m.test(source);
    });

    expect(unmarked.sort()).toEqual([...WITHOUT_SERVER_ONLY].sort());
  });

  it("resolves ids and profiles through the domain schemas, not through loose casts", () => {
    const entryId: DatasetEntryId = ENTRY.id;
    expect(entryId).toBe("OD_1");
    expect(ENTRY.category).toBe("origin_destination");
    expect(PROFILE.totalValidations).toBe(3);
  });
});
