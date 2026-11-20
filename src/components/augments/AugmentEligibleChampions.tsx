import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";

export type EligibleChampion = { slug: string; name: string; icon: string; tier: string | null };

/**
 * "Champions that get it" on a champion-restricted augment page (Spin To Win:
 * 25 of 173). The game publishes neither the list nor which abilities count,
 * so the section names its source: the champions with a row in the statistics
 * provider's games (restrictedChampions). Shown only where the header already
 * says "N champions only", and gone with the statistics kill switch.
 */
export async function AugmentEligibleChampions({
  name,
  champions,
  roster,
  patch,
  source,
}: {
  name: string;
  champions: EligibleChampion[];
  roster: number;
  patch: string;
  source: string;
}) {
  const t = await getTranslations("augments");
  return (
    <section aria-labelledby="augment-eligible" className="max-w-[68ch]" data-augment-eligible={champions.length}>
      <h2 id="augment-eligible" className="bc-h2">{t("eligibleTitle", { name })}</h2>
      <p className="mt-3 text-[var(--color-text-secondary)]">
        {t("eligibleLead", { name, count: champions.length, roster, patch, source })}
      </p>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {champions.map((c) => (
          <li key={c.slug}>
            <Link href={`/champions/${c.slug}`} prefetch={false} className="inline-flex min-h-11 items-center gap-2 hover:text-[var(--color-neon-primary)]">
              <EntityFrame src={c.icon} name={c.name} grade={frameGrade(c.tier)} size={28} decorative />
              <span className="font-display text-[14px] font-bold uppercase leading-none">{c.name}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12.5px] font-medium text-[var(--color-text-muted)]">{t("eligibleRule")}</p>
    </section>
  );
}
