// Vercel.get_deployment_file_contents: Get the contents of a file from a deployment's source by deployment ID and file ID. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDeploymentFileContentsInput = {
  /** The unique file identifier */
  fileId: string;
  /** The unique deployment identifier */
  id: string;
  /** Path to the file to fetch (only for Git deployments) */
  path?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getDeploymentFileContents(input: GetDeploymentFileContentsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_deployment_file_contents", input);
}
