import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { isCorrectionRequired } from "@/lib/domain/validation-response";

import { applyMigrations } from "./support/migrations";
import {
  applySql,
  closeTestDatabase,
  createTestDatabase,
  query,
  truncateAll,
  type TestDatabase,
} from "./support/pglite";

const VALIDATOR = "VAL_0000beef";
const OTHER_VALIDATOR = "VAL_0000feed";
const BATCH = "batch_01";
const OTHER_BATCH = "batch_02";
const CORRECTED_INSTRUCTION = "Ibaba ti centro day ti jeep.";

const COUNT_FOR_VALIDATOR =
  "select count(*)::int as count from public.validations where validator_id = $1";

const COUNT_EXCLUDING_CANNOT_EVALUATE = `${COUNT_FOR_VALIDATOR} and evaluation <> 'cannot_evaluate'`;

interface CountRow {
  count: number;
}

describe("the lifetime figure counts every recorded answer, not only the confident ones", () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
    await applyMigrations(db);
  });

  afterAll(async () => {
    await closeTestDatabase(db);
  });

  beforeEach(async () => {
    await truncateAll(db);
    await seed(db);
  });

  it("counts a 'cannot confidently evaluate' response as an entry answered", async () => {
    await record(db, "res_01", VALIDATOR, "OD_0001", "correct_natural");
    await recordCannotEvaluate(db, "res_02", VALIDATOR, "OD_0002");
    expect(await countFor(db, VALIDATOR)).toEqual({ count: 2 });
    expect(await countExcludingCannotEvaluate(db, VALIDATOR)).toEqual({ count: 1 });
  });

  it("keeps the figure rising across batches, and never counts another validator's answers", async () => {
    await record(db, "res_01", VALIDATOR, "OD_0001", "correct_natural", BATCH);
    await record(db, "res_02", VALIDATOR, "OD_0002", "incorrect", BATCH);
    await recordCannotEvaluate(db, "res_03", VALIDATOR, "OD_0003", OTHER_BATCH);
    await record(db, "res_04", OTHER_VALIDATOR, "OD_0001", "correct_natural", BATCH);
    expect(await countFor(db, VALIDATOR)).toEqual({ count: 3 });
    expect(await countFor(db, OTHER_VALIDATOR)).toEqual({ count: 1 });
  });

  it("reports 0 for a validator who has recorded nothing, rather than failing", async () => {
    await record(db, "res_01", OTHER_VALIDATOR, "OD_0001", "correct_natural", BATCH);

    const rows = await query<CountRow>(db, COUNT_FOR_VALIDATOR, [VALIDATOR]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.count).toBe(0);
  });

  it("refuses a SECOND response from the same validator for the same entry, so the count cannot be inflated", async () => {
    await record(db, "res_01", VALIDATOR, "OD_0001", "correct_natural", BATCH);

    await expect(
      recordCannotEvaluate(db, "res_02", VALIDATOR, "OD_0001", OTHER_BATCH),
    ).rejects.toThrow(/validations_validator_entry_unique/);

    expect(await countFor(db, VALIDATOR)).toEqual({ count: 1 });
  });
});

describe("the fixture the lifetime figure is measured against", () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase();
    await applyMigrations(db);
  });

  afterAll(async () => {
    await closeTestDatabase(db);
  });

  beforeEach(async () => {
    await truncateAll(db);
    await seed(db);
  });

  it("has enough validators, entries and batches for every case above", async () => {
    const [validators, entries, batches] = await Promise.all([
      query<{ n: number }>(db, "select count(*)::int as n from public.validators"),
      query<{ n: number }>(db, "select count(*)::int as n from public.dataset_entries"),
      query<{ n: number }>(db, "select count(*)::int as n from public.validation_batches"),
    ]);
    expect(validators[0]?.n).toBe(2);
    expect(entries[0]?.n).toBe(3);
    expect(batches[0]?.n).toBe(2);
  });

  it("stores exactly one 'cannot_evaluate' row from the helper the case above uses", async () => {
    await recordCannotEvaluate(db, "res_01", VALIDATOR, "OD_0002");
    const rows = await query<{ evaluation: string }>(
      db,
      `select evaluation
         from public.validations where id = $1`,
      ["res_01"],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.evaluation).toBe("cannot_evaluate");
  });
});

async function countFor(db: TestDatabase, validatorId: string): Promise<CountRow> {
  const rows = await query<CountRow>(db, COUNT_FOR_VALIDATOR, [validatorId]);
  expect(rows).toHaveLength(1);
  return rows[0] as CountRow;
}

async function countExcludingCannotEvaluate(
  db: TestDatabase,
  validatorId: string,
): Promise<CountRow> {
  const rows = await query<CountRow>(db, COUNT_EXCLUDING_CANNOT_EVALUATE, [validatorId]);
  expect(rows).toHaveLength(1);
  return rows[0] as CountRow;
}

async function record(
  db: TestDatabase,
  id: string,
  validatorId: string,
  entryId: string,
  evaluation: "correct_natural" | "incorrect",
  batchId = BATCH,
): Promise<void> {
  const correction = isCorrectionRequired(evaluation) ? CORRECTED_INSTRUCTION : null;
  await applySql(
    db,
    `insert into public.validations
       (id, validator_id, dataset_entry_id, batch_id, evaluation, corrected_instruction)
     values ('${id}', '${validatorId}', '${entryId}', '${batchId}', '${evaluation}',
             ${correction === null ? "null" : `'${correction}'`})`,
    `validation ${id}`,
  );
}

async function recordCannotEvaluate(
  db: TestDatabase,
  id: string,
  validatorId: string,
  entryId: string,
  batchId = BATCH,
): Promise<void> {
  await applySql(
    db,
    `insert into public.validations
       (id, validator_id, dataset_entry_id, batch_id, evaluation)
     values ('${id}', '${validatorId}', '${entryId}', '${batchId}', 'cannot_evaluate')`,
    `cannot-evaluate validation ${id}`,
  );
}

async function seed(database: TestDatabase): Promise<void> {
  await applySql(
    database,
    `insert into public.validators (id) values ('${VALIDATOR}'), ('${OTHER_VALIDATOR}');
     -- \`created_at\` is supplied because migration \`20261001120000\` makes it \`not null\` with no
     -- default. These rows exist AFTER that migration, so they are dated the way the application dates
     -- a batch rather than by a database default.
     insert into public.validation_batches (id, validator_id, created_at)
       values ('${BATCH}', '${VALIDATOR}', '2026-09-30T12:00:00.000Z'),
              ('${OTHER_BATCH}', '${VALIDATOR}', '2026-09-30T12:30:00.000Z');
     insert into public.dataset_entries (id, category, instruction, source_payload)
       values ('OD_0001', 'origin_destination', 'Iti Baguio Athletic Bowl ti ayanko ita.', '{"id":"OD_0001"}'::jsonb),
              ('OD_0002', 'origin_destination', 'Ibaba ti centro.', '{"id":"OD_0002"}'::jsonb),
              ('OD_0003', 'origin_destination', 'Iti Baguio ti duman.', '{"id":"OD_0003"}'::jsonb);`,
    "seed",
  );
}
