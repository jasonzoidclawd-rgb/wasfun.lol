import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { GuideList } from "@/components/guides/GuideList";
import { listGuides } from "@/lib/guides/catalog";
import { pageMetadata } from "@/lib/seo/page-metadata";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "guides" });
  return pageMetadata({ locale, path: "/guides", title: t("metaTitle"), description: t("metaDescription") });
}

export default async function GuidesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("guides");
  const guides = listGuides(locale);
  // a language with no guides yet lists the English ones, linked to their English pages
  const fallback = guides.length ? [] : listGuides("en");
  return (
    <div className="pb-16 pt-10">
      <header className="mb-9">
        <h1 className="bc-h1">{t("title")}</h1>
        <p className="bc-lead mt-4 max-w-[620px]">{t("lead")}</p>
      </header>
      {guides.length ? (
        <GuideList guides={guides} locale={locale} />
      ) : (
        <>
          <p className="mb-4 text-[15px] text-[var(--color-text-secondary)]">{t("otherLanguage")}</p>
          <GuideList guides={fallback} locale={locale} />
        </>
      )}
    </div>
  );
}
