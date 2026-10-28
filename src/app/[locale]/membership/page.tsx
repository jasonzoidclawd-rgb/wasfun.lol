import type { Metadata } from "next";
import { getStatsProvider, providerMessageKey } from "@/lib/data/stats-provider";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { RedeemForm } from "@/components/membership/AccountClient";
import { ManageBillingButton, MembershipPricing, type ViewerState } from "@/components/membership/MembershipPricing";
import { checkoutEnabled, displayPrices, TRIAL_DAYS } from "@/lib/billing/config";
import { FREE_PLANS_ANON, SIGN_IN_BONUS } from "@/lib/champion-plans/meter";
import { pickActiveMemberEntitlement, type EntitlementRow } from "@/lib/entitlements/core";
import { createClient } from "@/lib/supabase/server";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { CONTACT_EMAIL } from "@/lib/site";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "memberPage" });
  return pageMetadata({ locale, path: "/membership", title: t("metaTitle"), description: t("metaDescription") });
}

type ViewerInfo = {
  viewer: ViewerState;
  hasCustomer: boolean;
  trialEligible: boolean;
  /** latest subscription status, for the checkout-return banner */
  subStatus: string | null;
};

async function readViewer(): Promise<ViewerInfo> {
  const none: ViewerInfo = { viewer: "anon", hasCustomer: false, trialEligible: true, subStatus: null };
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    // Slow or unreachable auth is unknown, not signed out: a member must not be asked to sign in.
    if (!user) return isAuthRetryableFetchError(error) ? { ...none, viewer: "unknown" } : none;
    const [ents, customer, subs] = await Promise.all([
      supabase.from("entitlements").select("kind,status,starts_at,expires_at").eq("user_id", user.id),
      supabase.from("billing_customers").select("user_id").eq("user_id", user.id).maybeSingle(),
      supabase.from("billing_subscriptions").select("status").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(1),
    ]);
    // A failed lookup is unknown, never "free": a member must not be offered a second purchase.
    if (ents.error) return { ...none, viewer: "unknown" };
    const verdict = pickActiveMemberEntitlement((ents.data as EntitlementRow[]) ?? [], new Date());
    const viewer: ViewerState = !verdict.active ? "free" : verdict.entitlement.kind === "member" ? "member" : "trial";
    const latest = ((subs.data as { status: string }[] | null) ?? [])[0] ?? null;
    return { viewer, hasCustomer: !!customer.data, trialEligible: !subs.error && !latest, subStatus: latest?.status ?? null };
  } catch {
    return { ...none, viewer: "unknown" };
  }
}

/**
 * Membership (Broadcast): unlimited plans and no ads. With checkout on, the
 * Member card starts a Stripe Checkout trial; with it off, invite codes are
 * the way in. Money only moves through the signed Stripe webhook.
 */
export default async function MembershipPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ checkout?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { checkout: returned } = await searchParams;
  const t = await getTranslations("memberPage");
  const tm = await getTranslations("membership");
  const { viewer, hasCustomer, trialEligible, subStatus } = await readViewer();
  const signedIn = viewer !== "anon" && viewer !== "unknown";
  const checkout = checkoutEnabled();
  const prices = displayPrices();
  const signed = FREE_PLANS_ANON + SIGN_IN_BONUS;
  const inviteHref = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("wasfun.lol invite request")}`;

  const faqs: [string, string][] = [
    [t("faqPlanQ"), t("faqPlanA", { free: FREE_PLANS_ANON, signed })],
    ...(checkout
      ? ([
          [t("faqTrialQ"), t("faqTrialA", { days: TRIAL_DAYS })],
          [t("faqCancelQ"), t("faqCancelA")],
        ] as [string, string][])
      : ([[t("faqSoonQ"), t("faqSoonA")]] as [string, string][])),
    [t("faqDataQ"), t(providerMessageKey("faqDataA", getStatsProvider()))],
    [t("faqRiotQ"), t("faqRiotA")],
  ];

  return (
    <div className="pb-[72px]">
      {returned === "success" && signedIn && (
        <div role="status" className="mx-auto mt-8 max-w-[1100px] border border-[oklch(0.74_0.19_295_/_0.55)] bg-[var(--color-bg-card)] px-6 py-5">
          <div className="bc-kicker">{subStatus === "trialing" ? t("successKicker") : subStatus === "active" ? t("successKickerPaid") : t("successKickerPending")}</div>
          <div className="mt-2 font-display text-[40px] font-extrabold uppercase leading-[.9] text-[var(--color-text-primary)]">{t("successTitle")}</div>
          <p className="mt-2 text-[15.5px] text-[var(--color-text-secondary)]">{viewer === "member" ? t("successBody") : t("successPending")}</p>
        </div>
      )}
      {returned === "cancel" && (
        <p role="status" className="mx-auto mt-8 max-w-[1100px] text-[15px] text-[var(--color-text-secondary)]">
          {t("cancelNote")}
        </p>
      )}

      <section className="mx-auto max-w-[1100px] pt-[clamp(36px,6vw,72px)] text-center">
        <div className="bc-kicker">{t("kicker")}</div>
        {/* CJK: break at the comma, not mid-phrase (keep-all), and never overflow a narrow phone (anywhere). */}
        <h1 className="mt-3 text-balance font-display text-[clamp(44px,9vw,116px)] font-extrabold uppercase leading-none [overflow-wrap:anywhere] text-[var(--color-text-primary)] [&:is(:lang(zh),:lang(ja),:lang(ko))]:leading-[1.08] [&:is(:lang(zh),:lang(ja),:lang(ko))]:[word-break:keep-all]">
          {t("title")}
        </h1>
        <p className="bc-lead mx-auto mt-[18px] max-w-[600px]">{t("lead", { free: FREE_PLANS_ANON, signed })}</p>
      </section>

      <MembershipPricing
        prices={prices}
        checkout={checkout}
        viewer={viewer}
        trialDays={TRIAL_DAYS}
        trialEligible={trialEligible}
        freePlans={FREE_PLANS_ANON}
        signedInPlans={signed}
      />

      <section className="mx-auto max-w-[1100px] pt-[18px]">
        {viewer === "member" && hasCustomer && (
          <div className="flex flex-wrap items-center gap-4 border-b border-[var(--color-border-default)] py-4">
            <ManageBillingButton label={t("manageBilling")} errorLabel={t("errPortal")} />
            <span className="text-sm text-[var(--color-text-muted)]">{t("manageNote")}</span>
          </div>
        )}

        {/* Everyone who is not a member can use a code here: signed out (sign in first), free, or on a code trial. The Member card's "Have a code?" link points at this section, so it exists whenever that link does. */}
        {viewer !== "member" && viewer !== "unknown" && (
          <div id="code" className="scroll-mt-24 border-b border-[var(--color-border-default)] py-4">
            <div className="bc-link text-[15px]">{t("codeTitle")}</div>
            <div className="mt-3.5 max-w-md">
              {viewer !== "anon" ? (
                <RedeemForm
                  copy={{
                    redeemTitle: "",
                    redeemPlaceholder: tm("redeemPlaceholder"),
                    redeemButton: tm("redeemButton"),
                    redeemSuccess: tm("redeemSuccess"),
                    redeemError: tm("redeemError"),
                    redeemInvalidExpired: tm("redeemInvalidExpired"),
                    redeemAlreadyUsed: tm("redeemAlreadyUsed"),
                    redeemNeedsDevice: tm("redeemNeedsDevice"),
                  }}
                />
              ) : (
                <div className="flex flex-col items-start gap-2.5">
                  <p className="text-[15px] text-[var(--color-text-secondary)]">{t("codeSignIn")}</p>
                  <GoogleSignInButton next="/membership" label={t("signIn")} />
                </div>
              )}
              <a href={inviteHref} className="mt-3 inline-block text-sm text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]">
                {t("requestInvite")}
              </a>
            </div>
          </div>
        )}

        <h2 className="mb-2 mt-11 font-display text-[34px] font-extrabold uppercase leading-none text-[var(--color-text-primary)]">{t("faqTitle")}</h2>
        <div className="border-t border-[var(--color-border-default)]">
          {faqs.map(([q, a]) => (
            <details key={q} className="group border-b border-[var(--color-border-default)]">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between font-display text-[19px] font-bold uppercase leading-[1.2] text-[var(--color-text-primary)] marker:hidden">
                {q}
                <span className="text-[var(--color-text-muted)] group-open:hidden">+</span>
                <span className="hidden text-[var(--color-text-muted)] group-open:inline">−</span>
              </summary>
              <p className="pb-[18px] pt-1 text-[15.5px] leading-[1.55] text-[var(--color-text-secondary)]">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
