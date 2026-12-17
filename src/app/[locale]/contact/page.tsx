import type { Metadata } from "next";
import { getStatsProvider, providerMessageKey } from "@/lib/data/stats-provider";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LegalArticle, LegalSection } from "@/components/legal/LegalArticle";
import { CONTACT_EMAIL } from "@/lib/site";
import { communityLinks } from "@/lib/community/channels";
import { Link } from "@/i18n/navigation";
import { pageMetadata } from "@/lib/seo/page-metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "contact" });
  return pageMetadata({ locale, path: "/contact", title: t("title"), description: t("aboutBody") });
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("contact");
  const tf = await getTranslations("footer");
  const discordHref = communityLinks(locale).find((c) => c.channel === "discord")?.href;

  return (
    <LegalArticle title={t("title")} intro={t("aboutBody")}>
      <LegalSection heading={t("contactTitle")}>
        <p>{t("contactBody")}</p>
        <p className="mt-3">
          {t("formIntro")}{" "}
          <Link href="/feedback" className="font-medium text-[var(--color-neon-primary)] hover:underline">
            {t("formLink")}
          </Link>
        </p>
        {discordHref ? (
          <p className="mt-3">
            {t("discordIntro")}{" "}
            <a
              href={discordHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--color-neon-primary)] hover:underline"
            >
              {t("discordLink")}
            </a>
          </p>
        ) : null}
        <p className="mt-3">
          <span className="text-[var(--color-text-muted)]">{t("emailLabel")}: </span>
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="font-medium text-[var(--color-neon-primary)] hover:underline"
          >
            {CONTACT_EMAIL}
          </a>
        </p>
        <p className="mt-2 text-xs text-[var(--color-text-muted)]">{t("responseNote")}</p>
      </LegalSection>

      <LegalSection heading={t("dataTitle")}>{t(providerMessageKey("dataBody", getStatsProvider()))}</LegalSection>

      <LegalSection heading={t("relatedTitle")}>
        <p className="flex flex-wrap gap-x-5 gap-y-2">
          <Link href="/about" className="font-medium text-[var(--color-neon-primary)] hover:underline">
            {tf("about")}
          </Link>
          <Link href="/privacy" className="font-medium text-[var(--color-neon-primary)] hover:underline">
            {tf("privacy")}
          </Link>
          <Link href="/terms" className="font-medium text-[var(--color-neon-primary)] hover:underline">
            {tf("terms")}
          </Link>
        </p>
      </LegalSection>
    </LegalArticle>
  );
}
