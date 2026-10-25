/** Production-only gate: fail before a build can publish an incompatible RPC caller. */
/** @param {Record<string,string|undefined>} env */
export async function checkAllocationReadiness(env = process.env, request = fetch) {
  if (env.VERCEL_ENV !== "production") return { skipped: true };
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)
    throw new Error("Allocation readiness credentials are not configured");
  const response = await request(`${env.SUPABASE_URL}/rest/v1/rpc/allocation_readiness_v2`, {
    method: "POST",
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    },
    body: "{}",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok || (await response.json()) !== "sadino-start-v2-transit-arrays-v1")
    throw new Error(
      "Allocation schema is not ready: apply and verify the forward allocation migrations before deploying",
    );
  return { skipped: false };
}
if (import.meta.main) {
  await checkAllocationReadiness();
}
