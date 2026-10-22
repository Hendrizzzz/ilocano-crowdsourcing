import "server-only";

import { RepositoryError } from "@/lib/repositories";
import type { SupabaseClientLike } from "./client";
import { awaitQuery, expectNoError } from "./rows";

/** Security metadata only; never part of research records or exports. */
export class SupabaseSecurityRepository {
  constructor(private readonly client: SupabaseClientLike) {}

  async consume(
    action: string,
    originDigest: string,
    actorDigest: string | null,
  ): Promise<boolean> {
    const result = await awaitQuery("security.throttle", "security.throttle", () =>
      this.client.rpc("consume_public_rate_limit_v1", {
        p_action: action,
        p_origin_key: originDigest,
        p_actor_key: actorDigest,
      }),
    );
    expectNoError(result, "security.throttle", "security.throttle");
    if (typeof result.data !== "boolean")
      throw new RepositoryError("security.throttle", "Invalid rate-limit result");
    return result.data;
  }

  async isExportWithinBudget(maximumBytes: number): Promise<boolean> {
    const result = await awaitQuery("security.exportBudget", "security.exportBudget", () =>
      this.client.rpc("research_export_within_budget_v1", { p_maximum_bytes: maximumBytes }),
    );
    expectNoError(result, "security.exportBudget", "security.exportBudget");
    if (typeof result.data !== "boolean")
      throw new RepositoryError("security.exportBudget", "Invalid export-budget result");
    return result.data;
  }
}
