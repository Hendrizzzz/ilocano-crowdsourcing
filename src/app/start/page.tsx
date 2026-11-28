import type { Metadata } from "next";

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
  return <ScreeningForm locale="en" />;
}
