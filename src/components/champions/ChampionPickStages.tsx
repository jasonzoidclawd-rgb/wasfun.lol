import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { PICK_MIN_GAMES, type PickStage } from "@/lib/augments/pick-stages";
import { compactCount } from "@/lib/stats/compact-count";
import { formatDecimal } from "@/lib/i18n/format-decimal";

export type PickStageAugment = { slug: string; name: string; icon?: string | null; rarity: string };

const k = compactCount;


/**
 * The champion's best augments at each augment pick. Rows are the champion's
 * own win rate with the augment at that pick, ranked among rows with at least
 * PICK_MIN_GAMES games. Public (owner decision 2026-10-13, decision card
 * "Everyone": goes beyond the 2026-09-27 rule that champion-specific augment
 * numbers are members-only; Riot policy 7D stays an owner-accepted risk).
 */
export async function ChampionPickStages({
  championName,
  picks,
  augments,
  source,
}: {
  championName: string;
  picks: PickStage[];
  augments: Map<string, PickStageAugment>;
  source: string;
}) {
  const locale = await getLocale();
  const t = await getTranslations("champion");
  const tb = await getTranslations("bc");
  const rarityLabel = (rarity: string) => (["prismatic", "gold", "silver"].includes(rarity) ? tb(`rarity.${rarity}`) : rarity);

  return (
    <section data-provider-counts aria-labelledby="champion-pick-stages" className="border-t border-[var(--color-border-default)] py-10">
      <h2 id="champion-pick-stages" className="bc-h2">
        {t("pickStagesTitle")}
      </h2>
      <p className="mt-2 max-w-[640px] text-[14.5px] leading-normal text-[var(--color-text-secondary)]">
        {t("pickStagesLead", { champion: championName, min: PICK_MIN_GAMES })}
      </p>

      <div className="mt-5 grid gap-x-6 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
        {picks.map((p) => (
          <div key={p.pick} className="min-w-0">
            <div className="flex items-baseline justify-between border-b border-[var(--color-border-hover)] pb-[7px] font-display text-[11.5px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
              <span className="text-[var(--color-text-primary)]">{t("pickStagesPick", { pick: p.pick })}</span>
              <span>{tb("wr")}</span>
            </div>
            {p.rows.length === 0 ? (
              <p className="mt-2 text-[13.5px] leading-normal text-[var(--color-text-muted)]">{t("pickStagesNone")}</p>
            ) : (
              <ol>
                {p.rows.map((r) => {
                  const a = augments.get(r.augmentId);
                  if (!a) return null;
                  return (
                    <li key={r.augmentId}>
                      <Link
                        href={`/augments/${a.slug}`}
                        className="grid min-h-12 grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-x-2.5 border-b border-[var(--color-border-row)] py-1 hover:bg-[var(--color-bg-card-hover)]"
                      >
                        <AugmentIcon src={a.icon} name={a.name} rarity={a.rarity} label={rarityLabel(a.rarity)} size={30} />
                        <span className="min-w-0">
                          <span className="block truncate font-display text-[15px] font-bold uppercase leading-[1.1] text-[var(--color-text-primary)]">
                            {a.name}
                          </span>
                          <span className="block text-[12.5px] font-medium leading-[1.3] text-[var(--color-text-muted)] tabular">
                            {t("pickStagesGames", { games: k(r.games, locale) })}
                            {r.pr != null && ` · ${t("pickStagesPr", { pr: formatDecimal(r.pr, 1, locale) })}`}
                          </span>
                        </span>
                        <span className="text-right font-display text-[19px] font-extrabold leading-none tabular">
                          {formatDecimal(r.wr, 1, locale)}
                          <span className="text-xs text-[var(--color-text-muted)]">%</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        ))}
      </div>

      <p className="mt-3 text-[12.5px] leading-normal text-[var(--color-text-muted)]">
        {t("pickStagesNote", { champion: championName, source })}
      </p>
    </section>
  );
}
