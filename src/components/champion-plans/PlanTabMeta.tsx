"use client";

import { useTranslations } from "next-intl";
import { useChampionPlanMeter } from "@/lib/champion-plans/useMeter";

/** The Plan tab's small status: open today, what opening it costs, or locked. */
export function PlanTabMeta({ slug }: { slug: string }) {
  const t = useTranslations("planMeter");
  const m = useChampionPlanMeter();
  if (!m.viewer || m.viewer === "member" || m.left === null) return null;
  const text = m.has(slug) ? t("tabOpen") : m.left > 0 ? t("tabUses", { left: m.left }) : t("tabLocked");
  return <span className="font-display text-xs font-semibold tracking-[.08em] text-[var(--color-text-muted)]">{text}</span>;
}
