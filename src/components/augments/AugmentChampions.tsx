import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { AdBeside } from "@/components/ads/AdLayouts";
import { AugmentChampionLists } from "@/components/augments/AugmentChampionLists";
import { Delta } from "@/components/ui/broadcast";
import { bestPickRound, type ChampionPairRow, type PickRound } from "@/lib/augments/augment-champions";
import { formatDecimal } from "@/lib/i18n/format-decimal";

export type AugmentChampionMeta = { name: string; icon: string; tier: string | null };

/**
 * "Who should take it" on an augment page: the champions it is strong and
 * weak with (their own actual win rates), and the picks it is taken at.
 * The short lists are server-rendered for everyone, so search visitors and
 * crawlers read them; signing in shows longer ones (AugmentChampionLists).
 */
export async function AugmentChampions({
  augmentId,
  name,
  baseline,
  offered,
  best,
  worst,
  rounds,
  champions,
  more,
  answered = false,
  roles,
  builds,
}: {
  augmentId: string;
  name: string;
  /** more qualifying champions than the short lists show */
  more: boolean;
  /** the page already answers "which champions" above: this section is the lists behind that answer */
  answered?: boolean;
  baseline: number;
  offered: number;
  best: ChampionPairRow[];
  worst: ChampionPairRow[];
  rounds: PickRound[];
  champions: Map<string, AugmentChampionMeta>;
  /** the augment by role, under the lists */
  roles?: ReactNode;
  /** the strong champions' core builds, under the lists */
  builds?: ReactNode;
}) {
  const t = await getTranslations("augments");
  const locale = await getLocale();
  const tc = await getTranslations("champion");
  const wr = formatDecimal(baseline, 1, locale);

  const withMeta = (list: ChampionPairRow[]) =>
    list.flatMap((r) => {
      const c = champions.get(r.slug);
      return c ? [{ ...r, ...c }] : [];
    });

  // a one-line answer up top, for readers and for search and answer engines quoting the page
  const listOf = (rows: { name: string; wr: number }[]) =>
    new Intl.ListFormat(locale, { type: "conjunction" }).format(rows.map((r) => t("whoAnswerItem", { champion: r.name, wr: formatDecimal(r.wr, 1, locale) })));
  const top = withMeta(best).slice(0, 3);
  const bottom = withMeta(worst).slice(0, 3);
  const answer = top.length
    ? [t("whoAnswerBest", { name, best: listOf(top) }), bottom.length ? t("whoAnswerWorst", { worst: listOf(bottom) }) : ""].filter(Boolean).join(" ")
    : null;

  // the pick with the highest win rate, called out only when it clearly beats the augment overall
  const showBest = bestPickRound(rounds, baseline);
  const maxShare = Math.max(1, ...rounds.map((r) => r.share));

  return (
    <section aria-labelledby="augment-champions" className="flex flex-col gap-6">
      <div>
        <h2 id="augment-champions" className="bc-h2">{t(answered ? "whoListsTitle" : "whoTitle", { name })}</h2>
        {answer && !answered && <p className="mt-2.5 max-w-[68ch] text-[16px] font-medium leading-normal text-[var(--color-text-primary)]">{answer}</p>}
        <p className="mt-2 max-w-[68ch] text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{t("whoLead", { name, wr, count: offered })}</p>
      </div>

      <div>
        <AugmentChampionLists augmentId={augmentId} name={name} wr={wr} initial={{ strong: withMeta(best), weak: withMeta(worst) }} more={more} />
        {/* the note belongs to the lists it qualifies */}
        <p className="mt-2 text-[12.5px] leading-normal text-[var(--color-text-muted)]">{t("whoNote", { name })}</p>
      </div>

      {/* These blocks stop short of the right edge; with ads on, a sticky unit takes that space. */}
      <AdBeside slot="rail-augment" tall={Boolean(roles) && Boolean(builds) && rounds.length > 0}>
      {/* what to build with it comes before the by-role breakdown: it is the question searchers ask */}
      {builds}

      {roles}

      {rounds.length > 0 && (
        <div className="max-w-[640px]">
          <h3 className="font-display text-[20px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">{t("whoRounds")}</h3>
          {showBest && (
            <p className="mt-1.5 text-[14.5px] leading-normal text-[var(--color-text-secondary)]">
              {t("whoRoundsBest", { name, pick: showBest.pick, wr: formatDecimal(showBest.wr!, 1, locale), delta: formatDecimal(showBest.wr! - baseline, 1, locale) })}
            </p>
          )}
          <div className="mt-3 grid grid-cols-[auto_1fr_auto] items-center gap-x-4 px-3 font-display text-[11px] font-bold uppercase tracking-[.1em] text-[var(--color-text-muted)]">
            <span className="min-w-[4.5em]" />
            <span>{t("whoRoundsShare")}</span>
            <span className="text-right">WR</span>
          </div>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {rounds.map((r) => {
              const best = r.pick === showBest?.pick;
              const delta = r.wr != null ? r.wr - baseline : null;
              return (
                <li
                  key={r.pick}
                  className={`grid grid-cols-[auto_1fr_auto] items-center gap-x-4 border px-3 py-2.5 ${
                    best
                      ? "border-[oklch(0.74_0.19_295_/_0.6)] bg-[oklch(0.74_0.19_295_/_0.08)]"
                      : "border-[var(--color-border-default)] bg-[var(--color-bg-card)]"
                  }`}
                >
                  <span className="flex min-w-[4.5em] flex-col gap-1">
                    <span className="font-display text-[13px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-primary)]">
                      {tc("pickStagesPick", { pick: r.pick })}
                    </span>
                    {best && (
                      <span className="font-display text-[10.5px] font-bold uppercase leading-none tracking-[.12em] text-[var(--color-neon-primary)]">
                        {t("whoRoundsBestBadge")}
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-2.5">
                    {/* bar length = share of this augment's picks made at this pick */}
                    <span className="relative h-2 flex-1 bg-[var(--color-border-default)]">
                      <span
                        className={`absolute inset-y-0 left-0 ${best ? "bg-[var(--color-neon-primary)]" : "bg-[var(--color-text-muted)]"}`}
                        style={{ width: `${Math.min(100, (r.share / maxShare) * 100)}%` }}
                      />
                    </span>
                    <span className="w-[3.2em] text-right font-display text-[14px] font-bold tabular text-[var(--color-text-secondary)]">
                      {formatDecimal(r.share, 0, locale)}%
                    </span>
                  </span>
                  <span className="flex items-baseline justify-end gap-1.5 tabular">
                    <span className="font-display text-[17px] font-extrabold leading-none text-[var(--color-text-primary)]">
                      {r.wr != null ? formatDecimal(r.wr, 1, locale) : "—"}
                      {r.wr != null && <span className="text-xs text-[var(--color-text-muted)]">%</span>}
                    </span>
                    <Delta value={delta} className="w-[3.6em] text-[12.5px]" />
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[12.5px] leading-normal text-[var(--color-text-muted)]">{t("whoRoundsNote", { name })}</p>
        </div>
      )}

      </AdBeside>
    </section>
  );
}
