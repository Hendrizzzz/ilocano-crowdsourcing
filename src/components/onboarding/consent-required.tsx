import Link from "next/link";

import { translatorFor } from "@/lib/i18n/copy";

/** A screened attempt keeps its identity while its participant reviews the notice. */
export function ConsentRequired() {
  const t = translatorFor("en");
  return (
    <section className="sd-notice" aria-labelledby="consent-required-heading">
      <h2 id="consent-required-heading">{t("consent.heading")}</h2>
      <p>{t("consent.onward")}</p>
      <Link href="/start" className="sd-lnk">
        {t("consent.cta")}
      </Link>
    </section>
  );
}
