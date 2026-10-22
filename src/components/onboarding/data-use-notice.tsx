import { CONSENT_NOTICE } from "@/lib/validators/consent";
import { Card } from "@/components/ui/card";

/** The same versioned notice is visible before enrollment and on the introduction. */
export function DataUseNotice() {
  return (
    <Card
      as="section"
      tone="raised"
      padding="lg"
      aria-labelledby="research-data-use"
      className="mx-auto w-full max-w-3xl"
    >
      <h2 id="research-data-use" className="text-heading">
        How your data will be used
      </h2>
      <div className="mt-5 space-y-5">
        {CONSENT_NOTICE.map((paragraph, index) => (
          <p key={paragraph} className="text-small text-ink-muted">
            <strong className="text-ink font-semibold">
              {["The purpose.", "Who uses it.", "Your choice."][index]}
            </strong>{" "}
            {paragraph}
          </p>
        ))}
      </div>
    </Card>
  );
}
