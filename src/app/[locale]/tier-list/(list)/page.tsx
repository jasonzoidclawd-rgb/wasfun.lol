import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AugmentTierRows } from "@/components/tiers/AugmentTierRows";
import { Link } from "@/i18n/navigation";
import { loadAugmentStats } from "@/lib/augments/broadcast-stats";
import { readAugmentsFile } from "@/lib/data/read-public-file";
import { loadIconIndex } from "@/lib/score/assets";
import { RARITIES } from "@/lib/score/engine";
import { tierRows, type TierCatalogAugment } from "@/lib/score/tier-rows";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { statisticsPatchTitle } from "@/lib/seo/patch-title";
import { RarityOdds } from "@/components/tiers/RarityOdds";
import { loadAramkitExtras, rarityOdds } from "@/lib/stats/aramkit-extras";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tiers" });
  const route = "/tier-list";
  return pageMetadata({ locale, path: route, title: await statisticsPatchTitle(locale, t("metaIndexTitle")), description: t("metaIndexDescription") });
}

/** The augment tier lists' index: the top of each rarity (the source's S+ to C tiers), and a link to the full list. */
export default async function TierListIndex({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("tiers");
  const tp = await getTranslations("pick");
  const stats = loadAugmentStats();
  const { augments } = await readAugmentsFile<{ augments: TierCatalogAugment[] }>();
  const icons = loadIconIndex();
  // augment statistics: gone with the kill switch, like the rows (loadAugmentStats is null then)
  const odds = stats ? rarityOdds(loadAramkitExtras()) : null;
  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <h1 className="text-2xl font-bold">{t("indexTitle")}</h1>
      <p className="mt-1 text-[var(--color-text-secondary)]">{t("indexLead")}</p>
      {!stats && <p className="glass-card mt-4 p-4 text-[var(--color-text-secondary)]">{t("unavailable")}</p>}
      {stats &&
        RARITIES.map((r) => {
          const rows = tierRows(stats, augments, r, locale, icons);
          const name = tp(`rarity_${r}`);
          return (
            <section key={r} className="glass-card mt-4 p-4" aria-labelledby={`tl-${r}`}>
              <h2 id={`tl-${r}`} className="text-lg font-bold">{t("title", { rarity: name })}</h2>
              <AugmentTierRows rows={rows.slice(0, 5)} rarity={r} />
              <Link href={`/tier-list/${r}`} className="mt-2 inline-flex min-h-11 items-center text-sm underline">
                {t("seeAll", { count: rows.length, rarity: name })}
              </Link>
            </section>
          );
        })}
      {odds && <RarityOdds odds={odds} />}
    </div>
  );
}
