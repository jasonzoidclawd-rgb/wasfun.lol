import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { isSupportedLocale } from "@/i18n/routing";
import { PRERENDERED_LOCALES } from "@/i18n/locales";
import { SITE_NAME, SITE_URL, searchVerification } from "@/lib/site";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { Navbar } from "@/components/ui/Navbar";
import { MobileTabBar } from "@/components/ui/MobileTabBar";
import { NavigationProgress } from "@/components/ui/NavigationProgress";
import { RegisterServiceWorker } from "@/components/ui/RegisterServiceWorker";
import { ConsentManager } from "@/components/ads/ConsentManager";
import { AnalyticsRuntime } from "@/components/analytics/AnalyticsRuntime";
import { Analytics } from "@vercel/analytics/next";
import { Footer } from "@/components/ui/Footer";
import "@/styles/globals.css";

// Latin UI fonts (Broadcast): Barlow Condensed for display type, Barlow for
// body text, Inter only for the pre-v3 tier badges. CJK locales fall through to
// the platform CJK stack defined in globals.css (PingFang / JhengHei / Noto
// Sans CJK), so we don't ship CJK webfonts.
// inter-latin.woff2 is subset to Latin-1 plus common punctuation, with the
// wght axis cut to the two weights .tier-label/.tier-mini use (600-700) and
// opsz pinned at 14 (the badges render at 11-12px), so it is ~24KB instead
// of the 352KB full variable font. Still not preloaded: `swap` shows the
// badge text from the fallback while it loads.
const inter = localFont({
  src: "../../../public/fonts/inter-latin.woff2",
  weight: "600 700",
  display: "swap",
  variable: "--font-inter",
  preload: false,
});
const barlow = localFont({
  src: [
    { path: "../../../public/fonts/barlow-400.woff2", weight: "400" },
    { path: "../../../public/fonts/barlow-500.woff2", weight: "500" },
    { path: "../../../public/fonts/barlow-600.woff2", weight: "600" },
    { path: "../../../public/fonts/barlow-700.woff2", weight: "700" },
  ],
  display: "swap",
  variable: "--font-barlow",
});
const barlowCondensed = localFont({
  src: [
    { path: "../../../public/fonts/barlow-condensed-500.woff2", weight: "500" },
    { path: "../../../public/fonts/barlow-condensed-600.woff2", weight: "600" },
    { path: "../../../public/fonts/barlow-condensed-700.woff2", weight: "700" },
    { path: "../../../public/fonts/barlow-condensed-800.woff2", weight: "800" },
  ],
  display: "swap",
  variable: "--font-barlow-condensed",
});

// Barlow's Latin-1 files above lack the letters of Polish, Turkish, Czech and
// Vietnamese (ł, ş, ğ, ạ, ư...). These subsets carry them, scoped by
// unicode-range so a page only downloads them when it shows such a letter.
// No metric fallback: a fallback face here would shadow the Latin-1 files.
// next/font needs literal options, so each range is written out in place.
const barlowLatinExt = localFont({
  src: [
    { path: "../../../public/fonts/barlow-latin-ext-400.woff2", weight: "400" },
    { path: "../../../public/fonts/barlow-latin-ext-500.woff2", weight: "500" },
    { path: "../../../public/fonts/barlow-latin-ext-600.woff2", weight: "600" },
    { path: "../../../public/fonts/barlow-latin-ext-700.woff2", weight: "700" },
  ],
  display: "swap",
  variable: "--font-barlow-latin-ext",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF" }],
});
const barlowVietnamese = localFont({
  src: [
    { path: "../../../public/fonts/barlow-vietnamese-400.woff2", weight: "400" },
    { path: "../../../public/fonts/barlow-vietnamese-500.woff2", weight: "500" },
    { path: "../../../public/fonts/barlow-vietnamese-600.woff2", weight: "600" },
    { path: "../../../public/fonts/barlow-vietnamese-700.woff2", weight: "700" },
  ],
  display: "swap",
  variable: "--font-barlow-vietnamese",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" }],
});
const barlowCondensedLatinExt = localFont({
  src: [
    { path: "../../../public/fonts/barlow-condensed-latin-ext-500.woff2", weight: "500" },
    { path: "../../../public/fonts/barlow-condensed-latin-ext-600.woff2", weight: "600" },
    { path: "../../../public/fonts/barlow-condensed-latin-ext-700.woff2", weight: "700" },
    { path: "../../../public/fonts/barlow-condensed-latin-ext-800.woff2", weight: "800" },
  ],
  display: "swap",
  variable: "--font-barlow-condensed-latin-ext",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF" }],
});
const barlowCondensedVietnamese = localFont({
  src: [
    { path: "../../../public/fonts/barlow-condensed-vietnamese-500.woff2", weight: "500" },
    { path: "../../../public/fonts/barlow-condensed-vietnamese-600.woff2", weight: "600" },
    { path: "../../../public/fonts/barlow-condensed-vietnamese-700.woff2", weight: "700" },
    { path: "../../../public/fonts/barlow-condensed-vietnamese-800.woff2", weight: "800" },
  ],
  display: "swap",
  variable: "--font-barlow-condensed-vietnamese",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" }],
});

// Languages outside PRERENDERED_LOCALES render on first visit; unknown
// params still 404 through the page's own notFound().
export const dynamicParams = true;

// Generate static params for all locales (enables static rendering)
export function generateStaticParams() {
  return PRERENDERED_LOCALES.map((locale) => ({ locale }));
}

// Dynamic metadata per locale
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();

  const t = await getTranslations({ locale, namespace: "metadata" });
  // The home page's own title, branded like every other page's.
  const title = `${t("title")} | ${SITE_NAME}`;
  const description = t("description");

  const page = pageMetadata({ locale, path: "/", title, description });

  return {
    ...page,
    metadataBase: new URL(SITE_URL),
    // Page titles already name the mode; a short brand suffix keeps search
    // results from cutting the page's own words off.
    title: {
      template: `%s | ${SITE_NAME}`,
      default: title,
    },
    manifest: "/manifest.json",
    icons: {
      icon: [
        { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
    },
    verification: searchVerification(),
    appleWebApp: {
      capable: true,
      statusBarStyle: "black-translucent",
      title: SITE_NAME,
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0a10",
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();

  // Enable static rendering for this layout
  setRequestLocale(locale);

  // Load all messages for client components
  const messages = await getMessages();
  const tm = await getTranslations({ locale, namespace: "membership" });
  const tmeta = await getTranslations({ locale, namespace: "metadata" });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: SITE_URL,
    description: tmeta("description"),
    inLanguage: locale,
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
    },
  };

  return (
    <html lang={locale} className={`dark ${inter.variable} ${barlow.variable} ${barlowCondensed.variable} ${barlowLatinExt.variable} ${barlowVietnamese.variable} ${barlowCondensedLatinExt.variable} ${barlowCondensedVietnamese.variable}`}>
      <body className="min-h-screen bg-[var(--color-bg-primary)] text-[var(--color-text-primary)]">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
        />
        {/* Champion icons are preloaded from this origin on several pages; without a hint
            the first request pays a full DNS+TLS round trip before it can start. No
            crossOrigin: the icons are plain no-CORS <img>/preload requests, and a CORS-mode
            preconnect opens a separate anonymous connection they never reuse. */}
        <link rel="preconnect" href="https://raw.communitydragon.org" />
        <NextIntlClientProvider messages={messages}>
          <NavigationProgress />
          <RegisterServiceWorker />
          <Navbar />
          <main className="mx-auto max-w-[1400px] px-[clamp(16px,4vw,28px)] pb-[calc(84px+env(safe-area-inset-bottom))] md:pb-0">
            {children}
          </main>
          <Footer />
          <MobileTabBar />
          <AnalyticsRuntime />
          {/* Visitor counting (owner decision 2026-10-09): Vercel Web Analytics
              sets no cookies and stores no personal data, so it runs without
              the ad consent banner. It records nothing until Web Analytics is
              enabled for the project in Vercel. */}
          <Analytics />
          <ConsentManager
            copy={{
              title: tm("consentTitle"),
              body: tm("consentBody"),
              accept: tm("consentAccept"),
              decline: tm("consentDecline"),
              privacyLink: tm("privacyLink"),
            }}
          />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
