import "server-only";

import { createHmac } from "node:crypto";
import { getServerEnv } from "@/lib/env/server";
import { createSupabaseRepositories } from "@/lib/repositories/supabase";
import type { PublicThrottle } from "@/lib/validators/public-throttle";

/** A keyed digest prevents a stored IP hash from becoming an enumerable IP-address lookup. */
export function publicRateDigest(scope: string, value: string): string {
  return createHmac("sha256", getServerEnv().SUPABASE_SERVICE_ROLE_KEY)
    .update(`sadino:public-rate:v1:${scope}:${value}`)
    .digest("hex");
}

export const sharedPublicThrottle: PublicThrottle = {
  async check(action, origin, actor) {
    return createSupabaseRepositories().security.consume(
      action,
      publicRateDigest("origin", origin),
      actor === undefined ? null : publicRateDigest("actor", actor),
    );
  },
};
