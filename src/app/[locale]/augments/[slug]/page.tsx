import { ClientMessages } from "@/components/i18n/ClientMessages";
import type { Metadata } from "next";
import { NOINDEX, augmentIndexable } from "@/lib/seo/indexing";
import { V3AdSlot } from "@/components/ads/V3AdSlot";
import { AdRailFrame } from "@/components/ads/AdRailFrame";
import { MemberAugmentDepth } from "@/components/member/MemberAugmentDepth";
import { augmentPageCarriesAds } from "@/lib/ads/adsense";
import { OverlayPromo } from "@/components/overlay/OverlayPromo";
import { ReportLink } from "@/components/feedback/ReportLink";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { JsonLd } from "@/components/seo/JsonLd";
import { AlsoCalled } from "@/components/entities/AlsoCalled";
import { aliasesForPage } from "@/lib/aliases/load-aliases";
import type { Locale } from "@/i18n/routing";
import { PRERENDERED_LOCALES } from "@/i18n/locales";
import { localizedName, nativeDescription, type LocalizedDescriptionRecord, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { shownWikiText } from "@/lib/augments/wiki-text";
import { withShownWiki } from "@/lib/augments/wiki-contradictions";
import { linkedHrefs, markWikiEntities, wikiMatcher } from "@/lib/augments/wiki-entities";
import { entityLinks } from "@/lib/augments/wiki-entity-links";
import { WikiText } from "@/components/augments/WikiText";
import { WikiLicense } from "@/components/augments/WikiLicense";
import { localizedUrl } from "@/lib/site";
import { assetSrc } from "@/lib/assets/asset-src";
import { buildAugmentDetailJsonLd } from "@/lib/seo/augment-detail";
import { buildPatchSummary } from "@/lib/seo/patch-summary";
import { readPatchClocks } from "@/lib/data/clocks";

// Each resolved availability status gets its own sentence. Collapsing them
// onto "removed" is what made disabled augments read as deleted.
const AVAILABILITY_SUMMARY_KEYS: Record<string, string> = {
  disabled: "patchSummaryDisabled",
  removed: "patchSummaryRemoved",
  unverified_legacy: "patchSummaryUnverified",
  candidate_registry_present: "patchSummaryCandidate",
};
import { readAbilitiesFile, readAugmentsFile, readChampionsFile, readItemsFile } from "@/lib/data/read-public-file";
import { loadBuildFeed } from "@/lib/data/build-feed";
import { augmentHeadlineCore, computeChampionBuilds, headlineCore, resolveBuildItems, type FeedBuilds } from "@/lib/champions/champion-builds";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import type { ItemsFile } from "@/lib/items/catalog";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";
import { isDisabled, isNewThisPatch, noCurrentStatsKey, unseenThisPatch } from "@/lib/augments/availability";
import { addedRecently } from "@/lib/augments/recent";
import { AugmentChampionBuilds, type AugmentChampionBuild } from "@/components/augments/AugmentChampionBuilds";
import { AugmentCommonItems, type CommonItemRow } from "@/components/augments/AugmentCommonItems";
import { commonItems } from "@/lib/augments/common-items";
import type { AugmentRarity, AugmentType } from "@/lib/types";
import { LetterChip } from "@/components/grades/LetterChip";
import { loadScorePack } from "@/lib/score/pack";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { ChangeCard } from "@/components/augments/ChangeCard";
import { EntityHotfixes } from "@/components/patch-notes/EntityHotfixes";
import { GameText, hasUnfilledValues } from "@/components/augments/GameText";
import { keywordLabels, resolveKeywordSlots, stripIconSlots, type GameTextKeywords } from "@/lib/augments/game-text";
import { AugmentChampions, type AugmentChampionMeta } from "@/components/augments/AugmentChampions";
import { bestPickRound, computeAugmentRoles, loadAugmentChampions, loadMostPlayedChampions, loadOfferedCounts, restrictedChampions, restrictedTo, type AugmentChampionsFeed, type RoleRow } from "@/lib/augments/augment-champions";
import { AugmentEligibleChampions, type EligibleChampion, type MarkedAbility } from "@/components/augments/AugmentEligibleChampions";
import { AugmentRoles } from "@/components/augments/AugmentRoles";
import { AugmentGuide } from "@/components/augments/AugmentGuide";
import { augmentGuide } from "@/lib/augments/augment-guides";
import { VerifiedInteractions, type ResolvedInteractionRow } from "@/components/augments/VerifiedInteractions";
import { buildInteractionContext, verifiedInteractions } from "@/lib/augments/verified-interactions";
import { riotAugmentRecord } from "@/lib/augments/riot-augment-record";
import { Delta } from "@/components/ui/broadcast";
import { shortMonthDay } from "@/lib/i18n/short-date";
import { StatsFreshLine } from "@/components/ui/StatsFreshLine";
import { loadAugmentStats, loadChanges } from "@/lib/augments/broadcast-stats";
import { pageMetadata, withAliases } from "@/lib/seo/page-metadata";
import { fitTail, leadSentence, leadSentences, nameList, percent, sentences } from "@/lib/seo/live-description";
import { RelatedGuides } from "@/components/guides/RelatedGuides";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import { EntityFaq } from "@/components/seo/EntityFaq";
import { longDate, type FaqItem } from "@/lib/seo/faq";
import { getStatsProvider } from "@/lib/data/stats-provider";
import { augmentTooltip, championTooltips, itemTooltip, type TooltipValue } from "@/lib/game-tooltips/data";
import { abilityTerms, mentioningAbilities, wikiAbilityList, wikiNamedAbilities, type AbilityText } from "@/lib/augments/ability-mentions";
import { GameTooltip } from "@/components/game/GameTooltip";
import { EntityOpen } from "@/components/analytics/EntityOpen";
import { WeaponOfDestinyTable, type WodTableRow } from "@/components/augments/WeaponOfDestinyTable";
import { itemStatParts, panelChecked, readWodChanges, readWodConstants, statSetKey, upgradeRow, withGains, wodItems, wodRowChange } from "@/lib/augments/weapon-of-destiny";
import { itemClass, mayhemCatalog } from "@/lib/items/catalog";

// ─── Types ───────────────────────────────────────────────────────────────────

interface AugmentRecord extends LocalizedDescriptionRecord {
  augmentId?: string;
  slug: string;
  name: string;
  rarity: AugmentRarity;
  type?: AugmentType;
  icon?: string;
  wikiDescription?: string;
  description_values?: Record<string, TooltipValue>;
  kit_tags?: string[];
  name_zh_TW?: string;
  name_zh_CN?: string;
  name_ja?: string;
  name_ko?: string;
  availability?: { status?: string };
  flags?: {
    lifecycle?: string;
    lifecycle_patch?: string;
    lifecycle_event?: string;
    lifecycle_provenance?: string;
  };
}

interface AugmentsData {
  patch?: string;
  augments: AugmentRecord[];
}

// ─── Data helpers ─────────────────────────────────────────────────────────────

async function loadAugmentsData(): Promise<AugmentsData> {
  return readAugmentsFile<AugmentsData>();
}

async function loadAugments(): Promise<AugmentRecord[]> {
  const data = await loadAugmentsData();
  return data.augments;
}

// ─── Styles ───────────────────────────────────────────────────────────────────

// Square Broadcast chip in the rarity's own color, matching the icon's ring.
const RARITY_BADGE: Record<AugmentRarity, string> = {
  prismatic: "border-[var(--color-rarity-prismatic)]/55 bg-[var(--color-rarity-prismatic)]/10 text-[var(--color-rarity-prismatic)]",
  gold: "border-[var(--color-rarity-gold)]/50 bg-[var(--color-rarity-gold)]/10 text-[var(--color-rarity-gold)]",
  silver: "border-[var(--color-rarity-silver)]/55 bg-[var(--color-rarity-silver)]/10 text-[var(--color-rarity-silver)]",
};

const KIT_TAGS = new Set(["attack", "ability", "cc", "crit", "dot", "haste", "heal_shield", "movement", "on_hit", "tank", "mana"]);

// ─── Static params ────────────────────────────────────────────────────────────

// Languages outside PRERENDERED_LOCALES render on first visit; unknown
// params still 404 through the page's own notFound().

/** Strong champions whose core build the augment page shows. */
const BUILDS_SHOWN = 3;
export const dynamicParams = true;

export async function generateStaticParams() {
  // No try/catch: a data read failure must fail the
  // build loudly instead of publishing a site with zero augment pages.
  const augments = await loadAugments();
  return PRERENDERED_LOCALES.flatMap((locale) =>
    augments.map((augment) => ({ locale, slug: augment.slug })),
  );
}

/** Champions named in the search description: the top of "who should take it". */
const LIVE_DESCRIPTION_CHAMPIONS = 3;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const t = await getTranslations({ locale, namespace: "augments" });
  const tChamp = await getTranslations({ locale, namespace: "champion" });
  const augmentsData = await loadAugmentsData();
  const augments = augmentsData.augments;
  const found = augments.find((a) => a.slug === slug);
  if (!found) notFound();
  // the key points check their own wiki sentences; everything else shows the wiki text only while Riot's tooltip agrees
  const rawWiki = found.wikiDescription;
  const augment = withShownWiki(found);

  const name = localizedName(augment, locale);
  const rarity = {
    prismatic: tChamp("prismatic"),
    gold: tChamp("gold"),
    silver: tChamp("silver"),
  }[augment.rarity];
  const route = `/augments/${augment.slug}`;
  const tc = await getTranslations({ locale, namespace: "common" });
  const aliases = aliasesForPage("augments", augment.slug, locale);
  const titleName = aliases.title ? tc("nameWithAlias", { name, alias: aliases.title }) : name;
  const keywords = keywordLabels(await getTranslations({ locale, namespace: "gameText" }));
  const guide = augment.availability?.status === "confirmed_live" ? augmentGuide(slug, { wiki: rawWiki, riot: riotAugmentRecord(augment.augmentId) }, locale) : null;
  // One English URL only. Keep the standard title if the upgrade data or guide disappears.
  const title = locale === "en" && slug === "weapon-of-destiny" && guide?.length && readWodConstants()?.goldValue
    ? t("metaItemUpgradesTitle", { name: titleName })
    : t("metaDetailTitle", { name: titleName, rarity });
  const lead = guide?.[0] ?? augmentEffectLead(augment, locale, keywords);
  const description = withAliases(
    sentences(
      locale,
      lead,
      (await augmentLiveDescription(t, augment, name, rarity, locale, lead)) ?? t("metaDetailDescription", { name, rarity }),
    ),
    aliases.description,
    tc,
  );
  const meta = pageMetadata({ locale, path: route, title, description });
  // wiki text plus template only: reachable, out of the index (seo/indexing.ts)
  return augmentIndexable(found) ? meta : { ...meta, robots: NOINDEX };
}

/**
 * The search snippet leads with what the augment does, the question most of
 * its searches ask: the first sentence of the wiki text in the page's language
 * (the page's own source order), else of Riot's card text when that sentence
 * has no slot the client would fill. Never English prose on another locale.
 */
function augmentEffectLead(augment: AugmentRecord, locale: string, keywords: GameTextKeywords): string | null {
  const wiki = shownWikiText(augment, locale);
  if (wiki) return leadSentence(wiki, locale) || null;
  const card = leadSentence(resolveKeywordSlots(stripIconSlots(nativeDescription(augment, locale)), keywords), locale);
  return card && !hasUnfilledValues(card, keywords) ? card : null;
}

/**
 * "How does it work?", answered in the page's language from the same text the
 * page shows: the wiki's opening sentences, else Riot's card text when no slot
 * in it is left for the client to fill (else its first sentence, on the same condition).
 */
function augmentEffectAnswer(augment: AugmentRecord, locale: string, keywords: GameTextKeywords): string | null {
  const wiki = shownWikiText(augment, locale);
  const answer = leadSentences(wiki || resolveKeywordSlots(stripIconSlots(nativeDescription(augment, locale)), keywords), locale);
  // card text with a number only the client fills: its first sentence still answers when it has none
  return answer && !hasUnfilledValues(answer, keywords) ? answer : augmentEffectLead(augment, locale, keywords);
}

/**
 * The search snippet states what the page's header and "who should take it"
 * say: win and pick rate, and the champions with the highest win rate on it.
 * After an effect lead the rates come in their short sentence (no name,
 * rarity or mode, which the title already carries), so a result cut near 160
 * characters still shows them. Null (the static description) for a retired
 * augment, thin data or the augment-stats kill switch, the cases where the
 * page shows no rates.
 */
async function augmentLiveDescription(
  t: Awaited<ReturnType<typeof getTranslations<"augments">>>,
  augment: { augmentId?: string | null; availability?: { status?: string } | null },
  name: string,
  rarity: string,
  locale: string,
  lead: string | null,
): Promise<string | null> {
  const stats = loadAugmentStats();
  const id = augment.augmentId;
  const stat = augment.availability?.status === "confirmed_live" && id ? stats?.byId.get(id) : undefined;
  if (!stats?.patch || !id || !stat || stat.thin || stat.wr == null || stat.pr == null) return null;
  const who = loadAugmentChampions(id, stat.wr, LIVE_DESCRIPTION_CHAMPIONS);
  let best: string[] = [];
  if (who.available && who.best.length) {
    const { champions } = await readChampionsFile<{ champions: (LocalizedNameRecord & { slug: string })[] }>();
    const bySlug = new Map(champions.map((c) => [c.slug, c]));
    best = who.best.flatMap((row) => {
      const champion = bySlug.get(row.slug);
      return champion ? [localizedName(champion, locale)] : [];
    });
  }
  const body = sentences(
    locale,
    lead
      ? t("metaLiveStatsShort", { patch: stats.patch, wr: percent(stat.wr, locale), pr: percent(stat.pr, locale) })
      : t("metaLiveStats", { name, rarity, patch: stats.patch, wr: percent(stat.wr, locale), pr: percent(stat.pr, locale) }),
    best.length ? t("whoAnswerBest", { name, best: nameList(best, locale) }) : null,
  );
  // the closing sentence is measured against the whole snippet, effect lead included
  const before = sentences(locale, lead, body);
  return fitTail(locale, before, t("metaLiveTail")) === before ? body : sentences(locale, body, t("metaLiveTail"));
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function AugmentDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("augments");
  const tChamp = await getTranslations("champion");
  const gameTextKeywords = keywordLabels(await getTranslations("gameText"));

  const augmentsData = await loadAugmentsData();
  const augments = augmentsData.augments;
  const found = augments.find((a) => a.slug === slug);
  if (!found) notFound();
  // the key points check their own wiki sentences; everything else shows the wiki text only while Riot's tooltip agrees
  const rawWiki = found.wikiDescription;
  const augment = withShownWiki(found);

  const augmentName = localizedName(augment, locale);
  const rarityLabel: Record<AugmentRarity, string> = {
    prismatic: tChamp("prismatic"),
    gold: tChamp("gold"),
    silver: tChamp("silver"),
  };

  const typeBadgeKey =
    augment.type === "ability"
      ? "badgeAbility"
      : augment.type === "quest"
        ? "badgeQuest"
        : null;


  // the public catalog carries no augment id: resolve it through the internal catalog (null while statistics are off)
  const pack = loadScorePack();
  const augmentId = pack ? [...pack.catalog.values()].find((a) => a.slug === augment.slug)?.augmentId : undefined;
  const tt = await getTranslations("tiers");
  const tp = await getTranslations("pick");
  const tb = await getTranslations("bc");
  const tl = await getTranslations("augList");
  const kitTagLabel = (tag: string) => (KIT_TAGS.has(tag) ? tb(`kitTag.${tag}`) : tag);

  const wikiUrl = `https://wiki.leagueoflegends.com/en-us/${encodeURIComponent(
    augment.name.replace(/ /g, "_"),
  )}`;
  const route = `/augments/${augment.slug}`;
  const pageUrl = localizedUrl(route, locale as Locale);
  // The augment catalog describes CURRENT game rules, so it is stamped with
  // the structural clock, not with whatever patch the statistics feed has
  // finished aggregating.
  const clocks = await readPatchClocks();
  const augmentJsonLd = buildAugmentDetailJsonLd(augment, locale, {
    url: pageUrl,
    dateModified: clocks.statisticsObservedAt ?? undefined,
    alternateNames: aliasesForPage("augments", augment.slug, locale).alternateNames,
    homeUrl: localizedUrl("/", locale as Locale),
    name: augmentName,
    // The wiki text in the page's language, else the client's own description
    // when no number in it is left for the client to fill; never English prose
    // on another locale, never a raw "@BaseMinionAdd@".
    description:
      shownWikiText(augment, locale) ||
      augmentEffectAnswer(augment, locale, gameTextKeywords) ||
      t("metaDetailDescription", {
        name: augmentName,
        rarity: rarityLabel[augment.rarity],
      }),
    augmentsUrl: localizedUrl("/augments", locale as Locale),
    augmentsLabel: t("title"),
    rarityLabel: rarityLabel[augment.rarity],
  });
  const patchSummary = buildPatchSummary(
    {
      patch: clocks.structuralPatch,
      availabilityStatus: augment.availability?.status,
      lifecyclePatch: augment.flags?.lifecycle_patch,
      lifecycleEvent: augment.flags?.lifecycle_event,
      lifecycleProvenance: augment.flags?.lifecycle_provenance,
    },
    {
      title: t("patchSummaryTitle"),
      body: ({ patch }) => t("patchSummaryBody", { name: augmentName, patch }),
      availability: (status) =>
        AVAILABILITY_SUMMARY_KEYS[status]
          ? t(AVAILABILITY_SUMMARY_KEYS[status], { name: augmentName })
          : undefined,
      // A snapshot diff dates our OBSERVATION. Causal wording is reserved for
      // an authoritative record: Riot's patch notes, or the owner's review of
      // the evidence (augment-playable-patch.json).
      dated: ({ patch, event, provenance }) => {
        const causal = provenance === "riot_patch_notes" || provenance === "owner_review";
        if (event === "added") {
          return causal
            ? t("patchSummaryAddedIn", { name: augmentName, patch })
            : t("patchSummaryFirstObservedIn", { name: augmentName, patch });
        }
        if (event === "removed") {
          return causal
            ? t("patchSummaryRemovedIn", { name: augmentName, patch })
            : t("patchSummaryFirstObservedRemovedIn", { name: augmentName, patch });
        }
        return undefined;
      },
    },
  );

  const live = augment.availability?.status === "confirmed_live";
  const stats = loadAugmentStats();
  const statId = augment.augmentId ?? augmentId;
  const stat = live && statId ? (stats?.byId.get(statId) ?? null) : null;
  // A live augment the statistics feed has no row for: say so (and "new" only when the catalog dates it to this patch).
  const noData = live && !!stats && !stat;
  // no game in this patch's statistics offered it: said as the source shows it, never as a removal
  const unseen = noData && unseenThisPatch(augment, !!stat, stats?.patch, clocks.structuralPatch);
  // added in one of the last few releases: the hero says so (most searched augment pages are recent additions)
  const addedIn = addedRecently(augment, clocks.structuralPatch);
  const freshNoData = noData && !unseen && isNewThisPatch(augment, clocks.structuralPatch);
  const changes = (statId && loadChanges(augments).get(statId)) || [];
  // The high-rank bracket rate is Member depth (MemberAugmentDepth, monetization plan M3): never in this static page.
  // Who should take it: each champion's own win rate with this augment, public (owner decision 2026-10-28).
  const who = stat && statId ? loadAugmentChampions(statId, stat.wr) : null;
  const whoChampions = new Map<string, AugmentChampionMeta>();
  let roleRows: RoleRow[] = [];
  if (who?.available && statId) {
    const { champions } = await readChampionsFile<{ champions: (LocalizedNameRecord & { slug: string; icon: string; tier?: string | null; tags?: string[] })[] }>();
    // by role: champions grouped by their main class, like a guide's "assassins: Ekko, Talon, Zed"
    const roleOf = new Map(champions.map((c) => [c.slug, c.tags?.[0]]));
    const feed = loadBuildFeed<AugmentChampionsFeed>();
    roleRows = feed ? computeAugmentRoles(feed, statId, who.baseline, (slug) => roleOf.get(slug)) : [];
    const wanted = new Set([...who.best, ...who.worst].map((r) => r.slug).concat(roleRows.flatMap((r) => r.top)));
    for (const c of champions) {
      if (wanted.has(c.slug)) whoChampions.set(c.slug, { name: localizedName(c, locale), icon: c.icon, tier: c.tier ?? null });
    }
  }
  // The core builds of the champions it is strongest with: the headline core of
  // their games that held this augment (the provider's per-augment builds, kept
  // for each champion's most played augments), else the champion's own headline
  // core (its Plan tab's first), marked as from all its games.
  const whoBuilds: AugmentChampionBuild[] = [];
  if (who?.available && statId) {
    const feed = loadBuildFeed<{ champions?: Record<string, { builds?: FeedBuilds }> }>();
    const augmentStats = augmentStatsEnabled();
    const cores = who.best.slice(0, BUILDS_SHOWN).flatMap((r) => {
      const builds = computeChampionBuilds(feed?.champions?.[r.slug]?.builds, PICK_MIN_GAMES, { augmentStats });
      const own = augmentHeadlineCore(builds, statId, PICK_MIN_GAMES);
      const core = own ?? headlineCore(builds, PICK_MIN_GAMES);
      const champion = whoChampions.get(r.slug);
      return core && champion ? [{ slug: r.slug, champion, core, withAugment: own != null }] : [];
    });
    if (cores.length) {
      const info = resolveBuildItems(cores.flatMap((c) => c.core.items), await readItemsFile<ItemsFile>(), locale);
      for (const { slug, champion, core, withAugment } of cores) {
        const items = core.items.flatMap((id) => (info[id] ? [{ id, ...info[id] }] : []));
        if (items.length) whoBuilds.push({ slug, champion, items, withAugment });
      }
    }
  }
  // What players who held it ended the game with, from our own collected matches
  // (counts and shares, no win rate; off with the stats kill switch).
  const common = augmentStatsEnabled() ? commonItems(augment.slug, clocks.structuralPatch) : null;
  const commonRows: CommonItemRow[] = [];
  if (common) {
    const info = resolveBuildItems(common.items.map((it) => it.id), await readItemsFile<ItemsFile>(), locale);
    for (const it of common.items) if (info[it.id]) commonRows.push({ id: it.id, ...info[it.id], share: it.share });
  }
  // Weapon of Destiny: what one upgrade adds to each item it can bind (Riot's values,
  // the wiki's equal split; src/lib/augments/weapon-of-destiny.ts). Not a statistic.
  const wod = augment.slug === "weapon-of-destiny" ? readWodConstants() : null;
  let wodRows: WodTableRow[] = [];
  if (wod?.goldValue) {
    const data = await readItemsFile<ItemsFile>();
    const stats = (id: number) => itemStatParts(itemTooltip(id, locale) ?? itemTooltip(id, "en"));
    const wodChanges = readWodChanges();
    const items = wodItems(data, mayhemCatalog(data), (id) => statSetKey(itemStatParts(itemTooltip(id, "en"))), (i) => itemClass(i) === "legendary");
    const info = resolveBuildItems(items.flatMap((it) => (it.id != null ? [String(it.id)] : [])), data, locale);
    // the items players who held it finished with come first, then fewest stats (biggest steps), then by name
    const first = new Map(commonRows.map((r, i) => [r.id, i]));
    const collator = new Intl.Collator(locale);
    const built: { row: WodTableRow; shares: number; first: number }[] = [];
    for (const it of items) {
      const id = it.id == null ? null : String(it.id);
      if (id == null || it.ambiguous || !info[id]) continue;
      const up = upgradeRow(stats(it.id!), wod);
      if ("gap" in up) continue;
      // a row the latest patch moved carries the older patch's numbers (scripts/weapon_of_destiny_changes.ts)
      const moved = wodRowChange(id, up, wodChanges, wod.patch);
      const change = moved && { patch: moved.patch, since: moved.since, before: moved.before && withGains(up.gains, moved.before) };
      built.push({ row: { id, ...info[id], gains: up.gains, fixed: up.fixed, checked: panelChecked(id, up), change }, shares: up.shares, first: first.get(id) ?? Infinity });
    }
    // rows the latest patch moved come first, then as below
    const movedFirst = (b: { row: WodTableRow }) => (b.row.change ? 0 : 1);
    built.sort((a, b) => movedFirst(a) - movedFirst(b) || a.first - b.first || a.shares - b.shares || collator.compare(a.row.name, b.row.name));
    wodRows = built.map((b) => b.row);
  }
  // The first-screen next step: build plans of the champions that play it most
  // (the provider's game counts, no rate shown; off with the kill switch).
  // Only 8 of 100 augment views went on to another page (vitals, 2026-11-26).
  const mostPlayed: { slug: string; name: string; icon: string }[] = [];
  const mostPlayedSlugs = live && statId ? loadMostPlayedChampions(statId) : [];
  if (mostPlayedSlugs.length) {
    const { champions } = await readChampionsFile<{ champions: (LocalizedNameRecord & { slug: string; icon: string })[] }>();
    const bySlug = new Map(champions.map((c) => [c.slug, c]));
    for (const slug of mostPlayedSlugs) {
      const c = bySlug.get(slug);
      if (c) mostPlayed.push({ slug, name: localizedName(c, locale), icon: c.icon });
    }
  }
  const whoBuildsLead = whoBuilds.length && whoBuilds.every((b) => b.withAugment) ? "whoBuildsLeadAugment" : whoBuilds.some((b) => b.withAugment) ? "whoBuildsLeadMixed" : "whoBuildsLead";
  // Questions and answers from the same numbers the header and "who should take it" show.
  const tq = await getTranslations("faq");
  const tgt = await getTranslations("gameTooltip");
  // Riot's own tooltip with the Mayhem numbers filled in (scripts/game_tooltips.py)
  const tooltip = augment.augmentId ? augmentTooltip(augment.augmentId, locale) : null;
  const faq: FaqItem[] = [];
  if (stats?.patch && stat && !stat.thin && stat.wr != null && stat.pr != null) {
    faq.push({
      question: tq("augmentGoodQ", { name: augmentName }),
      answer: t("metaLiveStats", { name: augmentName, rarity: rarityLabel[augment.rarity], patch: stats.patch, wr: percent(stat.wr, locale), pr: percent(stat.pr, locale) }),
    });
  }
  const bestPlans = who?.available ? who.best.slice(0, 3).flatMap((row) => {
    const champion = whoChampions.get(row.slug);
    return champion ? [{ ...row, name: champion.name }] : [];
  }) : [];
  let pickAdvice: string | null = null;
  // the answer to "which champions", said under the heading that asks it (and once more in the FAQ)
  let whoAnswer: string | null = null;
  if (who?.available) {
    const named = (rows: typeof who.best) =>
      rows.slice(0, 3).flatMap((r) => {
        const champion = whoChampions.get(r.slug);
        return champion ? [t("whoAnswerItem", { champion: champion.name, wr: formatDecimal(r.wr, 1, locale) })] : [];
      });
    const top = named(who.best);
    const bottom = named(who.worst);
    if (top.length) {
      whoAnswer = sentences(
        locale,
        t("whoAnswerBest", { name: augmentName, best: nameList(top, locale) }),
        bottom.length ? t("whoAnswerWorst", { worst: nameList(bottom, locale) }) : null,
      );
      faq.push({ question: tq("augmentWhoQ", { name: augmentName }), answer: whoAnswer });
    }
    const round = bestPickRound(who.rounds, who.baseline);
    if (round) {
      pickAdvice = t("whoRoundsBest", { name: augmentName, pick: round.pick, wr: formatDecimal(round.wr!, 1, locale), delta: formatDecimal(round.wr! - who.baseline, 1, locale) });
      faq.push({
        question: tq("augmentPickQ", { name: augmentName }),
        answer: pickAdvice,
      });
    }
    // what its strongest champions build, said with the section's own caveat: the builds are theirs, not the augment's
    if (whoBuilds.length) {
      faq.push({
        question: tq("augmentBuildsQ", { name: augmentName }),
        answer: sentences(
          locale,
          ...whoBuilds.map((b) => tq("augmentBuildsRow", { champion: b.champion.name, items: nameList(b.items.map((it) => it.name), locale) })),
          t(whoBuildsLead, { name: augmentName }),
        ),
      });
    }
  }
  const faqDate = faq.length ? longDate(stats?.dataDate, locale) : null;
  // what it does comes first: it is what most searches for an augment ask
  const effectAnswer = augmentEffectAnswer(augment, locale, gameTextKeywords);
  if (effectAnswer) faq.unshift({ question: tq("augmentWorkQ", { name: augmentName }), answer: effectAnswer, gameText: true });
  // what people build with it comes right after what it does
  if (common && commonRows.length) {
    const items = nameList(commonRows.map((it) => t("commonItemsItem", { item: it.name, share: percent(it.share, locale) })), locale);
    const rows = new Intl.NumberFormat(locale).format(common.rows);
    faq.splice(effectAnswer ? 1 : 0, 0, { question: tq("augmentItemsQ", { name: augmentName }), answer: tq("augmentItemsA", { name: augmentName, rows, patch: common.patch, champions: common.champions, items }) });
  }
  // the one thing a quoted answer can't do for the reader: rank the three cards they were offered
  if (live) faq.push({ question: tq("augmentOfferedQ", { name: augmentName }), answer: tq("augmentOfferedA", { url: localizedUrl("/pick", locale as Locale) }) });
  if (faqDate) faq.push({ question: tq("updatedQ"), answer: tq("updatedA", { source: getStatsProvider().name, date: faqDate }) });
  const currentChange = changes.find((c) => c.patch === clocks.structuralPatch) ?? null;
  // The wiki's full text translated into this language, when a current
  // translation exists; otherwise Riot's in-game card text.
  const wikiTranslation = locale === "en" ? "" : shownWikiText(augment, locale);
  // wiki-style entities: a translation links only what the English wiki text of this augment links
  const enWiki = augment.wikiDescription ? markWikiEntities(augment.wikiDescription, wikiMatcher("en", await entityLinks("en"))) : null;
  const wikiParts =
    locale === "en"
      ? enWiki
      : wikiTranslation
        ? markWikiEntities(wikiTranslation, wikiMatcher(locale, await entityLinks(locale)), enWiki ? linkedHrefs(enWiki) : new Set<string>())
        : null;
  const description = wikiTranslation || nativeDescription(augment, locale);
  // hand-written key points, each shown only while the Riot values and texts it rests on are current
  const guide = augmentGuide(augment.slug, { wiki: rawWiki, riot: riotAugmentRecord(augment.augmentId) }, locale);
  const rawInteractions = live ? verifiedInteractions(augment.slug, buildInteractionContext(augments), locale) : null;
  const interactions: ResolvedInteractionRow[] | null = rawInteractions
    ? rawInteractions.map((row) => ({
        ...row,
        targets: row.targets.flatMap((targetSlug) => {
          const target = augments.find((a) => a.slug === targetSlug);
          return target ? [{ slug: target.slug, name: localizedName(target, locale) }] : [];
        }),
      }))
    : null;
  const statsDate = stats?.dataDate ? shortMonthDay(stats.dataDate, locale) : null;
  const deltaTitle = stats?.previousDate ? tb("deltaSince", { date: shortMonthDay(stats.previousDate, locale) }) : null;
  const iconNote = currentChange
    ? tb("changedNote", { kind: tb(`kind.${currentChange.kind}`), patch: currentChange.patch })
    : null;
  // a champion-restricted augment says how many champions get it, never "Any champion"
  const offeredCounts = loadOfferedCounts();
  const onlyFor = restrictedTo(offeredCounts, statId, stat?.thin ?? true);
  // ...and which champions those are, from the same rows (the game publishes no list)
  const eligibleSlugs = restrictedChampions(offeredCounts, statId, stat?.thin ?? true);
  let eligible: (EligibleChampion & { nameEn: string })[] = [];
  let championNamesEn: string[] = [];
  if (eligibleSlugs?.length) {
    const { champions } = await readChampionsFile<{ champions: (LocalizedNameRecord & { slug: string; icon: string; tier?: string | null })[] }>();
    championNamesEn = champions.map((c) => c.name);
    const bySlug = new Map(champions.map((c) => [c.slug, c]));
    eligible = eligibleSlugs
      .flatMap((s) => {
        const c = bySlug.get(s);
        return c ? [{ slug: s, name: localizedName(c, locale), nameEn: c.name, icon: c.icon, tier: c.tier ?? null }] : [];
      })
      .sort((a, b) => a.name.localeCompare(b.name, locale));
  }
  const eligiblePatch = eligible.length ? (loadBuildFeed<{ patch?: string }>()?.patch ?? null) : null;
  // Spin To Win: mark each champion's abilities whose own Riot text says they spin (Jason 2026-11-20)
  const terms = eligible.length ? abilityTerms(statId) : null;
  if (terms) {
    type Ability = LocalizedNameRecord & { key: string; description?: string; description_zh_TW?: string };
    const { profiles } = await readAbilitiesFile<{ profiles: Record<string, { abilities?: Ability[] }> }>();
    const wikiList = wikiAbilityList(rawWiki);
    const plain = (parts: unknown[] | undefined) =>
      (parts ?? []).map((p) => (typeof p === "string" ? p : " ")).join("").replace(/<[^>]+>/g, " ");
    eligible = eligible.map((c) => {
      const abilities = profiles[c.slug]?.abilities ?? [];
      const en = championTooltips(c.slug, "en");
      const zh = championTooltips(c.slug, "zh-TW");
      const slot = (key: string) => (key === "passive" ? "P" : key.toUpperCase());
      const texts: AbilityText[] = abilities.map((a) => ({
        key: a.key,
        nameEn: a.name,
        nameZh: a.name_zh_TW ?? "",
        textEn: `${a.description ?? ""} ${plain(en[slot(a.key)]?.text)}`,
        textZh: `${a.description_zh_TW ?? ""} ${plain(zh[slot(a.key)]?.text)}`,
      }));
      const riot = new Set(mentioningAbilities(terms, texts).map((m) => m.key));
      // the LoL Wiki's list, shown apart: a community source, not Riot's text
      const named = (part: string | undefined) => new Set(part ? wikiNamedAbilities(part, c.nameEn, championNamesEn, texts) : []);
      const listed = named(wikiList?.listed);
      const pending = named(wikiList?.pending);
      const marked = abilities.flatMap((a) => {
        const source: MarkedAbility["source"] | null = riot.has(a.key) ? "riot" : listed.has(a.key) ? "wiki" : pending.has(a.key) ? "wikiPending" : null;
        return source ? [{ slot: slot(a.key), name: localizedName(a, locale), source }] : [];
      });
      return { ...c, abilities: marked };
    });
    // champions with an ability Riot's text marks first, then the wiki's, each group in name order
    const rank = (c: EligibleChampion) => (c.abilities?.some((a) => a.source === "riot") ? 0 : c.abilities?.length ? 1 : 2);
    eligible.sort((a, b) => rank(a) - rank(b));
  }
  const kitLine =
    [...(augment.kit_tags ?? []).map(kitTagLabel), onlyFor ? tl("onlyChampions", { count: onlyFor }) : null].filter(Boolean).join(" · ") ||
    tl("anyChampion");

  return (
    <ClientMessages scope="augment"><AdRailFrame detailPath={live && guide?.length ? route : null}>
      <JsonLd data={augmentJsonLd} />
      <EntityOpen event="augment_open" slug={augment.slug} />
      <div className="pb-[72px]" data-augment-guide={augment.slug}>
        {/* ─── Header (Broadcast): chrome rarity icon, name, kit, the stat box ─── */}
        <section className="pt-6" data-track-section="header">
          <div className="flex items-center justify-between gap-4">
            <Link
              href="/augments"
              className="font-display text-sm font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
            >
              ← {t("detailBack")}
            </Link>
            <a href={wikiUrl} target="_blank" rel="noopener noreferrer" data-track="augment_wiki_link" className="bc-link text-[13px]">
              LoL Wiki ↗
            </a>
          </div>
          {/* Both columns start on one line; the icon centres on the name block; the stat column keeps one right edge. */}
          <div className="mt-[22px] grid items-start gap-x-10 gap-y-6 md:grid-cols-[minmax(0,1fr)_auto]">
            <div className="flex min-w-0 flex-wrap items-center gap-[22px]">
              <span className="md:hidden">
                <AugmentIcon src={augment.icon} name={augmentName} rarity={augment.rarity} label={rarityLabel[augment.rarity]} note={iconNote} retired={!live} size={76} />
              </span>
              <span className="hidden md:block">
                <AugmentIcon src={augment.icon} name={augmentName} rarity={augment.rarity} label={rarityLabel[augment.rarity]} note={iconNote} retired={!live} size={104} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`font-display inline-flex h-[22px] items-center border px-2 text-[12px] font-bold uppercase leading-none tracking-[.1em] ${RARITY_BADGE[augment.rarity]}`}>{rarityLabel[augment.rarity]}</span>
                  {typeBadgeKey && (
                    <span className="font-display inline-flex h-[22px] items-center border border-[var(--color-border-hover)] px-2 text-[12px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-secondary)]">
                      {t(typeBadgeKey)}
                    </span>
                  )}
                  {addedIn && (
                    <span className="font-display inline-flex h-[22px] items-center bg-[var(--color-neon-primary)] px-2 text-[12px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-bg-primary)]">
                      {t("newSince", { patch: addedIn })}
                    </span>
                  )}
                  {currentChange && live && (
                    <span className="font-display inline-flex h-[22px] items-center border border-[oklch(0.74_0.19_295_/_0.6)] px-2 text-[12px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-neon-primary)]">
                      {currentChange.patch} {tb(`kind.${currentChange.kind}`)}
                    </span>
                  )}
                  {augment.availability?.status && !live && (
                    <span className="font-display inline-flex h-[22px] items-center border border-[var(--color-accent-god)]/50 bg-[var(--color-accent-god)]/10 px-2 text-[12px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-accent-god)]">
                      {t(`availability_${augment.availability.status}` as never)}
                    </span>
                  )}
                </div>
                <h1 className="mt-3 break-words font-display text-[clamp(36px,5.2vw,76px)] font-extrabold uppercase leading-[.9] text-[var(--color-text-primary)]">
                  {augmentName}
                </h1>
                <div className="mt-3 text-[15px] font-medium leading-[1.3] text-[var(--color-text-secondary)]">
                  <span className="sr-only">{t("detailKitSynergy")}: </span>
                  {kitLine}
                </div>
                <AlsoCalled kind="augments" entityKey={augment.slug} locale={locale} />
              </div>
            </div>
            <div className="flex flex-col items-start gap-2.5 max-md:w-full md:max-w-[20rem] md:items-end md:text-right">
              {stat && (stat.wr != null || stat.pr != null) && (
                <div className="bc-stats max-md:w-full [&>*]:flex-auto">
                  {/* Phones: the box spans the content width, and if the grade wraps under the rates each part fills its row (no empty cell). */}
                  <div className="px-4 pb-3.5 pt-3 sm:px-5">
                    <div className="flex items-baseline gap-2">
                      <span className="font-display text-[44px] font-extrabold leading-none text-[var(--color-text-primary)] tabular">
                        {stat.wr != null ? formatDecimal(stat.wr, 1, locale) : "—"}
                        {stat.wr != null && <span className="text-[22px] text-[var(--color-text-muted)]">%</span>}
                      </span>
                      <span className="font-display text-sm font-bold leading-none tracking-[.1em] text-[var(--color-text-muted)]">{tb("wr")}</span>
                      {/* The win-rate change sits beside the rate it belongs to; the pick-rate row below carries its own. */}
                      {stat.wrDay != null && (
                        <span className="font-display text-[13px] font-bold leading-none tracking-[.06em]">
                          <Delta value={stat.wrDay} className="text-[13px]" title={deltaTitle ?? undefined} />
                          {deltaTitle && <span className="sr-only">{deltaTitle}</span>}
                        </span>
                      )}
                    </div>
                    {stat.pr != null && (
                      <div className="mt-3 flex items-baseline gap-2 font-display text-[13px] font-bold uppercase leading-none tracking-[.06em]">
                        <span className="text-[var(--color-text-muted)]">{tb("pr")}</span>
                        <span className="text-[var(--color-text-secondary)] tabular">{formatDecimal(stat.pr, 1, locale)}%</span>
                        <Delta value={stat.prDay} className="text-[13px]" title={deltaTitle ?? undefined} />
                      </div>
                    )}
                  </div>
                  {stat.tier && (
                    <div className="flex flex-col justify-between px-4 pb-3.5 pt-3 sm:px-5">
                      <LetterChip
                        letter={stat.tier}
                        thin={stat.thin}
                        size="lg"
                        label={tp(stat.thin ? "gradeLabelThin" : "gradeLabel", { letter: stat.tier })}
                      />
                    </div>
                  )}
                </div>
              )}
              {noData && (
                <p className="font-display inline-flex min-h-[28px] items-center border border-[var(--color-border-hover)] px-3 text-[13px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-secondary)]">
                  {unseen ? tl("metaUnseen", { source: getStatsProvider().name }) : freshNoData ? tl("metaNew") : tl("metaNoStats")}
                </p>
              )}
              <StatsFreshLine measuredOn={stat ? (stats?.dataDate ?? null) : null}>
                {clocks.structuralPatch && tChamp("patchLabel", { patch: clocks.structuralPatch })}
                {stat && statsDate && <>{clocks.structuralPatch && " · "}{tb("statsUpdated", { date: statsDate })}</>}
              </StatsFreshLine>
              {stat && <p className="text-[12.5px] font-medium text-[var(--color-text-muted)] md:text-right">{tl("acrossAll")}</p>}
              {live && <OverlayPromo from="augment" />}
            </div>
          </div>
          {mostPlayed.length > 0 && (
            <nav aria-labelledby="augment-next" className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2" data-track-section="next">
              <h2 id="augment-next" className="font-display text-[13px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
                {t("nextTitle", { name: augmentName })}
              </h2>
              <ul className="flex flex-wrap gap-2">
                {mostPlayed.map((c) => (
                  <li key={c.slug}>
                    <Link
                      href={`/champions/${c.slug}/plan`}
                      prefetch={false}
                      className="inline-flex min-h-11 items-center gap-2 border border-[var(--color-border-hover)] py-1 pl-1 pr-3 text-[14px] font-semibold text-[var(--color-text-primary)] hover:border-[var(--color-neon-primary)]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={assetSrc(c.icon)} alt="" width={32} height={32} loading="lazy" className="size-8" />
                      {t("nextPlan", { champion: c.name })}
                    </Link>
                  </li>
                ))}
              </ul>
              <span className="text-[12.5px] text-[var(--color-text-muted)]">{t("nextSource", { source: getStatsProvider().name })}</span>
            </nav>
          )}
        </section>

        {/* Laptop and wider: how it works on the left (key points, the effect, its history); who takes it and what they
            build on the right, so both answers searchers ask for sit on the first screen. Phones: key points, who and
            builds, then the effect; with no key points the effect comes first. */}
        <div
          className={`mt-8 grid gap-x-12 gap-y-10 border-t border-[var(--color-border-default)] pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(320px,400px)] ${
            guide ? "lg:grid-rows-[auto_auto_1fr]" : "lg:grid-rows-[auto_1fr]"
          }`}
        >
          {guide && (
            <div className="min-w-0 lg:col-start-1 lg:row-start-1" data-track-section="key-points">
              <AugmentGuide name={augmentName} points={guide} />
            </div>
          )}

          <aside className={`flex min-w-0 flex-col gap-8 lg:col-start-2 lg:row-start-1 ${guide ? "lg:row-span-3" : "lg:row-span-2"}`}>
            {(pickAdvice || bestPlans.length > 0) && (
              <section aria-labelledby="augment-pick-advice" className="max-w-[68ch]" data-track-section="who">
                <h2 id="augment-pick-advice" className="font-display text-[clamp(24px,2.4vw,30px)] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">
                  {bestPlans.length ? t("whoTitle", { name: augmentName }) : tq("augmentPickQ", { name: augmentName })}
                </h2>
                {/* under "which champions" the champions come first; the pick round is said where its bars are */}
                {bestPlans.length && whoAnswer ? (
                  <p className="mt-3 text-[16px] font-medium leading-normal text-[var(--color-text-primary)]">{whoAnswer}</p>
                ) : (
                  pickAdvice && <p className="mt-3 text-[var(--color-text-secondary)]">{pickAdvice}</p>
                )}
                {bestPlans.length > 0 && (
                  <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                    {bestPlans.map((row) => (
                      <li key={row.slug}>
                        <Link href={`/champions/${row.slug}/plan`} prefetch={false} className="inline-flex min-h-11 items-center text-[var(--color-neon-primary)] underline underline-offset-4">
                          {tChamp("overviewOpenPlan", { champion: row.name })}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
            {common && commonRows.length > 0 && (
              <AugmentCommonItems name={augmentName} rows={common.rows} patch={common.patch} champions={common.champions} items={commonRows} locale={locale} />
            )}
            {who?.available && <div data-track-section="builds"><AugmentChampionBuilds compact name={augmentName} rows={whoBuilds} lead={whoBuildsLead} /></div>}
            {/* ─── the augment's tier across all champions (the source's S+ to C) ─── */}
            <section aria-labelledby="augment-grade" data-track-section="grade">
              <h2 id="augment-grade" className="bc-label">{tt("detailHeading")}</h2>
              {stat?.tier ? (
                <>
                  {/* the rates themselves are in the header box above: no second copy here */}
                  <p className="mt-2.5 text-[12.5px] leading-normal text-[var(--color-text-muted)]">{tt("detailNote", { letter: stat.tier })}</p>
                  <Link href={`/tier-list/${augment.rarity}`} className="bc-link mt-1 inline-flex min-h-11 items-center text-[13px]">
                    {tt("detailSeeList", { rarity: rarityLabel[augment.rarity] })}
                  </Link>
                </>
              ) : (
                <p className="mt-2.5 text-[14.5px] text-[var(--color-text-secondary)]">{unseen ? tt("detailUnseen", { source: getStatsProvider().name }) : noData ? tt("detailNoData") : stats ? tt("detailUngraded") : tt("unavailable")}</p>
              )}
            </section>
          </aside>

          <div className={`min-w-0 lg:col-start-1 ${guide ? "lg:row-start-2" : "max-lg:order-first lg:row-start-1"}`}>
            {/* ─── Effect: the localized text, with Riot's full English wiki text one tap away ─── */}
            <section aria-labelledby="augment-effect" data-track-section="effect">
              <h2 id="augment-effect" className="bc-h2">{t("detailEffect")}</h2>
              {tooltip && (
                <>
                  <GameTooltip entry={tooltip} className="mt-4 max-w-[68ch] text-[17px] text-[#dcd8e4]" />
                  {clocks.structuralPatch && (
                    <p className="mt-2 text-[12.5px] font-medium text-[var(--color-text-muted)]">{tgt("source", { patch: clocks.structuralPatch })}</p>
                  )}
                </>
              )}
              {tooltip ? (
                (wikiParts || description) && (
                  <details className="mt-4 max-w-[68ch] border border-[var(--color-border-default)] bg-[var(--color-bg-card)]">
                    <summary data-track="augment_wiki_text_open" className="bc-label flex min-h-11 cursor-pointer items-center px-3.5">
                      {tgt("wikiFallback")}
                    </summary>
                    <p data-game-text className="px-3.5 pb-3.5 text-[14.5px] leading-[1.55] text-[var(--color-text-secondary)]">
                      {wikiParts ? <WikiText parts={wikiParts} selfHref={`/augments/${augment.slug}`} /> : <GameText text={description} values={augment.description_values} />}
                    </p>
                    <WikiLicense text={t("detailWikiLicense")} href={wikiUrl} className="-mt-1.5 px-3.5 pb-3.5" />
                  </details>
                )
              ) : wikiTranslation && wikiParts ? (
                  <>
                    <p data-game-text className="mt-4 max-w-[68ch] text-[17px] leading-[1.75] text-[#dcd8e4]">
                      <WikiText parts={wikiParts} selfHref={`/augments/${augment.slug}`} />
                    </p>
                    <p className="mt-2 text-[12.5px] font-medium text-[var(--color-text-muted)]">{t("detailWikiTranslated")}</p>
                    <WikiLicense text={t("detailWikiLicense")} href={wikiUrl} className="mt-1" />
                  </>
                ) : locale === "en" && wikiParts && description === augment.wikiDescription ? (
                  <>
                    <p data-game-text className="mt-4 max-w-[68ch] text-[17px] leading-[1.75] text-[#dcd8e4]">
                      <WikiText parts={wikiParts} selfHref={`/augments/${augment.slug}`} />
                    </p>
                    <WikiLicense text={t("detailWikiLicense")} href={wikiUrl} />
                  </>
                ) : description ? (
                  <p data-game-text className="mt-4 max-w-[68ch] text-[17px] leading-[1.6] text-[#dcd8e4]">
                    <GameText text={description} values={augment.description_values} />
                  </p>
                ) : locale !== "en" && augment.wikiDescription ? (
                  <p className="mt-4 max-w-[68ch] text-[15px] leading-[1.55] text-[var(--color-text-secondary)]">
                    {t("detailNoLocalText")}
                  </p>
                ) : (
                  // no text in any language (orbitallaser in English, 26.21): never a bare heading
                  <p className="mt-4 max-w-[68ch] text-[15px] leading-[1.55] text-[var(--color-text-secondary)]">
                    {t("detailNoText")}
                  </p>
                )}
              {!tooltip && locale !== "en" && augment.wikiDescription && augment.wikiDescription !== description && (
                <details className="mt-4 max-w-[68ch] border border-[var(--color-border-default)] bg-[var(--color-bg-card)]">
                  <summary data-track="augment_wiki_text_open" className="bc-label flex min-h-11 cursor-pointer items-center px-3.5">
                    {hasUnfilledValues(description, gameTextKeywords) ? t("detailWikiNumbers") : t("detailWikiFull")}
                  </summary>
                  <p data-game-text lang="en" className="px-3.5 pb-3.5 text-[14.5px] leading-[1.55] text-[var(--color-text-secondary)]">
                    {enWiki ? <WikiText parts={enWiki} selfHref={`/augments/${augment.slug}`} /> : augment.wikiDescription}
                  </p>
                  <WikiLicense text={t("detailWikiLicense")} href={wikiUrl} className="-mt-1.5 px-3.5 pb-3.5" />
                </details>
              )}
            </section>
          </div>

          <div className={`flex min-w-0 flex-col gap-10 lg:col-start-1 ${guide ? "lg:row-start-3" : "lg:row-start-2"}`}>
            {wod && wodRows.length > 0 && (
              <WeaponOfDestinyTable rows={wodRows} gold={formatDecimal(wod.goldValue ?? 0, 0, locale)} patch={wod.patch} />
            )}
            {eligible.length > 0 && eligiblePatch && offeredCounts && (
              <AugmentEligibleChampions name={augmentName} champions={eligible} roster={offeredCounts.roster} patch={eligiblePatch} source={getStatsProvider().name} marksAbilities={!!terms} />
            )}

            {interactions && (
              <div data-track-section="interactions">
                <VerifiedInteractions rows={interactions} wikiUrl={wikiUrl} />
              </div>
            )}

            <EntityHotfixes englishName={augment.name} locale={locale} />

            {changes.length > 0 && (
              <section aria-labelledby="augment-changes" className="flex flex-col gap-4" data-track-section="changes">
                <h2 id="augment-changes" className="bc-h2">{t("detailChanges")}</h2>
                {changes.map((c) => (
                  <ChangeCard key={`${c.patch}-${c.kind}`} c={c} locale={locale} />
                ))}
              </section>
            )}

            {patchSummary && (
              <section aria-labelledby="patch-summary-heading" className="max-w-[68ch]">
                <h2 id="patch-summary-heading" className="bc-label">
                  {patchSummary.title}
                </h2>
                <div className="mt-2.5 space-y-1.5">
                  {patchSummary.lines.map((line, index) => (
                    <p key={index} className="text-[14.5px] leading-relaxed text-[var(--color-text-secondary)]">
                      {line}
                    </p>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>

        {/* Under 1200px, where the side rail (rail-augment) is hidden: an ad break after the first-screen answers. */}
        {augmentPageCarriesAds(augment.availability?.status) && (
          <div className="mt-8 empty:hidden min-[1200px]:hidden">
            <V3AdSlot slot="v3-augment-mid" />
          </div>
        )}
        {/* ─── Who should take it: across the page, strong and weak side by side ─── */}
        <div className="mt-10 border-t border-[var(--color-border-default)] pt-8" data-track-section="champions">
          {who?.available && statId ? (
            <AugmentChampions
              augmentId={statId}
              name={augmentName}
              more={who.strongCount > who.best.length || who.weakCount > who.worst.length}
              answered={bestPlans.length > 0 && whoAnswer != null}
              baseline={who.baseline}
              offered={who.offered}
              best={who.best}
              worst={who.worst}
              champions={whoChampions}
              roles={<AugmentRoles name={augmentName} baseline={who.baseline} rows={roleRows} champions={whoChampions} />}
              member={<MemberAugmentDepth augmentId={statId} name={augmentName} />}
            />
          ) : (
            <p className="text-[14.5px] leading-normal text-[var(--color-text-secondary)]">
              {!live ? tl(noCurrentStatsKey(isDisabled(augment))) : who && !who.available && who.reason === "no-champion-rates" ? tl("synNoChampionRates") : tl("synNoStats")}
            </p>
          )}
        </div>
        <div data-track-section="faq">
          <EntityFaq items={faq} url={pageUrl} locale={locale} className="mt-10 max-w-[720px] border-t border-[var(--color-border-default)] pt-8" />
        </div>
        <div data-track-section="guides">
          <RelatedGuides about="augment" slug={augment.slug} locale={locale} className="mt-10 max-w-[720px] border-t border-[var(--color-border-default)] pt-8" />
        </div>
        <ReportLink path={`/augments/${augment.slug}`} locale={locale} className="mt-8" />
        {augmentPageCarriesAds(augment.availability?.status) && (
          <div className="mt-10 empty:hidden">
            <V3AdSlot slot="v3-augment" />
          </div>
        )}
      </div>
    </AdRailFrame></ClientMessages>
  );
}
