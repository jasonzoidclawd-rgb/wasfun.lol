import type { Metadata } from "next";
import { getStatsProvider, providerMessageKey } from "@/lib/data/stats-provider";
import { readStatsMeasuredOn } from "@/lib/data/stats-measured";
import { StatsFreshLine } from "@/components/ui/StatsFreshLine";
import { V3AdSlot } from "@/components/ads/V3AdSlot";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { readFile } from "fs/promises";
import path from "path";
import { localizedName } from "@/lib/i18n/localized-name";
import { BroadcastTierList, type TierRow } from "@/components/champions/BroadcastTierList";
import { loadChampionChanges } from "@/lib/champions/broadcast-rows";
import { withChampionCatalogStats, type ChampionCatalogStat } from "@/lib/champions/catalog-stats";
import { readPatchClocks } from "@/lib/data/clocks";
import type { Locale } from "@/i18n/routing";
import { pickRateCoverageLevel } from "@/lib/champions/pick-rate-coverage";
import { languageAlternates, localizedUrl } from "@/lib/site";

export type ChampionEntry = {
  slug: string;
  name: string;
  name_zh_TW?: string;
  name_zh_CN?: string;
  name_ja?: string;
  name_ko?: string;
  title?: string;
  tier: string;
  rank: number;
  /** v3: the letter is ours (graded against the field); outlined when thin */
  letterOutlined?: boolean;
  win_rate: number | null;
  pick_rate: number | null;
  icon: string;
  tags: string[];
  classes?: string[];
  release_date?: string;
  last_changed?: string;
  baseStats?: {
    baseHP: number;
    hpGrowth: number;
    baseArmor: number;
    armorGrowth: number;
    baseMR: number;
    mrGrowth: number;
    baseAD: number;
    adGrowth: number;
    baseAS: number;
    asGrowth: number;
    attackRange: number;
    moveSpeed: number;
    baseMP: number;
    mpGrowth: number;
    baseHPRegen: number;
    hpRegenGrowth: number;
  };
};

/**
 * The public roster with its statistics merged in on the server from
 * data/internal (catalog-stats.ts): public/data carries tier, rank and rates
 * only while arammayhem.com is the provider, so the page looks the same under either.
 */
async function readChampions(): Promise<{ champions: ChampionEntry[] }> {
  const dataPath = path.join(process.cwd(), "public", "data", "champions.json");
  const { champions } = JSON.parse(await readFile(dataPath, "utf-8")) as {
    champions: Omit<ChampionEntry, keyof ChampionCatalogStat>[];
  };
  return { champions: withChampionCatalogStats(champions) as ChampionEntry[] };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "champion" });
  const route = "/champions";
  const title = t("metaTitle");
  // The description advertises which statistics the page carries, so it is
  // chosen from what the roster actually holds. Promising pick rates to search
  // engines and AI crawlers while publishing none is the same false claim the
  // Pick% column made, with a longer half-life — and under partial coverage,
  // denying them would hide values the page really does render.
  const { champions } = await readChampions();
  const description = {
    none: t("metaDescriptionNoPickRate"),
    partial: t("metaDescriptionPartialPickRate"),
    full: t("metaDescription"),
  }[pickRateCoverageLevel(champions)];
  const url = localizedUrl(route, locale as Locale);

  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: languageAlternates(route),
    },
    openGraph: { title, description, url, locale },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function ChampionsIndexPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("tierList");
  const tb = await getTranslations("bc");

  // Broadcast: the source's own tiers (merged from data/internal on the server) with the
  // pre-v3 badges, and change arrows only where a snapshot measures one.
  const [{ champions: raw }, clocks] = await Promise.all([readChampions(), readPatchClocks()]);
  const measuredOn = readStatsMeasuredOn();
  const changes = loadChampionChanges();
  // the legend names a patch only when some arrow is actually drawn
  const fromPatch = [...changes.values()].find((c) => c.sincePatch != null && c.fromPatch)?.fromPatch ?? null;
  const statsPatch = clocks.statisticsPatch;
  const rows: TierRow[] = raw.map((c) => ({
    slug: c.slug,
    name: localizedName(c, locale),
    en: c.name,
    icon: c.icon,
    tier: c.tier,
    rank: c.rank,
    winRate: c.win_rate,
    tags: c.tags,
    delta: changes.get(c.slug)?.sincePatch ?? null,
  }));

  return (
    <BroadcastTierList
      rows={rows}
      fromPatch={fromPatch}
      header={
        <>
          {statsPatch && <div className="bc-kicker">{t("kicker", { patch: statsPatch })}</div>}
          <h1 className="bc-h1">{t("pageTitle")}</h1>
          <p className="mt-3.5 max-w-[560px] text-[15.5px] leading-normal text-[var(--color-text-secondary)]">
            {t(providerMessageKey("lead", getStatsProvider()))}
            {fromPatch && <> {t("changeNote", { patch: fromPatch })}</>}
          </p>
          {measuredOn && (
            <div className="mt-3">
              <StatsFreshLine measuredOn={measuredOn}>{tb("statsUpdated", { date: new Date(`${measuredOn}T12:00:00Z`).toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" }) })}</StatsFreshLine>
            </div>
          )}
        </>
      }
      ad={<V3AdSlot slot="v3-champions" />}
    />
  );
}
