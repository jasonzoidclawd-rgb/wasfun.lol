import { serverRenderTime } from "@/lib/data/stats-measured";
import { StatsAge } from "./StatsAge";

/**
 * The Broadcast freshness line for statistics: green while the measurement
 * date is recent, amber with "N days old" after 48 hours. Server component:
 * it stamps the render time so the prerendered HTML already carries the
 * verdict; the client re-checks it when the page is viewed.
 */
export function StatsFreshLine({ measuredOn, children }: { measuredOn: string | null; children: React.ReactNode }) {
  return (
    <StatsAge measuredOn={measuredOn} renderedAt={serverRenderTime()}>
      {children}
    </StatsAge>
  );
}
