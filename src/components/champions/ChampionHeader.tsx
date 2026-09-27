import Image from "next/image";
import { readStatsMeasuredOn } from "@/lib/data/stats-measured";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Delta, TierLabel } from "@/components/ui/broadcast";
import { StatsFreshLine } from "@/components/ui/StatsFreshLine";
import { ChampionHistoryLine } from "@/components/member/ChampionHistoryLine";
import { PlanTabMeta } from "@/components/champion-plans/PlanTabMeta";
import { loadChampionChanges } from "@/lib/champions/broadcast-rows";
import { hasPickRateCoverage } from "@/lib/champions/pick-rate-coverage";
import { readPatchClocks } from "@/lib/data/clocks";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { memberExtrasEnabled } from "@/lib/plans/flags";
import { loadChampionHistory, loadChampionLetters, loadPatchState } from "@/lib/score/pack";

const ROLES = new Set(["assassin", "fighter", "mage", "marksman", "support", "tank"]);
const KIT_TAGS = new Set(["attack", "ability", "cc", "crit", "dot", "haste", "heal_shield", "movement", "on_hit", "tank", "mana"]);
const TIER_KEY: Record<string, string> = { "S+": "god", S: "strong", A: "good", B: "average", C: "weak" };

export type HeaderChampion = LocalizedNameRecord & {
  slug: string;
  icon: string;
  tier?: string | null;
  rank?: number | null;
  win_rate?: number | null;
  pick_rate?: number | null;
  tags?: string[];
  kit_tags?: string[];
};

/**
 * Champion header (Broadcast), shared by the Overview and Plan tabs: tier
 * badge, name and roles, the WR box with measured changes, rank, freshness,
 * and the tab strip.
 */
export async function ChampionHeader({
  champ,
  champions,
  patch,
  locale,
  tab,
}: {
  champ: HeaderChampion;
  champions: { pick_rate?: number | null }[];
  patch: string;
  locale: string;
  tab: "overview" | "plan";
}) {
  const t = await getTranslations("champion");
  const tb = await getTranslations("bc");
  const tt = await getTranslations("tierList.tiers");
  const tf = await getTranslations("tierList.filters");
  const champName = localizedName(champ, locale);
  const slug = champ.slug;

  // Statistical fields are independently available: a field we do not have
  // must never suppress a field we do.
  const hasWinRate = typeof champ.win_rate === "number";
  const hasPickRate = typeof champ.pick_rate === "number";
  // Naming a missing pick rate only says something when others have one.
  const pickRateTracked = hasPickRateCoverage(champions);
  const hasAnyStatistic = hasWinRate || hasPickRate || champ.tier != null || champ.rank != null;

  const changes = loadChampionChanges().get(slug) ?? null;
  const kitLabel = (k: string) => (KIT_TAGS.has(k) ? tb(`kitTag.${k}`) : k);
  const roleLabel = (r: string) => (ROLES.has(r) ? tf(r) : r);
  const clocks = await readPatchClocks();
  const measuredOn = readStatsMeasuredOn();
  const statsDate = measuredOn ? new Date(`${measuredOn}T12:00:00Z`).toLocaleDateString(locale, { month: "short", day: "numeric", timeZone: "UTC" }) : null;

  return (
    <section className="pt-6">
      <Link href="/champions" className="font-display text-sm font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]">
        {tb("backToTiers")}
      </Link>
      <div className="mt-[22px] flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
        <div className="flex flex-wrap items-end gap-[22px]">
          <Image
            src={champ.icon}
            alt={champName}
            width={104}
            height={104}
            priority
            className="h-[104px] w-[104px] border border-[var(--color-border-hover)] bg-[#1f1b2a]"
          />
          <div>
            {champ.tier && TIER_KEY[champ.tier] && <TierLabel tier={champ.tier}>{tt(TIER_KEY[champ.tier])}</TierLabel>}
            {tab === "overview" ? (
              <h1 className="mt-3 font-display text-[clamp(52px,7vw,92px)] font-extrabold uppercase leading-[.86] text-[var(--color-text-primary)]">
                {champName}
              </h1>
            ) : (
              <div className="mt-3 font-display text-[clamp(52px,7vw,92px)] font-extrabold uppercase leading-[.86] text-[var(--color-text-primary)]">
                {champName}
              </div>
            )}
            <div className="mt-2 text-[15px] font-medium leading-[1.3] text-[var(--color-text-secondary)]">
              {(champ.tags ?? []).map(roleLabel).join(" · ")}
            </div>
            {memberExtrasEnabled() && (
              <ChampionHistoryLine
                history={loadChampionHistory()?.get(slug) ?? null}
                total={loadChampionLetters()?.size ?? 0}
                predates={loadPatchState().predates}
              />
            )}
          </div>
        </div>
        <div className="flex flex-col items-start gap-2.5">
          {hasAnyStatistic ? (
            <div className="bc-stats">
              {hasWinRate && (
                <div className="px-5 pb-3.5 pt-3">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-[44px] font-extrabold leading-none text-[var(--color-text-primary)]">
                      {champ.win_rate!.toFixed(1)}
                      <span className="text-[22px] text-[var(--color-text-muted)]">%</span>
                    </span>
                    <span className="font-display text-sm font-bold leading-none tracking-[.1em] text-[var(--color-text-muted)]">{tb("wr")}</span>
                  </div>
                  <div className="mt-3 flex flex-col gap-[7px] font-display text-[13px] font-bold uppercase leading-none tracking-[.06em]">
                    {changes?.day != null && (
                      <span className="flex items-center gap-2">
                        <span className="min-w-[84px] text-[var(--color-text-muted)]">{tb("day")}</span>
                        <Delta value={changes.day} className="text-[13px]" />
                      </span>
                    )}
                    {changes?.sincePatch != null && changes.fromPatch && (
                      <span className="flex items-center gap-2">
                        <span className="min-w-[84px] text-[var(--color-text-muted)]">{tb("sincePatch", { patch: changes.fromPatch })}</span>
                        <Delta value={changes.sincePatch} className="text-[13px]" />
                      </span>
                    )}
                    {hasPickRate && (
                      <span className="flex items-center gap-2">
                        <span className="min-w-[84px] text-[var(--color-text-muted)]">{tb("pr")}</span>
                        <span className="text-[var(--color-text-secondary)]">{champ.pick_rate!.toFixed(1)}%</span>
                      </span>
                    )}
                    {!hasPickRate && pickRateTracked && hasAnyStatistic && (
                      <span className="normal-case tracking-normal text-[var(--color-text-muted)]">{t("pickRateUnavailable")}</span>
                    )}
                  </div>
                </div>
              )}
              {champ.rank != null && (
                <div className="px-5 pb-3.5 pt-3">
                  <div className="font-display text-[44px] font-extrabold leading-none text-[var(--color-text-primary)]">#{champ.rank}</div>
                  <div className="mt-1.5 font-display text-[13px] font-semibold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
                    {tb("ofCount", { count: champions.length })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <span className="font-medium text-amber-300">{t("statisticsUnavailable")}</span>
          )}
          <StatsFreshLine measuredOn={measuredOn}>
            {t("patchLabel", { patch })}
            {statsDate && <> · {tb("statsUpdated", { date: statsDate })}</>}
          </StatsFreshLine>
        </div>
      </div>
      <nav className="mt-7 flex gap-x-7 border-b border-[var(--color-border-default)]" aria-label={champName}>
        <Link
          href={`/champions/${slug}`}
          aria-current={tab === "overview" ? "page" : undefined}
          className="bc-tab flex h-12 items-center text-lg"
        >
          {tb("overview")}
        </Link>
        <Link
          href={`/champions/${slug}/plan`}
          aria-current={tab === "plan" ? "page" : undefined}
          className="bc-tab flex h-12 items-center gap-2.5 text-lg"
        >
          {tb("plan")}
          <PlanTabMeta slug={slug} />
        </Link>
      </nav>
      {tab === "overview" && (champ.kit_tags ?? []).length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-1.5">
          <span className="mr-2 font-display text-[13px] font-bold uppercase tracking-[.1em] text-[var(--color-text-muted)]">{tb("kit")}</span>
          {(champ.kit_tags ?? []).map((tag) => (
            <span key={tag} className="border border-[var(--color-border-hover)] px-2.5 py-1.5 text-[13px] font-semibold leading-none text-[var(--color-text-secondary)]">
              {kitLabel(tag)}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
