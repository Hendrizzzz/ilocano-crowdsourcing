import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { SupabaseValidatorsRepository } from "@/lib/repositories/supabase/validators";
import type { SupabaseClientLike } from "@/lib/repositories/supabase/client";
import { CONSENT_NOTICE_VERSION } from "@/lib/validators/consent";

const ID = "VAL_0000abcd";
const AT = "2026-10-21T08:00:00.000Z";

describe("consent repository acknowledgement", () => {
  it.each(["accepted", "absent", "not_screened"] as const)(
    "returns the database's %s outcome from one RPC",
    async (data) => {
      const rpc = vi.fn(async () => ({ data, error: null }));
      const from = vi.fn(() => {
        throw new Error("Consent must use the atomic RPC");
      });
      const repository = new SupabaseValidatorsRepository({
        rpc,
        from,
      } as unknown as SupabaseClientLike);
      expect(await repository.acceptConsent(ID, CONSENT_NOTICE_VERSION, AT)).toBe(data);
      expect(rpc).toHaveBeenCalledExactlyOnceWith("record_attempt_consent_v1", {
        p_validator_id: ID,
        p_consent_version: CONSENT_NOTICE_VERSION,
        p_accepted_at: AT,
      });
      expect(from).not.toHaveBeenCalled();
    },
  );

  it.each([null, {}, [], "unknown"])("refuses an unconfirmed acknowledgement %j", async (data) => {
    const repository = new SupabaseValidatorsRepository({
      rpc: async () => ({ data, error: null }),
    } as unknown as SupabaseClientLike);
    await expect(repository.acceptConsent(ID, CONSENT_NOTICE_VERSION, AT)).rejects.toMatchObject({
      operation: "validators.acceptConsent",
    });
  });

  it("surfaces database refusal without reporting acceptance", async () => {
    const repository = new SupabaseValidatorsRepository({
      rpc: async () => ({ data: null, error: { code: "P0001", message: "consent_required" } }),
    } as unknown as SupabaseClientLike);
    await expect(repository.acceptConsent(ID, CONSENT_NOTICE_VERSION, AT)).rejects.toMatchObject({
      operation: "validators.acceptConsent",
    });
  });
});
