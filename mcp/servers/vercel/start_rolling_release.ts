// Vercel.start_rolling_release: Start a rolling release for a deployment. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type StartRollingReleaseInput = unknown;

export function startRollingRelease(input: StartRollingReleaseInput): Promise<unknown> {
  return callMCPTool("Vercel", "start_rolling_release", input);
}
