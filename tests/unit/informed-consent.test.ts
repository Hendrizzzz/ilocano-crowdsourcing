import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { ValidatorsRepository } from "@/lib/repositories";
import { CONSENT_NOTICE_VERSION, hasCurrentConsent } from "@/lib/validators/consent";
import { runAcceptConsent, runEnroll } from "@/lib/validators/onboarding-actions-core";
import { validatorProfileSchema, type ValidatorProfile } from "@/schemas/validator";
import { allocateBatch } from "@/lib/allocation/allocate-batch";
import { allocationConfigSchema } from "@/schemas/batch";

const NOW = new Date("2026-10-21T08:00:00.000Z");
const AGREEMENT = { consentAccepted: true, consentVersion: CONSENT_NOTICE_VERSION } as const;
const PROFILE: ValidatorProfile = {
  id: "VAL_0000abcd",
  ilocanoProficiency: "fluent",
  createdAt: NOW.toISOString(),
  lastActiveAt: NOW.toISOString(),
  totalValidations: 0,
};
class ConfigurationFailure extends Error {}

function harness() {
  let profile = { ...PROFILE };
  const validators: ValidatorsRepository = {
    create: vi.fn(async (value) => {
      profile = { ...value };
      return value;
    }),
    findById: vi.fn(async () => profile),
    listByIds: vi.fn(async () => []),
    listAllIds: vi.fn(async () => []),
    touchLastActive: vi.fn(async () => {}),
    acceptConsent: vi.fn(async (_id, version, at) => {
      if (!hasCurrentConsent(profile))
        profile = { ...profile, consentVersion: version, consentAcceptedAt: at };
      return "accepted" as const;
    }),
  };
  return { validators, now: () => NOW, ConfigurationFailure, profile: () => profile };
}

describe("explicit informed consent", () => {
  it.each([
    {},
    { consentAccepted: false },
    { consentAccepted: true },
    { ...AGREEMENT, consentVersion: "old" },
  ])("refuses incomplete or stale agreement before enrollment: %j", async (agreement) => {
    const deps = harness();
    expect(await runEnroll({ ilocanoProficiency: "fluent", ...agreement }, deps)).toEqual({
      status: "failed",
      reason: "invalid",
    });
    expect(deps.validators.create).not.toHaveBeenCalled();
  });

  it("stores screening and the server-timestamped receipt in one attempt write", async () => {
    const deps = harness();
    expect((await runEnroll({ ilocanoProficiency: "fluent", ...AGREEMENT }, deps)).status).toBe(
      "enrolled",
    );
    expect(deps.validators.create).toHaveBeenCalledOnce();
    expect(deps.profile()).toMatchObject({
      ilocanoProficiency: "fluent",
      consentVersion: CONSENT_NOTICE_VERSION,
      consentAcceptedAt: NOW.toISOString(),
    });
  });

  it("refuses a browser-supplied receipt timestamp", async () => {
    const deps = harness();
    expect(
      await runEnroll(
        {
          ilocanoProficiency: "fluent",
          ...AGREEMENT,
          consentAcceptedAt: "2000-01-01T00:00:00.000Z",
        },
        deps,
      ),
    ).toEqual({ status: "failed", reason: "invalid" });
    expect(deps.validators.create).not.toHaveBeenCalled();
  });

  it("records legacy agreement without re-enrollment or changing proficiency", async () => {
    const deps = harness();
    const intent = { storedId: PROFILE.id, ...AGREEMENT };
    expect(await runAcceptConsent(intent, deps)).toEqual({ status: "accepted" });
    const originalReceipt = deps.profile().consentAcceptedAt;
    expect(
      await runAcceptConsent(intent, { ...deps, now: () => new Date(NOW.getTime() + 1000) }),
    ).toEqual({ status: "accepted" });
    expect(deps.profile()).toEqual({
      ...PROFILE,
      consentVersion: CONSENT_NOTICE_VERSION,
      consentAcceptedAt: originalReceipt,
    });
    expect(deps.validators.create).not.toHaveBeenCalled();
  });

  it("does no receipt write for invalid or throttled agreement", async () => {
    const deps = harness();
    expect(
      await runAcceptConsent(
        { storedId: PROFILE.id, consentAccepted: false, consentVersion: CONSENT_NOTICE_VERSION },
        deps,
      ),
    ).toEqual({ status: "failed", reason: "invalid" });
    expect(
      await runAcceptConsent({ storedId: PROFILE.id, ...AGREEMENT }, deps, {
        throttle: { check: () => false },
        originKey: "origin",
      }),
    ).toEqual({ status: "failed", reason: "throttled" });
    expect(deps.validators.acceptConsent).not.toHaveBeenCalled();
  });

  it.each(["absent", "not_screened"] as const)(
    "reports the legacy %s outcome without creating a profile",
    async (outcome) => {
      const deps = harness();
      vi.mocked(deps.validators.acceptConsent).mockResolvedValue(outcome);
      expect(await runAcceptConsent({ storedId: PROFILE.id, ...AGREEMENT }, deps)).toEqual({
        status: "failed",
        reason: outcome === "not_screened" ? "screening_required" : "absent",
      });
      expect(deps.validators.create).not.toHaveBeenCalled();
    },
  );

  it("represents old profiles honestly and rejects half a receipt", () => {
    expect(validatorProfileSchema.safeParse(PROFILE).success).toBe(true);
    expect(hasCurrentConsent(PROFILE)).toBe(false);
    expect(
      validatorProfileSchema.safeParse({ ...PROFILE, consentVersion: CONSENT_NOTICE_VERSION })
        .success,
    ).toBe(false);
    expect(
      validatorProfileSchema.safeParse({ ...PROFILE, consentAcceptedAt: NOW.toISOString() })
        .success,
    ).toBe(false);
    expect(
      hasCurrentConsent({ consentVersion: CONSENT_NOTICE_VERSION, consentAcceptedAt: "bad" }),
    ).toBe(false);
  });

  it("refuses a legacy allocation before minting, reservation, or dataset reads", async () => {
    const deps = harness();
    const allocate = vi.fn(async () => []);
    const newBatch = vi.fn(() => ({ id: "batch", createdAt: NOW.toISOString() }));
    expect(
      await allocateBatch(
        { validatorId: PROFILE.id },
        {
          validators: deps.validators,
          batches: { allocate, findById: vi.fn(async () => null) },
          datasetEntries: { listByIds: vi.fn(async () => []) },
          config: allocationConfigSchema.parse({}),
          newBatch,
        },
      ),
    ).toEqual({ status: "failed", reason: "consent_required" });
    expect(allocate).not.toHaveBeenCalled();
    expect(newBatch).not.toHaveBeenCalled();
  });
});
