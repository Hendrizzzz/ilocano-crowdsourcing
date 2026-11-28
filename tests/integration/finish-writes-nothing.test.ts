import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import HomePage from "@/app/page";
import { FINISH_HREF } from "@/app/validate/[batchId]/finished-batch";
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

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
}));

vi.mock("next/headers", () => ({ cookies: () => Promise.resolve(new Map()) }));

const RESEARCH_TABLES = [
  "batch_entries",
  "dataset_entries",
  "validation_batches",
  "validation_sessions",
  "validations",
  "validators",
] as const;

type ResearchTable = (typeof RESEARCH_TABLES)[number];

type TableSnapshot = Record<ResearchTable, string[]>;

const VALIDATOR = "VAL_0000beef";
const BATCH = "VAL_0000beef-2026-10-01T09:00:00.000Z";
const CORRECTED_INSTRUCTION = "Ibaba ti centro day ti jeep.";

describe("choosing to finish leaves every recorded response exactly as recorded", () => {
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

  it("changes no row in any research table when the finish path's destination is served", async () => {
    const before = await snapshotAllTables(db);
    const html = renderToStaticMarkup(await HomePage());
    expect(html).toContain("<h1");
    expect(html).toContain("Rate 5 Ilocano sentences");
    expect(html).toContain("Agree and start");
    expect(FINISH_HREF).toBe("/");

    const after = await snapshotAllTables(db);
    expect(after).toEqual(before);
    for (const table of RESEARCH_TABLES) {
      expect(after[table].length, `row count of ${table}`).toBe(before[table].length);
    }
    expect(before.validations).toHaveLength(3);
    expect(before.validation_batches).toHaveLength(1);
    expect(before.batch_entries).toHaveLength(3);
    expect(before.validators).toHaveLength(1);
    expect(before.validation_sessions).toHaveLength(0);
  });

  it("CAN FIRE: one real append and one real in-place change are both detected, and named", async () => {
    const before = await snapshotAllTables(db);
    await record(db, "res_04", "OD_0004", "correct_natural");

    const afterAppend = await snapshotAllTables(db);
    expect(changedTables(before, afterAppend)).toEqual(["validations"]);
    expect(afterAppend.validations).toHaveLength(before.validations.length + 1);
    await applySql(
      db,
      `update public.validators set total_validations = total_validations + 1 where id = '${VALIDATOR}'`,
      "a participation counter write",
    );

    const afterChange = await snapshotAllTables(db);

    expect(changedTables(afterAppend, afterChange)).toEqual(["validators"]);
    expect(afterChange.validators).toHaveLength(afterAppend.validators.length);
    expect(afterChange.validators).not.toEqual(afterAppend.validators);
  });

  it("records the three response shapes the fixture is built from, so the snapshot covers them", async () => {
    const rows = await query<{
      id: string;
      evaluation: string;
      corrected: string;
    }>(
      db,
      `select id,
              evaluation,
              coalesce(corrected_instruction, '<ABSENT>') as corrected
         from public.validations order by id`,
    );
    expect(rows).toEqual([
      {
        id: "res_01",
        evaluation: "correct_natural",
        corrected: "<ABSENT>",
      },
      {
        id: "res_02",
        evaluation: "incorrect",
        corrected: CORRECTED_INSTRUCTION,
      },
      {
        id: "res_03",
        evaluation: "cannot_evaluate",
        corrected: "<ABSENT>",
      },
    ]);
  });
});

function changedTables(before: TableSnapshot, after: TableSnapshot): ResearchTable[] {
  return RESEARCH_TABLES.filter((table) => {
    const left = before[table];
    const right = after[table];
    return JSON.stringify(left) !== JSON.stringify(right);
  });
}

async function snapshotAllTables(db: TestDatabase): Promise<TableSnapshot> {
  const entries = await Promise.all(
    RESEARCH_TABLES.map(
      async (table) =>
        [
          table,
          await query<{ row: string }>(
            db,
            `select to_jsonb(t)::text as row from public.${table} t`,
          ),
        ] as const,
    ),
  );

  return Object.fromEntries(
    entries.map(([table, rows]) => [table, rows.map((row) => row.row).sort()]),
  ) as TableSnapshot;
}

async function seed(database: TestDatabase): Promise<void> {
  await applySql(
    database,
    `insert into public.validators (id, ilocano_proficiency)
       values ('${VALIDATOR}', 'conversational');
     insert into public.validation_batches (id, validator_id, created_at)
      values ('${BATCH}', '${VALIDATOR}', '2026-09-30T12:00:00.000Z');
     insert into public.dataset_entries (id, category, instruction, source_payload)
       values ('OD_0001', 'origin_destination', 'Iti Baguio Athletic Bowl ti ayanko ita.', '{"id":"OD_0001"}'::jsonb),
              ('OD_0002', 'origin_destination', 'Ibaba ti centro.', '{"id":"OD_0002"}'::jsonb),
              ('OD_0003', 'origin_destination', 'Iti Baguio ti duman.', '{"id":"OD_0003"}'::jsonb),
              ('OD_0004', 'origin_destination', 'Iti ti ayan ti Idi.', '{"id":"OD_0004"}'::jsonb);
     insert into public.batch_entries (batch_id, dataset_entry_id, position)
       values ('${BATCH}', 'OD_0001', 1), ('${BATCH}', 'OD_0002', 2), ('${BATCH}', 'OD_0003', 3);`,
    "seed",
  );
  await record(database, "res_01", "OD_0001", "correct_natural");
  await record(database, "res_02", "OD_0002", "incorrect");
  await recordCannotEvaluate(database, "res_03", "OD_0003");
}

async function record(
  db: TestDatabase,
  id: string,
  entryId: string,
  evaluation: "correct_natural" | "incorrect",
): Promise<void> {
  const correction = isCorrectionRequired(evaluation) ? CORRECTED_INSTRUCTION : null;
  await applySql(
    db,
    `insert into public.validations
       (id, validator_id, dataset_entry_id, batch_id, evaluation, corrected_instruction)
     values ('${id}', '${VALIDATOR}', '${entryId}', '${BATCH}', '${evaluation}',
             ${correction === null ? "null" : `'${correction}'`})`,
    `validation ${id}`,
  );
}

async function recordCannotEvaluate(db: TestDatabase, id: string, entryId: string): Promise<void> {
  await applySql(
    db,
    `insert into public.validations
       (id, validator_id, dataset_entry_id, batch_id, evaluation)
     values ('${id}', '${VALIDATOR}', '${entryId}', '${BATCH}', 'cannot_evaluate')`,
    `cannot-evaluate validation ${id}`,
  );
}
