import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { SupabaseBatchesRepository } from "@/lib/repositories/supabase/batches";
import type { SupabaseClientLike } from "@/lib/repositories/supabase/client";
import { applyMigrationsUntil } from "./support/migrations";
import { createTestDatabase, closeTestDatabase, query, type TestDatabase } from "./support/pglite";

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
  await applyMigrationsUntil(db, "20261024120000_fast_allocation_indexes_and_hash_order.sql");
}, 120000);
afterAll(async () => {
  await closeTestDatabase(db);
});

describe("allocation against the deployed v3-only schema", () => {
  it("serves five stored placements when the later optimization migrations are absent", async () => {
    const owner = "VAL_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    await query(
      db,
      `insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at) values($1,'fluent','2026-10-22-v2',now())`,
      [owner],
    );
    await query(
      db,
      `insert into dataset_entries(id,category,instruction,source_payload) select 'D_'||n,'destination_only','Fixture sentence.','{}' from generate_series(1,5) n`,
    );
    const client: SupabaseClientLike = {
      from() {
        throw new Error("allocate must use the atomic RPC");
      },
      async rpc(name, args) {
        if (!/^allocate_validation_batch_v[0-9]+$/.test(name))
          throw new Error("Unexpected function");
        try {
          const rows = await query(db, `select * from public.${name}($1,$2,$3,$4,$5)`, [
            args.p_validator_id,
            args.p_batch_id,
            args.p_batch_size,
            args.p_ttl_seconds,
            args.p_created_at,
          ]);
          return { data: rows, error: null };
        } catch (error) {
          const failure = error as { code: string; message: string };
          return { data: null, error: { code: failure.code, message: failure.message } };
        }
      },
    };
    const placements = await new SupabaseBatchesRepository(client).allocate({
      validatorId: owner,
      batchId: "BAT_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      size: 5,
      ttlSeconds: 1800,
      createdAt: new Date().toISOString(),
    });
    expect(placements).toHaveLength(5);
    expect(placements.map((p) => p.entryId).sort()).toEqual(["D_1", "D_2", "D_3", "D_4", "D_5"]);
    expect(placements.map((p) => p.position)).toEqual([1, 2, 3, 4, 5]);
    expect(await query(db, `select count(*)::int n from batch_entries`)).toEqual([{ n: 5 }]);
    expect(
      await query(
        db,
        `select count(*)::int n from entry_reservations where validator_id=$1 and expires_at>now()`,
        [owner],
      ),
    ).toEqual([{ n: 5 }]);
  });
});
