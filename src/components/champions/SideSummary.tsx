import { getLocale, getTranslations } from "next-intl/server";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import type { MapSide, RoleSide } from "@/lib/stats/aramkit-extras";

/**
 * The champion list's side line: blue and red side win rate and the average
 * game length (ARAMKit's map file, every played map weighted by its share),
 * then each class's gap between the sides (the build feed's per-champion side
 * rates, weighted by games).
 */
export async function SideSummary({ maps, roles }: { maps: MapSide[]; roles: RoleSide[] }) {
  if (!maps.length) return null;
  const t = await getTranslations("tierList");
  const tf = await getTranslations("tierList.filters");
  const locale = await getLocale();
  const total = maps.reduce((s, m) => s + m.share, 0);
  const avg = (f: (m: MapSide) => number) => maps.reduce((s, m) => s + f(m) * m.share, 0) / total;
  const blue = avg((m) => m.blue);
  const red = avg((m) => m.red);
  const seconds = Math.round(avg((m) => m.durationSeconds));
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const gaps = roles.map((r) => ({ role: r.role, gap: r.blue - r.red }));
  const low = gaps.length ? Math.min(...gaps.map((g) => g.gap)) : 0;
  const high = gaps.length ? Math.max(...gaps.map((g) => g.gap)) : 0;
  return (
    <div className="mt-4 max-w-[620px] border border-[var(--color-border-default)] bg-[var(--color-bg-card)] px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
        <span className="flex items-baseline gap-1.5">
          <span className="font-display text-[13px] font-bold uppercase tracking-[.08em] text-[#5aa9ff]">{t("sideBlue")}</span>
          <span className="font-display text-[24px] font-extrabold leading-none text-[var(--color-text-primary)] tabular">{formatDecimal(blue, 1, locale)}%</span>
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="font-display text-[13px] font-bold uppercase tracking-[.08em] text-[#ff6b6b]">{t("sideRed")}</span>
          <span className="font-display text-[24px] font-extrabold leading-none text-[var(--color-text-primary)] tabular">{formatDecimal(red, 1, locale)}%</span>
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="font-display text-[13px] font-bold uppercase tracking-[.08em] text-[var(--color-text-muted)]">{t("sideDuration")}</span>
          <span className="font-display text-[24px] font-extrabold leading-none text-[var(--color-text-primary)] tabular">{time}</span>
        </span>
      </div>
      <p className="mt-2 text-[14px] leading-normal text-[var(--color-text-secondary)]">
        {t("sideAnswer", { gap: formatDecimal(blue - red, 1, locale) })}
        {gaps.length > 1 && <> {t("sideRoles", { low: formatDecimal(low, 1, locale), high: formatDecimal(high, 1, locale) })}</>}
      </p>
      {gaps.length > 1 && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-[var(--color-text-muted)] tabular">
          {gaps.map((g) => (
            <li key={g.role}>
              {tf(g.role)} <span className="font-semibold text-[var(--color-text-secondary)]">{t("sideGap", { gap: formatDecimal(g.gap, 1, locale) })}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
