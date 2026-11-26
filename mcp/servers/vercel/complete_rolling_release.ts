// Vercel.complete_rolling_release: Force-complete a Rolling Release. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CompleteRollingReleaseInput = {
  /** Project ID or project name (URL-encoded) */
  idOrName: string;
  requestBody?: {
    /** The ID of the canary deployment to complete */
    canaryDeploymentId: string;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function completeRollingRelease(input: CompleteRollingReleaseInput): Promise<unknown> {
  return callMCPTool("Vercel", "complete_rolling_release", input);
}
