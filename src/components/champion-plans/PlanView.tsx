"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { AugmentIcon } from "@/components/augments/AugmentIcon";
import { Delta } from "@/components/ui/broadcast";
import { useChampionPlanMeter } from "@/lib/champion-plans/useMeter";
import { SIGN_IN_BONUS } from "@/lib/champion-plans/meter";
import type { ChampionPlan, PlanRow } from "@/lib/champion-plans/build";

const RARITY_EDGE: Record<string, { bg: string; fg: string; edge: string }> = {
  prismatic: { bg: "rgba(200,150,255,0.15)", fg: "#c896ff", edge: "rgba(200,150,255,0.4)" },
  gold: { bg: "rgba(255,215,0,0.15)", fg: "#ffd700", edge: "rgba(255,215,0,0.4)" },
  silver: { bg: "rgba(148,163,184,0.15)", fg: "#94a3b8", edge: "rgba(148,163,184,0.4)" },
};
const KIT = new Set(["attack", "ability", "cc", "crit", "dot", "haste", "heal_shield", "movement", "on_hit", "tank", "mana"]);
const SKELETON = [
  ["62%", "40%"],
  ["48%", "34%"],
  ["70%", "44%"],
  ["55%", "30%"],
  ["66%", "38%"],
];

/**
 * A champion's plan. Opening it spends one of today's free plans (once per
 * champion per day). Out of free plans, the top pick in each rarity stays
 * open and the rest lock behind sign-in and membership.
 */
export function PlanView({ slug, champion, plan }: { slug: string; champion: string; plan: ChampionPlan }) {
  const t = useTranslations("planMeter");
  const tb = useTranslations("bc");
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

  // Until the meter has spoken, show what everyone may see: the top picks.
  const open = m.has(slug);
  // Locked only once the meter knows the visitor and has nothing left to spend.
  const locked = !!m.viewer && !open && m.left === 0;
  const anon = m.viewer === "anon";

  const why = (r: PlanRow) =>
    r.why.kind === "fits"
      ? t("whyFits", { tags: r.why.tags.map((k) => (KIT.has(k) ? tb(`kitTag.${k}`) : k)).join(", ") })
      : r.why.kind === "strong"
        ? t("whyStrong")
        : t("whyAny");

  const status =
    m.viewer === "member"
      ? t("statusMember")
      : open && m.left !== null
        ? t("statusOpened", { left: m.left, limit: m.limit ?? 0 })
        : t("statusTop");

  return (
    <section className="pb-[72px] pt-7">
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
            <Link href="/membership" className="bc-btn bc-btn-primary">
              {t("goUnlimited")}
            </Link>
          </div>
        </div>
      )}

      <div className="mb-[18px] flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="bc-h2 text-[clamp(30px,3.6vw,42px)]">{t("planFor", { champion, patch: plan.patch })}</h1>
        <span className="font-display text-sm font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-secondary)]">{status}</span>
      </div>

      <div className="grid gap-x-8 gap-y-5 [grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr))]">
        {plan.columns.map((col) => {
          const r = RARITY_EDGE[col.rarity];
          const rows = open ? col.rows : col.rows.slice(0, 1);
          return (
            <div key={col.rarity} className="min-w-0">
              <div className="flex items-center justify-between pb-2.5" style={{ borderBottom: `2px solid ${r.edge}` }}>
                <span className="tier-label" style={{ background: r.bg, color: r.fg, border: `1px solid ${r.edge}` }}>
                  {tb(`rarity.${col.rarity}`)}
                </span>
                <span className="font-display text-xs font-semibold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]">
                  {t("colHead")}
                </span>
              </div>
              {rows.map((a) => (
                <Link
                  key={a.augmentId}
                  href={`/augments/${a.slug}`}
                  className="grid grid-cols-[22px_40px_minmax(0,1fr)_118px] items-center gap-x-3 border-b border-[var(--color-border-row)] py-3 hover:bg-[var(--color-bg-card)]"
                >
                  <span className="font-display text-xl font-extrabold leading-none text-[var(--color-text-muted)]">{a.n}</span>
                  <AugmentIcon src={a.icon} name={a.name} rarity={a.rarity} label={tb(`rarity.${col.rarity}`)} size={40} />
                  <span className="min-w-0">
                    <span className="bc-name block">{a.name}</span>
                    <span className="mt-1 block text-[13px] font-medium leading-[1.3] text-[var(--color-text-secondary)]">{why(a)}</span>
                  </span>
                  <span className="grid grid-cols-[minmax(0,1fr)_40px] items-baseline gap-1.5">
                    <span className="text-right font-display text-[22px] font-extrabold leading-none tabular text-[var(--color-text-primary)]">
                      {a.wr.toFixed(1)}
                      <span className="text-[13px] text-[var(--color-text-muted)]">%</span>
                    </span>
                    <span>
                      <Delta value={a.wrDay} className="text-[13px]" />
                    </span>
                    <span className="col-span-2 text-right font-display text-[13px] font-semibold leading-none tracking-[.04em] tabular text-[var(--color-text-muted)]">
                      {a.pr != null ? t("prShort", { pr: a.pr.toFixed(1) }) : t("prUnlisted")}
                    </span>
                  </span>
                </Link>
              ))}
              {!open && (
                <div className="relative">
                  {SKELETON.slice(0, Math.max(0, col.rows.length - 1)).map(([w1, w2], i) => (
                    <div key={i} className="grid grid-cols-[22px_40px_minmax(0,1fr)_44px] items-center gap-x-3 border-b border-[var(--color-border-row)] py-3">
                      <span className="h-4 bg-[var(--color-border-row)]" />
                      <span className="h-10 w-10 bg-[var(--color-border-row)]" />
                      <span className="flex flex-col gap-[7px]">
                        <span className="h-3 bg-[var(--color-border-default)]" style={{ width: w1 }} />
                        <span className="h-2.5 bg-[var(--color-border-row)]" style={{ width: w2 }} />
                      </span>
                      <span className="h-5 bg-[var(--color-border-row)]" />
                    </div>
                  ))}
                  {locked && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="flex items-center gap-2 border border-[var(--color-border-hover)] bg-[var(--color-bg-primary)] px-3.5 py-[9px] font-display text-[13px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-secondary)]">
                        <span aria-hidden="true" className="h-2 w-2 bg-[var(--color-neon-primary)]" />
                        {t("moreLocked", { count: col.rows.length - 1 })}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-[22px] max-w-[760px] text-[13.5px] font-medium leading-[1.55] text-[var(--color-text-muted)]">{t("footnote", { champion })}</p>

      {toast && (
        <div className="fixed bottom-20 left-1/2 z-[70] max-w-[calc(100vw-32px)] -translate-x-1/2 bg-[var(--color-text-primary)] px-[18px] py-3 font-display text-[15px] font-bold uppercase leading-[1.2] tracking-[.06em] text-[#0b0a10] shadow-[0_12px_32px_rgba(0,0,0,0.5)] md:bottom-7">
          {toast}
        </div>
      )}
    </section>
  );
}
