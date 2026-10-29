import { useLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { LetterChip } from "@/components/grades/LetterChip";
import { Delta, DeltaHead } from "@/components/ui/broadcast";
import type { TierLetter } from "@/lib/stats/tier-letter";
import { formatDecimal } from "@/lib/i18n/format-decimal";

const KIT_TAGS = new Set([
  "attack",
  "ability",
  "cc",
  "crit",
  "dot",
  "haste",
  "heal_shield",
  "movement",
  "on_hit",
  "tank",
  "mana",
]);

const RARITIES = new Set(["prismatic", "gold", "silver"]);

export type ChampionOverviewAugment = {
  slug: string;
  name: string;
  icon: string;
  rarity: string;
  type: string | null;
  kit: string[];
  wr: number | null;
  pr: number | null;
  wrDay: number | null;
  prDay: number | null;
  /** the provider's tier across all champions, S+ to C (tag metadata); absent when it gave none */
  letter?: TierLetter | null;
  outlined?: boolean;
};

export type ChampionOverviewStat = {
  label: string;
  value: string;
};

function StatCell({
  value,
  day,
  secondary = false,
}: {
  value: number | null;
  day: number | null;
  secondary?: boolean;
}) {
  const locale = useLocale();
  return (
    <span className="grid grid-cols-[minmax(0,1fr)_38px] items-baseline gap-x-2 md:grid-cols-[minmax(0,1fr)_46px]">
      <span
        className={`text-right font-display font-extrabold leading-none tabular-nums ${
          secondary ? "text-[19px] text-[#dcd8e4]" : "text-[22px] text-[var(--color-text-primary)]"
        }`}
      >
        {value != null ? (
          <>
            {formatDecimal(value, 1, locale)}
            <span className="text-[12px] text-[var(--color-text-muted)]">%</span>
          </>
        ) : (
          <span className="text-[var(--color-text-muted)]" aria-label="—">
            —
          </span>
        )}
      </span>
      <Delta value={day} className="text-sm" />
    </span>
  );
}

/**
 * Champion Overview from the canonical standalone prototype:
 * curated kit-fit augments on the left, Kit + Base stats on the right, and a
 * single route into the dedicated Plan surface. Augment WR/PR stay public
 * only while their kill switch is on; they are the champion's own when
 * `ownStats` (champion-specific provider rows), else all-champion values.
 */
export async function ChampionOverview({
  championName,
  championSlug,
  kit,
  stats,
  augments,
  statsOn,
  ownStats = false,
  deltaTitle = null,
}: {
  championName: string;
  championSlug: string;
  kit: string[];
  stats: ChampionOverviewStat[];
  augments: ChampionOverviewAugment[];
  statsOn: boolean;
  ownStats?: boolean;
  /** "Change since the previous update, Oct 25"; null when no change was measured */
  deltaTitle?: string | null;
}) {
  const t = await getTranslations("champion");
  const tb = await getTranslations("bc");
  const ta = await getTranslations("augList");
  const tp = await getTranslations("pick");

  const kitLabel = (tag: string) => (KIT_TAGS.has(tag) ? tb(`kitTag.${tag}`) : tag);
  const rarityLabel = (rarity: string) => (RARITIES.has(rarity) ? tb(`rarity.${rarity}`) : rarity);
  const augmentMeta = (a: ChampionOverviewAugment) =>
    [
      a.type ? ta(`type_${a.type}`) : null,
      a.kit.length ? a.kit.map(kitLabel).join(" · ") : ta("anyChampion"),
    ]
      .filter(Boolean)
      .join(" · ");

  const rowGrid = statsOn
    ? "grid-cols-[30px_minmax(0,1fr)_92px_84px] gap-x-[10px] md:grid-cols-[44px_minmax(0,1fr)_130px_120px] md:gap-x-[14px]"
    : "grid-cols-[30px_minmax(0,1fr)] gap-x-[10px] md:grid-cols-[44px_minmax(0,1fr)] md:gap-x-[14px]";

  return (
    <section className="flex flex-wrap gap-x-12 gap-y-8 pb-[72px] pt-8">
      <div className="min-w-0 flex-[1_1_520px]">
        <h2 className="font-display text-[30px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">
          {t("overviewSynergyTitle")}
        </h2>
        <p className="mb-2.5 mt-1.5 text-[14.5px] leading-[1.5] text-[var(--color-text-muted)]">
          {ownStats ? t("overviewSynergyLeadOwn", { champion: championName }) : t("overviewSynergyLead")}
        </p>

        {statsOn && augments.length > 0 && (
          <div className={`grid items-end border-b border-[var(--color-border-hover)] pb-2 pt-1.5 font-display text-xs font-bold uppercase leading-none tracking-[.12em] text-[var(--color-text-muted)] ${rowGrid}`}>
            <span />
            <span />
            <span className="grid grid-cols-[minmax(0,1fr)_38px] gap-x-2 md:grid-cols-[minmax(0,1fr)_46px]">
              <span className="text-right text-[var(--color-text-primary)]">{tb("wr")}</span>
              {ownStats ? <span /> : <DeltaHead title={deltaTitle} />}
            </span>
            <span className="grid grid-cols-[minmax(0,1fr)_38px] gap-x-2 md:grid-cols-[minmax(0,1fr)_46px]">
              <span className="text-right text-[var(--color-text-primary)]">{tb("pr")}</span>
              {ownStats ? <span /> : <DeltaHead title={deltaTitle} />}
            </span>
          </div>
        )}

        {augments.length > 0 ? (
          <ol>
            {augments.map((a) => (
              <li key={a.slug} className="border-b border-[var(--color-border-row)]">
                <Link
                  href={`/augments/${a.slug}`}
                  className={`grid min-h-16 w-full items-center py-2 text-left hover:bg-[var(--color-bg-card)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-neon-primary)] ${rowGrid}`}
                >
                  <span className="md:hidden">
                    <AugmentIcon src={a.icon} name={a.name} rarity={a.rarity} label={rarityLabel(a.rarity)} size={30} />
                  </span>
                  <span className="hidden md:block">
                    <AugmentIcon src={a.icon} name={a.name} rarity={a.rarity} label={rarityLabel(a.rarity)} size={44} />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      {statsOn && a.letter && (
                        <LetterChip
                          letter={a.letter}
                          thin={!!a.outlined}
                          size="sm"
                          label={tp(a.outlined ? "gradeLabelThin" : "gradeLabel", { letter: a.letter })}
                        />
                      )}
                      <span className="block truncate font-display text-[19px] font-bold uppercase leading-[1.1] text-[var(--color-text-primary)]">
                        {a.name}
                      </span>
                    </span>
                    <span className="mt-[3px] block truncate text-[13px] font-medium leading-[1.3] text-[var(--color-text-muted)]">
                      {augmentMeta(a)}
                    </span>
                  </span>
                  {statsOn && (
                    <>
                      <StatCell value={a.wr} day={a.wrDay} />
                      <StatCell value={a.pr} day={a.prDay} secondary />
                    </>
                  )}
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-[15px] font-medium leading-[1.5] text-[var(--color-text-secondary)]">
            {t(ownStats ? "overviewNoSynergyOwn" : "overviewNoSynergy", { champion: championName })}
          </p>
        )}

        <Link href={`/champions/${championSlug}/plan`} className="bc-btn bc-btn-primary mt-[22px]">
          {t("overviewOpenPlan", { champion: championName })}
        </Link>
      </div>

      <aside className="flex min-w-0 flex-[0_1_380px] flex-col gap-7">
        <div>
          <h2 className="mb-3 font-display text-[22px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">
            {tb("kit")}
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {kit.map((tag) => (
              <span
                key={tag}
                className="border border-[var(--color-border-hover)] px-2.5 py-1.5 text-[13px] font-semibold leading-none text-[var(--color-text-secondary)]"
              >
                {kitLabel(tag)}
              </span>
            ))}
          </div>
        </div>

        {stats.length > 0 && (
          <div>
            <h2 className="mb-1 font-display text-[22px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">
              {t("baseStatsTitle")}
            </h2>
            <dl>
              {stats.map((row) => (
                <div
                  key={row.label}
                  className="flex justify-between border-b border-[var(--color-border-row)] py-2.5 text-[15px] font-medium leading-none"
                >
                  <dt className="text-[var(--color-text-muted)]">{row.label}</dt>
                  <dd className="font-semibold text-[var(--color-text-primary)]">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </aside>
    </section>
  );
}
