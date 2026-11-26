// Vercel.read_access_group_project: Get a project that belongs to an access group, identified by access group ID or name and project ID. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ReadAccessGroupProjectInput = {
  accessGroupIdOrName: string;
  projectId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function readAccessGroupProject(input: ReadAccessGroupProjectInput): Promise<unknown> {
  return callMCPTool("Vercel", "read_access_group_project", input);
}
