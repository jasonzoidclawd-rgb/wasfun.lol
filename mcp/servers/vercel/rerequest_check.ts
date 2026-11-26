// Vercel.rerequest_check: Use this when rerunning a failed deployment check identified by deploymentId and checkId. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RerequestCheckInput = {
  /** Mark the check as running */
  autoUpdate?: boolean;
  /** The check to rerun */
  checkId: string;
  /** The deployment to rerun the check for. */
  deploymentId: string;
  requestBody?: unknown;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function rerequestCheck(input: RerequestCheckInput): Promise<unknown> {
  return callMCPTool("Vercel", "rerequest_check", input);
}
