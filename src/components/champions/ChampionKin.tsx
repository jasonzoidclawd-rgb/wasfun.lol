import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import type { Kin } from "@/lib/champions/kit-kin";

const KIT_TAGS = new Set(["attack", "ability", "cc", "crit", "dot", "haste", "heal_shield", "movement", "on_hit", "tank", "mana"]);

export type KinChampion = LocalizedNameRecord & {
  slug: string;
  icon: string;
  tier?: string | null;
  rank?: number | null;
  win_rate?: number | null;
  kit_tags?: string[];
  tags?: string[];
};

/**
 * Champions whose kit tags match this one's, so they draw on the same
 * augments: a way across the roster that the augment pool itself defines.
 */
export async function ChampionKin({
  championName,
  kin,
  locale,
}: {
  championName: string;
  kin: Kin<KinChampion>[];
  locale: string;
}) {
  if (kin.length === 0) return null;
  const td = await getTranslations("champDetail");
  const tb = await getTranslations("bc");
  const kitLabel = (tag: string) => (KIT_TAGS.has(tag) ? tb(`kitTag.${tag}`) : tag);

  return (
    <section aria-labelledby="champion-kin" className="border-t border-[var(--color-border-default)] py-10">
      <h2 id="champion-kin" className="bc-h2">{td("kinTitle")}</h2>
      <p className="mt-2 max-w-[68ch] text-[14.5px] leading-[1.5] text-[var(--color-text-muted)]">
        {td("kinLead", { name: championName })}
      </p>
      <ul className="mt-6 grid grid-cols-1 gap-px border border-[var(--color-border-default)] bg-[var(--color-border-default)] sm:grid-cols-2 lg:grid-cols-3">
        {kin.map(({ champion, shared, extra }) => {
          const name = localizedName(champion, locale);
          const grade = frameGrade(champion.tier);
          return (
            <li key={champion.slug} className="bg-[var(--color-bg-primary)]">
              <Link
                href={`/champions/${champion.slug}`}
                className="group flex h-full items-center gap-4 px-4 py-4 hover:bg-[var(--color-bg-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-neon-primary)]"
              >
                <EntityFrame
                  src={champion.icon}
                  name={name}
                  grade={grade}
                  label={grade ? tb("tierGrade", { grade }) : undefined}
                  size={56}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-display text-[20px] font-extrabold uppercase leading-none text-[var(--color-text-primary)] group-hover:text-white">
                      {name}
                    </span>
                    {typeof champion.win_rate === "number" && (
                      <span className="flex-none font-display text-[17px] font-bold leading-none text-[var(--color-text-secondary)] tabular">
                        {champion.win_rate.toFixed(1)}
                        <span className="text-[12px] text-[var(--color-text-muted)]">%</span>
                        <span className="ml-1 text-[11px] tracking-[.1em] text-[var(--color-text-muted)]">{tb("wr")}</span>
                      </span>
                    )}
                  </span>
                  <span className="mt-2 block truncate text-[13px] font-medium leading-none text-[var(--color-text-secondary)]">
                    <span className="sr-only">{td("kinShared")}: </span>
                    {shared.map(kitLabel).join(" · ")}
                  </span>
                  {extra.length > 0 && (
                    <span className="mt-1.5 block truncate text-[12.5px] leading-none text-[var(--color-text-muted)]">
                      {td("kinExtra", { tags: extra.map(kitLabel).join(" · ") })}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
