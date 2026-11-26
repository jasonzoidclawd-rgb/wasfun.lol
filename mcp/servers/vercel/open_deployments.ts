// Vercel.open_deployments: Use this when the user wants to see a Vercel deployment, check whether it is deployed, or follow its build: "show me deployments", "show me a live deployment... [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type OpenDeploymentsInput = {
  /** The git branch name. */
  branch?: string;
  /** The project ID or name. */
  projectId?: string;
  /** Preview only. */
  repo?: string;
  /** The full git commit SHA. */
  sha?: string;
  /** Only consider deployments for this environment. */
  target?: "production" | "preview";
  /** The ID or slug of the team that owns the resource. */
  teamId?: string;
  /** The deployment card view. */
  view?: "preview";
};

export function openDeployments(input: OpenDeploymentsInput): Promise<unknown> {
  return callMCPTool("Vercel", "open_deployments", input);
}
