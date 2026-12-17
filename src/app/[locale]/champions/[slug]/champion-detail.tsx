import type { Metadata } from "next";
import { ReportLink } from "@/components/feedback/ReportLink";
import { ChampionHeader } from "@/components/champions/ChampionHeader";
import { ChampionOverview, type ChampionOverviewAugment, type ChampionOverviewStat } from "@/components/champions/ChampionOverview";
import { AdRailFrame } from "@/components/ads/AdRailFrame";
import { V3AdSlot } from "@/components/ads/V3AdSlot";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireActiveEntitlement } from "@/lib/entitlements/server";
import { notFound } from "next/navigation";
import { isConfirmedLive } from "@/lib/augments/availability";
import { computeOracleScore, hasMeasuredWinRate, type ComboTier } from "@/lib/scoring/oracle-score";
import type { AbilityProfile } from "@/lib/types";
import { buildPoolProfile } from "@/lib/scoring/augment-tailoring";
import { loadOwnChampionAugments, observedChampionPool, type PoolFeed } from "@/lib/champions/augment-pool";
import { loadBuildFeed } from "@/lib/data/build-feed";
import { localizedDescription, localizedName } from "@/lib/i18n/localized-name";
import { shortMonthDay } from "@/lib/i18n/short-date";
import { formatUpTo } from "@/lib/i18n/format-decimal";
import { buildComboTierLookup, resolveChampionCombos } from "@/lib/data/combo-lookup";
import { readChampionsFile } from "@/lib/data/read-public-file";
import type { Locale } from "@/i18n/routing";
import { PRERENDERED_LOCALES } from "@/i18n/locales";
import { ChampionAbilities } from "@/components/champions/ChampionAbilities";
import { ChampionModeBalance } from "@/components/champions/ChampionModeBalance";
import { ChampionPlaystyles, type PlaystyleAugmentInfo } from "@/components/champions/ChampionPlaystyles";
import { ChampionPlaystylesGate } from "@/components/champions/ChampionPlaystylesGate";
import { loadPlaystyles, playstyleAccess } from "@/lib/champions/playstyles";
import { EntityHotfixes } from "@/components/patch-notes/EntityHotfixes";
import { abilityChangesByKey, loadModeBalance } from "@/lib/champions/mode-balance";
import {
  loadChampionDetailData,
  type ChampionDetailAugment,
  type ChampionDetailChampion,
  type ChampionDetailData,
} from "@/lib/champions/detail-data";
import { buildChampionDetailJsonLd } from "@/lib/seo/champion-detail";
import {
  PoolConstructionSection,
  type PoolLayer,
  type PoolProfileChip,
  type PoolRaritySummary,
  type TailoredHighlight,
} from "@/components/champions/PoolConstructionSection";
import { JsonLd } from "@/components/seo/JsonLd";
import { EntityOpen } from "@/components/analytics/EntityOpen";
import { EntityFaq } from "@/components/seo/EntityFaq";
import { longDate, type FaqItem } from "@/lib/seo/faq";
import { readPatchClocks } from "@/lib/data/clocks";
import { aliasesForPage } from "@/lib/aliases/load-aliases";
import { RememberChampion } from "@/components/home/RememberChampion";
import { loadAugmentStats } from "@/lib/augments/broadcast-stats";
import { loadAugmentTagIndex, metaFor } from "@/lib/augments/tag-meta";
import { keywordLabels, plainGameText } from "@/lib/augments/game-text";
import { loadPickStages } from "@/lib/augments/pick-stages";
import { ChampionPickStages, type PickStageAugment } from "@/components/champions/ChampionPickStages";
import { getStatsProvider } from "@/lib/data/stats-provider";
import { loadChampionAugmentTable, loadChampionStatsDetail } from "@/lib/champions/champion-stats-detail";
import { fitTail, nameList, percent, sentences, topAugmentIds } from "@/lib/seo/live-description";
import { RelatedGuides } from "@/components/guides/RelatedGuides";
import { ChampionPerformance } from "@/components/champions/ChampionPerformance";
import { MemberChampionDepth } from "@/components/member/MemberChampionDepth";
import { ChampionAugmentTable, type AugmentTableMeta } from "@/components/champions/ChampionAugmentTable";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";
import { FollowButton } from "@/components/member/FollowButton";
import { localizedUrl } from "@/lib/site";
import { pageMetadata, withAliases } from "@/lib/seo/page-metadata";

type ChampionData = ChampionDetailChampion;
type AugmentData = ChampionDetailAugment;

const ROLE_TAGS = ["assassin", "fighter", "mage", "marksman", "support", "tank"] as const;
type RoleTag = (typeof ROLE_TAGS)[number];
const isRoleTag = (tag: string): tag is RoleTag => (ROLE_TAGS as readonly string[]).includes(tag);

const KIT_TAG_KEYS = new Set(["attack", "ability", "cc", "crit", "dot", "haste", "heal_shield", "movement", "on_hit", "tank", "mana"]);

// ─── Static params for all current-patch champions ───────────────────────────

/**
 * The champion page, shared by two routes (champions-static.test.ts):
 * - /champions/<slug> (page.tsx) is the public page, rendered at build time and
 *   cached by Cloudflare. It never reads the session: a page that reads cookies
 *   renders on every request (0.5-1.8 s on the Mac mini, measured 2026-11-13)
 *   and is never cached, and Google slows its crawl of the whole site for it.
 * - /champions/<slug>/pool (pool/page.tsx) reads the session and shows a member
 *   the pool construction; it is noindex. The public page's member gate signs
 *   a reader in to that address.
 */
export async function championStaticParams() {
  const { champions } = await readChampionsFile<{ champions: ChampionData[] }>();

  return PRERENDERED_LOCALES.flatMap((locale) =>
    champions.map((c) => ({ locale, slug: c.slug }))
  );
}

export async function championMetadata({ locale, slug }: { locale: string; slug: string }): Promise<Metadata> {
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
  const description = withAliases(championDescription(t, champ, name, data, locale), aliases.description, tc);
  return pageMetadata({ locale, path: route, title, description });
}

/**
 * The search snippet states what the page says: tier, win and pick rate, and
 * the augments its table lists first (with the augment-stats kill switch,
 * no augments). Without a tier or rates it says what the page contains.
 */
function championDescription(
  t: Awaited<ReturnType<typeof getTranslations<"champion">>>,
  champ: ChampionDetailChampion,
  name: string,
  data: ChampionDetailData,
  locale: string,
): string {
  const { tier, win_rate: wr, pick_rate: pr } = champ;
  if (!tier || typeof wr !== "number" || typeof pr !== "number") {
    return t("metaDetailDescription", { name, patch: data.patch });
  }
  const best = bestAugmentNames(champ, data, locale);
  return fitTail(
    locale,
    sentences(
      locale,
      t("metaLiveStats", { name, patch: data.patch, tier, wr: percent(wr, locale), pr: percent(pr, locale) }),
      best.length ? t("metaLiveAugments", { augments: nameList(best, locale) }) : null,
    ),
    t("metaLiveTail"),
  );
}

/** The augments the champion's augment table lists first (none with the augment-stats kill switch). */
function bestAugmentNames(champ: ChampionDetailChampion, data: ChampionDetailData, locale: string): string[] {
  const table = loadChampionAugmentTable(champ.slug);
  const augmentById = new Map(data.augments.flatMap((a) => (a.augmentId ? [[a.augmentId, a] as const] : [])));
  return topAugmentIds(table?.rows ?? [], PICK_MIN_GAMES).flatMap((id) => {
    const augment = augmentById.get(id);
    return augment ? [localizedName(augment, locale)] : [];
  });
}

/**
 * Questions and answers from the numbers the page shows: how strong the
 * champion is, its best augments, and how fresh the data is, plus where to
 * rank the three augments a game offers (the Pick screen). A question
 * whose numbers are missing is left out; with no numbers at all, none.
 */
function championFaq(
  t: Awaited<ReturnType<typeof getTranslations<"champion">>>,
  tq: Awaited<ReturnType<typeof getTranslations<"faq">>>,
  champ: ChampionDetailChampion,
  name: string,
  data: ChampionDetailData,
  locale: string,
  refreshedAt: string | null,
): FaqItem[] {
  const { tier, win_rate: wr, pick_rate: pr, rank } = champ;
  if (!tier || typeof wr !== "number" || typeof pr !== "number") return [];
  const ranked = data.champions.filter((c) => typeof c.rank === "number").length;
  const items: FaqItem[] = [
    {
      question: tq("championGoodQ", { name }),
      answer: sentences(
        locale,
        t("metaLiveStats", { name, patch: data.patch, tier, wr: percent(wr, locale), pr: percent(pr, locale) }),
        typeof rank === "number" && ranked ? tq("championRank", { rank, count: ranked }) : null,
      ),
    },
  ];
  const best = bestAugmentNames(champ, data, locale);
  if (best.length) items.push({ question: tq("championAugmentsQ", { name }), answer: t("metaLiveAugments", { augments: nameList(best, locale) }) });
  // the one thing a quoted answer can't do for the reader: rank the three cards they were offered
  items.push({ question: tq("championPickQ", { name }), answer: tq("championPickA", { url: localizedUrl(`/pick/${champ.slug}`, locale as Locale) }) });
  const date = longDate(refreshedAt, locale);
  if (date) items.push({ question: tq("updatedQ"), answer: tq("updatedA", { source: getStatsProvider().name, date }) });
  return items;
}

// ─── Page ─────────────────────────────────────────────────────────────────────

/** Wrapped by each route in <ClientMessages scope="champion">. */
export async function ChampionDetail({
  locale,
  slug,
  session,
}: {
  locale: string;
  slug: string;
  /** Read the visitor's session for the member pool (the noindex /pool route only). */
  session: boolean;
}) {
  setRequestLocale(locale);
  const t = await getTranslations("champion");
  const tb = await getTranslations("bc");
  const tFilters = await getTranslations("tierList.filters");
  const gameTextKeywords = keywordLabels(await getTranslations("gameText"));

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
    if (!session || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      return { isAuthenticated: false, isMember: false };
    }
    const gate = await requireActiveEntitlement();
    if (gate.ok) return { isAuthenticated: true, isMember: true };
    return { isAuthenticated: gate.reason !== "unauthenticated", isMember: false };
  })();

  const memberData = isMember ? await loadChampionDetailData("member") : null;
  const activeData = memberData ?? publicData;
  const { augments, combos, abilities } = activeData;

  const activeChamp = activeData.champions.find((c) => c.slug === slug) ?? champ;
  const champName = localizedName(champ, locale);
  // localized text keeps Riot's template markers: drop icons, fill keywords, "?" for unfilled values
  const localizedAugmentDescription = (augment: AugmentData): string =>
    plainGameText(localizedDescription(augment, locale), gameTextKeywords);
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
  // The member pool is what games show for this champion (provider rows plus
  // our own games, augment-pool.ts), not the kit rules (owner decision 2026-12-12).
  const observed = isMember
    ? observedChampionPool({
        champion: slug,
        catalog: augments,
        feed: loadBuildFeed<PoolFeed>(),
        own: loadOwnChampionAugments(),
        gamePatch: (await readPatchClocks()).structuralPatch,
      })
    : null;
  const pool = observed
    ? {
        silver: observed.offered.filter((augment) => augment.rarity === "silver"),
        gold: observed.offered.filter((augment) => augment.rarity === "gold"),
        prismatic: observed.offered.filter((augment) => augment.rarity === "prismatic"),
        total: observed.offered.length,
        excluded: observed.excluded,
      }
    : null;
  const poolAugments = pool ? [...pool.silver, ...pool.gold, ...pool.prismatic] : [];

  // The member pool's top tailored highlights. Oracle scoring consumes champion
  // WIN RATE only (`computeOracleScore` has no pick-rate input), so a missing
  // pick rate must not empty them; an augment with no measured win rate is left
  // out rather than ranked on a placeholder (26.21 plan P9).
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

  let poolLayerRemainder = augments.length;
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
    countExcluded("lifecycle"),
  );
  appendPoolLayer(
    "seen",
    t("poolStepSeen"),
    t("poolStepSeenDetail", { source: getStatsProvider().name }),
    countExcluded("unseen"),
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

  // Without a member pool, count what the game can offer now: retired and
  // disabled rows are known entities, never part of any champion's pool.
  const offerable = augments.filter(isConfirmedLive);
  const poolRaritySummary: PoolRaritySummary[] = [
    {
      key: "silver",
      label: t("silver"),
      count: pool?.silver.length ?? offerable.filter((augment) => augment.rarity === "silver").length,
    },
    {
      key: "gold",
      label: t("gold"),
      count: pool?.gold.length ?? offerable.filter((augment) => augment.rarity === "gold").length,
    },
    {
      key: "prismatic",
      label: t("prismatic"),
      count: pool?.prismatic.length ?? offerable.filter((augment) => augment.rarity === "prismatic").length,
    },
  ];

  // every augment mention carries its letter, WR and PR (null index: stats off)
  const tagIndex = loadAugmentTagIndex();
  const tailoredHighlights: TailoredHighlight[] = scoredAugments.slice(0, 6).map(({ aug, score }) => ({
    aug: { ...displayAugment(aug), kit_tags: (aug.kit_tags ?? []).map(kitLabel) },
    score,
    meta: tagIndex ? metaFor(tagIndex, aug) : undefined,
  }));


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
        .map((row) => ({ label: row.label, value: formatUpTo(row.value, 3, locale) }))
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

  // The champion's playstyles: routes counted from our own matches plus the written notes
  // (zh-TW only so far; null in other languages, on another patch, or with nothing written).
  const playstyles = await loadPlaystyles(slug, locale, patch, abilityProfile);
  const playstyleAugments: Map<string, PlaystyleAugmentInfo> | null = augmentStats
    ? new Map(publicData.augments.map((a) => [a.slug, { name: localizedName(a, locale), icon: a.icon, rarity: a.rarity }] as const))
    : null;

  // ARAM: Mayhem's per-champion balance layer (game balance, not statistics).
  const modeBalance = loadModeBalance()?.champions[slug] ?? null;

  const championRoute = `/champions/${champ.slug}`;
  const { statisticsObservedAt } = await readPatchClocks();
  const championJsonLd = buildChampionDetailJsonLd(champ, locale, {
    url: localizedUrl(championRoute, locale as Locale),
    homeUrl: localizedUrl("/", locale as Locale),
    championsUrl: localizedUrl("/champions", locale as Locale),
    championsLabel: t("indexTitle"),
    name: champName,
    description: t("metaDetailDescription", { name: champName, patch }),
    patch,
    dateModified: statisticsObservedAt ?? undefined,
    tagLabels: champ.tags.map((tag) => (isRoleTag(tag) ? tFilters(tag) : tag)),
    // Classes exist only in English (the scraper's labels), so other locales omit them.
    classLabels: locale === "en" ? champ.classes : undefined,
    kitTagLabels: champ.kit_tags?.map(kitLabel),
    alternateNames: aliasesForPage("champions", champ.slug, locale).alternateNames,
  });

  return (
    <AdRailFrame detailPath={session ? null : championRoute}>
      <div>
        <JsonLd data={championJsonLd} />
        <EntityOpen event="champion_open" slug={champ.slug} />
        <ChampionHeader champ={champ} champions={champions} patch={patch} locale={locale} tab="overview" />

        <ChampionModeBalance
          championName={champName}
          balance={modeBalance}
          profile={abilityProfile ?? null}
          locale={locale}
        />

        <EntityHotfixes englishName={champ.name} locale={locale} className="mt-8" />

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

        {playstyles &&
          (playstyleAccess({ session: !!session, isAuthenticated }) === "full" ? (
            <ChampionPlaystyles championName={champName} view={playstyles} augments={playstyleAugments} locale={locale} />
          ) : (
            <ChampionPlaystylesGate championName={champName} labels={playstyles.labels} signInNextPath={`/champions/${slug}/pool`} />
          ))}

        {statsDetail.performance && (
          <ChampionPerformance
            championName={champName}
            // the high-rank bracket is Member depth (MemberChampionDepth, monetization plan M3)
            performance={{ ...statsDetail.performance, high: null }}
            source={getStatsProvider().name}
            locale={locale}
          />
        )}
        <MemberChampionDepth slug={slug} name={champName} />

        {statsDetail.performance && <V3AdSlot slot="v3-champion-stats" className="mx-auto my-10 max-w-[970px]" />}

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
        <V3AdSlot slot="v3-champion" className="mx-auto my-10 max-w-[970px]" />

        {abilityProfile && (
          <ChampionAbilities
            championSlug={slug}
            profile={abilityProfile}
            locale={locale}
            mayhemChanges={abilityChangesByKey(modeBalance, abilityProfile.abilities)}
          />
        )}

        <PoolConstructionSection
          title={t("poolConstruction")}
          subtitle={t("poolConstructionSubtitle", {
            name: champName,
            kept: pool?.total ?? offerable.length,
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
          signInUrl="/account#plans"
          signInNextPath={!isAuthenticated ? `/champions/${slug}/pool` : undefined}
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

        <EntityFaq
          items={championFaq(t, await getTranslations("faq"), champ, champName, publicData, locale, statisticsObservedAt)}
          url={localizedUrl(championRoute, locale as Locale)}
          locale={locale}
          className="mt-12 max-w-[720px]"
        />

        <RelatedGuides about="champion" slug={slug} locale={locale} className="mt-12 max-w-[720px]" />
        <ReportLink path={`/champions/${slug}`} locale={locale} className="mt-8" />
        </div>
      </div>
    </AdRailFrame>
  );
}

