// Vercel.list_deployment_files: List the file tree of a deployment's source code by deployment ID. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListDeploymentFilesInput = {
  /** The unique deployment identifier */
  id: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listDeploymentFiles(input: ListDeploymentFilesInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_deployment_files", input);
}
