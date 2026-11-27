import { ClientMessages } from "@/components/i18n/ClientMessages";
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
import { readPatchClocks } from "@/lib/data/clocks";
import { pickRateCoverageLevel } from "@/lib/champions/pick-rate-coverage";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { statisticsPatchTitle } from "@/lib/seo/patch-title";
import { loadBuildFeed } from "@/lib/data/build-feed";
import { loadAramkitExtras, mapSides, roleSides, type BracketFeed } from "@/lib/stats/aramkit-extras";
import { SideSummary } from "@/components/champions/SideSummary";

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

async function readChampions(): Promise<{ champions: ChampionEntry[] }> {
  const dataPath = path.join(process.cwd(), "public", "data", "champions.json");
  return JSON.parse(await readFile(dataPath, "utf-8")) as { champions: ChampionEntry[] };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "champion" });
  const route = "/champions";
  // ranked from statistics, so it carries the statistics patch like the tier lists
  const title = await statisticsPatchTitle(locale, t("metaTitle"));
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
  return pageMetadata({ locale, path: route, title, description });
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

  // Broadcast: the source's own tiers (arammayhem.com via the public catalog) with the
  // pre-v3 badges, and change arrows only where a snapshot measures one.
  const [{ champions: raw }, clocks] = await Promise.all([readChampions(), readPatchClocks()]);
  const measuredOn = readStatsMeasuredOn();
  const changes = loadChampionChanges();
  // the legend names a patch only when some arrow is actually drawn
  const fromPatch = [...changes.values()].find((c) => c.sincePatch != null && c.fromPatch)?.fromPatch ?? null;
  const statsPatch = clocks.statisticsPatch;
  // blue/red side and game length (ARAMKit's map file) with each class's side gap (build feed)
  const maps = mapSides(loadAramkitExtras());
  const sideFeed = maps.length ? loadBuildFeed<BracketFeed>() : null;
  const roleOf = new Map(raw.map((c) => [c.slug, c.tags?.[0]]));
  const sides = sideFeed ? roleSides(sideFeed, (slug) => roleOf.get(slug)) : [];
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
    <ClientMessages scope="championList"><BroadcastTierList
      rows={rows}
      fromPatch={fromPatch}
      header={
        <>
          {statsPatch && <div className="bc-kicker">{t("kicker", { patch: statsPatch })}</div>}
          <h1 className="bc-h1">{t("pageTitle")}</h1>
          <p className="mt-7 max-w-[560px] text-[15.5px] leading-normal text-[var(--color-text-secondary)]">
            {t(providerMessageKey("lead", getStatsProvider()))}
            {fromPatch && <> {t("changeNote", { patch: fromPatch })}</>}
          </p>
          {measuredOn && (
            <div className="mt-3">
              <StatsFreshLine measuredOn={measuredOn}>{tb("statsUpdated", { date: new Date(`${measuredOn}T12:00:00Z`).toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" }) })}</StatsFreshLine>
            </div>
          )}
          <SideSummary maps={maps} roles={sides} />
        </>
      }
      ad={<V3AdSlot slot="v3-champions" />}
      midAd={<V3AdSlot slot="v3-champions-mid" className="mx-auto mt-10 max-w-[970px]" />}
    /></ClientMessages>
  );
}
