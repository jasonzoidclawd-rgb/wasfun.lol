"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { rankAt, type ScalingStatKey, type ScalingTable } from "@/lib/champions/scaling";

const STOPS = [1, 6, 11, 16, 18];

const STAT_LABEL: Record<ScalingStatKey, string> = {
  health: "statHealth",
  mana: "statMana",
  attackDamage: "statAttackDamage",
  attackSpeed: "statAttackSpeed",
  armor: "statArmor",
  magicResist: "statMagicResist",
  hpRegen: "statHpRegen",
  attackRange: "statAttackRange",
  moveSpeed: "statMoveSpeed",
};

const fmt = (v: number, decimals: number) => v.toFixed(decimals);

/**
 * Level explorer (Broadcast): this champion's base stats at any level, each
 * placed on the spread of every champion's value at that level. Riot's game
 * data only; nothing here is a statistic.
 */
export function ChampionScaling({ table, name }: { table: ScalingTable; name: string }) {
  const t = useTranslations("champDetail");
  const tc = useTranslations("champion");
  const [level, setLevel] = useState(18);
  const count = table[0]?.field.length ?? 0;
  const rows = useMemo(
    () =>
      table.map((row) => {
        const r = rankAt(row, level);
        const min = Math.min(...r.values);
        const max = Math.max(...r.values);
        const span = max - min || 1;
        const pos = (v: number) => ((v - min) / span) * 100;
        const top = r.rank <= Math.ceil(r.count * 0.2);
        const bottom = r.rank > Math.floor(r.count * 0.8);
        return { row, ...r, min, max, pos, top, bottom };
      }),
    [table, level],
  );

  return (
    <section aria-labelledby="champion-scaling" className="border-t border-[var(--color-border-default)] py-10">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="min-w-0 max-w-[60ch]">
          <h2 id="champion-scaling" className="bc-h2">{t("scalingTitle")}</h2>
          <p className="mt-2 text-[14.5px] leading-[1.5] text-[var(--color-text-muted)]">{t("scalingLead", { name, count })}</p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-[360px]">
          <div className="flex items-baseline justify-between">
            <label htmlFor="champion-level" className="bc-label">{t("scalingLevel")}</label>
            <span className="font-display text-[44px] font-extrabold leading-none text-[var(--color-text-primary)] tabular" aria-live="polite">
              {level}
            </span>
          </div>
          <input
            id="champion-level"
            type="range"
            min={1}
            max={18}
            step={1}
            value={level}
            onChange={(e) => setLevel(Number(e.target.value))}
            aria-valuetext={t("scalingLevelValue", { level })}
            className="bc-range w-full"
          />
          <div className="flex justify-between gap-1">
            {STOPS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setLevel(s)}
                aria-pressed={level === s}
                className={`h-9 min-w-11 border px-2 font-display text-[14px] font-bold leading-none tabular transition-colors ${
                  level === s
                    ? "border-[var(--color-neon-primary)] text-[var(--color-text-primary)]"
                    : "border-[var(--color-border-hover)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      <ul className="mt-7 border-t border-[var(--color-border-hover)]">
        {rows.map(({ row, value, rank, count, values, min, max, pos, top, bottom }) => {
          const [base, growth] = row.self;
          const perLevel = growth > 0 ? t("scalingPerLevel", { value: row.percentGrowth ? `${growth}%` : String(growth) }) : t("scalingFlat");
          return (
            <li
              key={row.key}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-2.5 border-b border-[var(--color-border-row)] py-3.5 md:grid-cols-[180px_120px_minmax(0,1fr)_120px]"
            >
              <div className="min-w-0">
                <div className="truncate text-[15px] font-semibold leading-none text-[var(--color-text-primary)]">{tc(STAT_LABEL[row.key])}</div>
                {/* Riot's per-level growth, quoted game data (AS growth reads "+3.38%") */}
                <div data-game-text className="mt-1.5 truncate text-[12.5px] leading-none text-[var(--color-text-muted)] tabular">
                  {fmt(base, row.decimals)} · {perLevel}
                </div>
              </div>
              <div className="text-right font-display text-[26px] font-extrabold leading-none text-[var(--color-text-primary)] tabular md:order-none">
                {fmt(value, row.decimals)}
              </div>
              <div className="col-span-2 md:col-span-1">
                <div className="relative h-7" aria-hidden="true">
                  <span className="absolute inset-x-0 top-1/2 h-px bg-[var(--color-border-hover)]" />
                  <svg className="absolute inset-0 h-full w-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 100 28">
                    {values.map((v, i) => (
                      <line key={i} x1={pos(v)} x2={pos(v)} y1={9} y2={19} stroke="#5d566b" strokeOpacity={0.55} strokeWidth={0.35} vectorEffect="non-scaling-stroke" />
                    ))}
                  </svg>
                  <span
                    className="absolute top-1/2 h-[22px] w-[3px] -translate-x-1/2 -translate-y-1/2 bg-[var(--color-neon-primary)] shadow-[0_0_10px_var(--color-neon-primary)] transition-[left] duration-200"
                    style={{ left: `${pos(value)}%` }}
                  />
                </div>
                <div className="mt-0.5 flex justify-between text-[11.5px] leading-none text-[var(--color-text-dim)] tabular" aria-hidden="true">
                  <span>{fmt(min, row.decimals)}</span>
                  <span>{fmt(max, row.decimals)}</span>
                </div>
              </div>
              <div
                className={`col-span-2 font-display text-[15px] font-bold uppercase leading-none tracking-[.06em] md:col-span-1 md:text-right ${
                  top ? "text-[var(--color-wr-high)]" : bottom ? "text-[var(--color-wr-low)]" : "text-[var(--color-text-secondary)]"
                }`}
              >
                {t("scalingRank", { rank, count })}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 max-w-[80ch] text-[12.5px] leading-normal text-[var(--color-text-muted)]">{t("scalingNote")}</p>
    </section>
  );
}
