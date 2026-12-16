import type { Metadata } from "next";
import { getStatsProvider, providerMessageKey } from "@/lib/data/stats-provider";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LegalArticle, LegalSection } from "@/components/legal/LegalArticle";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { GearLinks } from "@/components/legal/GearLinks";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "about" });
  return pageMetadata({ locale, path: "/about", title: t("title"), description: t("intro") });
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("about");
  const tf = await getTranslations("footer");

  return (
    <LegalArticle title={t("title")} intro={t("intro")}>
      <LegalSection heading={t("whatTitle")}>{t("whatBody")}</LegalSection>
      <LegalSection heading={t("editorialTitle")}>
        <p>{t("editorialBody")}</p>
        <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
          <Link href="/guides" className="font-medium text-[var(--color-neon-primary)] hover:underline">
            {t("editorialGuidesLink")}
          </Link>
          <Link href="/augments" className="font-medium text-[var(--color-neon-primary)] hover:underline">
            {t("editorialAugmentsLink")}
          </Link>
          <Link href="/patch-notes" className="font-medium text-[var(--color-neon-primary)] hover:underline">
            {t("editorialPatchNotesLink")}
          </Link>
        </p>
      </LegalSection>
      <LegalSection heading={t("dataTitle")}>{t(providerMessageKey("dataBody", getStatsProvider()))}</LegalSection>
      <LegalSection heading={t("fundingTitle")}>
        <p>{t("fundingBody")}</p>
      </LegalSection>
      <LegalSection heading={t("disclaimerTitle")}>
        <p>{tf("riotDisclaimer")}</p>
      </LegalSection>
      <GearLinks locale={locale} />
      <LegalSection heading={t("contactTitle")}>
        <p>{t("contactBody")}</p>
        <p className="mt-3">
          <Link
            href="/contact"
            className="font-medium text-[var(--color-neon-primary)] hover:underline"
          >
            {t("contactLink")}
          </Link>
        </p>
      </LegalSection>
    </LegalArticle>
  );
}
