// Vercel.get_git_deployment_context: Use this when discovering Vercel teams and Git-linked projects for a repository deployment. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetGitDeploymentContextInput = Record<string, unknown>;

export function getGitDeploymentContext(input: GetGitDeploymentContextInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_git_deployment_context", input);
}
