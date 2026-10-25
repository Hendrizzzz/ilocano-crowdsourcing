import { expect, it, vi } from "vitest";
// Operator scripts intentionally run without the Next server-only loader.
import { checkAllocationReadiness } from "../../scripts/check-allocation-readiness.mjs";
it("blocks a production build when PostgREST cannot serve the expected schema", async () => {
  const request = vi.fn().mockResolvedValue(new Response("{}", { status: 404 }));
  await expect(
    checkAllocationReadiness(
      {
        VERCEL_ENV: "production",
        SUPABASE_URL: "https://fixture.invalid",
        SUPABASE_SERVICE_ROLE_KEY: "fixture",
      },
      request,
    ),
  ).rejects.toThrow(/schema is not ready/);
});
it("skips CI and preview builds without production credentials", async () => {
  const request = vi.fn();
  expect(await checkAllocationReadiness({}, request)).toEqual({ skipped: true });
  expect(request).not.toHaveBeenCalled();
});
it("requires the exact readiness contract", async () => {
  const request = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify("sadino-start-v2-transit-arrays-v1")));
  expect(
    await checkAllocationReadiness(
      {
        VERCEL_ENV: "production",
        SUPABASE_URL: "https://fixture.invalid",
        SUPABASE_SERVICE_ROLE_KEY: "fixture",
      },
      request,
    ),
  ).toEqual({ skipped: false });
});
