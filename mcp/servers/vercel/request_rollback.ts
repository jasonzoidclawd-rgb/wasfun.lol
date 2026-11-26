// Vercel.request_rollback: Roll back a project's production traffic to a previous production deployment, identified by deploymentId. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type RequestRollbackInput = {
  /** The ID of the deployment to rollback *to* */
  deploymentId: string;
  /** The reason for the rollback */
  description?: string;
  projectId: string;
  requestBody?: unknown;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function requestRollback(input: RequestRollbackInput): Promise<unknown> {
  return callMCPTool("Vercel", "request_rollback", input);
}
