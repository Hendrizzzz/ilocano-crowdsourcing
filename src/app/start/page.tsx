import { DataUseNotice } from "@/components/onboarding/data-use-notice";
import type { Metadata } from "next";

import { Card } from "@/components/ui/card";
import { translatorFor } from "@/lib/i18n/copy";

import { ScreeningForm } from "./screening-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = translatorFor("en");

  return {
    title: t("start.meta.title"),
    description: t("start.meta.description"),
  };
}

export default async function StartPage() {
  const locale = "en" as const;
  const t = translatorFor(locale);

  return (
    <>
      <main id="main" className="mx-auto w-full max-w-3xl px-5 sm:px-8">
        <section className="flex flex-col gap-6 py-8 sm:py-12">
          <div>
            <h1 className="text-title">{t("common.beforeYouStart")}</h1>
            <p className="text-lead text-ink-muted mt-3 max-w-2xl">{t("start.lead")}</p>
          </div>

          <Card tone="inset">
            <DataUseNotice />
          </Card>

          <Card tone="raised" className="flex flex-col gap-2 p-6">
            <ScreeningForm locale={locale} />
          </Card>
        </section>
      </main>
    </>
  );
}
