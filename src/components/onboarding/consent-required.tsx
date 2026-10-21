import Link from "next/link";
import { Card } from "@/components/ui/card";
import { translatorFor } from "@/lib/i18n/copy";

/** A screened attempt keeps its identity while its participant reviews the notice. */
export function ConsentRequired() {
  const t = translatorFor("en");
  return (
    <Card as="section" padding="lg" className="flex flex-col gap-3">
      <h2 className="text-heading">{t("consent.heading")}</h2>
      <p className="text-body text-ink-muted">{t("consent.onward")}</p>
      <Link href="/start" className="font-display font-bold underline">
        {t("consent.cta")}
      </Link>
    </Card>
  );
}
