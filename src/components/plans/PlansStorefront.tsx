"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { UpgradeQuote } from "@/lib/billing/paddle-handlers";
import { confirmUpgrade, startPurchase, upgradePrice } from "./purchase";
import { PLAN_FEATURES, type PlanCatalog, type PlanTier } from "@/lib/plans/config";
import { marketCheckoutProfile } from "@/lib/plans/market-rails";
import { refreshPlan, useCountry, usePlan, useSignedIn } from "@/lib/plans/usePlan";
import type { PaddleEnvironment, PaddleInterval, PaidTier } from "@/lib/billing/paddle";

export type StorefrontPaddle = {
  token: string;
  environment: PaddleEnvironment;
  /** Paddle price ids by tier and interval (public: Paddle.js sends them from the browser anyway) */
  prices: Record<PaidTier, Record<PaddleInterval, string | null>>;
};

const INTERVALS: PaddleInterval[] = ["month", "year", "pass30d"];
const configured = (tier: PlanTier, i: PaddleInterval) => (i === "month" ? tier.monthly : i === "year" ? tier.yearly : tier.pass30d);

/**
 * /plans for buying (monetization phase M5): the interval toggle (the 30-day
 * pass first where the market favours it), Member and VIP through
 * /api/billing/checkout, Member to VIP through /api/billing/upgrade, and the
 * prepaid code box. Prices shown are Paddle's localized PricePreview for the
 * visitor's country when Paddle answers, else the configured prices.
 */
export function PlansStorefront({ catalog, checkout, paddle }: { catalog: PlanCatalog; checkout: boolean; paddle: StorefrontPaddle | null }) {
  const t = useTranslations("plans");
  const locale = useLocale();
  const plan = usePlan();
  const signedIn = useSignedIn();
  const country = useCountry();
  const market = marketCheckoutProfile(country, locale);
  const paid = catalog.tiers.filter((x) => x.id !== "free");
  const offered = INTERVALS.filter((i) => paid.some((x) => configured(x, i) !== null));
  const [chosen, setChosen] = useState<PaddleInterval | null>(null);
  const interval: PaddleInterval = chosen ?? (market.passFirst && offered.includes("pass30d") ? "pass30d" : offered.includes("year") ? "year" : "month");
  const [localized, setLocalized] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<PaidTier | null>(null);
  const [note, setNote] = useState<{ tier: PaidTier; text: string } | null>(null);
  const [quote, setQuote] = useState<UpgradeQuote | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const canBuy = checkout && market.checkoutAvailable && paddle !== null;

  useEffect(() => {
    if (!canBuy || !paddle || !country) return;
    const ids = Object.values(paddle.prices).flatMap((byInterval) => Object.values(byInterval)).filter((id): id is string => !!id);
    if (ids.length === 0) return;
    let live = true;
    (async () => {
      try {
        const { initializePaddle } = await import("@paddle/paddle-js");
        const p = await initializePaddle({ token: paddle.token, environment: paddle.environment });
        if (!p) return;
        const preview = await p.PricePreview({ items: ids.map((priceId) => ({ priceId, quantity: 1 })), address: { countryCode: country } });
        const out: Record<string, string> = {};
        for (const line of preview.data.details.lineItems) out[line.price.id] = line.formattedTotals.total;
        if (live) setLocalized(out);
      } catch {
        // configured prices stay on screen
      }
    })();
    return () => {
      live = false;
    };
  }, [canBuy, paddle, country]);

  const money = new Intl.NumberFormat(locale, { style: "currency", currency: catalog.currency });
  const priceText = (tier: PlanTier): string | null => {
    const n = configured(tier, interval);
    if (n === null) return null;
    const id = tier.id === "free" ? null : paddle?.prices[tier.id][interval];
    const shown = (id && localized[id]) || money.format(n);
    return interval === "month" ? t("perMonth", { price: shown }) : interval === "year" ? t("perYearOnly", { price: shown }) : t("perPass", { price: shown });
  };

  const buy = async (tier: PaidTier, confirmed?: UpgradeQuote) => {
    if (busy || submitted || (confirmed && (tier !== "vip" || confirmed.interval !== interval))) return;
    setBusy(tier);
    setNote(null);
    const result = confirmed ? await confirmUpgrade(confirmed) : await startPurchase(tier, interval, locale);
    setQuote("quote" in result ? result.quote : null);
    if ("upgraded" in result) {
      setSubmitted(true);
      setNote({ tier, text: t("upgraded") });
      setTimeout(refreshPlan, 4000);
    } else if ("error" in result) {
      const conflict = result.error === "pass-conflict" || result.error === "interval-mismatch";
      const changed = confirmed || result.error === "subscription-changed";
      setNote({ tier, text: conflict ? t("termConflict") : changed ? t("upgradeChanged") : t("failed") });
    }
    setBusy(null);
  };

  const redeem = <RedeemBox key="redeem" signedIn={signedIn} />;

  return (
    <>
      {market.redeemFirst && redeem}
      {!market.checkoutAvailable && <p className="mt-4 text-sm text-[var(--color-text-secondary)]">{t("redeemOnly")}</p>}
      {offered.length > 1 && (
        <div className="mt-6 inline-flex border border-[var(--color-border-hover)]" role="radiogroup" aria-label={t("title")}>
          {offered.map((i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={interval === i}
              disabled={busy !== null || submitted}
              onClick={() => { setQuote(null); setNote(null); setChosen(i); }}
              className={`min-h-11 px-4 text-sm font-semibold ${interval === i ? "bg-[var(--color-neon-primary)] text-[#0b0a10]" : "text-[var(--color-text-secondary)]"}`}
            >
              {i === "month" ? t("intervalMonth") : i === "year" ? t("intervalYear") : t("intervalPass")}
            </button>
          ))}
        </div>
      )}
      {interval === "pass30d" && <p className="mt-2 text-xs text-[var(--color-text-muted)]">{t("passNote")}</p>}
      <ul className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-3" role="list">
        {catalog.tiers.map((tier) => {
          const price = tier.id === "free" ? t("free") : priceText(tier);
          const held = plan === tier.id || (plan === "vip" && tier.id === "member");
          return (
            <li key={tier.id} className="glass-card flex min-w-0 flex-col p-5" data-plan={tier.id}>
              <h2 className="text-xl font-bold">{t(`name_${tier.id}`)}</h2>
              <p className="mt-1 font-semibold">{price ?? "—"}</p>
              <ul className="mt-4 flex-1 space-y-2 text-sm" role="list">
                {PLAN_FEATURES[tier.id].map((f) => (
                  <li key={f}>• {t(`features.${f}`)}</li>
                ))}
              </ul>
              {tier.id !== "free" && (
                <div className="mt-5">
                  {held ? (
                    <p className="min-h-11 content-center text-sm font-semibold text-[var(--color-neon-primary)]">{plan === tier.id ? t("currentPlan") : t("includedInVip")}</p>
                  ) : !checkout ? (
                    <button type="button" disabled className="min-h-11 w-full rounded-lg border border-[var(--color-border-hover)] px-4 text-sm text-[var(--color-text-muted)]">
                      {t("notOnSale")}
                    </button>
                  ) : !canBuy || price === null ? null : signedIn === false ? (
                    <Link href={{ pathname: "/account", query: { next: "/plans" } }} className="bc-btn bc-btn-ghost inline-flex min-h-11 w-full items-center justify-center">
                      {t("signInToBuy")}
                    </Link>
                  ) : tier.id === "vip" && quote && quote.interval === interval && signedIn ? (
                    <div className="space-y-3">
                      <p id="vip-quote" role="status" className="text-sm">
                        {t("reviewUpgrade", {
                          now: upgradePrice(quote.dueNow, quote.currency, locale),
                          renewal: t(interval === "month" ? "perMonth" : "perYearOnly", {
                            price: upgradePrice(quote.recurring, quote.currency, locale),
                          }),
                        })}
                      </p>
                      <button type="button" disabled={busy !== null} aria-describedby="vip-quote"
                        onClick={() => buy("vip", quote)} className="bc-btn min-h-11 w-full disabled:opacity-60">
                        {busy ? t("busy") : t("confirmUpgrade")}
                      </button>
                      <button type="button" disabled={busy !== null} onClick={() => setQuote(null)}
                        className="bc-btn bc-btn-ghost min-h-11 w-full">
                        {t("cancelUpgrade")}
                      </button>
                    </div>
                  ) : submitted ? null : (
                    <button
                      type="button"
                      disabled={busy !== null || signedIn !== true || quote !== null}
                      onClick={() => buy(tier.id as PaidTier)}
                      data-plan-buy={`${tier.id}-${interval}`}
                      className="bc-btn min-h-11 w-full disabled:opacity-60"
                    >
                      {busy === tier.id ? t("busy") : tier.id === "vip" && plan === "member" && interval !== "pass30d" ? t("upgrade") : t("buy", { plan: t(`name_${tier.id}`) })}
                    </button>
                  )}
                  {note?.tier === tier.id && <p className="mt-2 text-sm" role="status">{note.text}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {canBuy && market.wallets.length > 0 && (
        <p className="mt-4 text-xs text-[var(--color-text-muted)]">
          {t("paysWith")}: {market.wallets.join(" · ")}
        </p>
      )}
      {!market.redeemFirst && redeem}
    </>
  );
}

/** The prepaid code box: SHA-256-hashed codes minted by scripts/mint_prepaid_codes.ts, redeemed by POST /api/invites/redeem. */
function RedeemBox({ signedIn }: { signedIn: boolean | null }) {
  const t = useTranslations("plans");
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  return (
    <section className="glass-card mt-6 p-5" data-redeem>
      <h2 className="font-bold">{t("redeemTitle")}</h2>
      {signedIn === false ? (
        <Link href={{ pathname: "/account", query: { next: "/plans" } }} className="bc-btn bc-btn-ghost mt-3 inline-flex min-h-11 items-center">
          {t("signInToBuy")}
        </Link>
      ) : (
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!code.trim()) return;
            setState("busy");
            try {
              const res = await fetch("/api/invites/redeem", {
                method: "POST",
                headers: { "content-type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ code: code.trim().toUpperCase() }),
              });
              setState(res.ok ? "done" : "failed");
              if (res.ok) refreshPlan();
            } catch {
              setState("failed");
            }
          }}
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-label={t("redeemTitle")}
            autoComplete="off"
            spellCheck={false}
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--color-border-hover)] bg-transparent px-3 font-mono text-sm"
          />
          <button type="submit" disabled={state === "busy" || signedIn !== true} className="bc-btn min-h-11 disabled:opacity-60">
            {t("redeemCta")}
          </button>
        </form>
      )}
      {state === "done" && <p className="mt-2 text-sm" role="status">{t("redeemDone")}</p>}
      {state === "failed" && <p className="mt-2 text-sm text-[#ff8a94]" role="status">{t("redeemFailed")}</p>}
    </section>
  );
}
