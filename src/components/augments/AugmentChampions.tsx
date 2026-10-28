import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import { Delta } from "@/components/ui/broadcast";
import type { ChampionPairRow, PickRound } from "@/lib/augments/augment-champions";

export type AugmentChampionMeta = { name: string; icon: string; tier: string | null };

const COLS = "grid grid-cols-[minmax(0,1fr)_64px_72px] gap-x-2.5";

/**
 * "Who should take it" on an augment page: the champions it is strong and
 * weak with (their own actual win rates), and the picks it is taken at.
 * Server-rendered for everyone, so search visitors and crawlers read it.
 */
export async function AugmentChampions({
  name,
  baseline,
  offered,
  best,
  worst,
  rounds,
  champions,
}: {
  name: string;
  baseline: number;
  offered: number;
  best: ChampionPairRow[];
  worst: ChampionPairRow[];
  rounds: PickRound[];
  champions: Map<string, AugmentChampionMeta>;
}) {
  const t = await getTranslations("augments");
  const tl = await getTranslations("augList");
  const tc = await getTranslations("champion");
  const wr = baseline.toFixed(1);

  const rows = (list: ChampionPairRow[], label: string) => (
    <>
      <div className={`${COLS} border-b border-[var(--color-border-hover)] pb-[7px] font-display text-[11.5px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]`}>
        <span>{label}</span>
        <span className="text-right text-[var(--color-text-primary)]">WR</span>
        <span>{tl("synVsAll")}</span>
      </div>
      <ol>
        {list.map((r) => {
          const c = champions.get(r.slug);
          if (!c) return null;
          return (
            <li key={r.slug}>
              <Link href={`/champions/${r.slug}`} className={`${COLS} min-h-11 items-center border-b border-[var(--color-border-row)] py-1 hover:bg-[var(--color-bg-card-hover)]`}>
                <span className="flex min-w-0 items-center gap-2.5">
                  <EntityFrame src={c.icon} name={c.name} grade={frameGrade(c.tier)} size={28} decorative />
                  <span className="truncate font-display text-[15px] font-bold uppercase leading-[1.1] text-[var(--color-text-primary)]">{c.name}</span>
                </span>
                <span className="text-right font-display text-[19px] font-extrabold leading-none tabular">
                  {r.wr.toFixed(1)}
                  <span className="text-xs text-[var(--color-text-muted)]">%</span>
                </span>
                <Delta value={r.lift} />
              </Link>
            </li>
          );
        })}
      </ol>
    </>
  );

  return (
    <section aria-labelledby="augment-champions" className="flex flex-col gap-6">
      <div>
        <h2 id="augment-champions" className="bc-h2">{t("whoTitle", { name })}</h2>
        <p className="mt-2 text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{t("whoLead", { name, wr, count: offered })}</p>
      </div>

      <div>
        <h3 className="sr-only">{t("whoStrong")}</h3>
        {best.length ? rows(best, t("whoStrong")) : <p className="text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{t("whoNone", { name, wr })}</p>}
      </div>

      {worst.length > 0 && (
        <div>
          <h3 className="sr-only">{t("whoWeak")}</h3>
          {rows(worst, t("whoWeak"))}
        </div>
      )}

      {rounds.length > 0 && (
        <div>
          <h3 className="bc-label">{t("whoRounds")}</h3>
          <ul className="mt-2.5 grid grid-cols-4 gap-2">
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
