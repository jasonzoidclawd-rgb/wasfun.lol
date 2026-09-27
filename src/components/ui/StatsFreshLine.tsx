"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

/** Past this age the statistics are flagged stale (same rule as the Pick screen). */
const STALE_MS = 48 * 60 * 60 * 1000;
const noSubscribe = () => () => {};

/**
 * The Broadcast freshness line, with its age checked when the page is viewed:
 * pages are prerendered, so a build-time check would call week-old numbers
 * fresh. Green dot while the measurement date is recent; amber and "N days
 * old" after 48 hours.
 */
export function StatsFreshLine({ measuredOn, children }: { measuredOn: string | null; children: React.ReactNode }) {
  const t = useTranslations("bc");
  const days = useSyncExternalStore(
    noSubscribe,
    () => {
      if (!measuredOn) return null;
      const age = Date.now() - Date.parse(`${measuredOn}T23:59:59Z`);
      return age > STALE_MS ? Math.floor(age / 86_400_000) + 1 : null;
    },
    () => null,
  );
  return (
    <span className="flex items-start gap-2 text-[13px] font-medium leading-[1.4] text-[var(--color-text-secondary)]">
      <span aria-hidden="true" className={`mt-[5px] h-[7px] w-[7px] flex-none rounded-full ${days ? "bg-amber-400" : "bg-[var(--color-wr-high)]"}`} />
      <span>
        {children}
        {days && <span className="font-semibold text-amber-300" role="status"> · {t("statsStale", { days })}</span>}
      </span>
    </span>
  );
}
