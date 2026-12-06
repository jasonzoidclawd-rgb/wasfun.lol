"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { formatDecimal } from "@/lib/i18n/format-decimal";
import { plansEnabled } from "@/lib/plans/flags";
import type { ComboRow } from "@/lib/api/member-depth";
import type { PickRound } from "@/lib/augments/augment-champions";

export type DepthState<T> = { status: "loading" } | { status: "failed" } | { status: "ok"; data: T };

/** Fetch a member route once the plan says member or vip; nothing is asked otherwise. */
export function useMemberDepth<T>(url: string, member: boolean): DepthState<T> | null {
  const [state, setState] = useState<DepthState<T> | null>(null);
  useEffect(() => {
    if (!member) return;
    let cancelled = false;
    fetch(url, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: T) => { if (!cancelled) setState({ status: "ok", data }); })
      .catch(() => { if (!cancelled) setState({ status: "failed" }); });
    return () => { cancelled = true; };
  }, [url, member]);
  return member ? (state ?? { status: "loading" }) : null;
}

const pct = (v: number, locale: string) => `${formatDecimal(v, 1, locale)}%`;
const signed = (v: number, locale: string) => `${v > 0 ? "+" : ""}${formatDecimal(v, 1, locale)}`;

/** What a free visitor sees where member depth would be: one card pointing at /plans. */
export function MemberUpsell({ name }: { name: string }) {
  const t = useTranslations("memberDepth");
  if (!plansEnabled()) return null;
  return (
    <aside data-track-section="member-upsell" className="mt-6 max-w-[640px] border border-[var(--color-border-default)] bg-[var(--color-bg-card)] px-4 py-3.5">
      <p className="font-display text-[15px] font-bold uppercase tracking-[.06em] text-[var(--color-text-primary)]">{t("teaserTitle")}</p>
      <p className="mt-1 text-[14px] leading-snug text-[var(--color-text-secondary)]">{t("teaserBody", { name })}</p>
      <Link href="/plans" className="bc-btn bc-btn-primary mt-3 inline-flex h-9 items-center px-4 text-sm">{t("cta")}</Link>
    </aside>
  );
}

export function HighRankLine({ wr, delta }: { wr: number; delta: number | null }) {
  const t = useTranslations("memberDepth");
  const locale = useLocale();
  return (
    <p className="flex items-baseline gap-2 font-display text-[13px] font-bold uppercase tracking-[.06em]">
      <span className="text-[var(--color-text-muted)]">{t("highRank")}</span>
      <span className="tabular text-[var(--color-text-secondary)]">{pct(wr, locale)}</span>
      {delta !== null && <span className="tabular text-[var(--color-text-muted)]">{t("vsAll", { delta: signed(delta, locale) })}</span>}
    </p>
  );
}

export function PickRounds({ rounds }: { rounds: PickRound[] }) {
  const t = useTranslations("memberDepth");
  const locale = useLocale();
  if (!rounds.length) return null;
  const maxShare = Math.max(1, ...rounds.map((r) => r.share));
  return (
    <div className="max-w-[640px]">
      <h3 className="font-display text-[18px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">{t("rounds")}</h3>
      <div className="mt-3 grid grid-cols-[auto_1fr_auto] items-center gap-x-4 px-3 font-display text-[11px] font-bold uppercase tracking-[.1em] text-[var(--color-text-muted)]">
        <span className="min-w-[4.5em]" />
        <span>{t("roundsShare")}</span>
        <span className="text-right">WR</span>
      </div>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {rounds.map((r) => (
          <li key={r.pick} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 border border-[var(--color-border-default)] bg-[var(--color-bg-card)] px-3 py-2.5">
            <span className="min-w-[4.5em] font-display text-[13px] font-bold uppercase tracking-[.08em] text-[var(--color-text-primary)]">{t("pick", { pick: r.pick })}</span>
            <span className="flex items-center gap-2.5">
              <span className="relative h-2 flex-1 bg-[var(--color-border-default)]">
                <span className="absolute inset-y-0 left-0 bg-[var(--color-text-muted)]" style={{ width: `${Math.min(100, (r.share / maxShare) * 100)}%` }} />
              </span>
              <span className="w-[3.2em] text-right font-display text-[14px] font-bold tabular text-[var(--color-text-secondary)]">{formatDecimal(r.share, 0, locale)}%</span>
            </span>
            <span className="w-[4em] text-right font-display text-[15px] font-bold tabular text-[var(--color-text-primary)]">{r.wr == null ? "—" : pct(r.wr, locale)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ComboLetters({ combos, linkTo }: { combos: ComboRow[]; linkTo: "champions" | "augments" }) {
  const t = useTranslations("memberDepth");
  if (!combos.length) return null;
  return (
    <div className="max-w-[720px]">
      <h3 className="font-display text-[18px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">{t("combos")}</h3>
      <ul className="mt-3 flex flex-wrap gap-2">
        {combos.map((c) => {
          const slug = linkTo === "champions" ? c.champion : c.augment;
          return (
            <li key={slug} className="flex items-center gap-2 border border-[var(--color-border-default)] bg-[var(--color-bg-card)] px-2.5 py-1.5 text-[13.5px]">
              <span className={`font-display font-extrabold ${c.tier === "C" ? "text-rose-300" : "text-[var(--color-text-primary)]"}`}>{c.tier}</span>
              <Link href={`/${linkTo}/${slug}`} className="text-[var(--color-text-secondary)] hover:underline">{c.name}</Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[12.5px] leading-normal text-[var(--color-text-muted)]">{t("combosNote")}</p>
    </div>
  );
}

export function DepthStatus({ state }: { state: DepthState<unknown> }) {
  const t = useTranslations("memberDepth");
  if (state.status === "loading") return <p className="text-[13px] text-[var(--color-text-muted)]">{t("loading")}</p>;
  if (state.status === "failed") return <p className="text-[13px] text-rose-300">{t("failed")}</p>;
  return null;
}
