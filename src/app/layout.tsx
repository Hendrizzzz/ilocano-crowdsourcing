import type { Metadata, Viewport } from "next";
import { Archivo, JetBrains_Mono, Public_Sans } from "next/font/google";

import "@/styles/globals.css";

import { translatorFor } from "@/lib/i18n/copy";

const archivo = Archivo({
  subsets: ["latin"],
  variable: "--font-archivo",
  display: "swap",
  fallback: ["Helvetica Neue", "Arial", "sans-serif"],
});

const publicSans = Public_Sans({
  subsets: ["latin"],
  variable: "--font-public-sans",
  display: "swap",
  fallback: ["Helvetica Neue", "Arial", "sans-serif"],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
  fallback: ["ui-monospace", "Menlo", "monospace"],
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
  // Pinch-zoom stays enabled: disabling it would fail WCAG 1.4.4.
  maximumScale: 5,
  themeColor: "#f4efe4",
  colorScheme: "light",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = "en" as const;
  const t = translatorFor(locale);

  return (
    <html
      lang={locale}
      className={`${archivo.variable} ${publicSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="paper-grain min-h-[100dvh] antialiased">
        <a
          href="#main"
          className="label-meta focus:rounded-control focus:border-ink focus:bg-paper-raised focus:shadow-brutal-sm sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:border-2 focus:px-4 focus:py-3"
        >
          {t("skipToContent")}
        </a>
        <header className="border-ink bg-paper-raised h-16 border-b-2">
          <div className="mx-auto flex h-full w-full max-w-6xl items-center gap-3 px-5 sm:px-8">
            <p className="font-display text-body text-ink flex items-center gap-3 font-bold tracking-widest uppercase">
              <span aria-hidden="true" className="text-accent">
                ●
              </span>
              Sadino
            </p>
          </div>
        </header>

        <div className="relative z-0">{children}</div>
      </body>
    </html>
  );
}
