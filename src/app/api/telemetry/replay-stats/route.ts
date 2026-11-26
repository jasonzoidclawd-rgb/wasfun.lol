import { handleReplayStats } from "@/lib/api/telemetry-replay";
import { createReplayStatsDeps } from "@/lib/api/telemetry-replay-deps";

export async function POST(request: Request): Promise<Response> {
  return handleReplayStats(request, createReplayStatsDeps());
}
