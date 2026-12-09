"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useChampionPlanMeter } from "@/lib/champion-plans/useMeter";
import { usePlan } from "@/lib/plans/usePlan";

/** Header counter: free plans left today, or the member line. */
export function PlanCounter() {
  const t = useTranslations("planMeter");
  const m = useChampionPlanMeter();
  // VIP meters like Member but is named as what it is.
  const vip = usePlan() === "vip";
  if (!m.viewer || m.left === null) return null;
  const member = m.viewer === "member";
  return (
    <Link
      href={member ? "/plan" : "/account#plans"}
      // Members have nothing to count; on phones the account badge already says who is signed in.
      className={`${member ? "hidden md:flex" : "flex"} items-center gap-2 font-display text-sm font-bold uppercase leading-none tracking-[.08em] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]`}
    >
      <span aria-hidden="true" className={`h-2 w-2 ${member || m.left > 0 ? "bg-[var(--color-neon-primary)]" : "bg-[#ff4655]"}`} />
      <span className="hidden 2xl:inline">{member ? (vip ? t("vip") : t("member")) : t("counter", { left: m.left, limit: m.limit ?? 0 })}</span>
      <span className="2xl:hidden">{member ? (vip ? t("vipShort") : t("memberShort")) : `${m.left}/${m.limit}`}</span>
    </Link>
  );
}
