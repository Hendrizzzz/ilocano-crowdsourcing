import type { Metadata } from "next";
import Link from "next/link";

import { linkButtonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { translatorFor } from "@/lib/i18n/copy";

export async function generateMetadata(): Promise<Metadata> {
  const t = translatorFor("en");

  return { title: t("notFound.meta.title") };
}

export default async function NotFound() {
  const locale = "en" as const;
  const t = translatorFor(locale);

  return (
    <main
      id="main"
      className="mx-auto flex min-h-[100dvh] w-full max-w-2xl flex-col justify-center gap-6 px-5 py-16 sm:px-8"
    >
      <p className="label-meta text-accent">Error 404</p>
      <h1 className="text-title">{t("notFound.title")}</h1>

      <Card>
        <p className="text-small text-ink-muted">{t("notFound.body")}</p>
        <div className="mt-5">
          {/* A real link, not a disabled button: it navigates and it takes Enter. */}
          <Link href="/" className={linkButtonClasses()}>
            {t("notFound.cta")}
          </Link>
        </div>
      </Card>
    </main>
  );
}
