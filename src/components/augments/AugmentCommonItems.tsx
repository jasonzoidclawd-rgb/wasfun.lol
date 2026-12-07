import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EntityFrame } from "@/components/entities/EntityFrame";
import { percent } from "@/lib/seo/live-description";

export type CommonItemRow = { id: string; name: string; icon: string | null; href: string | null; share: number };

/**
 * The finished items players who held the augment ended the game with, from
 * our own collected matches (lib/augments/common-items.ts): each item's share
 * of those games, the count and patch under them. No win rate.
 */
export async function AugmentCommonItems({
  name,
  rows,
  patch,
  champions,
  items,
  locale,
}: {
  name: string;
  rows: number;
  patch: string;
  champions: number;
  items: CommonItemRow[];
  locale: string;
}) {
  if (!items.length) return null;
  const t = await getTranslations("augments");
  const count = new Intl.NumberFormat(locale).format(rows);
  return (
    <section aria-labelledby="augment-common-items" className="min-w-0" data-track-section="common-items">
      <h2 id="augment-common-items" className="font-display text-[18px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">
        {t("commonItemsTitle", { name })}
      </h2>
      <ol className="mt-3 flex flex-col gap-1.5">
        {items.map((it) => {
          const body = (
            <>
              <EntityFrame src={it.icon} name={it.name} grade={null} size={28} decorative />
              <span className="min-w-0 flex-1 truncate text-[14.5px] text-[var(--color-text-primary)]">{it.name}</span>
            </>
          );
          return (
            <li key={it.id} className="flex items-center gap-2.5 border border-[var(--color-border-default)] bg-[var(--color-bg-card)] px-3 py-2">
              {it.href ? (
                <Link href={it.href} data-track="augment_internal_link" className="flex min-w-0 flex-1 items-center gap-2.5 hover:underline">
                  {body}
                </Link>
              ) : (
                body
              )}
              <span className="font-mono text-[13.5px] tabular-nums text-[var(--color-text-secondary)]">{percent(it.share, locale)}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-[12.5px] leading-snug text-[var(--color-text-muted)]">{t("commonItemsNote", { name, rows: count, patch, champions })}</p>
    </section>
  );
}
