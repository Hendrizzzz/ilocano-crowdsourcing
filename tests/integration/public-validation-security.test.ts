import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MAX_EXPORT_WORK_BYTES } from "@/lib/security/limits";
import { applyMigrations, applyMigrationsUntil, applyMigrationByName } from "./support/migrations";
import {
  asRole,
  createTestDatabase,
  closeTestDatabase,
  query,
  truncateAll,
  type TestDatabase,
} from "./support/pglite";

const MIGRATION = "20261022160000_public_validation_security.sql";
const ORIGIN = "a".repeat(64);
const ACTOR = "b".repeat(64);
let db: TestDatabase;
async function seed(target = db) {
  await query(
    target,
    `insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at) values ('VAL_000000000000000000000000000000aa','fluent','2026-10-22-v2',now())`,
  );
  await query(
    target,
    `insert into dataset_entries(id,category,instruction,source_payload) values ('D_1','destination_only','Immutable Ilocano.','{}')`,
  );
  await query(
    target,
    `insert into validation_batches(id,validator_id,created_at) values ('B_1','VAL_000000000000000000000000000000aa',now())`,
  );
  await query(
    target,
    `insert into batch_entries(batch_id,dataset_entry_id,position) values ('B_1','D_1',1)`,
  );
}
async function consume(action = "beacon", origin = ORIGIN, actor: string | null = ACTOR) {
  const [row] = await asRole(db, { role: "service_role" }, (tx) =>
    tx
      .query<{ allowed: boolean }>(`select public.consume_public_rate_limit_v1($1,$2,$3) allowed`, [
        action,
        origin,
        actor,
      ])
      .then((r) => r.rows),
  );
  return row!.allowed;
}
async function submit(
  owner: string | null = "VAL_000000000000000000000000000000aa",
  correction: string | null = null,
  english: string | null = "English.",
  filipino: string | null = "Filipino.",
) {
  return asRole(db, { role: "service_role" }, (tx) =>
    tx
      .query(
        `select * from public.submit_validation_response_v4('R_1','B_1','D_1',$1,$2,$3,$4,now(),$5,$6,$7)`,
        [
          correction === null ? "correct_natural" : "incorrect",
          correction,
          english,
          filipino,
          owner,
          ORIGIN,
          ACTOR,
        ],
      )
      .then((r) => r.rows),
  );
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
  await query(db, `insert into public_security_maintenance values(true,now())`);
});

describe("public validation security over real PostgreSQL", () => {
  it("allows a full study with pooled judgment, English and Filipino responses", async () => {
    await query(
      db,
      `insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at) select 'VAL_'||lpad(n::text,32,'0'),'fluent','2026-10-22-v2',now() from generate_series(1,3) n`,
    );
    await query(
      db,
      `insert into dataset_entries(id,category,instruction,source_payload)
      select prefix||'_'||n,'destination_only',repeat('Navigation sentence. ',6),'{}'::jsonb
      from (values ('D'),('DT'),('OD'),('ODT'),('CPE'),('DTM')) p(prefix) cross join generate_series(1,800) n`,
    );
    await query(
      db,
      `insert into validation_batches(id,validator_id,created_at) select 'B_'||n,'VAL_'||lpad(n::text,32,'0'),now() from generate_series(1,3) n`,
    );
    await query(
      db,
      `insert into validations(id,validator_id,dataset_entry_id,batch_id,evaluation,english_translation,filipino_translation)
      select 'R_'||e.id||'_'||n,'VAL_'||lpad(n::text,32,'0'),e.id,'B_'||n,'correct_natural',
      case when n=2 then repeat('English translation. ',6) else null end,
      case when n=3 then repeat('Filipino translation. ',6) else null end
      from dataset_entries e cross join generate_series(1,3) n`,
    );
    expect(
      await query(db, `select research_export_within_budget_v1($1) allowed`, [
        MAX_EXPORT_WORK_BYTES,
      ]),
    ).toEqual([{ allowed: true }]);
    expect(await query(db, `select research_export_within_budget_v1(134217728) allowed`)).toEqual([
      { allowed: false },
    ]);
    expect(await query(db, `select count(*)::int n from validations`)).toEqual([{ n: 14400 }]);
  });
  it("refuses a short identity extracted from a historical batch URL even with current consent", async () => {
    await seed();
    await query(
      db,
      `insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at) values ('VAL_deadbeef','fluent','2026-10-22-v2',now())`,
    );
    await query(
      db,
      `insert into validation_batches(id,validator_id,created_at) values ('VAL_deadbeef-legacy','VAL_deadbeef',now())`,
    );
    await query(
      db,
      `insert into batch_entries(batch_id,dataset_entry_id,position) values ('VAL_deadbeef-legacy','D_1',1)`,
    );
    expect(
      await query(
        db,
        `select status,refusal_reason from submit_validation_response_v4('R_legacy','VAL_deadbeef-legacy','D_1','correct_natural',null,null,null,now(),'VAL_deadbeef',$1,$2)`,
        [ORIGIN, ACTOR],
      ),
    ).toEqual([{ status: "refused", refusal_reason: "unknown_batch" }]);
    expect(await query(db, `select id from validations`)).toEqual([]);
  });
  it("refuses missing or wrong ownership proof without storing a response", async () => {
    await seed();
    for (const owner of [null, "VAL_other"])
      expect(await submit(owner)).toEqual([
        {
          status: "refused",
          response_id: null,
          reservation_released: false,
          refusal_reason: "unknown_batch",
        },
      ]);
    expect(await query(db, `select id from validations`)).toEqual([]);
  });
  it("preserves the exact research content, pooled completion and idempotent acknowledgment", async () => {
    await seed();
    expect(
      (
        await submit(
          "VAL_000000000000000000000000000000aa",
          "Corrected Ilocano.",
          "English.",
          "Filipino.",
        )
      )[0],
    ).toMatchObject({ status: "recorded", response_id: "R_1" });
    expect((await submit())[0]).toMatchObject({ status: "already_recorded", response_id: "R_1" });
    expect(
      await query(
        db,
        `select corrected_instruction,english_translation,filipino_translation from validations`,
      ),
    ).toEqual([
      {
        corrected_instruction: "Corrected Ilocano.",
        english_translation: "English.",
        filipino_translation: "Filipino.",
      },
    ]);
    expect(await query(db, `select instruction from dataset_entries`)).toEqual([
      { instruction: "Immutable Ilocano." },
    ]);
    expect(await query(db, `select count(*)::int n from validations`)).toEqual([{ n: 1 }]);
  });
  it("preserves explicit consent refusal and the skip translation choice", async () => {
    await seed();
    await query(db, `update validators set consent_version='old'`);
    expect((await submit())[0]).toMatchObject({
      status: "refused",
      refusal_reason: "consent_required",
    });
    await query(db, `update validators set consent_version='2026-10-22-v2'`);
    expect(
      (await submit("VAL_000000000000000000000000000000aa", null, null, null))[0],
    ).toMatchObject({ status: "recorded" });
    expect(
      await query(db, `select english_translation,filipino_translation from validations`),
    ).toEqual([{ english_translation: null, filipino_translation: null }]);
  });
  it.each(["corrected_instruction", "english_translation", "filipino_translation"])(
    "bounds new %s without truncating accepted content",
    async (column) => {
      await seed();
      const corrected = column === "corrected_instruction";
      const insert = `insert into validations(id,validator_id,dataset_entry_id,batch_id,evaluation,${column}) values ('R_1','VAL_000000000000000000000000000000aa','D_1','B_1','${corrected ? "incorrect" : "correct_natural"}',$1)`;
      await expect(query(db, insert, ["x".repeat(8193)])).rejects.toThrow(
        "validations_research_text_size",
      );
      await query(db, insert, ["x".repeat(8192)]);
      expect(await query(db, `select char_length(${column}) n from validations`)).toEqual([
        { n: 8192 },
      ]);
    },
  );
  it("preserves existing oversized rows when the forward migration is applied", async () => {
    const legacy = await createTestDatabase();
    try {
      await applyMigrationsUntil(legacy, MIGRATION);
      await seed(legacy);
      await query(
        legacy,
        `insert into validations(id,validator_id,dataset_entry_id,batch_id,evaluation,english_translation) values ('R_1','VAL_000000000000000000000000000000aa','D_1','B_1','correct_natural',$1)`,
        ["x".repeat(20000)],
      );
      const before = await query(legacy, `select to_jsonb(v) row from validations v`);
      await applyMigrationByName(legacy, MIGRATION);
      expect(await query(legacy, `select to_jsonb(v) row from validations v`)).toEqual(before);
    } finally {
      await closeTestDatabase(legacy);
    }
  }, 120000);
  it("shares both quotas across calls and never consumes the other scope on refusal", async () => {
    for (let n = 0; n < 10; n++) expect(await consume()).toBe(true);
    expect(await consume()).toBe(false);
    expect(
      await query(db, `select hit_count from public_rate_buckets order by bucket_key`),
    ).toEqual([{ hit_count: 10 }, { hit_count: 10 }]);
    expect(await consume("beacon", ORIGIN, "c".repeat(64))).toBe(true);
    await query(
      db,
      `update public_rate_buckets set hit_count=120 where bucket_key like '%:origin:%'`,
    );
    expect(await consume("beacon", ORIGIN, "d".repeat(64))).toBe(false);
    expect(
      await query(
        db,
        `select bucket_key from public_rate_buckets where bucket_key like '%:actor:d%'`,
      ),
    ).toEqual([]);
    await query(db, `update public_rate_buckets set expires_at=now()-interval '1 second'`);
    expect(await consume()).toBe(true);
  });
  it("rejects malformed keys and unknown actions without storing raw identifiers", async () => {
    expect(await consume("beacon", "127.0.0.1")).toBe(false);
    expect(await consume("beacon", ORIGIN, "VAL_000000000000000000000000000000aa")).toBe(false);
    expect(await consume("beacon", ORIGIN, null)).toBe(false);
    expect(await consume("anything")).toBe(false);
    expect(await query(db, `select bucket_key from public_rate_buckets`)).toEqual([]);
  });
  it("sweeps expired security metadata once per interval and leaves current metadata intact", async () => {
    await query(
      db,
      `insert into public_rate_buckets values('expired',1,now()-interval '1 day'),('fresh',1,now()+interval '1 day')`,
    );
    expect(await consume()).toBe(true);
    expect(
      await query(
        db,
        `select bucket_key from public_rate_buckets where bucket_key in ('expired','fresh')`,
      ),
    ).toEqual([{ bucket_key: "fresh" }]);
    await query(
      db,
      `insert into public_rate_buckets values('expired-again',1,now()-interval '1 day')`,
    );
    await consume();
    expect(
      await query(
        db,
        `select bucket_key from public_rate_buckets where bucket_key='expired-again'`,
      ),
    ).toHaveLength(1);
  });
  it("checks export work before fetching text, accepting ordinary data and refusing an unsafe budget", async () => {
    await seed();
    await submit();
    expect(await query(db, `select research_export_within_budget_v1(134217728) allowed`)).toEqual([
      { allowed: true },
    ]);
    expect(await query(db, `select research_export_within_budget_v1(1) allowed`)).toEqual([
      { allowed: false },
    ]);
  });
  it.each(["anon", "authenticated"] as const)(
    "denies %s all new RPCs and hides security metadata",
    async (role) => {
      await consume();
      expect(
        await asRole(db, { role }, (tx) =>
          tx.query(`select * from public.public_rate_buckets`).then((r) => r.rows),
        ),
      ).toEqual([]);
      for (const signature of [
        "consume_public_rate_limit_v1(text,text,text)",
        "prune_public_security_state_v1()",
        "submit_validation_response_v4(text,text,text,text,text,text,text,timestamptz,text,text,text)",
        "research_export_within_budget_v1(bigint)",
      ]) {
        expect(
          await query(db, `select has_function_privilege($1,$2,'EXECUTE') allowed`, [
            role,
            signature,
          ]),
        ).toEqual([{ allowed: false }]);
      }
    },
  );
});
