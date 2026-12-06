/**
 * Ad yield for /admin/vitals#revenue, from the GA4 events AdSlot sends
 * (ad_slot_filled / ad_slot_unfilled / ad_slot_viewable / house_promo_click)
 * and AdSense's own earnings. Page RPM is earnings per 1,000 page views of
 * every visitor (GA4 cannot tell free from member views), so it understates
 * RPM per ad-eligible view. A missing count is null, never 0.
 */
type EventCounts = Partial<Record<"ad_slot_filled" | "ad_slot_unfilled" | "ad_slot_viewable" | "house_promo_click", number>>;

export type AdYield = {
  filled: number; unfilled: number; fillRate: number | null;
  viewable: number; houseClicks: number; views: number; pageRpm: number | null;
};

export function adYield(templates: { views: number; events: EventCounts }[], adsenseUsd: number | null): AdYield {
  const total = (key: keyof EventCounts) => templates.reduce((sum, t) => sum + (t.events[key] ?? 0), 0);
  const filled = total("ad_slot_filled");
  const unfilled = total("ad_slot_unfilled");
  const views = templates.reduce((sum, t) => sum + t.views, 0);
  return {
    filled, unfilled,
    fillRate: filled + unfilled > 0 ? filled / (filled + unfilled) : null,
    viewable: total("ad_slot_viewable"),
    houseClicks: total("house_promo_click"),
    views,
    pageRpm: adsenseUsd !== null && views > 0 ? adsenseUsd / (views / 1000) : null,
  };
}
