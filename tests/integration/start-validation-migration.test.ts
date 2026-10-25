import { afterAll, beforeAll, expect, it } from "vitest";
import { applyMigrations } from "./support/migrations";
import { asRole, createTestDatabase, closeTestDatabase, type TestDatabase } from "./support/pglite";
// October 25 replaces the historical no-start-RPC assertion with real privilege tests.
let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
  await applyMigrations(db);
}, 120000);
afterAll(async () => {
  await closeTestDatabase(db);
});
it("exposes readiness to the server role", async () => {
  const result = await asRole(db, { role: "service_role" }, (tx) =>
    tx.query<{ contract: string }>("select allocation_readiness_v1() contract"),
  );
  expect(result.rows).toEqual([{ contract: "sadino-start-v1-allocation-v6" }]);
});
it.each(["anon", "authenticated"] as const)(
  "does not expose allocation or readiness to %s",
  async (role) => {
    await expect(
      asRole(db, { role }, (tx) => tx.query("select allocation_readiness_v1()")),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asRole(db, { role }, (tx) => tx.query("select renew_validation_batch_v1('a','b',1800)")),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asRole(db, { role }, (tx) =>
        tx.query("select * from allocate_validation_batch_v6('a','b',5,1800,now())"),
      ),
    ).rejects.toThrow(/permission denied/);
  },
);
