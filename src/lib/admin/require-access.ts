import "server-only";

import { forbidden } from "next/navigation";

import { readResearcherSessionCookie } from "@/lib/admin/cookie";
import { getAdminEnv } from "@/lib/admin/env";
import { resolveResearcherAccess } from "@/lib/admin/guard";
import { serverNowMs } from "@/lib/admin/clock";

/** Check at the data boundary too: Next.js can render pages and layouts in parallel. */
export async function requireResearcherAccess(): Promise<void> {
  const access = resolveResearcherAccess({
    presented: await readResearcherSessionCookie(),
    adminEnv: getAdminEnv(),
    nowMs: serverNowMs(),
  });
  if (access.status === "refused") forbidden();
}
