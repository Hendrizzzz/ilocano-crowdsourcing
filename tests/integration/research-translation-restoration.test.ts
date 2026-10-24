import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CONSENT_NOTICE_VERSION } from "@/lib/validators/consent";
import { applyMigrations, applyMigrationsUntil, applyMigrationByName } from "./support/migrations";
import {
  asRole,
  createTestDatabase,
  closeTestDatabase,
  query,
  truncateAll,
  type TestDatabase,
} from "./support/pglite";

const MIGRATION = "20261022110000_restore_optional_research_translations.sql";
let db: TestDatabase;
async function seed(target = db, version: string = CONSENT_NOTICE_VERSION) {
  await query(
    target,
    `insert into public.validators(id,ilocano_proficiency,consent_version,consent_accepted_at) values ('VAL_a','fluent',$1,'2026-10-21T00:00:00Z')`,
    [version],
  );
  await query(
    target,
    `insert into public.dataset_entries(id,category,instruction,source_payload) values ('D_1','destination_only','Immutable Ilocano.','{}')`,
  );
  await query(
    target,
    `insert into public.validation_batches(id,validator_id,created_at) values ('B_1','VAL_a',now())`,
  );
  await query(
    target,
    `insert into public.batch_entries(batch_id,dataset_entry_id,position) values ('B_1','D_1',1)`,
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
});

describe("precise research translation restoration", () => {
  it("preserves existing research, identities, and consent receipts without inventing translations", async () => {
    const legacy = await createTestDatabase();
    try {
      await applyMigrationsUntil(legacy, MIGRATION);
      await seed(legacy, "2026-10-21-v1");
      await query(
        legacy,
        `insert into public.validations(id,validator_id,dataset_entry_id,batch_id,evaluation,corrected_instruction) values ('R_1','VAL_a','D_1','B_1','incorrect','Corrected Ilocano.')`,
      );
      const tables = [
        "validators",
        "dataset_entries",
        "validation_batches",
        "batch_entries",
        "validations",
      ];
      const before = await Promise.all(
        tables.map((table) => query(legacy, `select to_jsonb(t) row from public.${table} t`)),
      );
      await applyMigrationByName(legacy, MIGRATION);
      for (const [index, table] of tables.entries()) {
        const rowSql =
          table === "validations"
            ? "to_jsonb(t) - 'english_translation' - 'filipino_translation'"
            : "to_jsonb(t)";
        expect(await query(legacy, `select ${rowSql} row from public.${table} t`)).toEqual(
          before[index],
        );
      }
      expect(
        await query(
          legacy,
          `select english_translation,filipino_translation from public.validations`,
        ),
      ).toEqual([{ english_translation: null, filipino_translation: null }]);
      expect(
        await query(
          legacy,
          `select proname from pg_proc where proname in ('allocate_validation_batch_v2','submit_validation_response_v2','record_attempt_consent_v1')`,
        ),
      ).toEqual([]);
    } finally {
      await closeTestDatabase(legacy);
    }
  }, 120000);

  it("requires renewed explicit consent and preserves the first current-version acceptance time", async () => {
    await seed(db, "2026-10-21-v1");
    await expect(
      query(db, `select * from public.allocate_validation_batch_v5('VAL_a','B_new',5,300,now())`),
    ).rejects.toThrow("consent_required");
    expect(
      await query(
        db,
        `select status,refusal_reason from public.submit_validation_response_v3('R_1','B_1','D_1','correct_natural',null,'English',null,now())`,
      ),
    ).toEqual([{ status: "refused", refusal_reason: "consent_required" }]);
    await expect(
      query(db, `select public.record_attempt_consent_v2('VAL_a','2026-10-21-v1',now())`),
    ).rejects.toThrow("consent_required");
    await query(db, `select public.record_attempt_consent_v2('VAL_a',$1,'2026-10-22T01:00:00Z')`, [
      CONSENT_NOTICE_VERSION,
    ]);
    await query(db, `select public.record_attempt_consent_v2('VAL_a',$1,'2026-10-22T02:00:00Z')`, [
      CONSENT_NOTICE_VERSION,
    ]);
    const [profile] = await query<{ consent_version: string; accepted: string }>(
      db,
      `select consent_version,consent_accepted_at::text accepted from public.validators`,
    );
    expect(profile!.consent_version).toBe(CONSENT_NOTICE_VERSION);
    expect(profile!.accepted).toContain("01:00:00");
    expect(
      await query(
        db,
        `select status from public.submit_validation_response_v3('R_1','B_1','D_1','correct_natural',null,'English',null,now())`,
      ),
    ).toEqual([{ status: "recorded" }]);
  });

  it.each([null, "English research sentence."])(
    "round-trips optional English (%s) and Filipino without changing the original",
    async (english) => {
      await seed();
      await query(
        db,
        `select * from public.submit_validation_response_v3('R_1','B_1','D_1','incorrect','Corrected Ilocano.',$1,'Salin sa Filipino.',now())`,
        [english],
      );
      expect(
        await query(
          db,
          `select corrected_instruction,english_translation,filipino_translation from public.validations`,
        ),
      ).toEqual([
        {
          corrected_instruction: "Corrected Ilocano.",
          english_translation: english,
          filipino_translation: "Salin sa Filipino.",
        },
      ]);
      expect(await query(db, `select instruction from public.dataset_entries`)).toEqual([
        { instruction: "Immutable Ilocano." },
      ]);
    },
  );

  it("rejects blank translations using the same whitespace set as JavaScript trim", async () => {
    await seed();
    for (const column of ["english_translation", "filipino_translation"]) {
      for (const blank of ["", " \t\n", "\u00a0", "\u2003", "\ufeff", "\u202f"]) {
        await expect(
          query(
            db,
            `insert into public.validations(id,validator_id,dataset_entry_id,batch_id,evaluation,${column}) values ('R_1','VAL_a','D_1','B_1','correct_natural',$1)`,
            [blank],
          ),
        ).rejects.toThrow(/check constraint/);
      }
      await expect(
        query(
          db,
          `insert into public.validations(id,validator_id,dataset_entry_id,batch_id,evaluation,${column}) values ('R_1','VAL_a','D_1','B_1','cannot_evaluate','Translation')`,
        ),
      ).rejects.toThrow(/check constraint/);
    }
    expect(await query(db, `select id from public.validations`)).toEqual([]);
  });

  it("keeps all new RPCs privileged and public research reads denied", async () => {
    await seed();
    const calls = [
      `select public.record_attempt_consent_v2('VAL_a','${CONSENT_NOTICE_VERSION}',now())`,
      `select * from public.allocate_validation_batch_v5('VAL_a','B_new',5,300,now())`,
      `select * from public.submit_validation_response_v3('R_1','B_1','D_1','correct_natural',null,null,null,now())`,
    ];
    for (const role of ["anon", "authenticated"] as const) {
      for (const sql of calls)
        await expect(asRole(db, { role }, (tx) => tx.query(sql))).rejects.toThrow(
          /permission denied/,
        );
      expect(
        await asRole(db, { role }, (tx) => tx.query(`select * from public.validations`)),
      ).toMatchObject({ rows: [] });
    }
    expect(await asRole(db, { role: "service_role" }, (tx) => tx.query(calls[2]!))).toMatchObject({
      rows: [{ status: "recorded" }],
    });
  });
});
