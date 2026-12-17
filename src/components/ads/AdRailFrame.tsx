"use client";

import { useEffect } from "react";
import { usePathname } from "@/i18n/navigation";
import { adDetailPage, railAllowed } from "@/lib/ads/adsense";
import { adPolicyForMarket } from "@/lib/ads/market-policy";
import { useCountry, usePlan } from "@/lib/plans/usePlan";
import type { PlanId } from "@/lib/plans/config";
import { AdDetailPath, AdSlot, adSlotsOn, adsLive, ensureAdSenseScript } from "./AdSlot";

const MAIN = "mx-auto max-w-[1400px] px-[clamp(16px,4vw,28px)] pb-[calc(84px+env(safe-area-inset-bottom))] md:pb-0";

/**
 * Whether this page view should load the AdSense tag (and Google's certified
 * European regulations CMP): only when ads are live, the page is ad-eligible,
 * /api/me/plan confirmed a free visitor, and the market is not China (CN).
 */
export function shouldLoadAdSenseScript({
  live,
  eligible,
  plan,
  country,
}: {
  live: boolean;
  eligible: boolean;
  plan: PlanId | null;
  country: string | null;
}): boolean {
  return live && eligible && plan === "free" && adPolicyForMarket(country) !== "house-only";
}

/**
 * The site's <main>, plus layout B's side rail: a sticky 300x600 unit beside
 * the content on screens of 1760px and wider, where the column widens by the
 * rail so the content keeps its full 1400px. Narrower screens, members, the
 * pages in `railAllowed`'s deny list and builds with ads off get exactly the
 * plain <main>. The element tree never changes shape, only classes do, so a
 * plan answer arriving late never remounts the page.
 */
export function AdRailFrame({ children, detailPath }: { children: React.ReactNode; detailPath?: string | null }) {
  const pathname = usePathname();
  const plan = usePlan();
  const country = useCountry();
  // The shared layout owns the sole main landmark. Detail pages supply their
  // own frame with the decision for this exact path, or null.
  const layout = detailPath === undefined;
  const delegateToDetail = layout && adDetailPage(pathname);
  const eligible = !delegateToDetail && railAllowed(pathname, detailPath);
  const shouldLoadTag = shouldLoadAdSenseScript({ live: adsLive, eligible, plan, country });

  useEffect(() => {
    if (!shouldLoadTag) return;
    ensureAdSenseScript();
  }, [shouldLoadTag]);

  if (delegateToDetail) return <main>{children}</main>;
  const Tag = layout ? "main" : "div";
  // While the plan is unknown the rail keeps its column, so free visitors see
  // no shift; a member's page closes the gap once the answer arrives.
  const railed = adSlotsOn && eligible && plan !== "member" && plan !== "vip";
  return (
    <AdDetailPath.Provider value={detailPath ?? null}>
      <Tag className={railed ? `${MAIN} min-[1760px]:max-w-[1724px]` : MAIN}>
        <div className={railed ? "min-[1760px]:grid min-[1760px]:grid-cols-[minmax(0,1fr)_300px] min-[1760px]:gap-6" : undefined}>
          <div className="min-w-0">{children}</div>
          {railed ? (
            <aside className="hidden min-[1760px]:block">
              <div className="sticky top-[76px] pt-6">
                <AdSlot placement="rail" variant="rail" className="" />
              </div>
            </aside>
          ) : null}
        </div>
      </Tag>
    </AdDetailPath.Provider>
  );
}
