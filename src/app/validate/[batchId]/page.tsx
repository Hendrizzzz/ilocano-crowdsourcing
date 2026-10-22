import { hasRetiredAttemptProof } from "@/lib/security/public-attempt";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { ValidationPageShell } from "@/components/validation/validation-page-shell";
import { resolveOriginKey } from "@/lib/admin/origin";
import { ServerEnvError } from "@/lib/env/server";
import { translatorFor } from "@/lib/i18n/copy";
import { parseBatchRouteParam } from "@/lib/validation/batch-route";
import type {
  OwnedValidationSessionRequest,
  ValidationSessionOutcome,
} from "@/lib/validation/session";
import { openOwnedValidationSession, sessionDependencies } from "@/lib/validation/session-service";
import { sharedPublicThrottle } from "@/lib/security/public-throttle";

import { OwnedSessionGate } from "./owned-session-gate";

export async function generateMetadata(): Promise<Metadata> {
  const locale = "en" as const;
  const t = translatorFor(locale);
  return { title: t("validate.meta.title"), description: t("validate.meta.description") };
}

interface ValidatePageProps {
  readonly params: Promise<{ readonly batchId: string }>;
  readonly searchParams: Promise<{ readonly [key: string]: string | string[] | undefined }>;
}

function readRequestedPosition(raw: string | string[] | undefined): number | undefined {
  if (typeof raw !== "string" || raw.trim() === "") return undefined;
  return Number(raw);
}

export default async function ValidatePage({ params, searchParams }: ValidatePageProps) {
  const { batchId: batchIdSegment } = await params;
  const query = await searchParams;
  const locale = "en" as const;
  const t = translatorFor(locale);

  const parsed = parseBatchRouteParam(batchIdSegment);

  // The environment check lives in `sessionDependencies`, and a missing deployment is a NORMAL
  // state for this route rather than a crash: the participant gets a plain explanation and nothing
  // is lost, which is the same treatment the screening form gives a missing database.
  //
  // The check still runs for a refused segment — the refusal below navigates away before any
  // lookup, so no environment read and no query runs for an address that cannot name a batch.
  // `redirectHome` is the honest sentence here: it is the same outcome a well-formed address
  // naming a batch that is not in storage produces, and this platform has no way to tell the
  // two apart that a participant would care about.
  if (!parsed.ok) {
    redirect("/");
  }

  async function openOwnedSession(
    request: OwnedValidationSessionRequest,
  ): Promise<ValidationSessionOutcome> {
    "use server";
    const jar = await headers();
    try {
      const deps = sessionDependencies();
      if (hasRetiredAttemptProof(request, "activeAttemptId")) return { status: "redirectHome" };
      return await openOwnedValidationSession(request, {
        ...deps,
        throttleContext: {
          throttle: sharedPublicThrottle,
          originKey: resolveOriginKey((name) => jar.get(name)),
          log: (line) => console.info(`[sadino:abuse] ${line}`),
        },
      });
    } catch (error) {
      if (!(error instanceof ServerEnvError)) throw error;
      return { status: "failed", reason: "not_configured" };
    }
  }

  const gateRequest = {
    batchId: parsed.batchId,
    position: readRequestedPosition(query["position"]),
  };

  return (
    <ValidationPageShell
      title={t("validate.meta.title")}
      /*
       * The heading stays on every state now, including the finished one the old route hid it
       * on: the server no longer knows which state the gate will prove into, so there is no
       * longer a server-known finished branch to hide it for. The finished card below says
       * where the participant is; the heading says what the place is.
       */
    >
      <OwnedSessionGate
        locale={locale}
        batchId={gateRequest.batchId}
        position={gateRequest.position}
        openSession={openOwnedSession}
      />
    </ValidationPageShell>
  );
}
