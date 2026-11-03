import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EntityFrame } from "@/components/entities/EntityFrame";
import { Delta } from "@/components/ui/broadcast";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { loadCombo } from "@/lib/guides/combo";
import { formatDecimal } from "@/lib/i18n/format-decimal";

type Entity = LocalizedNameRecord & { slug: string; icon?: string | null; augmentId?: string | null };

/**
 * A combo guide's live numbers (`{{combo:rumble:bees}}`): the champion's win
 * rate with the augment, the gap to its own average, and the augment's rank
 * among the champion's augments. Renders a short note while the statistics
 * are off or the pair has too few games.
 */
export async function ComboStats({ champion, augment, locale }: { champion?: Entity; augment?: Entity; locale: string }) {
  if (!champion || !augment?.augmentId) return null;
  const t = await getTranslations("guides");
  const data = loadCombo(champion.slug, augment.augmentId);
  if (!data.available) {
    return <p className="bc-card px-4 py-3 text-[14.5px] leading-normal text-[var(--color-text-muted)]">{t("tableUnavailable")}</p>;
  }
  const championName = localizedName(champion, locale);
  const augmentName = localizedName(augment, locale);
  const cell = "flex flex-col gap-1 px-4 py-3";
  const label = "bc-label";
  return (
    <figure className="flex flex-col gap-2">
      <div className="bc-card flex flex-col">
        <div className="flex flex-wrap items-center gap-3 border-b border-[var(--color-border-default)] px-4 py-3">
          <Link href={`/champions/${champion.slug}`} className="flex items-center gap-2 font-semibold text-[var(--color-text-primary)] hover:text-[var(--color-neon-primary)]">
            <EntityFrame src={champion.icon} name={championName} grade={null} size={32} decorative />
            {championName}
          </Link>
          <span aria-hidden="true" className="text-[var(--color-text-muted)]">
            +
          </span>
          <Link href={`/augments/${augment.slug}`} className="flex items-center gap-2 font-semibold text-[var(--color-text-primary)] hover:text-[var(--color-neon-primary)]">
            <EntityFrame src={augment.icon} name={augmentName} grade={null} size={32} decorative />
            {augmentName}
          </Link>
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-3">
          <div className={cell}>
            <dt className={label}>{t("comboWinRate")}</dt>
            <dd className="font-display text-[22px] font-extrabold tabular text-[var(--color-text-primary)]">
              {formatDecimal(data.wr, 1, locale)}
              <span className="text-xs text-[var(--color-text-muted)]">%</span>
            </dd>
          </div>
          <div className={cell}>
            <dt className={label}>{t("comboVsChampion")}</dt>
            <dd>
              <Delta value={data.lift} className="text-[15px]" />
            </dd>
          </div>
          <div className={`${cell} col-span-2 border-t border-[var(--color-border-default)] sm:col-span-1 sm:border-t-0`}>
            <dt className={label}>{t("comboRank")}</dt>
            <dd className="font-display text-[17px] font-bold tabular text-[var(--color-text-secondary)]">
              {t("comboRankValue", { rank: data.rank, count: data.ranked })}
            </dd>
          </div>
        </dl>
      </div>
      <figcaption className="text-[12.5px] leading-normal text-[var(--color-text-muted)]">
        {t("comboCaption", { champion: championName, wr: formatDecimal(data.championWr, 1, locale) })}
      </figcaption>
    </figure>
  );
}
