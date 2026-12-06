"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { plansEnabled } from "@/lib/plans/flags";

/**
 * Our own promo in a primary ad slot where AdSense cannot load (Mainland
 * China: Google's ad domain is blocked there). It fills the box the slot has
 * already reserved, so it never shifts the page, and it loads nothing from
 * Google. It points at /plans once plans are on, else at the overlay.
 */
export function HousePromoSlot({ placement }: { placement: string }) {
  const t = useTranslations("bc.housePromo");
  const plans = plansEnabled();
  return (
    <div
      data-house-promo={placement}
      className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg border border-[var(--color-border-default)] bg-white/[0.03] px-4 text-center @[728px]:flex-row @[728px]:gap-5"
    >
      <div className="min-w-0">
        <p className="font-display text-[15px] font-semibold text-[var(--color-text-primary)]">{t("title")}</p>
        <p className="mt-1 text-[13px] leading-snug text-[var(--color-text-secondary)] @[728px]:hidden">{t("body")}</p>
      </div>
      <Link
        href={plans ? "/plans" : "/overlay"}
        data-track="house_promo_click"
        data-track-from={placement}
        className="bc-btn bc-btn-primary h-9 shrink-0 px-4 text-sm"
      >
        {plans ? t("cta") : t("ctaOverlay")}
      </Link>
    </div>
  );
}
