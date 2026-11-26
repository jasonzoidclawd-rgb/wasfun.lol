// Vercel.approve_rolling_release_stage: Advance a rollout to the next stage. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ApproveRollingReleaseStageInput = {
  /** Project ID or project name (URL-encoded) */
  idOrName: string;
  requestBody?: {
    /** The id of the canary deployment to approve for the next stage */
    canaryDeploymentId: string;
    /** The index of the stage to transition to */
    nextStageIndex: number;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function approveRollingReleaseStage(input: ApproveRollingReleaseStageInput): Promise<unknown> {
  return callMCPTool("Vercel", "approve_rolling_release_stage", input);
}
