import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { isEntryComplete, type CoverageResponseShape } from "@/lib/domain/validation-response";

import { applyMigrationByName, applyMigrations } from "./support/migrations";
import {
  applySql,
  asRole,
  closeTestDatabase,
  createTestDatabase,
  query,
  truncateAll,
  type TestDatabase,
} from "./support/pglite";

const MIGRATION = "20261021120000_consent_and_judgment_only.sql";
const FN = "public.allocate_validation_batch_v2";

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase();
  await applyMigrations(db);
}, 120_000);

afterAll(async () => {
  await closeTestDatabase(db);
});

beforeEach(async () => {
  await truncateAll(db);
});

async function seedEntries(
  entries: ReadonlyArray<{ id: string; category?: string; transitModes?: string }>,
): Promise<void> {
  if (entries.length === 0) return;
  const values = entries
    .map(
      (entry) =>
        `('${entry.id}', '${entry.category ?? "origin_destination"}', ` +
        `'Instruction for ${entry.id}.', '{"id":"${entry.id}"}'::jsonb, ` +
        `${entry.transitModes === undefined ? "null" : `'${entry.transitModes}'`})`,
    )
    .join(", ");
  await applySql(
    db,
    `insert into public.dataset_entries
       (id, category, instruction, source_payload, transit_modes) values ${values}`,
    "seed entries",
  );
}

async function seedValidator(id: string): Promise<void> {
  await applySql(
    db,
    `insert into public.validators (id, consent_version, consent_accepted_at) values ('${id}', '2026-10-21-v1', '2026-10-21T00:00:00Z')`,
    `validator ${id}`,
  );
}

async function seedBatch(batchId: string, validatorId: string): Promise<void> {
  await applySql(
    db,
    `insert into public.validation_batches (id, validator_id, created_at)
     values ('${batchId}', '${validatorId}', '2026-09-30T00:00:00.000Z')`,
    `batch ${batchId}`,
  );
}

async function assignEntry(batchId: string, entryId: string, position: number): Promise<void> {
  await applySql(
    db,
    `insert into public.batch_entries (batch_id, dataset_entry_id, position)
     values ('${batchId}', '${entryId}', ${position})`,
    `assign ${entryId}`,
  );
}

interface ResponseSeed {
  evaluation: string;
  corrected?: string | null;
  english?: string | null;
  filipino?: string | null;
}

let responseCounter = 0;

async function recordResponse(
  validatorId: string,
  entryId: string,
  seed: ResponseSeed,
  batchId?: string,
): Promise<void> {
  const batch = batchId ?? `B_${validatorId}`;
  await seedBatch(batch, validatorId).catch(() => {});
  const id = `R${(responseCounter += 1)}`;
  const literal = (value: string | null | undefined): string =>
    value === null || value === undefined ? "null" : `'${value}'`;
  await applySql(
    db,
    `insert into public.validations
       (id, validator_id, dataset_entry_id, batch_id, evaluation,
        corrected_instruction)
     values ('${id}', '${validatorId}', '${entryId}', '${batch}',
             '${seed.evaluation}', ${literal(seed.corrected)})`,
    `response ${id}`,
  );
}

async function reserve(entryId: string, validatorId: string, expiresAt: string): Promise<void> {
  await applySql(
    db,
    `insert into public.entry_reservations (entry_id, validator_id, expires_at)
     values ('${entryId}', '${validatorId}', '${expiresAt}')`,
    `reserve ${entryId}`,
  );
}

interface GrantedPlacement {
  entry_id: string;
  entry_position: number;
}

async function allocate(
  validatorId: string,
  batchId: string,
  size = 10,
  ttlSeconds = 300,
): Promise<GrantedPlacement[]> {
  return query<GrantedPlacement>(
    db,
    `select * from ${FN}('${validatorId}', '${batchId}', ${size}, ${ttlSeconds}, '2026-09-30T00:00:00.000Z')`,
  );
}

async function tableCount(table: string): Promise<number> {
  const rows = await query<{ n: string }>(db, `select count(*) as n from ${table}`);
  return Number(rows[0]?.n ?? 0);
}

interface ParityCell {
  evaluation: CoverageResponseShape["evaluation"];
  corrected: string | null;
}
const PARITY_CELLS: readonly ParityCell[] = [
  { evaluation: "correct_natural", corrected: null },
  { evaluation: "correct_unnatural", corrected: "Nalinteg." },
  { evaluation: "incorrect", corrected: "Nalinteg." },
  { evaluation: "cannot_evaluate", corrected: null },
];
function shapeOf(cell: ParityCell): CoverageResponseShape {
  return { evaluation: cell.evaluation, correctedInstruction: cell.corrected };
}
describe("SQL and TypeScript judgment completion parity", () => {
  it("agrees for every storable single-response cell and pair of cells", async () => {
    const corpora = [
      ...PARITY_CELLS.map((cell) => [cell]),
      ...PARITY_CELLS.flatMap((left) => PARITY_CELLS.map((right) => [left, right])),
    ];
    for (const [n, cells] of corpora.entries()) {
      const id = `PAR_${n}`;
      await seedEntries([{ id }]);
      for (const [i, cell] of cells.entries()) {
        const author = `VAL_${n}_${i}`;
        await seedValidator(author);
        await recordResponse(author, id, cell);
      }
      const asker = `VAL_ask_${n}`;
      await seedValidator(asker);
      const granted = await allocate(asker, `B_ask_${n}`);
      expect(
        granted.some((row) => row.entry_id === id),
        JSON.stringify(cells),
      ).toBe(!isEntryComplete(cells.map(shapeOf)));
    }
  });
});

const SIX_CATEGORIES = [
  { id: "D_1", category: "destination_only" },
  { id: "DT_1", category: "destination_transit_mode" },
  { id: "OD_1", category: "origin_destination" },
  { id: "ODT_1", category: "origin_destination_transit_mode" },
  { id: "CPE_1", category: "complex_preference_expressions" },
  { id: "DTM_1", category: "double_transit_mode", transitModes: '{"jeepney","taxi"}' },
];

describe("allocation through the versioned function", () => {
  it("serves a fresh validator up to the requested size with contiguous 1-based positions", async () => {
    const ids = Array.from({ length: 12 }, (_, n) => `F_${n + 1}`);
    await seedEntries(ids.map((id) => ({ id })));
    await seedValidator("VAL_fresh");

    const granted = await allocate("VAL_fresh", "B_fresh", 10);

    expect(granted).toHaveLength(10);
    expect(granted.map((row) => row.entry_position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(granted.map((row) => row.entry_id)).size).toBe(10);
  });

  it("persists the batch row with the caller's identity and instant, and entries in granted order", async () => {
    await seedEntries([{ id: "G_1" }, { id: "G_2" }]);
    await seedValidator("VAL_owner");

    await allocate("VAL_owner", "B_owned", 10);

    const batches = await query<{ id: string; validator_id: string; created_at: string }>(
      db,
      `select id, validator_id, created_at from public.validation_batches`,
    );
    expect(batches).toHaveLength(1);
    expect(batches[0]?.validator_id).toBe("VAL_owner");
    const stored = await query<{ dataset_entry_id: string; position: number }>(
      db,
      `select dataset_entry_id, position from public.batch_entries where batch_id = 'B_owned' order by position`,
    );
    expect(stored.map((row) => row.position)).toEqual([1, 2]);
  });

  it("reserves the granted entries for the requesting attempt with a future expiry", async () => {
    await seedEntries([{ id: "H_1" }]);
    await seedValidator("VAL_holder");

    await allocate("VAL_holder", "B_hold", 10);

    const rows = await query<{ entry_id: string; validator_id: string; expires_at: string }>(
      db,
      `select entry_id, validator_id, expires_at from public.entry_reservations`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.entry_id).toBe("H_1");
    expect(rows[0]?.validator_id).toBe("VAL_holder");
    expect(new Date(rows[0]?.expires_at ?? 0).getTime()).toBeGreaterThan(Date.now());
  });

  it("excludes an entry the validator already answered", async () => {
    await seedEntries([{ id: "A_1" }, { id: "A_2" }]);
    await seedValidator("VAL_answered");
    await recordResponse("VAL_answered", "A_1", { evaluation: "correct_natural" });

    const granted = await allocate("VAL_answered", "B_answered", 10);

    expect(granted.map((row) => row.entry_id)).toEqual(["A_2"]);
  });

  it("excludes an assigned-but-unanswered remainder of the attempt's own batch", async () => {
    await seedEntries([{ id: "R_1" }, { id: "R_2" }]);
    await seedValidator("VAL_mine");
    await seedBatch("B_old", "VAL_mine");
    await assignEntry("B_old", "R_1", 1);

    const granted = await allocate("VAL_mine", "B_new", 10);

    expect(granted.map((row) => row.entry_id)).toEqual(["R_2"]);
  });

  it("excludes nothing for another attempt's batch alone", async () => {
    await seedEntries([{ id: "O_1" }, { id: "O_2" }]);
    await seedValidator("VAL_other");
    await seedValidator("VAL_me");
    await seedBatch("B_other", "VAL_other");
    await assignEntry("B_other", "O_1", 1);

    const granted = await allocate("VAL_me", "B_me", 10);

    expect(granted.map((row) => row.entry_id).sort()).toEqual(["O_1", "O_2"]);
  });

  it("excludes an entry another attempt actively reserves, and re-admits it after expiry", async () => {
    await seedEntries([{ id: "X_1" }, { id: "X_2" }]);
    await seedValidator("VAL_rival");
    await seedValidator("VAL_waiter");
    await reserve("X_1", "VAL_rival", "2099-01-01T00:00:00.000Z");

    const blocked = await allocate("VAL_waiter", "B_blocked", 10);
    expect(blocked.map((row) => row.entry_id)).toEqual(["X_2"]);

    await applySql(
      db,
      `update public.entry_reservations set expires_at = '2000-01-01T00:00:00.000Z' where entry_id = 'X_1'`,
      "expire the lease",
    );
    const admitted = await allocate("VAL_waiter", "B_admitted", 10);
    expect(admitted.map((row) => row.entry_id).sort()).toEqual(["X_1"]);
  });

  it("re-grants the caller's own unexpired reservation instead of treating it as contention", async () => {
    await seedEntries([{ id: "S_1" }]);
    await seedValidator("VAL_self");
    await reserve("S_1", "VAL_self", "2099-01-01T00:00:00.000Z");

    const granted = await allocate("VAL_self", "B_self", 10);

    expect(granted.map((row) => row.entry_id)).toEqual(["S_1"]);
  });

  it("serves a short batch when fewer eligible entries remain than requested", async () => {
    await seedEntries([{ id: "T_1" }, { id: "T_2" }, { id: "T_3" }]);
    await seedValidator("VAL_short");

    const granted = await allocate("VAL_short", "B_short", 10);

    expect(granted).toHaveLength(3);
    expect(granted.map((row) => row.entry_position)).toEqual([1, 2, 3]);
  });

  it("reports exhaustion with no batch row and no new reservations when nothing is eligible", async () => {
    await seedEntries([{ id: "Z_1" }]);
    await seedValidator("VAL_full");
    await recordResponse("VAL_full", "Z_1", {
      evaluation: "incorrect",
      corrected: "Iti Baguio ti papanan.",
    });

    const granted = await allocate("VAL_full", "B_empty", 10);

    expect(granted).toEqual([]);
    const batches = await query<{ id: string }>(db, `select id from public.validation_batches`);
    expect(batches.map((row) => row.id)).toEqual(["B_VAL_full"]);
    expect(await tableCount("public.batch_entries")).toBe(0);
    expect(await tableCount("public.entry_reservations")).toBe(0);
  });

  it("draws from all six categories in one shared pool, including Double Transit Mode", async () => {
    await seedEntries(SIX_CATEGORIES);
    await seedValidator("VAL_pool");

    const granted = await allocate("VAL_pool", "B_pool", 10);

    expect(granted.map((row) => row.entry_id).sort()).toEqual(
      ["CPE_1", "D_1", "DTM_1", "DT_1", "ODT_1", "OD_1"].sort(),
    );
  });

  it("rolls everything back when the batch id collides, leaving the first grant intact", async () => {
    await seedEntries([{ id: "K_1" }, { id: "K_2" }, { id: "K_3" }, { id: "K_4" }]);
    await seedValidator("VAL_double");

    const first = await allocate("VAL_double", "B_same", 2);
    expect(first).toHaveLength(2);
    await expect(allocate("VAL_double", "B_same", 2)).rejects.toThrow();

    expect(await tableCount("public.validation_batches")).toBe(1);
    expect(await tableCount("public.batch_entries")).toBe(2);
    expect(await tableCount("public.entry_reservations")).toBe(2);
  });

  it("refuses a validator that does not exist, persisting nothing", async () => {
    await seedEntries([{ id: "N_1" }]);

    await expect(allocate("VAL_ghost", "B_ghost", 10)).rejects.toThrow();

    expect(await tableCount("public.validation_batches")).toBe(0);
    expect(await tableCount("public.entry_reservations")).toBe(0);
  });
});

describe("randomization across calls", () => {
  it("spreads grants across the pool rather than serving a fixed set", async () => {
    const ids = Array.from({ length: 30 }, (_, n) => `W_${n + 1}`);
    await seedEntries(ids.map((id) => ({ id })));

    const covered = new Set<string>();
    for (let n = 0; n < 6; n += 1) {
      const validatorId = `VAL_dist${n}`;
      await seedValidator(validatorId);
      const granted = await allocate(validatorId, `B_dist${n}`, 10);
      expect(granted).toHaveLength(10);
      for (const row of granted) covered.add(row.entry_id);
      await applySql(
        db,
        `update public.entry_reservations set expires_at = now() - interval '1 second'`,
        "expire leases between draws",
      );
    }

    expect(covered.size).toBeGreaterThanOrEqual(15);
  });

  it("orders by randomness in the deployed body, never by entry id", async () => {
    const rows = await query<{ prosrc: string }>(
      db,
      `select p.prosrc as prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'allocate_validation_batch_v2'`,
    );
    const code = (rows[0]?.prosrc ?? "")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .split("\n")
      .map((line) => line.replace(/--.*$/, ""))
      .join("\n")
      .toLowerCase();
    expect(code).toMatch(/order\s+by\s+random\s*\(\s*\)/);
    expect(code).not.toMatch(/order\s+by\s+(e\.id|id|entry_id)/);
  });
});

describe("simultaneous allocations", () => {
  it("grants disjoint sets with no deadlock and no shared entry", async () => {
    const ids = Array.from({ length: 10 }, (_, n) => `C_${n + 1}`);
    await seedEntries(ids.map((id) => ({ id })));
    await seedValidator("VAL_con_a");
    await seedValidator("VAL_con_b");

    const [grantedA, grantedB] = await Promise.all([
      allocate("VAL_con_a", "B_con_a", 10),
      allocate("VAL_con_b", "B_con_b", 10),
    ]);

    const idsA = grantedA.map((row) => row.entry_id);
    const idsB = grantedB.map((row) => row.entry_id);
    const overlap = idsA.filter((id) => idsB.includes(id));
    expect(overlap).toEqual([]);
    expect([...idsA, ...idsB].sort()).toEqual(ids.sort());
  });

  it("a second allocation for the same attempt excludes its own remainders", async () => {
    const ids = Array.from({ length: 12 }, (_, n) => `D_${n + 1}`);
    await seedEntries(ids.map((id) => ({ id })));
    await seedValidator("VAL_repeat");

    const first = await allocate("VAL_repeat", "B_one", 10);
    const second = await allocate("VAL_repeat", "B_two", 10);

    const firstIds = first.map((row) => row.entry_id);
    const secondIds = second.map((row) => row.entry_id);
    expect(secondIds.filter((id) => firstIds.includes(id))).toEqual([]);
    expect([...firstIds, ...secondIds].sort()).toEqual(ids.sort());
  });
});

describe("the function's privilege posture", () => {
  it("refuses EXECUTE to anon and authenticated, and serves service_role", async () => {
    await seedEntries([{ id: "P_1" }]);
    await seedValidator("VAL_priv");

    for (const role of ["anon", "authenticated"] as const) {
      await expect(
        asRole(db, { role }, (tx) =>
          tx.query(`select * from ${FN}('VAL_priv', 'B_priv_${role}', 10, 300, now())`),
        ),
      ).rejects.toThrow(/permission denied/i);
    }

    const outcome = await asRole(db, { role: "service_role" }, (tx) =>
      tx.query<GrantedPlacement>(`select * from ${FN}('VAL_priv', 'B_priv_sr', 10, 300, now())`),
    );
    expect(outcome.rows.map((row) => row.entry_id)).toEqual(["P_1"]);
  });

  it("detects a grant that should not exist, then removes it again", async () => {
    const target = "public.allocate_validation_batch_v2(text, text, integer, integer, timestamptz)";
    await applySql(db, `grant execute on function ${target} to anon`, "grant to anon");
    const held = await query<{ held: boolean }>(
      db,
      `select has_function_privilege('anon', '${target}', 'EXECUTE') as held`,
    );
    expect(held[0]?.held).toBe(true);
    await applySql(
      db,
      `revoke all on function ${target} from anon, authenticated`,
      "revoke from anon",
    );
    const cleared = await query<{ held: boolean }>(
      db,
      `select has_function_privilege('anon', '${target}', 'EXECUTE') as held`,
    );
    expect(cleared[0]?.held).toBe(false);
  });

  it("is SECURITY INVOKER with an empty search_path and the declared signature", async () => {
    const procs = await query<{
      secdef: boolean;
      proconfig: string[] | null;
      argnames: string[] | null;
    }>(
      db,
      `select p.prosecdef as secdef, p.proconfig as proconfig, p.proargnames as argnames
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'allocate_validation_batch_v2'`,
    );
    expect(procs[0]?.secdef).toBe(false);
    expect(procs[0]?.proconfig ?? []).toEqual(['search_path=""']);
    expect(procs[0]?.argnames).toEqual([
      "p_validator_id",
      "p_batch_id",
      "p_batch_size",
      "p_ttl_seconds",
      "p_created_at",
      "entry_id",
      "entry_position",
    ]);
    for (const role of ["anon", "authenticated"]) {
      const held = await query<{ held: boolean }>(
        db,
        `select has_function_privilege('${role}', 'public.allocate_validation_batch_v2(text, text, integer, integer, timestamptz)', 'EXECUTE') as held`,
      );
      expect(held[0]?.held, `${role} holds EXECUTE`).toBe(false);
    }
    const serviceHeld = await query<{ held: boolean }>(
      db,
      `select has_function_privilege('service_role', 'public.allocate_validation_batch_v2(text, text, integer, integer, timestamptz)', 'EXECUTE') as held`,
    );
    expect(serviceHeld[0]?.held).toBe(true);
  });
});

describe("the migration's own preconditions", () => {
  it("names the missing relations when applied to a database that cannot serve it", async () => {
    const bare = await createTestDatabase();
    try {
      // The historical-correction preflight reads validations before any schema mutation.
      await expect(applyMigrationByName(bare, MIGRATION)).rejects.toThrow(/public\.validations/);
    } finally {
      await closeTestDatabase(bare);
    }
  });
});
