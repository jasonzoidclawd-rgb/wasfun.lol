"use client";

import { useEntityAliases } from "@/lib/aliases/use-aliases";
import { searchMatches } from "@/lib/aliases/entity-aliases";
import { Fragment, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Delta, TierLabel, TierMini } from "@/components/ui/broadcast";
import { PodiumCard } from "@/components/champions/PodiumCard";
import { EntityFrame, frameGrade } from "@/components/entities/EntityFrame";
import { formatDecimal } from "@/lib/i18n/format-decimal";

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
 * cards, an ad between tiers, then each tier as standings rows that read down
 * the left column first, then the right (rank order, not a zig-zag).
 */
export function BroadcastTierList({
  rows,
  fromPatch,
  header,
  ad,
  midAd,
}: {
  rows: TierRow[];
  header: React.ReactNode;
  fromPatch: string | null;
  ad?: React.ReactNode;
  /** a second break, between the long tiers of the unfiltered list */
  midAd?: React.ReactNode;
}) {
  const locale = useLocale();
  const t = useTranslations("tierList");
  const tb = useTranslations("bc");
  const [role, setRole] = useState<(typeof ROLES)[number]>("all");
  const [q, setQ] = useState("");
  const aliases = useEntityAliases(q.trim() !== "");
  const deltaTitle = fromPatch ? tb("sincePatch", { patch: fromPatch }) : undefined;

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = rows
      .filter((c) => (role === "all" || c.tags.includes(role)) && (!s || searchMatches(s, [c.name, c.en], aliases.champions[c.slug])))
      .sort((a, b) => a.rank - b.rank);
    return TIERS.map((tier) => ({ tier, rows: list.filter((c) => (TIERS.includes(c.tier as never) ? c.tier : "C") === tier) })).filter(
      (g) => g.rows.length,
    );
  }, [rows, role, q, aliases.champions]);

  const roles = (tags: string[]) => tags.map((r) => ((ROLES as readonly string[]).includes(r) ? t(`filters.${r}`) : r)).join(" · ");
  const top = groups.find((g) => g.tier === "S+");
  const rest = groups.filter((g) => g.tier !== "S+");

  return (
    <>
      <div className="pb-8 pt-[clamp(32px,5vw,52px)]">{header}</div>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-8 md:border-b md:border-[var(--color-border-default)]">
        <div className="bc-tabs bc-tabs-scroll" role="group" aria-label={t("filters.all")}>
          {ROLES.map((r) => (
            <button key={r} type="button" aria-pressed={role === r} onClick={() => setRole(r)} className="bc-tab">
              {t(`filters.${r}`)}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={tb("filterName")}
          aria-label={tb("filterName")}
          className="bc-input w-full shrink-0 order-first md:order-last md:w-[260px]"
        />
      </div>

      {groups.length === 0 && <p className="py-10 text-base text-[var(--color-text-muted)]">{tb("noMatch")}</p>}

      {top && (
        <section className="pt-[30px]">
          <div className="mb-4 flex items-center gap-3">
            <TierLabel tier="S+">{t("tiers.god")}</TierLabel>
            <span className="font-display text-sm font-semibold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
              {tb("championsCount", { count: top.rows.length })}
            </span>
          </div>
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(164px,1fr))]">
            {top.rows.map((c) => (
              <PodiumCard key={c.slug} c={{ ...c, roles: roles(c.tags) }} openPlan={tb("openPlan")} wrLabel={tb("wr")} deltaTitle={deltaTitle} gradeLabel={tb("tierGrade", { grade: "S+" })} />
            ))}
          </div>
        </section>
      )}

      {ad && <div className="mx-auto max-w-[970px] pt-9">{ad}</div>}

      {rest.map((g, i) => (
        <Fragment key={g.tier}>
        {/* only in the full list: a filtered one is too short for a second break */}
        {i === 2 && role === "all" && !q.trim() && midAd}
        <section className="pt-10">
          <div className="mb-2 flex items-center gap-3">
            <TierLabel tier={g.tier}>{t(`tiers.${TIER_KEY[g.tier]}`)}</TierLabel>
            <span className="font-display text-sm font-semibold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
              {tb("championsCount", { count: g.rows.length })}
            </span>
          </div>
          <div className="[column-gap:40px] [column-width:440px]">
            {g.rows.map((c) => (
              <div key={c.slug} className="bc-row bc-row-hover relative grid min-h-[58px] break-inside-avoid grid-cols-[36px_36px_minmax(0,1fr)_auto_auto_auto] items-center gap-x-3">
                <span className="text-right font-display text-lg font-bold leading-none text-[var(--color-text-muted)]">{c.rank}</span>
                <EntityFrame src={c.icon} name={c.name} grade={frameGrade(c.tier)} size={36} decorative />
                <Link href={`/champions/${c.slug}`} className="min-w-0 after:absolute after:inset-0">
                  <span className="bc-name block truncate">{c.name}</span>
                  <span className="mt-[3px] block text-[12.5px] font-medium leading-[1.2] text-[var(--color-text-muted)]">{roles(c.tags)}</span>
                </Link>
                <span className="flex flex-col items-end gap-1">
                  {c.winRate != null && (
                    <span className="font-display text-[22px] font-bold leading-none text-[var(--color-text-primary)] tabular">
                      {formatDecimal(c.winRate, 1, locale)}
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
        </Fragment>
      ))}
      <div className="h-[72px]" />
    </>
  );
}
