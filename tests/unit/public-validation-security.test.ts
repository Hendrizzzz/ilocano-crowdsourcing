import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { readBoundedJson, RequestBodyTooLarge } from "@/lib/server/bounded-json";
import { validationResponseInputSchema, validationResponseSchema } from "@/schemas/validation";
import { runRequestNextEntry } from "@/lib/validation/next-entry-actions-core";
import { runVerifyBatchResponses } from "@/lib/validation/verify-batch-core";
import { recordOwnedRetryBeacon } from "@/lib/ops/owned-beacon";
import { SupabaseSecurityRepository } from "@/lib/repositories/supabase/security";
import type { SupabaseClientLike } from "@/lib/repositories/supabase/client";

const CONTEXT = {
  activeAttemptId: "VAL_a81d92c1a81d92c1a81d92c1a81d92c1",
  batchId: "BAT_01",
  datasetEntryId: "D_1",
};
describe("bounded streamed JSON intake", () => {
  it.each([undefined, "1"])("measures actual bytes with declared length %s", async (length) => {
    const request = new Request("https://example.test", {
      method: "POST",
      body: JSON.stringify({ text: "x".repeat(100) }),
      headers: length ? { "content-length": length } : {},
    });
    await expect(readBoundedJson(request, 32)).rejects.toBeInstanceOf(RequestBodyTooLarge);
  });
  it("accepts exactly the byte limit without changing Unicode content", async () => {
    const text = JSON.stringify({ text: "Ilocano ñ 😀" });
    const request = new Request("https://example.test", { method: "POST", body: text });
    expect(await readBoundedJson(request, new TextEncoder().encode(text).byteLength)).toEqual(
      JSON.parse(text),
    );
  });
  it("cancels a chunked body as soon as it exceeds the limit", async () => {
    const cancelled = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(8));
      },
      cancel: cancelled,
    });
    const request = new Request("https://example.test", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit);
    await expect(readBoundedJson(request, 10)).rejects.toBeInstanceOf(RequestBodyTooLarge);
    expect(cancelled).toHaveBeenCalledOnce();
  });
  it("refuses malformed JSON and malformed UTF-8", async () => {
    for (const body of ["{", new Uint8Array([0xff])]) {
      await expect(
        readBoundedJson(new Request("https://example.test", { method: "POST", body }), 100),
      ).rejects.toThrow();
    }
  });
});
describe("new response text limits preserve stored data", () => {
  it.each(["correctedInstruction", "englishTranslation", "filipinoTranslation"])(
    "refuses excessive %s without truncation",
    (field) => {
      const input = {
        evaluation: field === "correctedInstruction" ? "incorrect" : "correct_natural",
        [field]: "x".repeat(8192),
      };
      expect(validationResponseInputSchema.parse(input)[field as "correctedInstruction"]).toBe(
        input[field],
      );
      const legacy = { ...input, [field]: "x".repeat(8193) };
      expect(validationResponseInputSchema.safeParse(legacy).success).toBe(false);
      expect(
        validationResponseSchema.parse({
          ...legacy,
          id: "R_1",
          validatorId: CONTEXT.activeAttemptId,
          datasetEntryId: "D_1",
          batchId: CONTEXT.batchId,
          createdAt: "2026-10-22T00:00:00Z",
          updatedAt: "2026-10-22T00:00:00Z",
        })[field as "correctedInstruction"],
      ).toBe(legacy[field]);
    },
  );
});
describe("owned and paced public reads", () => {
  const read = vi.fn(async () => []);
  const deps = {
    batches: {
      findById: async () =>
        ({ id: CONTEXT.batchId, validatorId: "VAL_other", entries: [] }) as never,
    },
    validations: { listEntryIdsForValidator: read },
    datasetEntries: { findById: vi.fn(async () => null) },
  };
  it("rejects a known batch URL with the wrong attempt before reading answers or entries", async () => {
    read.mockClear();
    expect(
      await runRequestNextEntry(
        { activeAttemptId: CONTEXT.activeAttemptId, batchId: CONTEXT.batchId, position: 1 },
        deps,
      ),
    ).toEqual({ status: "failed", reason: "unknown_batch" });
    expect(
      await runVerifyBatchResponses(
        { activeAttemptId: CONTEXT.activeAttemptId, batchId: CONTEXT.batchId },
        deps,
      ),
    ).toEqual({ status: "failed", reason: "unknown_batch" });
    expect(read).not.toHaveBeenCalled();
    expect(deps.datasetEntries.findById).not.toHaveBeenCalled();
  });
  it("awaits a shared asynchronous refusal before any batch lookup", async () => {
    const findById = vi.fn(async () => null);
    const context = { throttle: { check: vi.fn(async () => false) }, originKey: "origin" };
    const repositories = { ...deps, batches: { findById } };
    expect(
      await runRequestNextEntry(
        { activeAttemptId: CONTEXT.activeAttemptId, batchId: CONTEXT.batchId, position: 1 },
        repositories,
        context,
      ),
    ).toEqual({ status: "failed", reason: "throttled" });
    expect(
      await runVerifyBatchResponses(
        { activeAttemptId: CONTEXT.activeAttemptId, batchId: CONTEXT.batchId },
        repositories,
        context,
      ),
    ).toEqual({ status: "failed", reason: "throttled" });
    expect(findById).not.toHaveBeenCalled();
  });
});
describe("retry diagnostics require owned placements", () => {
  function fixture(owner = CONTEXT.activeAttemptId) {
    return {
      batches: {
        findById: vi.fn(
          async () => ({ validatorId: owner, entries: [{ datasetEntryId: "D_1" }] }) as never,
        ),
      },
      throttle: { check: vi.fn(async () => true) },
      origin: "origin",
      record: vi.fn(async () => {}),
    };
  }
  it("refuses arbitrary nonces, another owner, and unassigned entries", async () => {
    for (const [raw, owner] of [
      [{ beaconId: "arbitrary" }, CONTEXT.activeAttemptId],
      [CONTEXT, "VAL_other"],
      [{ ...CONTEXT, datasetEntryId: "D_2" }, CONTEXT.activeAttemptId],
    ] as const) {
      const deps = fixture(owner);
      expect(await recordOwnedRetryBeacon(raw, deps)).not.toBe("recorded");
      expect(deps.record).not.toHaveBeenCalled();
    }
  });
  it("deduplicates by placement instead of a caller-selected nonce", async () => {
    const deps = fixture();
    await recordOwnedRetryBeacon(CONTEXT, deps);
    await recordOwnedRetryBeacon(CONTEXT, deps);
    expect(deps.record.mock.calls).toEqual([["BAT_01:D_1"], ["BAT_01:D_1"]]);
  });
  it("awaits shared quota refusal before database reads and recorder work", async () => {
    const deps = fixture();
    deps.throttle.check.mockResolvedValue(false);
    expect(await recordOwnedRetryBeacon(CONTEXT, deps)).toBe("throttled");
    expect(deps.batches.findById).not.toHaveBeenCalled();
    expect(deps.record).not.toHaveBeenCalled();
  });
});
describe("shared security repository fails closed", () => {
  it.each([null, [], {}, "true"])("rejects nonboolean RPC data %s", async (data) => {
    const repository = new SupabaseSecurityRepository({
      rpc: async () => ({ data, error: null }),
      from: () => {
        throw new Error("unexpected table access");
      },
    } as SupabaseClientLike);
    await expect(repository.consume("beacon", "a".repeat(64), "b".repeat(64))).rejects.toThrow();
    await expect(repository.isExportWithinBudget(100)).rejects.toThrow();
  });
});
