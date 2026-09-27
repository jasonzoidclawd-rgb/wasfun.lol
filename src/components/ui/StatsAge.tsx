"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

/** Past this age the statistics are flagged stale (same rule as the Pick screen). */
const STALE_MS = 48 * 60 * 60 * 1000;
const noSubscribe = () => () => {};

const staleDays = (measuredOn: string | null, now: number): number | null => {
  if (!measuredOn) return null;
  const age = now - Date.parse(`${measuredOn}T23:59:59Z`);
  return age > STALE_MS ? Math.floor(age / 86_400_000) + 1 : null;
};

/**
 * The freshness dot and "N days old" note. Pages are prerendered, so the
 * server's verdict (at `renderedAt`) is in the HTML for crawlers and no-JS
 * visitors; after hydration it is re-checked against the viewer's clock.
 */
export function StatsAge({ measuredOn, renderedAt, children }: { measuredOn: string | null; renderedAt: number; children: React.ReactNode }) {
  const t = useTranslations("bc");
  const days = useSyncExternalStore(
    noSubscribe,
    () => staleDays(measuredOn, Date.now()),
    () => staleDays(measuredOn, renderedAt),
  );
  return (
    <span className="flex items-start gap-2 text-[13px] font-medium leading-[1.4] text-[var(--color-text-secondary)]">
      <span aria-hidden="true" className={`mt-[5px] h-[7px] w-[7px] flex-none rounded-full ${days ? "bg-amber-400" : "bg-[var(--color-wr-high)]"}`} />
      <span>
        {children}
        {days && <span className="font-semibold text-amber-300"> · {t("statsStale", { days })}</span>}
      </span>
    </span>
  );
}
