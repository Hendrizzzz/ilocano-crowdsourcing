import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans } from "next/font/google";

import "@/styles/globals.css";

import { NightRoot } from "@/components/night/night-root";
import { translatorFor } from "@/lib/i18n/copy";

const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
});

export async function generateMetadata(): Promise<Metadata> {
  const t = translatorFor("en");

  return {
    title: {
      default: t("meta.siteTitle"),
      // The separator and the product name are the SAME in both languages, so they are literals
      // rather than two more catalog keys that could not differ.
      template: "%s · Sadino",
    },
    description: t("meta.siteDescription"),
    applicationName: "Sadino",
    // This is a research data-collection tool. It must not be indexed or archived by accident
    // while the protocol is still being pilot-validated.
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Draw under the notch and home indicator; the screens pad themselves with env(safe-area-inset-*).
  viewportFit: "cover",
  // The pinned footer sits above the on-screen keyboard on Chrome/Android (iOS Safari differs).
  interactiveWidget: "resizes-content",
  // Pinch-zoom stays enabled: disabling it would fail WCAG 1.4.4.
  maximumScale: 5,
  themeColor: "#07090d",
  colorScheme: "dark",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = "en" as const;
  const t = translatorFor(locale);

  return (
    <html lang={locale} className={plex.variable}>
      <body className="min-h-[100dvh] antialiased">
        <NightRoot skipLabel={t("skipToContent")}>{children}</NightRoot>
      </body>
    </html>
  );
}
