import type { Metadata } from "next";
import Link from "next/link";

import { StatusScreen } from "@/components/night/status-screen";
import { translatorFor } from "@/lib/i18n/copy";

export async function generateMetadata(): Promise<Metadata> {
  const t = translatorFor("en");

  return { title: t("notFound.meta.title") };
}

export default async function NotFound() {
  const t = translatorFor("en");

  return (
    <StatusScreen
      kicker={t("status.notFound.kicker")}
      title={t("notFound.title")}
      body={t("notFound.body")}
      action={
        // A real link, not a disabled button: it navigates and it takes Enter.
        <Link href="/" className="sd-cta sd-cta-link">
          {t("notFound.cta")}
        </Link>
      }
    />
  );
}
