"use client";

import { adUnitId } from "@/lib/ads/adsense";
import { shouldLoadAds } from "@/lib/ads/consent";
import { track } from "@/lib/analytics";
import { usePlan } from "@/lib/plans/usePlan";
import { useEffect, useRef } from "react";

const ADS_ENABLED = process.env.NEXT_PUBLIC_ADS_ENABLED;
const AD_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
const AD_UNIT = adUnitId(process.env.NEXT_PUBLIC_ADSENSE_SLOT);

/** True when this build can show ads at all: switched on, with a publisher and an ad unit. */
export const adsLive = shouldLoadAds(ADS_ENABLED) && Boolean(AD_CLIENT) && Boolean(AD_UNIT);

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/**
 * A single AdSense unit for PUBLIC reference pages only. Never rendered on
 * Advisor, account, admin, auth, or member surfaces. The ad script loads
 * lazily after hydration, never on first paint, and brings Google's certified
 * consent message with it, which asks visitors in the EEA, UK and Switzerland
 * before personalized ads (the owner publishes that message in AdSense's
 * Privacy & messaging). While ads are on, a fixed min-height is reserved so
 * the unit causes no layout shift; while they are off, nothing renders.
 *
 * Members see no ads anywhere: for them the slot renders nothing. An ad loads
 * only once the plan is known to be free.
 *
 * `placement` names the spot for our own viewability counts; every placement
 * serves the one AdSense unit in NEXT_PUBLIC_ADSENSE_SLOT. "inline" is the
 * responsive in-flow break; "rail" is a fixed 300x600 for the wide-screen side
 * rail (AdRailFrame).
 */
export function AdSlot({
  placement,
  minHeight = 100,
  variant = "inline",
}: {
  placement: string;
  minHeight?: number;
  variant?: "inline" | "rail";
}) {
  const plan = usePlan();
  const pushed = useRef(false);
  const slotRef = useRef<HTMLDivElement | null>(null);
  const viewable = useRef(false);
  const visibilityRatio = useRef(0);
  const viewableTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const member = plan === "member" || plan === "vip";
  const active = adsLive && plan === "free";

  useEffect(() => {
    // A unit hidden at this width (the rail below its breakpoint) has no size
    // for AdSense to fill; it stays empty rather than logging an error.
    if (!active || pushed.current || !slotRef.current?.offsetWidth) return;
    pushed.current = true;
    const scriptId = "adsbygoogle-js";
    if (!document.getElementById(scriptId)) {
      const script = document.createElement("script");
      script.id = scriptId;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${AD_CLIENT}`;
      document.head.appendChild(script);
    }
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // AdSense not ready yet; the script's own queue will flush.
    }
  }, [active]);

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
  if (member || !adsLive) return null;
  // Reserve space while the plan resolves so the slot never shifts layout.
  if (variant === "rail") {
    return (
      <div ref={slotRef} style={{ width: 300, minHeight: 600 }} aria-hidden={!active} className="overflow-hidden">
        {active ? (
          <ins
            className="adsbygoogle"
            style={{ display: "inline-block", width: 300, height: 600 }}
            data-ad-client={AD_CLIENT}
            data-ad-slot={AD_UNIT ?? undefined}
          />
        ) : null}
      </div>
    );
  }
  return (
    <div ref={slotRef} style={{ minHeight }} aria-hidden={!active} className="my-4 w-full overflow-hidden">
      {active ? (
        <ins
          className="adsbygoogle"
          style={{ display: "block" }}
          data-ad-client={AD_CLIENT}
          data-ad-slot={AD_UNIT ?? undefined}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      ) : null}
    </div>
  );
}
