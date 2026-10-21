import { CONSENT_NOTICE } from "@/lib/validators/consent";
import { Card } from "@/components/ui/card";

/** The same versioned notice is visible before enrollment and on the introduction. */
export function DataUseNotice({ layout = "columns" }: { readonly layout?: "columns" | "rows" }) {
  return (
    <Card
      as="section"
      tone="accent"
      padding="lg"
      aria-labelledby="research-data-use"
      className="flex flex-col gap-8"
    >
      <h2 id="research-data-use" className="text-title max-w-xl text-balance">
        How your data will be used
      </h2>
      <div className={layout === "columns" ? "grid gap-8 lg:grid-cols-3 lg:gap-10" : "grid gap-8"}>
        {CONSENT_NOTICE.map((paragraph, index) => (
          <div
            key={paragraph}
            className={
              layout === "rows"
                ? "grid gap-3 sm:grid-cols-[9rem_1fr] sm:gap-6"
                : "flex flex-col gap-3"
            }
          >
            <h3 className="text-heading">{["The purpose", "Who uses it", "Your choice"][index]}</h3>
            <p className="text-small text-ink max-w-prose">{paragraph}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}
