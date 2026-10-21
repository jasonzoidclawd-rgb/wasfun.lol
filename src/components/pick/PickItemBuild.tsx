"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Delta } from "@/components/ui/broadcast";
import type { BuildItemInfo, BuildRow, ChampionBuilds } from "@/lib/champions/champion-builds";
import { BuildItemIcon, BuildItemLink, familyChip, itemName, MostBuiltTag, pct, SUB } from "@/components/champion-plans/build-parts";

/** Cores listed per family; the most played core is added after them when it is not among them. */
const CORES = 3;

/**
 * The Pick screen's item panel: the champion's ARAMKit builds as the Plan tab
 * ranks them (lib/champions/champion-builds), cut to what helps between
 * fights. Pick a build family, then a core (best win rate first among cores
 * with enough games, the most played one marked); the chosen core shows its
 * most common buy order, its best boots and its best starters. The full table
 * lives on the Plan tab.
 */
export function PickItemBuild({
  slug,
  builds,
  items,
  source,
  minGames,
}: {
  slug: string;
  builds: ChampionBuilds;
  items: Record<string, BuildItemInfo>;
  source: string;
  minGames: number;
}) {
  const t = useTranslations("itemBuild");
  const tp = useTranslations("pick");
  const tb = useTranslations("bc");
  const [fi, setFi] = useState(0);
  const [ci, setCi] = useState(0);
  const family = builds.families[fi] ?? null;
  const shown = family ? family.cores.slice(0, CORES) : [];
  const most = family?.cores.find((c) => c.mostBuilt);
  if (most && !shown.includes(most)) shown.push(most);
  const core = shown[ci] ?? shown[0] ?? null;
  const route = core?.routes[0] ?? null;

  const name = (id: string) => itemName(items, id, t("noBoots"));
  const familyName = (key: string) => (t.has(`family.${key}`) ? t(`family.${key}`) : key);
  const dim = (r: BuildRow) => (r.games < minGames ? "opacity-50" : "");
  const stat = (r: BuildRow, vsTitle: string) => (
    <span className="flex shrink-0 flex-col items-end gap-1 tabular">
      <span className="flex items-baseline gap-x-1.5">
        <span className="font-display text-[17px] font-bold leading-none text-[var(--color-text-primary)]">{pct(r.wr)}</span>
        <Delta value={r.vs} className="text-[12px]" title={vsTitle} />
      </span>
      <span className="font-display text-[12px] font-semibold leading-none text-[var(--color-text-muted)]">
        {tb("pr")} {r.share.toFixed(1)}%
      </span>
    </span>
  );
  const mini = (label: string, rows: (BuildRow & { ids: string[] })[]) =>
    rows.length > 0 && (
      <div className="mt-3">
        <div className={`${SUB} mb-1`}>{label}</div>
        {rows.map((r) => (
          <div key={r.ids.join("-")} className={`flex items-center gap-x-2 border-b border-[var(--color-border-row)] py-1.5 ${dim(r)}`}>
            <span className="flex shrink-0 gap-1">
              {r.ids.map((id, i) => (
                <BuildItemIcon key={`${id}-${i}`} id={id} items={items} name={name(id)} size={24} />
              ))}
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--color-text-secondary)]">
              {r.ids.map((id, i) => (
                <span key={`${id}-${i}`}>
                  {i > 0 && " + "}
                  <BuildItemLink id={id} items={items}>
                    {name(id)}
                  </BuildItemLink>
                </span>
              ))}
            </span>
            <span className="flex shrink-0 items-baseline gap-x-1.5 tabular">
              <span className="font-display text-[15px] font-bold leading-none text-[var(--color-text-primary)]">{pct(r.wr)}</span>
              <Delta value={r.vs} className="text-[11px]" title={t("vsGroup")} />
            </span>
          </div>
        ))}
      </div>
    );

  return (
    // Game counts are not shown here; the rates are the provider's own (rendered-HTML lint exception).
    <section
      data-provider-counts=""
      aria-labelledby="pick-items"
      className="border border-[var(--color-border-default)] bg-[var(--color-bg-card)] p-4"
    >
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="pick-items" className="bc-label">
          {tp("items")}
        </h2>
        <span className={SUB}>{source}</span>
      </div>

      {builds.families.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label={t("familiesLabel")}>
          {builds.families.map((f, i) => (
            <button
              key={f.key}
              type="button"
              className={familyChip(i === fi, true)}
              aria-pressed={i === fi}
              onClick={() => {
                setFi(i);
                setCi(0);
              }}
            >
              {familyName(f.key)} <span className="ml-0.5 font-semibold text-[var(--color-text-muted)]">{f.share.toFixed(f.share < 1 ? 1 : 0)}%</span>
            </button>
          ))}
        </div>
      )}

      {shown.length > 0 && (
        <>
          <div className="flex items-baseline justify-between border-b-2 border-[var(--color-border-hover)] pb-1.5">
            <span className={SUB}>{t("cores")}</span>
            <span className={SUB}>{t("route")}</span>
          </div>
          {shown.map((c, i) => {
            const order = c.routes[0]?.order ?? c.items;
            return (
              <button
                key={c.items.join("-")}
                type="button"
                aria-pressed={i === ci}
                onClick={() => setCi(i)}
                className={`flex min-h-11 w-full items-center gap-x-3 border-b border-[var(--color-border-row)] px-1 py-2 text-left hover:bg-[var(--color-bg-elevated)] ${
                  i === ci ? "bg-[var(--color-bg-elevated)] shadow-[inset_2px_0_0_var(--color-neon-primary)]" : ""
                } ${dim(c)}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1" aria-hidden="true">
                    {order.map((id, j) => (
                      <span key={`${id}-${j}`} className="flex items-center gap-1">
                        {j > 0 && <span className="text-[var(--color-text-muted)]">›</span>}
                        <BuildItemIcon id={id} items={items} name={name(id)} size={30} />
                      </span>
                    ))}
                  </span>
                  <span className="mt-1 block truncate text-[13px] font-semibold text-[var(--color-text-primary)]">{order.map(name).join(" › ")}</span>
                  {c.mostBuilt && (
                    <span className="mt-1 block">
                      <MostBuiltTag>{t("mostBuilt")}</MostBuiltTag>
                    </span>
                  )}
                </span>
                {stat(c, t("vsFamily"))}
              </button>
            );
          })}
        </>
      )}

      {route && (
        <>
          {mini(t("boots"), route.boots.slice(0, 3).map((b) => ({ ...b, ids: [b.item] })))}
          {mini(t("starters"), route.starters.slice(0, 2).map((s) => ({ ...s, ids: s.items })))}
        </>
      )}

      <p className="mt-3 text-[12px] font-medium leading-snug text-[var(--color-text-muted)]">
        {t("pickFoot", { min: minGames })}{" "}
        <Link href={`/champions/${slug}/plan#item-build-title`} className="font-semibold text-[var(--color-neon-primary)] hover:underline">
          {t("allBuilds")}
        </Link>
      </p>
    </section>
  );
}
