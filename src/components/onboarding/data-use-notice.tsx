import { CONSENT_NOTICE } from "@/lib/validators/consent";

/** The same versioned notice is visible before enrollment and on the introduction. */
export function DataUseNotice() {
  return (
    <section aria-labelledby="research-data-use" className="flex flex-col gap-4">
      <h2 id="research-data-use" className="text-heading">
        How your data will be used
      </h2>
      {CONSENT_NOTICE.map((paragraph) => (
        <p key={paragraph} className="text-small text-ink-muted max-w-prose">
          {paragraph}
        </p>
      ))}
    </section>
  );
}
