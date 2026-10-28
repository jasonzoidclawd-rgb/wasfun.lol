import type { Metadata } from "next";
import { ChampionHeader } from "@/components/champions/ChampionHeader";
import { ChampionOverview, type ChampionOverviewAugment, type ChampionOverviewStat } from "@/components/champions/ChampionOverview";
import { V3AdSlot } from "@/components/ads/V3AdSlot";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { requireActiveEntitlement } from "@/lib/entitlements/server";
import { notFound } from "next/navigation";
import { computeOracleScore, hasMeasuredWinRate, type ComboTier } from "@/lib/scoring/oracle-score";
import type { AbilityProfile } from "@/lib/types";
import { Tooltip } from "@/components/ui/Tooltip";
import { buildPoolProfile } from "@/lib/scoring/augment-tailoring";
import { getChampionAugmentPool } from "@/lib/scoring/pool-orchestrator";
import { analyzeInteractions, type MechanicalInteraction, type AugmentMechanic } from "@/lib/scoring/augment-interactions";
import { localizedDescription, localizedName } from "@/lib/i18n/localized-name";
import { shortMonthDay } from "@/lib/i18n/short-date";
import { buildComboTierLookup, resolveChampionCombos } from "@/lib/data/combo-lookup";
import { readChampionsFile } from "@/lib/data/read-public-file";
import type { Locale } from "@/i18n/routing";
import { PRERENDERED_LOCALES } from "@/i18n/locales";
import { ChampionMatrixClient } from "@/components/champions/ChampionMatrixClient";
import { ChampionAbilities } from "@/components/champions/ChampionAbilities";
import { ChampionScaling } from "@/components/champions/ChampionScaling";
import { ChampionKin } from "@/components/champions/ChampionKin";
import { ChampionModeBalance } from "@/components/champions/ChampionModeBalance";
import { buildScalingTable } from "@/lib/champions/scaling";
import { kitKin } from "@/lib/champions/kit-kin";
import { abilityChangesByKey, loadModeBalance } from "@/lib/champions/mode-balance";
import {
  loadChampionDetailData,
  type ChampionDetailAugment,
  type ChampionDetailChampion,
} from "@/lib/champions/detail-data";
import { buildChampionDetailJsonLd } from "@/lib/seo/champion-detail";
import {
  PoolConstructionSection,
  type PoolLayer,
  type PoolProfileChip,
  type PoolRaritySummary,
  type TailoredHighlight,
} from "@/components/champions/PoolConstructionSection";
import type { DecisionGrade } from "@/lib/contracts/decision";
import { JsonLd } from "@/components/seo/JsonLd";
import { aliasesForPage } from "@/lib/aliases/load-aliases";
import { RememberChampion } from "@/components/home/RememberChampion";
import { loadAugmentStats } from "@/lib/augments/broadcast-stats";
import { loadAugmentTagIndex, metaFor, type AugmentTagMeta } from "@/lib/augments/tag-meta";
import { keywordLabels, plainGameText } from "@/lib/augments/game-text";
import { GameText } from "@/components/augments/GameText";
import { AugmentMeta } from "@/components/augments/AugmentMeta";
import { loadPickStages } from "@/lib/augments/pick-stages";
import { ChampionPickStages, type PickStageAugment } from "@/components/champions/ChampionPickStages";
import { getStatsProvider } from "@/lib/data/stats-provider";
import { loadChampionStatsDetail } from "@/lib/champions/champion-stats-detail";
import { ChampionPerformance } from "@/components/champions/ChampionPerformance";
import { ChampionAugmentTable, type AugmentTableMeta } from "@/components/champions/ChampionAugmentTable";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";
import { FollowButton } from "@/components/member/FollowButton";
import { localizedUrl } from "@/lib/site";
import { Link } from "@/i18n/navigation";
import { pageMetadata, withAliases } from "@/lib/seo/page-metadata";

type ChampionData = ChampionDetailChampion;
type AugmentData = ChampionDetailAugment;

type PillLabels = {
  tier: string;
  combo: string;
  trap: string;
  rarity: string;
  dmgType: string;
  atkType: string;
  cc: string;
  mismatch: string;
};

type MechanicLabels = Record<AugmentMechanic, string>;

const ROLE_TAGS = ["assassin", "fighter", "mage", "marksman", "support", "tank"] as const;
type RoleTag = (typeof ROLE_TAGS)[number];
const isRoleTag = (tag: string): tag is RoleTag => (ROLE_TAGS as readonly string[]).includes(tag);

const KIT_TAG_KEYS = new Set(["attack", "ability", "cc", "crit", "dot", "haste", "heal_shield", "movement", "on_hit", "tank", "mana"]);

// ─── Static params for all current-patch champions ───────────────────────────

// Languages outside PRERENDERED_LOCALES render on first visit; unknown
// params still 404 through the page's own notFound().
export const dynamicParams = true;


export async function generateStaticParams() {
  const { champions } = await readChampionsFile<{ champions: ChampionData[] }>();

  return PRERENDERED_LOCALES.flatMap((locale) =>
    champions.map((c) => ({ locale, slug: c.slug }))
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const t = await getTranslations({ locale, namespace: "champion" });
  const data = await loadChampionDetailData("public");
  const champ = data.champions.find((c) => c.slug === slug);
  if (!champ) notFound();

  const name = localizedName(champ, locale);
  const route = `/champions/${champ.slug}`;
  const tc = await getTranslations({ locale, namespace: "common" });
  const aliases = aliasesForPage("champions", champ.slug, locale);
  // no upstream tier in the title: the page's letter is ours
  const title = t("metaDetailTitle", { name: aliases.title ? tc("nameWithAlias", { name, alias: aliases.title }) : name, patch: data.patch });
  const description = withAliases(t("metaDetailDescription", { name, patch: data.patch }), aliases.description, tc);
  return pageMetadata({ locale, path: route, title, description });
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function ChampionPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("champion");
  const tb = await getTranslations("bc");
  const tFilters = await getTranslations("tierList.filters");
  const tm = await getTranslations("membership");
  const tg = await getTranslations("grades");
  const gameTextKeywords = keywordLabels(await getTranslations("gameText"));
  const rarityLabels: Record<string, string> = { prismatic: t("prismatic"), gold: t("gold"), silver: t("silver") };

  // Existence is decided from static public data before any cookie is read, so
  // an unknown slug 404s without touching the entitlement gate and the
  // not-found path stays independent of session state. (The next-intl calls
  // above read the request store, but no cookies, and so do not make the
  // render depend on the session.)
  const publicData = await loadChampionDetailData("public");
  const { champions, patch } = publicData;

  const champ = champions.find((c) => c.slug === slug);
  if (!champ) notFound();

  // Member decision content (pool construction, scored rankings) is gated on an
  // active entitlement — not merely being signed in. A logged-in non-member
  // must not receive server-rendered scores or breakdowns.
  const { isAuthenticated, isMember } = await (async () => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      return { isAuthenticated: false, isMember: false };
    }
    const gate = await requireActiveEntitlement();
    if (gate.ok) return { isAuthenticated: true, isMember: true };
    return { isAuthenticated: gate.reason !== "unauthenticated", isMember: false };
  })();

  const memberData = isMember ? await loadChampionDetailData("member") : null;
  const activeData = memberData ?? publicData;
  const { augments, combos, poolRules, abilities } = activeData;

  const activeChamp = activeData.champions.find((c) => c.slug === slug) ?? champ;
  const champName = localizedName(champ, locale);
  // localized text keeps Riot's template markers: drop icons, fill keywords, "?" for unfilled values
  const localizedAugmentDescription = (augment: AugmentData): string =>
    plainGameText(localizedDescription(augment, locale) || augment.wikiDescription || augment.description || "", gameTextKeywords);
  const displayAugment = (augment: AugmentData): AugmentData => {
    const description = localizedAugmentDescription(augment);
    return {
      ...augment,
      name: localizedName(augment, locale),
      description,
      wikiDescription: description,
    };
  };

  // The Oracle ranking needs the win rate only; a missing pick rate must not
  // empty it (the header shows each statistic independently).
  const hasWinRate = typeof activeChamp.win_rate === "number";
  const champWr = hasWinRate ? activeChamp.win_rate : null;
  const abilityProfile: AbilityProfile | undefined = abilities[slug];

  // Build combo lookup for this champion: augment-slug → tier
  const comboBySlug = isMember
    ? buildComboTierLookup(slug, combos, augments)
    : new Map<string, ComboTier>();

  const poolProfile = buildPoolProfile(slug, abilityProfile, activeChamp.baseStats);
  const pool = isMember
    ? getChampionAugmentPool({
        championSlug: slug,
        augments,
        abilityProfile,
        baseStats: activeChamp.baseStats,
        championKitTags: activeChamp.kit_tags ?? [],
        poolRules,
      })
    : null;
  const poolAugments = pool ? [...pool.silver, ...pool.gold, ...pool.prismatic] : [];

  // Oracle scoring consumes champion WIN RATE only (`computeOracleScore` has no
  // pick-rate input), so a missing pick rate must not empty the ranking.
  // An augment with no measured win rate is left out of the order rather than
  // ranked on a placeholder (26.21 plan P9); the section says how many.
  const unrankedNoDataCount = poolAugments.filter((aug) => !hasMeasuredWinRate(aug)).length;
  const scoredAugments = champWr !== null
    ? poolAugments
      .filter((aug) => hasMeasuredWinRate(aug))
      .map((aug) => {
        const comboTier = comboBySlug.get(aug.slug);
        const result = computeOracleScore({
          augment: aug,
          championWinRate: champWr,
          comboTier,
          abilityProfile,
          isSystemBreaker: aug.flags?.system_breaker === true,
        });
        return { aug, score: result.total, breakdown: result.breakdown, comboTier };
      })
      .sort((a, b) => b.score - a.score)
    : [];

  const excludedByReason = pool
    ? pool.excluded.reduce<Record<string, number>>((accumulator, entry) => {
        accumulator[entry.reason] = (accumulator[entry.reason] ?? 0) + 1;
        return accumulator;
      }, {})
    : {};
  const countExcluded = (...reasons: string[]) =>
    reasons.reduce((total, reason) => total + (excludedByReason[reason] ?? 0), 0);

  let poolLayerRemainder = pool?.total ?? augments.length;
  const poolLayers: PoolLayer[] = [
    {
      key: "source",
      label: t("poolStepSource"),
      detail: t("poolStepSourceDetail"),
      kept: poolLayerRemainder,
      removed: 0,
    },
  ];
  const appendPoolLayer = (key: string, label: string, detail: string, removed: number) => {
    poolLayerRemainder -= removed;
    poolLayers.push({ key, label, detail, kept: poolLayerRemainder, removed });
  };

  // Signed-out and non-member visitors see the stack's steps; its counts stay
  // member-only (zero here, and the gated section renders no number).
  appendPoolLayer(
    "lifecycle",
    t("poolStepLifecycle"),
    t("poolStepLifecycleDetail"),
    countExcluded("disabled", "removed"),
  );
  appendPoolLayer(
    "hard",
    t("poolStepHard"),
    t("poolStepHardDetail"),
    countExcluded("hard-exclusion"),
  );
  appendPoolLayer(
    "tags",
    t("poolStepTags"),
    t("poolStepTagsDetail"),
    countExcluded("tag-mismatch"),
  );
  appendPoolLayer(
    "items",
    t("poolStepItems"),
    t("poolStepItemsDetail"),
    countExcluded("item-exclusion"),
  );

  // Pre-compute translated damage/attack type labels
  const damageTypeLabel: Record<string, string> = {
    magic:    t("magicDamage"),
    physical: t("physicalDamage"),
    mixed:    t("mixedDamage"),
  };
  const attackTypeLabel: Record<string, string> = {
    ranged: t("ranged"),
    melee:  t("melee"),
  };

  const kitLabel = (tag: string) => (KIT_TAG_KEYS.has(tag) ? tb(`kitTag.${tag}`) : tag);
  const poolProfileChips: PoolProfileChip[] = [
    {
      label: t("poolChipResource"),
      value:
        poolProfile.resource === "none"
          ? t("resourceNone")
          : poolProfile.resource === "energy"
            ? t("resourceEnergy")
            : t("resourceMana"),
    },
    {
      label: t("attackType"),
      value: attackTypeLabel[poolProfile.attackType] ?? poolProfile.attackType,
    },
    {
      label: t("damageType"),
      value: damageTypeLabel[poolProfile.damageType] ?? poolProfile.damageType,
    },
    {
      label: t("poolChipTags"),
      value: (champ.kit_tags ?? []).length > 0 ? (champ.kit_tags ?? []).map(kitLabel).join(" · ") : t("poolUniversal"),
    },
  ];

  const poolRaritySummary: PoolRaritySummary[] = [
    {
      key: "silver",
      label: t("silver"),
      count: pool?.silver.length ?? augments.filter((augment) => augment.rarity === "silver").length,
    },
    {
      key: "gold",
      label: t("gold"),
      count: pool?.gold.length ?? augments.filter((augment) => augment.rarity === "gold").length,
    },
    {
      key: "prismatic",
      label: t("prismatic"),
      count: pool?.prismatic.length ?? augments.filter((augment) => augment.rarity === "prismatic").length,
    },
  ];

  // every augment mention carries its letter, WR and PR (null index: stats off)
  const tagIndex = loadAugmentTagIndex();
  const tailoredHighlights: TailoredHighlight[] = scoredAugments.slice(0, 6).map(({ aug, score }) => ({
    aug: { ...displayAugment(aug), kit_tags: (aug.kit_tags ?? []).map(kitLabel) },
    score,
    meta: tagIndex ? metaFor(tagIndex, aug) : undefined,
  }));


  // ── Mechanical Interaction Analysis ──
  let mechanicalSynergies: MechanicalInteraction[] = [];
  let mechanicalTraps: MechanicalInteraction[] = [];

  if (isMember && abilityProfile && activeChamp.baseStats) {
    const allInteractions = analyzeInteractions(
      {
        name: localizedName(activeChamp, locale),
        slug: activeChamp.slug,
        baseStats: activeChamp.baseStats,
        abilityProfile,
      },
      poolAugments.map((a) => ({
        slug: a.slug,
        name: localizedName(a, locale),
        description: localizedAugmentDescription(a),
        wikiDescription: localizedAugmentDescription(a),
      })),
    );
    // Show strength 3 always, top strength 2 (capped at 8 each), skip strength 1
    const synAll = allInteractions.filter((i) => i.type === "synergy");
    const trapAll = allInteractions.filter((i) => i.type === "trap");
    const pickTop = (arr: MechanicalInteraction[], limit: number) => {
      const s3 = arr.filter((i) => i.strength === 3);
      const s2 = arr.filter((i) => i.strength === 2);
      return [...s3, ...s2].slice(0, limit);
    };
    mechanicalSynergies = pickTop(synAll, 12);
    mechanicalTraps = pickTop(trapAll, 8);
  }

  // Top augments — show top 20 from filtered pool
  const augmentStats = loadAugmentStats();
  // Per-pick rows are champion-specific and public (owner decision 2026-10-13, "Everyone").
  const pickStages = loadPickStages(slug);
  const pickStageAugments = new Map<string, PickStageAugment>(
    augments.flatMap((a) =>
      a.augmentId ? [[a.augmentId, { slug: a.slug, name: localizedName(a, locale), icon: a.icon, rarity: a.rarity }] as const] : [],
    ),
  );
  // Everything else the provider publishes for this champion (public, same decision).
  const statsDetail = loadChampionStatsDetail(slug);
  const tableAugmentIds = new Set(statsDetail.augments?.rows.map((r) => r.augmentId) ?? []);
  const tableAugments: AugmentTableMeta[] = [...pickStageAugments.entries()]
    .filter(([id]) => tableAugmentIds.has(id))
    .map(([augmentId, a]) => ({ augmentId, slug: a.slug, name: a.name, icon: a.icon ?? null, rarity: a.rarity }));
  const topAugments = scoredAugments.slice(0, 20);

  // Pre-compute translated pill labels
  const pillLabels: PillLabels = {
    tier:     t("pillTier"),
    combo:    t("pillCombo"),
    trap:     t("pillTrap"),
    rarity:   t("pillRarity"),
    dmgType:  t("pillDmgType"),
    atkType:  t("pillAtkType"),
    cc:       t("pillCC"),
    mismatch: t("pillMismatch"),
  };

  const baseStatsCopy = {
    title: t("baseStatsTitle"),
    stat: t("baseStatsStat"),
    base: t("baseStatsBase"),
    growth: t("baseStatsGrowth"),
    at18: t("baseStatsAt18"),
    rows: {
      health: t("statHealth"),
      mana: t("statMana"),
      hpRegen: t("statHpRegen"),
      mpRegen: t("statMpRegen"),
      armor: t("statArmor"),
      magicResist: t("statMagicResist"),
      attackDamage: t("statAttackDamage"),
      attackSpeed: t("statAttackSpeed"),
      attackSpeedGrowth: t("statAttackSpeedGrowth"),
      attackRange: t("statAttackRange"),
      moveSpeed: t("statMoveSpeed"),
      missileSpeed: t("statMissileSpeed"),
    },
  };
  const overviewStats: ChampionOverviewStat[] = champ.baseStats
    ? [
        { label: baseStatsCopy.rows.health, value: champ.baseStats.baseHP },
        { label: baseStatsCopy.rows.attackDamage, value: champ.baseStats.baseAD },
        { label: baseStatsCopy.rows.attackSpeed, value: champ.baseStats.baseAS },
        { label: baseStatsCopy.rows.attackRange, value: champ.baseStats.attackRange },
        { label: baseStatsCopy.rows.moveSpeed, value: champ.baseStats.moveSpeed },
        { label: baseStatsCopy.rows.armor, value: champ.baseStats.baseArmor },
        { label: baseStatsCopy.rows.magicResist, value: champ.baseStats.baseMR },
      ]
        .filter((row): row is { label: string; value: number } => typeof row.value === "number")
        .map((row) => ({ label: row.label, value: String(row.value) }))
    : [];

  // The standalone prototype's "Synergy augments" are the public curated
  // champion↔augment teaser. Their WR/PR are the champion's own when the
  // provider publishes champion-specific rows (owner decision 2026-10-13 #25),
  // else each augment's all-champion value; never one standing in for the other.
  const ownAugmentRows = statsDetail.augments ? new Map(statsDetail.augments.rows.map((r) => [r.augmentId, r])) : null;
  const publicAugmentBySlug = new Map(publicData.augments.map((augment) => [augment.slug, augment]));
  const overviewSeen = new Set<string>();
  const overviewAugments: ChampionOverviewAugment[] = resolveChampionCombos(
    slug,
    publicData.combos,
    publicData.augments,
  )
    .slice(0, 3)
    .flatMap((combo) => {
      if (overviewSeen.has(combo.augmentSlug)) return [];
      const augment = publicAugmentBySlug.get(combo.augmentSlug);
      if (!augment) return [];
      overviewSeen.add(combo.augmentSlug);
      const own = ownAugmentRows && augment.augmentId ? ownAugmentRows.get(augment.augmentId) : undefined;
      const stat = !ownAugmentRows && augment.augmentId ? augmentStats?.byId.get(augment.augmentId) : undefined;
      return [
        {
          slug: augment.slug,
          name: localizedName(augment, locale),
          icon: augment.icon,
          rarity: augment.rarity,
          type: augment.type && augment.type !== "standalone" ? augment.type : null,
          kit: augment.kit_tags ?? [],
          wr: own?.wr ?? stat?.wr ?? null,
          pr: own?.pr ?? stat?.pr ?? null,
          wrDay: stat?.wrDay ?? null,
          prDay: stat?.prDay ?? null,
          letter: (tagIndex && metaFor(tagIndex, augment))?.letter ?? null,
          outlined: (tagIndex && metaFor(tagIndex, augment))?.outlined ?? false,
        },
      ];
    });

  const mechanicLabels: MechanicLabels = {
    ABILITY_CRIT: t("mechanicAbilityCrit"),
    ON_HIT: t("mechanicOnHit"),
    ATTACK_SPEED: t("mechanicAttackSpeed"),
    DOT_SYNERGY: t("mechanicDotSynergy"),
    ULT_POWER: t("mechanicUltPower"),
    ULT_SEALED: t("mechanicUltSealed"),
    ABILITY_HASTE: t("mechanicAbilityHaste"),
    ON_CAST: t("mechanicOnCast"),
    DASH_SYNERGY: t("mechanicDash"),
    EXECUTE: t("mechanicExecute"),
    LIFESTEAL: t("mechanicLifesteal"),
    TRUE_DAMAGE: t("mechanicTrueDamage"),
    MANA_SCALING: t("mechanicManaScaling"),
    SIZE_CHANGE: t("mechanicSizeChange"),
    SHIELD: t("mechanicShield"),
    SUMMON_REPLACE: t("mechanicSummoner"),
    MELEE_CONVERT: t("mechanicMeleeConvert"),
    AD_SCALING: t("mechanicAdScaling"),
    AP_SCALING: t("mechanicApScaling"),
    IMMOBILIZE_TRIGGER: t("mechanicImmobilize"),
  };

  // Level explorer: every champion's base stats, so each of this champion's
  // stats can be ranked at any level in the browser.
  const scalingTable = champ.baseStats
    ? buildScalingTable(
        champ.baseStats,
        champions.flatMap((c) => (c.baseStats ? [c.baseStats] : [])),
      )
    : [];
  const kin = kitKin(champ, champions);
  // ARAM: Mayhem's per-champion balance layer (game balance, not statistics).
  const modeBalance = loadModeBalance()?.champions[slug] ?? null;

  const championRoute = `/champions/${champ.slug}`;
  const championJsonLd = buildChampionDetailJsonLd(champ, locale, {
    url: localizedUrl(championRoute, locale as Locale),
    homeUrl: localizedUrl("/", locale as Locale),
    championsUrl: localizedUrl("/champions", locale as Locale),
    championsLabel: t("indexTitle"),
    name: champName,
    description: t("metaDetailDescription", { name: champName, patch }),
    patch,
    tagLabels: champ.tags.map((tag) => (isRoleTag(tag) ? tFilters(tag) : tag)),
    // Classes exist only in English (the scraper's labels), so other locales omit them.
    classLabels: locale === "en" ? champ.classes : undefined,
    kitTagLabels: champ.kit_tags?.map(kitLabel),
    alternateNames: aliasesForPage("champions", champ.slug, locale).alternateNames,
  });

  return (
    <div>
      <JsonLd data={championJsonLd} />
      <ChampionHeader champ={champ} champions={champions} patch={patch} locale={locale} tab="overview" />

      <ChampionModeBalance
        championName={champName}
        balance={modeBalance}
        profile={abilityProfile ?? null}
        locale={locale}
      />

      <div>
      <RememberChampion slug={slug} />
      <ChampionOverview
        championName={champName}
        championSlug={slug}
        kit={champ.kit_tags ?? []}
        stats={overviewStats}
        augments={overviewAugments}
        statsOn={!!augmentStats}
        ownStats={!!ownAugmentRows}
        deltaTitle={augmentStats?.previousDate ? tb("deltaSince", { date: shortMonthDay(augmentStats.previousDate, locale) }) : null}
      />

      {statsDetail.performance && (
        <ChampionPerformance
          championName={champName}
          performance={statsDetail.performance}
          source={getStatsProvider().name}
          locale={locale}
        />
      )}

      {pickStages.available && (
        <ChampionPickStages
          championName={champName}
          picks={pickStages.picks}
          augments={pickStageAugments}
          source={getStatsProvider().name}
        />
      )}

      {statsDetail.augments && (
        <ChampionAugmentTable
          championName={champName}
          championWr={statsDetail.augments.championWr}
          rows={statsDetail.augments.rows}
          augments={tableAugments}
          minGames={PICK_MIN_GAMES}
          source={getStatsProvider().name}
        />
      )}

      <FollowButton slug={slug} champion={champName} />
      <V3AdSlot slot="v3-champion" />

      {abilityProfile && (
        <ChampionAbilities
          championSlug={slug}
          profile={abilityProfile}
          locale={locale}
          mayhemChanges={abilityChangesByKey(modeBalance, abilityProfile.abilities)}
        />
      )}

      {scalingTable.length > 0 && (
        <ChampionScaling table={scalingTable} name={champName} />
      )}

      <ChampionKin championName={champName} kin={kin} locale={locale} />

      <PoolConstructionSection
        title={t("poolConstruction")}
        subtitle={t("poolConstructionSubtitle", {
          name: champName,
          kept: pool?.total ?? augments.length,
          total: augments.length,
        })}
        rarityTitle={t("poolRarityMix")}
        filterTitle={t("poolFilterStack")}
        highlightsTitle={t("poolTopTailored")}
        keptLabel={(count: number) => t("poolKept", { count })}
        removedLabel={(count: number) => t("poolRemoved", { count })}
        profileChips={poolProfileChips}
        raritySummary={poolRaritySummary}
        layers={poolLayers}
        highlights={tailoredHighlights}
        totalAugments={augments.length}
        gated={!isMember}
        signInUrl="/account"
        signInNextPath={!isAuthenticated ? `/champions/${slug}` : undefined}
        gateCopy={!isMember ? (isAuthenticated ? {
          title: t("poolGateMemberTitle"),
          description: t("poolGateMemberDescription"),
          signIn: t("poolGateMemberCta"),
        } : {
          title: t("poolGateTitle"),
          description: t("poolGateDescription"),
          signIn: t("poolGateSignIn"),
        }) : undefined}
      />

      {/* ─── Mechanical Interactions (member) ─── */}
      {(mechanicalSynergies.length > 0 || mechanicalTraps.length > 0) && (
        <section aria-labelledby="champion-mechanics" className="border-t border-[var(--color-border-default)] py-10">
          <h2 id="champion-mechanics" className="bc-h2">{t("mechanicalAnalysis")}</h2>
          <p className="mt-2 text-[14.5px] text-[var(--color-text-muted)]">
            {t("mechanicalCounts", {
              synergies: mechanicalSynergies.length,
              traps: mechanicalTraps.length,
            })}
          </p>
          <div className="mt-6 grid gap-x-12 gap-y-8 lg:grid-cols-2">
            {mechanicalSynergies.length > 0 && (
              <div>
                <h3 className="bc-label text-[var(--color-wr-high)]">{t("mechanicalSynergies")}</h3>
                <ul className="mt-3 border-t border-[var(--color-border-hover)]">
                  {mechanicalSynergies.map((ix, i) => (
                    <InteractionRow key={`syn-${i}`} ix={ix} augments={augments} locale={locale} mechanicLabels={mechanicLabels} rarityLabels={rarityLabels} meta={tagIndex ? metaFor(tagIndex, { slug: ix.augmentSlug }) : undefined} />
                  ))}
                </ul>
              </div>
            )}
            {mechanicalTraps.length > 0 && (
              <div>
                <h3 className="bc-label text-[var(--color-wr-low)]">{t("mechanicalTraps")}</h3>
                <ul className="mt-3 border-t border-[var(--color-border-hover)]">
                  {mechanicalTraps.map((ix, i) => (
                    <InteractionRow key={`trap-${i}`} ix={ix} augments={augments} locale={locale} mechanicLabels={mechanicLabels} rarityLabels={rarityLabels} meta={tagIndex ? metaFor(tagIndex, { slug: ix.augmentSlug }) : undefined} />
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {isMember && (
        <section className="border-t border-[var(--color-border-default)] py-10">
          <ChampionMatrixClient
            championSlug={champ.slug}
            augmentNames={Object.fromEntries(augments.map((a) => [a.slug, localizedName(a, locale)]))}
            copy={{
              title: tm("matrixTitle"),
              subtitle: tm("matrixSubtitle"),
              loading: tm("matrixLoading"),
              error: tm("matrixError"),
              round: tm("matrixRoundN"),
              topPick: tm("matrixTopPick"),
              modeCompetitive: tm("advModeCompetitive"),
              modeExploration: tm("advModeExploration"),
              raritySilver: tm("advRaritySilver"),
              rarityGold: tm("advRarityGold"),
              rarityPrismatic: tm("advRarityPrismatic"),
              gradeLabels: {
                hot: tg("hot"),
                strong: tg("strong"),
                steady: tg("steady"),
                average: tg("average"),
                weak: tg("weak"),
                "no-data": tg("noData"),
              } as Record<DecisionGrade, string>,
              lockedTitle: tm("lockedTitle"),
              lockedBody: tm("lockedBody"),
              lockedCta: tm("lockedCta"),
            }}
          />
        </section>
      )}

      {/* ─── Augment Rankings (member-gated: scores + breakdowns) ─── */}
      {isMember && (
        <section aria-labelledby="champion-ranked" className="border-t border-[var(--color-border-default)] py-10">
          <h2 id="champion-ranked" className="bc-h2">
            {t("augments")} · {t("oracleRanked")}
          </h2>
          <>
              <p className="mt-2 mb-5 text-[14.5px] text-[var(--color-text-muted)]">
                <span className="font-medium text-[var(--color-text-primary)]">N={pool?.total ?? 0}</span>
                <span> {t("poolKnownTotal", { total: augments.length })}</span>
                {poolProfile.resource !== "mana" && (
                  <span>
                    {" · "}
                    {poolProfile.resource === "none"
                      ? t("resourceNone")
                      : poolProfile.resource === "energy"
                        ? t("resourceEnergy")
                        : t("resourceMana")}
                  </span>
                )}
                {abilityProfile && (
                  <span> · {attackTypeLabel[abilityProfile.attackType] ?? abilityProfile.attackType}</span>
                )}
              </p>

              <ol className="border-t border-[var(--color-border-hover)]">
                {topAugments.map(({ aug, score, breakdown }, i) => (
                  <AugmentRow
                    key={aug.slug}
                    rank={i + 1}
                    aug={aug}
                    meta={tagIndex ? metaFor(tagIndex, aug) : undefined}
                    score={score}
                    breakdown={breakdown}
                    pillLabels={pillLabels}
                    rarityLabels={rarityLabels}
                    locale={locale}
                  />
                ))}
              </ol>
              {unrankedNoDataCount > 0 && (
                <p className="mt-3 text-[13px] text-[var(--color-text-muted)]">
                  {t("rankedNoDataNote", { count: unrankedNoDataCount })}
                </p>
              )}
            </>
        </section>
      )}
      </div>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

const SCORE_COLOR = (score: number) => {
  if (score >= 80) return "text-amber-300";
  if (score >= 70) return "text-yellow-400";
  if (score >= 60) return "text-green-400";
  return "text-slate-400";
};

function AugmentRow({
  rank,
  aug,
  score,
  breakdown,
  pillLabels,
  rarityLabels,
  locale,
  meta,
}: {
  rank: number;
  aug: AugmentData;
  /** letter, WR and PR across all champions from the same feed as /augments; undefined with the kill switch off */
  meta: AugmentTagMeta | null | undefined;
  score: number;
  breakdown: ReturnType<typeof computeOracleScore>["breakdown"];
  pillLabels: PillLabels;
  rarityLabels: Record<string, string>;
  locale: string;
}) {
  const augName = localizedName(aug, locale);
  const augDescription = localizedDescription(aug, locale);

  return (
    <li className="border-b border-[var(--color-border-row)]">
    <Tooltip content={augDescription ? <GameText text={augDescription} /> : null}>
      <Link href={`/augments/${aug.slug}`} className="flex min-h-14 items-center gap-3 py-2 hover:bg-[var(--color-bg-card)] sm:gap-4">
        {/* Rank */}
        <span className="w-6 shrink-0 text-right font-display text-[15px] font-bold text-[var(--color-text-dim)] tabular">
          {rank}
        </span>

        <AugmentIcon src={aug.icon} name={augName} rarity={aug.rarity} label={rarityLabels[aug.rarity] ?? aug.rarity} size={36} />

        {/* Name + metadata */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-display text-[17px] font-bold uppercase leading-[1.1]">{augName}</span>
          </div>
          <AugmentMeta meta={meta} className="mt-1" />
          {/* Score breakdown pills — hidden on mobile for compact view */}
          <div className="hidden sm:flex gap-1.5 mt-0.5 flex-wrap">
            {breakdown.tierBonus > 0 && (
              <ScorePill label={pillLabels.tier} value={breakdown.tierBonus} />
            )}
            {breakdown.comboBonus > 0 && (
              <ScorePill label={pillLabels.combo} value={breakdown.comboBonus} positive />
            )}
            {breakdown.trapPenalty < 0 && (
              <ScorePill label={pillLabels.trap} value={breakdown.trapPenalty} negative />
            )}
            {breakdown.rarityBonus > 0 && (
              <ScorePill label={pillLabels.rarity} value={breakdown.rarityBonus} />
            )}
            {breakdown.abilityTypeSynergy > 0 && (
              <ScorePill label={pillLabels.dmgType} value={breakdown.abilityTypeSynergy} positive />
            )}
            {breakdown.attackTypeSynergy > 0 && (
              <ScorePill label={pillLabels.atkType} value={breakdown.attackTypeSynergy} positive />
            )}
            {breakdown.ccSynergy > 0 && (
              <ScorePill label={pillLabels.cc} value={breakdown.ccSynergy} positive />
            )}
            {breakdown.tagMismatch < 0 && (
              <ScorePill label={pillLabels.mismatch} value={breakdown.tagMismatch} negative />
            )}
          </div>
        </div>

        {/* Oracle Score */}
        <span className={`w-10 shrink-0 text-right font-display text-[22px] font-extrabold tabular sm:w-12 ${SCORE_COLOR(score)}`}>
          {Math.round(score)}
        </span>
      </Link>
    </Tooltip>
    </li>
  );
}

function ScorePill({
  label,
  value,
  positive,
  negative,
}: {
  label: string;
  value: number;
  positive?: boolean;
  negative?: boolean;
}) {
  const color = negative
    ? "text-red-400/80"
    : positive
      ? "text-green-400/80"
      : "text-[var(--color-text-muted)]";
  return (
    <span className={`text-[11.5px] font-medium ${color}`}>
      {label}:{value > 0 ? "+" : ""}{value}
    </span>
  );
}

// ─── Mechanical Interaction Components ────────────────────────────────────────

const STRENGTH_DOTS = (strength: 1 | 2 | 3, isTrap: boolean) => {
  const color = isTrap ? "bg-red-400" : "bg-green-400";
  const dim = isTrap ? "bg-red-400/20" : "bg-green-400/20";
  return (
    <span className="inline-flex gap-0.5 ml-1">
      {[1, 2, 3].map((n) => (
        <span key={n} className={`w-1.5 h-1.5 rounded-full ${n <= strength ? color : dim}`} />
      ))}
    </span>
  );
};

function InteractionRow({
  ix,
  augments,
  locale,
  mechanicLabels,
  rarityLabels,
  meta,
}: {
  ix: MechanicalInteraction;
  /** letter, WR and PR across all champions; undefined with the kill switch off */
  meta: AugmentTagMeta | null | undefined;
  augments: AugmentData[];
  locale: string;
  mechanicLabels: MechanicLabels;
  rarityLabels: Record<string, string>;
}) {
  const aug = augments.find((a) => a.slug === ix.augmentSlug);
  const augName = aug ? localizedName(aug, locale) : ix.augmentName;
  const isTrap = ix.type === "trap";
  return (
    <li className="border-b border-[var(--color-border-row)]">
    <Tooltip content={ix.reason}>
      <Link href={`/augments/${ix.augmentSlug}`} className="flex min-h-12 items-center gap-3 py-2 hover:bg-[var(--color-bg-card)]">
        {aug && <AugmentIcon src={aug.icon} name={augName} rarity={aug.rarity} label={rarityLabels[aug.rarity] ?? aug.rarity} size={32} />}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="truncate font-display text-[16px] font-bold uppercase leading-[1.1]">{augName}</span>
            {STRENGTH_DOTS(ix.strength, isTrap)}
            <span className={`border px-1.5 py-0.5 font-display text-[11px] font-bold uppercase tracking-[.06em]
              ${isTrap
                ? "border-[var(--color-wr-low)]/40 text-[var(--color-wr-low)]"
                : "border-[var(--color-wr-high)]/40 text-[var(--color-wr-high)]"
              }`}
            >
              {mechanicLabels[ix.mechanic]}
            </span>
            {ix.abilities.length > 0 && (
              <span className="text-[12px] text-[var(--color-text-muted)]">
                {ix.abilities.join(", ")}
              </span>
            )}
          </div>
          <AugmentMeta meta={meta} className="mt-1" />
          <p className="mt-0.5 hidden text-[12.5px] text-[var(--color-text-muted)] line-clamp-1 sm:block">
            {ix.reason}
          </p>
        </div>
      </Link>
    </Tooltip>
    </li>
  );
}
