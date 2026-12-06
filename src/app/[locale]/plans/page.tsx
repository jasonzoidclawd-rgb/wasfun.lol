import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ClientMessages } from "@/components/i18n/ClientMessages";
import { PlansStorefront, type StorefrontPaddle } from "@/components/plans/PlansStorefront";
import { billingProvider, checkoutEnabled } from "@/lib/billing/config";
import { paddleConfig } from "@/lib/billing/paddle";
import { planCatalog } from "@/lib/plans/config";
import { plansEnabled } from "@/lib/plans/flags";
import { pageMetadata } from "@/lib/seo/page-metadata";

// Rendered per request so the flag and prices are read at runtime, not baked in.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "plans" });
  return pageMetadata({ locale, path: "/plans", title: t("title"), description: t("lead") });
}

/**
 * Plans (v3): Free, Member and VIP. Off unless NEXT_PUBLIC_WASFUN_PLANS is "on"
 * and both paid tiers are priced in the environment. Buying needs the Paddle
 * checkout switched on (checkoutEnabled with WASFUN_BILLING_PROVIDER=paddle);
 * Stripe stays on the single Member plan (multi-tier Stripe is frozen).
 */
export default async function PlansPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const catalog = planCatalog();
  if (!plansEnabled() || !catalog) notFound();
  const t = await getTranslations("plans");
  const cfg = billingProvider() === "paddle" ? paddleConfig() : null;
  const paddle: StorefrontPaddle | null = cfg?.clientToken ? { token: cfg.clientToken, environment: cfg.environment, prices: cfg.tiers } : null;

  return (
    <ClientMessages scope="plans">
      <div className="mx-auto max-w-5xl py-8">
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="mt-2 text-[var(--color-text-secondary)]">{t("lead")}</p>
        <PlansStorefront catalog={catalog} checkout={paddle !== null && checkoutEnabled()} paddle={paddle} />
        <p className="mt-6 text-xs text-[var(--color-text-muted)]">{t("freeParity")}</p>
      </div>
    </ClientMessages>
  );
}
