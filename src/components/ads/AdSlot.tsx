"use client";

import { adPreviewOn, adUnitId, railAllowed, resolveAdUnitSlot } from "@/lib/ads/adsense";
import { usePathname } from "@/i18n/navigation";
import { shouldLoadAds } from "@/lib/ads/consent";
import { adPolicyForMarket, slotModeFor } from "@/lib/ads/market-policy";
import { track } from "@/lib/analytics";
import { useCountry, usePlan } from "@/lib/plans/usePlan";
import { HousePromoSlot } from "./HousePromoSlot";
import { useTranslations } from "next-intl";
import { createContext, useContext, useEffect, useRef, useState } from "react";

export const AdDetailPath = createContext<string | null>(null);

export function useAdPage() {
  const pathname = usePathname();
  const allowed = railAllowed(pathname, useContext(AdDetailPath));
  return { pathname, allowed };
}

const ADS_ENABLED = process.env.NEXT_PUBLIC_ADS_ENABLED;
const AD_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
const AD_UNIT = adUnitId(process.env.NEXT_PUBLIC_ADSENSE_SLOT);
// Written out in full so Next.js inlines both in client code.
const UNITS = { NEXT_PUBLIC_ADSENSE_SLOT: process.env.NEXT_PUBLIC_ADSENSE_SLOT, NEXT_PUBLIC_ADSENSE_SLOTS: process.env.NEXT_PUBLIC_ADSENSE_SLOTS };

/** True when this build can show ads at all: switched on, with a publisher and an ad unit. */
export const adsLive = shouldLoadAds(ADS_ENABLED) && Boolean(AD_CLIENT) && Boolean(AD_UNIT);

/**
 * Development only: draw every slot as a labelled box (`adPreviewOn`). Always
 * false in a production build; the NODE_ENV test is written out here as well
 * so the bundler drops the preview's code from production bundles.
 */
const AD_PREVIEW =
  process.env.NODE_ENV !== "production" && !adsLive && adPreviewOn(process.env.NODE_ENV, process.env.NEXT_PUBLIC_WASFUN_AD_PREVIEW);

/** True when slots take up space at all: a build with ads on, or the development preview. */
export const adSlotsOn = adsLive || AD_PREVIEW;

// Without IntersectionObserver (very old browsers) a slot asks for its ad at once.
const LAZY = typeof IntersectionObserver !== "undefined";
const ADSENSE_SCRIPT_ID = "adsbygoogle-js";

/**
 * Loads Google's AdSense tag (and certified European regulations CMP) once
 * per page when ads are live on an eligible free non-CN page.
 */
export function ensureAdSenseScript(): void {
  if (typeof document === "undefined" || !AD_CLIENT) return;
  if (document.getElementById(ADSENSE_SCRIPT_ID)) return;
  const script = document.createElement("script");
  script.id = ADSENSE_SCRIPT_ID;
  script.async = true;
  script.crossOrigin = "anonymous";
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${AD_CLIENT}`;
  document.head.appendChild(script);
}

export type AdVariant = "inline" | "rail" | "gutter" | "box" | "side";

// Each slot's size is set here in CSS, so the space is reserved before the ad
// arrives and the ad cannot grow past it. `inline` follows the width of its
// own container, not the screen, so it also fits inside a narrow column.
const SIZES: Record<Exclude<AdVariant, "rail">, { wrap: string; size: string; names: [string, string][] }> = {
  // 300x250 in a narrow column, 728x90 from 728px, 970x90 from 970px
  inline: {
    wrap: "@container w-full",
    size: "w-full @[300px]:w-[300px] @[728px]:w-[728px] @[970px]:w-[970px]",
    names: [
      ["300×250", "@[728px]:hidden"],
      ["728×90", "hidden @[728px]:inline @[970px]:hidden"],
      ["970×90", "hidden @[970px]:inline"],
    ],
  },
  // a fixed 300x250 for a side column
  box: { wrap: "w-[300px] max-w-full", size: "w-[300px] max-w-full", names: [["300×250", ""]] },
  // for a side column that is tall on wide screens only: 300x250, 300x600 from 1024px
  side: {
    wrap: "w-[300px] max-w-full",
    size: "w-[300px] max-w-full",
    names: [
      ["300×250", "lg:hidden"],
      ["300×600", "hidden lg:inline"],
    ],
  },
  // a skyscraper for a page's own side gutter: 160x600, 300x600 once the gutter is wide enough
  gutter: {
    wrap: "w-[160px] min-[1472px]:w-[300px]",
    size: "w-[160px] min-[1472px]:w-[300px]",
    names: [
      ["160×600", "min-[1472px]:hidden"],
      ["300×600", "hidden min-[1472px]:inline"],
    ],
  },
};
const HEIGHTS: Record<Exclude<AdVariant, "rail">, [string, string]> = {
  inline: ["h-[250px] @[728px]:h-[90px]", "min-h-[250px] @[728px]:min-h-[90px]"],
  box: ["h-[250px]", "min-h-[250px]"],
  side: ["h-[250px] lg:h-[600px]", "min-h-[250px] lg:min-h-[600px]"],
  gutter: ["h-[600px]", "min-h-[600px]"],
};

/** "Advertisement", above a slot. Its line is reserved with the slot, so it never shifts the page. */
function AdLabel({ shown }: { shown: boolean }) {
  return (
    <div className="h-4 text-center font-display text-[10px] font-semibold uppercase leading-4 tracking-[.14em] text-[var(--color-text-muted)]">
      {shown ? <AdLabelText /> : null}
    </div>
  );
}
function AdLabelText() {
  const t = useTranslations("bc");
  return t("adLabel");
}

/** The development preview's stand-in for an ad: the slot's name and size. */
function PreviewBox({ placement, names }: { placement: string; names: [string, string][] }) {
  return (
    <div
      data-ad-preview
      className="flex h-full w-full flex-col items-center justify-center gap-1 overflow-hidden border border-dashed border-[#f5a04a] bg-[#f5a04a1f] text-center font-mono text-[12px] leading-tight text-[#f5a04a]"
    >
      <strong>{placement}</strong>
      <span>
        {names.map(([name, show]) => (
          <span key={name} className={show}>
            {name}
          </span>
        ))}
      </span>
    </div>
  );
}

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/**
 * A single AdSense unit for PUBLIC reference pages only. Never rendered on
 * Advisor, account, admin, auth, or member surfaces. The ad script loads
 * after /api/me/plan confirms a free non-CN visitor on an eligible page
 * (via AdRailFrame) and brings Google's certified consent message with it,
 * which asks visitors in the EEA, UK and Switzerland before personalized ads
 * (the owner publishes that message in AdSense's Privacy & messaging). While
 * ads are on, the slot's size is reserved so the unit causes no layout shift,
 * and a slot AdSense leaves unfilled collapses (`.ad-slot` in globals.css);
 * while ads are off, nothing renders.
 *
 * Members see no ads anywhere: for them the slot renders nothing. An ad loads
 * only once the plan is known to be free.
 *
 * Markets (market-policy.ts, from the visitor's country on /api/me/plan):
 * Mainland China never loads AdSense and its primary slots show our own
 * promo (HousePromoSlot); PPP and sanctioned markets keep primary slots only.
 *
 * A below-the-fold slot asks AdSense for an ad only once it comes within
 * 400px of the screen, so ads are requested where they will be seen, and it
 * reports whether AdSense filled it (ad_slot_filled / ad_slot_unfilled).
 *
 * `placement` names the spot for our own viewability counts (the names are
 * listed in AD_PLACEMENTS); a placement serves its own unit from
 * NEXT_PUBLIC_ADSENSE_SLOTS, else the default in NEXT_PUBLIC_ADSENSE_SLOT,
 * sized here in CSS. "inline" is the in-flow break,
 * "rail" the fixed 300x600 of the wide-screen side rail (AdRailFrame),
 * "gutter" a skyscraper for a page's own side gutter, "box" a 300x250 and
 * "side" a 300x250 that becomes 300x600 on wide screens.
 */
export function AdSlot({
  placement,
  variant = "inline",
  className = "my-4",
  as: Tag = "div",
}: {
  placement: string;
  variant?: AdVariant;
  /** spacing around the slot; it only exists while the slot does */
  className?: string;
  /** "li" inside a list */
  as?: "div" | "li";
}) {
  const plan = usePlan();
  const { pathname, allowed } = useAdPage();
  const mode = slotModeFor(adPolicyForMarket(useCountry()), placement);
  const unit = resolveAdUnitSlot(placement, UNITS);
  const pushed = useRef(false);
  const [near, setNear] = useState(false);
  const reported = useRef(false);
  // The ins gets its `adsbygoogle` class only here: adsbygoogle.push({}) fills
  // the first unprocessed ins.adsbygoogle in the document, so a hidden slot
  // carrying the class would take a visible slot's request.
  const [sized, setSized] = useState(false);
  const slotRef = useRef<HTMLDivElement | null>(null);
  const viewable = useRef(false);
  const visibilityRatio = useRef(0);
  const viewableTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const member = plan === "member" || plan === "vip";
  const free = adsLive && plan === "free";
  const active = free && allowed && mode === "ad";
  // Keep the existing CN first-party promo on eligible in-flow breaks.
  const house = free && mode === "house" &&
    (allowed || (placement === "v3-augment-mid" && /^\/augments\/[^/]+\/?$/.test(pathname)));

  useEffect(() => {
    // A unit hidden at this width (the rail below its breakpoint) has no size
    // for AdSense to fill; it never becomes a unit, so it stays empty.
    if (!active || !slotRef.current?.offsetWidth) return;
    setSized(true);
  }, [active]);

  // Ask AdSense only once the slot is within 400px of the screen (Active View).
  useEffect(() => {
    if (!active || !sized || near || !slotRef.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(slotRef.current);
    return () => observer.disconnect();
  }, [active, sized, near]);

  // Filled or unfilled, once: AdSense writes data-ad-status on the ins.
  useEffect(() => {
    if (!active || !(near || !LAZY) || reported.current || typeof MutationObserver === "undefined") return;
    const ins = slotRef.current?.querySelector("ins");
    if (!ins) return;
    const report = () => {
      const status = ins.getAttribute("data-ad-status");
      if (reported.current || (status !== "filled" && status !== "unfilled")) return;
      reported.current = true;
      track(status === "filled" ? "ad_slot_filled" : "ad_slot_unfilled", { slot: placement });
    };
    const observer = new MutationObserver(report);
    observer.observe(ins, { attributes: true, attributeFilter: ["data-ad-status"] });
    report();
    return () => observer.disconnect();
  }, [active, near, placement]);

  useEffect(() => {
    if (!active || !sized || !(near || !LAZY) || pushed.current) return;
    pushed.current = true;
    ensureAdSenseScript();
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // AdSense not ready yet; the script's own queue will flush.
    }
  }, [active, sized, near]);

  useEffect(() => {
    viewable.current = false;
    visibilityRatio.current = 0;
    if (viewableTimer.current) clearTimeout(viewableTimer.current);
    viewableTimer.current = null;

    if (!active || typeof IntersectionObserver === "undefined" || !slotRef.current) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        visibilityRatio.current = entry?.isIntersecting ? entry.intersectionRatio : 0;
        if (visibilityRatio.current >= 0.5 && !viewable.current && !viewableTimer.current) {
          viewableTimer.current = setTimeout(() => {
            viewableTimer.current = null;
            if (visibilityRatio.current >= 0.5 && !viewable.current) {
              viewable.current = true;
              track("ad_slot_viewable", { slot: placement });
            }
          }, 1000);
        } else if (visibilityRatio.current < 0.5 && viewableTimer.current) {
          clearTimeout(viewableTimer.current);
          viewableTimer.current = null;
        }
      },
      { threshold: [0, 0.5] },
    );

    observer.observe(slotRef.current);
    return () => {
      observer.disconnect();
      if (viewableTimer.current) clearTimeout(viewableTimer.current);
      viewableTimer.current = null;
    };
  }, [active, placement]);

  // Members see nothing, and neither does anyone while ads are switched off
  // for this build: an empty reserved box would only be a gap.
  if (member || !adSlotsOn) return null;
  if (!allowed && !house) return null;
  // A market that skips this slot: nothing, once the plan says the visitor is free.
  if (free && mode === "none") return null;
  const shown = active || AD_PREVIEW;
  // Reserve space while the plan resolves so the slot never shifts layout.
  if (variant === "rail") {
    return (
      <div ref={slotRef} data-ad-placement={placement} aria-hidden={!active && !house} className="ad-slot overflow-hidden" style={{ width: 300 }}>
        <AdLabel shown={shown} />
        <div style={{ width: 300, minHeight: 600 }}>
          {active ? (
            <ins
              className={sized ? "adsbygoogle" : undefined}
              style={{ display: "inline-block", width: 300, height: 600 }}
              data-ad-client={AD_CLIENT}
              data-ad-slot={unit ?? undefined}
            />
          ) : house ? (
            <div style={{ height: 600 }}>
              <HousePromoSlot placement={placement} />
            </div>
          ) : AD_PREVIEW ? (
            <div style={{ height: 600 }}>
              <PreviewBox placement={placement} names={[["300×600", ""]]} />
            </div>
          ) : null}
        </div>
      </div>
    );
  }
  const { wrap, size, names } = SIZES[variant];
  const [height, minHeight] = HEIGHTS[variant];
  return (
    <Tag ref={slotRef as never} data-ad-placement={placement} aria-hidden={!active && !house} className={`ad-slot list-none overflow-hidden ${wrap} ${className}`}>
      <AdLabel shown={shown} />
      <div className={`mx-auto ${minHeight} ${size}`}>
        {active ? (
          <ins className={`${sized ? "adsbygoogle " : ""}block ${height} ${size}`} data-ad-client={AD_CLIENT} data-ad-slot={unit ?? undefined} />
        ) : house ? (
          <div className={height}>
            <HousePromoSlot placement={placement} />
          </div>
        ) : AD_PREVIEW ? (
          <div className={height}>
            <PreviewBox placement={placement} names={names} />
          </div>
        ) : null}
      </div>
    </Tag>
  );
}
