import type { Metadata } from "next";

import { ValidationPageShell } from "@/components/validation/validation-page-shell";
import { translatorFor } from "@/lib/i18n/copy";

import { StartBatch } from "./start-batch";

export async function generateMetadata(): Promise<Metadata> {
  const locale = "en" as const;
  const t = translatorFor(locale);
  return { title: t("validate.meta.title"), description: t("validate.meta.description") };
}

export default async function ValidateIndexPage() {
  const locale = "en" as const;
  const t = translatorFor(locale);

  return (
    <ValidationPageShell title={t("validate.meta.title")}>
      <StartBatch locale={locale} />
    </ValidationPageShell>
  );
}
