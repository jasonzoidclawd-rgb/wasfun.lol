"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Delta } from "@/components/ui/broadcast";
import type { BuildItemInfo, BuildRow, ChampionBuilds } from "@/lib/champions/champion-builds";
import { BuildItemIcon, BuildItemLink, familyChip, itemName, k, MostBuiltTag, pct, SUB } from "./build-parts";
import { formatDecimal } from "@/lib/i18n/format-decimal";

/**
 * A champion's item builds on the Plan tab (lib/champions/champion-builds):
 * pick a build family, then a core (best win rate first among cores with
 * enough games; the most played one is marked); the core's most common buy
 * order shows with its starters, boots and later items. Items by slot 1-6 sit below.
 * Every green or red number compares a row with the rows listed beside it.
 */
export function ChampionBuildOrder({
  champion,
  builds,
  items,
  source,
  minGames,
}: {
  champion: string;
  builds: ChampionBuilds;
  items: Record<string, BuildItemInfo>;
  source: string;
  minGames: number;
}) {
  const locale = useLocale();
  const t = useTranslations("itemBuild");
  const tb = useTranslations("bc");
  const tc = useTranslations("champion");
  const [fi, setFi] = useState(0);
  const [ci, setCi] = useState(0);
  const family = builds.families[fi] ?? null;
  const core = family?.cores[ci] ?? family?.cores[0] ?? null;
  const route = core?.routes[0] ?? null;

  const name = (id: string) => itemName(items, id, t("noBoots"));
  const familyName = (key: string) => (t.has(`family.${key}`) ? t(`family.${key}`) : key);
  const icon = (id: string, size: number) => <BuildItemIcon id={id} items={items} name={name(id)} size={size} />;
  const itemLink = (id: string, children: React.ReactNode, className = "") => (
    <BuildItemLink id={id} items={items} className={className}>
      {children}
    </BuildItemLink>
  );
  const dim = (r: BuildRow) => (r.games < minGames ? "opacity-50" : "");
  const stat = (r: BuildRow, vsTitle: string) => (
    <span className="flex shrink-0 items-baseline justify-end gap-x-2 tabular">
      <span className="font-display text-[17px] font-bold leading-none text-[var(--color-text-primary)]">{pct(r.wr)}</span>
      <Delta value={r.vs} className="text-[12px]" title={vsTitle} />
      <span className="w-[46px] text-right font-display text-[13px] font-semibold leading-none text-[var(--color-text-secondary)]">{pct(r.share)}</span>
    </span>
  );

  // Starters, boots or later items under the chosen buy order.
  const mini = (label: string, rows: (BuildRow & { ids: string[] })[]) =>
    rows.length > 0 && (
      <div className="mt-4">
        <div className={`${SUB} mb-1.5`}>{label}</div>
        {rows.map((r) => (
          <div key={r.ids.join("-")} className={`flex items-center gap-x-2.5 border-b border-[var(--color-border-row)] py-1.5 ${dim(r)}`}>
            <span className="flex shrink-0 gap-1">{r.ids.map((id, i) => <span key={`${id}-${i}`}>{icon(id, 26)}</span>)}</span>
            <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-[var(--color-text-secondary)]">
              {r.ids.map((id, i) => (
                <span key={`${id}-${i}`}>
                  {i > 0 && " + "}
                  {itemLink(id, name(id))}
                </span>
              ))}
            </span>
            {stat(r, t("vsGroup"))}
          </div>
        ))}
      </div>
    );

  return (
    // Game counts here are the provider's own (rendered-HTML lint exception).
    <section data-provider-counts="" className="mt-12 border-t border-[var(--color-border-row)] pt-8" aria-labelledby="item-build-title">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 id="item-build-title" className="bc-h2 text-[clamp(24px,3vw,32px)]">
          {t("title", { champion })}
        </h2>
        <span className="font-display text-xs font-semibold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
          {builds.games != null ? t("meta", { games: k(builds.games, locale), source }) : source}
        </span>
      </div>

      {builds.families.length > 0 && (
        <>
          <div className="mb-5 flex flex-wrap gap-1.5" role="group" aria-label={t("familiesLabel")}>
            {builds.families.map((f, i) => (
              <button
                key={f.key}
                type="button"
                className={familyChip(i === fi)}
                aria-pressed={i === fi}
                onClick={() => {
                  setFi(i);
                  setCi(0);
                }}
              >
                {familyName(f.key)} <span className="ml-1 font-semibold text-[var(--color-text-muted)]">{formatDecimal(f.share, f.share < 1 ? 1 : 0, locale)}%</span>
              </button>
            ))}
          </div>

          {family && core && (
            <div className="grid items-start gap-x-8 gap-y-6 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              <div className="min-w-0">
                <div className="flex items-baseline justify-between border-b-2 border-[var(--color-border-hover)] pb-2">
                  <span className={SUB}>{t("cores")}</span>
                  <span className={SUB}>{t("coresHead")}</span>
                </div>
                {family.cores.map((c, i) => (
                  <button
                    key={c.items.join("-")}
                    type="button"
                    aria-pressed={i === ci}
                    onClick={() => setCi(i)}
                    className={`grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 border-b border-[var(--color-border-row)] px-1 py-2.5 text-left hover:bg-[var(--color-bg-card)] sm:grid-cols-[auto_minmax(0,1fr)_auto] ${
                      i === ci ? "bg-[var(--color-bg-card)] shadow-[inset_2px_0_0_var(--color-neon-primary)]" : ""
                    } ${dim(c)}`}
                  >
                    <span className="flex gap-1">{c.items.map((id) => <span key={id}>{icon(id, 32)}</span>)}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold text-[var(--color-text-primary)]">{c.items.map(name).join(" · ")}</span>
                      <span className="flex flex-wrap items-center gap-x-2 text-[12.5px] font-medium text-[var(--color-text-muted)] tabular">
                        {tc("pickStagesGames", { games: k(c.games, locale) })}
                        {c.mostBuilt && <MostBuiltTag>{t("mostBuilt")}</MostBuiltTag>}
                      </span>
                    </span>
                    <span className="col-span-2 sm:col-span-1">{stat(c, t("vsFamily"))}</span>
                  </button>
                ))}
              </div>

              {route && (
                <div className="min-w-0 border border-[var(--color-border-row)] bg-[var(--color-bg-card)] p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className={SUB}>{t("route")}</span>
                    <span className="text-[12.5px] font-medium text-[var(--color-text-muted)] tabular">{tc("pickStagesGames", { games: k(route.games, locale) })}</span>
                  </div>
                  <ol className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-2">
                    {route.order.map((id, i) => (
                      <li key={`${id}-${i}`} className="flex items-center gap-x-2">
                        {i > 0 && (
                          <span aria-hidden="true" className="text-[var(--color-text-muted)]">
                            ›
                          </span>
                        )}
                        {itemLink(
                          id,
                          <span className="flex items-center gap-x-1.5">
                            {icon(id, 36)}
                            <span className="max-w-[9em] text-[13px] font-semibold leading-tight text-[var(--color-text-primary)]">{name(id)}</span>
                          </span>,
                        )}
                      </li>
                    ))}
                  </ol>
                  <div className="mt-3 flex flex-wrap items-baseline gap-x-3 tabular">
                    <span className={SUB}>{tb("wr")}</span>
                    <span className="font-display text-[22px] font-extrabold leading-none text-[var(--color-text-primary)]">{pct(route.wr)}</span>
                    <Delta value={route.vs} className="text-[13px]" title={t("vsCore")} />
                    <span className="text-[13px] font-medium text-[var(--color-text-secondary)]">{t("routeShare", { share: formatDecimal(route.share, 0, locale) })}</span>
                  </div>
                  {mini(t("starters"), route.starters.map((s) => ({ ...s, ids: s.items })))}
                  {mini(t("boots"), route.boots.map((b) => ({ ...b, ids: [b.item] })))}
                  {mini(t("later"), route.later.map((l) => ({ ...l, ids: [l.item] })))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {builds.slots.length > 0 && (
        <div className="mt-8">
          <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className={SUB}>{t("slots")}</span>
            <span className={SUB}>{t("slotsHead")}</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {builds.slots.map(({ slot, rows }) => {
              const [top, ...rest] = rows;
              return (
                <div key={slot} className="flex min-w-0 flex-col gap-2 border border-[var(--color-border-row)] bg-[var(--color-bg-card)] p-2.5">
                  <span className={SUB}>{t("slot", { n: slot })}</span>
                  <div className={`flex items-center gap-2 ${dim(top)}`}>
                    {icon(top.item, 36)}
                    {itemLink(top.item, name(top.item), "min-w-0 text-[13.5px] font-semibold leading-tight text-[var(--color-text-primary)] [overflow-wrap:anywhere]")}
                  </div>
                  <div className={`flex flex-wrap items-baseline gap-x-2 tabular ${dim(top)}`}>
                    <span className="font-display text-[17px] font-bold leading-none text-[var(--color-text-primary)]">{pct(top.wr)}</span>
                    <Delta value={top.vs} className="text-[12px]" title={t("vsSlot")} />
                    <span className="text-[12px] font-medium text-[var(--color-text-muted)]">
                      {tb("pr")} {formatDecimal(top.share, 1, locale)}%
                    </span>
                  </div>
                  {rest.slice(0, 2).map((r) => (
                    <div key={r.item} className={`flex items-center justify-between gap-1.5 border-t border-dashed border-[var(--color-border-row)] pt-1.5 text-[12.5px] ${dim(r)}`}>
                      {itemLink(r.item, name(r.item), "min-w-0 truncate text-[var(--color-text-secondary)]")}
                      <span className="flex shrink-0 items-baseline gap-x-1 tabular">
                        <span className="font-semibold text-[var(--color-text-primary)]">{formatDecimal(r.wr, 1, locale)}%</span>
                        <Delta value={r.vs} className="text-[11px]" title={t("vsSlot")} />
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="mt-[18px] max-w-[760px] text-[13.5px] font-medium leading-[1.55] text-[var(--color-text-muted)]">
        {t("footnote", { champion, source, min: minGames })}
      </p>
    </section>
  );
}
