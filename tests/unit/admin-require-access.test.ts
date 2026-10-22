import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { cookie, environment, forbidden } = vi.hoisted(() => ({
  cookie: vi.fn(),
  environment: vi.fn(),
  forbidden: vi.fn(() => {
    throw new Error("403");
  }),
}));
vi.mock("next/navigation", () => ({ forbidden }));
vi.mock("@/lib/admin/cookie", () => ({ readResearcherSessionCookie: cookie }));
vi.mock("@/lib/admin/env", () => ({ getAdminEnv: environment }));
vi.mock("@/lib/admin/clock", () => ({ serverNowMs: () => 1792641600000 }));

import { requireResearcherAccess } from "@/lib/admin/require-access";
import { issueResearcherSession } from "@/lib/admin/session";

const adminEnv = {
  operatorSecrets: ["researcher-test-key"],
  sessionSecret: "test-session-secret-with-at-least-32-characters",
};

beforeEach(() => {
  vi.clearAllMocks();
  environment.mockReturnValue(adminEnv);
});

describe("researcher data access", () => {
  it.each([null, "tampered-session"])(
    "refuses a missing or invalid session (%s)",
    async (token) => {
      cookie.mockResolvedValue(token);
      await expect(requireResearcherAccess()).rejects.toThrow("403");
      expect(forbidden).toHaveBeenCalledOnce();
    },
  );

  it("allows a valid session bound to a configured operator", async () => {
    cookie.mockResolvedValue(
      issueResearcherSession({
        ordinal: 1,
        credential: adminEnv.operatorSecrets[0]!,
        nowMs: 1792641600000,
        secret: adminEnv.sessionSecret,
      }),
    );
    await expect(requireResearcherAccess()).resolves.toBeUndefined();
    expect(forbidden).not.toHaveBeenCalled();
  });

  it("refuses even a signed session when researcher access is unconfigured", async () => {
    cookie.mockResolvedValue(
      issueResearcherSession({
        ordinal: 1,
        credential: adminEnv.operatorSecrets[0]!,
        nowMs: 1792641600000,
        secret: adminEnv.sessionSecret,
      }),
    );
    environment.mockReturnValue(null);
    await expect(requireResearcherAccess()).rejects.toThrow("403");
  });
});
