import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { clientMessages, type ClientMessageScope } from "@/lib/i18n/client-messages";

export async function ClientMessages({ children, scope }: { children: ReactNode; scope?: ClientMessageScope }) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider messages={scope ? clientMessages(messages, scope) : messages}>
      {children}
    </NextIntlClientProvider>
  );
}
