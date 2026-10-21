import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyMigrations, applyMigrationsUntil, applyMigrationByName } from "./support/migrations";
import {
  applySql,
  asRole,
  createTestDatabase,
  closeTestDatabase,
  query,
  truncateAll,
  type TestDatabase,
} from "./support/pglite";
import { CONSENT_NOTICE_VERSION } from "@/lib/validators/consent";
import { validationResponseInputSchema } from "@/schemas/validation";
const MIGRATION = "20261021120000_consent_and_judgment_only.sql";
const VERSION = CONSENT_NOTICE_VERSION;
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
});
async function seed(receipt: boolean = true): Promise<void> {
  await query(
    db,
    `insert into public.validators(id,ilocano_proficiency,consent_version,consent_accepted_at) values ('VAL_a','fluent',$1,$2)`,
    [receipt ? VERSION : null, receipt ? "2026-10-21T00:00:00Z" : null],
  );
  await applySql(
    db,
    `insert into public.dataset_entries(id,category,instruction,source_payload) values ('D_1','destination_only','Iti Baguio.', '{"id":1}');
 insert into public.validation_batches(id,validator_id,created_at) values ('B_1','VAL_a','2026-10-21T00:00:00Z');
 insert into public.batch_entries(batch_id,dataset_entry_id,position) values ('B_1','D_1',1);`,
    "seed",
  );
}
async function consent(
  version: string = VERSION,
  at: string | null = "2026-10-21T01:00:00Z",
  id = "VAL_a",
): Promise<string> {
  const rows = await query<{ result: string }>(
    db,
    `select public.record_attempt_consent_v1($1,$2,$3) as result`,
    [id, version, at],
  );
  return rows[0]!.result;
}
async function submit(): Promise<{ status: string; refusal_reason: string | null }[]> {
  return query(
    db,
    `select * from public.submit_validation_response_v2('R_1','B_1','D_1','correct_natural',null,now())`,
  );
}
describe("current judgment-only database schema", () => {
  it("has exactly judgment response columns and anonymous profile receipt columns", async () => {
    const columns = await query<{ column_name: string }>(
      db,
      `select column_name from information_schema.columns where table_schema='public' and table_name='validations' order by column_name`,
    );
    expect(columns.map((x) => x.column_name)).toEqual([
      "batch_id",
      "corrected_instruction",
      "created_at",
      "dataset_entry_id",
      "evaluation",
      "id",
      "updated_at",
      "validator_id",
    ]);
    const profiles = await query<{ column_name: string }>(
      db,
      `select column_name from information_schema.columns where table_schema='public' and table_name='validators' order by column_name`,
    );
    expect(profiles.map((x) => x.column_name)).toEqual([
      "consent_accepted_at",
      "consent_version",
      "created_at",
      "id",
      "ilocano_proficiency",
      "last_active_at",
      "total_validations",
    ]);
  });
  it("checks every evaluation/correction cell independently of TypeScript", async () => {
    await seed();
    for (const evaluation of [
      "correct_natural",
      "correct_unnatural",
      "incorrect",
      "cannot_evaluate",
    ] as const)
      for (const correction of [
        null,
        "",
        "  ",
        "\t\n",
        "\u00a0",
        "\u2003",
        "\ufeff",
        "Nalinteg.",
      ]) {
        const accepted =
          evaluation === "incorrect" || evaluation === "correct_unnatural"
            ? correction === "Nalinteg."
            : correction === null;
        const attempt = () =>
          query(
            db,
            `insert into public.validations(id,validator_id,dataset_entry_id,batch_id,evaluation,corrected_instruction) values ('R_1','VAL_a','D_1','B_1',$1,$2)`,
            [evaluation, correction],
          );
        expect(
          validationResponseInputSchema.safeParse({ evaluation, correctedInstruction: correction })
            .success,
        ).toBe(accepted);
        if (accepted) {
          await attempt();
          await query(db, `delete from public.validations`);
        } else await expect(attempt()).rejects.toThrow(/validations_(correction|corrected)/);
      }
  });
  it("requires a complete nonblank consent pair without fabricating legacy receipts", async () => {
    await seed(false);
    for (const [version, at] of [
      [VERSION, null],
      [null, "2026-10-21T00:00:00Z"],
      [" ", "2026-10-21T00:00:00Z"],
    ])
      await expect(
        query(
          db,
          `update public.validators set consent_version=$1,consent_accepted_at=$2 where id='VAL_a'`,
          [version, at],
        ),
      ).rejects.toThrow(/validators_consent_receipt_pair/);
  });
});
describe("database consent gates", () => {
  for (const version of [null, "previous-notice"])
    it(`refuses allocation and direct submit for ${version}`, async () => {
      await seed(false);
      if (version !== null)
        await query(
          db,
          `update public.validators set consent_version=$1,consent_accepted_at=now()`,
          [version],
        );
      await expect(
        query(db, `select * from public.allocate_validation_batch_v2('VAL_a','B_new',5,300,now())`),
      ).rejects.toThrow("consent_required");
      expect((await submit())[0]).toMatchObject({
        status: "refused",
        refusal_reason: "consent_required",
      });
      expect(
        (await query<{ n: number }>(db, `select count(*)::int n from public.validations`))[0]!.n,
      ).toBe(0);
      expect(
        (
          await query<{ n: number }>(db, `select count(*)::int n from public.validation_batches`)
        )[0]!.n,
      ).toBe(1);
    });
  it("preserves first accepted timestamp, identity and proficiency on duplicate agreement", async () => {
    await seed(false);
    expect(await consent()).toBe("accepted");
    expect(await consent(VERSION, "2026-10-22T00:00:00Z")).toBe("accepted");
    const rows = await query<{ id: string; ilocano_proficiency: string; at: string }>(
      db,
      `select id,ilocano_proficiency,consent_accepted_at::text at from public.validators`,
    );
    expect(rows).toEqual([
      { id: "VAL_a", ilocano_proficiency: "fluent", at: "2026-10-21 01:00:00+00" },
    ]);
    expect((await submit())[0]?.status).toBe("recorded");
  });
  it("refuses stale notice and missing timestamp; distinguishes absent and unscreened", async () => {
    await seed(false);
    await expect(consent("stale")).rejects.toThrow("consent_required");
    await expect(consent(VERSION, null)).rejects.toThrow("consent_required");
    expect(await consent(VERSION, undefined, "VAL_absent")).toBe("absent");
    await query(db, `update public.validators set ilocano_proficiency=null`);
    expect(await consent()).toBe("not_screened");
  });
  it("revokes public function execution and retains deny-public research table access", async () => {
    await seed();
    const calls = [
      `select public.record_attempt_consent_v1('VAL_a','${VERSION}',now())`,
      `select * from public.allocate_validation_batch_v2('VAL_a','B_new',5,300,now())`,
      `select * from public.submit_validation_response_v2('R_1','B_1','D_1','correct_natural',null,now())`,
    ];
    for (const role of ["anon", "authenticated"] as const) {
      for (const sql of calls)
        await expect(asRole(db, { role }, (tx) => tx.query(sql))).rejects.toThrow(
          /permission denied/,
        );
      expect(
        await asRole(db, { role }, (tx) => tx.query(`select * from public.validators`)),
      ).toMatchObject({ rows: [] });
    }
    expect(
      await asRole(db, { role: "service_role" }, (tx) =>
        tx.query<{ result: string }>(
          `select public.record_attempt_consent_v1('VAL_a','${VERSION}',now()) as result`,
        ),
      ),
    ).toMatchObject({ rows: [{ result: "accepted" }] });
  });
});
it("retires populated translations while preserving all nontranslation research values", async () => {
  const legacy = await createTestDatabase();
  try {
    await applyMigrationsUntil(legacy, MIGRATION);
    await applySql(
      legacy,
      `insert into public.validators(id,ilocano_proficiency) values ('VAL_old','native');
   insert into public.dataset_entries(id,category,instruction,source_payload) values ('D_1','destination_only','Immutable Ilocano.', '{"id":1}');
   insert into public.validation_batches(id,validator_id,created_at) values ('B_old','VAL_old','2026-10-01T00:00:00Z');
   insert into public.batch_entries(batch_id,dataset_entry_id,position) values ('B_old','D_1',1);
   insert into public.validations(id,validator_id,dataset_entry_id,batch_id,evaluation,corrected_instruction,english_translation,filipino_translation) values ('R_old','VAL_old','D_1','B_old','incorrect','Corrected Ilocano.','English research text.','Filipino research text.');`,
      "legacy seed",
    );
    const responseSql = `select id,validator_id,dataset_entry_id,batch_id,evaluation,corrected_instruction,created_at,updated_at from public.validations`;
    const responseBefore = await query(legacy, responseSql);
    const entryBefore = await query(legacy, `select * from public.dataset_entries`);
    const attemptBefore = await query(
      legacy,
      `select id,ilocano_proficiency,created_at,last_active_at,total_validations from public.validators`,
    );
    await applyMigrationByName(legacy, MIGRATION);
    expect(await query(legacy, responseSql)).toEqual(responseBefore);
    expect(await query(legacy, `select * from public.dataset_entries`)).toEqual(entryBefore);
    expect(
      await query(
        legacy,
        `select id,ilocano_proficiency,created_at,last_active_at,total_validations from public.validators`,
      ),
    ).toEqual(attemptBefore);
    expect(
      await query(legacy, `select consent_version,consent_accepted_at from public.validators`),
    ).toEqual([{ consent_version: null, consent_accepted_at: null }]);
    const old = await query<{ n: number }>(
      legacy,
      `select count(*)::int n from pg_proc where proname in ('allocate_validation_batch_v1','submit_validation_response_v1')`,
    );
    expect(old[0]!.n).toBe(0);
  } finally {
    await closeTestDatabase(legacy);
  }
}, 120000);

it("refuses retirement of a pre-existing malformed correction without partial schema loss", async () => {
  const legacy = await createTestDatabase();
  try {
    await applyMigrationsUntil(legacy, MIGRATION);
    await applySql(
      legacy,
      `insert into public.validators(id) values ('VAL_old');
   insert into public.dataset_entries(id,category,instruction,source_payload) values ('D_1','destination_only','Immutable.', '{"id":1}');
   insert into public.validation_batches(id,validator_id,created_at) values ('B_old','VAL_old',now());
   insert into public.validations(id,validator_id,dataset_entry_id,batch_id,evaluation,corrected_instruction) values ('R_old','VAL_old','D_1','B_old','incorrect',chr(9));`,
      "legacy malformed seed",
    );
    await expect(applyMigrationByName(legacy, MIGRATION)).rejects.toThrow(
      /pre-existing blank correction/,
    );
    expect(
      await query(
        legacy,
        `select column_name from information_schema.columns where table_schema='public' and table_name='validators' and column_name like 'consent_%'`,
      ),
    ).toEqual([]);
    expect(await query(legacy, `select corrected_instruction from public.validations`)).toEqual([
      { corrected_instruction: "\t" },
    ]);
    const columns = await query<{ column_name: string }>(
      legacy,
      `select column_name from information_schema.columns where table_schema='public' and table_name='validations' and column_name in ('english_translation','filipino_translation') order by column_name`,
    );
    expect(columns.map((row) => row.column_name)).toEqual([
      "english_translation",
      "filipino_translation",
    ]);
  } finally {
    await closeTestDatabase(legacy);
  }
}, 120000);
