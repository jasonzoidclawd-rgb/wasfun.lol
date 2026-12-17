import { ClientMessages } from "@/components/i18n/ClientMessages";
import { readFileSync } from "node:fs";
import { getStatsProvider, providerMessageKey } from "@/lib/data/stats-provider";
import path from "node:path";
import { patchStartOf } from "@/lib/data/patch-start";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { GuideList } from "@/components/guides/GuideList";
import { listGuides } from "@/lib/guides/catalog";
import { PlanLine } from "@/components/plans/PlanLine";
import { memberExtrasEnabled, overlayDownloadEnabled, plansEnabled } from "@/lib/plans/flags";
import { OVERLAY_SHOT_SIZE, overlayShot } from "@/lib/overlay/shots";
import { FollowingCard } from "@/components/member/FollowingCard";
import { loadChampionHistory, loadChampionLetters } from "@/lib/score/pack";
import { followedChampions } from "@/lib/member/following";
import { AdStack } from "@/components/ads/AdLayouts";
import { V3AdSlot } from "@/components/ads/V3AdSlot";
import { readAugmentsFile, readChampionsFile } from "@/lib/data/read-public-file";
import { readPatchClocks } from "@/lib/data/clocks";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { loadChampionChanges } from "@/lib/champions/broadcast-rows";
import { HomeHeroActions } from "@/components/home/HomeHeroActions";
import { CommunityCard } from "@/components/home/CommunityCard";
import { PodiumCard } from "@/components/champions/PodiumCard";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { AugmentMeta } from "@/components/augments/AugmentMeta";
import { loadAugmentTagIndex, metaFor } from "@/lib/augments/tag-meta";
import { loadAugmentStats } from "@/lib/augments/broadcast-stats";
import { recentAugmentGroups } from "@/lib/augments/recent";
import { NewAugments } from "@/components/augments/NewAugments";
import { TierLabel } from "@/components/ui/broadcast";
import { isConfirmedLive } from "@/lib/augments/availability";
import { championMovers, patchDataState, type Mover } from "@/lib/score/movers";
import { estimateVolume } from "@/lib/score/volume";
import type { ChampionRow } from "@/lib/score/engine";

type ChampionRecord = LocalizedNameRecord & {
  slug: string;
  icon: string;
  tier: string;
  rank: number;
  win_rate: number | null;
  tags: string[];
};
type AugmentRecord = LocalizedNameRecord & {
  augmentId?: string;
  slug: string;
  icon: string;
  rarity: string;
  availability?: { status?: string };
  flags?: { lifecycle_patch?: string; lifecycle_event?: string };
};
type ChangedFile = { patches: Record<string, { status?: string; changed: { augmentId: string; evidence: string[] }[] }> };

const KINDS = ["hotfix", "balance", "bugfix"] as const;
const ROLES = new Set(["assassin", "fighter", "mage", "marksman", "support", "tank"]);
const RARITIES = new Set(["prismatic", "gold", "silver"]);

/** Change kind named by the patch-notes evidence ("patch-notes:bugfix" → bugfix). */
function changeKind(evidence: string[]): "balance" | "bugfix" | "hotfix" | "update" {
  const tags = evidence.map((e) => e.split(":")[1]);
  return KINDS.find((k) => tags.includes(k)) ?? "update";
}

/** The augments Riot's patch notes name as changed, parsed per patch. */
function readChanged(patch: string | null): { status: string | null; changed: { augmentId: string; evidence: string[] }[] } {
  if (!patch) return { status: null, changed: [] };
  try {
    const file = JSON.parse(readFileSync(path.join(process.cwd(), "data", "internal", "changed-augments.json"), "utf-8")) as ChangedFile;
    const entry = file.patches[patch];
    return { status: entry?.status ?? null, changed: entry?.changed ?? [] };
  } catch {
    return { status: null, changed: [] };
  }
}

/** Champion movers beyond noise since the previous patch (Following card input). */
function readMovers(): { movers: Mover[]; predates: boolean } {
  const read = <T,>(f: string) => JSON.parse(readFileSync(path.join(process.cwd(), "data", "internal", f), "utf-8")) as T;
  const feed = read<{ patch: string; dataDate: string; champions: Record<string, ChampionRow> }>("champion-build-feed.json");
  const meta = read<{ patches?: { version: string; publishedAt?: string }[] }>("patch-metadata.json");
  const starts = Object.fromEntries(meta.patches?.filter((p) => p.publishedAt).map((p) => [p.version, p.publishedAt as string]) ?? []);
  const histories = Object.values(feed.champions).map((c) => c.history ?? []);
  const volume = estimateVolume(histories, starts, { patch: feed.patch, dataDate: feed.dataDate });
  const state = patchDataState(feed.dataDate, starts[feed.patch]);
  const previous = (patch: string): number | null => {
    const last = histories.flat().filter((h) => h.patch === patch).map((h) => h.snapshot).sort().at(-1);
    if (!last) return null;
    const dataDate = `${last.slice(0, 4)}-${last.slice(4, 6)}-${last.slice(6, 8)}`;
    return estimateVolume(histories, starts, { patch, dataDate })?.games ?? null;
  };
  const movers = volume && !state.predates ? championMovers(feed.champions, feed.patch, { current: volume.games, previous }) : [];
  return { movers, predates: state.predates };
}

/**
 * Home (Broadcast): find your champion, the top of the patch with change
 * arrows, the augments Riot changed this patch, and the way into plans.
 * Champion tiers and win rates are the source's; augment changes are facts
 * from Riot's patch notes.
 */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const tb = await getTranslations("bc");
  const tf = await getTranslations("tierList.filters");
  const tt = await getTranslations("tierList.tiers");
  const to = await getTranslations("overlay");

  const [championsFile, augmentsFile, clocks] = await Promise.all([
    readChampionsFile<{ patch?: string; champions: ChampionRecord[] }>(),
    readAugmentsFile<{ augments: AugmentRecord[] }>(),
    readPatchClocks(),
  ]);
  const patch = clocks.structuralPatch;
  const statsPatch = clocks.statisticsPatch ?? championsFile.patch ?? null;
  const changes = loadChampionChanges();
  // The legend names a baseline patch only when every drawn podium arrow shares it.
  const podiumPatches = new Set(
    championsFile.champions
      .filter((c) => c.tier === "S+")
      .map((c) => changes.get(c.slug))
      .filter((c) => c?.sincePatch != null)
      .map((c) => c!.fromPatch),
  );
  const fromPatch = podiumPatches.size === 1 ? [...podiumPatches][0] : null;
  // The member Following card compares against the previous patch in general, not the podium's.
  const previousPatch = [...changes.values()].find((c) => c.fromPatch)?.fromPatch ?? null;
  const roles = (tags: string[]) => tags.map((r) => (ROLES.has(r) ? tf(r) : r)).join(" · ");

  const champions = championsFile.champions;
  const podium = champions
    .filter((c) => c.tier === "S+")
    .sort((a, b) => a.rank - b.rank)
    .map((c) => ({
      slug: c.slug,
      name: localizedName(c, locale),
      icon: c.icon,
      rank: c.rank,
      roles: roles(c.tags),
      winRate: c.win_rate,
      delta: changes.get(c.slug)?.sincePatch ?? null,
    }));

  const live = augmentsFile.augments.filter(isConfirmedLive);
  const byId = new Map(augmentsFile.augments.filter((a) => a.augmentId).map((a) => [a.augmentId as string, a]));
  const changeList = readChanged(patch);
  const augStats = loadAugmentStats();
  // each changed augment's tag carries its letter, WR and PR (null: stats off)
  const tagIndex = loadAugmentTagIndex();
  // Stats observed before the patch went live can't describe the changed augments yet.
  const statsPredatePatch = !!augStats?.dataDate && !!patch && patchDataState(augStats.dataDate, patchStartOf(patch)).predates;
  // the newest augments: most searched augment pages are recent additions; most picked first within a patch
  const tChamp = await getTranslations("champion");
  const pickRate = (a: AugmentRecord) => (a.augmentId ? (augStats?.byId.get(a.augmentId)?.pr ?? -1) : -1);
  const newGroups = recentAugmentGroups(augmentsFile.augments, patch, (a, b) => pickRate(b) - pickRate(a) || localizedName(a, locale).localeCompare(localizedName(b, locale), locale)).map((g) => ({
    patch: g.patch,
    augments: g.augments.map((a) => ({
      slug: a.slug,
      name: localizedName(a, locale),
      icon: a.icon,
      rarity: a.rarity,
      rarityLabel: a.rarity === "prismatic" || a.rarity === "gold" || a.rarity === "silver" ? tChamp(a.rarity) : a.rarity,
    })),
  }));
  const changed = changeList.changed
    .map((c) => ({ a: byId.get(c.augmentId), kind: changeKind(c.evidence) }))
    .filter((x): x is { a: AugmentRecord; kind: ReturnType<typeof changeKind> } => !!x.a);

  // Legacy member extras (flag-gated) still read the letters pack.
  const letters = memberExtrasEnabled() ? loadChampionLetters() : null;
  const moved = letters ? readMovers() : null;
  const following = letters && moved
    ? followedChampions(
        champions.map((c) => ({ slug: c.slug, name: localizedName(c, locale), grade: letters.get(c.slug)?.letter ?? null, outlined: letters.get(c.slug)?.outlined ?? false })),
        loadChampionHistory(),
        moved.movers,
        moved.predates,
      )
    : null;

  const guides = listGuides(locale).slice(0, 4);

  return (
    <ClientMessages scope="home"><>
      <section className="flex flex-wrap items-end justify-between gap-x-12 gap-y-8 pt-[clamp(36px,6vw,76px)]">
        <div className="min-w-0 flex-[1_1_560px]">
          {patch && <div className="bc-kicker">{t("kicker", { patch })}</div>}
          <h1 className="bc-h1-hero">{t("title")}</h1>
          <p className="bc-lead mt-[18px] max-w-[560px]">{t(providerMessageKey("lead", getStatsProvider()))}</p>
          <HomeHeroActions
            champions={champions.map((c) => ({ slug: c.slug, name: localizedName(c, locale), icon: c.icon, tier: c.tier }))}
            labels={{ search: t("searchChamps", { count: champions.length }), browse: t("browseTiers"), recent: t("recent"), augments: t("linkAugments"), tierList: t("linkTierList") }}
          />
        </div>
        <div className="bc-stats">
          {[
            [String(champions.length), t("statChampions")],
            [String(live.length), t("statAugments")],
            ...(statsPatch ? [[statsPatch, t("statStatsPatch")]] : []),
          ].map(([v, k]) => (
            <div key={k} className="px-[22px] pb-4 pt-3.5">
              <div className="font-display text-[50px] font-extrabold leading-none text-[var(--color-text-primary)]">{v}</div>
              <div className="mt-1.5 font-display text-[13px] font-semibold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">{k}</div>
            </div>
          ))}
        </div>
      </section>

      {overlayDownloadEnabled() && (
        <section aria-labelledby="home-overlay" className="pt-10">
          <Link
            href="/overlay"
            data-track="overlay_promo_click"
            data-track-from="home"
            className="bc-card bc-card-hover grid overflow-hidden md:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a fixed rendered picture, see lib/overlay/shots */}
            <img
              src={overlayShot(locale, "badges")}
              alt={to("shotAlt")}
              width={OVERLAY_SHOT_SIZE.width}
              height={OVERLAY_SHOT_SIZE.height}
              loading="lazy"
              className="aspect-[1160/400] h-full w-full object-cover object-top"
            />
            <div className="flex flex-col justify-center gap-2.5 p-[clamp(18px,3vw,28px)]">
              <div className="bc-kicker">{t("overlayKicker")}</div>
              <h2 id="home-overlay" className="bc-h2">{t("overlayTitle")}</h2>
              <p className="text-[15px] leading-normal text-[var(--color-text-secondary)]">{t("overlayBody")}</p>
              <p className="text-[12px] leading-normal text-[var(--color-text-muted)]">{to("shotCaption")}</p>
              <span className="bc-link text-[13px]">{t("overlayCta")}</span>
            </div>
          </Link>
        </section>
      )}

      <CommunityCard locale={locale} />

      {podium.length > 0 && (
        <section className="pt-14">
          <div className="mb-[18px] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <TierLabel tier="S+">{tt("god")}</TierLabel>
              <h2 className="bc-h2">{t("topOfPatch")}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {fromPatch && (
                <span className="text-[13px] font-medium leading-[1.4] text-[var(--color-text-muted)]">
                  <span className="text-[var(--color-wr-high)]">▲</span>
                  <span className="text-[var(--color-wr-low)]">▼</span> {tb("changeLegend", { patch: fromPatch })}
                </span>
              )}
              <Link href="/champions" className="bc-link">
                {t("allTiers")}
              </Link>
            </div>
          </div>
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(164px,1fr))]">
            {podium.map((c) => (
              <PodiumCard
                key={c.slug}
                c={c}
                openPlan={tb("openPlan")}
                wrLabel={tb("wr")}
                deltaTitle={fromPatch ? tb("sincePatch", { patch: fromPatch }) : undefined}
                gradeLabel={tb("tierGrade", { grade: "S+" })}
              />
            ))}
          </div>
        </section>
      )}

      <NewAugments groups={newGroups} perGroup={6} allHref className="pt-14" />

      {guides.length > 0 && (
        <section className="pt-14">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="bc-h2">{t("guidesTitle")}</h2>
            <Link href="/guides" className="bc-link">
              {t("allGuides")}
            </Link>
          </div>
          <GuideList guides={guides} locale={locale} />
        </section>
      )}

      <div className="mx-auto max-w-[970px] pt-12">
        <V3AdSlot slot="v3-home" />
      </div>

      {following && <div className="pt-8"><FollowingCard champions={following} fromPatch={previousPatch} /></div>}

      <section className="flex flex-wrap gap-6 pb-[72px] pt-14">
        {/* without a structural patch there is no "Changed in …" to state */}
        {patch && (
          <div className="min-w-0 flex-[1_1_520px]">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h2 className="bc-h2">{t("changedIn", { patch })}</h2>
              <Link href="/patch-notes" className="bc-link">
                {t("patchNotesLink")}
              </Link>
            </div>
            {changed.length === 0 ? (
              <p className="mt-3 text-[15px] text-[var(--color-text-secondary)]">{t("changedNone", { patch })}</p>
            ) : (
              changed.map(({ a, kind }) => {
                const name = localizedName(a, locale);
                const kindLabel = tb(`kind.${kind}`);
                return (
                  <Link
                    key={a.slug}
                    href={`/augments/${a.slug}`}
                    className="bc-row bc-row-hover grid min-h-[58px] grid-cols-[36px_minmax(0,1fr)] items-center gap-x-3.5 py-2"
                  >
                    <AugmentIcon
                      src={a.icon}
                      name={name}
                      rarity={a.rarity}
                      label={RARITIES.has(a.rarity) ? tb(`rarity.${a.rarity}`) : a.rarity}
                      note={tb("changedNote", { kind: kindLabel, patch: patch ?? "" })}
                      size={36}
                    />
                    <span className="min-w-0">
                      <span className="bc-name block">{name}</span>
                      <span className="mt-[3px] block text-[13px] font-medium leading-[1.2] text-[var(--color-text-muted)]">{kindLabel}</span>
                      <AugmentMeta meta={tagIndex ? metaFor(tagIndex, a) : undefined} className="mt-1" />
                    </span>
                  </Link>
                );
              })
            )}
            {augStats && changed.length > 0 && (
              <p className="mt-3 text-[13px] font-medium leading-normal text-[var(--color-text-muted)]">
                {tb("acrossAll")}
                {statsPredatePatch && <> {t("changedPredates", { patch: patch ?? "", date: augStats.dataDate ?? "" })}</>}
              </p>
            )}
            {changeList.status === "provisional" && (
              <p className="mt-3 text-[13px] font-medium leading-normal text-[var(--color-text-muted)]">{t("changedProvisional")}</p>
            )}
          </div>
        )}
        {/* With ads on, the space this card only stretched into carries an ad: the tall one beside a long list. */}
        <AdStack slot="home-plans" tall={Boolean(patch) && changed.length >= 12}>
        <div className="flex max-w-[560px] flex-[1_1_340px] flex-col justify-between gap-6 border border-[var(--color-border-hover)] bg-[var(--color-bg-card)] p-7">
          <div>
            <div className="bc-kicker">{t("plansKicker")}</div>
            <h3 className="mt-3 font-display text-[clamp(34px,4vw,48px)] font-extrabold uppercase leading-[.92] text-[var(--color-text-primary)]">
              {t("plansTitle")}
            </h3>
            <p className="mt-3.5 text-base leading-normal text-[var(--color-text-secondary)]">{t("plansBody")}</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/plan" className="bc-btn bc-btn-primary">
              {t("openAPlan")}
            </Link>
            <Link href="/account#plans" className="bc-btn bc-btn-ghost">
              {t("membershipCta")}
            </Link>
          </div>
          {plansEnabled() && <PlanLine />}
        </div>
        </AdStack>
      </section>

      <section className="border-t border-[var(--color-border-default)] pb-[72px] pt-10">
        <div className="max-w-[72ch]">
          <h2 className="bc-h2">{t("editorialTitle")}</h2>
          <p className="mt-3 text-[15.5px] leading-relaxed text-[var(--color-text-secondary)]">
            {t("editorialBody")}
          </p>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
            <Link href="/guides" className="bc-link">
              {t("allGuides")}
            </Link>
            <Link href="/augments" className="bc-link">
              {t("linkAugments")}
            </Link>
            <Link href="/about" className="bc-link">
              {t("editorialAboutLink")}
            </Link>
          </div>
        </div>
      </section>
    </></ClientMessages>
  );
}
