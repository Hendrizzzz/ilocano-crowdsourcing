import { StageScreen } from "@/components/night/stage-screen";
import { ValidationPageShell } from "@/components/validation/validation-page-shell";
import { ValidationSkeleton } from "@/components/validation/validation-skeleton";
import { translatorFor } from "@/lib/i18n/copy";

export default async function ValidateBatchLoading() {
  const locale = "en" as const;
  const t = translatorFor(locale);
  return (
    <ValidationPageShell title={t("validate.meta.title")}>
      <StageScreen screen="loading" scene="neutral" />
      <ValidationSkeleton />
    </ValidationPageShell>
  );
}
