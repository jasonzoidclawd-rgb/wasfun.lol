import { ClientMessages } from "@/components/i18n/ClientMessages";
import type { Metadata } from "next";
import { getStatsProvider, providerMessageKey } from "@/lib/data/stats-provider";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BroadcastAugmentList, type AugmentListRow } from "@/components/augments/BroadcastAugmentList";
import { V3AdSlot } from "@/components/ads/V3AdSlot";
import { StatsFreshLine } from "@/components/ui/StatsFreshLine";
import { readPatchClocks } from "@/lib/data/clocks";
import type { TooltipValue } from "@/lib/game-tooltips/data";
import { readAugmentsFile, readPatchNotesFile } from "@/lib/data/read-public-file";
import type { PatchNotesData } from "@/lib/types";
import { isConfirmedLive, isDisabled, isNewThisPatch, unseenThisPatch } from "@/lib/augments/availability";
import { loadAugmentStats, loadChanges } from "@/lib/augments/broadcast-stats";
import { loadPoolShifts, undocumentedShifts } from "@/lib/augments/pool-shifts";
import { loadOfferedCounts, restrictedTo } from "@/lib/augments/augment-champions";
import { loadAugmentTagIndex } from "@/lib/augments/tag-meta";
import { patchDataState } from "@/lib/score/movers";
import { patchStartOf } from "@/lib/data/patch-start";
import { localizedDescription, localizedName, type LocalizedDescriptionRecord, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { shortMonthDay } from "@/lib/i18n/short-date";
import { sameRelease } from "@/lib/patch";
import { recentAugmentGroups } from "@/lib/augments/recent";
import { NewAugments } from "@/components/augments/NewAugments";

type CatalogAugment = LocalizedNameRecord &
  LocalizedDescriptionRecord & {
    augmentId?: string;
    slug: string;
    icon: string;
    rarity: string;
    type?: string;
    kit_tags?: string[];
    description_values?: Record<string, TooltipValue>;
    availability?: { status?: string };
    flags?: { lifecycle_patch?: string; lifecycle_event?: string };
    recentChanges?: { patch: string; changes: string[] };
  };

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "augments" });
  const route = "/augments";
  const title = t("metaTitle");
  const description = t("metaDescription");
  return pageMetadata({ locale, path: route, title, description });
}

/**
 * Augments (Broadcast): every live augment with its win and pick rate across
 * all champions and their change since the previous update, rarity tabs plus a Retired tab, sorting, and
 * an expandable row with the effect, this patch's change cards and the
 * members' synergy panel. Statistics come from the internal feed when the
 * page is built and vanish from the next build/deploy with the kill switch;
 * synergy is fetched from a gated API that checks the switch per request.
 */
export default async function AugmentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("augList");
  const tb = await getTranslations("bc");

  const [{ augments }, clocks] = await Promise.all([
    readAugmentsFile<{ augments: CatalogAugment[] }>(),
    readPatchClocks(),
  ]);
  const stats = loadAugmentStats();
  // the tier list's letter joins each row as tag metadata (null: stats off)
  const tagIndex = loadAugmentTagIndex();
  const changes = loadChanges(augments);
  const offered = loadOfferedCounts();
  const patch = clocks.structuralPatch;
  // joined or left this patch's games with no word in Riot's notes: the row says so
  const notes = await readPatchNotesFile<PatchNotesData>().catch(() => null);
  const riotLists = notes?.patches?.find((p) => sameRelease(p.version, patch))?.modeNotes?.mayhem;
  const shifts = new Map(
    (patch ? undocumentedShifts(loadPoolShifts(), riotLists, augments, patch) : []).map((s) => [s.slug, s]),
  );

  // Retired = withdrawn from Mayhem (removed) or switched off this patch
  // (disabled); both read from availability.status, never written down.
  const rows: AugmentListRow[] = augments
    .filter((a) => isConfirmedLive(a) || isDisabled(a) || a.availability?.status === "removed")
    .map((a) => {
      const s = a.augmentId ? stats?.byId.get(a.augmentId) : undefined;
      const tag = a.augmentId ? tagIndex?.byId.get(a.augmentId) : undefined;
      const status = isConfirmedLive(a) ? "live" : isDisabled(a) ? "disabled" : "retired";
      // live in the catalog but in none of this patch's games the source measured: listed apart, never as removed
      const unseen = unseenThisPatch(a, !!s, stats?.patch, patch);
      return {
        slug: a.slug,
        augmentId: a.augmentId ?? null,
        name: localizedName(a, locale),
        en: a.name,
        icon: a.icon,
        rarity: a.rarity,
        type: a.type && a.type !== "standalone" ? a.type : null,
        kit: a.kit_tags ?? [],
        onlyFor: status === "live" && !unseen ? restrictedTo(offered, a.augmentId, s?.thin ?? true) : null,
        desc: localizedDescription(a, locale),
        descValues: a.description_values,
        status: unseen ? "unseen" : status,
        wr: status === "live" ? (s?.wr ?? null) : null,
        pr: status === "live" ? (s?.pr ?? null) : null,
        wrDay: status === "live" ? (s?.wrDay ?? null) : null,
        prDay: status === "live" ? (s?.prDay ?? null) : null,
        thin: status === "live" ? (s?.thin ?? false) : false,
        fresh: status === "live" && !s && !unseen && isNewThisPatch(a, patch),
        letter: status === "live" ? (tag?.letter ?? null) : null,
        outlined: status === "live" ? (tag?.outlined ?? false) : false,
        changes: (a.augmentId && changes.get(a.augmentId)) || [],
        shift: shifts.has(a.slug) ? { direction: shifts.get(a.slug)!.direction, timing: shifts.get(a.slug)!.timing } : null,
      };
    });

  const liveCount = rows.filter((r) => r.status === "live").length;
  // the newest augments first: most of the searched augment pages are recent additions; most picked first within a patch
  const tChamp = await getTranslations("champion");
  const rarityLabel = (r: string) => (r === "prismatic" || r === "gold" || r === "silver" ? tChamp(r) : r);
  const pickRate = (a: CatalogAugment) => (a.augmentId ? (stats?.byId.get(a.augmentId)?.pr ?? -1) : -1);
  const newGroups = recentAugmentGroups(augments, patch, (a, b) => pickRate(b) - pickRate(a) || localizedName(a, locale).localeCompare(localizedName(b, locale), locale)).map((g) => ({
    patch: g.patch,
    augments: g.augments.map((a) => ({ slug: a.slug, name: localizedName(a, locale), icon: a.icon, rarity: a.rarity, rarityLabel: rarityLabel(a.rarity) })),
  }));
  const tHome = await getTranslations("home");
  // Same rule as Home: were these rates measured before the live patch (whose changes the badges show)?
  const predates = !!stats?.dataDate && !!patch && patchDataState(stats.dataDate, patchStartOf(patch)).predates;
  const statsDate = stats?.dataDate ? shortMonthDay(stats.dataDate, locale) : null;
  // the 24H-style change is against the previous update, which may be a few days back
  const deltaTitle = stats?.previousDate ? tb("deltaSince", { date: shortMonthDay(stats.previousDate, locale) }) : null;

  return (
    <ClientMessages scope="augmentList"><BroadcastAugmentList
      rows={rows}
      patch={patch}
      source={getStatsProvider().name}
      statsOn={!!stats}
      deltaTitle={deltaTitle}
      header={
        <>
          <div className="bc-kicker">
            {statsDate ? t("kickerDate", { count: liveCount, date: statsDate }) : t("kickerNoStats", { count: liveCount })}
          </div>
          <h1 className="bc-h1">{t("title")}</h1>
          <p className="mt-3.5 max-w-[560px] text-[15.5px] leading-normal text-[var(--color-text-secondary)]">
            {stats ? t(providerMessageKey("lead", getStatsProvider())) : t("leadNoStats")}
          </p>
          {deltaTitle && <p className="mt-2 max-w-[560px] text-[13.5px] leading-normal text-[var(--color-text-muted)]">▲▼ {deltaTitle}</p>}
          {/* the patch-change badges below are this patch's; say when the rates were measured before it */}
          {predates && stats?.dataDate && patch && (
            <p className="mt-2 max-w-[560px] text-[13.5px] leading-normal text-[var(--color-text-muted)]">
              {tHome("changedPredates", { date: stats.dataDate, patch })}
            </p>
          )}
        </>
      }
      featured={<NewAugments groups={newGroups} perGroup={12} />}
      fresh={statsDate ? <StatsFreshLine measuredOn={stats?.dataDate ?? null}>{t("statsDate", { date: statsDate })}</StatsFreshLine> : null}
      ad={<V3AdSlot slot="v3-augments" />}
      moreAds={[
        <V3AdSlot key="mid" slot="v3-augments-mid" className="mx-auto max-w-[970px] py-4" />,
        <V3AdSlot key="low" slot="v3-augments-low" className="mx-auto max-w-[970px] py-4" />,
      ]}
    /></ClientMessages>
  );
}
