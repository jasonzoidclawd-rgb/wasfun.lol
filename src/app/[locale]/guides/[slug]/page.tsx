import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { JsonLd } from "@/components/seo/JsonLd";
import { GuideBody } from "@/components/guides/GuideBody";
import { GuideList } from "@/components/guides/GuideList";
import { AdRailFrame } from "@/components/ads/AdRailFrame";
import { V3AdSlot } from "@/components/ads/V3AdSlot";
import { StatsFreshLine } from "@/components/ui/StatsFreshLine";
import { getGuide, guideParams, listGuides } from "@/lib/guides/catalog";
import { longDate } from "@/lib/guides/dates";
import { loadAugmentStats } from "@/lib/augments/broadcast-stats";
import { shortMonthDay } from "@/lib/i18n/short-date";
import { buildGuideJsonLd } from "@/lib/seo/guide";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { SITE_NAME, localizedUrl } from "@/lib/site";

// Every guide is prerendered in the languages it is written in; any other
// (locale, slug) is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return guideParams();
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const guide = getGuide(slug, locale);
  if (!guide) notFound();
  return pageMetadata({
    locale,
    path: `/guides/${slug}`,
    title: guide.title,
    description: guide.description,
    type: "article",
    locales: guide.locales,
  });
}

export default async function GuidePage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const guide = getGuide(slug, locale);
  if (!guide) notFound();
  const t = await getTranslations("guides");
  const tb = await getTranslations("bc");
  const tc = await getTranslations("common");

  const route = `/guides/${slug}`;
  const jsonLd = buildGuideJsonLd({
    url: localizedUrl(route, locale as Locale),
    homeUrl: localizedUrl("/", locale as Locale),
    guidesUrl: localizedUrl("/guides", locale as Locale),
    guidesLabel: t("title"),
    title: guide.title,
    description: guide.description,
    locale,
    published: guide.published,
    updated: guide.updated,
    siteName: SITE_NAME,
  });
  // the live tables' measurement date (null while statistics are off)
  const hasTables = guide.blocks.some((block) => block.kind === "embed");
  const stats = hasTables ? loadAugmentStats() : null;
  const others = listGuides(locale).filter((g) => g.slug !== slug).slice(0, 3);

  return (
    <AdRailFrame detailPath={route}>
      <article className="pb-16 pt-10">
        <JsonLd data={jsonLd} />
        <header className="mb-8 max-w-[72ch]">
          <Link href="/guides" className="bc-kicker hover:text-[var(--color-text-primary)]">
            ← {t("title")}
          </Link>
          <h1 className="mt-3 font-display text-[clamp(36px,5.5vw,60px)] font-extrabold uppercase leading-[.95] text-[var(--color-text-primary)]">
            {guide.title}
          </h1>
          <p className="bc-lead mt-4">{guide.description}</p>
          <p className="bc-label mt-4 flex flex-wrap gap-x-2 leading-normal">
            <time dateTime={guide.published}>{t("published", { date: longDate(guide.published, locale) })}</time>
            {guide.updated !== guide.published && (
              <>
                <span aria-hidden="true">·</span>
                <time dateTime={guide.updated}>{t("updated", { date: longDate(guide.updated, locale) })}</time>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{tc("patchLabel", { patch: guide.patch })}</span>
          </p>
          {stats?.dataDate && (
            <div className="mt-3">
              <StatsFreshLine measuredOn={stats.dataDate}>{tb("statsUpdated", { date: shortMonthDay(stats.dataDate, locale) })}</StatsFreshLine>
            </div>
          )}
        </header>

        <GuideBody blocks={guide.blocks} locale={locale} />

        <V3AdSlot slot="v3-guide" className="my-10 max-w-[720px]" />

        {others.length > 0 && (
          <section aria-labelledby="more-guides" className="mt-14 max-w-[72ch]">
            <h2 id="more-guides" className="bc-h2 mb-4">{t("more")}</h2>
            <GuideList guides={others} locale={locale} compact />
          </section>
        )}
      </article>
    </AdRailFrame>
  );
}
