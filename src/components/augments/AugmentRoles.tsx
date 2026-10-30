import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import { Delta } from "@/components/ui/broadcast";
import type { AugmentChampionMeta } from "@/components/augments/AugmentChampions";
import { ROLE_EVEN_SPREAD, type RoleRow } from "@/lib/augments/augment-champions";
import { formatDecimal } from "@/lib/i18n/format-decimal";

/**
 * An augment by role, the way a build guide walks through it ("assassins:
 * Ekko, Talon, Zed"): one answer line naming the best and worst role, then
 * each role's win rate with the augment and the champions of that role it
 * does best on. Champion names only, no per-champion rates: those stay in the
 * strong and weak lists above.
 */
export async function AugmentRoles({
  name,
  baseline,
  rows,
  champions,
}: {
  name: string;
  baseline: number;
  rows: RoleRow[];
  champions: Map<string, AugmentChampionMeta>;
}) {
  const locale = await getLocale();
  if (rows.length < 2) return null;
  const t = await getTranslations("augments");
  const tf = await getTranslations("tierList.filters");
  const best = rows[0];
  const worst = rows[rows.length - 1];
  const answer =
    best.wr - worst.wr < ROLE_EVEN_SPREAD
      ? t("whoRolesEven", { name, low: formatDecimal(worst.wr, 1, locale), high: formatDecimal(best.wr, 1, locale) })
      : t("whoRolesAnswer", { name, best: tf(best.role), bestWr: formatDecimal(best.wr, 1, locale), worst: tf(worst.role), worstWr: formatDecimal(worst.wr, 1, locale) });

  return (
    <div className="max-w-[760px]">
      <h3 className="font-display text-[20px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">{t("whoRoles")}</h3>
      <p className="mt-1.5 text-[15px] font-medium leading-normal text-[var(--color-text-primary)]">{answer}</p>
      <ul className="mt-3 flex flex-col gap-1.5">
        {rows.map((r) => (
          <li
            key={r.role}
            className="grid grid-cols-[minmax(0,7em)_1fr_auto] items-center gap-x-4 gap-y-2 border border-[var(--color-border-default)] bg-[var(--color-bg-card)] px-3 py-2.5 max-sm:grid-cols-[1fr_auto]"
          >
            <span className="font-display text-[14px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-primary)]">{tf(r.role)}</span>
            <ol className="flex flex-wrap items-center gap-x-3 gap-y-1.5 max-sm:col-span-2 max-sm:row-start-2">
              {r.top.flatMap((slug) => {
                const c = champions.get(slug);
                return c
                  ? [
                      <li key={slug}>
                        <Link href={`/champions/${slug}`} data-track="augment_internal_link" className="flex items-center gap-1.5 hover:underline">
                          <EntityFrame src={c.icon} name={c.name} grade={frameGrade(c.tier)} size={28} decorative />
                          <span className="text-[13.5px] leading-tight text-[var(--color-text-secondary)]">{c.name}</span>
                        </Link>
                      </li>,
                    ]
                  : [];
              })}
            </ol>
            <span className="flex items-baseline justify-end gap-1.5 tabular max-sm:col-start-2 max-sm:row-start-1">
              <span className="font-display text-[17px] font-extrabold leading-none text-[var(--color-text-primary)]">
                {formatDecimal(r.wr, 1, locale)}
                <span className="text-xs text-[var(--color-text-muted)]">%</span>
              </span>
              <Delta value={r.wr - baseline} className="w-[3.6em] text-[12.5px]" />
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12.5px] leading-normal text-[var(--color-text-muted)]">{t("whoRolesNote", { name })}</p>
    </div>
  );
}
