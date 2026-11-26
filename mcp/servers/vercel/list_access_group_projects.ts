// Vercel.list_access_group_projects: List projects of an access group [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListAccessGroupProjectsInput = {
  /** The ID or name of the Access Group. */
  idOrName: string;
  /** Limit how many access group projects should be returned. */
  limit?: number;
  /** Continuation cursor to retrieve the next page of results. */
  next?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listAccessGroupProjects(input: ListAccessGroupProjectsInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_access_group_projects", input);
}
