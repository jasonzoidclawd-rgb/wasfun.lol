// Vercel.cancel_deployment: Cancel an in-progress deployment, stopping its build before it completes. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CancelDeploymentInput = {
  /** The unique identifier of the deployment. */
  id: string;
  requestBody?: unknown;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function cancelDeployment(input: CancelDeploymentInput): Promise<unknown> {
  return callMCPTool("Vercel", "cancel_deployment", input);
}
