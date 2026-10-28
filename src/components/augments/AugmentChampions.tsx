import { getTranslations } from "next-intl/server";
import { AugmentChampionLists } from "@/components/augments/AugmentChampionLists";
import type { ChampionPairRow, PickRound } from "@/lib/augments/augment-champions";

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
}: {
  augmentId: string;
  name: string;
  /** more qualifying champions than the short lists show */
  more: boolean;
  baseline: number;
  offered: number;
  best: ChampionPairRow[];
  worst: ChampionPairRow[];
  rounds: PickRound[];
  champions: Map<string, AugmentChampionMeta>;
}) {
  const t = await getTranslations("augments");
  const tc = await getTranslations("champion");
  const wr = baseline.toFixed(1);

  const withMeta = (list: ChampionPairRow[]) =>
    list.flatMap((r) => {
      const c = champions.get(r.slug);
      return c ? [{ ...r, ...c }] : [];
    });

  return (
    <section aria-labelledby="augment-champions" className="flex flex-col gap-6">
      <div>
        <h2 id="augment-champions" className="bc-h2">{t("whoTitle", { name })}</h2>
        <p className="mt-2 max-w-[68ch] text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{t("whoLead", { name, wr, count: offered })}</p>
      </div>

      <AugmentChampionLists augmentId={augmentId} name={name} wr={wr} initial={{ strong: withMeta(best), weak: withMeta(worst) }} more={more} />

      {rounds.length > 0 && (
        <div>
          <h3 className="bc-label">{t("whoRounds")}</h3>
          <ul className="mt-2.5 grid max-w-[560px] grid-cols-4 gap-2">
            {rounds.map((r) => (
              <li key={r.pick} className="border border-[var(--color-border-default)] bg-[var(--color-bg-card)] px-2.5 py-2">
                <div className="font-display text-[11.5px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">{tc("pickStagesPick", { pick: r.pick })}</div>
                <div className="mt-1.5 font-display text-[19px] font-extrabold leading-none tabular text-[var(--color-text-primary)]">
                  {r.share.toFixed(0)}
                  <span className="text-xs text-[var(--color-text-muted)]">%</span>
                </div>
                <div className="mt-1 text-[12px] font-medium leading-[1.3] text-[var(--color-text-secondary)] tabular">
                  {r.wr != null ? `WR ${r.wr.toFixed(1)}%` : "—"}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12.5px] leading-normal text-[var(--color-text-muted)]">{t("whoRoundsNote", { name })}</p>
        </div>
      )}

      <p className="text-[12.5px] leading-normal text-[var(--color-text-muted)]">{t("whoNote", { name })}</p>
    </section>
  );
}
