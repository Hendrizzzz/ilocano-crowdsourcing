import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { applyMigrations } from "./support/migrations";
import {
  asRole,
  createTestDatabase,
  closeTestDatabase,
  query,
  truncateAll,
  type TestDatabase,
} from "./support/pglite";
const owner = "VAL_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
let db: TestDatabase;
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
    `insert into dataset_entries(id,category,instruction,transit_mode,transit_modes,source_entry_id,category_name,source_payload) values
 ('D_1','destination_only','Original one',null,null,1,'Destination Only','{}'),
 ('DT_1','destination_transit_mode','Original two','walking',null,1,'Destination + Transit Mode','{}'),
 ('DTM_1','double_transit_mode','Original three',null,array['walking','jeepney'],1,'Double Transit Mode','{}')`,
  );
  await query(
    db,
    `insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at) values($1,'fluent','2026-10-22-v2',now())`,
    [owner],
  );
});
it("normalizes legacy null, singleton, aliases and duplicates while preserving order", async () => {
  expect(
    await query(
      db,
      `select normalize_transit_modes_v1(null) absent,normalize_transit_modes_v1(array['walking']) single,normalize_transit_modes_v1(array['jeepney','walking','walk','jeepney']) multiple`,
    ),
  ).toEqual([{ absent: [], single: ["walk"], multiple: ["jeepney", "walk"] }]);
  await expect(query(db, `select normalize_transit_modes_v1(array['bus'])`)).rejects.toThrow(
    /unknown transit mode/,
  );
});
it("exposes arrays through a private view without rewriting the base dataset", async () => {
  const before = await query(db, `select to_jsonb(e) row from dataset_entries e order by id`);
  expect(
    await asRole(db, { role: "service_role" }, (tx) =>
      tx.query(`select id,transit_mode from dataset_entries_normalized order by id`),
    ),
  ).toMatchObject({
    rows: [
      { id: "DTM_1", transit_mode: ["walk", "jeepney"] },
      { id: "DT_1", transit_mode: ["walk"] },
      { id: "D_1", transit_mode: [] },
    ],
  });
  expect(await query(db, `select to_jsonb(e) row from dataset_entries e order by id`)).toEqual(
    before,
  );
  await expect(
    asRole(db, { role: "anon" }, (tx) => tx.query(`select id from dataset_entries_normalized`)),
  ).rejects.toThrow(/permission denied/);
});
it("imports normalized arrays idempotently through the versioned function", async () => {
  const args = [
    "DT_2",
    "destination_transit_mode",
    2,
    "Destination + Transit Mode",
    "Same instruction",
    null,
    "Place",
    ["walk", "walk"],
    {},
    true,
  ];
  const sql = `select dataset_entries_import_v4($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) result`;
  expect(await query(db, sql, args)).toEqual([{ result: "inserted" }]);
  expect(await query(db, sql, args)).toEqual([{ result: "updated" }]);
  expect(
    await query(db, `select transit_mode from dataset_entries_normalized where id='DT_2'`),
  ).toEqual([{ transit_mode: ["walk"] }]);
  expect(await query(db, `select transit_mode from dataset_entries where id='DT_2'`)).toEqual([
    { transit_mode: "walking" },
  ]);
  await expect(
    query(
      db,
      sql,
      args.map((x, i) => (i === 4 ? "Changed instruction" : x)),
    ),
  ).rejects.toThrow(/instruction_diverged/);
});
it("returns canonical first-entry arrays without removing the old RPC", async () => {
  await query(db, `update dataset_entries set is_active=false where id<>'DTM_1'`);
  const result = await query<{ result: unknown }>(
    db,
    `select start_validation_batch_v2($1,'BAT_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',5,1800,now()) result`,
    [owner],
  );
  expect(result[0].result).toMatchObject({
    status: "started",
    entry: { transitMode: ["walk", "jeepney"] },
  });
  expect(
    await query(db, `select allocation_readiness_v1() legacy,allocation_readiness_v2() current`),
  ).toEqual([
    { legacy: "sadino-start-v1-allocation-v6", current: "sadino-start-v2-transit-arrays-v1" },
  ]);
});
it("denies the new privileged RPCs to browser roles", async () => {
  for (const role of ["anon", "authenticated"] as const) {
    await expect(
      asRole(db, { role }, (tx) => tx.query(`select allocation_readiness_v2()`)),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asRole(db, { role }, (tx) =>
        tx.query(
          `select start_validation_batch_v2($1,'BAT_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',5,1800,now())`,
          [owner],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  }
});
it("blocks readiness when an accidental grant exposes the normalized view", async () => {
  await db.exec(`grant select on dataset_entries_normalized to anon`);
  try {
    await expect(query(db, `select allocation_readiness_v2()`)).rejects.toThrow(
      /permissions are not ready/,
    );
  } finally {
    await db.exec(`revoke all on dataset_entries_normalized from anon`);
  }
});
