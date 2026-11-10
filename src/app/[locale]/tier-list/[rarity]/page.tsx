import type { Metadata } from "next";
import { AdGutterRail } from "@/components/ads/AdLayouts";
import { V3AdSlot } from "@/components/ads/V3AdSlot";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AugmentTierRows } from "@/components/tiers/AugmentTierRows";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { Link } from "@/i18n/navigation";
import { PRERENDERED_LOCALES } from "@/i18n/locales";
import { loadAugmentStats } from "@/lib/augments/broadcast-stats";
import { readPatchClocks } from "@/lib/data/clocks";
import { readAugmentsFile } from "@/lib/data/read-public-file";
import { loadIconIndex } from "@/lib/score/assets";
import { RARITIES, type Rarity } from "@/lib/score/engine";
import { noDataRows, tierRows, type TierCatalogAugment } from "@/lib/score/tier-rows";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { statisticsPatchTitle } from "@/lib/seo/patch-title";

// Languages outside PRERENDERED_LOCALES render on first visit; unknown
// params still 404 through the page's own notFound().
export const dynamicParams = true;

export function generateStaticParams() {
  return PRERENDERED_LOCALES.flatMap((locale) => RARITIES.map((rarity) => ({ locale, rarity })));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; rarity: string }> }): Promise<Metadata> {
  const { locale, rarity } = await params;
  if (!RARITIES.includes(rarity as Rarity)) return {};
  const t = await getTranslations({ locale, namespace: "tiers" });
  const tp = await getTranslations({ locale, namespace: "pick" });
  const name = tp(`rarity_${rarity}`);
  const route = `/tier-list/${rarity}`;
  return pageMetadata({ locale, path: route, title: await statisticsPatchTitle(locale, t("metaTitle", { rarity: name })), description: t("metaDescription", { rarity: name }) });
}

export default async function RarityTierList({ params }: { params: Promise<{ locale: string; rarity: string }> }) {
  const { locale, rarity } = await params;
  if (!RARITIES.includes(rarity as Rarity)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("tiers");
  const tp = await getTranslations("pick");
  const name = tp(`rarity_${rarity}`);
  const stats = loadAugmentStats();
  const tl = await getTranslations("augList");
  const { augments } = await readAugmentsFile<{ augments: TierCatalogAugment[] }>();
  // Live augments the source has no row for yet (new on patch day) are named, not left out.
  const noData = stats ? noDataRows(stats, augments, rarity as Rarity, locale, loadIconIndex(), (await readPatchClocks()).structuralPatch) : [];
  return (
    <div className="relative mx-auto max-w-3xl px-4 py-6">
      <AdGutterRail slot="rail-tier-list" />
      <h1 className="text-2xl font-bold">{t("title", { rarity: name })}</h1>
      <p className="mt-1 text-[var(--color-text-secondary)]">{t("lead", { rarity: name })}</p>
      <nav className="mt-3 flex gap-2" aria-label={t("indexTitle")}>
        {RARITIES.map((r) => (
          <Link
            key={r}
            href={`/tier-list/${r}`}
            aria-current={r === rarity ? "page" : undefined}
            className={`min-h-11 rounded-lg border px-3 py-2 text-sm ${r === rarity ? "border-[var(--color-text-primary)] font-semibold" : "border-[var(--color-border-default)]"}`}
          >
            {tp(`rarity_${r}`)}
          </Link>
        ))}
      </nav>
      {stats ? (
        <section className="glass-card mt-4 p-4">
          <AugmentTierRows rows={tierRows(stats, augments, rarity as Rarity, locale, loadIconIndex())} rarity={rarity as Rarity}
            breaks={{
              // under 1200px only: wider screens carry the side rail instead
              25: <V3AdSlot slot="v3-tier-list-mid-1" as="li" className="py-4 min-[1200px]:hidden" />,
              70: <V3AdSlot slot="v3-tier-list-mid-2" as="li" className="py-4 min-[1200px]:hidden" />,
            }}
          />
          {noData.length > 0 && (
            <div className="mt-4 border-t border-[var(--color-border-default)] pt-3">
              <h2 className="text-sm font-semibold">{t("noDataHeading")}</h2>
              <ul className="mt-2 divide-y divide-[var(--color-border-default)]">
                {noData.map((r) => (
                  <li key={r.id} className="flex min-h-12 items-center gap-3 py-2">
                    <AugmentIcon src={r.icon} name={r.name} rarity={rarity as Rarity} label={name} size={32} />
                    <div className="min-w-0 flex-1">
                      <Link href={`/augments/${r.slug}`} className="inline-flex min-h-11 items-center font-semibold hover:underline">
                        {r.name}
                      </Link>
                      <div className="text-xs text-[var(--color-text-secondary)]">{r.fresh ? tl("metaNew") : tl("metaNoStats")}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <V3AdSlot slot="v3-tier-list" />
          <p className="mt-3 text-[11px] text-[var(--color-text-muted)]">{t("legend")}</p>
        </section>
      ) : (
        <p className="glass-card mt-4 p-4 text-[var(--color-text-secondary)]">{t("unavailable")}</p>
      )}
    </div>
  );
}
