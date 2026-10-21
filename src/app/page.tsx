import { DataUseNotice } from "@/components/onboarding/data-use-notice";
import { Card } from "@/components/ui/card";
import { LandingAction } from "@/components/onboarding/resume-validator";
import { translatorFor } from "@/lib/i18n/copy";

export default async function HomePage() {
  const locale = "en" as const;
  const t = translatorFor(locale);

  const panels = [
    {
      label: t("landing.panel.task.label"),
      title: t("landing.panel.task.title"),
      body: t("landing.panel.task.body"),
    },
    {
      label: t("landing.panel.ask.label"),
      title: t("landing.panel.ask.title"),
      body: t("landing.panel.ask.body"),
    },
    {
      label: t("landing.panel.keep.label"),
      title: t("landing.panel.keep.title"),
      body: t("landing.panel.keep.body"),
    },
  ];

  return (
    <>
      <main id="main" className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        {/* Hero ---------------------------------------------------------- */}
        <section className="border-ink flex flex-col gap-5 border-b-2 py-8 md:grid md:grid-cols-[minmax(0,1fr)_auto] md:items-end md:gap-8">
          <h1 className="text-display max-w-3xl">
            {t("landing.hero.title1")}
            <br />
            {t("landing.hero.title2")}
          </h1>

          <div className="flex flex-col items-start gap-5 md:pb-1">
            <p className="text-lead text-ink-muted">{t("landing.hero.lead")}</p>
            <LandingAction locale={locale} />
          </div>
        </section>

        {/* Panels ------------------------------------------------------- */}
        <section className="pt-8 pb-10" aria-labelledby="what-to-expect">
          <h2 id="what-to-expect" className="text-title">
            {t("landing.expectations.heading")}
          </h2>

          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3 md:gap-6">
            {panels.map((panel) => (
              <Card key={panel.label} as="article" className="flex flex-col gap-3">
                <p className="label-meta text-accent">{panel.label}</p>
                <h3 className="text-heading">{panel.title}</h3>
                <p className="text-small text-ink-muted">{panel.body}</p>
              </Card>
            ))}
          </div>
        </section>
        <div className="border-ink border-t-2 py-8 sm:py-10">
          <DataUseNotice />
        </div>
      </main>
    </>
  );
}
