import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import type { AugmentChampionMeta } from "@/components/augments/AugmentChampions";

export type AugmentBuildItem = { id: string; name: string; icon: string | null; href: string | null };
/** `withAugment`: the core of the champion's games that held this augment; false: its own headline core from all its games. */
export type AugmentChampionBuild = { slug: string; champion: AugmentChampionMeta; items: AugmentBuildItem[]; withAugment: boolean };

/**
 * The core builds of the champions an augment is strongest with: the headline
 * core of their games that held this augment where the provider publishes one,
 * else the champion's own headline core (the one its Plan tab opens on) across
 * all its games, tagged as such. The lead says which (`lead`), and the section
 * shows no win rate that could be read against the champion's rate with the
 * augment above it. `compact` lays each row out for the page's side column:
 * the champion and its link on one line, the items under them.
 */
export async function AugmentChampionBuilds({
  name,
  rows,
  lead,
  compact = false,
}: {
  name: string;
  rows: AugmentChampionBuild[];
  lead: "whoBuildsLead" | "whoBuildsLeadAugment" | "whoBuildsLeadMixed";
  compact?: boolean;
}) {
  if (!rows.length) return null;
  const t = await getTranslations("augments");
  const mixed = lead === "whoBuildsLeadMixed";
  return (
    <div className={compact ? "min-w-0" : "max-w-[760px]"}>
      <h3 className={`font-display font-extrabold uppercase leading-none text-[var(--color-text-primary)] ${compact ? "text-[18px]" : "text-[20px]"}`}>{t("whoBuildsTitle", { name })}</h3>
      <p className="mt-1.5 text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{t(lead, { name })}</p>
      <ul className="mt-3 flex flex-col gap-1.5">
        {rows.map((r) => (
          <li
            key={r.slug}
            className={`grid items-center gap-x-4 gap-y-2 border border-[var(--color-border-default)] bg-[var(--color-bg-card)] px-3 py-2.5 ${
              compact ? "grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-[minmax(0,9.5em)_1fr_auto] max-sm:grid-cols-[1fr_auto]"
            }`}
          >
            <Link href={`/champions/${r.slug}`} className="flex min-w-0 items-center gap-2.5 hover:text-[var(--color-neon-primary)]">
              <EntityFrame src={r.champion.icon} name={r.champion.name} grade={frameGrade(r.champion.tier)} size={32} decorative />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[15px] font-semibold text-[var(--color-text-primary)]">{r.champion.name}</span>
                {mixed && !r.withAugment && <span className="text-[11.5px] leading-tight text-[var(--color-text-muted)]">{t("whoBuildsAllGames")}</span>}
              </span>
            </Link>
            <ol className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 ${compact ? "col-span-2 row-start-2" : "max-sm:col-span-2 max-sm:row-start-2"}`}>
              {r.items.map((it, i) => {
                const body = (
                  <>
                    <EntityFrame src={it.icon} name={it.name} grade={null} size={28} decorative />
                    <span className="text-[13.5px] leading-tight text-[var(--color-text-secondary)]">{it.name}</span>
                  </>
                );
                return (
                  <li key={`${it.id}-${i}`} className="flex items-center gap-1.5">
                    {it.href ? (
                      <Link href={it.href} data-track="augment_internal_link" className="flex items-center gap-1.5 hover:underline">
                        {body}
                      </Link>
                    ) : (
                      body
                    )}
                  </li>
                );
              })}
            </ol>
            <Link
              href={`/champions/${r.slug}/plan`}
              data-track="augment_internal_link"
              className={`whitespace-nowrap font-display text-[12px] font-bold uppercase tracking-[.08em] text-[var(--color-neon-primary)] hover:underline ${
                compact ? "col-start-2 row-start-1" : "max-sm:col-start-2 max-sm:row-start-1"
              }`}
            >
              {t("whoBuildsFull")} →
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
