"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { EntityFrame } from "@/components/entities/EntityFrame";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { Delta } from "@/components/ui/broadcast";
import type { ChampionLoadout as Loadout, LoadoutRow, SpellInfo } from "@/lib/champions/champion-loadout";
import { compactCount } from "@/lib/stats/compact-count";
import { formatDecimal } from "@/lib/i18n/format-decimal";

export type LoadoutAbility = { name: string; icon: string | null };
export type LoadoutAugment = { slug: string; name: string; icon: string | null; rarity: string };

function Pct({ v }: { v: number }) {
  const locale = useLocale();
  return (
    <>
      {formatDecimal(v, 1, locale)}
      <span className="text-[0.6em] text-[var(--color-text-muted)]">%</span>
    </>
  );
}
const pct = (v: number) => <Pct v={v} />;
const k = compactCount;
const SUB = "font-display text-[11px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]";

/**
 * A champion's summoner spell pairs, skill max orders and best augment pairs
 * on the Plan tab (lib/champions/champion-loadout): best win rate first among
 * rows with enough games, the most played row marked, and every green or red
 * number against the other rows of the same list.
 */
export function ChampionLoadout({
  champion,
  loadout,
  spells,
  abilities,
  augments,
  source,
  minGames,
}: {
  champion: string;
  loadout: Loadout;
  spells: Record<string, SpellInfo>;
  abilities: Partial<Record<string, LoadoutAbility>>;
  augments: Record<string, LoadoutAugment>;
  source: string;
  minGames: number;
}) {
  const locale = useLocale();
  const t = useTranslations("loadout");
  const tb = useTranslations("bc");
  const tc = useTranslations("champion");

  const row = (r: LoadoutRow, key: string, art: React.ReactNode, label: React.ReactNode) => (
    <li
      key={key}
      className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 border-b border-[var(--color-border-row)] py-2 sm:grid-cols-[auto_minmax(0,1fr)_auto] ${
        r.games < minGames ? "opacity-50" : ""
      }`}
    >
      <span className="flex shrink-0 items-center gap-1">{art}</span>
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold leading-tight text-[var(--color-text-primary)] [overflow-wrap:anywhere]">{label}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-[12.5px] font-medium text-[var(--color-text-muted)] tabular">
          {tc("pickStagesGames", { games: k(r.games, locale) })}
          {r.mostPlayed && (
            <span className="inline-block whitespace-nowrap border border-[var(--color-border-hover)] px-1.5 py-0.5 font-display text-[10px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-secondary)]">
              {t("mostPlayed")}
            </span>
          )}
        </span>
      </span>
      <span className="col-span-2 flex shrink-0 items-baseline justify-end gap-x-2 tabular sm:col-span-1">
        <span className="font-display text-[17px] font-bold leading-none text-[var(--color-text-primary)]">{pct(r.wr)}</span>
        <Delta value={r.vs} className="text-[12px]" title={t("vsGroup")} />
        <span className="w-[52px] text-right text-[12.5px] font-medium leading-none text-[var(--color-text-secondary)]">
          {tb("pr")} {formatDecimal(r.share, r.share < 10 ? 1 : 0, locale)}%
        </span>
      </span>
    </li>
  );

  const block = (id: string, title: string, items: React.ReactNode[]) =>
    items.length > 0 && (
      <div className="min-w-0">
        <div className="flex items-baseline justify-between gap-3 border-b-2 border-[var(--color-border-hover)] pb-2">
          <h3 id={id} className={SUB}>
            {title}
          </h3>
          <span className={SUB}>{t("headPr")}</span>
        </div>
        <ul aria-labelledby={id}>{items}</ul>
      </div>
    );

  const spellName = (id: string) => spells[id]?.name ?? `#${id}`;
  const spellRows = loadout.summoners.map((r) =>
    row(
      r,
      r.spells.join("-"),
      r.spells.map((id) => <EntityFrame key={id} src={spells[id]?.icon} name={spellName(id)} grade={null} size={30} decorative />),
      r.spells.map(spellName).join(" + "),
    ),
  );
  const skillRows = loadout.skills.map((r) =>
    row(
      r,
      r.order.join(""),
      r.order.map((key, i) => (
        <span key={key} className="flex items-center gap-1">
          {i > 0 && (
            <span aria-hidden="true" className="text-[var(--color-text-muted)]">
              ›
            </span>
          )}
          <span className="relative">
            <EntityFrame src={abilities[key]?.icon} name={abilities[key]?.name ?? key} grade={null} size={28} decorative />
            <span className="absolute -bottom-1 -right-1 bg-[var(--color-bg-primary)] px-0.5 font-display text-[10px] font-bold leading-none text-[var(--color-text-primary)]">
              {key}
            </span>
          </span>
        </span>
      )),
      r.order.map((key) => (abilities[key]?.name ? `${key} ${abilities[key]?.name}` : key)).join(" › "),
    ),
  );
  const pairRows = loadout.augmentPairs.flatMap((r) => {
    const [a, b] = r.augments.map((id) => augments[id]);
    if (!a || !b) return [];
    return [
      row(
        r,
        r.augments.join("-"),
        [a, b].map((x) => <AugmentIcon key={x.slug} src={x.icon} name={x.name} rarity={x.rarity} label={tb(`rarity.${x.rarity}`)} size={30} />),
        [a, b].map((x, i) => (
          <span key={x.slug}>
            {i > 0 && " + "}
            <Link href={`/augments/${x.slug}`} className="hover:underline">
              {x.name}
            </Link>
          </span>
        )),
      ),
    ];
  });
  if (!spellRows.length && !skillRows.length && !pairRows.length) return null;

  return (
    // Game counts here are the provider's own (rendered-HTML lint exception).
    <section data-provider-counts="" className="mt-12 border-t border-[var(--color-border-row)] pt-8" aria-labelledby="loadout-title">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 id="loadout-title" className="bc-h2 text-[clamp(24px,3vw,32px)]">
          {t("title", { champion })}
        </h2>
        <span className="font-display text-xs font-semibold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
          {t("meta", { champion, source })}
        </span>
      </div>
      <div className="grid items-start gap-x-8 gap-y-8 md:grid-cols-2">
        {block("loadout-spells", t("spells"), spellRows)}
        {block("loadout-skills", t("skills"), skillRows)}
      </div>
      {pairRows.length > 0 && <div className="mt-8">{block("loadout-pairs", t("pairs"), pairRows)}</div>}
      <p className="mt-[18px] max-w-[760px] text-[13.5px] font-medium leading-[1.55] text-[var(--color-text-muted)]">
        {t("footnote", { champion, source, min: minGames })}
      </p>
    </section>
  );
}
