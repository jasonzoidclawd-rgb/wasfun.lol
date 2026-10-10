"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { SynergyPanel } from "@/components/augments/SynergyPanel";
import { Delta } from "@/components/ui/broadcast";
import type { AugmentChange } from "@/lib/augments/broadcast-stats";

export type AugmentListRow = {
  slug: string;
  augmentId: string | null;
  name: string;
  en: string;
  icon: string;
  rarity: string;
  type: string | null;
  kit: string[];
  desc: string;
  /** derived from availability.status on the server (augments/page.tsx) */
  status: "live" | "disabled" | "retired"; // availability.status
  wr: number | null;
  pr: number | null;
  wrDay: number | null;
  prDay: number | null;
  changes: AugmentChange[];
};

const TABS = ["all", "prismatic", "gold", "silver", "retired"] as const;
const PAGE_SIZE = 40;
const SORTS = ["wr", "pr", "name"] as const;
const RARITIES = new Set(["prismatic", "gold", "silver"]);
const KIT = new Set(["attack", "ability", "cc", "crit", "dot", "haste", "heal_shield", "movement", "on_hit", "tank", "mana"]);

/** A rate and its 24H change in fixed columns. */
export function StatCell({ value, day, big = true }: { value: number | null; day: number | null; big?: boolean }) {
  return (
    <span className="grid min-w-0 grid-cols-1 items-baseline gap-x-1.5 sm:grid-cols-[minmax(0,1fr)_42px] lg:grid-cols-[minmax(0,1fr)_48px]">
      <span
        className={`text-right font-display font-extrabold leading-none tabular ${big ? "text-[18px] text-[var(--color-text-primary)] sm:text-[21px] lg:text-[22px]" : "text-[17px] text-[#dcd8e4] sm:text-[19px]"}`}
      >
        {value != null ? (
          <>
            {value.toFixed(1)}
            <span className="text-[11px] text-[var(--color-text-muted)] sm:text-[13px]">%</span>
          </>
        ) : (
          <span className="text-[var(--color-text-muted)]" aria-label="—">—</span>
        )}
      </span>
      <span className="hidden sm:block">
        <Delta value={day} />
      </span>
    </span>
  );
}

export function BroadcastAugmentList({
  rows,
  patch,
  statsOn,
  header,
  fresh,
  ad,
}: {
  rows: AugmentListRow[];
  patch: string | null;
  statsOn: boolean;
  header: React.ReactNode;
  fresh: React.ReactNode;
  ad: React.ReactNode;
}) {
  const t = useTranslations("augList");
  const tb = useTranslations("bc");
  const locale = useLocale();
  const [tab, setTab] = useState<(typeof TABS)[number]>("all");
  const [sort, setSort] = useState<(typeof SORTS)[number]>(statsOn ? "wr" : "name");
  const [q, setQ] = useState("");
  const [kitFilter, setKitFilter] = useState("all");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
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
      .filter((r) => inTab(r) && (kitFilter === "all" || r.kit.includes(kitFilter)) && (!s || `${r.name} ${r.en}`.toLowerCase().includes(s)))
      .sort(sort === "name" || tab === "retired" ? byName : (a, b) => (b[key] ?? -1) - (a[key] ?? -1) || byName(a, b));
  }, [rows, tab, sort, q, kitFilter, locale]);

  const visibleRows = list.slice(0, visibleCount);

  const rarityLabel = (r: string) => (RARITIES.has(r) ? tb(`rarity.${r}`) : r);
  const kitText = (kit: string[]) => kit.map((k) => (KIT.has(k) ? tb(`kitTag.${k}`) : k)).join(" · ");
  const currentChange = (r: AugmentListRow) => r.changes.find((c) => c.patch === patch) ?? null;
  // Keep both rates on phones; reveal 24H deltas in the expanded row instead of squeezing names.
  const grid = statsOn
    ? "grid-cols-[30px_minmax(0,1fr)_62px_58px] gap-x-1.5 sm:grid-cols-[36px_minmax(0,1fr)_116px_106px] sm:gap-x-2.5 lg:grid-cols-[40px_minmax(0,1fr)_148px_132px] lg:gap-x-4"
    : "grid-cols-[30px_minmax(0,1fr)] gap-x-2.5 sm:grid-cols-[36px_minmax(0,1fr)] lg:grid-cols-[40px_minmax(0,1fr)] lg:gap-x-4";

  return (
    <>
      <div className="flex flex-col gap-4 pb-4 pt-6 sm:flex-row sm:items-end sm:justify-between sm:gap-6 md:pt-8">
        <div className="min-w-0">{header}</div>
        <div className="flex w-full shrink-0 flex-col gap-2 sm:w-[260px] lg:w-[300px]">
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setVisibleCount(PAGE_SIZE);
              setOpen(null);
            }}
            placeholder={tb("filterName")}
            aria-label={tb("filterName")}
            className="bc-input w-full"
          />
          <label className="sr-only" htmlFor="augments-kit-filter">{t("filterKit")}</label>
          <select
            id="augments-kit-filter"
            value={kitFilter}
            onChange={(e) => {
              setKitFilter(e.target.value);
              setVisibleCount(PAGE_SIZE);
              setOpen(null);
            }}
            className="bc-input h-[38px] w-full text-[13px]"
          >
            <option value="all">{t("allKits")}</option>
            {Array.from(KIT).map((k) => <option key={k} value={k}>{tb(`kitTag.${k}`)}</option>)}
          </select>
        </div>
      </div>

      <div className="flex flex-col gap-1 border-b border-[var(--color-border-default)] lg:flex-row lg:items-center lg:justify-between lg:gap-x-6">
        <div className="flex max-w-full gap-x-4 overflow-x-auto sm:gap-x-6" role="group" aria-label={t("tabAll")}>
          {TABS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={tab === k}
              onClick={() => {
                setTab(k);
                if (k === "retired") setSort("name");
                else if (tab === "retired") setSort(statsOn ? "wr" : "name");
                setVisibleCount(PAGE_SIZE);
                setOpen(null);
              }}
              className="bc-tab shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-neon-primary)]"
            >
              {k === "all" ? t("tabAll") : k === "retired" ? tb("retired") : rarityLabel(k)} {counts[k]}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-end gap-1 pb-2 lg:py-1.5">
          <span className="mr-1.5 font-display text-[13px] font-bold uppercase tracking-[.1em] text-[var(--color-text-muted)]">{t("sort")}</span>
          {SORTS.filter((k) => (statsOn && tab !== "retired") || k === "name").map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={sort === k}
              onClick={() => { setSort(k); setVisibleCount(PAGE_SIZE); setOpen(null); }}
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

      <section id="augments-results" className="pb-5 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pb-2 pt-1">
          <span aria-live="polite" className="font-display text-[13px] font-semibold uppercase leading-[1.3] tracking-[.1em] text-[var(--color-text-muted)]">
            {t("displayedCount", { visible: visibleRows.length, total: list.length })}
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
              <span className="bc-label grid grid-cols-1 gap-x-1.5 sm:grid-cols-[minmax(0,1fr)_42px] lg:grid-cols-[minmax(0,1fr)_48px]">
                <span className="text-right text-[var(--color-text-primary)]">{tb("wr")}</span>
                <span className="hidden sm:block">{tb("day")}</span>
              </span>
              <span className="bc-label grid grid-cols-1 gap-x-1.5 sm:grid-cols-[minmax(0,1fr)_42px] lg:grid-cols-[minmax(0,1fr)_48px]">
                <span className="text-right text-[var(--color-text-primary)]">{tb("pr")}</span>
                <span className="hidden sm:block">{tb("day")}</span>
              </span>
            </>
          )}
        </div>

        {list.length === 0 && <p className="py-10 text-base text-[var(--color-text-muted)]">{t("noMatch")}</p>}

        {visibleRows.map((r) => {
          const isOpen = open === r.slug;
          const change = currentChange(r);
          const retired = r.status !== "live";
          const meta = retired
            ? r.status === "disabled" // availability.status, derived per patch
              ? t("metaDisabled")
              : t("metaRetired")
            : statsOn && r.wr == null
              ? t("metaNoStats")
              : [r.type ? t(`type_${r.type}`) : null, kitText(r.kit) || t("anyChampion")].filter(Boolean).join(" · ");
          return (
            <div key={r.slug} className="aug-row border-b border-[var(--color-border-row)]">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : r.slug)}
                className={`grid min-h-[56px] w-full items-center py-1.5 text-left hover:bg-[var(--color-bg-card)] sm:min-h-[60px] sm:py-2 ${grid} ${isOpen ? "bg-[var(--color-bg-card)]" : ""}`}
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
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="bc-name block min-w-0 max-w-full line-clamp-2 text-[16px] sm:line-clamp-1 sm:text-[18px]">{r.name}</span>
                    {change && !retired && (
                      <span className="border border-[oklch(0.74_0.19_295_/_0.6)] px-1.5 py-0.5 font-display text-[11px] font-bold uppercase leading-none tracking-[.08em] text-[var(--color-neon-primary)]">
                        {change.patch} {tb(`kind.${change.kind}`)}
                      </span>
                    )}
                  </span>
                  <span className={`mt-[3px] block truncate text-[12px] font-medium leading-[1.25] sm:text-[12.5px] ${statsOn && !retired && r.wr == null ? "text-[var(--color-text-secondary)]" : "text-[var(--color-text-muted)]"}`}>
                    {meta}
                  </span>
                </span>
                {statsOn && (
                  <>
                    <StatCell value={r.wr} day={r.wrDay} />
                    <StatCell value={r.pr} day={r.prDay} big={false} />
                  </>
                )}
              </button>

              {isOpen && (
                <div className="flex flex-wrap gap-x-10 gap-y-4 pb-5 pt-1.5 md:pl-14">
                  <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-4">
                    {statsOn && !retired && (r.wrDay != null || r.prDay != null) && (
                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-[var(--color-text-secondary)] sm:hidden">
                        {r.wrDay != null && <span>{tb("wr")} {tb("day")}: <Delta value={r.wrDay} /></span>}
                        {r.prDay != null && <span>{tb("pr")} {tb("day")}: <Delta value={r.prDay} /></span>}
                      </div>
                    )}
                    {r.desc && <p className="text-[15.5px] leading-[1.55] text-[#dcd8e4]">{r.desc}</p>}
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
                        {retired ? t("synRetired") : t("synNoStats")}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {visibleRows.length < list.length && (
          <div className="flex flex-wrap items-center justify-center gap-3 border-b border-[var(--color-border-default)] py-6">
            <button
              type="button"
              aria-controls="augments-results"
              onClick={() => setVisibleCount((n) => Math.min(n + PAGE_SIZE, list.length))}
              className="bc-btn bc-btn-primary"
            >
              {t("loadMore", { count: Math.min(PAGE_SIZE, list.length - visibleRows.length) })}
            </button>
            <button
              type="button"
              aria-controls="augments-results"
              onClick={() => setVisibleCount(list.length)}
              className="bc-btn bc-btn-ghost"
            >
              {t("showAll")}
            </button>
          </div>
        )}
      </section>
      {/* One optional ad placement after the useful data, never between the controls and results. */}
      {ad && list.length > 0 ? <div className="mx-auto w-full max-w-[970px]">{ad}</div> : null}
    </>
  );
}

const KIND_STYLE: Record<string, { fg: string; edge: string }> = {
  balance: { fg: "var(--color-neon-primary)", edge: "oklch(0.74 0.19 295 / 0.6)" },
  bugfix: { fg: "#dcd8e4", edge: "#5d566b" },
  hotfix: { fg: "#ff8c00", edge: "rgba(255,140,0,0.5)" },
  update: { fg: "#b9b3c6", edge: "#3a3448" },
};

function ChangeCard({ c, locale }: { c: AugmentChange; locale: string }) {
  const t = useTranslations("augList");
  const tb = useTranslations("bc");
  const k = KIND_STYLE[c.kind] ?? KIND_STYLE.update;
  const date = c.date
    ? new Date(`${c.date}T12:00:00Z`).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    : null;
  return (
    <div className="border border-[var(--color-border-hover)] bg-[var(--color-bg-secondary)]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--color-border-default)] px-3 py-[9px]">
        <span className="border px-[7px] py-[3px] font-display text-[11.5px] font-bold uppercase leading-none tracking-[.1em]" style={{ color: k.fg, borderColor: k.edge }}>
          {c.patch} · {tb(`kind.${c.kind}`)}
        </span>
        <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{date ? t("released", { date }) : t("patchN", { patch: c.patch })}</span>
        {c.url && (
          <a href={c.url} target="_blank" rel="noopener noreferrer" className="bc-link ml-auto text-[12.5px]">
            {t("riotNotes")}
          </a>
        )}
      </div>
      {c.lines.length > 0 ? (
        <div className="py-2">
          {c.lines.map((ln, i) => (
            <div key={i}>
              {ln.before && (
                <div className="grid grid-cols-[30px_minmax(0,1fr)] items-baseline bg-[rgba(239,68,68,0.12)] text-[#ffb4b4]">
                  <span className="py-[5px] text-center font-mono text-sm font-bold">−</span>
                  <span className="py-[5px] pr-3 text-[14.5px] font-medium leading-[1.45]">{ln.before}</span>
                </div>
              )}
              {ln.after && (
                <div className="grid grid-cols-[30px_minmax(0,1fr)] items-baseline bg-[rgba(34,197,94,0.12)] text-[#a3ecbd]">
                  <span className="py-[5px] text-center font-mono text-sm font-bold">+</span>
                  <span className="py-[5px] pr-3 text-[14.5px] font-medium leading-[1.45]">{ln.after}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="px-3 py-2.5 text-[13.5px] leading-normal text-[var(--color-text-muted)]">{t("noDiffLines")}</p>
      )}
    </div>
  );
}
