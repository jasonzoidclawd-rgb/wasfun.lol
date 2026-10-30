import { getLocale, getTranslations } from "next-intl/server";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import { Delta } from "@/components/ui/broadcast";
import type { ItemPerformance as Perf } from "@/lib/stats/aramkit-extras";

/**
 * An item's own win and pick rate (ARAMKit's item list), then the same two by
 * the buyer's class and by which finished item it was (1st..6th). The answer
 * line names the class it does best for. Rates only, no game counts; the
 * classes' gap is against the item's overall win rate.
 */
export async function ItemPerformance({ name, perf, minGames }: { name: string; perf: Perf; minGames: number }) {
  const t = await getTranslations("items");
  const tb = await getTranslations("bc");
  const tf = await getTranslations("tierList.filters");
  const locale = await getLocale();
  const best = perf.roles.length > 1 ? perf.roles.reduce((a, b) => (b.wr > a.wr ? b : a)) : null;
  const pct = (v: number) => `${formatDecimal(v, 1, locale)}%`;
  return (
    // The note names the games floor; no game counts are shown (rendered-HTML lint exception).
    <section data-provider-counts="" aria-labelledby="item-perf" className="flex flex-col gap-4">
      <h2 id="item-perf" className="bc-h2">{t("perfTitle")}</h2>
      <p className="max-w-[68ch] text-[15px] font-medium leading-normal text-[var(--color-text-primary)]">
        {best
          ? t("perfAnswer", { name, wr: formatDecimal(perf.all.wr, 1, locale), role: tf(best.role), roleWr: formatDecimal(best.wr, 1, locale) })
          : t("perfAnswerPlain", { name, wr: formatDecimal(perf.all.wr, 1, locale) })}
      </p>
      <div className="bc-stats max-w-[420px]">
        <div className="flex-[1_1_0] px-4 py-3">
          <div className="font-display text-[30px] font-extrabold leading-none text-[var(--color-text-primary)] tabular">{pct(perf.all.wr)}</div>
          <div className="mt-1.5 text-[13px] font-medium leading-tight text-[var(--color-text-secondary)]">{tb("wr")}</div>
        </div>
        <div className="flex-[1_1_0] px-4 py-3">
          <div className="font-display text-[30px] font-extrabold leading-none text-[var(--color-text-primary)] tabular">{pct(perf.all.pr)}</div>
          <div className="mt-1.5 text-[13px] font-medium leading-tight text-[var(--color-text-secondary)]">{tb("pr")}</div>
        </div>
      </div>
      {perf.roles.length > 0 && (
        <div>
          <h3 className="bc-label">{t("perfByRole")}</h3>
          <ul className="mt-2 grid max-w-[560px] grid-cols-2 gap-1.5 sm:grid-cols-3">
            {perf.roles.map((r) => (
              <li key={r.role} className={`border px-3 py-2 ${r === best ? "border-[var(--color-border-hover)] bg-[var(--color-bg-card)]" : "border-[var(--color-border-default)]"}`}>
                <div className="font-display text-[13px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-secondary)]">{tf(r.role)}</div>
                <div className="mt-1.5 flex items-baseline gap-1.5 tabular">
                  <span className="font-display text-[18px] font-extrabold leading-none text-[var(--color-text-primary)]">{pct(r.wr)}</span>
                  <Delta value={r.wr - perf.all.wr} className="text-[12px]" title={t("perfVsAll")} />
                </div>
                <div className="mt-1 font-display text-[12px] font-semibold leading-none text-[var(--color-text-muted)] tabular">{tb("pr")} {pct(r.pr)}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {perf.slots.length > 0 && (
        <div>
          <h3 className="bc-label">{t("perfBySlot")}</h3>
          <ol className="mt-2 grid max-w-[560px] grid-cols-3 gap-1.5 sm:grid-cols-6">
            {perf.slots.map((s) => (
              <li key={s.slot} className="border border-[var(--color-border-default)] px-2.5 py-2">
                <div className="font-display text-[12px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-secondary)]">{t("perfSlot", { slot: s.slot })}</div>
                <div className="mt-1.5 font-display text-[16px] font-extrabold leading-none text-[var(--color-text-primary)] tabular">{pct(s.wr)}</div>
                <div className="mt-1 font-display text-[11.5px] font-semibold leading-none text-[var(--color-text-muted)] tabular">{tb("pr")} {pct(s.pr)}</div>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="max-w-[68ch] text-[12.5px] leading-snug text-[var(--color-text-muted)]">{t("perfNote", { min: minGames })}</p>
    </section>
  );
}
