import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { AdBeside } from "@/components/ads/AdLayouts";
import { AugmentChampionLists } from "@/components/augments/AugmentChampionLists";
import type { ChampionPairRow } from "@/lib/augments/augment-champions";
import { formatDecimal } from "@/lib/i18n/format-decimal";

export type AugmentChampionMeta = { name: string; icon: string; tier: string | null };

/**
 * "Who should take it" on an augment page: the champions it is strong and
 * weak with (their own actual win rates); members also get the picks it is
 * taken at and its high-rank rate (the `member` slot).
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
  champions,
  more,
  answered = false,
  roles,
  builds,
  member,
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
  champions: Map<string, AugmentChampionMeta>;
  /** the augment by role, under the lists */
  roles?: ReactNode;
  /** the strong champions' core builds, under the lists */
  builds?: ReactNode;
  /** Member depth (high rank, pick rounds, combo letters), last */
  member?: ReactNode;
}) {
  const t = await getTranslations("augments");
  const locale = await getLocale();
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
      <AdBeside slot="rail-augment" tall={Boolean(roles) && Boolean(builds)}>
      {/* what to build with it comes before the by-role breakdown: it is the question searchers ask */}
      {builds}

      {roles}

      {/* The win rate at each pick round is Member depth (MemberAugmentDepth, monetization plan M3). */}
      {member}

      </AdBeside>
    </section>
  );
}
