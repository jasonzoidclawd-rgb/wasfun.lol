"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePlan } from "@/lib/plans/usePlan";
import type { AugmentDepth } from "@/lib/api/member-depth";
import { ComboLetters, DepthStatus, HighRankLine, MemberUpsell, PickRounds, useMemberDepth } from "./MemberDepthParts";

/**
 * Member depth on an augment page (monetization plan M3): the high-rank win
 * rate, the win rate at each pick round and every champion's combo letter,
 * fetched from /api/member/augment-depth for members only. Free visitors get
 * one card pointing at /plans; the static page carries none of these numbers.
 */
export function MemberAugmentDepth({ augmentId, name }: { augmentId: string; name: string }) {
  const plan = usePlan();
  const locale = useLocale();
  const t = useTranslations("memberDepth");
  const member = plan === "member" || plan === "vip";
  const state = useMemberDepth<AugmentDepth>(`/api/member/augment-depth/${encodeURIComponent(augmentId)}?locale=${encodeURIComponent(locale)}`, member);
  if (plan === "free") return <MemberUpsell name={name} />;
  if (!state) return null;
  if (state.status !== "ok") return <div className="mt-6"><DepthStatus state={state} /></div>;
  const { highRank, rounds, combos } = state.data;
  if (!highRank && !rounds.length && !combos.length) return <p className="mt-6 text-[13px] text-[var(--color-text-muted)]">{t("none")}</p>;
  return (
    <section aria-label={t("teaserTitle")} className="mt-6 flex flex-col gap-6" data-track-section="member-depth">
      {highRank && <HighRankLine wr={highRank.wr} delta={highRank.delta} />}
      <PickRounds rounds={rounds} />
      <ComboLetters combos={combos} linkTo="champions" />
    </section>
  );
}
