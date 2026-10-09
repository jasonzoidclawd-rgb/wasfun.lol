import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Delta, TierLabel, TierMini } from "@/components/ui/broadcast";
import { PodiumCard } from "@/components/champions/PodiumCard";
import { TierListFilter } from "@/components/champions/TierListFilter";

export type TierRow = {
  slug: string;
  /** localized display name */
  name: string;
  /** English name, so filtering by it works in every locale */
  en: string;
  icon: string;
  tier: string;
  rank: number;
  winRate: number | null;
  tags: string[];
  delta: number | null;
};

const TIERS = ["S+", "S", "A", "B", "C"] as const;
const TIER_KEY: Record<string, string> = { "S+": "god", S: "strong", A: "good", B: "average", C: "weak" };
const ROLES = ["all", "fighter", "mage", "marksman", "tank", "support", "assassin"] as const;

/**
 * Champion tiers (Broadcast): role tabs and a name filter, S+ as podium
 * cards, an ad between tiers, then each tier as two-column standings rows.
 *
 * A server component: every row renders here, and TierListFilter (the client
 * island) only shows or hides them by the roles and names each row carries as
 * data attributes. Handing the rows to a client component would serialize the
 * whole table (tier, rank, win rate per champion) into the page payload.
 */
export async function BroadcastTierList({
  rows,
  fromPatch,
  header,
  ad,
}: {
  rows: TierRow[];
  header: React.ReactNode;
  fromPatch: string | null;
  ad?: React.ReactNode;
}) {
  const t = await getTranslations("tierList");
  const tb = await getTranslations("bc");
  const deltaTitle = fromPatch ? tb("sincePatch", { patch: fromPatch }) : undefined;

  const list = [...rows].sort((a, b) => a.rank - b.rank);
  const groups = TIERS.map((tier) => ({ tier, rows: list.filter((c) => (TIERS.includes(c.tier as never) ? c.tier : "C") === tier) })).filter(
    (g) => g.rows.length,
  );
  // What the filter matches: the row's roles, and its localized and English names.
  const filterAttrs = (c: TierRow) => ({
    "data-filter-row": "",
    "data-roles": c.tags.join(" "),
    "data-names": `${c.name} ${c.en}`.toLowerCase(),
  });

  const roles = (tags: string[]) => tags.map((r) => ((ROLES as readonly string[]).includes(r) ? t(`filters.${r}`) : r)).join(" · ");
  const top = groups.find((g) => g.tier === "S+");
  const rest = groups.filter((g) => g.tier !== "S+");

  return (
    <TierListFilter header={header}>
      <p data-filter-empty hidden={groups.length > 0} className="py-10 text-base text-[var(--color-text-muted)]">
        {tb("noMatch")}
      </p>

      {top && (
        <section data-filter-group className="pt-[30px]">
          <div className="mb-4 flex items-center gap-3">
            <TierLabel tier="S+">{t("tiers.god")}</TierLabel>
            <span data-filter-count className="font-display text-sm font-semibold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
              {tb("championsCount", { count: top.rows.length })}
            </span>
          </div>
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(164px,1fr))]">
            {top.rows.map((c) => (
              // display: contents keeps the card the grid item; [hidden] still removes it.
              <div key={c.slug} className="contents" {...filterAttrs(c)}>
                <PodiumCard c={{ ...c, roles: roles(c.tags) }} openPlan={tb("openPlan")} deltaTitle={deltaTitle} />
              </div>
            ))}
          </div>
        </section>
      )}

      {ad && <div className="mx-auto max-w-[970px] pt-9">{ad}</div>}

      {rest.map((g) => (
        <section key={g.tier} data-filter-group className="pt-10">
          <div className="mb-2 flex items-center gap-3">
            <TierLabel tier={g.tier}>{t(`tiers.${TIER_KEY[g.tier]}`)}</TierLabel>
            <span data-filter-count className="font-display text-sm font-semibold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
              {tb("championsCount", { count: g.rows.length })}
            </span>
          </div>
          <div className="grid gap-x-10 [grid-template-columns:repeat(auto-fill,minmax(min(440px,100%),1fr))]">
            {g.rows.map((c) => (
              <div key={c.slug} {...filterAttrs(c)} className="bc-row bc-row-hover relative grid min-h-[58px] grid-cols-[36px_36px_minmax(0,1fr)_auto_auto_auto] items-center gap-x-3">
                <span className="text-right font-display text-lg font-bold leading-none text-[var(--color-text-muted)]">{c.rank}</span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.icon} alt="" width={36} height={36} loading="lazy" className="h-9 w-9 bg-[#1f1b2a]" />
                <Link href={`/champions/${c.slug}`} className="min-w-0 after:absolute after:inset-0">
                  <span className="bc-name block truncate">{c.name}</span>
                  <span className="mt-[3px] block text-[12.5px] font-medium leading-[1.2] text-[var(--color-text-muted)]">{roles(c.tags)}</span>
                </Link>
                <span className="flex flex-col items-end gap-1">
                  {c.winRate != null && (
                    <span className="font-display text-[22px] font-bold leading-none text-[var(--color-text-primary)] tabular">
                      {c.winRate.toFixed(1)}
                      <span className="text-[13px] text-[var(--color-text-muted)]">%</span>
                    </span>
                  )}
                  <Delta value={c.delta} className="text-[13px]" title={deltaTitle} />
                </span>
                <TierMini tier={c.tier} />
                <Link
                  href={`/champions/${c.slug}/plan`}
                  className="relative z-[1] flex h-8 items-center border border-[var(--color-border-hover)] px-2.5 font-display text-[13px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-neon-primary)] hover:border-[var(--color-neon-primary)] hover:text-white"
                >
                  {tb("plan")}
                </Link>
              </div>
            ))}
          </div>
        </section>
      ))}
      <div className="h-[72px]" />
    </TierListFilter>
  );
}
