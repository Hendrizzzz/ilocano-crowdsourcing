import { createHash } from "node:crypto";

/**
 * Shared throttle contract and deterministic in-memory test model.
 * Production uses the server-only database implementation in lib/security/public-throttle.
 * These local windows support existing isolated pacing tests; production quotas are defined
 * in the forward security migration and verified against real PostgreSQL.
 */
export type PublicThrottleAction =
  | "resume"
  | "session_open"
  | "enroll"
  | "allocate"
  | "submit"
  | "next_entry"
  | "checkpoint"
  | "beacon";

interface ThrottleBucketSpec {
  /** How many allowed checks fit in one window. */
  readonly limit: number;
  /** Window length, in seconds. */
  readonly windowSeconds: number;
}

interface ActionThrottleSpec {
  readonly origin: ThrottleBucketSpec;
  /**
   * The per-actor bucket, absent when the action has no actor to scope to.
   * The actor is whatever unguessable client-supplied value names the caller:
   * the attempt identifier for `resume`/`session_open`/`allocate`, the batch
   * capability for `submit`. `enroll` has none — no identity exists yet —
   * so it carries an origin bucket only.
   */
  readonly actor?: ThrottleBucketSpec;
}

const ACTION_THROTTLE_SPEC: Record<PublicThrottleAction, ActionThrottleSpec> = {
  next_entry: {
    origin: { limit: 1800, windowSeconds: 300 },
    actor: { limit: 300, windowSeconds: 300 },
  },
  checkpoint: {
    origin: { limit: 1800, windowSeconds: 300 },
    actor: { limit: 300, windowSeconds: 300 },
  },
  beacon: { origin: { limit: 120, windowSeconds: 300 }, actor: { limit: 10, windowSeconds: 300 } },
  // A human resumes about once per visit; thirty attempts per five minutes
  // per identity and sixty per origin per five minutes never binds one,
  // while a prober sweeping identifiers exhausts the origin bucket in a
  // minute and then waits out the window for every further guess.
  resume: {
    origin: { limit: 60, windowSeconds: 300 },
    actor: { limit: 30, windowSeconds: 300 },
  },
  // A session open happens once per page load, plus refreshes and retries.
  // Generous by a factor no human reaches by refreshing: one hundred twenty
  // per identity and three hundred per origin per five minutes.
  session_open: {
    origin: { limit: 300, windowSeconds: 300 },
    actor: { limit: 120, windowSeconds: 300 },
  },
  // Enrollment mints one validator row per accepted call and happens once per
  // browser session for a human. Thirty per origin per five minutes admits a
  // classroom behind one NAT while stopping a script minting junk rows.
  enroll: {
    origin: { limit: 30, windowSeconds: 300 },
  },
  // One allocation RPC plus reads per accepted call, about once per batch
  // (minutes of answering) for a human. Mirrors the `resume` shape: sixty
  // per origin and twenty per attempt per five minutes.
  allocate: {
    origin: { limit: 60, windowSeconds: 300 },
    actor: { limit: 20, windowSeconds: 300 },
  },
  // Five saves per batch plus retries and already-recorded replays per human.
  // Thirty per batch capability and three hundred per origin per five minutes
  // admit a NAT classroom submitting concurrently while stopping a flood.
  submit: {
    origin: { limit: 300, windowSeconds: 300 },
    actor: { limit: 30, windowSeconds: 300 },
  },
};

/** The bucket every check with no usable origin signal shares. */
export const PUBLIC_THROTTLE_NO_ORIGIN = "no-origin-signal";

/**
 * The narrow capability the gated paths need: one predicate, no state
 * handle, no counts. A caller that can only ask "may this check proceed"
 * cannot read how full a bucket is, which is what keeps the throttle from
 * becoming a second oracle for "am I being limited right now".
 */
export interface PublicThrottle {
  /**
   * True when the check may proceed. An allowed check CONSUMES one unit from
   * the origin bucket and, where the action has one, from the actor bucket; a
   * refused one consumes nothing, so refusal never extends its own window.
   *
   * `actorRaw` is the unguessable client-supplied value naming the caller
   * (attempt identifier, or batch capability for `submit`), hashed inside
   * like every other key component. Actions without an actor bucket ignore
   * it; callers of those actions pass none.
   */
  check(
    action: PublicThrottleAction,
    originRaw: string,
    actorRaw?: string,
  ): boolean | Promise<boolean>;
}

/** SHA-256 hex of one raw key component. Raw values never reach the table. */
function hashedComponent(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

function bucketKey(action: PublicThrottleAction, scope: "origin" | "actor", raw: string): string {
  return `${action}:${scope}:${hashedComponent(raw)}`;
}

/**
 * Builds a throttle over an injected clock, so every window edge is
 * assertable without waiting out a real five minutes.
 *
 * `nowMs` defaults to the real clock for production; tests pass a manual
 * one. The store is created per instance and never shared between them,
 * which is also what keeps one test's bursts out of another's.
 */
/** Deterministic local model for unit tests; production imports the shared database implementation. */
export function createPublicThrottle(nowMs: () => number = () => Date.now()): {
  check(action: PublicThrottleAction, originRaw: string, actorRaw?: string): boolean;
} {
  const hits = new Map<string, number[]>();

  function recent(key: string, windowMs: number, now: number): number[] {
    const kept = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
    if (kept.length === 0) hits.delete(key);
    else hits.set(key, kept);
    return kept;
  }

  return {
    check(action, originRaw, actorRaw): boolean {
      const spec = ACTION_THROTTLE_SPEC[action];
      const now = nowMs();
      const originKey = bucketKey(action, "origin", originRaw);
      const originWindowMs = spec.origin.windowSeconds * 1000;

      const originHits = recent(originKey, originWindowMs, now);
      if (originHits.length >= spec.origin.limit) return false;

      let actorHits: number[] | null = null;
      let actorKey = "";
      if (spec.actor !== undefined) {
        // An action WITH an actor bucket and no actor value supplied is a
        // caller bug, not a free pass: refusing closed keeps an unwired call
        // site from pacing nothing while appearing paced.
        if (actorRaw === undefined) return false;
        actorKey = bucketKey(action, "actor", actorRaw);
        const actorWindowMs = spec.actor.windowSeconds * 1000;
        actorHits = recent(actorKey, actorWindowMs, now);
        if (actorHits.length >= spec.actor.limit) return false;
      }

      originHits.push(now);
      hits.set(originKey, originHits);
      if (actorHits !== null) {
        actorHits.push(now);
        hits.set(actorKey, actorHits);
      }
      return true;
    },
  };
}
