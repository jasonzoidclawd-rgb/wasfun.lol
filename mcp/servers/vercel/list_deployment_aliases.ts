// Vercel.list_deployment_aliases: Retrieves all Aliases for the Deployment with the given ID. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListDeploymentAliasesInput = {
  /** The ID of the deployment the aliases should be listed for */
  id: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listDeploymentAliases(input: ListDeploymentAliasesInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_deployment_aliases", input);
}
