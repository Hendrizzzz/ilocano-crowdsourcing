import { getServerEnv } from "@/lib/env/server";
import { recordOwnedRetryBeacon } from "@/lib/ops/owned-beacon";
import { sharedPublicThrottle } from "@/lib/security/public-throttle";
import { resolveOriginKey } from "@/lib/admin/origin";
import { MAX_BEACON_BODY_BYTES } from "@/lib/security/limits";
import { readBoundedJson, RequestBodyTooLarge } from "@/lib/server/bounded-json";
import { getOpsWebhookUrl } from "@/lib/ops/dispatch";
import { safeRecordOperationalSignal } from "@/lib/ops/recorder";
import { createSupabaseRepositories } from "@/lib/repositories/supabase";

/**
 * The client retry-exhaustion beacon: `POST /api/ops-beacon`.
 *
 * Accepts only an owned placement, applies shared quotas, and records a deduplicated digest.
 * No answer text is accepted. Diagnostic faults never interrupt the validation queue.
 */
export async function POST(request: Request): Promise<Response> {
  let raw: unknown;
  try {
    raw = await readBoundedJson(request, MAX_BEACON_BODY_BYTES);
  } catch (error) {
    if (error instanceof RequestBodyTooLarge) return json({ status: "invalid" }, 413);
    return json({ status: "invalid" }, 400);
  }

  try {
    getServerEnv();
    const { operationalEvents, batches } = createSupabaseRepositories();
    const status = await recordOwnedRetryBeacon(raw, {
      batches,
      throttle: sharedPublicThrottle,
      origin: resolveOriginKey((name) => request.headers.get(name)),
      record: (dedupeMaterial) =>
        safeRecordOperationalSignal(
          {
            events: operationalEvents,
            webhookUrl: getOpsWebhookUrl(),
            log: (message, error) => console.error(`[sadino:ops] ${message}`, error),
          },
          "retry_exhausted",
          dedupeMaterial,
        ),
    });
    if (status === "invalid") return json({ status }, 400);
    if (status === "refused") return json({ status }, 403);
    if (status === "throttled") return json({ status }, 429);
  } catch (error) {
    // The beacon is diagnostic: a deployment with no database, or any failure building the
    // recorder's dependencies, degrades to the existing log rather than a 500.
    console.error("[sadino:ops] retry-exhaustion beacon was not recorded", error);
  }
  return json({ status: "recorded" }, 200);
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}
