"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Delta } from "@/components/ui/broadcast";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { augmentHeadlineCore, fitsForAugments, type BuildItemInfo, type BuildRow, type ChampionBuilds } from "@/lib/champions/champion-builds";
import type { Rarity } from "@/lib/score/engine";
import { BuildItemIcon, BuildItemLink, familyChip, itemName, MostBuiltTag, pct, SUB } from "@/components/champion-plans/build-parts";
import { formatDecimal } from "@/lib/i18n/format-decimal";

/** Cores listed per family; the most played core is added after them when it is not among them. */
const CORES = 3;
/** Items listed per augment taken. */
const FITS = 3;

export type HeldAugment = { id: string; name: string; icon: string | null; rarity: Rarity };

/**
 * The Pick screen's item panel: the champion's ARAMKit builds as the Plan tab
 * ranks them (lib/champions/champion-builds), cut to what helps between
 * fights. Pick a build family, then a core (best win rate first among cores
 * with enough games, the most played one marked); the chosen core shows its
 * most common buy order, its best boots and its best starters. The full table
 * lives on the Plan tab. Above them, once the player says which augments they
 * took, the items this champion's players did best with while holding each one.
 */
export function PickItemBuild({
  slug,
  builds,
  items,
  source,
  minGames,
  held = [],
  onClearHeld = null,
}: {
  slug: string;
  builds: ChampionBuilds;
  items: Record<string, BuildItemInfo>;
  source: string;
  minGames: number;
  /** The augments taken this game, in order. */
  held?: HeldAugment[];
  /** Forgets the augments taken; null when another section offers it. */
  onClearHeld?: (() => void) | null;
}) {
  const locale = useLocale();
  const t = useTranslations("itemBuild");
  const tp = useTranslations("pick");
  const tb = useTranslations("bc");
  const [fi, setFi] = useState(0);
  const [ci, setCi] = useState(0);
  // PickScreen renders this twice (one per layout), so the heading id must be unique
  const headingId = useId();
  const family = builds.families[fi] ?? null;
  const shown = family ? family.cores.slice(0, CORES) : [];
  const most = family?.cores.find((c) => c.mostBuilt);
  if (most && !shown.includes(most)) shown.push(most);
  const core = shown[ci] ?? shown[0] ?? null;
  const route = core?.routes[0] ?? null;
  const hasFits = Object.keys(builds.fits).length > 0 || Object.keys(builds.byAugment).length > 0;
  const fitRows = fitsForAugments(builds, held.map((a) => a.id), minGames, FITS);
  // per augment taken: the core most played in games that held it, then the items that fit it
  const fits = held.flatMap((a) => {
    const augmentCore = augmentHeadlineCore(builds, a.id, minGames);
    const rows = fitRows.find((f) => f.augment === a.id)?.rows ?? [];
    return augmentCore || rows.length ? [{ augment: a.id, augmentCore, rows }] : [];
  });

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
        {tb("pr")} {formatDecimal(r.share, 1, locale)}%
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
      aria-labelledby={headingId}
      className="border border-[var(--color-border-default)] bg-[var(--color-bg-card)] p-4"
    >
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id={headingId} className="bc-label">
          {tp("items")}
        </h2>
        <span className={SUB}>{source}</span>
      </div>

      {hasFits && (
        <div className="mb-4 border-b-2 border-[var(--color-border-hover)] pb-3">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <span className={SUB}>{t("fitsTitle")}</span>
            {onClearHeld && held.length > 0 && (
              <button type="button" onClick={onClearHeld} className="min-h-11 px-1 text-[12px] font-semibold text-[var(--color-text-muted)] underline">
                {tp("clear")}
              </button>
            )}
          </div>
          {held.length === 0 ? (
            <p className="text-[13px] font-medium leading-snug text-[var(--color-text-secondary)]">{t("fitsHint")}</p>
          ) : fits.length === 0 ? (
            <p className="text-[13px] font-medium leading-snug text-[var(--color-text-secondary)]">{t("fitsNone", { min: minGames })}</p>
          ) : (
            fits.map(({ augment, augmentCore, rows }) => {
              const a = held.find((h) => h.id === augment)!;
              return (
                <div key={augment} className="mt-2">
                  <div className="mb-1 flex items-center gap-2">
                    <span aria-hidden="true" className="shrink-0">
                      <AugmentIcon src={a.icon} name="" rarity={a.rarity} label="" size={22} />
                    </span>
                    <span className="truncate text-[13px] font-bold text-[var(--color-text-primary)]">{a.name}</span>
                  </div>
                  {augmentCore && (
                    <div className="border-b border-[var(--color-border-row)] py-1.5">
                      <div className={`${SUB} mb-1`}>{t("augmentCore")}</div>
                      <div className="flex items-center gap-x-2">
                        <span className="flex shrink-0 gap-1">
                          {(augmentCore.routes[0]?.order ?? augmentCore.items).map((id, i) => (
                            <BuildItemIcon key={`${id}-${i}`} id={id} items={items} name={name(id)} size={24} />
                          ))}
                        </span>
                        <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-[var(--color-text-secondary)]">
                          {(augmentCore.routes[0]?.order ?? augmentCore.items).map((id, i) => (
                            <span key={`${id}-${i}`}>
                              {i > 0 && " → "}
                              <BuildItemLink id={id} items={items}>
                                {name(id)}
                              </BuildItemLink>
                            </span>
                          ))}
                        </span>
                        <span className="font-display text-[15px] font-bold leading-none tabular text-[var(--color-text-primary)]">{pct(augmentCore.wr)}</span>
                      </div>
                      {augmentCore.routes[0]?.boots[0] && (
                        <div className="mt-1 text-[12px] font-medium text-[var(--color-text-muted)]">
                          {t("augmentCoreBoots", { boots: name(augmentCore.routes[0].boots[0].item) })}
                        </div>
                      )}
                    </div>
                  )}
                  {rows.map((r) => (
                    <div key={r.item} className="flex items-center gap-x-2 border-b border-[var(--color-border-row)] py-1.5">
                      <BuildItemIcon id={r.item} items={items} name={name(r.item)} size={24} />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--color-text-secondary)]">
                        <BuildItemLink id={r.item} items={items}>
                          {name(r.item)}
                        </BuildItemLink>
                      </span>
                      <span className="flex shrink-0 items-baseline gap-x-1.5 tabular">
                        <span className="font-display text-[15px] font-bold leading-none text-[var(--color-text-primary)]">{pct(r.wr)}</span>
                        <Delta value={r.lift} className="text-[11px]" title={t("fitsLift")} />
                      </span>
                    </div>
                  ))}
                </div>
              );
            })
          )}
        </div>
      )}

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
              {familyName(f.key)} <span className="ml-0.5 font-semibold text-[var(--color-text-muted)]">{formatDecimal(f.share, f.share < 1 ? 1 : 0, locale)}%</span>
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
