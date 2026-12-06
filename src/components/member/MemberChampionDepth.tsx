"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePlan } from "@/lib/plans/usePlan";
import type { ChampionDepth } from "@/lib/api/member-depth";
import { ComboLetters, DepthStatus, HighRankLine, MemberUpsell, useMemberDepth } from "./MemberDepthParts";

/**
 * Member depth on a champion page (monetization plan M3): the champion's
 * high-rank bracket and every augment's combo letter (S to C traps), from
 * /api/member/champion-depth for members only. Free visitors keep the public
 * S-tier teasers and get one card pointing at /plans.
 */
export function MemberChampionDepth({ slug, name }: { slug: string; name: string }) {
  const plan = usePlan();
  const locale = useLocale();
  const t = useTranslations("memberDepth");
  const member = plan === "member" || plan === "vip";
  const state = useMemberDepth<ChampionDepth>(`/api/member/champion-depth/${encodeURIComponent(slug)}?locale=${encodeURIComponent(locale)}`, member);
  if (plan === "free") return <div className="mx-auto max-w-[970px]"><MemberUpsell name={name} /></div>;
  if (!state) return null;
  if (state.status !== "ok") return <div className="mx-auto mt-6 max-w-[970px]"><DepthStatus state={state} /></div>;
  const { highRank, combos } = state.data;
  if (!highRank && !combos.length) return <p className="mx-auto mt-6 max-w-[970px] text-[13px] text-[var(--color-text-muted)]">{t("none")}</p>;
  return (
    <section aria-label={t("teaserTitle")} className="mx-auto mt-6 flex max-w-[970px] flex-col gap-6" data-track-section="member-depth">
      {highRank && <HighRankLine wr={highRank.wr} delta={null} />}
      <ComboLetters combos={combos} linkTo="augments" />
    </section>
  );
}
