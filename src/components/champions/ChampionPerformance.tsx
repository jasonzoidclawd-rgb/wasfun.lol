import { getTranslations } from "next-intl/server";
import { TierMini } from "@/components/ui/broadcast";
import type { ChampionPerformance as Performance, ProfileStat } from "@/lib/champions/champion-stats-detail";
import { formatDecimal } from "@/lib/i18n/format-decimal";

const pct = (v: number, locale: string) => `${formatDecimal(v, 1, locale)}%`;

function formatStat(stat: Pick<ProfileStat, "unit">, v: number, locale: string): string {
  switch (stat.unit) {
    case "percent":
      return pct(v, locale);
    case "seconds": {
      const s = Math.round(v);
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    }
    case "seconds per game":
      return `${formatDecimal(v, 1, locale)}s`;
    case "ratio":
    case "damage per gold":
      return formatDecimal(v, 2, locale);
    default:
      return v >= 100 ? Math.round(v).toLocaleString(locale) : formatDecimal(v, v >= 10 ? 1 : 2, locale);
  }
}

/**
 * How the champion plays, from the statistics provider: games, side win
 * rates, the high-rank bracket and per-game averages placed on the spread of
 * every champion (the Level explorer's bar). Shown only when the provider
 * publishes these numbers (ARAMKit does; ARAMGG and arammayhem do not).
 */
export async function ChampionPerformance({
  championName,
  performance,
  source,
  locale,
}: {
  championName: string;
  performance: Performance;
  source: string;
  locale: string;
}) {
  const t = await getTranslations("champion");
  const { games, rank, count, sides, high, stats } = performance;
  const headline: { label: string; value: string; sub?: string; tier?: string | null }[] = [];
  if (games !== null) headline.push({ label: t("perfGames"), value: games.toLocaleString(locale) });
  if (rank !== null) headline.push({ label: t("perfRank"), value: t("perfRankOf", { rank, count }) });
  if (sides?.blue != null) headline.push({ label: t("perfBlue"), value: pct(sides.blue, locale) });
  if (sides?.red != null) headline.push({ label: t("perfRed"), value: pct(sides.red, locale) });
  if (high) {
    headline.push({
      label: t("perfHigh"),
      value: pct(high.wr, locale),
      sub: t("perfHighSub", { pr: high.pr != null ? pct(high.pr, locale) : "–", games: high.games.toLocaleString(locale) }),
      tier: high.tier,
    });
  }

  return (
    <section data-provider-counts aria-labelledby="champion-performance" className="border-t border-[var(--color-border-default)] py-10">
      <h2 id="champion-performance" className="bc-h2">{t("perfTitle", { champion: championName })}</h2>
      {games !== null && (
        <p className="mt-2 max-w-[640px] text-[14.5px] leading-normal text-[var(--color-text-secondary)]">
          {t("perfLead", { champion: championName, games: games.toLocaleString(locale) })}
        </p>
      )}

      {headline.length > 0 && (
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
          {headline.map((h) => (
            <div key={h.label} className="min-w-0 border-t border-[var(--color-border-hover)] pt-2.5">
              <dt className="bc-label">{h.label}</dt>
              <dd className="mt-1.5 flex items-center gap-2 font-display text-[24px] font-extrabold leading-none text-[var(--color-text-primary)] tabular">
                {h.value}
                {h.tier && <TierMini tier={h.tier} />}
              </dd>
              {h.sub && <dd className="mt-1 text-[12.5px] leading-[1.3] text-[var(--color-text-muted)] tabular">{h.sub}</dd>}
            </div>
          ))}
        </dl>
      )}

      {stats.length > 0 && (
        <ul className="mt-7 border-t border-[var(--color-border-hover)]">
          {stats.map((stat) => {
            const min = Math.min(...stat.values);
            const max = Math.max(...stat.values);
            const span = max - min || 1;
            const pos = (v: number) => ((v - min) / span) * 100;
            const deltaPct = stat.average ? ((stat.value - stat.average) / stat.average) * 100 : 0;
            const delta = `${deltaPct >= 0 ? "+" : "−"}${formatDecimal(Math.abs(deltaPct), 0, locale)}%`;
            return (
              <li
                key={stat.key}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2.5 border-b border-[var(--color-border-row)] py-3.5 md:grid-cols-[200px_120px_minmax(0,1fr)_120px]"
              >
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-semibold leading-none text-[var(--color-text-primary)]">{t(`perfStat.${stat.key}`)}</div>
                  <div className="mt-1.5 truncate text-[12.5px] leading-none text-[var(--color-text-muted)] tabular">
                    {t("perfVsAvg", { delta })}
                  </div>
                </div>
                <div className="text-right font-display text-[26px] font-extrabold leading-none text-[var(--color-text-primary)] tabular">
                  {formatStat(stat, stat.value, locale)}
                </div>
                <div className="col-span-2 md:col-span-1">
                  <div className="relative h-7" aria-hidden="true">
                    <span className="absolute inset-x-0 top-1/2 h-px bg-[var(--color-border-hover)]" />
                    <svg className="absolute inset-0 h-full w-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 100 28">
                      {stat.values.map((v, i) => (
                        <line key={i} x1={pos(v)} x2={pos(v)} y1={9} y2={19} stroke="#5d566b" strokeOpacity={0.55} strokeWidth={0.35} vectorEffect="non-scaling-stroke" />
                      ))}
                    </svg>
                    <span
                      className="absolute top-1/2 h-[22px] w-[3px] -translate-x-1/2 -translate-y-1/2 bg-[var(--color-neon-primary)] shadow-[0_0_10px_var(--color-neon-primary)]"
                      style={{ left: `${pos(stat.value)}%` }}
                    />
                  </div>
                  <div className="mt-0.5 flex justify-between text-[11.5px] leading-none text-[var(--color-text-dim)] tabular" aria-hidden="true">
                    <span>{formatStat(stat, min, locale)}</span>
                    <span>{formatStat(stat, max, locale)}</span>
                  </div>
                </div>
                {/* rank by size, not by merit: more deaths or damage taken is not better */}
                <div className="col-span-2 font-display text-[15px] font-bold uppercase leading-none tracking-[.06em] text-[var(--color-text-secondary)] md:col-span-1 md:text-right">
                  {t("perfRankOf", { rank: stat.rank, count: stat.count })}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-4 max-w-[80ch] text-[12.5px] leading-normal text-[var(--color-text-muted)]">
        {t("perfNote", { champion: championName, source })}
      </p>
    </section>
  );
}
