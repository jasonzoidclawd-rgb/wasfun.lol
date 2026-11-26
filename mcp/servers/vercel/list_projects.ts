// Vercel.list_projects: List the projects of the authenticated user or the selected team.
import { callMCPTool } from "../../client.ts";

export type ListProjectsInput = {
  /** Filter results by effective build machine types. */
  buildMachineTypes?: string;
  /** Filter results by build queue configuration. */
  buildQueueConfiguration?: "SKIP_NAMESPACE_QUEUE" | "WAIT_FOR_NAMESPACE_QUEUE";
  deprecated?: boolean;
  /** Filter results by connected Global Config ID */
  edgeConfigId?: string;
  /** Filter results by connected Global Config Token ID */
  edgeConfigTokenId?: string;
  /** Filter results by projects with elastic concurrency enabled */
  elasticConcurrencyEnabled?: "0" | "1";
  /** Filter results by excluding those projects that belong to a repo */
  excludeRepos?: string;
  /** Query only projects updated after the given timestamp or continuation token. */
  from?: string;
  /** Specifies whether PRs from Git forks should require a team member's authorization before it can be deployed */
  gitForkProtection?: "0" | "1";
  /** Limit the number of projects returned */
  limit?: string;
  /** Filter results by repo. */
  repo?: string;
  /** Filter results by Repository ID. */
  repoId?: string;
  /** Filter results by Repository URL. */
  repoUrl?: string;
  /** Search projects by the name field */
  search?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Filter results by projects with Static IPs enabled */
  staticIpsEnabled?: "0" | "1";
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listProjects(input: ListProjectsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_projects", input);
}
