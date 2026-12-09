import { getTranslations } from "next-intl/server";
import { localizedName } from "@/lib/i18n/localized-name";
import {
  abilityKeyFor,
  balanceRows,
  formatDelta,
  type BalanceAbilityChange,
  type ChampionModeBalance as Balance,
} from "@/lib/champions/mode-balance";
import type { AbilityProfile } from "@/lib/types";

const TONE = {
  buff: "text-[var(--color-wr-high)]",
  nerf: "text-[var(--color-wr-low)]",
  neutral: "text-[var(--color-text-secondary)]",
} as const;

function ChangeList({ changes, lang }: { changes: BalanceAbilityChange["changes"]; lang?: string }) {
  return (
    <ul data-game-text lang={lang} className="mt-1.5 flex flex-col gap-1 text-[14px] leading-[1.45] text-[var(--color-text-secondary)]">
      {changes.map((c, i) => (
        <li key={i} className={c.depth > 1 ? "pl-4 text-[var(--color-text-muted)]" : undefined}>
          {c.text}
        </li>
      ))}
    </ul>
  );
}

/**
 * Mayhem balance strip (Broadcast), right under the header: the per-champion
 * damage, healing, shielding, tenacity and haste modifiers ARAM: Mayhem runs
 * with, the ARAM value an override replaced, and which abilities Mayhem
 * changes. Game balance from the League of Legends Wiki, never a statistic.
 * A key the wiki and Riot's notes do not agree on is named as unconfirmed, not shown as a number.
 */
export async function ChampionModeBalance({
  championName,
  balance,
  profile,
  locale,
}: {
  championName: string;
  balance: Balance | null;
  profile: AbilityProfile | null;
  locale: string;
}) {
  const t = await getTranslations("champDetail.balance");
  const rows = balance ? balanceRows(balance) : [];
  const abilities = profile?.abilities ?? [];
  const changes = (balance?.abilities ?? []).map((change) => {
    const key = abilityKeyFor(change.ref, abilities);
    const ability = key ? abilities.find((a) => a.key === key) : undefined;
    return { change, key, name: ability ? localizedName(ability, locale) : null };
  });
  const linked = changes.filter((c) => c.key);
  const inline = changes.filter((c) => !c.key);
  const english = locale === "en" ? undefined : "en";
  const masked = balance?.masked ?? [];
  const empty = rows.length === 0 && changes.length === 0 && masked.length === 0;

  return (
    <section aria-labelledby="champion-balance" className="mt-8 border-y border-[var(--color-border-default)]">
      <div className="flex flex-wrap items-stretch">
        <div className="min-w-0 max-w-[340px] flex-[1_1_240px] py-4 pr-6">
          <h2 id="champion-balance" className="font-display text-[15px] font-extrabold uppercase leading-none tracking-[.1em] text-[var(--color-neon-primary)]">
            {t("title")}
          </h2>
          <p className="mt-2 text-[13.5px] leading-[1.45] text-[var(--color-text-muted)]">
            {empty ? t("none", { name: championName }) : t("lead")}
          </p>
          {masked.length > 0 && (
            <p className="mt-2 text-[12.5px] leading-[1.45] text-[var(--color-text-muted)]">
              {t("masked", {
                keys: new Intl.ListFormat(locale, { type: "conjunction" }).format(masked.map((key) => t(`key.${key}`))),
              })}
            </p>
          )}
        </div>
        {rows.length > 0 && (
          <dl className="flex flex-[999_1_auto] flex-wrap">
            {rows.map((row) => (
              <div key={row.key} className="min-w-[118px] flex-1 border-l border-[var(--color-border-row)] px-4 py-4 sm:flex-none sm:px-5">
                <dt className="bc-label whitespace-nowrap">{t(`key.${row.key}`)}</dt>
                <dd className={`mt-2 font-display text-[30px] font-extrabold leading-none tabular ${TONE[row.tone]}`}>
                  {formatDelta(row.delta, row.unit, locale)}
                </dd>
                {row.aramDelta !== null && (
                  <dd className="mt-1.5 text-[12.5px] leading-none text-[var(--color-text-muted)]">
                    {t("aram", { value: formatDelta(row.aramDelta, row.unit, locale) })}
                  </dd>
                )}
              </div>
            ))}
          </dl>
        )}
      </div>

      {(linked.length > 0 || inline.length > 0) && (
        <div className="border-t border-[var(--color-border-row)] py-4">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
            <span className="bc-label">{t("abilityChanges")}</span>
            {linked.map(({ key, name }) => (
              <a
                key={key}
                href={`#ability-${key}`}
                className="inline-flex items-center gap-2 border border-[var(--color-neon-primary)]/60 px-2.5 py-1.5 font-display text-[13px] font-bold uppercase leading-none tracking-[.06em] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-card)]"
              >
                <span className="text-[var(--color-neon-primary)]">{key === "passive" ? "P" : key}</span>
                {name}
              </a>
            ))}
          </div>
          {inline.map(({ change }) => (
            <div key={change.ref} className="mt-3 max-w-[80ch]">
              <div className="font-display text-[14px] font-bold uppercase leading-none tracking-[.06em] text-[var(--color-text-primary)]">
                {change.ref === "General" ? t("general") : <span lang={english}>{change.ref}</span>}
              </div>
              <ChangeList changes={change.changes} lang={english} />
            </div>
          ))}
        </div>
      )}

      {!empty && (
        <p className="border-t border-[var(--color-border-row)] py-3 text-[12px] leading-normal text-[var(--color-text-dim)]">
          {t("rules")} {t("source")}
          {english && changes.length > 0 ? ` ${t("englishNote")}` : ""}
        </p>
      )}
    </section>
  );
}

export { ChangeList as MayhemChangeList };
