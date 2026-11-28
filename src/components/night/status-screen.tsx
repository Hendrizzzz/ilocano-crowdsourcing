import type { ReactNode } from "react";

import { StageScreen } from "@/components/night/stage-screen";
import type { BackdropScene } from "@/lib/presentation/place-photo";

export interface StatusScreenProps {
  readonly kicker?: string;
  readonly title: string;
  readonly body?: string;
  /** The single action, already styled (`sd-cta`), or nothing. */
  readonly action?: ReactNode;
  readonly scene?: BackdropScene;
  /** Announce the screen as an alert (a failure) rather than leaving it static. */
  readonly alert?: boolean;
  /** `h2` when the page already carries its own `h1` (the validation shell). */
  readonly heading?: "h1" | "h2";
}

/**
 * The glass status card: optional kicker, heading, body and at most one button. One layout for
 * every full-screen outcome that is not a sentence (closed, too many tries, nothing left, 404…).
 */
export function StatusScreen({
  kicker,
  title,
  body,
  action,
  scene = "hero",
  alert = false,
  heading: Heading = "h1",
}: StatusScreenProps) {
  return (
    <>
      <StageScreen screen="status" scene={scene} />
      <div className="sd-main" role={alert ? "alert" : undefined}>
        <div className="sd-hd">
          {kicker ? <p className="sd-kick">{kicker}</p> : null}
          <Heading className="st">{title}</Heading>
          {body ? <p className="sd-sub st">{body}</p> : null}
        </div>
        {action ? <div className="sd-acts">{action}</div> : null}
      </div>
    </>
  );
}
