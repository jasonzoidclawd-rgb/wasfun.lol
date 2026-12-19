import { getTranslations } from "next-intl/server";
import { localizedDescription, localizedName } from "@/lib/i18n/localized-name";
import { abilityNumber, abilityView, stripIconSlots, type AbilityLadder, type AbilityView } from "@/lib/champions/ability-view";
import type { BalanceAbilityChange } from "@/lib/champions/mode-balance";
import type { AbilityProfile } from "@/lib/types";
import { MayhemChangeList } from "./ChampionModeBalance";
import { championTooltips } from "@/lib/game-tooltips/data";
import { GameTooltip } from "@/components/game/GameTooltip";
import { assetSrc } from "@/lib/assets/asset-src";

const CC_TYPES = new Set([
  "slow", "stun", "immobilize", "knockup", "root", "ground", "fear", "charm", "suppress", "taunt", "silence",
]);

const DAMAGE_TONE: Record<string, string> = {
  magic: "text-[#7cb4ff]",
  physical: "text-[#ffad5c]",
  true: "text-[var(--color-text-primary)]",
  mixed: "text-[#c896ff]",
};


function Ladder({
  ladder,
  ranks,
  levelScaled,
  label,
  seconds,
  locale,
}: {
  ladder: AbilityLadder;
  ranks: number;
  levelScaled: boolean;
  label: string;
  seconds: (value: string) => string;
  locale: string;
}) {
  const num = (v: number) => abilityNumber(v, locale);
  const fmt = (v: number) => (ladder.seconds ? seconds(num(v)) : num(v));
  const strong = ladder.key === "damage";
  return (
    <div className="contents">
      <dt className="bc-label self-center py-2 pr-3">{label}</dt>
      {ladder.values.length === 1 || levelScaled ? (
        <dd
          className={`col-span-full col-start-2 self-center py-2 text-right font-display text-[17px] font-bold leading-none tabular ${strong ? "text-[var(--color-text-primary)]" : "text-[var(--color-text-secondary)]"}`}
        >
          {ladder.values.length === 1 ? fmt(ladder.values[0]) : `${fmt(ladder.values[0])} – ${fmt(ladder.values[ladder.values.length - 1])}`}
        </dd>
      ) : (
        Array.from({ length: ranks }, (_, i) => {
          const v = ladder.values[i];
          const last = i === ladder.values.length - 1;
          return (
            <dd
              key={i}
              className={`self-center py-2 text-right font-display text-[17px] font-bold leading-none tabular ${
                v == null
                  ? "text-[var(--color-text-dim)]"
                  : last && strong
                    ? "text-[var(--color-text-primary)]"
                    : strong
                      ? "text-[#dcd8e4]"
                      : "text-[var(--color-text-secondary)]"
              }`}
            >
              {v == null ? "·" : fmt(v)}
            </dd>
          );
        })
      )}
    </div>
  );
}

/**
 * Abilities (Broadcast): the kit's damage and attack type, the playstyle
 * profile, then one row per ability with its rank-by-rank numbers. Every
 * number is Riot's game data, never a statistic.
 */
export async function ChampionAbilities({
  championSlug,
  profile,
  locale,
  mayhemChanges = {},
}: {
  championSlug: string;
  profile: AbilityProfile;
  locale: string;
  /** ARAM: Mayhem's changes to each ability (wiki English text), keyed by ability key. */
  mayhemChanges?: Record<string, BalanceAbilityChange["changes"]>;
}) {
  const t = await getTranslations("champion");
  const td = await getTranslations("champDetail");
  const tb = await getTranslations("bc");
  const tm = await getTranslations("champDetail.balance");
  const tooltips = championTooltips(championSlug, locale);

  const damageTypeLabel: Record<string, string> = {
    magic: t("magicDamage"),
    physical: t("physicalDamage"),
    mixed: t("mixedDamage"),
  };
  const playstyle: Array<[keyof AbilityProfile["playstyle"], string]> = [
    ["damage", t("playstyleDamage")],
    ["durability", t("playstyleDurability")],
    ["crowdControl", t("playstyleCrowdControl")],
    ["mobility", t("playstyleMobility")],
    ["utility", t("playstyleUtility")],
  ];
  const flagLabel: Record<AbilityView["flags"][number], string> = {
    aoe: td("flag.aoe"),
    dot: tb("kitTag.dot"),
    onHit: tb("kitTag.on_hit"),
    dash: td("flag.dash"),
    heal: td("flag.heal"),
    shield: td("flag.shield"),
  };
  const seconds = (value: string) => td("seconds", { value });

  return (
    <section aria-labelledby="champion-abilities" className="border-t border-[var(--color-border-default)] py-10">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h2 id="champion-abilities" className="bc-h2">{t("skillOrder")}</h2>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className={`border border-[var(--color-border-hover)] px-2.5 py-1.5 font-display text-[13px] font-bold uppercase leading-none tracking-[.08em] ${DAMAGE_TONE[profile.damageType] ?? ""}`}>
              {damageTypeLabel[profile.damageType] ?? profile.damageType}
            </span>
            <span className="border border-[var(--color-border-hover)] px-2.5 py-1.5 font-display text-[13px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-secondary)]">
              {profile.attackType === "ranged" ? t("ranged") : t("melee")}
            </span>
          </div>
        </div>
        <dl className="bc-stats w-full sm:w-auto" aria-label={t("playstyle")}>
          {playstyle.map(([key, label]) => {
            const v = Math.max(0, Math.min(3, profile.playstyle[key] ?? 0));
            return (
              <div key={key} className="flex min-w-[64px] flex-1 flex-col gap-2 px-3 py-2.5 sm:w-[92px] sm:flex-none">
                <dt className="bc-label truncate">{label}</dt>
                <dd className="flex gap-[3px]" aria-label={`${v} / 3`}>
                  {[1, 2, 3].map((pip) => (
                    <span
                      key={pip}
                      className={`h-[5px] flex-1 ${pip <= v ? "bg-[var(--color-neon-primary)]" : "bg-[var(--color-border-hover)]"}`}
                    />
                  ))}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>

      <ol className="mt-6 border-t border-[var(--color-border-hover)]">
        {profile.abilities.map((ability) => {
          // Riot's own tooltip with the Mayhem numbers (scripts/game_tooltips.py) replaces the
          // summary and the rank ladder, whose numbers are Summoner's Rift values.
          const tooltip = tooltips[ability.key === "passive" ? "P" : ability.key] ?? null;
          const name = localizedName(ability, locale);
          // A real translation when one exists; English falls back to the wiki text.
          const localized = localizedDescription(ability, locale);
          const description = stripIconSlots(
            localized !== ability.description ? localized : (ability.wikiDescription ?? ability.description),
          );
          const view = abilityView(championSlug, ability);
          const keyLabel = ability.key === "passive" ? td("passive") : ability.key;
          const showLadder = view.ladders.length > 0;
          const rankCols = view.levelScaled ? 1 : view.ranks;
          return (
            <li
              key={ability.key}
              id={`ability-${ability.key}`}
              className="scroll-mt-24 grid grid-cols-[52px_minmax(0,1fr)] gap-x-4 gap-y-4 border-b border-[var(--color-border-row)] py-5 md:grid-cols-[72px_minmax(0,1fr)_minmax(0,360px)] md:gap-x-6"
            >
              <div className="relative h-[52px] w-[52px] md:h-[72px] md:w-[72px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={assetSrc(ability.icon)}
                  alt=""
                  width={72}
                  height={72}
                  loading="lazy"
                  decoding="async"
                  className={`h-full w-full border object-cover ${
                    ability.key === "R" ? "border-[var(--color-neon-primary)]" : "border-[var(--color-border-hover)]"
                  } bg-[var(--color-bg-elevated)]`}
                />
                <span
                  className={`absolute -bottom-1.5 -right-1.5 inline-flex h-[22px] min-w-[22px] items-center justify-center px-1 font-display text-[13px] font-extrabold uppercase leading-none ${
                    ability.key === "R"
                      ? "bg-[var(--color-neon-primary)] text-[#0b0a10]"
                      : "border border-[var(--color-border-hover)] bg-[var(--color-bg-primary)] text-[var(--color-text-primary)]"
                  }`}
                >
                  {ability.key === "passive" ? "P" : ability.key}
                </span>
              </div>

              <div className="min-w-0">
                <div className="bc-label">{keyLabel}</div>
                <h3 className="mt-1.5 font-display text-[22px] font-extrabold uppercase leading-[1.05] text-[var(--color-text-primary)] md:text-[26px]">
                  {name}
                </h3>
                {(view.damageType || view.cc || view.flags.length > 0) && (
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-display text-[13px] font-bold uppercase leading-none tracking-[.06em]">
                    {view.damageType && (
                      <span className={DAMAGE_TONE[view.damageType] ?? "text-[var(--color-text-secondary)]"}>
                        {td(`damageType.${view.damageType === "true" ? "true" : view.damageType === "physical" ? "physical" : "magic"}`)}
                      </span>
                    )}
                    {view.cc && CC_TYPES.has(view.cc.type) && (
                      <span className="text-[#f5c451]">
                        {td(`cc.${view.cc.type}`)}
                        {view.cc.seconds ? ` ${seconds(abilityNumber(view.cc.seconds, locale))}` : ""}
                      </span>
                    )}
                    {view.flags.map((f) => (
                      <span key={f} className="text-[var(--color-text-muted)]">{flagLabel[f]}</span>
                    ))}
                  </div>
                )}
                {tooltip ? (
                  <GameTooltip entry={tooltip} className="mt-3 max-w-[68ch] text-[15px] text-[var(--color-text-secondary)]" />
                ) : (
                  <p data-game-text className="mt-3 max-w-[68ch] text-[15px] leading-[1.6] text-[var(--color-text-secondary)]">
                    {description}
                  </p>
                )}
                {mayhemChanges[ability.key] && (
                  <div className="mt-3 max-w-[68ch] border-l-2 border-[var(--color-neon-primary)] pl-3">
                    <div className="font-display text-[13px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-neon-primary)]">
                      {tm("abilityTag")}
                    </div>
                    <MayhemChangeList changes={mayhemChanges[ability.key]} lang={locale === "en" ? undefined : "en"} />
                  </div>
                )}
              </div>

              {!tooltip && (showLadder || view.ratios.length > 0 || view.range) && (
                <div data-game-text className="col-span-2 min-w-0 md:col-span-1 md:col-start-3">
                  {showLadder && (
                    <dl
                      className="grid items-center border-t border-[var(--color-border-hover)] [&>div>*]:border-b [&>div>*]:border-[var(--color-border-row)]"
                      style={{ gridTemplateColumns: `minmax(72px,auto) repeat(${rankCols}, minmax(0,1fr))` }}
                    >
                      {!view.levelScaled && view.ranks > 1 && (
                        <div className="contents">
                          <dt className="bc-label py-2 pr-3 text-[var(--color-text-dim)]">{td("rank")}</dt>
                          {Array.from({ length: view.ranks }, (_, i) => (
                            <dd key={i} className="bc-label py-2 text-right">{i + 1}</dd>
                          ))}
                        </div>
                      )}
                      {view.ladders.map((ladder) => (
                        <Ladder
                          key={ladder.key}
                          ladder={ladder}
                          ranks={rankCols}
                          levelScaled={view.levelScaled}
                          label={td(`ladder.${ladder.key}`)}
                          seconds={seconds}
                          locale={locale}
                        />
                      ))}
                    </dl>
                  )}
                  {(view.ratios.length > 0 || view.range) && (
                    <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-[13.5px] font-semibold leading-none">
                      {view.ratios.map((r) => (
                        <span key={r.key} className={r.key === "ap" ? "text-[#7cb4ff]" : r.key === "health" ? "text-[#6ee7a0]" : "text-[#ffad5c]"}>
                          + {td(`ratio.${r.key}`, { value: r.percent })}
                        </span>
                      ))}
                      {view.range && (
                        <span className="text-[var(--color-text-muted)]">
                          {td("ladder.range")} <span className="text-[var(--color-text-secondary)] tabular">{view.range}</span>
                        </span>
                      )}
                    </div>
                  )}
                  {view.levelScaled && showLadder && (
                    <p className="mt-2 text-[12.5px] text-[var(--color-text-muted)]">{td("passiveScales")}</p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-4 max-w-[80ch] text-[12.5px] leading-normal text-[var(--color-text-muted)]">{td("abilitySource")}</p>
    </section>
  );
}
