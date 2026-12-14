import type { Metadata } from "next";
import { NOINDEX, itemIndexable } from "@/lib/seo/indexing";
import { AdRailFrame } from "@/components/ads/AdRailFrame";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link, permanentRedirect } from "@/i18n/navigation";
import { JsonLd } from "@/components/seo/JsonLd";
import { AlsoCalled } from "@/components/entities/AlsoCalled";
import { aliasesForPage } from "@/lib/aliases/load-aliases";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { Delta } from "@/components/ui/broadcast";
import { pct } from "@/components/champion-plans/build-parts";
import { loadItemUsage } from "@/lib/items/item-usage";
import { localizedItemText, splitStat } from "@/lib/items/item-text";
import { itemPerformance, loadAramkitExtras } from "@/lib/stats/aramkit-extras";
import { ItemPerformance } from "@/components/items/ItemPerformance";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import type { LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { itemGrade } from "@/lib/items/build-rate";
import { itemClass, itemIdentifier, mayhemCatalog, mayhemCounterpart } from "@/lib/items/catalog";
import { CLASS_LABEL_KEY, TAG_CHIP } from "@/components/items/item-labels";
import type { Locale } from "@/i18n/routing";
import { PRERENDERED_LOCALES } from "@/i18n/locales";
import type { Item } from "@/lib/types";
import { localizedName } from "@/lib/i18n/localized-name";
import { buildItemDetailJsonLd } from "@/lib/seo/item-detail";
import { buildPatchSummary } from "@/lib/seo/patch-summary";
import { EntityHotfixes } from "@/components/patch-notes/EntityHotfixes";
import { readItemsFile } from "@/lib/data/read-public-file";
import { readAugmentsFile, readChampionsFile } from "@/lib/data/read-public-file";
import { readPatchClocks } from "@/lib/data/clocks";
import { localizedUrl } from "@/lib/site";
import { pageMetadata, withAliases } from "@/lib/seo/page-metadata";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import { itemTooltip } from "@/lib/game-tooltips/data";
import { GameTooltip, TooltipText } from "@/components/game/GameTooltip";

// Raw Riot API category identifier → translation key in items namespace.
const CATEGORY_LABEL_KEY: Record<string, string> = {
  Damage:            "catDamage",
  SpellDamage:       "catSpellDamage",
  Health:            "catHealth",
  Armor:             "catArmor",
  MagicResist:       "catMagicResist",
  SpellBlock:        "catMagicResist",
  AttackSpeed:       "catAttackSpeed",
  Mana:              "catMana",
  LifeSteal:         "catLifeSteal",
  Boots:             "catBoots",
  CriticalStrike:    "catCriticalStrike",
  AbilityHaste:      "catAbilityHaste",
  CooldownReduction: "catAbilityHaste",
  HealthRegen:       "catHealthRegen",
  ManaRegen:         "catManaRegen",
  MagicPenetration:  "catMagicPenetration",
  ArmorPenetration:  "catArmorPenetration",
  NonbootsMovement:  "catNonbootsMovement",
  SpellVamp:         "catSpellVamp",
  OnHit:             "catOnHit",
  Active:            "catActive",
  Aura:              "catAura",
  GoldPer:           "catGoldPer",
  Tenacity:          "catTenacity",
  Slow:              "catSlow",
  Vision:            "catVision",
  Stealth:           "catStealth",
  Bilgewater:        "catBilgewater",
  Consumable:        "catConsumable",
  Trinket:           "catTrinket",
  Jungle:            "catJungle",
  Lane:              "catLane",
};

const HIDDEN_CATEGORY_IDS = new Set(["Lane", "Bilgewater", "Trinket", "Consumable", "Jungle"]);

// ─── Types ───────────────────────────────────────────────────────────────────

interface ItemsData {
  mayhemExclusive: Item[];
  items: Item[];
}

interface ParsedDescription {
  statLines: string[];
  effectBlocks: { name: string; text: string }[];
}

// ─── Data helpers ─────────────────────────────────────────────────────────────

async function loadItemsData(): Promise<ItemsData> {
  return readItemsFile<ItemsData>();
}

function findItem(data: ItemsData, identifier: string): Item | undefined {
  const mayhemItem = data.mayhemExclusive.find((i) => i.slug === identifier);
  if (mayhemItem) return mayhemItem;
  const id = parseInt(identifier, 10);
  if (!isNaN(id)) return data.items.find((i) => i.id === id);
  return undefined;
}

/** For a Mayhem-modified item (id >= 200 000), find the base item (id - 220 000). */
function findBaseItem(data: ItemsData, item: Item): Item | undefined {
  if (item.id == null || item.id < 200_000) return undefined;
  const baseId = item.id - 220_000;
  return data.items.find((i) => i.id === baseId);
}

/**
 * Build a name → Item lookup for linking recipe components, over the Mayhem
 * catalog only (lib/items/catalog), so links never land on another mode's
 * copy of a component.
 */
function buildNameToItemMap(data: ItemsData): Map<string, Item> {
  const { exclusive, items } = mayhemCatalog(data);
  return new Map([...items, ...exclusive].map((item) => [item.name.toLowerCase(), item]));
}

/**
 * Parses a concatenated item description string into stat lines and named effect blocks.
 *
 * The scraper concatenates everything: "45 Ability Power 200 HealthEffervescenceGain +1.2%..."
 * Strategy:
 *   1. Split at CamelCase join points (e.g. "HasteEffervescence" → "Haste\nEffervescence")
 *   2. Lines starting with a digit → stat lines (further split on embedded numbers)
 *   3. Short title-case lines → passive/active name headers
 *   4. Remaining lines → effect description text
 */
function parseDescription(raw: string): ParsedDescription {
  const split = raw
    // Insert newline at CamelCase joins produced by the scraper
    .replace(/([a-z])([A-Z][a-z])/g, "$1\n$2")
    // Also split digit-then-uppercase that slipped through (e.g. "50.GoldPer")
    .replace(/(\d)([A-Z][a-z])/g, "$1\n$2");

  const lines = split.split("\n").map((s) => s.trim()).filter(Boolean);

  const statLines: string[] = [];
  const effectBlocks: { name: string; text: string }[] = [];
  let currentBlock: { name: string; text: string } | null = null;
  let inStats = true;

  for (const line of lines) {
    if (inStats && /^\d/.test(line)) {
      // Split multiple stats packed on one line: "45 Ability Power 200 Health"
      const parts = line
        .split(/(?<=\S) (?=\d+(?:\.\d+)?%?\s+[A-Z])/)
        .map((p) => p.trim())
        .filter(Boolean);
      statLines.push(...parts);
    } else {
      inStats = false;
      // Decide: passive/active name vs description text
      // Name heuristic: ≤ 40 chars, starts uppercase, no trailing punctuation
      const looksLikeName =
        line.length <= 40 &&
        /^[A-Z]/.test(line) &&
        !/[.!?]$/.test(line) &&
        !/^(If |After |When |Dealing |Gain |Your |On-Hit|Active -|Passive -)/.test(line);

      if (looksLikeName) {
        if (currentBlock) effectBlocks.push(currentBlock);
        currentBlock = { name: line, text: "" };
      } else {
        if (!currentBlock) currentBlock = { name: "", text: "" };
        currentBlock.text += (currentBlock.text ? " " : "") + line;
      }
    }
  }
  if (currentBlock) effectBlocks.push(currentBlock);

  return { statLines, effectBlocks };
}

// ─── Static params ────────────────────────────────────────────────────────────

// Languages outside PRERENDERED_LOCALES render on first visit; unknown
// params still 404 through the page's own notFound().
export const dynamicParams = true;

export async function generateStaticParams() {
  // No try/catch: a data read failure must fail the
  // build loudly instead of publishing a site with zero item pages.
  const data = await loadItemsData();
  // Mayhem items only (~230), the same list the sitemap indexes. The other
  // ~390 rows (other modes' copies, which redirect here, and items Mayhem does
  // not sell) were built in every language on every deploy and only added to
  // Vercel deployment storage; they still resolve on request (dynamicParams).
  const { exclusive, items } = mayhemCatalog(data);
  const identifiers = [...exclusive, ...items].flatMap((item) => itemIdentifier(item) ?? []);
  return PRERENDERED_LOCALES.flatMap((locale) => identifiers.map((identifier) => ({ locale, identifier })));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; identifier: string }>;
}): Promise<Metadata> {
  const { locale, identifier } = await params;
  const t = await getTranslations({ locale, namespace: "items" });
  const data = await loadItemsData();
  const item = findItem(data, identifier);
  if (!item) notFound();

  const name = localizedName(item, locale);
  const route = `/items/${identifier}`;
  const tc = await getTranslations({ locale, namespace: "common" });
  const title = t("metaDetailTitle", { name });
  const description = withAliases(t("metaDetailDescription", { name }), aliasesForPage("items", item.slug ?? String(item.id), locale).description, tc);
  const meta = pageMetadata({ locale, path: route, title, description });
  // Summoner's Rift items: reachable from build links, out of the index (seo/indexing.ts)
  const exclusive = new Set(data.mayhemExclusive.flatMap((i) => itemIdentifier(i) ?? []));
  return itemIndexable(identifier, exclusive) ? meta : { ...meta, robots: NOINDEX };
}

// ─── Styles ───────────────────────────────────────────────────────────────────

// The build-rate letter in the frame palette (globals.css .ent.g-*).
const GRADE_TEXT: Record<string, string> = {
  "S+": "text-[#ff4655]", S: "text-[#ff8c00]", A: "text-[#60a5fa]", B: "text-[#4ade80]", C: "text-[#9ca3af]",
};

const TIER_LABEL_KEY: Record<string, string> = {
  starter: "tierStarter", basic: "tierBasic", epic: "tierEpic",
  legendary: "tierLegendary", boots: "tierBoots",
};

// Rows shown in the "who builds it" sections.
const USAGE_CHAMPIONS = 10;
const USAGE_AUGMENTS = 6;

type ChampionRow = LocalizedNameRecord & { slug: string; icon?: string | null; tier?: string | null };
type AugmentRow = LocalizedNameRecord & { augmentId: string; slug: string; icon?: string | null; rarity: string };

// ─── Page ─────────────────────────────────────────────────────────────────────


export default async function ItemDetailPage({
  params,
}: {
  params: Promise<{ locale: string; identifier: string }>;
}) {
  const { locale, identifier } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("items");

  const data = await loadItemsData();
  const item = findItem(data, identifier);
  if (!item) notFound();
  // Another mode's copy (patch notes link 77xxxx rows) lands on the Mayhem item.
  const counterpart = mayhemCounterpart(data, item);
  const counterpartIdent = counterpart ? itemIdentifier(counterpart) : null;
  if (counterpartIdent) permanentRedirect({ href: `/items/${counterpartIdent}`, locale });
  const itemName = localizedName(item, locale);
  // public/data/aliases keys items the way their pages are addressed.
  const itemAliasKey = item.slug ?? String(item.id);
  const tb = await getTranslations("bc");
  const grade = itemGrade(item.name);
  const gradeLabel = grade ? tb("buildRateGrade", { grade }) : undefined;

  const nameToItem = buildNameToItemMap(data);

  // For Mayhem-modified items, also load the base item for comparison
  const baseItem = findBaseItem(data, item);
  const isModified = !!baseItem;

  // Auto-detect mayhemTag if not set (items auto-tagged in the list page aren't
  // stored in JSON, so detect it here from the id for the detail page)
  const effectiveTag: Item["mayhemTag"] =
    item.mayhemTag ??
    (item.id != null && item.id >= 200_000
      ? isModified ? "modified" : "exclusive"
      : undefined);

  // Wiki stats are the STANDARD-mode values, which differ for modified items
  // (e.g. Rabadon's wiki says 130 AP; Mayhem version has 65 AP).
  // Only use wikiStats for exclusive items that don't have a modified base.
  const useWikiStats  = !isModified && !!(item.wikiStats?.length);
  const hasCleanStats = !!(item.stats && item.stats.trim());
  const { statLines, effectBlocks } = parseDescription(item.description ?? "");
  // Riot's own text in the page language, when its numbers match the English
  // text (scripts/item_text_locales.py); otherwise the English text below.
  const localText = localizedItemText(item.id, locale);
  const stats = localText?.stats.length
    ? localText.stats
    : useWikiStats
    ? item.wikiStats!
    : hasCleanStats
    ? item.stats!.split(",").map((s) => s.trim())
    : statLines;
  const localEffects = localText?.effects.length ? localText.effects : null;
  // Riot's in-game text with Mayhem's own numbers (scripts/game_tooltips.py): wins over both above.
  const tooltip = itemTooltip(item.id, locale);
  const tgt = await getTranslations("gameTooltip");
  // English wiki prose: shown on English pages only.
  const englishPage = locale === "en";

  // Deduplicate category labels (SpellBlock and MagicResist both share the same localized label)
  const categoryLabels = [
    ...new Set(
      (item.categories ?? [])
        .filter((c) => !HIDDEN_CATEGORY_IDS.has(c))
        .map((c) => {
          const key = CATEGORY_LABEL_KEY[c];
          return key ? t(key) : c;
        }),
    ),
  ];

  const mayhemTagLabel: Record<string, string> = {
    exclusive:      t("exclusive"),
    modified:       t("modified"),
    "quest-reward": t("questReward"),
  };
  const tierLabel = item.tier ? t(TIER_LABEL_KEY[item.tier]) : undefined;
  const classLabel = tierLabel ?? t(CLASS_LABEL_KEY[itemClass(item)]);

  // Wiki URL: spaces → underscores, apostrophes encoded
  const wikiUrl = `https://wiki.leagueoflegends.com/en-us/${encodeURIComponent(item.name.replace(/ /g, "_"))}`;
  const route = `/items/${identifier}`;
  // Item data is structural (CommunityDragon), so it is stamped with the
  // structural clock — not meta.json's patch, which is the statistics clock.
  const clocks = await readPatchClocks();
  const patchSummary = buildPatchSummary(
    { patch: clocks.structuralPatch },
    {
      title: t("patchSummaryTitle"),
      body: ({ patch }) => t("patchSummaryBody", { name: itemName, patch }),
    },
  );
  const itemJsonLd = buildItemDetailJsonLd(item, locale, {
    url: localizedUrl(route, locale as Locale),
    alternateNames: aliasesForPage("items", itemAliasKey, locale).alternateNames,
    homeUrl: localizedUrl("/", locale as Locale),
    itemsUrl: localizedUrl("/items", locale as Locale),
    itemsLabel: t("title"),
    name: itemName,
    description: t("metaDetailDescription", { name: itemName }),
    identifier,
    tierLabel,
    tagLabel: effectiveTag ? mayhemTagLabel[effectiveTag] : undefined,
    categoryLabels,
  });

  // Who builds it and with which augments: wasfun's sums of the provider's per-champion rows.
  // ARAMKit's own rates for the item (overall, by class, by item slot); never its tier letter
  const perf = itemPerformance(loadAramkitExtras(), item.name, PICK_MIN_GAMES);
  const usage = loadItemUsage(item.name, data, PICK_MIN_GAMES);
  const usageChampions = (usage?.champions ?? []).slice(0, USAGE_CHAMPIONS);
  const usageAugments = augmentStatsEnabled() ? (usage?.augments ?? []).slice(0, USAGE_AUGMENTS) : [];
  const championRows = usageChampions.length
    ? new Map(
        (await readChampionsFile<{ champions: ChampionRow[] }>()).champions.map((c) => [c.slug, c] as const),
      )
    : new Map<string, ChampionRow>();
  const augmentRows = usageAugments.length
    ? new Map((await readAugmentsFile<{ augments: AugmentRow[] }>()).augments.map((a) => [a.augmentId, a] as const))
    : new Map<string, AugmentRow>();
  const shownChampions = usageChampions.filter((r) => championRows.has(r.slug));
  const shownAugments = usageAugments.filter((r) => augmentRows.has(r.augmentId));

  const chipBase = "font-display inline-flex h-[22px] items-center border px-2 text-[12px] font-bold uppercase leading-none tracking-[.1em]";
  const showNotes = englishPage && !!item.wikiNotes?.length && (!isModified || effectBlocks.length > 0);

  return (
    <AdRailFrame detailPath={data.mayhemExclusive.includes(item) ? route : null}>
      <JsonLd data={itemJsonLd} />
      <div className="pb-[72px]">
        {/* ─── Header (Broadcast): chrome build-rate frame, name, the price box ─── */}
        <section className="pt-6">
          <div className="flex items-center justify-between gap-4">
            <Link
              href="/items"
              className="font-display text-sm font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
            >
              {t("backToItems")}
            </Link>
            <a href={wikiUrl} target="_blank" rel="noopener noreferrer" className="bc-link text-[13px]">
              LoL Wiki ↗
            </a>
          </div>
          <div className="mt-[22px] flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
            <div className="flex min-w-0 flex-wrap items-end gap-[22px]">
              {item.icon && (
                <>
                  <span className="md:hidden">
                    <EntityFrame src={item.icon} name={itemName} grade={grade} label={gradeLabel} size={76} priority />
                  </span>
                  <span className="hidden md:block">
                    <EntityFrame src={item.icon} name={itemName} grade={grade} label={gradeLabel} size={104} priority />
                  </span>
                </>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {effectiveTag && <span className={`${chipBase} ${TAG_CHIP[effectiveTag]}`}>{mayhemTagLabel[effectiveTag]}</span>}
                  <span className={`${chipBase} border-[var(--color-border-hover)] text-[var(--color-text-secondary)]`}>{classLabel}</span>
                </div>
                <h1 className="mt-3 break-words font-display text-[clamp(40px,7vw,92px)] font-extrabold uppercase leading-[.9] text-[var(--color-text-primary)]">
                  {itemName}
                </h1>
                {categoryLabels.some((c) => c !== classLabel) && (
                  <div className="mt-3 text-[15px] font-medium leading-[1.3] text-[var(--color-text-secondary)]">
                    {categoryLabels.filter((c) => c !== classLabel).join(" · ")}
                  </div>
                )}
                <AlsoCalled kind="items" entityKey={itemAliasKey} locale={locale} />
              </div>
            </div>

            <div className="bc-stats">
              <div className="flex-[1_1_auto] px-5 pb-3.5 pt-3">
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-[44px] font-extrabold leading-none text-[#f5c451] tabular">
                    {item.cost > 0 ? item.cost.toLocaleString(locale) : "—"}
                    {item.cost > 0 && <span className="text-[22px] text-[var(--color-text-muted)]">{t("goldUnit")}</span>}
                  </span>
                  <span className="font-display text-sm font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">{t("cost")}</span>
                </div>
                {isModified && baseItem && baseItem.cost !== item.cost && (
                  <div className="mt-3 font-display text-[13px] font-bold uppercase leading-none tracking-[.06em] text-[var(--color-text-muted)] tabular">
                    {t("standardCost", { cost: baseItem.cost.toLocaleString(locale) })}
                  </div>
                )}
              </div>
              <div className="flex flex-[1_1_auto] flex-col justify-between px-5 pb-3.5 pt-3" title={t("buildRateNote")}>
                <div className="flex items-baseline gap-2">
                  <span className={`font-display text-[44px] font-extrabold leading-none ${grade ? GRADE_TEXT[grade] : "text-[var(--color-text-muted)]"}`}>
                    {grade ?? "—"}
                  </span>
                  <span className="font-display text-sm font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">{t("sortRate")}</span>
                </div>
                <div className="mt-3 font-display text-[13px] font-bold uppercase leading-none tracking-[.06em] text-[var(--color-text-muted)]">
                  {grade ? t("rateWithin", { cls: classLabel }) : t("noBuildRate")}
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="mt-8 flex flex-wrap gap-x-12 gap-y-10 border-t border-[var(--color-border-default)] pt-8">
          <div className="flex min-w-0 flex-[1_1_520px] flex-col gap-10">
            {/* ─── Stats ─── */}
            {stats.length > 0 ? (
              <section data-game-text aria-labelledby="item-stats" className="flex flex-col gap-4">
                <h2 id="item-stats" className="bc-h2">{t("stats")}</h2>
                <div className="bc-stats">
                  {stats.map((s, i) => <StatCell key={i} text={s} />)}
                </div>
              </section>
            ) : tooltip?.stats?.length ? (
              <section data-game-text aria-labelledby="item-stats" className="flex flex-col gap-4">
                <h2 id="item-stats" className="bc-h2">{t("stats")}</h2>
                <p className="text-[16px] leading-[1.8] text-[#dcd8e4]"><TooltipText parts={tooltip.stats} /></p>
              </section>
            ) : null}

            {perf && <ItemPerformance name={itemName} perf={perf} minGames={PICK_MIN_GAMES} />}

            {/* ─── Champions that build it (provider rows summed by wasfun; rates only, no game counts) ─── */}
            {shownChampions.length > 0 && (
              // The note names the games floor; no game counts are shown (rendered-HTML lint exception).
              <section data-provider-counts="" aria-labelledby="item-champions" className="flex flex-col gap-3">
                <h2 id="item-champions" className="bc-h2">{t("usageChampions")}</h2>
                <ol className="border-t border-[var(--color-border-row)]">
                  {shownChampions.map((r) => {
                    const c = championRows.get(r.slug)!;
                    const name = localizedName(c, locale);
                    return (
                      <li key={r.slug}>
                        <Link
                          href={`/champions/${r.slug}`}
                          className="flex min-h-[52px] items-center gap-3 border-b border-[var(--color-border-row)] py-2 hover:bg-[var(--color-bg-card)]"
                        >
                          <EntityFrame src={c.icon} name={name} grade={frameGrade(c.tier)} size={36} decorative />
                          <span className="bc-name min-w-0 flex-1 truncate text-[15px]">{name}</span>
                          <span className="flex shrink-0 flex-col items-end gap-1 tabular">
                            <span className="flex items-baseline gap-x-1.5">
                              <span className="font-display text-[17px] font-bold leading-none text-[var(--color-text-primary)]">{pct(r.wr)}</span>
                              <Delta value={r.vs} className="text-[12px]" title={t("usageVs")} />
                            </span>
                            <span className="font-display text-[12px] font-semibold leading-none text-[var(--color-text-muted)]">
                              {tb("pr")} {formatDecimal(r.pr, 1, locale)}%
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
                <p className="text-[12.5px] leading-snug text-[var(--color-text-muted)]">{t("usageChampionsNote", { min: PICK_MIN_GAMES })}</p>
              </section>
            )}

            {/* ─── Effect blocks ─────────────────────────────────────────────────
                 Priority order:
                 1. effectBlocks parsed from Mayhem description (authoritative — Riot data)
                 2. wikiPassives from standard wiki (only if Mayhem description has passives,
                    meaning the mechanic exists in Mayhem even if numbers differ)
                 For modified items with no effectBlocks, the passive doesn't exist in
                 Mayhem — hiding wikiPassives prevents showing standard-mode-only passives.
                 On other languages Riot's own text in that language (localEffects) wins.
            ─── */}
            {tooltip?.text?.length ? (
              <section aria-labelledby="item-effect" className="flex flex-col gap-3">
                <h2 id="item-effect" className="bc-h2">{t("effect")}</h2>
                <GameTooltip
                  entry={{ text: tooltip.text, gaps: tooltip.gaps }}
                  className="max-w-[68ch] border-l-2 border-[var(--color-neon-primary)] pl-4 text-[16px] text-[#dcd8e4]"
                />
                {clocks?.structuralPatch && (
                  <p className="text-[12.5px] text-[var(--color-text-muted)]">{tgt("source", { patch: clocks.structuralPatch })}</p>
                )}
              </section>
            ) : (localEffects || effectBlocks.length > 0) && (
              <section data-game-text aria-labelledby="item-effect" className="flex flex-col gap-5">
                <h2 id="item-effect" className="bc-h2">{t("effect")}</h2>
                {(localEffects ??
                  (item.wikiPassives?.length
                    ? item.wikiPassives.map((b) => ({ name: b.label, text: b.text }))
                    : effectBlocks)
                ).map((block, i) => (
                  <div key={i} className="max-w-[68ch] border-l-2 border-[var(--color-neon-primary)] pl-4">
                    {block.name && (
                      <p className="font-display text-[15px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-neon-primary)]">
                        {block.name}
                      </p>
                    )}
                    {block.text && <p className="mt-2 text-[16px] leading-[1.6] text-[#dcd8e4]">{block.text}</p>}
                  </div>
                ))}
                {!localEffects && item.wikiPassives?.length && isModified ? (
                  <p className="text-[12.5px] text-[var(--color-text-muted)]">⚠ {t("passiveStandardModeNote")}</p>
                ) : null}
              </section>
            )}

            {/* ─── Gameplay Notes (from wiki) — only shown when the item has a passive in Mayhem ─── */}
            {showNotes && (
              <section data-game-text aria-labelledby="item-notes" className="flex flex-col gap-4">
                <h2 id="item-notes" className="bc-h2">{t("gameplayNotes")}</h2>
                <ul className="max-w-[68ch] divide-y divide-[var(--color-border-row)] border-y border-[var(--color-border-row)]">
                  {item.wikiNotes!.map((note, i) => (
                    <li key={i} className="py-3 text-[15px] leading-[1.55] text-[var(--color-text-secondary)]">{note}</li>
                  ))}
                </ul>
              </section>
            )}

            <EntityHotfixes englishName={item.name} locale={locale} />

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

          <aside className="flex min-w-0 flex-[1_1_340px] flex-col gap-10">
            {/* ─── Recipe ─── */}
            {item.recipe && item.recipe.length > 0 && (
              <section aria-labelledby="item-recipe">
                <h2 id="item-recipe" className="bc-label">{t("recipe")}</h2>
                <div className="mt-3 border-t border-[var(--color-border-row)]">
                  {item.recipe.map((component, i) => {
                    const compItem = nameToItem.get(component.toLowerCase());
                    const compIdent = compItem ? itemIdentifier(compItem) : null;
                    const compName = compItem ? localizedName(compItem, locale) : component;
                    const row = (
                      <>
                        <EntityFrame src={compItem?.icon} name={compName} grade={compItem ? itemGrade(compItem.name) : null} size={36} decorative />
                        <span className="bc-name min-w-0 flex-1 text-[15px]">{compName}</span>
                        {compItem && compItem.cost > 0 && (
                          <span className="font-display text-[15px] font-bold text-[#f5c451] tabular">
                            {compItem.cost.toLocaleString(locale)}
                            <span className="text-[12px] text-[var(--color-text-muted)]">{t("goldUnit")}</span>
                          </span>
                        )}
                      </>
                    );
                    const cls = "flex min-h-[52px] items-center gap-3 border-b border-[var(--color-border-row)] py-2";
                    return compIdent ? (
                      <Link key={i} href={`/items/${compIdent}`} className={`${cls} hover:bg-[var(--color-bg-card)]`}>{row}</Link>
                    ) : (
                      <div key={i} className={cls}>{row}</div>
                    );
                  })}
                </div>
                <p className="mt-2 text-[12.5px] text-[var(--color-text-muted)]">{t("recipeNote")}</p>
              </section>
            )}

            {/* ─── Augments its buyers held (augment statistics: off with the kill switch) ─── */}
            {shownAugments.length > 0 && (
              <section data-provider-counts="" aria-labelledby="item-augments">
                <h2 id="item-augments" className="bc-label">{t("usageAugments")}</h2>
                <ol className="mt-3 border-t border-[var(--color-border-row)]">
                  {shownAugments.map((r) => {
                    const a = augmentRows.get(r.augmentId)!;
                    const name = localizedName(a, locale);
                    return (
                      <li key={r.augmentId}>
                        <Link
                          href={`/augments/${a.slug}`}
                          className="flex min-h-[52px] items-center gap-3 border-b border-[var(--color-border-row)] py-2 hover:bg-[var(--color-bg-card)]"
                        >
                          <span aria-hidden="true" className="shrink-0">
                            <AugmentIcon src={a.icon} name="" rarity={a.rarity} label="" size={36} />
                          </span>
                          <span className="bc-name min-w-0 flex-1 truncate text-[15px]">{name}</span>
                          <span className="flex shrink-0 items-baseline gap-x-1.5 tabular">
                            <span className="font-display text-[17px] font-bold leading-none text-[var(--color-text-primary)]">{pct(r.wr)}</span>
                            <Delta value={r.lift} className="text-[12px]" title={t("usageLift")} />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
                <p className="mt-2 text-[12.5px] leading-snug text-[var(--color-text-muted)]">{t("usageAugmentsNote", { min: PICK_MIN_GAMES })}</p>
              </section>
            )}

            <section aria-labelledby="item-rate">
              <h2 id="item-rate" className="bc-label">{t("sortRate")}</h2>
              <p className="mt-2.5 text-[13.5px] leading-normal text-[var(--color-text-muted)]">{t("buildRateNote")}</p>
            </section>
          </aside>
        </div>
      </div>
    </AdRailFrame>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCell({ text }: { text: string }) {
  const split = splitStat(text);
  if (split) {
    return (
      <div className="flex-[1_1_150px] px-4 py-3">
        <div className="font-display text-[26px] font-extrabold leading-none text-[var(--color-text-primary)] tabular">{split.value}</div>
        <div className="mt-1.5 text-[13px] font-medium leading-tight text-[var(--color-text-secondary)]">{split.label}</div>
      </div>
    );
  }
  return <p className="flex-[1_1_100%] px-4 py-3 text-[14px] text-[var(--color-text-secondary)]">{text}</p>;
}
