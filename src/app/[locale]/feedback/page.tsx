import { ClientMessages } from "@/components/i18n/ClientMessages";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { FeedbackForm } from "@/components/feedback/FeedbackForm";
import { feedbackEmailEnabled, feedbackEnabled, feedbackPublicEnabled } from "@/lib/feedback/store";
import { communityLinks } from "@/lib/community/channels";
import { NOINDEX } from "@/lib/seo/indexing";
import { pageMetadata } from "@/lib/seo/page-metadata";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "feedback" });
  return { ...pageMetadata({ locale, path: "/feedback", title: t("title"), description: t("lead") }), robots: NOINDEX };
}

/**
 * "Help us improve": the visitor's report form. Reports become issues in the
 * private repository (src/lib/feedback); the visitor sees only this page and
 * the thank-you page. A server that cannot store reports shows the Discord
 * invite instead of a form that could not send (hello@ has no mail server).
 */
export default async function FeedbackPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("feedback");
  const tn = await getTranslations("nav");
  const discord = communityLinks(locale).find((link) => link.channel === "discord")!.href;
  return (
    <ClientMessages scope="feedback"><section className="mx-auto max-w-[1100px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
      <div className="bc-kicker">{tn("tools")}</div>
      <h1 className="mt-2.5 font-display text-[clamp(40px,7vw,84px)] font-extrabold uppercase leading-[.9] text-[var(--color-text-primary)]">
        {t("title")}
      </h1>
      <p className="bc-lead mt-4 max-w-[640px]">{t("lead")}</p>
      {feedbackEnabled() ? (
        <FeedbackForm offerEmail={feedbackEmailEnabled()} offerPublic={feedbackPublicEnabled()} />
      ) : (
        <p className="bc-card mt-8 max-w-[720px] p-6 text-[15.5px] leading-normal text-[var(--color-text-secondary)]">
          {t("unavailable")}{" "}
          <a href={discord} rel="noopener" target="_blank" className="font-medium text-[var(--color-neon-primary)] hover:underline">
            Discord
          </a>
        </p>
      )}
    </section></ClientMessages>
  );
}
