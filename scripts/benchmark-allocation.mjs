/** CI only. Fresh disposable Postgres + PostgREST, never production credentials or research responses. */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
import assert from "node:assert/strict";

if (
  process.env.CI !== "true" ||
  !/^[a-f0-9]{12,64}$/.test(process.env.BENCH_POSTGRES_CONTAINER ?? "")
)
  throw new Error("Requires an isolated CI PostgreSQL service container");
const container = process.env.BENCH_POSTGRES_CONTAINER;
function sql(statement) {
  return execFileSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-U",
      "postgres",
      "-d",
      "sadino_allocation_bench",
      "-XAtq",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    { input: statement, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 },
  ).trim();
}
assert.equal(sql("select current_database()"), "sadino_allocation_bench");
sql(`create schema auth; create function auth.uid() returns uuid language sql stable as 'select null::uuid';
create function auth.role() returns text language sql stable as 'select null::text';
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public,auth to anon,authenticated,service_role;`);
for (const file of readdirSync("supabase/migrations")
  .filter((x) => x.endsWith(".sql"))
  .sort())
  sql(`begin;\n${readFileSync(`supabase/migrations/${file}`, "utf8")}\ncommit;`);
sql(`do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname='public' loop
    execute format('grant all on table public.%I to anon,authenticated,service_role',t.tablename);
  end loop;
end $$;
insert into dataset_entries(id,category,instruction,source_payload,transit_modes)
select prefix||'_'||n,category,'Disposable benchmark sentence','{}',case when prefix='DTM' then array['walking','jeepney'] else null end
from (values ('D','destination_only'),('DT','destination_transit_mode'),('OD','origin_destination'),('ODT','origin_destination_transit_mode'),('CPE','complex_preference_expressions'),('DTM','double_transit_mode')) c(prefix,category) cross join generate_series(1,800) n;`);
const secret = "disposable-ci-only-jwt-secret-at-least-32-characters";
execFileSync(
  "docker",
  [
    "run",
    "-d",
    "--rm",
    "--name",
    "sadino-bench-rest",
    "--network",
    "host",
    "-e",
    "PGRST_DB_URI=postgres://postgres:fixture-only@127.0.0.1:5432/sadino_allocation_bench",
    "-e",
    "PGRST_DB_ANON_ROLE=anon",
    "-e",
    "PGRST_JWT_SECRET=" + secret,
    "-e",
    "PGRST_DB_POOL=20",
    "-e",
    "PGRST_SERVER_PORT=3002",
    "postgrest/postgrest:v13.0.7",
  ],
  { stdio: "pipe" },
);
const encode = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
const unsigned =
  encode({ alg: "HS256", typ: "JWT" }) +
  "." +
  encode({ role: "service_role", exp: Math.floor(Date.now() / 1000) + 600 });
const token = unsigned + "." + createHmac("sha256", secret).update(unsigned).digest("base64url");
const base = "http://127.0.0.1:3002";
for (let n = 0; n < 60; n++) {
  try {
    if ((await fetch(base)).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 500));
}
async function rpc(name, args) {
  const response = await fetch(`${base}/rpc/${name}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok)
    throw new Error(`RPC ${name} failed: ${response.status} ${await response.text()}`);
  return response.json();
}
const digest = (x) => createHmac("sha256", secret).update(x).digest("hex");
const identity = (prefix) => prefix + randomBytes(16).toString("hex");
async function start(owner, batch = identity("BAT_")) {
  assert.equal(
    await rpc("consume_public_rate_limit_v1", {
      p_action: "allocate",
      p_origin_key: digest("classroom"),
      p_actor_key: digest(owner),
    }),
    true,
  );
  return rpc("start_validation_batch_v2", {
    p_validator_id: owner,
    p_batch_id: batch,
    p_batch_size: 5,
    p_ttl_seconds: 1800,
    p_created_at: new Date().toISOString(),
  });
}
const report = {
  scope:
    "Disposable PostgreSQL/PostgREST, pool 20, one shared classroom origin, two HTTP RPCs per start; not Supabase Free or Vercel end-to-end latency",
  runs: [],
};
const grantedBatches = [];
try {
  assert.equal(await rpc("allocation_readiness_v2", {}), "sadino-start-v2-transit-arrays-v1");
  for (const populated of [false, true]) {
    if (populated) {
      // Realistic, structurally valid fixtures: 960 five-entry batches and 4,800 responses.
      const owner = identity("VAL_");
      sql(`insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at) values('${owner}','fluent','2026-10-22-v2',now());
      create temporary table bench_entries as select id,row_number() over(order by id)::int n from dataset_entries;
      insert into validation_batches(id,validator_id,created_at) select 'BENCH_'||g,'${owner}',now() from generate_series(0,959) g;
      insert into batch_entries(batch_id,dataset_entry_id,position) select 'BENCH_'||((n-1)/5),id,((n-1)%5)+1 from bench_entries;
      insert into validations(id,validator_id,dataset_entry_id,batch_id,evaluation,english_translation,filipino_translation)
        select 'BENCH_RESPONSE_'||id,'${owner}',id,'BENCH_'||((n-1)/5),'correct_natural','English fixture',case when n%5=0 then 'Filipino fixture' else null end from bench_entries;`);
    }
    const corpus = populated ? 4800 : 0;
    const plans = [];
    for (let sample = 0; sample < 4; sample++) {
      for (const version of sample % 2 ? ["v6", "v3"] : ["v3", "v6"]) {
        const owner = identity("VAL_"),
          batch = identity("BAT_");
        const plan = JSON.parse(
          sql(`begin;
        insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at) values('${owner}','fluent','2026-10-22-v2',now());
        explain (analyze,buffers,format json) select * from allocate_validation_batch_${version}('${owner}','${batch}',5,1800,now());
        rollback;`),
        )[0];
        plans.push({
          version,
          executionMs: plan["Execution Time"],
          planningMs: plan["Planning Time"],
          plan: plan.Plan,
        });
      }
    }
    (report.databasePlans ??= []).push({
      fixtureResponses: corpus,
      scope: "Full allocation RPC only; does not include old application readbacks or HTTP",
      samples: plans,
    });
    for (const count of [40, 100]) {
      const owners = Array.from({ length: count }, () => identity("VAL_"));
      sql(
        `insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at) values ${owners.map((x) => `('${x}','fluent','2026-10-22-v2',now())`).join(",")};`,
      );
      const results = await Promise.all(
        owners.map(async (owner) => {
          const t = performance.now();
          const result = await start(owner);
          return { owner, result, ms: performance.now() - t };
        }),
      );
      for (const { result } of results) {
        assert.equal(result.status, "started");
        assert(Array.isArray(result.entry.transitMode));
        assert(!result.entry.transitMode.includes("walking"));
      }
      grantedBatches.push(...results.map((x) => x.result.batchId));
      assert.equal(new Set(results.map((x) => x.result.batchId)).size, count);
      assert.equal(
        sql(
          `select count(*)=count(distinct dataset_entry_id) from batch_entries where batch_id in (${results.map((x) => `'${x.result.batchId}'`).join(",")})`,
        ),
        "t",
      );
      assert.equal(
        sql(
          `select count(*) from entry_reservations where validator_id in (${owners.map((x) => `'${x}'`).join(",")})`,
        ),
        String(count * 5),
      );
      for (const { result } of results) assert.equal(result.total, 5);
      const values = results.map((x) => x.ms).sort((a, b) => a - b);
      const percentile = (p) => Math.round(values[Math.ceil(values.length * p) - 1] * 100) / 100;
      report.runs.push({
        fixtureResponses: corpus,
        concurrentRequests: count,
        failures: 0,
        overlappingEntries: 0,
        p50: percentile(0.5),
        p95: percentile(0.95),
        p99: percentile(0.99),
      });
    }
  }
  const owner = identity("VAL_");
  sql(
    `insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at) values('${owner}','fluent','2026-10-22-v2',now())`,
  );
  const retries = await Promise.all(Array.from({ length: 10 }, () => start(owner)));
  assert.equal(new Set(retries.map((x) => x.batchId)).size, 1);
  assert.equal(sql(`select count(*) from validation_batches where validator_id='${owner}'`), "1");
  report.duplicateStartRetries = 10;
  report.duplicateBatches = 0;
  assert.equal(
    sql(
      `select count(*)=count(distinct dataset_entry_id) from batch_entries where batch_id in (${grantedBatches.map((x) => `'${x}'`).join(",")})`,
    ),
    "t",
  );
  report.postgrestConnections = Number(
    sql(
      "select count(*) from pg_stat_activity where datname='sadino_allocation_bench' and usename='postgres' and pid<>pg_backend_pid()",
    ),
  );
  assert(report.postgrestConnections > 1, "Benchmark must use multiple real database connections");
  assert.equal(sql("select count(*) from validations"), "4800");
  const datasetDigest = sql(
    "select md5(jsonb_agg(to_jsonb(e) order by id)::text) from dataset_entries e",
  );
  sql(
    "set sadino.reset_validation_progress='CONFIRM_RESET_VALIDATION_PROGRESS';\n" +
      readFileSync("supabase/scripts/reset-validation-progress.sql", "utf8"),
  );
  for (const table of [
    "validators",
    "validations",
    "validation_batches",
    "batch_entries",
    "validation_sessions",
    "entry_reservations",
    "public_rate_buckets",
  ])
    assert.equal(sql(`select count(*) from public.${table}`), "0");
  assert.equal(
    sql("select md5(jsonb_agg(to_jsonb(e) order by id)::text) from dataset_entries e"),
    datasetDigest,
  );
  const fresh = identity("VAL_");
  sql(
    `insert into validators(id,ilocano_proficiency,consent_version,consent_accepted_at) values('${fresh}','fluent','2026-10-22-v2',now())`,
  );
  const freshBatch = await start(fresh);
  assert.equal(freshBatch.status, "started");
  assert.equal(freshBatch.total, 5);
  assert(Array.isArray(freshBatch.entry.transitMode));
  report.reset = { datasetPreserved: true, progressTablesCleared: true, freshBatchSize: 5 };
  writeFileSync("allocation-benchmark.json", JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  // Keep compact evidence in the check annotations as well as the downloadable artifact.
  console.log(`::notice title=Validation reset::${JSON.stringify(report.reset)}`);
  console.log(
    `::notice title=Allocation concurrency::${JSON.stringify({ runs: report.runs, connections: report.postgrestConnections, duplicateBatches: report.duplicateBatches })}`,
  );
  const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  console.log(
    `::notice title=Allocation database comparison::${JSON.stringify(report.databasePlans.map((c) => ({ fixtureResponses: c.fixtureResponses, v3MedianMs: median(c.samples.filter((x) => x.version === "v3").map((x) => x.executionMs)), v6MedianMs: median(c.samples.filter((x) => x.version === "v6").map((x) => x.executionMs)) })))}`,
  );
} finally {
  execFileSync("docker", ["stop", "sadino-bench-rest"], { stdio: "pipe" });
}
