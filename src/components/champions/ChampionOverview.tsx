import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { Delta } from "@/components/ui/broadcast";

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
};

export type ChampionOverviewStat = {
  label: string;
  value: string;
};

/**
 * One statistic. Phones carry their own label because the column header is a
 * desktop-only affordance there; from `md:` up the header names the column and
 * the cell falls back into the shared numeric grid.
 */
function StatCell({
  value,
  day,
  label,
  dayLabel,
  secondary = false,
}: {
  value: number | null;
  day: number | null;
  label: string;
  dayLabel: string;
  secondary?: boolean;
}) {
  return (
    <span className="flex items-baseline gap-x-1.5 md:grid md:grid-cols-[minmax(0,1fr)_46px] md:gap-x-2">
      <span className="font-display text-[11px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-muted)] md:hidden">
        {label}
      </span>
      <span
        className={`text-right font-display font-extrabold leading-none tabular-nums ${
          secondary
            ? "text-[17px] text-[#dcd8e4] md:text-[19px]"
            : "text-[19px] text-[var(--color-text-primary)] md:text-[22px]"
        }`}
      >
        {value != null ? (
          <>
            {value.toFixed(1)}
            <span className="text-[12px] text-[var(--color-text-muted)]">%</span>
          </>
        ) : (
          <span className="text-[var(--color-text-muted)]" aria-label="—">
            —
          </span>
        )}
      </span>
      <Delta value={day} className="text-sm" title={dayLabel} />
    </span>
  );
}

/**
 * Champion Overview from the canonical standalone prototype:
 * curated kit-fit augments on the left, Kit + Base stats on the right, and a
 * single route into the dedicated Plan surface. Global augment WR/PR stays
 * public only while its kill switch is on; champion-specific synergy remains
 * outside this component and member-gated.
 *
 * WR and PR here are each augment's rates across all champions, never this
 * champion's own, so the scope is named next to the numbers as well as in the
 * lead copy.
 */
export async function ChampionOverview({
  championName,
  championSlug,
  kit,
  stats,
  augments,
  statsOn,
}: {
  championName: string;
  championSlug: string;
  kit: string[];
  stats: ChampionOverviewStat[];
  augments: ChampionOverviewAugment[];
  statsOn: boolean;
}) {
  const t = await getTranslations("champion");
  const tb = await getTranslations("bc");
  const ta = await getTranslations("augList");

  const kitLabel = (tag: string) => (KIT_TAGS.has(tag) ? tb(`kitTag.${tag}`) : tag);
  const rarityLabel = (rarity: string) => (RARITIES.has(rarity) ? tb(`rarity.${rarity}`) : rarity);
  const augmentMeta = (a: ChampionOverviewAugment) =>
    [
      a.type ? ta(`type_${a.type}`) : null,
      a.kit.length ? a.kit.map(kitLabel).join(" · ") : ta("anyChampion"),
    ]
      .filter(Boolean)
      .join(" · ");

  // Phones get one icon column plus one content column in every state: the
  // fixed numeric columns only earn their width once there is room for them,
  // so the statistics drop into the content flow below `md:`.
  const rowGrid = statsOn
    ? "grid-cols-[40px_minmax(0,1fr)] gap-x-[10px] md:grid-cols-[40px_minmax(0,1fr)_264px] md:gap-x-[14px]"
    : "grid-cols-[40px_minmax(0,1fr)] gap-x-[10px] md:gap-x-[14px]";

  return (
    <section className="flex flex-wrap gap-x-12 gap-y-8 pb-[72px] pt-8">
      <div className="min-w-0 flex-[1_1_520px]">
        <h2 className="font-display text-[30px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">
          {t("overviewSynergyTitle")}
        </h2>
        <p className="mb-2.5 mt-1.5 text-[14.5px] leading-[1.5] text-[var(--color-text-muted)]">
          {t("overviewSynergyLead")}
        </p>

        {statsOn && augments.length > 0 && (
          <div>
            {/* The scope of both numbers, stated where the numbers are: over the
                numeric columns on desktop, over the list on phones. */}
            <p className="font-display text-[11px] font-bold uppercase leading-none tracking-[.12em] text-[var(--color-text-muted)] md:text-right">
              {tb("scopeAll")}
            </p>
            <div
              className={`mt-2 hidden items-end border-b border-[var(--color-border-hover)] pb-2 pt-1.5 font-display text-xs font-bold uppercase leading-none tracking-[.12em] text-[var(--color-text-muted)] md:grid ${rowGrid}`}
            >
              <span />
              <span />
              <span className="grid grid-cols-[130px_120px] gap-x-[14px]">
                <span className="grid grid-cols-[minmax(0,1fr)_46px] gap-x-2">
                  <span className="text-right text-[var(--color-text-primary)]">{tb("wr")}</span>
                  <span>{tb("day")}</span>
                </span>
                <span className="grid grid-cols-[minmax(0,1fr)_46px] gap-x-2">
                  <span className="text-right text-[var(--color-text-primary)]">{tb("pr")}</span>
                  <span>{tb("day")}</span>
                </span>
              </span>
            </div>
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
                  {/* One icon node at one size: AugmentIcon bakes `size` into
                      inline width/height, so a breakpoint-aware size would need
                      a change inside that component. */}
                  <AugmentIcon src={a.icon} name={a.name} rarity={a.rarity} label={rarityLabel(a.rarity)} size={40} />
                  <span className="min-w-0">
                    <span className="block truncate font-display text-[19px] font-bold uppercase leading-[1.1] text-[var(--color-text-primary)]">
                      {a.name}
                    </span>
                    <span className="mt-[3px] block truncate text-[13px] font-medium leading-[1.3] text-[var(--color-text-muted)]">
                      {augmentMeta(a)}
                    </span>
                  </span>
                  {statsOn && (
                    <span
                      title={tb("scopeAll")}
                      className="col-start-2 mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 md:col-start-3 md:mt-0 md:grid md:grid-cols-[130px_120px] md:items-center md:gap-x-[14px]"
                    >
                      <StatCell value={a.wr} day={a.wrDay} label={tb("wr")} dayLabel={tb("day")} />
                      <StatCell value={a.pr} day={a.prDay} label={tb("pr")} dayLabel={tb("day")} secondary />
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-[15px] font-medium leading-[1.5] text-[var(--color-text-secondary)]">
            {t("overviewNoSynergy", { champion: championName })}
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
