import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AugmentIcon } from "@/components/augments/AugmentIcon";

export type NewAugmentChip = { slug: string; name: string; icon: string; rarity: string; rarityLabel: string };

function Chip({ a }: { a: NewAugmentChip }) {
  return (
    <li>
      <Link
        href={`/augments/${a.slug}`}
        prefetch={false}
        data-track="new_augment_link"
        className="flex min-h-11 items-center gap-2.5 border border-[var(--color-border-default)] bg-[var(--color-bg-card)] py-1.5 pl-1.5 pr-3 hover:border-[var(--color-border-hover)]"
      >
        <AugmentIcon src={a.icon} name={a.name} rarity={a.rarity} label={a.rarityLabel} size={32} />
        <span className="text-[14px] font-semibold leading-tight text-[var(--color-text-primary)]">{a.name}</span>
      </Link>
    </li>
  );
}

/**
 * The augments added in the last few releases, newest release first, each a
 * link to its page. `perGroup` shows that many per release and folds the rest
 * (still in the HTML, so crawlers follow them); `allHref` adds a link to the
 * full list.
 */
export async function NewAugments({
  groups,
  perGroup,
  allHref = false,
  className = "",
}: {
  groups: { patch: string; augments: NewAugmentChip[] }[];
  perGroup: number;
  allHref?: boolean;
  className?: string;
}) {
  if (!groups.length) return null;
  const t = await getTranslations("augList");
  return (
    <section id="new" aria-labelledby="new-augments" className={className}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="new-augments" className="bc-h2">{t("newTitle")}</h2>
        {allHref && (
          <Link href="/augments#new" className="bc-link">
            {t("newAll")}
          </Link>
        )}
      </div>
      <p className="mt-2 max-w-[68ch] text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{t("newLead")}</p>
      <div className="mt-4 flex flex-col gap-4">
        {groups.map((g) => {
          const shown = g.augments.slice(0, perGroup);
          const rest = g.augments.slice(perGroup);
          return (
            <div key={g.patch}>
              <h3 className="bc-label">{t("newGroup", { patch: g.patch, count: g.augments.length })}</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {shown.map((a) => (
                  <Chip key={a.slug} a={a} />
                ))}
              </ul>
              {rest.length > 0 && (
                <details className="mt-2">
                  <summary className="bc-link inline-flex min-h-11 cursor-pointer items-center text-[13px]">{t("newMore", { count: rest.length })}</summary>
                  <ul className="mt-1 flex flex-wrap gap-2">
                    {rest.map((a) => (
                      <Chip key={a.slug} a={a} />
                    ))}
                  </ul>
                </details>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
