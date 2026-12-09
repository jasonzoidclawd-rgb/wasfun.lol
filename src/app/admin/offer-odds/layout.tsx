import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import "@/styles/globals.css";

export default async function OfferOddsLayout({ children }: { children: ReactNode }) {
  const messages = await getMessages({ locale: "zh-TW" });
  return (
    <html lang="zh-TW" className="dark">
      <body>
        <NextIntlClientProvider locale="zh-TW" messages={{ auth: messages.auth }}>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
