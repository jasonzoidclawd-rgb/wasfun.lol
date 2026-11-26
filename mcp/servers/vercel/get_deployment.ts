// Vercel.get_deployment: Get a deployment by its ID or hostname. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDeploymentInput = {
  /** The unique identifier or hostname of the deployment. */
  idOrUrl: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** When `true`, the response includes the `gitSource` object with the commit SHA, branch name, and connected repository metadata. */
  withGitRepoInfo?: string;
};

export function getDeployment(input: GetDeploymentInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_deployment", input);
}
