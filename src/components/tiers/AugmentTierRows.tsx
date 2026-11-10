import { Fragment, type ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LetterChip } from "@/components/grades/LetterChip";
import type { TierLetter } from "@/lib/stats/tier-letter";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { formatDecimal } from "@/lib/i18n/format-decimal";

export interface TierRow {
  id: string;
  /** the source's tier, S+ to C */
  letter: TierLetter;
  /** measured on few games */
  outlined: boolean;
  winRate: number;
  pickRate: number;
  name: string;
  slug: string | null;
  icon: string | null;
}

/** Tiered augment rows (across all champions): chrome rarity icon, name, rates, tier letter. */
export async function AugmentTierRows({
  rows,
  rarity,
  breaks,
}: {
  rows: TierRow[];
  rarity: "prismatic" | "gold" | "silver";
  /** an element to place after the row at each index (ad breaks; each renders its own <li> or nothing) */
  breaks?: Record<number, ReactNode>;
}) {
  const locale = await getLocale();
  const t = await getTranslations("tiers");
  const tp = await getTranslations("pick");
  const rarityLabel = tp(`rarity_${rarity}`);
  return (
    <ol className="divide-y divide-[var(--color-border-default)]">
      {rows.map((r, i) => {
        const name = r.slug ? (
          <Link href={`/augments/${r.slug}`} className="inline-flex min-h-11 items-center font-semibold hover:underline">
            {r.name}
          </Link>
        ) : (
          <span className="font-semibold">{r.name}</span>
        );
        return (
          <Fragment key={r.id}>
          <li className="flex min-h-12 items-center gap-3 py-2">
            <AugmentIcon src={r.icon} name={r.name} rarity={rarity} label={rarityLabel} size={32} />
            <div className="min-w-0 flex-1">
              {name}
              <div className="text-xs text-[var(--color-text-secondary)]">
                {t("rowLine", { win: formatDecimal(r.winRate, 1, locale), pick: formatDecimal(r.pickRate, 1, locale) })}
              </div>
            </div>
            <LetterChip
              letter={r.letter}
              thin={r.outlined}
              label={r.outlined ? tp("gradeLabelThin", { letter: r.letter }) : tp("gradeLabel", { letter: r.letter })}
            />
          </li>
          {/* never after the last rows: the page's closing break follows the list */}
          {i + 10 < rows.length && breaks?.[i + 1]}
          </Fragment>
        );
      })}
    </ol>
  );
}
