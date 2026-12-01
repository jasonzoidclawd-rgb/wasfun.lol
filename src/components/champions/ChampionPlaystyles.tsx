import { Link } from "@/i18n/navigation";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { EntityFrame } from "@/components/entities/EntityFrame";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import type { PlaystyleView } from "@/lib/champions/playstyles";

export type PlaystyleAugmentInfo = { name: string; icon?: string | null; rarity: string };

/**
 * A champion's playstyles ("打法流派"): the builds players of this champion
 * actually end with, counted from our own collected matches, with the
 * augments that turn up with each and the points Riot's own text supports.
 * Counts and shares only, never a win rate. The augment lists are augment
 * statistics: they follow the kill switch (`augments` is null while it is off).
 */
export function ChampionPlaystyles({
  championName,
  view,
  augments,
  locale,
}: {
  championName: string;
  view: PlaystyleView;
  /** augment slug → display; null while the augment-statistics kill switch is on */
  augments: Map<string, PlaystyleAugmentInfo> | null;
  locale: string;
}) {
  const { labels } = view;
  const pct = (share: number, digits: number) => `${formatDecimal(share * 100, digits, locale)}%`;
  return (
    <section aria-labelledby="champion-playstyles" className="border-t border-[var(--color-border-default)] py-10">
      <h2 id="champion-playstyles" className="bc-h2">
        {labels.title(championName)}
      </h2>
      <p className="mt-2 max-w-[640px] text-[14.5px] leading-normal text-[var(--color-text-secondary)]">
        {labels.lead({ champion: championName, patch: view.patch, eligible: view.eligible, routed: view.routed, other: view.other })}
      </p>

      <div className="mt-6 grid gap-x-8 gap-y-8 lg:grid-cols-2">
        {view.routes.map((route) => {
          const shown = augments ? route.augments.filter((a) => augments.has(a.slug)) : [];
          // an augment the catalog cannot name is left out rather than shown by slug
          const routing = augments ? route.routing.filter((a) => augments.has(a.slug)) : [];
          return (
            <article key={route.id} aria-labelledby={`playstyle-${route.id}`} className="min-w-0">
              <header className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-[var(--color-border-hover)] pb-[7px]">
                <h3 id={`playstyle-${route.id}`} className="font-display text-[18px] font-extrabold leading-tight text-[var(--color-text-primary)]">
                  {labels.direction(route.id)}・{route.name}
                </h3>
                <span className="text-[12.5px] font-medium text-[var(--color-text-muted)] tabular">
                  {labels.share(String(route.rows), pct(route.share, 1))}
                </span>
              </header>

              <h4 className="mt-4 font-display text-[11.5px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
                {labels.coreItems}
              </h4>
              <ul className="mt-1">
                {route.items.map((item) => {
                  const row = (
                    <>
                      <EntityFrame src={item.icon} name={item.name} grade={null} size={32} decorative />
                      <span className="min-w-0 truncate text-[15px] font-bold text-[var(--color-text-primary)]">{item.name}</span>
                      <span className="text-[12.5px] font-medium text-[var(--color-text-muted)] tabular">{labels.itemShare(pct(item.share, 0))}</span>
                    </>
                  );
                  const cls = "grid min-h-11 grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-x-2.5 border-b border-[var(--color-border-row)] py-1";
                  return (
                    <li key={item.id}>
                      {item.href ? (
                        <Link href={item.href} className={`${cls} hover:bg-[var(--color-bg-card-hover)]`}>
                          {row}
                        </Link>
                      ) : (
                        <div className={cls}>{row}</div>
                      )}
                    </li>
                  );
                })}
              </ul>

              <h4 className="mt-5 font-display text-[11.5px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
                {labels.points}
              </h4>
              {route.points.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[14.5px] leading-normal text-[var(--color-text-secondary)]">
                  {route.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[13px] leading-normal text-[var(--color-text-muted)]">{labels.noPoints}</p>
              )}

              {augments && (
                <>
                  <h4 className="mt-5 font-display text-[11.5px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
                    {labels.routing}
                  </h4>
                  {routing.length > 0 ? (
                    <>
                      <ul className="mt-1">
                        {routing.map((a) => {
                          const info = augments.get(a.slug)!;
                          return (
                            <li key={a.slug}>
                              <Link
                                href={`/augments/${a.slug}`}
                                className="grid min-h-11 grid-cols-[30px_minmax(0,1fr)] items-center gap-x-2.5 border-b border-[var(--color-border-row)] py-1 hover:bg-[var(--color-bg-card-hover)]"
                              >
                                <AugmentIcon src={info.icon} name={info.name} rarity={info.rarity} label="" size={30} />
                                <span className="min-w-0">
                                  <span className="block truncate text-[15px] font-bold text-[var(--color-text-primary)]">{info.name}</span>
                                  <span className="block text-[12.5px] font-medium leading-[1.3] text-[var(--color-text-muted)] tabular">
                                    {labels.routingLine({
                                      onRoute: a.onRoute,
                                      routeRows: a.routeRows,
                                      share: pct(a.onRoute / a.routeRows, 1),
                                      runnerUp: a.runnerUp && { ...a.runnerUp, share: pct(a.runnerUp.rows / a.runnerUp.routeRows, 1) },
                                    })}
                                  </span>
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="mt-2 text-[12.5px] leading-normal text-[var(--color-text-muted)]">{labels.routingNote}</p>
                    </>
                  ) : (
                    <p className="mt-2 text-[13px] leading-normal text-[var(--color-text-muted)]">{labels.noRouting}</p>
                  )}
                </>
              )}

              {shown.length > 0 && (
                <>
                  <h4 className="mt-5 font-display text-[11.5px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
                    {labels.augments}
                  </h4>
                  <p className="mt-2 text-[13px] leading-normal text-[var(--color-text-muted)]">{labels.augmentsLead(pct(route.share, 1))}</p>
                  <ul className="mt-1">
                    {shown.map((a) => {
                      const info = augments!.get(a.slug)!;
                      return (
                        <li key={a.slug}>
                          <Link
                            href={`/augments/${a.slug}`}
                            className="grid min-h-11 grid-cols-[30px_minmax(0,1fr)] items-center gap-x-2.5 border-b border-[var(--color-border-row)] py-1 hover:bg-[var(--color-bg-card-hover)]"
                          >
                            <AugmentIcon src={info.icon} name={info.name} rarity={info.rarity} label="" size={30} />
                            <span className="min-w-0">
                              <span className="block truncate text-[15px] font-bold text-[var(--color-text-primary)]">{info.name}</span>
                              <span className="block text-[12.5px] font-medium leading-[1.3] text-[var(--color-text-muted)] tabular">
                                {labels.augmentCount(a.onRoute, a.all, pct(a.onRoute / a.all, 0))}
                              </span>
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-2 text-[12.5px] leading-normal text-[var(--color-text-muted)]">{labels.augmentsNote}</p>
                </>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
