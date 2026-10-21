import { CONSENT_NOTICE } from "@/lib/validators/consent";
import { Card } from "@/components/ui/card";

/** The same versioned notice is visible before enrollment and on the introduction. */
export function DataUseNotice({ layout = "columns" }: { readonly layout?: "columns" | "rows" }) {
  return (
    <Card
      as="section"
      tone="raised"
      padding="none"
      aria-labelledby="research-data-use"
      className="overflow-hidden"
    >
      <div className="bg-accent border-ink border-b-2 px-6 py-6 sm:px-8 sm:py-8">
        <h2 id="research-data-use" className="text-title text-paper max-w-2xl text-balance">
          How your data will be used
        </h2>
      </div>
      <div
        className={
          layout === "columns"
            ? "divide-ink grid divide-y-2 lg:grid-cols-3 lg:divide-x-2 lg:divide-y-0"
            : "divide-ink grid divide-y-2"
        }
      >
        {CONSENT_NOTICE.map((paragraph, index) => (
          <div
            key={paragraph}
            className={
              layout === "rows"
                ? "grid gap-4 p-6 sm:grid-cols-[9rem_1fr] sm:gap-6 sm:p-8"
                : "flex flex-col gap-4 p-6 sm:p-8"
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
