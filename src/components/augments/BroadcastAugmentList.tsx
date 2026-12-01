"use client";

import { useEntityAliases } from "@/lib/aliases/use-aliases";
import { searchMatches } from "@/lib/aliases/entity-aliases";
import { Fragment, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { GameText } from "@/components/augments/GameText";
import type { TooltipValue } from "@/lib/game-tooltips/data";
import { ChangeCard } from "@/components/augments/ChangeCard";
import { SynergyPanel } from "@/components/augments/SynergyPanel";
import { ChangeBadge, Delta, DeltaHead } from "@/components/ui/broadcast";
import { LetterChip } from "@/components/grades/LetterChip";
import { noCurrentStatsKey } from "@/lib/augments/availability";
import type { AugmentChange } from "@/lib/augments/broadcast-stats";
import { byRate } from "@/lib/augments/list-order";
import type { TierLetter } from "@/lib/stats/tier-letter";
import { formatDecimal } from "@/lib/i18n/format-decimal";

export type AugmentListRow = {
  slug: string;
  augmentId: string | null;
  name: string;
  en: string;
  icon: string;
  rarity: string;
  type: string | null;
  kit: string[];
  /** champions a champion-restricted augment goes to; null when any champion gets it */
  onlyFor: number | null;
  desc: string;
  /** cross-checked numbers for the description's slots (the augment's `description_values`) */
  descValues?: Record<string, TooltipValue>;
  /** derived from availability.status on the server (augments/page.tsx) */
  status: "live" | "disabled" | "retired" | "unseen"; // availability.status; "unseen": live there, but in none of this patch's games the source measured
  wr: number | null;
  pr: number | null;
  wrDay: number | null;
  prDay: number | null;
  /** measured on fewer games than the "not enough data" floor: dimmed and ranked last */
  thin: boolean;
  /** no statistics row yet, and the catalog dates the augment to the current patch (never guessed from the missing stats) */
  fresh?: boolean;
  /** the provider's tier across all champions, S+ to C (tag metadata); null when it gave none or the row is not live */
  letter: TierLetter | null;
  outlined: boolean;
  changes: AugmentChange[];
  /** started or stopped appearing in this patch's games with no word in Riot's notes (lib/augments/pool-shifts) */
  shift?: { direction: "joined" | "left"; timing: "patch" | "hotfix" } | null;
};

const TABS = ["all", "prismatic", "gold", "silver", "retired"] as const;
const SORTS = ["wr", "pr", "name"] as const;
/** The in-flow ad break follows this many rows (layout B). */
const AD_AFTER_ROWS = 24;
/** Further breaks follow these many rows, 80 apart. */
const MORE_ADS_AFTER_ROWS = [104, 184];
const RARITIES = new Set(["prismatic", "gold", "silver"]);
const KIT = new Set(["attack", "ability", "cc", "crit", "dot", "haste", "heal_shield", "movement", "on_hit", "tank", "mana"]);

/** A rate and its change since the previous update in fixed columns. */
export function StatCell({ value, day, big = true, title }: { value: number | null; day: number | null; big?: boolean; title?: string | null }) {
  const locale = useLocale();
  return (
    <span className="grid grid-cols-[minmax(0,1fr)_38px] items-baseline gap-x-2 md:grid-cols-[minmax(0,1fr)_48px]">
      <span
        className={`text-right font-display font-extrabold leading-none tabular ${big ? "text-[22px] text-[var(--color-text-primary)]" : "text-[19px] font-bold text-[#dcd8e4]"}`}
      >
        {value != null ? (
          <>
            {formatDecimal(value, 1, locale)}
            <span className="text-[13px] text-[var(--color-text-muted)]">%</span>
          </>
        ) : (
          <span className="text-[var(--color-text-muted)]" aria-label="—">—</span>
        )}
      </span>
      <span>
        <Delta value={day} title={title ?? undefined} />
      </span>
    </span>
  );
}

export function BroadcastAugmentList({
  rows,
  patch,
  source,
  statsOn,
  deltaTitle,
  header,
  featured,
  fresh,
  ad,
  moreAds,
}: {
  rows: AugmentListRow[];
  patch: string | null;
  /** the statistics provider's name */
  source: string;
  statsOn: boolean;
  /** "Change since the previous update, Oct 25"; null when no change was measured */
  deltaTitle: string | null;

  header: React.ReactNode;
  /** between the header and the tabs: the newest augments */
  featured?: React.ReactNode;
  fresh: React.ReactNode;
  ad: React.ReactNode;
  /** further breaks down the long list, in order */
  moreAds?: React.ReactNode[];
}) {
  const t = useTranslations("augList");
  const tb = useTranslations("bc");
  const tp = useTranslations("pick");
  const locale = useLocale();
  const [tab, setTab] = useState<(typeof TABS)[number]>("all");
  const [sort, setSort] = useState<(typeof SORTS)[number]>(statsOn ? "wr" : "name");
  const [q, setQ] = useState("");
  const aliases = useEntityAliases(q.trim() !== "");
  const [open, setOpen] = useState<string | null>(null);

  const counts = useMemo(() => {
    const live = rows.filter((r) => r.status === "live");
    return {
      all: live.length,
      prismatic: live.filter((r) => r.rarity === "prismatic").length,
      gold: live.filter((r) => r.rarity === "gold").length,
      silver: live.filter((r) => r.rarity === "silver").length,
      retired: rows.length - live.length,
    };
  }, [rows]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const inTab = (r: AugmentListRow) =>
      tab === "retired" ? r.status !== "live" : r.status === "live" && (tab === "all" || r.rarity === tab);
    const byName = (a: AugmentListRow, b: AugmentListRow) => a.name.localeCompare(b.name, locale);
    const key = sort === "pr" ? "pr" : "wr";
    return rows
      .filter((r) => inTab(r) && (!s || searchMatches(s, [r.name, r.en], aliases.augments[r.slug])))
      .sort(sort === "name" || tab === "retired" ? byName : (a, b) => byRate(key)(a, b) || byName(a, b));
  }, [rows, tab, sort, q, locale, aliases.augments]);

  const rarityLabel = (r: string) => (RARITIES.has(r) ? tb(`rarity.${r}`) : r);
  const kitText = (kit: string[]) => kit.map((k) => (KIT.has(k) ? tb(`kitTag.${k}`) : k)).join(" · ");
  const currentChange = (r: AugmentListRow) => r.changes.find((c) => c.patch === patch) ?? null;
  const grid = statsOn
    ? "grid-cols-[30px_minmax(0,1fr)_92px_84px] gap-x-2.5 md:grid-cols-[40px_minmax(0,1fr)_150px_130px] md:gap-x-4"
    : "grid-cols-[30px_minmax(0,1fr)] gap-x-2.5 md:grid-cols-[40px_minmax(0,1fr)] md:gap-x-4";

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6 pb-6 pt-[clamp(32px,5vw,52px)]">
        <div>{header}</div>
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(null);
          }}
          placeholder={tb("filterName")}
          aria-label={tb("filterName")}
          className="bc-input w-[260px] max-w-full"
        />
      </div>

      {featured && <div className="pb-8">{featured}</div>}

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-[var(--color-border-default)]">
        <div className="flex flex-wrap gap-x-6" role="group" aria-label={t("tabAll")}>
          {TABS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={tab === k}
              onClick={() => {
                setTab(k);
                setOpen(null);
              }}
              className="bc-tab"
            >
              {k === "all" ? t("tabAll") : k === "retired" ? t("tabNotInGames") : rarityLabel(k)} {counts[k]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 py-1.5">
          <span className="mr-1.5 font-display text-[13px] font-bold uppercase tracking-[.1em] text-[var(--color-text-muted)]">{t("sort")}</span>
          {SORTS.filter((k) => statsOn || k === "name").map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={sort === k}
              onClick={() => setSort(k)}
              className={`h-[30px] border px-2.5 font-display text-[13px] font-bold uppercase leading-none tracking-[.08em] ${
                sort === k
                  ? "border-[var(--color-neon-primary)] bg-[var(--color-neon-primary)] text-[#0b0a10]"
                  : "border-[var(--color-border-hover)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              }`}
            >
              {t(`sort_${k}`)}
            </button>
          ))}
        </div>
      </div>

      <section className="pb-[72px] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pb-3.5 pt-2">
          <span className="font-display text-[13px] font-semibold uppercase leading-[1.3] tracking-[.1em] text-[var(--color-text-muted)]">
            {t("count", { count: list.length })}
            {statsOn && tab !== "retired" && <> · {t("acrossAll")}</>}
          </span>
          {fresh}
        </div>

        <div
          className={`sticky top-[60px] z-[5] grid items-end border-b border-[var(--color-border-hover)] bg-[var(--color-bg-primary)] pb-[9px] pt-2.5 ${grid}`}
        >
          <span />
          <span className="bc-label">{t("colAugment")}</span>
          {statsOn && (
            <>
              <span className="bc-label grid grid-cols-[minmax(0,1fr)_38px] gap-x-2 md:grid-cols-[minmax(0,1fr)_48px]">
                <span className="text-right text-[var(--color-text-primary)]">{tb("wr")}</span>
                <DeltaHead title={deltaTitle} />
              </span>
              <span className="bc-label grid grid-cols-[minmax(0,1fr)_38px] gap-x-2 md:grid-cols-[minmax(0,1fr)_48px]">
                <span className="text-right text-[var(--color-text-primary)]">{tb("pr")}</span>
                <DeltaHead title={deltaTitle} />
              </span>
            </>
          )}
        </div>

        {list.length === 0 && <p className="py-10 text-base text-[var(--color-text-muted)]">{t("noMatch")}</p>}

        {list.slice(0, AD_AFTER_ROWS).map((r) => row(r))}
        {/* Layout B: the break follows the first rows, never above the list, and
            sits outside the row arrays so re-sorting never reloads it. */}
        {list.length > 0 && <div className="mx-auto max-w-[970px] py-4">{ad}</div>}
        {list.slice(AD_AFTER_ROWS, MORE_ADS_AFTER_ROWS[0]).map((r) => row(r))}
        {/* The list runs to a few hundred rows: a break every 80 rows, and only with 20 or more rows after it. */}
        {MORE_ADS_AFTER_ROWS.map((at, i) => (
          <Fragment key={at}>
            {list.length >= at + 20 && moreAds?.[i]}
            {list.slice(at, MORE_ADS_AFTER_ROWS[i + 1]).map((r) => row(r))}
          </Fragment>
        ))}
      </section>
    </>
  );

  function row(r: (typeof list)[number]) {
    const isOpen = open === r.slug;
    const change = currentChange(r);
    const retired = r.status !== "live";
    const meta = retired
      ? r.status === "disabled" // availability.status, derived per patch
        ? t("metaDisabled")
        : r.status === "unseen"
          ? t("metaUnseen", { source })
          : t("metaRetired")
      : statsOn && r.wr == null
        ? r.fresh
          ? t("metaNew")
          : t("metaNoStats")
        : statsOn && r.thin
          ? t("metaThin")
          : [r.type ? t(`type_${r.type}`) : null, [kitText(r.kit), r.onlyFor ? t("onlyChampions", { count: r.onlyFor }) : ""].filter(Boolean).join(" · ") || t("anyChampion")].filter(Boolean).join(" · ");
    return (
      <div key={r.slug} className="aug-row border-b border-[var(--color-border-row)]">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setOpen(isOpen ? null : r.slug)}
          className={`grid min-h-[60px] w-full items-center py-2 text-left hover:bg-[var(--color-bg-card)] ${grid} ${isOpen ? "bg-[var(--color-bg-card)]" : ""} ${statsOn && r.thin ? "opacity-50" : ""}`}
        >
          <span className="md:hidden">
            <AugmentIcon src={r.icon} name={r.name} rarity={r.rarity} label={rarityLabel(r.rarity)} retired={retired} size={30}
              note={change ? tb("changedNote", { kind: tb(`kind.${change.kind}`), patch: change.patch }) : null} />
          </span>
          <span className="hidden md:block">
            <AugmentIcon src={r.icon} name={r.name} rarity={r.rarity} label={rarityLabel(r.rarity)} retired={retired} size={40}
              note={change ? tb("changedNote", { kind: tb(`kind.${change.kind}`), patch: change.patch }) : null} />
          </span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2">
              {statsOn && !retired && r.letter && (
                <LetterChip
                  letter={r.letter}
                  thin={r.outlined}
                  size="sm"
                  label={tp(r.outlined ? "gradeLabelThin" : "gradeLabel", { letter: r.letter })}
                />
              )}
              <span className="bc-name">{r.name}</span>
              {change && !retired && (
                <ChangeBadge kind={change.kind}>
                  {change.patch} {tb(`kind.${change.kind}`)}
                </ChangeBadge>
              )}
              {statsOn && r.shift && (
                <span title={t(r.shift.direction === "joined" ? "shiftJoined" : "shiftLeft", { source })}>
                  <ChangeBadge kind="hotfix">
                    {patch} {r.shift.timing === "hotfix" ? tb("kind.hotfix") : t("shiftBadge")}
                  </ChangeBadge>
                </span>
              )}
            </span>
            <span className={`mt-[3px] block text-[12.5px] font-medium leading-[1.25] ${statsOn && !retired && r.wr == null ? "text-[var(--color-text-secondary)]" : "text-[var(--color-text-muted)]"}`}>
              {meta}
            </span>
          </span>
          {statsOn && (
            <>
              <StatCell value={r.wr} day={r.wrDay} title={deltaTitle} />
              <StatCell value={r.pr} day={r.prDay} big={false} title={deltaTitle} />
            </>
          )}
        </button>
        {/* The row is a button, so its page link lives beside it: in the HTML for crawlers and
            keyboard users while the row is closed (the open panel shows its own link). */}
        {!isOpen && (
          <Link href={`/augments/${r.slug}`} className="sr-only focus:not-sr-only bc-link text-[13px]">
            {r.name}
          </Link>
        )}

        {isOpen && (
          <div className="flex flex-wrap gap-x-10 gap-y-4 pb-5 pt-1.5 md:pl-14">
            <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-4">
              {r.desc && (
                <p className="text-[15.5px] leading-[1.55] text-[#dcd8e4]">
                  <GameText text={r.desc} values={r.descValues} />
                </p>
              )}
              {r.changes.map((c) => (
                <ChangeCard key={`${c.patch}-${c.kind}`} c={c} locale={locale} />
              ))}
              <Link href={`/augments/${r.slug}`} className="bc-link text-[13px]">
                {t("details")}
              </Link>
            </div>
            <div className="min-w-0 flex-[1_1_320px]">
              {!retired && statsOn && r.augmentId ? (
                <SynergyPanel augmentId={r.augmentId} name={r.name} wr={r.wr} />
              ) : (
                <p className="text-[14.5px] leading-normal text-[var(--color-text-secondary)]">
                  {retired && r.status !== "unseen" ? t(noCurrentStatsKey(r.status === "disabled" /* availability.status */)) : t("synNoStats")}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
}
