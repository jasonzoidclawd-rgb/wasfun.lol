import { ClientMessages } from "@/components/i18n/ClientMessages";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { FeedbackForm } from "@/components/feedback/FeedbackForm";
import { feedbackEnabled } from "@/lib/feedback/github";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { CONTACT_EMAIL } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "feedback" });
  return pageMetadata({ locale, path: "/feedback", title: t("title"), description: t("lead") });
}

/**
 * "Help us improve": the visitor's report form. Reports become issues in the
 * private repository (src/lib/feedback); the visitor sees only this page and
 * the thank-you page. Until the repository token is set, the page gives the
 * contact address instead of a form that could not send.
 */
export default async function FeedbackPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("feedback");
  const tn = await getTranslations("nav");
  return (
    <ClientMessages><section className="mx-auto max-w-[1100px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
      <div className="bc-kicker">{tn("tools")}</div>
      <h1 className="mt-2.5 font-display text-[clamp(40px,7vw,84px)] font-extrabold uppercase leading-[.9] text-[var(--color-text-primary)]">
        {t("title")}
      </h1>
      <p className="bc-lead mt-4 max-w-[640px]">{t("lead")}</p>
      {feedbackEnabled() ? (
        <FeedbackForm />
      ) : (
        <p className="bc-card mt-8 max-w-[720px] p-6 text-[15.5px] leading-normal text-[var(--color-text-secondary)]">
          {t("unavailable")}{" "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-[var(--color-neon-primary)] hover:underline">
            {CONTACT_EMAIL}
          </a>
        </p>
      )}
    </section></ClientMessages>
  );
}
