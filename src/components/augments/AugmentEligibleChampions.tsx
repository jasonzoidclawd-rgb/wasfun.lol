import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";

/** abilities: the ones whose Riot text names the augment's category (Spin To Win: they spin), slot letter + localized name */
export type EligibleChampion = { slug: string; name: string; icon: string; tier: string | null; abilities?: { slot: string; name: string }[] };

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
  marksAbilities = false,
}: {
  name: string;
  champions: EligibleChampion[];
  roster: number;
  patch: string;
  source: string;
  /** the augment has category terms: show the marked abilities and say what marked them */
  marksAbilities?: boolean;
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
              {c.abilities?.length ? (
                <span className="text-[13px] text-[var(--color-neon-primary)]" data-spin-abilities>
                  {c.abilities.map((a) => `${a.slot} ${a.name}`).join(" · ")}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      {marksAbilities && (
        <p className="mt-2 text-[12.5px] font-medium text-[var(--color-text-muted)]">
          {t("eligibleSpinNote", { marked: champions.filter((c) => c.abilities?.length).length })}
        </p>
      )}
      <p className="mt-2 text-[12.5px] font-medium text-[var(--color-text-muted)]">{t("eligibleRule")}</p>
    </section>
  );
}
