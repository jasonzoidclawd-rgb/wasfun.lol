"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { providerMessageKey, type StatsProvider } from "@/lib/data/stats-provider-shared";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { Delta } from "@/components/ui/broadcast";
import { useChampionPlanMeter } from "@/lib/champion-plans/useMeter";
import { SIGN_IN_BONUS } from "@/lib/champion-plans/meter";
import { comparePlanRows, type ChampionPlan, type PlanRow } from "@/lib/champion-plans/build";
import { compactCount } from "@/lib/stats/compact-count";
import { formatDecimal } from "@/lib/i18n/format-decimal";

const RARITY_EDGE: Record<string, { bg: string; fg: string; edge: string }> = {
  prismatic: { bg: "rgba(200,150,255,0.15)", fg: "#c896ff", edge: "rgba(200,150,255,0.4)" },
  gold: { bg: "rgba(255,215,0,0.15)", fg: "#ffd700", edge: "rgba(255,215,0,0.4)" },
  silver: { bg: "rgba(148,163,184,0.15)", fg: "#94a3b8", edge: "rgba(148,163,184,0.4)" },
};
const KIT = new Set(["attack", "ability", "cc", "crit", "dot", "haste", "heal_shield", "movement", "on_hit", "tank", "mana"]);
const k = compactCount;

/**
 * A champion's plan. WR/PR stay public for every offered augment: the
 * champion's own, switchable to one pick, when the plan's scope is "champion";
 * each augment's all-champion value otherwise.
 * Opening a daily plan unlocks the fit rationale for the full ranked list;
 * the top pick's rationale remains visible even when the meter is exhausted.
 */
export function PlanView({ slug, champion, plan, provider }: { slug: string; champion: string; plan: ChampionPlan; provider: Pick<StatsProvider, "id" | "name" | "perChampionAugmentWr"> }) {
  const t = useTranslations("planMeter");
  const tb = useTranslations("bc");
  const tc = useTranslations("champion");
  const locale = useLocale();
  const own = plan.scope === "champion";
  const [pick, setPick] = useState<string | null>(null);
  // One pick re-ranks each column by the champion's numbers at that pick; an
  // augment never taken at that pick is not offered there and drops out.
  const columns = useMemo(() => {
    const collator = new Intl.Collator(locale);
    return plan.columns.map((col) => ({
      rarity: col.rarity,
      rows: col.rows
        .map((r) => {
          const cell = !pick ? { wr: r.wr, pr: r.pr, games: r.games } : (r.stages[pick] ?? { wr: null, pr: null, games: null });
          return { r, ...cell, name: r.name };
        })
        .sort((a, b) => (pick ? comparePlanRows(a, b, plan.minGames, collator) : a.r.n - b.r.n)),
    }));
  }, [plan, pick, locale]);
  const hasDelta = columns.some((c) =>
    c.rows.some((x) => (x.r.wrDay != null && Number.isFinite(x.r.wrDay)) || (x.r.prDay != null && Number.isFinite(x.r.prDay))),
  );
  const chip = (active: boolean) =>
    `h-9 border px-3 font-display text-[13px] font-bold uppercase leading-none tracking-[.06em] transition-colors ${
      active
        ? "border-[var(--color-neon-primary)] text-[var(--color-text-primary)]"
        : "border-[var(--color-border-hover)] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
    }`;
  const m = useChampionPlanMeter();
  const [toast, setToast] = useState<string | null>(null);
  const tried = useRef(false);
  const { viewer, open: spend, left: leftNow } = m;

  // Opening the page spends a free plan once the meter knows the visitor. A
  // spend writes the meter store, which re-renders this view as open.
  useEffect(() => {
    if (tried.current || !viewer) return;
    tried.current = true;
    const r = spend(slug);
    if (!r?.spent) return;
    const left = leftNow === null ? 0 : leftNow - 1;
    // Not cleared on re-render: the spend itself re-renders this view.
    setTimeout(() => setToast(left > 0 ? t("toastLeft", { left }) : t("toastLast")), 0);
    setTimeout(() => setToast(null), 2800);
  }, [viewer, spend, leftNow, slug, t]);

  // The statistics table is always public. The meter controls only the
  // explanatory rationale below each row.
  const open = m.has(slug);
  // Locked only once the meter knows the visitor and has nothing left to spend.
  const locked = !!m.viewer && !open && m.left === 0;
  const anon = m.viewer === "anon";

  // The per-champion augment WR claim is made only when the feed proves that semantics.
  const wrNote =
    provider.perChampionAugmentWr === "global-copy"
      ? t("wrNote_globalCopy")
      : provider.perChampionAugmentWr === "champion-specific"
        ? t("wrNote_championSpecific", { source: provider.name })
        : "";
  const footnote = own
    ? [
        t(plan.reasons === "empirical" ? "footnoteChampionEmpirical" : "footnoteChampion", { champion, source: provider.name, min: plan.minGames }),
        t("poolNote", { champion, source: provider.name }),
      ].join(/^(zh|ja)/.test(locale) ? "" : " ")
    : t(providerMessageKey("footnote", provider), { champion, wrNote }).replace(/ {2,}/g, " ");

  const why = ({ why: w }: PlanRow) => {
    switch (w.kind) {
      case "fits":
        return t("whyFits", { tags: w.tags.map((k) => (KIT.has(k) ? tb(`kitTag.${k}`) : k)).join(", ") });
      case "strong":
        return t("whyStrong");
      case "any":
        return t("whyAny");
      case "bestPick":
        return t("whyBestPick", { champion, pick: w.pick });
      case "better":
        return t("whyBetter", { champion });
      case "worse":
        return t("whyWorse", { champion });
      case "par":
        return t("whyPar", { champion });
      case "rare":
        return t("whyRare", { champion });
    }
  };

  const status =
    m.viewer === "member"
      ? t("statusMember")
      : open && m.left !== null
        ? t("statusOpened", { left: m.left, limit: m.limit ?? 0 })
        : t("statusStats");

  return (
    // Game counts show only on the champion's own provider numbers (rendered-HTML lint exception).
    <section data-provider-counts={own ? "" : undefined} className="pb-[72px] pt-7">
      {locked && (
        <div className="mb-7 flex flex-wrap items-center justify-between gap-x-8 gap-y-[18px] border border-[oklch(0.74_0.19_295_/_0.55)] bg-[var(--color-bg-card)] px-6 py-[22px]">
          <div className="flex-[1_1_360px]">
            <div className="font-display text-[30px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">
              {t("lockTitle", { used: Math.min(m.opened.length, m.limit ?? 0), limit: m.limit ?? 0 })}
            </div>
            <div className="mt-2 text-[15.5px] leading-normal text-[var(--color-text-secondary)]">
              {anon ? t("lockBodyAnon", { bonus: SIGN_IN_BONUS }) : t("lockBody")}
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {anon && (
              <Link href="/account" className="bc-btn bc-btn-ghost">
                {t("signInFor", { bonus: SIGN_IN_BONUS })}
              </Link>
            )}
            <Link href="/account#plans" className="bc-btn bc-btn-primary">
              {t("goUnlimited")}
            </Link>
          </div>
        </div>
      )}

      <div className="mb-[18px] flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="bc-h2 text-[clamp(30px,3.6vw,42px)]">{t("planFor", { champion, patch: plan.patch })}</h1>
        <span className="font-display text-sm font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-secondary)]">{status}</span>
      </div>

      {own && plan.picks.length > 0 && (
        <div className="mb-5 flex flex-wrap gap-1.5" role="group" aria-label={tc("augTableAllPicks")}>
          <button type="button" className={chip(pick === null)} aria-pressed={pick === null} onClick={() => setPick(null)}>
            {tc("augTableAllPicks")}
          </button>
          {plan.picks.map((p) => (
            <button key={p} type="button" className={chip(pick === p)} aria-pressed={pick === p} onClick={() => setPick(p)}>
              {tc("pickStagesPick", { pick: p })}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-x-8 gap-y-5 [grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr))]">
        {columns.map((col) => {
          const r = RARITY_EDGE[col.rarity];
          // The ranked rows are the pool (champion scope: the augments the
          // provider measured on this champion). Only an augment with no
          // number at all (new, not yet measured) folds below them; one
          // measured overall but not at the chosen pick is left out.
          const rows = col.rows.filter((x) => x.wr != null);
          const unseen = col.rows.filter((x) => x.r.wr == null);
          return (
            <div key={col.rarity} className="min-w-0">
              {/* A column runs to dozens of rows, so its rarity and size stay
                  on screen. Offset by the sticky navbar, below it in z-order. */}
              <div
                className="sticky top-[60px] z-[5] flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-[var(--color-bg-primary)] pb-2.5 pt-3"
                style={{ borderBottom: `2px solid ${r.edge}` }}
              >
                <span className="tier-label" style={{ background: r.bg, color: r.fg, border: `1px solid ${r.edge}` }}>
                  {tb(`rarity.${col.rarity}`)}
                </span>
                <span className="flex flex-wrap items-baseline gap-x-2.5 font-display text-xs font-semibold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
                  <span>{t("offered", { count: rows.length + unseen.length })}</span>
                  <span className="hidden md:inline">{t(hasDelta ? "colHead" : "colHeadOwn")}</span>
                </span>
              </div>
              {rows.map(({ r: a, wr, pr, games }, i) => {
                const n = i + 1;
                const showWhy = open || n === 1;
                const low = own && games !== null && games < plan.minGames;
                return (
                  <Link
                    key={a.augmentId}
                    href={`/augments/${a.slug}`}
                    className={`grid grid-cols-[26px_40px_minmax(0,1fr)] items-center gap-x-3 border-b border-[var(--color-border-row)] py-3 hover:bg-[var(--color-bg-card)] md:grid-cols-[26px_40px_minmax(0,1fr)_auto] ${low ? "opacity-50" : ""}`}
                  >
                    <span className="text-right font-display text-xl font-extrabold leading-none tabular text-[var(--color-text-muted)]">{n}</span>
                    <AugmentIcon src={a.icon} name={a.name} rarity={a.rarity} label={tb(`rarity.${col.rarity}`)} size={40} />
                    <span className="min-w-0">
                      <span className="bc-name block">{a.name}</span>
                      {own && games !== null && (
                        <span className="block text-[12.5px] font-medium leading-[1.3] text-[var(--color-text-muted)] tabular">
                          {tc("pickStagesGames", { games: k(games, locale) })}
                        </span>
                      )}
                      {/* A metered row simply has no rationale. The one locked
                          banner above is the only upgrade prompt on the page. */}
                      {showWhy && (
                        <span className="mt-1 block text-[13px] font-medium leading-[1.3] text-[var(--color-text-secondary)]">
                          {why(a)}
                        </span>
                      )}
                      {/* "Seen" is the source's appearance value for this
                          champion+augment pair with no published denominator:
                          its own labelled quantity, never relabelled as PR. */}
                      {a.seen != null && (
                        <span
                          title={tb("seenScope")}
                          className="mt-1.5 inline-flex items-baseline gap-x-1.5 border border-[var(--color-border-hover)] px-1.5 py-0.5 leading-none"
                        >
                          <span className="font-display text-[10px] font-bold uppercase tracking-[.08em] text-[var(--color-text-muted)]">
                            {tb("seen")}
                          </span>
                          <span className="font-display text-[12px] font-bold tabular-nums text-[var(--color-text-secondary)]">
                            {formatDecimal(a.seen, 1, locale)}
                            <span className="text-[10px] text-[var(--color-text-muted)]">%</span>
                          </span>
                        </span>
                      )}
                    </span>
                    <span
                      className={`col-start-3 mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 md:col-start-4 md:mt-0 md:grid md:items-baseline md:gap-y-1.5 ${
                        hasDelta ? "md:grid-cols-[auto_68px_40px] md:gap-x-1.5" : "md:grid-cols-[auto_68px] md:gap-x-2"
                      }`}
                    >
                      <span className="inline-flex items-baseline gap-x-1.5 md:contents">
                        <span className="whitespace-nowrap font-display text-[11px] font-bold uppercase tracking-[.08em] text-[var(--color-text-muted)]">{tb("wr")}</span>
                        <span className="whitespace-nowrap text-right font-display text-[22px] font-extrabold leading-none tabular text-[var(--color-text-primary)]">
                          {wr != null && (
                            <>
                              {formatDecimal(wr, 1, locale)}
                              <span className="text-[13px] text-[var(--color-text-muted)]">%</span>
                            </>
                          )}
                        </span>
                        {hasDelta && (
                          <span className={a.wrDay != null && Number.isFinite(a.wrDay) ? undefined : "hidden md:block"}>
                            <Delta value={a.wrDay} className="text-[13px]" />
                          </span>
                        )}
                      </span>
                      <span className="inline-flex items-baseline gap-x-1.5 md:contents">
                        <span className="whitespace-nowrap font-display text-[11px] font-bold uppercase tracking-[.08em] text-[var(--color-text-muted)]">{tb("pr")}</span>
                        <span className="whitespace-nowrap text-right font-display text-[18px] font-bold leading-none tabular text-[var(--color-text-secondary)]">
                          {pr != null ? (
                            <>
                              {formatDecimal(pr, 1, locale)}
                              <span className="text-[12px] text-[var(--color-text-muted)]">%</span>
                            </>
                          ) : (
                            <span className="text-[var(--color-text-muted)]">—</span>
                          )}
                        </span>
                        {hasDelta && (
                          <span className={a.prDay != null && Number.isFinite(a.prDay) ? undefined : "hidden md:block"}>
                            <Delta value={a.prDay} className="text-[12px]" />
                          </span>
                        )}
                      </span>
                    </span>
                  </Link>
                );
              })}
              {unseen.length > 0 && (
                <details className="group border-b border-[var(--color-border-row)] py-3">
                  <summary className="cursor-pointer list-none text-[13.5px] font-medium leading-[1.4] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] [&::-webkit-details-marker]:hidden">
                    <span className="mr-1.5 inline-block transition-transform group-open:rotate-90" aria-hidden>›</span>
                    {t("unseenGlobal", { count: unseen.length })}
                  </summary>
                  <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2.5">
                    {unseen.map(({ r: a }) => (
                      <li key={a.augmentId}>
                        <Link href={`/augments/${a.slug}`} className="inline-flex items-center gap-2 text-[13.5px] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">
                          <AugmentIcon src={a.icon} name={a.name} rarity={a.rarity} label={tb(`rarity.${col.rarity}`)} size={24} />
                          {a.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-[22px] max-w-[760px] text-[13.5px] font-medium leading-[1.55] text-[var(--color-text-muted)]">{footnote}</p>

      {toast && (
        <div className="fixed bottom-20 left-1/2 z-[70] max-w-[calc(100vw-32px)] -translate-x-1/2 bg-[var(--color-text-primary)] px-[18px] py-3 font-display text-[15px] font-bold uppercase leading-[1.2] tracking-[.06em] text-[#0b0a10] shadow-[0_12px_32px_rgba(0,0,0,0.5)] md:bottom-7">
          {toast}
        </div>
      )}
    </section>
  );
}
