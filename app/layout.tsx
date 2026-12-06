import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { getDict } from "@/src/lib/i18n/server";

export const metadata: Metadata = {
  title: { default: "B-Side Circle", template: "%s · B-Side Circle" },
  description: "AI-native community discovery for the GTA · 发现生活的另一面",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { themeColor: "#b4532a", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { locale, t } = await getDict();
  return (
    <html lang={locale === "zh-CN" ? "zh-Hans" : "en-CA"} className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <SiteHeader />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
        <footer className="border-t border-border py-6 text-center text-xs text-muted">
          <p>{t.brand} · {t.tagline}</p>
          <p className="mt-1">{t.ai.disclaimer}</p>
        </footer>
      </body>
    </html>
  );
}
