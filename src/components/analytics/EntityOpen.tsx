"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";
import { useAdConsent } from "@/lib/ads/useAdConsent";
import { analyticsAllowed, track } from "@/lib/analytics";

/**
 * `champion_open` / `augment_open` for the detail page it is rendered on. The page renders it
 * only once the champion or augment is found, so an unknown slug (a 404) sends nothing, with
 * no catalog download to check the slug (augments.json is 1.2 MB).
 */
export function EntityOpen({ event, slug }: { event: "champion_open" | "augment_open"; slug: string }) {
  const consent = useAdConsent();
  const locale = useLocale();
  useEffect(() => {
    if (consent === "denied" || !analyticsAllowed()) return;
    track(event, { slug });
  }, [consent, locale, event, slug]);
  return null;
}
