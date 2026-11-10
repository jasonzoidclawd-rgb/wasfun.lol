"use client";

import { usePathname } from "@/i18n/navigation";
import { railAllowed } from "@/lib/ads/adsense";
import { usePlan } from "@/lib/plans/usePlan";
import { AdSlot, adSlotsOn } from "./AdSlot";

/**
 * Side positions that use space a page leaves empty. Each of these returns
 * its children untouched (or nothing) in a build with ads off and on any page
 * outside `railAllowed`, so today's pages keep their exact element tree. With
 * ads on, a member keeps the wrapper (no remount when the plan arrives) but
 * loses the ad and its column. From 1760px the site's own rail (AdRailFrame)
 * is always in view, so these side positions hide there: never two units
 * side by side.
 */
function useSlots(): { on: boolean; member: boolean } {
  const pathname = usePathname();
  const plan = usePlan();
  return { on: adSlotsOn && railAllowed(pathname), member: plan === "member" || plan === "vip" };
}

/**
 * Blocks that stop short of the page's right edge, with a sticky unit in the
 * space beside them from 1200px to 1759px: 300x600 when `tall`, else 300x250. The
 * blocks keep the 24px gap of the column they came from.
 */
export function AdBeside({ slot, tall = false, children }: { slot: string; tall?: boolean; children: React.ReactNode }) {
  const { on, member } = useSlots();
  if (!on) return <>{children}</>;
  return (
    <div className={member ? undefined : "min-[1200px]:max-[1759px]:grid min-[1200px]:max-[1759px]:grid-cols-[minmax(0,1fr)_300px] min-[1200px]:max-[1759px]:gap-x-10"}>
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
      {member ? null : (
        <aside className="hidden min-[1200px]:max-[1759px]:block">
          <div className="sticky top-[76px]">
            <AdSlot placement={slot} variant={tall ? "rail" : "box"} className="" />
          </div>
        </aside>
      )}
    </div>
  );
}

/**
 * A card in a wrapping row (the home page's plans card), with a 300x250 under
 * it; when the row beside it is `tall`, a 300x600 from 1024px, where the two
 * sit side by side. The wrapper takes the card's place in the row; the card
 * keeps growing to fill what the ad leaves.
 */
export function AdStack({ slot, tall = false, children }: { slot: string; tall?: boolean; children: React.ReactNode }) {
  const { on } = useSlots();
  if (!on) return <>{children}</>;
  return (
    <div className="flex max-w-[560px] flex-[1_1_340px] flex-col gap-6">
      {children}
      <AdSlot placement={slot} variant={tall ? "side" : "box"} className="mx-auto mt-4 min-[1760px]:hidden" />
    </div>
  );
}

/**
 * A sticky skyscraper in the empty gutter to the right of a narrow, centred
 * page (the tier list): 160x600 from 1200px, 300x600 from 1472px. From 1760px
 * the site's own rail (AdRailFrame) takes over and this one hides. It sits
 * outside the page's column, so the column never moves; the parent needs
 * `relative`.
 */
export function AdGutterRail({ slot }: { slot: string }) {
  const { on, member } = useSlots();
  if (!on || member) return null;
  return (
    <aside className="absolute left-full top-0 hidden h-full pl-6 min-[1200px]:block min-[1760px]:hidden">
      <div className="sticky top-[76px] pt-6">
        <AdSlot placement={slot} variant="gutter" className="" />
      </div>
    </aside>
  );
}
