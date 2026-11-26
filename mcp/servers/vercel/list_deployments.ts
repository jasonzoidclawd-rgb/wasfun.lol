// Vercel.list_deployments: Use this when you need deployment records or recent deployment history under the authenticated user or team. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListDeploymentsInput = {
  /** Name of the deployment. */
  app?: string;
  /** Filter deployments based on the branch name */
  branch?: string;
  /** Gets the deployment created after this Date timestamp. */
  from?: number;
  /** Maximum number of deployments to list from a request. */
  limit?: number;
  /** Filter deployments from the given ID or name. */
  projectId?: string;
  /** Filter deployments from the given project IDs. */
  projectIds?: Array<string>;
  /** Filter deployments based on their rollback candidacy */
  rollbackCandidate?: boolean;
  /** Filter deployments based on the SHA */
  sha?: string;
  /** Get Deployments created after this JavaScript timestamp. */
  since?: number;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Filter deployments based on their state (`BUILDING`, `ERROR`, `INITIALIZING`, `QUEUED`, `READY`, `CANCELED`, `BLOCKED`) */
  state?: string;
  /** Filter deployments based on the environment. */
  target?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
  /** Gets the deployment created before this Date timestamp. */
  to?: number;
  /** Get Deployments created before this JavaScript timestamp. */
  until?: number;
  /** Filter out deployments based on users who have created the deployment. */
  users?: string;
};

export function listDeployments(input: ListDeploymentsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_deployments", input);
}
