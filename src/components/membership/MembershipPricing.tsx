"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import type { DisplayPrices, Interval } from "@/lib/billing/config";

export type ViewerState = "anon" | "free" | "member";

/** POST to a billing route and follow the Stripe URL it returns. */
export async function goToStripe(route: "checkout" | "portal", body: Record<string, string>): Promise<string | null> {
  try {
    const res = await fetch(`/api/billing/${route}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (res.ok && data.url) {
      window.location.assign(data.url);
      return null;
    }
    return data.error ?? "error";
  } catch {
    return "network";
  }
}

export function ManageBillingButton({ label, errorLabel }: { label: string; errorLabel: string }) {
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(false);
          if (await goToStripe("portal", { locale })) {
            setBusy(false);
            setErr(true);
          }
        }}
        className="bc-btn bc-btn-ghost disabled:opacity-60"
      >
        {label}
      </button>
      {err && <p className="mt-2 text-sm text-[#ff8a94]">{errorLabel}</p>}
    </>
  );
}

/**
 * Membership pricing (Broadcast): the yearly/monthly toggle, the Free and
 * Member cards, and the one call to action that fits the visitor — sign in,
 * start the trial (Stripe Checkout), or manage an existing membership.
 * Prices come from the environment; with checkout off the Member card says
 * paid membership opens soon and invite codes are the way in.
 */
export function MembershipPricing({
  prices,
  checkout,
  viewer,
  trialDays,
  freePlans,
  signedInPlans,
}: {
  prices: DisplayPrices;
  checkout: boolean;
  viewer: ViewerState;
  trialDays: number;
  freePlans: number;
  signedInPlans: number;
}) {
  const t = useTranslations("memberPage");
  const locale = useLocale();
  const [interval, setInterval] = useState<Interval>("year");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const money = (n: number) =>
    new Intl.NumberFormat(locale, { style: "currency", currency: prices.currency, ...(n === 0 ? { maximumFractionDigits: 0 } : {}) }).format(n);
  const priced = checkout && prices.month !== null && prices.year !== null;
  const save = priced ? Math.round((1 - prices.year! / (12 * prices.month!)) * 100) : 0;
  const price = priced ? (interval === "year" ? prices.year! : prices.month!) : null;

  const start = async () => {
    setBusy(true);
    setError(null);
    const err = await goToStripe("checkout", { interval, locale });
    if (err) {
      setBusy(false);
      setError(err === "already-member" ? t("errAlready") : t("errCheckout"));
    }
  };

  return (
    <>
      {priced && (
        <div className="mt-7 flex justify-center">
          <div className="inline-flex border border-[var(--color-border-hover)]" role="radiogroup" aria-label={t("billing")}>
            {(["year", "month"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={interval === k}
                onClick={() => setInterval(k)}
                className={`h-10 px-5 font-display text-[15px] font-bold uppercase leading-none tracking-[.08em] ${
                  interval === k ? "bg-[var(--color-neon-primary)] text-[#0b0a10]" : "text-[var(--color-text-secondary)]"
                }`}
              >
                {k === "year" ? (save > 0 ? t("yearlySave", { save }) : t("yearly")) : t("monthly")}
              </button>
            ))}
          </div>
        </div>
      )}

      <section className="mx-auto grid max-w-[1100px] gap-4 pt-8 [grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr))]">
        <div className="flex flex-col border border-[var(--color-border-default)] bg-[var(--color-bg-secondary)] p-7">
          <div className="font-display text-[15px] font-bold uppercase leading-none tracking-[.12em] text-[var(--color-text-secondary)]">{t("freeTitle")}</div>
          <div className="mt-3.5 font-display text-[64px] font-extrabold leading-none text-[var(--color-text-primary)]">{money(0)}</div>
          <div className="mt-1.5 text-sm text-[var(--color-text-muted)]">{t("freeNote")}</div>
          <ul className="mt-6 flex flex-col gap-3 border-t border-[var(--color-border-default)] pt-5 text-[15.5px] font-medium leading-[1.4] text-[#dcd8e4]">
            <li>{t("freePlans", { free: freePlans, signed: signedInPlans })}</li>
            <li>{t("freeStats")}</li>
            <li>{t("freeTools")}</li>
            <li className="text-[var(--color-text-muted)]">{t("freeAds")}</li>
          </ul>
        </div>

        <div className="flex flex-col border border-[var(--color-neon-primary)] bg-[var(--color-bg-card)] p-7">
          <div className="flex items-center justify-between">
            <span className="font-display text-[15px] font-bold uppercase leading-none tracking-[.12em] text-[var(--color-neon-primary)]">{t("memberTitle")}</span>
            {priced && (
              <span className="font-display text-[13px] font-bold uppercase leading-none tracking-[.1em] text-[var(--color-text-secondary)]">
                {t("trialChip", { days: trialDays })}
              </span>
            )}
          </div>
          {price !== null ? (
            <>
              <div className="mt-3.5 flex items-baseline gap-2">
                <span className="font-display text-[64px] font-extrabold leading-none text-[var(--color-text-primary)]">{money(price)}</span>
                <span className="font-display text-lg font-bold uppercase leading-none tracking-[.06em] text-[var(--color-text-muted)]">
                  {interval === "year" ? t("perYear") : t("perMonth")}
                </span>
              </div>
              <div className="mt-1.5 text-sm text-[var(--color-text-secondary)]">
                {interval === "year" ? t("yearNote", { month: money(Math.round((prices.year! / 12) * 100) / 100) }) : t("monthNote")}
              </div>
            </>
          ) : (
            <>
              <div className="mt-3.5 font-display text-[40px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">{t("soonTitle")}</div>
              <div className="mt-1.5 text-sm text-[var(--color-text-secondary)]">{t("soonNote")}</div>
            </>
          )}
          <ul className="mt-6 flex flex-col gap-3 border-t border-[var(--color-border-hover)] pt-5 text-[15.5px] font-medium leading-[1.4] text-[var(--color-text-primary)]">
            <li>{t("memberPlans")}</li>
            <li>{t("memberAds")}</li>
            <li>{t("memberSynergy")}</li>
            <li>{t("memberAdvisor")}</li>
          </ul>

          <div className="mt-7">
            {viewer === "member" ? (
              <div className="border border-[var(--color-border-hover)] p-3.5 text-center font-display text-base font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-primary)]">
                {t("youreMember")}
              </div>
            ) : priced && viewer === "anon" ? (
              <div className="flex flex-col items-start gap-2">
                <GoogleSignInButton next="/membership" label={t("signInToStart")} />
                <p className="text-[13px] text-[var(--color-text-muted)]">{t("signInWhy")}</p>
              </div>
            ) : priced ? (
              <button type="button" disabled={busy} onClick={start} className="bc-btn bc-btn-primary h-[50px] w-full text-lg disabled:opacity-60">
                {busy ? t("starting") : t("startTrial", { days: trialDays })}
              </button>
            ) : (
              <a href="#code" className="bc-btn bc-btn-ghost w-full">
                {t("haveCode")}
              </a>
            )}
            {error && <p className="mt-2 text-sm text-[#ff8a94]">{error}</p>}
          </div>
          {priced && viewer !== "member" && <p className="mt-3 text-[13px] leading-normal text-[var(--color-text-muted)]">{t("trialFine", { days: trialDays })}</p>}
        </div>
      </section>
    </>
  );
}
