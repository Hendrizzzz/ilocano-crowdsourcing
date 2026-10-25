import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { renderDocuments } from "@/lib/export/documents";
import { datasetEntrySchema } from "@/schemas/dataset";
import { applyMigrations } from "./support/migrations";
import {
  createTestDatabase,
  closeTestDatabase,
  query,
  truncateAll,
  type TestDatabase,
} from "./support/pglite";
let db: TestDatabase;
const owner = "VAL_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const batch = "BAT_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const script = () => readFileSync("supabase/scripts/reset-validation-progress.sql", "utf8");
beforeAll(async () => {
  db = await createTestDatabase();
  await applyMigrations(db);
}, 120000);
afterAll(async () => {
  await closeTestDatabase(db);
});
beforeEach(async () => {
  await truncateAll(db);
  await query(
    db,
    `insert into dataset_entries(id,category,instruction,source_payload,source_entry_id,category_name) select 'D_'||n,'destination_only','Original sentence '||n,jsonb_build_object('id','D_'||n),n,'Destination Only' from generate_series(1,10) n`,
  );
  await query(
    db,
    `insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at,total_validations) values($1,'fluent','2026-10-22-v2',now(),1)`,
    [owner],
  );
  await query(db, `select start_validation_batch_v2($1,$2,5,1800,now())`, [owner, batch]);
  await query(
    db,
    `insert into validations(id,validator_id,dataset_entry_id,batch_id,evaluation,english_translation,filipino_translation) select 'R1',$1,dataset_entry_id,$2,'correct_natural','English','Filipino' from batch_entries where batch_id=$2 and position=1`,
    [owner, batch],
  );
  await query(db, `insert into validation_sessions(id,validator_id) values('session',$1)`, [owner]);
  await db.exec(
    `insert into public_rate_buckets values('fixture',1,now()+interval '1 hour'); insert into researcher_signin_attempts values('fixture',now(),1,now()); insert into operational_events(signal,window_start) values('allocation_failed',now()); insert into operational_alerts(rule,window_start,event_count,threshold) values('allocation_failed',now(),1,1)`,
  );
  await db.exec(`insert into operational_events(signal,window_start) values('researcher_signin_failed',now());
    insert into operational_alerts(rule,window_start,event_count,threshold) values('researcher_signin_failed',now(),1,1)`);
});
async function reset() {
  await db.exec(`set sadino.reset_validation_progress='CONFIRM_RESET_VALIDATION_PROGRESS'`);
  await db.exec(script());
}
it("refuses accidental execution and leaves saved work intact", async () => {
  await expect(db.exec(script())).rejects.toThrow(/CONFIRM_RESET_VALIDATION_PROGRESS/);
  await db.exec("rollback");
  expect(await query(db, `select count(*)::int n from validations`)).toEqual([{ n: 1 }]);
});
it("clears all progression and leases, preserves dataset rows, and permits a fresh five-entry batch and save", async () => {
  const before = await query(db, `select to_jsonb(e) row from dataset_entries e order by id`);
  const securityBefore = await query(db, `select * from researcher_signin_attempts`);
  const securityEvents = await query(
    db,
    `select * from operational_events where signal='researcher_signin_failed'`,
  );
  const securityAlerts = await query(
    db,
    `select * from operational_alerts where rule='researcher_signin_failed'`,
  );
  await reset();
  expect(await query(db, `select * from researcher_signin_attempts`)).toEqual(securityBefore);
  for (const table of [
    "validators",
    "validation_sessions",
    "validation_batches",
    "batch_entries",
    "validations",
    "entry_reservations",
    "public_rate_buckets",
  ])
    expect(await query(db, `select count(*)::int n from public.${table}`)).toEqual([{ n: 0 }]);
  expect(await query(db, `select * from operational_events`)).toEqual(securityEvents);
  expect(await query(db, `select * from operational_alerts`)).toEqual(securityAlerts);
  expect(await query(db, `select to_jsonb(e) row from dataset_entries e order by id`)).toEqual(
    before,
  );
  const stored = await query<Record<string, unknown>>(
    db,
    `select * from dataset_entries_normalized order by id`,
  );
  const entries = stored.map((row) =>
    datasetEntrySchema.parse({
      id: row.id,
      category: row.category,
      sourceEntryId: row.source_entry_id,
      categoryName: row.category_name,
      instruction: row.instruction,
      origin: row.origin,
      destination: row.destination,
      transitMode: row.transit_mode,
      isActive: row.is_active,
      createdAt: new Date(row.created_at as string).toISOString(),
    }),
  );
  const docs = renderDocuments([], entries);
  expect(docs.result).toEqual({ entries: 10, responses: 0, qualifying: 0, validated: 0 });
  const summary = JSON.parse(docs.summaryJson);
  expect(summary.by_entry).toHaveLength(10);
  expect(
    summary.by_entry.every(
      (entry: { coverage_complete: boolean }) => entry.coverage_complete === false,
    ),
  ).toBe(true);
  expect(
    JSON.parse(docs.validationsJson).categories.flatMap(
      (category: { responses: unknown[] }) => category.responses,
    ),
  ).toEqual([]);
  await query(
    db,
    `insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at) values($1,'fluent','2026-10-22-v2',now())`,
    [owner],
  );
  const rows = await query<{ result: { entry: { id: string }; total: number } }>(
    db,
    `select start_validation_batch_v2($1,$2,5,1800,now()) result`,
    [owner, batch],
  );
  expect(rows[0].result.total).toBe(5);
  const response = await query(
    db,
    `select status from submit_validation_response_v4('fresh',$1,$2,'correct_natural',null,null,null,now(),$3,$4,$5)`,
    [batch, rows[0].result.entry.id, owner, "a".repeat(64), "b".repeat(64)],
  );
  expect(response).toEqual([{ status: "recorded" }]);
});
it("is repeatable and does not cascade into a newly added dependent table", async () => {
  await reset();
  await reset();
  await query(db, `insert into validators(id) values($1)`, [owner]);
  await db.exec(`create table public.reset_safety_fixture(id text references validators(id));`);
  await query(db, `insert into reset_safety_fixture values($1)`, [owner]);
  await expect(reset()).rejects.toThrow(/cannot truncate/);
  await db.exec("rollback");
  expect(await query(db, `select count(*)::int n from validators`)).toEqual([{ n: 1 }]);
  await db.exec("drop table public.reset_safety_fixture");
});
