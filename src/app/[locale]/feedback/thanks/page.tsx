import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { REPORT_ID_PATTERN, reportStatusPath } from "@/lib/feedback/limits";
import { pageMetadata } from "@/lib/seo/page-metadata";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "feedback" });
  return {
    ...pageMetadata({ locale, path: "/feedback/thanks", title: t("thanksTitle") }),
    robots: { index: false, follow: true },
  };
}

/** Where a sent report lands, with the link to that report's own page (`?r=<id>`). */
export default async function FeedbackThanksPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ r?: string | string[] }>;
}) {
  const { locale } = await params;
  const { r } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("feedback");
  const id = typeof r === "string" && REPORT_ID_PATTERN.test(r) ? r : null;
  return (
    <section className="mx-auto max-w-[1100px] pb-[72px] pt-[clamp(32px,5vw,52px)]">
      <h1 className="font-display text-[clamp(40px,7vw,84px)] font-extrabold uppercase leading-[.9] text-[var(--color-text-primary)]">
        {t("thanksTitle")}
      </h1>
      <p className="bc-lead mt-4 max-w-[640px]">{t("thanksBody")}</p>
      {id && (
        <p className="bc-card mt-6 max-w-[640px] p-5 text-[15.5px] leading-normal text-[var(--color-text-secondary)]">
          {t("thanksStatus")}{" "}
          <Link href={reportStatusPath(id)} className="font-medium text-[var(--color-neon-primary)] hover:underline">
            {t("thanksStatusLink")}
          </Link>
        </p>
      )}
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/" className="bc-btn bc-btn-primary">
          {t("thanksHome")}
        </Link>
        <Link href="/feedback" className="bc-btn bc-btn-ghost">
          {t("thanksAnother")}
        </Link>
      </div>
    </section>
  );
}
