import { getLocale, getTranslations } from "next-intl/server";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import { RARITY_ORDER, type Rarity, type RarityOdds as Odds } from "@/lib/stats/aramkit-extras";

const FILL: Record<Rarity, string> = {
  silver: "bg-[var(--color-rarity-silver)]",
  gold: "bg-[var(--color-rarity-gold)]",
  prismatic: "bg-[var(--color-rarity-prismatic)]",
};
const TEXT: Record<Rarity, string> = {
  silver: "text-[var(--color-rarity-silver)]",
  gold: "text-[var(--color-rarity-gold)]",
  prismatic: "text-[var(--color-rarity-prismatic)]",
};

/** One stacked bar: silver, gold, prismatic shares of 100%, each labelled when wide enough. */
function OddsBar({ odds, label }: { odds: Record<Rarity, number>; label: string }) {
  return (
    <div className="flex h-7 w-full overflow-hidden border border-[var(--color-border-default)]" role="img" aria-label={label}>
      {RARITY_ORDER.map((r) => (
        <span
          key={r}
          className={`${FILL[r]} flex items-center justify-center font-display text-[12.5px] font-extrabold leading-none text-black/80 tabular`}
          style={{ width: `${odds[r]}%` }}
        >
          {odds[r] >= 9 ? `${Math.round(odds[r])}%` : ""}
        </span>
      ))}
    </div>
  );
}

/**
 * How often each augment round is silver, gold or prismatic, and how the next
 * round's odds move after each rarity (ARAMKit's games). Augment statistics:
 * the page leaves it out while the kill switch is off.
 */
export async function RarityOdds({ odds }: { odds: Odds }) {
  const t = await getTranslations("tiers");
  const tp = await getTranslations("pick");
  const locale = await getLocale();
  const rarity = (r: Rarity) => tp(`rarity_${r}`);
  const describe = (o: Record<Rarity, number>) => RARITY_ORDER.map((r) => `${rarity(r)} ${formatDecimal(o[r], 1, locale)}%`).join(", ");
  const first = odds.picks[0];
  const top = RARITY_ORDER.reduce((a, b) => (first.odds[b] > first.odds[a] ? b : a));
  const steps = [...new Set(odds.next.map((n) => n.step))];
  return (
    <section className="glass-card mt-4 p-4" aria-labelledby="rarity-odds">
      <h2 id="rarity-odds" className="text-lg font-bold">{t("oddsTitle")}</h2>
      <p className="mt-1 text-[15px] font-medium text-[var(--color-text-primary)]">
        {t("oddsAnswer", { rarity: rarity(top), pct: formatDecimal(first.odds[top], 0, locale), prismatic: formatDecimal(first.odds.prismatic, 0, locale) })}
      </p>
      <ul className="mt-3 flex gap-4 text-[12.5px] font-semibold">
        {RARITY_ORDER.map((r) => (
          <li key={r} className={`flex items-center gap-1.5 ${TEXT[r]}`}>
            <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 ${FILL[r]}`} />
            {rarity(r)}
          </li>
        ))}
      </ul>
      <ol className="mt-3 flex flex-col gap-2">
        {odds.picks.map((p) => (
          <li key={p.pick} className="grid grid-cols-[4.5em_1fr] items-center gap-3">
            <span className="font-display text-[13px] font-bold uppercase tracking-[.06em] text-[var(--color-text-secondary)]">{t("oddsPick", { pick: p.pick })}</span>
            <OddsBar odds={p.odds} label={describe(p.odds)} />
          </li>
        ))}
      </ol>
      {steps.length > 0 && (
        <>
          <h3 className="mt-5 font-bold">{t("oddsNextTitle")}</h3>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{t("oddsNextLead")}</p>
          <div className="mt-3 flex flex-col gap-4">
            {steps.map((step) => {
              const [from, to] = step.split("-");
              return (
                <div key={step}>
                  <div className="font-display text-[13px] font-bold uppercase tracking-[.06em] text-[var(--color-text-muted)]">
                    {t("oddsStep", { from, to })}
                  </div>
                  <ol className="mt-1.5 flex flex-col gap-1.5">
                    {odds.next
                      .filter((n) => n.step === step)
                      .map((n) => (
                        <li key={n.from} className="grid grid-cols-[4.5em_1fr] items-center gap-3">
                          <span className={`text-[13px] font-semibold ${TEXT[n.from]}`}>{t("oddsAfter", { rarity: rarity(n.from) })}</span>
                          <OddsBar odds={n.odds} label={describe(n.odds)} />
                        </li>
                      ))}
                  </ol>
                </div>
              );
            })}
          </div>
        </>
      )}
      <p className="mt-4 text-[12.5px] leading-snug text-[var(--color-text-muted)]">{t("oddsNote")}</p>
    </section>
  );
}
