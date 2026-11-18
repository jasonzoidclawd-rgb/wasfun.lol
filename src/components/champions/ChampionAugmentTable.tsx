"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { Delta, TierMini } from "@/components/ui/broadcast";
import type { ChampionAugmentRow } from "@/lib/champions/champion-stats-detail";
import { compactCount } from "@/lib/stats/compact-count";
import { formatDecimal } from "@/lib/i18n/format-decimal";

export type AugmentTableMeta = { augmentId: string; slug: string; name: string; icon?: string | null; rarity: string };

type SortKey = "wr" | "lift" | "pr" | "games";
const RARITIES = ["prismatic", "gold", "silver"] as const;
const SHOWN = 20;
const COLS_BASE = "grid-cols-[30px_minmax(0,1fr)_64px_56px] sm:grid-cols-[30px_minmax(0,1fr)_72px_64px_64px_64px]";
const COLS_TIER = "grid-cols-[30px_minmax(0,1fr)_64px_56px] sm:grid-cols-[30px_minmax(0,1fr)_72px_64px_64px_64px_44px]";
const COLS_HIGH = "grid-cols-[30px_minmax(0,1fr)_64px_56px] sm:grid-cols-[30px_minmax(0,1fr)_72px_64px_64px_64px_72px]";
const COLS_TIER_HIGH = "grid-cols-[30px_minmax(0,1fr)_64px_56px] sm:grid-cols-[30px_minmax(0,1fr)_72px_64px_64px_64px_44px_72px]";

const k = compactCount;

/**
 * Every augment the champion took, with the champion's own numbers (the
 * provider's champion file): win rate, lift over the champion's own win rate,
 * pick rate, games, the provider's tier for this champion and the high-rank
 * win rate. Filters by pick (the per-pick split) and rarity; rows under the
 * games floor are dimmed and ranked last. Public (owner decision 2026-10-13).
 */
export function ChampionAugmentTable({
  championName,
  championWr,
  rows,
  augments,
  minGames,
  source,
}: {
  championName: string;
  championWr: number | null;
  rows: ChampionAugmentRow[];
  augments: AugmentTableMeta[];
  minGames: number;
  source: string;
}) {
  const t = useTranslations("champion");
  const tb = useTranslations("bc");
  const locale = useLocale();
  const [pick, setPick] = useState<string | null>(null);
  const [rarity, setRarity] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("wr");
  const [all, setAll] = useState(false);

  const meta = useMemo(() => new Map(augments.map((a) => [a.augmentId, a])), [augments]);
  const picks = useMemo(() => [...new Set(rows.flatMap((r) => Object.keys(r.stages)))].sort((a, b) => Number(a) - Number(b)), [rows]);
  const hasTier = rows.some((r) => r.tier);
  const hasHigh = rows.some((r) => r.highWr !== null);

  const view = useMemo(() => {
    const out = rows.flatMap((r) => {
      const a = meta.get(r.augmentId);
      if (!a || (rarity && a.rarity !== rarity)) return [];
      const cell = pick ? r.stages[pick] : { wr: r.wr, pr: r.pr, games: r.games };
      if (!cell) return [];
      const lift = championWr === null ? null : Math.round((cell.wr - championWr) * 100) / 100;
      return [{ r, a, wr: cell.wr, pr: cell.pr, games: cell.games, lift, low: cell.games < minGames }];
    });
    const value = (x: (typeof out)[number]) => (sort === "games" ? x.games : sort === "pr" ? (x.pr ?? -1) : sort === "lift" ? (x.lift ?? -999) : x.wr);
    return out.sort((x, y) => Number(x.low) - Number(y.low) || value(y) - value(x) || y.games - x.games);
  }, [rows, meta, pick, rarity, sort, championWr, minGames]);

  const shown = all ? view : view.slice(0, SHOWN);
  const rarityLabel = (r: string) => tb(`rarity.${r}`);
  const chip = (active: boolean) =>
    `h-9 border px-3 font-display text-[13px] font-bold uppercase leading-none tracking-[.06em] transition-colors ${
      active
        ? "border-[var(--color-neon-primary)] text-[var(--color-text-primary)]"
        : "border-[var(--color-border-hover)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
    }`;
  const header = (key: SortKey, label: string) => (
    <button
      type="button"
      onClick={() => setSort(key)}
      aria-pressed={sort === key}
      title={t("augTableSort", { column: label })}
      className={`text-right uppercase ${sort === key ? "text-[var(--color-text-primary)]" : "hover:text-[var(--color-text-primary)]"}`}
    >
      {label}
      {sort === key && <span aria-hidden="true"> ▾</span>}
    </button>
  );
  const highCol = hasHigh && !pick;
  // literal class strings: Tailwind only generates classes it can read whole in the source
  const cols = hasTier
    ? highCol ? COLS_TIER_HIGH : COLS_TIER
    : highCol ? COLS_HIGH : COLS_BASE;

  return (
    <section data-provider-counts aria-labelledby="champion-augment-table" className="border-t border-[var(--color-border-default)] py-10">
      <h2 id="champion-augment-table" className="bc-h2">{t("augTableTitle", { champion: championName })}</h2>
      <p className="mt-2 max-w-[640px] text-[14.5px] leading-normal text-[var(--color-text-secondary)]">
        {t("augTableLead", { champion: championName, wr: championWr !== null ? `${formatDecimal(championWr, 1, locale)}%` : "–", min: minGames })}
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        {picks.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("augTableAllPicks")}>
            <button type="button" className={chip(pick === null)} aria-pressed={pick === null} onClick={() => setPick(null)}>
              {t("augTableAllPicks")}
            </button>
            {picks.map((p) => (
              <button key={p} type="button" className={chip(pick === p)} aria-pressed={pick === p} onClick={() => setPick(p)}>
                {t("pickStagesPick", { pick: p })}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("augTableAll")}>
          <button type="button" className={chip(rarity === null)} aria-pressed={rarity === null} onClick={() => setRarity(null)}>
            {t("augTableAll")}
          </button>
          {RARITIES.map((r) => (
            <button key={r} type="button" className={chip(rarity === r)} aria-pressed={rarity === r} onClick={() => setRarity(r)}>
              {rarityLabel(r)}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5">
        <div className={`grid ${cols} items-end gap-x-2.5 border-b border-[var(--color-border-hover)] pb-[7px] font-display text-[11.5px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]`}>
          <span />
          <span>{t("augTableAugment")}</span>
          {header("wr", t("augTableWr"))}
          {header("lift", t("augTableLift"))}
          <span className="hidden text-right sm:block">{header("pr", t("augTablePr"))}</span>
          <span className="hidden text-right sm:block">{header("games", t("augTableGames"))}</span>
          {hasTier && <span className="hidden text-center sm:block">{t("augTableTier")}</span>}
          {highCol && <span className="hidden text-right sm:block">{t("augTableHigh")}</span>}
        </div>
        {shown.length === 0 ? (
          <p className="mt-3 text-[13.5px] leading-normal text-[var(--color-text-muted)]">{t("augTableEmpty")}</p>
        ) : (
          <ol>
            {shown.map(({ r, a, wr, pr, games, lift, low }) => (
              <li key={r.augmentId}>
                <Link
                  href={`/augments/${a.slug}`}
                  className={`grid ${cols} min-h-12 items-center gap-x-2.5 border-b border-[var(--color-border-row)] py-1 hover:bg-[var(--color-bg-card-hover)] ${low ? "opacity-50" : ""}`}
                >
                  <AugmentIcon src={a.icon} name={a.name} rarity={a.rarity} label={rarityLabel(a.rarity)} size={30} />
                  <span className="min-w-0">
                    <span className="block truncate font-display text-[15px] font-bold uppercase leading-[1.1] text-[var(--color-text-primary)]">{a.name}</span>
                    <span className="block truncate text-[12.5px] font-medium leading-[1.3] text-[var(--color-text-muted)] tabular">
                      {t("pickStagesGames", { games: k(games, locale) })}
                      {r.picks.length > 0 && ` · ${t("augTablePicks", { picks: r.picks.join(", ") })}`}
                    </span>
                  </span>
                  <span className="text-right font-display text-[19px] font-extrabold leading-none tabular">
                    {formatDecimal(wr, 1, locale)}
                    <span className="text-xs text-[var(--color-text-muted)]">%</span>
                  </span>
                  <span className="text-right tabular">
                    <Delta value={lift} />
                  </span>
                  <span className="hidden text-right text-[14px] tabular text-[var(--color-text-secondary)] sm:block">{pr !== null ? `${formatDecimal(pr, 1, locale)}%` : "–"}</span>
                  <span className="hidden text-right text-[14px] tabular text-[var(--color-text-secondary)] sm:block">{games.toLocaleString(locale)}</span>
                  {hasTier && <span className="hidden justify-center sm:flex">{r.tier ? <TierMini tier={r.tier} /> : "–"}</span>}
                  {highCol && (
                    <span className="hidden text-right text-[14px] tabular text-[var(--color-text-secondary)] sm:block">
                      {r.highWr !== null ? `${formatDecimal(r.highWr, 1, locale)}%` : "–"}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ol>
        )}
        {view.length > SHOWN && (
          <button type="button" onClick={() => setAll((v) => !v)} className={`mt-4 ${chip(false)}`}>
            {all ? t("augTableShowLess") : t("augTableShowAll", { count: view.length })}
          </button>
        )}
      </div>

      <p className="mt-3 max-w-[80ch] text-[12.5px] leading-normal text-[var(--color-text-muted)]">
        {t("augTableNote", { champion: championName, source })}
      </p>
    </section>
  );
}
