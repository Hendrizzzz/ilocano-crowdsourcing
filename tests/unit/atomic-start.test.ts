import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { runAtomicStartValidation } from "@/lib/validation/atomic-start";
import { allocationConfigSchema } from "@/schemas/batch";
const owner = "VAL_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
function setup() {
  const start = vi.fn().mockResolvedValue({ status: "exhausted" });
  const check = vi.fn().mockResolvedValue(true);
  return {
    start,
    check,
    deps: {
      repository: { start },
      config: allocationConfigSchema.parse({}),
      newBatch: () => ({
        id: "BAT_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        createdAt: new Date().toISOString(),
      }),
      throttle: { throttle: { check }, originKey: "fixture" },
    },
  };
}
it("refuses extra client fields without any database work", async () => {
  const { start, check, deps } = setup();
  expect(await runAtomicStartValidation({ validatorId: owner, entries: [] }, deps)).toEqual({
    status: "failed",
    reason: "invalid",
  });
  expect(start).not.toHaveBeenCalled();
  expect(check).not.toHaveBeenCalled();
});
it("caps size, commits the quota check first and does exactly one start call", async () => {
  const { start, check, deps } = setup();
  expect(await runAtomicStartValidation({ validatorId: owner, requestedSize: 999 }, deps)).toEqual({
    status: "exhausted",
  });
  expect(start).toHaveBeenCalledTimes(1);
  expect(start).toHaveBeenCalledWith(
    expect.objectContaining({ validatorId: owner, size: 5, ttlSeconds: 1800 }),
  );
  expect(check.mock.invocationCallOrder[0]).toBeLessThan(start.mock.invocationCallOrder[0]);
});
it("does not allocate when shared quota refuses", async () => {
  const { start, check, deps } = setup();
  check.mockResolvedValue(false);
  expect(await runAtomicStartValidation({ validatorId: owner }, deps)).toEqual({
    status: "failed",
    reason: "throttled",
  });
  expect(start).not.toHaveBeenCalled();
});
