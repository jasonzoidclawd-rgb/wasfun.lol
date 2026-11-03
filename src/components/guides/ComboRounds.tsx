import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EntityFrame } from "@/components/entities/EntityFrame";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { loadComboRounds } from "@/lib/guides/combo";
import { formatDecimal } from "@/lib/i18n/format-decimal";

type Entity = LocalizedNameRecord & { slug: string; icon?: string | null; augmentId?: string | null };

/**
 * A combo guide's pick-by-pick table (`{{combo-rounds:rumble:bees}}`): at each
 * augment pick, the champion's win rate with the augment, its rank among that
 * pick's augments, and the pick's best augment. Rows compare within a pick.
 */
export async function ComboRounds({
  champion,
  augment,
  augments,
  locale,
}: {
  champion?: Entity;
  augment?: Entity;
  augments: Map<string, Entity>;
  locale: string;
}) {
  if (!champion || !augment?.augmentId) return null;
  const t = await getTranslations("guides");
  const tc = await getTranslations("champion");
  const data = loadComboRounds(champion.slug, augment.augmentId);
  if (!data.available) {
    return <p className="bc-card px-4 py-3 text-[14.5px] leading-normal text-[var(--color-text-muted)]">{t("tableUnavailable")}</p>;
  }
  const byId = new Map([...augments.values()].flatMap((a) => (a.augmentId ? [[a.augmentId, a] as const] : [])));
  const pct = (wr: number) => (
    <>
      {formatDecimal(wr, 1, locale)}
      <span className="text-xs text-[var(--color-text-muted)]">%</span>
    </>
  );
  return (
    <figure className="flex flex-col gap-2">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[14.5px] leading-snug">
          <thead>
            <tr className="bc-row">
              <th className="bc-label px-3 py-2">{t("comboRoundsPick")}</th>
              <th className="bc-label px-3 py-2 text-right">{t("comboWinRate")}</th>
              <th className="bc-label px-3 py-2 text-right">{t("comboRoundsRank")}</th>
              <th className="bc-label px-3 py-2">{t("comboRoundsBest")}</th>
            </tr>
          </thead>
          <tbody>
            {data.rounds.map((round) => {
              const best = byId.get(round.best.augmentId);
              const bestName = best ? localizedName(best, locale) : null;
              return (
                <tr key={round.pick} className="bc-row">
                  <td className="whitespace-nowrap px-3 py-2 font-semibold text-[var(--color-text-primary)]">{tc("pickStagesPick", { pick: round.pick })}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-display text-[17px] font-extrabold tabular text-[var(--color-text-primary)]">{pct(round.wr)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-display text-[13px] font-bold tabular text-[var(--color-text-secondary)]">
                    #{round.rank}
                    <span className="text-[11px] font-semibold text-[var(--color-text-muted)]">/{round.ranked}</span>
                  </td>
                  <td className="px-3 py-2">
                    {round.rank === 1 || !best || !bestName ? (
                      <span className="text-[var(--color-text-muted)]">{t("comboRoundsIsBest")}</span>
                    ) : (
                      <Link href={`/augments/${best.slug}`} className="flex items-center gap-2 font-semibold text-[var(--color-text-primary)] hover:text-[var(--color-neon-primary)]">
                        <EntityFrame src={best.icon} name={bestName} grade={null} size={24} decorative />
                        <span>
                          {bestName} <span className="font-display text-[13px] tabular text-[var(--color-text-secondary)]">{pct(round.best.wr)}</span>
                        </span>
                      </Link>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <figcaption className="text-[12.5px] leading-normal text-[var(--color-text-muted)]">{t("comboRoundsCaption")}</figcaption>
    </figure>
  );
}
