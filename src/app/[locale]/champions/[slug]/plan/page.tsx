import { ClientMessages } from "@/components/i18n/ClientMessages";
import type { Metadata } from "next";
import { NOINDEX, championPlanIndexable } from "@/lib/seo/indexing";
import { getStatsProvider } from "@/lib/data/stats-provider";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PRERENDERED_LOCALES } from "@/i18n/locales";
import { ChampionHeader, type HeaderChampion } from "@/components/champions/ChampionHeader";
import { PlanView } from "@/components/champion-plans/PlanView";
import { OverlayPromo } from "@/components/overlay/OverlayPromo";
import { ChampionBuildOrder } from "@/components/champion-plans/ChampionBuildOrder";
import { ChampionLoadout, type LoadoutAbility, type LoadoutAugment } from "@/components/champion-plans/ChampionLoadout";
import { RememberChampion } from "@/components/home/RememberChampion";
import { readAbilitiesFile, readAugmentsFile, readChampionsFile, readItemsFile } from "@/lib/data/read-public-file";
import { localizedName } from "@/lib/i18n/localized-name";
import { loadAugmentStats } from "@/lib/augments/broadcast-stats";
import { buildChampionPlan } from "@/lib/champion-plans/build";
import { planReasons } from "@/lib/champion-plans/reasons-flag";
import { loadChampionStatsDetail, loadSummonerSpells } from "@/lib/champions/champion-stats-detail";
import { resolveSpells } from "@/lib/champions/champion-loadout";
import type { AbilityProfile } from "@/lib/types";
import { buildItemIds, resolveBuildItems } from "@/lib/champions/champion-builds";
import type { ItemsFile } from "@/lib/items/catalog";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";
import { loadIconIndex, loadItemNames } from "@/lib/score/assets";
import { loadScorePack } from "@/lib/score/pack";
import { buildPickPayload } from "@/lib/score/pick-payload";
import { pageMetadata } from "@/lib/seo/page-metadata";

// Languages outside PRERENDERED_LOCALES render on first visit; unknown
// params still 404 through the page's own notFound().
export const dynamicParams = true;

export async function generateStaticParams() {
  const { champions } = await readChampionsFile<{ champions: { slug: string }[] }>();
  return PRERENDERED_LOCALES.flatMap((locale) => champions.map((c) => ({ locale, slug: c.slug })));
}

async function champion(slug: string) {
  const { champions, patch } = await readChampionsFile<{ patch: string; champions: HeaderChampion[] }>();
  return { champ: champions.find((c) => c.slug === slug), champions, patch };
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const { champ } = await champion(slug);
  if (!champ) return {};
  const t = await getTranslations({ locale, namespace: "planMeter" });
  const name = localizedName(champ, locale);
  const route = `/champions/${slug}/plan`;
  const meta = pageMetadata({ locale, path: route, title: t("metaTitle", { champion: name }), description: t("metaDescription", { champion: name }) });
  // a table template in 13 languages: reachable, out of the index unless search sends visitors (seo/indexing.ts)
  return championPlanIndexable(slug) ? meta : { ...meta, robots: NOINDEX };
}

/**
 * Champion Plan tab (Broadcast): every offered augment with public WR/PR — the
 * champion's own (and per pick) when the provider publishes champion-specific
 * rows, else each augment's all-champion value; the meter controls rationale depth.
 * Below it, the champion's item builds, then its summoner spells, skill
 * orders and augment pairs, when the provider publishes them.
 */
export default async function ChampionPlanPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const { champ, champions, patch } = await champion(slug);
  if (!champ) notFound();
  const t = await getTranslations("planMeter");
  const name = localizedName(champ, locale);
  const provider = getStatsProvider();

  const { augments } = await readAugmentsFile<{
    augments: { augmentId?: string; slug: string; name: string; icon: string; rarity: string; kit_tags?: string[] }[];
  }>();
  const detail = loadChampionStatsDetail(slug);
  const builds = detail.builds;
  const buildItems = builds ? resolveBuildItems(buildItemIds(builds), await readItemsFile<ItemsFile>(), locale) : {};
  const loadout = detail.loadout;
  const loadoutSpells = loadout ? resolveSpells(loadout.summoners.flatMap((r) => r.spells), loadSummonerSpells(), locale) : {};
  const loadoutAbilities: Record<string, LoadoutAbility> = {};
  if (loadout?.skills.length) {
    const { profiles } = await readAbilitiesFile<{ profiles?: Record<string, AbilityProfile> }>();
    for (const a of profiles?.[slug]?.abilities ?? []) {
      if (/^[QWER]$/.test(a.key)) loadoutAbilities[a.key] = { name: localizedName(a, locale), icon: a.icon ?? null };
    }
  }
  const pairIds = new Set(loadout?.augmentPairs.flatMap((r) => r.augments) ?? []);
  const loadoutAugments: Record<string, LoadoutAugment> = Object.fromEntries(
    augments.flatMap((a) =>
      a.augmentId && pairIds.has(a.augmentId)
        ? [[a.augmentId, { slug: a.slug, name: localizedName(a, locale), icon: a.icon ?? null, rarity: a.rarity }]]
        : [],
    ),
  );
  const pack = loadScorePack();
  const payload = pack
    ? buildPickPayload({ pack, slug, locale, championRecord: champ, icons: loadIconIndex(), items: loadItemNames() })
    : null;
  // Labelled with the statistics patch the header shows, not the feed's own label.
  const plan = payload
    ? {
        ...buildChampionPlan({
          payload,
          championKit: champ.kit_tags ?? [],
          catalog: augments,
          stats: loadAugmentStats(),
          champion: detail.augments,
          minGames: PICK_MIN_GAMES,
          locale,
          reasons: planReasons(),
        }),
        patch,
      }
    : null;
  // A live champion resolving to zero offered augments is a pipeline fault, not
  // an empty product state, so it must not read as "this champion has none".
  const poolEmpty = !!plan && plan.columns.every((c) => c.rows.length === 0);

  return (
    <ClientMessages scope="plan"><div>
      <RememberChampion slug={slug} />
      <ChampionHeader champ={champ} champions={champions} patch={patch} locale={locale} tab="plan" />
      {plan && !poolEmpty ? (
        <>
          <PlanView slug={slug} champion={name} plan={plan} provider={{ id: provider.id, name: provider.name, perChampionAugmentWr: provider.perChampionAugmentWr }} />
          <OverlayPromo from="plan" />
        </>
      ) : (
        // Kill switch off, no data, or an empty pool: no grade and no augment
        // number is rendered, and the two causes say different things.
        <section className="py-10">
          <h1 className="bc-h2">{t("planFor", { champion: name, patch })}</h1>
          <p className="mt-3 text-[var(--color-text-secondary)]">
            {poolEmpty ? t("poolUnavailable") : t("unavailable")}
          </p>
        </section>
      )}
      {builds && <ChampionBuildOrder champion={name} builds={builds} items={buildItems} source={provider.name} minGames={PICK_MIN_GAMES} />}
      {loadout && (
        <ChampionLoadout
          champion={name}
          loadout={loadout}
          spells={loadoutSpells}
          abilities={loadoutAbilities}
          augments={loadoutAugments}
          source={provider.name}
          minGames={PICK_MIN_GAMES}
        />
      )}
    </div></ClientMessages>
  );
}
