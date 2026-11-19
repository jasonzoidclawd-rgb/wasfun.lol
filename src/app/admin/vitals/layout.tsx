import type { ReactNode } from "react";
import localFont from "next/font/local";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import "@/styles/globals.css";

const barlow = localFont({ src: [
  { path: "../../../../public/fonts/barlow-400.woff2", weight: "400" },
  { path: "../../../../public/fonts/barlow-600.woff2", weight: "600" },
  { path: "../../../../public/fonts/barlow-700.woff2", weight: "700" },
], variable: "--font-vitals-body", display: "swap" });
const condensed = localFont({
  src: "../../../../public/fonts/barlow-condensed-700.woff2",
  variable: "--font-vitals-number", display: "swap",
});

export default async function VitalsLayout({ children }: { children: ReactNode }) {
  const messages = await getMessages({ locale: "en" });
  return (
    <html lang="en" className={`dark ${barlow.variable} ${condensed.variable}`}>
      <body>
        <NextIntlClientProvider locale="en" messages={{ auth: messages.auth }}>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
