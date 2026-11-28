import { ScreeningForm } from "@/app/start/screening-form";
import { LandingAction } from "@/components/onboarding/resume-validator";

/**
 * The welcome screen: the level question and the agreement in one place. A participant whose
 * browser already holds an attempt sees "Welcome back" with a continue control instead, which
 * resumes it; `/start` always shows the form.
 */
export default async function HomePage() {
  const locale = "en" as const;

  return <LandingAction locale={locale} fallback={<ScreeningForm locale={locale} />} />;
}
