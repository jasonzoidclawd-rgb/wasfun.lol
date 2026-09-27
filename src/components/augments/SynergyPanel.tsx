"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { SynergyResponse } from "@/lib/api/synergy";

const COLS = "grid grid-cols-[minmax(0,1fr)_60px_58px_52px] gap-x-2.5";

function Lock() {
  return (
    <span aria-hidden="true" className="relative inline-block h-3 w-2.5 flex-none">
      <span className="absolute left-[1.5px] top-0 h-[6.5px] w-[7px] rounded-t border-[1.5px] border-b-0 border-current" />
      <span className="absolute bottom-0 left-0 h-[7px] w-2.5 rounded-[1.5px] bg-current" />
    </span>
  );
}

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

/**
 * Synergy (members): the champions that win significantly more with this
 * augment. Loaded from the gated API when a row opens. Non-members see the
 * real count over blurred rows whose champions and numbers are made up.
 */
export function SynergyPanel({ augmentId, name, wr }: { augmentId: string; name: string; wr: number | null }) {
  const t = useTranslations("augList");
  const locale = useLocale();
  const [data, setData] = useState<SynergyResponse | "off" | "error" | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/augments/synergy?id=${encodeURIComponent(augmentId)}&locale=${encodeURIComponent(locale)}`, { credentials: "same-origin" })
      .then((r) => (r.status === 503 ? "off" : r.ok ? r.json() : "error"))
      .then((d) => live && setData(d))
      .catch(() => live && setData("error"));
    return () => {
      live = false;
    };
  }, [augmentId, locale]);

  if (data === "off") return null;
  if (data === "error")
    return <p className="text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{t("synError")}</p>;
  const wrText = wr != null ? wr.toFixed(1) : "—";
  const locked = !!data && data.available && !data.member;

  return (
    <div>
      <div className="mb-3.5 flex flex-col gap-1.5">
        <div className="flex items-center gap-2.5">
          <span className="font-display text-[21px] font-extrabold uppercase leading-none tracking-[.03em] text-[var(--color-text-primary)]">
            {t("synTitle")}
          </span>
          <span className="flex items-center gap-1.5 border border-[oklch(0.74_0.19_295_/_0.55)] bg-[oklch(0.74_0.19_295_/_0.14)] px-2 py-1 font-display text-[11.5px] font-bold uppercase leading-none tracking-[.12em] text-[oklch(0.86_0.1_295)]">
            {locked && <Lock />}
            {t("synMembers")}
          </span>
        </div>
        <span className="text-[13.5px] font-medium leading-[1.4] text-[var(--color-text-secondary)]">{t("synSub", { name })}</span>
      </div>

      {data === null && <p className="text-[14.5px] text-[var(--color-text-muted)]">{t("synLoading")}</p>}

      {data && !data.available && (
        <p className="text-[14.5px] leading-normal text-[var(--color-text-secondary)]">
          {data.reason === "no-champion-rates" ? t("synNoChampionRates") : t("synNoStats")}
        </p>
      )}

      {data && data.available && data.member && (
        data.rows.length === 0 ? (
          <p className="text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{t("synNone", { name, wr: wrText })}</p>
        ) : (
          <>
            <Header />
            {data.rows.map((c) => (
              <Link key={c.slug} href={`/champions/${c.slug}`} className={`${COLS} min-h-11 items-center border-b border-[var(--color-border-row)] py-1 hover:bg-[var(--color-bg-card-hover)]`}>
                <span className="flex min-w-0 items-center gap-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.icon} alt="" width={28} height={28} className="h-7 w-7 flex-none bg-[#1f1b2a]" />
                  <span className="truncate font-display text-[15px] font-bold uppercase leading-[1.1] text-[var(--color-text-primary)]">{c.name}</span>
                </span>
                <span className="text-right font-display text-[19px] font-extrabold leading-none tabular">{c.wr.toFixed(1)}<span className="text-xs text-[var(--color-text-muted)]">%</span></span>
                <span className="bc-delta up"><span className="g" aria-hidden="true">▲</span>{c.lift.toFixed(1)}</span>
                <span className="text-right font-display text-[13.5px] font-semibold leading-none text-[var(--color-text-secondary)] tabular">{k(c.games)}</span>
              </Link>
            ))}
            <p className="mt-2.5 text-[12.5px] leading-normal text-[var(--color-text-muted)]">{t("synNote", { name, wr: wrText })}</p>
          </>
        )
      )}

      {data && data.available && !data.member && (
        data.count === 0 ? (
          <p className="text-[14.5px] leading-normal text-[var(--color-text-secondary)]">{t("synNone", { name, wr: wrText })}</p>
        ) : (
          <>
            <Header />
            <div className="relative overflow-hidden">
              <div aria-hidden="true" className="pointer-events-none select-none opacity-90 blur-[5px]">
                {data.teaser.map((c, i) => (
                  <div key={i} className={`${COLS} min-h-11 items-center border-b border-[var(--color-border-row)] py-1`}>
                    <span className="flex min-w-0 items-center gap-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={c.icon} alt="" width={28} height={28} className="h-7 w-7 flex-none bg-[#1f1b2a]" />
                      <span className="truncate font-display text-[15px] font-bold uppercase text-[var(--color-text-primary)]">{c.name}</span>
                    </span>
                    <span className="text-right font-display text-[19px] font-extrabold">{c.wr.toFixed(1)}%</span>
                    <span className="font-display text-sm font-bold text-[var(--color-wr-high)]">▲ {c.lift.toFixed(1)}</span>
                    <span className="text-right font-display text-[13.5px] font-semibold text-[var(--color-text-secondary)]">{k(c.games)}</span>
                  </div>
                ))}
              </div>
              <span aria-hidden="true" className="syn-sheen" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[oklch(0.74_0.19_295_/_0.6)] bg-[rgba(11,10,16,0.85)] text-[#e9ddff] shadow-[0_0_16px_oklch(0.74_0.19_295_/_0.35)]">
                  <Lock />
                </span>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border border-[oklch(0.74_0.19_295_/_0.4)] bg-[linear-gradient(100deg,oklch(0.74_0.19_295_/_0.14),oklch(0.74_0.19_295_/_0.02)_70%)] px-4 py-3.5">
              <div className="flex min-w-0 flex-[1_1_180px] items-baseline gap-2.5">
                <span className="font-display text-[38px] font-extrabold leading-[.9] tabular text-[var(--color-text-primary)]">{data.count}</span>
                <span className="text-[14.5px] font-medium leading-[1.35] text-[#dcd8e4]">{t("synLockText", { count: data.count, name })}</span>
              </div>
              <Link href="/membership" className="bc-btn bc-btn-primary h-10 px-4 text-[14.5px]">
                {t("synUnlock")}
              </Link>
            </div>
          </>
        )
      )}
    </div>
  );

  function Header() {
    return (
      <div className={`${COLS} border-b border-[var(--color-border-hover)] pb-[7px] font-display text-[11.5px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-muted)]`}>
        <span>{t("synChampion")}</span>
        <span className="text-right text-[var(--color-text-primary)]">WR</span>
        <span>{t("synVsAll")}</span>
        <span className="text-right">{t("synGames")}</span>
      </div>
    );
  }
}
