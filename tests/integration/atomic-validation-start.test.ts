import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { isEntryComplete, type CoverageResponseShape } from "@/lib/domain/validation-response";
import { SupabaseValidationStartRepository } from "@/lib/repositories/supabase/validation-start";
import type { SupabaseClientLike } from "@/lib/repositories/supabase/client";
import { applyMigrations } from "./support/migrations";
import {
  createTestDatabase,
  closeTestDatabase,
  query,
  truncateAll,
  asRole,
  type TestDatabase,
} from "./support/pglite";

let db: TestDatabase;
const a = "VAL_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const b = "VAL_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const batch = "BAT_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
async function start(owner = a, id = batch) {
  const rows = await query<{ result: Record<string, unknown> }>(
    db,
    `select public.start_validation_batch_v1($1,$2,5,1800,now()) result`,
    [owner, id],
  );
  return rows[0].result;
}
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
    `insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at) select x,'fluent','2026-10-22-v2',now() from unnest($1::text[]) x`,
    [[a, b]],
  );
  await query(
    db,
    `insert into dataset_entries(id,category,instruction,source_payload) select 'D_'||n,'destination_only','Fixture sentence','{}' from generate_series(1,10) n`,
  );
});
it("starts five stored entries and retries resume exactly that batch", async () => {
  const first = await start();
  expect(first).toMatchObject({
    status: "started",
    batchId: batch,
    total: 5,
    position: 1,
    completedCount: 0,
  });
  expect(await start(a, "BAT_cccccccccccccccccccccccccccccccc")).toMatchObject({
    ...first,
    status: "resumed",
  });
  expect(await query(db, `select count(*)::int n from validation_batches`)).toEqual([{ n: 1 }]);
  expect(
    await query(db, `select count(*)::int n from entry_reservations where expires_at>now()`),
  ).toEqual([{ n: 5 }]);
});
it("never recovers expired work now held by another attempt", async () => {
  await start();
  await query(db, `update entry_reservations set validator_id=$1 where validator_id=$2`, [b, a]);
  expect(
    await query(db, `select renew_validation_batch_v1($1,$2,1800) renewed`, [a, batch]),
  ).toEqual([{ renewed: false }]);
  const next = await start(a, "BAT_cccccccccccccccccccccccccccccccc");
  expect(next).toMatchObject({ status: "started", total: 5 });
  expect(
    await query(
      db,
      `select count(*)::int n from batch_entries x join batch_entries y on x.dataset_entry_id=y.dataset_entry_id where x.batch_id=$1 and y.batch_id=$2`,
      [batch, next.batchId],
    ),
  ).toEqual([{ n: 0 }]);
});
it("rolls back partial recovery renewals and resumes after a saved answer", async () => {
  const first = await start();
  const entry = first.entry as { id: string };
  await query(
    db,
    `insert into validations(id,validator_id,dataset_entry_id,batch_id,evaluation) values('saved',$1,$2,$3,'cannot_evaluate')`,
    [a, entry.id, batch],
  );
  expect(await start()).toMatchObject({
    status: "resumed",
    position: 2,
    completedCount: 1,
    total: 5,
  });
  await query(
    db,
    `update entry_reservations set expires_at=now()-interval '1 hour' where validator_id=$1`,
    [a],
  );
  await query(
    db,
    `select * from claim_entry_reservations($1,array(select dataset_entry_id from batch_entries where batch_id=$2 and position=3),1800)`,
    [b, batch],
  );
  expect(await start(a, "BAT_dddddddddddddddddddddddddddddddd")).toMatchObject({
    status: "started",
    total: 5,
  });
  expect(
    await query(
      db,
      `select count(*)::int n from entry_reservations r join batch_entries be on be.dataset_entry_id=r.entry_id where be.batch_id=$1 and r.validator_id=$2 and r.expires_at>now()`,
      [batch, a],
    ),
  ).toEqual([{ n: 0 }]);
});
it("reports contention separately from exhaustion without creating an empty batch", async () => {
  await query(
    db,
    `select * from claim_entry_reservations($1,array(select id from dataset_entries),1800)`,
    [b],
  );
  expect(await start()).toEqual({ status: "busy" });
  await query(db, `update dataset_entries set is_active=false`);
  expect(await start()).toEqual({ status: "exhausted" });
  expect(await query(db, `select count(*)::int n from validation_batches`)).toEqual([{ n: 0 }]);
});
it("preserves ordered transit pairs in the first-entry projection", async () => {
  await query(db, `delete from dataset_entries`);
  await query(
    db,
    `insert into dataset_entries(id,category,instruction,transit_modes,source_payload) values('DTM_1','double_transit_mode','Fixture',array['walking','jeepney'],'{}')`,
  );
  expect(await start()).toMatchObject({
    entry: { id: "DTM_1", transitMode: ["walking", "jeepney"] },
    total: 1,
  });
});
it("matches JS whitespace and pooled completion including F and 0", async () => {
  await query(
    db,
    `insert into validation_batches(id,validator_id,created_at) values('B1',$1,now())`,
    [b],
  );
  await query(
    db,
    `insert into validations(id,validator_id,dataset_entry_id,batch_id,evaluation,corrected_instruction,english_translation,filipino_translation) values
    ('R1',$1,'D_1','B1','incorrect','F','0','F')`,
    [b],
  );
  const eligible = await query<{ entry_id: string }>(
    db,
    `select * from allocation_eligible_entries_v1($1)`,
    [a],
  );
  expect(eligible.map((x) => x.entry_id)).not.toContain("D_1");
  expect(
    await query(
      db,
      `select public.allocation_nonblank_v1(E' \\t' || chr(8195)) whitespace, public.allocation_nonblank_v1('F') f,public.allocation_nonblank_v1('0') zero`,
    ),
  ).toEqual([{ whitespace: false, f: true, zero: true }]);
});
it("enforces screening, consent and API role privileges", async () => {
  await query(
    db,
    `update validators set consent_version=null,consent_accepted_at=null where id=$1`,
    [a],
  );
  expect(await start()).toEqual({ status: "failed", reason: "consent_required" });
  await query(db, `update validators set ilocano_proficiency=null where id=$1`, [a]);
  expect(await start()).toEqual({ status: "failed", reason: "screening_required" });
  await expect(
    asRole(db, { role: "anon" }, (tx) =>
      tx.query(`select start_validation_batch_v1($1,$2,5,1800,now())`, [b, batch]),
    ),
  ).rejects.toThrow(/permission denied/);
});

it("inlines the immutable whitespace predicate instead of invoking a SQL function per response", async () => {
  const rows = await query<Record<string, unknown>>(
    db,
    `explain(verbose,format json) select public.allocation_nonblank_v1(instruction) from dataset_entries limit 1`,
  );
  const plan = JSON.stringify(rows);
  expect(plan).toContain("btrim");
  expect(plan).not.toContain("allocation_nonblank_v1");
});

it("uses the production repository with one RPC and no follow-up table reads", async () => {
  let calls = 0;
  const client: SupabaseClientLike = {
    from() {
      throw new Error("Unexpected readback");
    },
    async rpc(name, args) {
      expect(name).toBe("start_validation_batch_v1");
      calls++;
      const rows = await query<{ result: unknown }>(
        db,
        `select start_validation_batch_v1($1,$2,$3,$4,$5) result`,
        [
          args.p_validator_id,
          args.p_batch_id,
          args.p_batch_size,
          args.p_ttl_seconds,
          args.p_created_at,
        ],
      );
      return { data: rows[0].result, error: null };
    },
  };
  const result = await new SupabaseValidationStartRepository(client).start({
    validatorId: a,
    batchId: batch,
    size: 5,
    ttlSeconds: 1800,
    createdAt: new Date().toISOString(),
  });
  expect(result).toMatchObject({
    status: "started",
    total: 5,
    entry: { instruction: "Fixture sentence" },
  });
  expect(calls).toBe(1);
});

it("matches domain completion for all 13 response shapes and pooled language coverage", async () => {
  const cells: CoverageResponseShape[] = [{ evaluation: "cannot_evaluate" }];
  for (const evaluation of ["correct_natural", "correct_unnatural", "incorrect"] as const) {
    for (const languages of [
      [],
      ["englishTranslation"],
      ["filipinoTranslation"],
      ["englishTranslation", "filipinoTranslation"],
    ]) {
      cells.push({
        evaluation,
        ...(evaluation === "correct_natural" ? {} : { correctedInstruction: "F" }),
        ...(languages.includes("englishTranslation") ? { englishTranslation: "0" } : {}),
        ...(languages.includes("filipinoTranslation") ? { filipinoTranslation: "F" } : {}),
      });
    }
  }
  await query(
    db,
    `insert into validation_batches(id,validator_id,created_at) values('B1',$1,now())`,
    [b],
  );
  for (let i = 0; i < cells.length; i++) {
    const entry = "D_" + (i + 11),
      cell = cells[i];
    await query(
      db,
      `insert into dataset_entries(id,category,instruction,source_payload) values($1,'destination_only','Fixture','{}')`,
      [entry],
    );
    await query(
      db,
      `insert into validations(id,validator_id,dataset_entry_id,batch_id,evaluation,corrected_instruction,english_translation,filipino_translation) values($1,$2,$3,'B1',$4,$5,$6,$7)`,
      [
        "R" + i,
        b,
        entry,
        cell.evaluation,
        cell.correctedInstruction ?? null,
        cell.englishTranslation ?? null,
        cell.filipinoTranslation ?? null,
      ],
    );
    const rows = await query(
      db,
      `select * from allocation_eligible_entries_v1($1) where entry_id=$2`,
      [a, entry],
    );
    expect(rows.length === 0).toBe(isEntryComplete([cell]));
  }
  const c = "VAL_cccccccccccccccccccccccccccccccc";
  await query(db, `insert into validators(id) values($1);`, [c]);
  await query(
    db,
    `insert into validation_batches(id,validator_id,created_at) values('B2',$1,now())`,
    [c],
  );
  await query(
    db,
    `insert into validations(id,validator_id,dataset_entry_id,batch_id,evaluation,english_translation) values('pool1',$1,'D_1','B1','correct_natural','English')`,
    [b],
  );
  await query(
    db,
    `insert into validations(id,validator_id,dataset_entry_id,batch_id,evaluation,filipino_translation) values('pool2',$1,'D_1','B2','correct_natural','Filipino')`,
    [c],
  );
  expect(
    await query(db, `select * from allocation_eligible_entries_v1($1) where entry_id='D_1'`, [a]),
  ).toEqual([]);
});
