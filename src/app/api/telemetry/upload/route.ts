import { after } from "next/server";
import { handleTelemetryUpload } from "@/lib/api/telemetry";
import { createTelemetryDeps } from "@/lib/api/telemetry-deps";
import { drainOnce, telemetryDrainEnabled } from "@/lib/telemetry/drain";
import { createDrainDeps } from "@/lib/telemetry/drain-deps";

export async function POST(request: Request): Promise<Response> {
  const response = await handleTelemetryUpload(request, createTelemetryDeps());
  // After the answer is sent, sort stored games into the match store. A
  // failure here never reaches the overlay: the receipt stays "stored" and the
  // next upload tries again. Paused unless WASFUN_TELEMETRY_DRAIN=1.
  if (response.ok && telemetryDrainEnabled()) {
    after(async () => {
      try {
        const result = await drainOnce(createDrainDeps());
        if (result && result.failed + result.quarantined > 0) {
          console.error(
            `telemetry: match store drain processed ${result.processed}, quarantined ${result.quarantined}, failed ${result.failed}${result.firstError ? ` (first error: ${result.firstError})` : ""}`,
          );
        }
      } catch (error) {
        console.error(`telemetry: match store drain stopped: ${error instanceof Error ? error.message.slice(0, 120) : "unknown"}`);
      }
    });
  }
  return response;
}
