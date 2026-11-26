// Vercel.list_project_route_versions: Get the version history for a project's routing rules. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListProjectRouteVersionsInput = {
  projectId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listProjectRouteVersions(input: ListProjectRouteVersionsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_project_route_versions", input);
}
